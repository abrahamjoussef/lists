using System.Text.RegularExpressions;
using System.Threading.RateLimiting;
using MailKit.Net.Smtp;
using MailKit.Security;
using MimeKit;

namespace SharedLists.Auth;

public interface IEmailSender
{
    bool Enabled { get; }
    Task SendAsync(string to, string subject, string text, string html);
}

/// <summary>Used until an email service is set up: "Forgot password" says it's not available.</summary>
public sealed class NoEmailSender : IEmailSender
{
    public bool Enabled => false;
    public Task SendAsync(string to, string subject, string text, string html) => throw new InvalidOperationException("Email is not set up");
}

/// <summary>
/// The Email section of the settings. From is in appsettings.json; Host and Password belong in the server's own
/// settings (appsettings.Production.json or Email__Password), never in the repository.
/// </summary>
public sealed class EmailSettings
{
    public string Host { get; set; } = "";
    /// <summary>587 (STARTTLS) or 465 (TLS from the start).</summary>
    public int Port { get; set; } = 587;
    /// <summary>The mailbox to sign in to; the From address when empty.</summary>
    public string User { get; set; } = "";
    public string Password { get; set; } = "";
    public string From { get; set; } = "";
    public string FromName { get; set; } = "Tickwise";
    /// <summary>False only for a mail server on this same machine (or a test); otherwise the connection must be encrypted.</summary>
    public bool Tls { get; set; } = true;

    public bool Ready => Host.Length > 0 && From.Length > 0;
}

/// <summary>Sends every email the app sends, from the one address in Email:From, through the mailbox's own mail server.</summary>
public sealed class SmtpEmailSender(EmailSettings settings) : IEmailSender
{
    public bool Enabled => true;

    public async Task SendAsync(string to, string subject, string text, string html)
    {
        var msg = new MimeMessage();
        msg.From.Add(new MailboxAddress(settings.FromName, settings.From));
        msg.To.Add(new MailboxAddress("", to));
        msg.Subject = subject;
        var body = new BodyBuilder { TextBody = text, HtmlBody = html };
        if (html.Contains("cid:" + EmailHtml.LogoId))
        {
            // the logo travels inside the email, so it shows even where pictures from the internet are blocked
            var logo = body.LinkedResources.Add("tickwise.png", EmailHtml.Logo, new ContentType("image", "png"));
            logo.ContentId = EmailHtml.LogoId;
            logo.ContentDisposition = new ContentDisposition(ContentDisposition.Inline) { FileName = "tickwise.png" };
        }
        msg.Body = body.ToMessageBody();

        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(30));
        using var smtp = new SmtpClient();
        var security = !settings.Tls ? SecureSocketOptions.None
            : settings.Port == 465 ? SecureSocketOptions.SslOnConnect : SecureSocketOptions.StartTls;
        await smtp.ConnectAsync(settings.Host, settings.Port, security, cts.Token);
        if (settings.Password.Length > 0)
            await smtp.AuthenticateAsync(settings.User.Length > 0 ? settings.User : settings.From, settings.Password, cts.Token);
        await smtp.SendAsync(new SmtpSendRequest(msg), cts.Token);
        await smtp.DisconnectAsync(true, cts.Token);
    }
}

/// <summary>At most 5 password emails an hour to one address, so nobody can flood someone's mailbox with them.</summary>
public sealed class ResetEmailLimit
{
    readonly PartitionedRateLimiter<string> perAddress = PartitionedRateLimiter.Create<string, string>(email =>
        RateLimitPartition.GetFixedWindowLimiter(email, _ => new FixedWindowRateLimiterOptions { PermitLimit = 5, Window = TimeSpan.FromHours(1) }));
    public bool Allow(string email) { using var l = perAddress.AttemptAcquire(email); return l.IsAcquired; }
}

/// <summary>Fills the {name} parts of an email's wording (Texts, page "app"). The HTML version is made in EmailHtml.cs.</summary>
public static partial class EmailText
{
    /// <summary>In one pass, so a list called "{link}" stays just that.</summary>
    public static string Fill(string template, IReadOnlyDictionary<string, string> parts) =>
        PartRx().Replace(template, m => parts.TryGetValue(m.Groups[1].Value, out var v) ? v : m.Value);

    /// <summary>A name someone typed, for use in an email: one line, not endless.</summary>
    public static string Name(string? s)
    {
        s = SpaceRx().Replace(s ?? "", " ").Trim();
        return s.Length > 80 ? s[..80] + "…" : s;
    }

    [GeneratedRegex(@"\{(\w+)\}")] private static partial Regex PartRx();
    [GeneratedRegex(@"[\s\p{C}]+")] private static partial Regex SpaceRx();
}
