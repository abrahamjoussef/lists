using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using SharedLists.Auth;
using Xunit;

namespace SharedLists.Tests;

public sealed class AppFactory : WebApplicationFactory<Program>
{
    protected override void ConfigureWebHost(IWebHostBuilder b)
    {
        // the example project settings from https://github.com/firebase/scrypt
        b.UseSetting("FirebaseHash:SignerKey", "jxspr8Ki0RYycVU8zykbdLGjFQ3McFUH0uiiTvC8pVMXAn210wjLNmdZJzxUECKbm0QsEmYUSDzZvpjeJ9WmXA==");
        b.UseSetting("FirebaseHash:SaltSeparator", "Bw==");
        b.UseSetting("FirebaseHash:Rounds", "8");
        b.UseSetting("FirebaseHash:MemCost", "14");
        b.UseSetting("Auth:AttemptsPerMinute", "100000");
    }
}

public class ApiTests(AppFactory f) : IClassFixture<AppFactory>
{
    record Person(string Uid, string Email, HttpClient Http);

    static string NewEmail() => $"p{Guid.NewGuid():N}@example.com";

    async Task<Person> Register(string? email = null, string name = "Sam")
    {
        email ??= NewEmail();
        var http = f.CreateClient();
        var res = await http.PostAsJsonAsync("/api/auth/register", new { email, password = "secret1", name });
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var body = (await res.Content.ReadFromJsonAsync<JsonObject>())!;
        http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", (string)body["token"]!);
        return new Person((string)body["user"]!["uid"]!, email, http);
    }

    static Task<HttpResponseMessage> Write(Person p, string path, string op, object? data = null) =>
        p.Http.PostAsJsonAsync("/api/write", new { path, op, data });

    static async Task<JsonObject?> Read(Person p, string path)
    {
        var res = await p.Http.GetAsync("/api/doc?path=" + Uri.EscapeDataString(path));
        res.EnsureSuccessStatusCode();
        return (await res.Content.ReadFromJsonAsync<JsonObject>())!["data"] as JsonObject;
    }

    static async Task<string?> Code(HttpResponseMessage res) => (string?)(await res.Content.ReadFromJsonAsync<JsonObject>())?["code"];

    // ---- accounts ----

    [Fact]
    public async Task Register_sign_in_and_profile()
    {
        var email = NewEmail();
        var p = await Register(email, "Dana");
        var me = (await p.Http.GetFromJsonAsync<JsonObject>("/api/auth/me"))!;
        Assert.Equal("Dana", (string)me["displayName"]!);
        Assert.Equal(28, ((string)me["uid"]!).Length);

        var anon = f.CreateClient();
        var res = await anon.PostAsJsonAsync("/api/auth/signin", new { email = email.ToUpperInvariant(), password = "secret1" });
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        res = await anon.PostAsJsonAsync("/api/auth/signin", new { email, password = "wrong!!" });
        Assert.Equal("auth/invalid-credential", await Code(res));
        res = await anon.PostAsJsonAsync("/api/auth/signin", new { email = NewEmail(), password = "secret1" });
        Assert.Equal("auth/invalid-credential", await Code(res));

        res = await p.Http.PostAsJsonAsync("/api/auth/profile", new { displayName = "Dana B" });
        Assert.Equal("Dana B", (string)(await res.Content.ReadFromJsonAsync<JsonObject>())!["displayName"]!);
    }

    [Fact]
    public async Task Register_errors_use_the_codes_the_app_knows()
    {
        var email = NewEmail();
        await Register(email);
        var anon = f.CreateClient();
        Assert.Equal("auth/email-already-in-use", await Code(await anon.PostAsJsonAsync("/api/auth/register", new { email, password = "secret1", name = "X" })));
        Assert.Equal("auth/weak-password", await Code(await anon.PostAsJsonAsync("/api/auth/register", new { email = NewEmail(), password = "123", name = "X" })));
        Assert.Equal("auth/invalid-email", await Code(await anon.PostAsJsonAsync("/api/auth/register", new { email = "nope", password = "secret1", name = "X" })));
    }

    [Fact]
    public async Task Sign_out_ends_the_session()
    {
        var p = await Register();
        Assert.Equal(HttpStatusCode.OK, (await p.Http.PostAsync("/api/auth/signout", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await p.Http.GetAsync("/api/auth/me")).StatusCode);
    }

    [Fact]
    public async Task Accounts_from_firebase_keep_their_password_and_are_upgraded()
    {
        var accounts = f.Services.GetRequiredService<IAccountStore>();
        var email = NewEmail();
        await accounts.CreateAsync(new Account("fbUid0000000000000000000001", email, "Old",
            "fbscrypt:42xEC+ixf3L2lw==:lSrfV15cpx95/sZS2W9c9Kp6i/LVgQNDNC/qzrCnh1SAyZvqmZqAjTdn3aoItz+VHjoZilo78198JAdRuid5lQ==", DateTime.UtcNow));
        var anon = f.CreateClient();
        Assert.Equal("auth/invalid-credential", await Code(await anon.PostAsJsonAsync("/api/auth/signin", new { email, password = "nope123" })));
        var res = await anon.PostAsJsonAsync("/api/auth/signin", new { email, password = "user1password" });
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.Equal("fbUid0000000000000000000001", (string)(await res.Content.ReadFromJsonAsync<JsonObject>())!["user"]!["uid"]!);
        Assert.StartsWith("pbkdf2:", (await accounts.FindByEmailAsync(email))!.PasswordHash);
        res = await anon.PostAsJsonAsync("/api/auth/signin", new { email, password = "user1password" });
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
    }

    [Fact]
    public async Task Forgot_password_says_not_available_until_email_is_set_up()
    {
        var res = await f.CreateClient().PostAsJsonAsync("/api/auth/reset", new { email = NewEmail() });
        Assert.Equal("auth/operation-not-allowed", await Code(res));
    }

    [Fact]
    public async Task Data_needs_a_sign_in()
    {
        var anon = f.CreateClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await anon.GetAsync("/api/doc?path=users/x")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anon.PostAsJsonAsync("/api/write", new { path = "users/x", op = "set", data = new { } })).StatusCode);
    }

    // ---- write semantics ----

    [Fact]
    public async Task Set_merge_update_delete_behave_like_before()
    {
        var p = await Register();
        var path = $"ulists/{p.Uid}/items/i1";
        await Write(p, path, "set", new { name = "Milk", qty = 1, meta = new { a = 1, b = 2 } });
        await Write(p, path, "merge", new { qty = 2, meta = new { b = 3, c = 4 } });
        var d = (await Read(p, path))!;
        Assert.Equal(2, (int)d["qty"]!);
        Assert.Equal(1, (int)d["meta"]!["a"]!);
        Assert.Equal(3, (int)d["meta"]!["b"]!);

        await Write(p, path, "update", new { meta = new { z = 1 } });   // update replaces the field
        d = (await Read(p, path))!;
        Assert.Null(d["meta"]!["a"]);
        Assert.Equal("Milk", (string)d["name"]!);

        await Write(p, path, "merge", new { name = new Dictionary<string, bool> { ["$delete"] = true } });
        Assert.False((await Read(p, path))!.ContainsKey("name"));

        var res = await Write(p, $"ulists/{p.Uid}/items/missing", "update", new { qty = 1 });
        Assert.Equal("not-found", await Code(res));

        await Write(p, path, "delete");
        Assert.Null(await Read(p, path));
        var list = await p.Http.GetFromJsonAsync<JsonObject>($"/api/docs?collection=ulists/{p.Uid}/items");
        Assert.Empty(list!["docs"]!.AsArray());
    }

    // ---- sharing rules ----

    [Fact]
    public async Task Lists_are_private_until_shared()
    {
        var a = await Register(); var b = await Register();
        await Write(a, $"users/{a.Uid}", "merge", new { name = "A" });
        await Write(a, $"ulists/{a.Uid}/items/i1", "set", new { name = "Bread" });

        Assert.Equal(HttpStatusCode.Forbidden, (await b.Http.GetAsync($"/api/doc?path=users/{a.Uid}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await b.Http.GetAsync($"/api/docs?collection=ulists/{a.Uid}/items")).StatusCode);
        Assert.Equal("permission-denied", await Code(await Write(b, $"ulists/{a.Uid}/items/i2", "set", new { name = "x" })));
        Assert.Equal("permission-denied", await Code(await Write(b, $"users/{a.Uid}", "merge", new { name = "hacked" })));
    }

    [Fact]
    public async Task Edit_and_view_access_per_list()
    {
        var a = await Register(); var b = await Register();
        await Write(a, $"ulists/{a.Uid}/lists/trip", "set", new { name = "Trip" });
        await Write(a, $"users/{a.Uid}", "merge", new { access = new Dictionary<string, object> { [b.Uid] = new { main = "edit", trip = "view" } } });

        Assert.Equal(HttpStatusCode.OK, (await Write(b, $"ulists/{a.Uid}/items/i1", "set", new { name = "Eggs" })).StatusCode);
        Assert.Equal("Eggs", (string)(await Read(a, $"ulists/{a.Uid}/items/i1"))!["name"]!);

        Assert.Equal("Trip", (string)(await Read(b, $"ulists/{a.Uid}/lists/trip"))!["name"]!);
        Assert.Equal("permission-denied", await Code(await Write(b, $"ulists/{a.Uid}/lists/trip/items/x", "set", new { name = "x" })));
        // only the owner renames or deletes a list, even with edit access
        Assert.Equal("permission-denied", await Code(await Write(b, $"ulists/{a.Uid}/lists/main", "merge", new { name = "Mine" })));
        // and only the owner sees the list of lists
        Assert.Equal(HttpStatusCode.Forbidden, (await b.Http.GetAsync($"/api/docs?collection=ulists/{a.Uid}/lists")).StatusCode);
    }

    [Fact]
    public async Task Invites_before_an_account_exists()
    {
        var a = await Register(); var email = NewEmail();
        await Write(a, $"users/{a.Uid}", "merge", new { invites = new Dictionary<string, object> { [email] = new { lists = new { main = "view" } } } });
        await Write(a, $"invites/{email}/from/{a.Uid}", "set", new { name = "A", lists = new { main = "view" } });
        await Write(a, $"ulists/{a.Uid}/items/i1", "set", new { name = "Tea" });

        var c = await Register(email);
        var inv = await c.Http.GetFromJsonAsync<JsonObject>($"/api/docs?collection=invites/{email}/from");
        Assert.Single(inv!["docs"]!.AsArray());
        Assert.Equal("Tea", (string)(await Read(c, $"ulists/{a.Uid}/items/i1"))!["name"]!);
        Assert.Equal("permission-denied", await Code(await Write(c, $"ulists/{a.Uid}/items/i2", "set", new { name = "x" })));
        // nobody else can read that invite list
        var d = await Register();
        Assert.Equal(HttpStatusCode.Forbidden, (await d.Http.GetAsync($"/api/docs?collection=invites/{email}/from")).StatusCode);
    }

    [Fact]
    public async Task Email_lookup_entries_belong_to_their_owner()
    {
        var a = await Register(); var b = await Register();
        Assert.Equal(HttpStatusCode.OK, (await Write(a, $"emails/{a.Email}", "set", new { uid = a.Uid, name = "A" })).StatusCode);
        Assert.Equal(a.Uid, (string)(await Read(b, $"emails/{a.Email}"))!["uid"]!);
        Assert.Equal("permission-denied", await Code(await Write(b, $"emails/{a.Email}", "set", new { uid = b.Uid })));
        Assert.Equal("permission-denied", await Code(await Write(b, $"emails/{NewEmail()}", "set", new { uid = a.Uid })));
        Assert.Equal(HttpStatusCode.Forbidden, (await b.Http.GetAsync("/api/docs?collection=emails")).StatusCode);
    }

    [Fact]
    public async Task Bad_paths_are_refused()
    {
        var p = await Register();
        Assert.Equal(HttpStatusCode.BadRequest, (await p.Http.GetAsync("/api/doc?path=users")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await p.Http.GetAsync("/api/doc?path=users/../x")).StatusCode);
        Assert.Equal("permission-denied", await Code(await Write(p, "other/x", "set", new { a = 1 })));
    }

    // ---- live updates ----

    HubConnection Hub(Person p) => new HubConnectionBuilder()
        .WithUrl(new Uri(f.Server.BaseAddress, "hub"), o =>
        {
            o.HttpMessageHandlerFactory = _ => f.Server.CreateHandler();
            o.AccessTokenProvider = () => Task.FromResult(p.Http.DefaultRequestHeaders.Authorization?.Parameter);
            o.Transports = Microsoft.AspNetCore.Http.Connections.HttpTransportType.LongPolling;
        })
        .Build();

    [Fact]
    public async Task Watchers_hear_about_changes_they_may_see()
    {
        var a = await Register(); var b = await Register(); var stranger = await Register();
        await Write(a, $"users/{a.Uid}", "merge", new { access = new Dictionary<string, object> { [b.Uid] = new { main = "edit" } } });

        await using var hub = Hub(b);
        var got = new TaskCompletionSource<string>();
        hub.On<string>("changed", p => got.TrySetResult(p));
        await hub.StartAsync();
        Assert.True(await hub.InvokeAsync<bool>("Watch", $"ulists/{a.Uid}/items"));

        await Write(a, $"ulists/{a.Uid}/items/i9", "set", new { name = "Jam" });
        Assert.Equal($"ulists/{a.Uid}/items/i9", await got.Task.WaitAsync(TimeSpan.FromSeconds(10)));

        await using var hub2 = Hub(stranger);
        await hub2.StartAsync();
        Assert.False(await hub2.InvokeAsync<bool>("Watch", $"ulists/{a.Uid}/items"));
    }
}
