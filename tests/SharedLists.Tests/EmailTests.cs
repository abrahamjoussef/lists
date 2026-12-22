using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Net.Sockets;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using MimeKit;
using SharedLists.Auth;
using Xunit;

namespace SharedLists.Tests;

/// <summary>A tiny mail server on this machine that keeps what it is sent, so the real SMTP sending is what's tested.</summary>
public sealed class FakeMailServer : IDisposable
{
    readonly TcpListener listener = new(IPAddress.Loopback, 0);
    public int Port => ((IPEndPoint)listener.LocalEndpoint).Port;
    public List<(string From, string To, MimeMessage Message)> Mail { get; } = [];
    public string? Login;
    public bool Refuse;

    public FakeMailServer() { listener.Start(); _ = Task.Run(AcceptAsync); }
    public void Dispose() => listener.Stop();

    async Task AcceptAsync()
    {
        try { while (true) _ = ServeAsync(await listener.AcceptTcpClientAsync()); }
        catch (Exception e) when (e is SocketException or ObjectDisposedException or InvalidOperationException) { }
    }

    async Task ServeAsync(TcpClient c)
    {
        using var _ = c;
        using var r = new StreamReader(c.GetStream(), Encoding.Latin1);
        using var w = new StreamWriter(c.GetStream(), Encoding.Latin1) { NewLine = "\r\n", AutoFlush = true };
        string from = "", to = "";
        await w.WriteLineAsync("220 test");
        while (await r.ReadLineAsync() is { } line)
        {
            var cmd = line.ToUpperInvariant();
            if (cmd.StartsWith("EHLO")) await w.WriteLineAsync("250-test\r\n250 AUTH PLAIN");
            else if (cmd.StartsWith("AUTH PLAIN"))
            {
                Login = Encoding.UTF8.GetString(Convert.FromBase64String(line.Split(' ')[2])).Replace('\0', '|');
                await w.WriteLineAsync("235 ok");
            }
            else if (cmd.StartsWith("MAIL FROM")) { from = Address(line); await w.WriteLineAsync("250 ok"); }
            else if (cmd.StartsWith("RCPT TO")) { to = Address(line); await w.WriteLineAsync(Refuse ? "550 no" : "250 ok"); }
            else if (cmd == "DATA")
            {
                await w.WriteLineAsync("354 go");
                var sb = new StringBuilder();
                while (await r.ReadLineAsync() is { } l && l != ".") sb.Append(l.StartsWith("..") ? l[1..] : l).Append("\r\n");
                var msg = await MimeMessage.LoadAsync(new MemoryStream(Encoding.Latin1.GetBytes(sb.ToString())));
                lock (Mail) Mail.Add((from, to, msg));
                await w.WriteLineAsync("250 ok");
            }
            else if (cmd == "QUIT") { await w.WriteLineAsync("221 bye"); return; }
            else await w.WriteLineAsync("250 ok");
        }
    }
    static string Address(string line) => Regex.Match(line, "<(.*?)>").Groups[1].Value;
}

public sealed class EmailTests : IDisposable
{
    const string From = "tickwise@incodiya.com";
    readonly FakeMailServer smtp = new();
    readonly AppFactory baseApp = new();
    readonly WebApplicationFactory<Program> app;

    // Email:From isn't set here: the address comes from the app's own appsettings.json
    public EmailTests() => app = baseApp.WithWebHostBuilder(b =>
    {
        b.UseSetting("Email:Host", "127.0.0.1");
        b.UseSetting("Email:Port", smtp.Port.ToString());
        b.UseSetting("Email:Password", "mail-secret");
        b.UseSetting("Email:Tls", "false");
        b.UseSetting("Email:SharesPerHour", "3");
        b.UseSetting("Site:Url", "https://tickwise.example/");
    });
    public void Dispose() { app.Dispose(); baseApp.Dispose(); smtp.Dispose(); }

    static string NewEmail() => $"p{Guid.NewGuid():N}@example.com";
    static async Task<string> Code(HttpResponseMessage r) => (string)(await r.Content.ReadFromJsonAsync<JsonObject>())!["code"]!;

    async Task<(string Uid, string Email, HttpClient Http)> Register(string name)
    {
        var email = NewEmail(); var http = app.CreateClient();
        var res = await http.PostAsJsonAsync("/api/auth/register", new { email, password = "secret1", name, termsVersion = Terms.Version });
        var body = (await res.Content.ReadFromJsonAsync<JsonObject>())!;
        http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", (string)body["token"]!);
        await Act(http, "profile.ensure", new { });
        return ((string)body["user"]!["uid"]!, email, http);
    }
    static async Task Act(HttpClient http, string name, object args)
    {
        var res = await http.PostAsJsonAsync("/api/act/" + name, args);
        Assert.True(res.IsSuccessStatusCode, name + ": " + await res.Content.ReadAsStringAsync());
    }
    static Task<HttpResponseMessage> Mail(HttpClient http, string email, string lang = "en") => http.PostAsJsonAsync("/api/share-email", new { email, lang });

    [Fact]
    public async Task Forgot_password_emails_a_link_that_sets_a_new_password_once()
    {
        var p = await Register("Sam");
        Assert.Equal(HttpStatusCode.OK, (await app.CreateClient().PostAsJsonAsync("/api/auth/reset", new { email = p.Email })).StatusCode);

        var (from, to, msg) = Assert.Single(smtp.Mail);
        Assert.Equal((From, p.Email), (from, to));
        Assert.Equal(("Tickwise", From), (msg.From.Mailboxes.Single().Name, msg.From.Mailboxes.Single().Address));
        Assert.Equal($"|{From}|mail-secret", smtp.Login);
        Assert.Equal("Reset your Tickwise password", msg.Subject);
        var code = Uri.UnescapeDataString(Regex.Match(msg.TextBody, @"https://tickwise\.example/new-password/\?reset=(\S+)").Groups[1].Value);
        Assert.NotEmpty(code);
        // the designed version: the headline, a button that opens the link, and the logo sent along inside the email
        Assert.Contains("Let’s get you back in", WebUtility.HtmlDecode(msg.HtmlBody));
        Assert.Contains("<a href=\"https://tickwise.example/new-password/?reset=" + Uri.EscapeDataString(code), msg.HtmlBody);
        var logo = Assert.Single(msg.BodyParts.OfType<MimeKit.MimePart>(), x => x.ContentType.MimeType == "image/png");
        Assert.Contains("cid:" + logo.ContentId, msg.HtmlBody);
        Assert.False(logo.IsAttachment);

        var http = app.CreateClient();
        // opening the link says whose it is, as often as it is opened, without using it up
        for (int i = 0; i < 2; i++)
            Assert.Equal(p.Email, (string?)(await (await http.PostAsJsonAsync("/api/auth/reset/check", new { code })).Content.ReadFromJsonAsync<JsonObject>())!["email"]);
        // saving signs this person in, and signs the account out where it was open before
        var done = (await (await http.PostAsJsonAsync("/api/auth/reset/confirm", new { code, password = "brand-new" })).Content.ReadFromJsonAsync<JsonObject>())!;
        Assert.Equal(p.Email, (string?)done["user"]!["email"]);
        Assert.Equal(HttpStatusCode.Unauthorized, (await p.Http.GetAsync("/api/auth/me")).StatusCode);
        var here = app.CreateClient();
        here.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", (string)done["token"]!);
        Assert.Equal(HttpStatusCode.OK, (await here.GetAsync("/api/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await http.PostAsJsonAsync("/api/auth/signin", new { email = p.Email, password = "brand-new" })).StatusCode);
        Assert.Equal("auth/invalid-action-code", await Code(await http.PostAsJsonAsync("/api/auth/reset/confirm", new { code, password = "again-new" })));
        Assert.Equal("auth/invalid-action-code", await Code(await http.PostAsJsonAsync("/api/auth/reset/check", new { code })));
        Assert.Equal("auth/invalid-action-code", await Code(await http.PostAsJsonAsync("/api/auth/reset/check", new { })));
    }

    [Fact]
    public async Task An_unknown_address_gets_no_email_and_the_same_answer()
    {
        Assert.Equal(HttpStatusCode.OK, (await app.CreateClient().PostAsJsonAsync("/api/auth/reset", new { email = NewEmail() })).StatusCode);
        Assert.Empty(smtp.Mail);
    }

    [Fact]
    public async Task One_address_gets_at_most_five_password_emails_an_hour()
    {
        var p = await Register("Sam"); var http = app.CreateClient();
        for (int i = 0; i < 5; i++) Assert.Equal(HttpStatusCode.OK, (await http.PostAsJsonAsync("/api/auth/reset", new { email = p.Email, lang = "ar" })).StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, (await http.PostAsJsonAsync("/api/auth/reset", new { email = p.Email })).StatusCode);
        Assert.Equal(5, smtp.Mail.Count);
        Assert.Contains("dir=\"rtl\"", smtp.Mail[0].Message.HtmlBody);
        Assert.Contains("لنُعِدك إلى حسابك", WebUtility.HtmlDecode(smtp.Mail[0].Message.HtmlBody));
    }

    [Fact]
    public async Task Sharing_emails_tell_members_and_invited_people_what_they_can_open()
    {
        var sam = await Register("Sam <b>Lee</b>"); var mia = await Register("Mia");
        await Act(sam.Http, "list.create", new { id = "camp1", name = "Camp {link} food", type = "shopping", emoji = "🛒" });
        await Act(sam.Http, "share.add", new { email = mia.Email, list = "camp1", role = "view" });
        Assert.Equal(HttpStatusCode.OK, (await Mail(sam.Http, mia.Email)).StatusCode);

        var (from, to, msg) = Assert.Single(smtp.Mail);
        Assert.Equal((From, mia.Email), (from, to));
        Assert.Equal("Sam <b>Lee</b> shared lists with you on Tickwise", msg.Subject);
        Assert.Contains("Hi Mia,", msg.TextBody);
        Assert.Contains("• Camp {link} food — View only", msg.TextBody);
        Assert.Contains("https://tickwise.example/", msg.TextBody);
        Assert.DoesNotContain("<b>Lee", msg.HtmlBody);
        var html = WebUtility.HtmlDecode(msg.HtmlBody);
        Assert.Contains("Sam <b>Lee</b> shared “Camp {link} food” with you", html);
        Assert.Contains("Hi Mia,", html);
        Assert.Contains("🛒", html);
        Assert.Contains("View only means", html);
        Assert.DoesNotContain("Where you can edit", html);

        var guest = NewEmail();
        await Act(sam.Http, "share.add", new { email = guest, list = "camp1", role = "edit" });
        await Act(sam.Http, "list.create", new { id = "weight1", name = "My weight", type = "weight", emoji = "scale" });
        await Act(sam.Http, "invite.setAccess", new { email = guest, list = "weight1", role = "edit" });
        Assert.Equal(HttpStatusCode.OK, (await Mail(sam.Http, guest)).StatusCode);
        Assert.Equal(guest, smtp.Mail[1].To);
        Assert.Contains("https://tickwise.example/?invite=" + Uri.EscapeDataString(guest), smtp.Mail[1].Message.TextBody);
        Assert.Contains("Can edit", smtp.Mail[1].Message.TextBody);
        html = WebUtility.HtmlDecode(smtp.Mail[1].Message.HtmlBody);
        Assert.Contains("shared 2 lists with you", html);
        Assert.Contains("⚖️", html);   // the weight tracker's icon is kept as the word "scale"
        Assert.Contains("Create a free account", html);
    }

    [Theory]
    [InlineData("🧳", "🧳")]
    [InlineData("scale", "⚖️")]
    [InlineData(null, "🛒")]
    [InlineData("<img>", "🛒")]
    [InlineData("call 0123", "🛒")]
    public void Only_an_icon_is_shown_as_a_lists_icon(string? saved, string shown) => Assert.Equal(shown, EmailHtml.Icon(saved));

    [Fact]
    public void A_sharing_email_fits_any_number_of_lists()
    {
        for (int n = 1; n <= 7; n++)
        {
            var html = EmailHtml.Share("Sam Lee", "Mia", "mia@example.com", [.. Enumerable.Range(1, n).Select(i => new EmailHtml.Shared("🛒", "List " + i, true))], "https://tickwise.example/", false, false);
            Assert.Equal(n, Regex.Count(html, "class=\"tile\""));
            Assert.Equal((n + 2) / 3 * 3 - n, Regex.Count(html, "class=\"gap\" width=\"32%\""));
            Assert.Contains(">SL</div>", html);
        }
    }

    [Fact]
    public async Task Sharing_emails_need_a_sign_in_a_share_and_are_limited()
    {
        var sam = await Register("Sam");
        Assert.Equal(HttpStatusCode.Unauthorized, (await Mail(app.CreateClient(), NewEmail())).StatusCode);
        for (int i = 0; i < 3; i++) Assert.Equal("not-shared", await Code(await Mail(sam.Http, NewEmail())));
        var over = await Mail(sam.Http, NewEmail());
        Assert.Equal((HttpStatusCode.TooManyRequests, "too-many-requests"), (over.StatusCode, await Code(over)));
        Assert.Empty(smtp.Mail);
    }

    [Fact]
    public async Task A_refused_email_is_reported()
    {
        var sam = await Register("Sam"); var guest = NewEmail();
        await Act(sam.Http, "list.create", new { id = "camp1", name = "Camp", type = "shopping", emoji = "🛒" });
        await Act(sam.Http, "share.add", new { email = guest, list = "camp1", role = "edit" });
        smtp.Refuse = true;
        Assert.Equal("email-failed", await Code(await Mail(sam.Http, guest)));
    }

    [Fact]
    public async Task Without_a_mail_server_sharing_emails_say_not_available()
    {
        var http = baseApp.CreateClient(); var email = NewEmail();
        var body = (await (await http.PostAsJsonAsync("/api/auth/register", new { email, password = "secret1", name = "Sam", termsVersion = Terms.Version })).Content.ReadFromJsonAsync<JsonObject>())!;
        http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", (string)body["token"]!);
        Assert.Equal("email-unavailable", await Code(await Mail(http, NewEmail())));
    }
}
