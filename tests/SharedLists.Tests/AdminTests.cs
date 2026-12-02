using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using SharedLists.Auth;
using Xunit;

namespace SharedLists.Tests;

public class AdminTests(AppFactory f) : IClassFixture<AppFactory>
{
    public const string Boss = "boss@example.com";
    record Person(string Uid, string Email, HttpClient Http);

    static string NewEmail() => $"p{Guid.NewGuid():N}@example.com";

    async Task<Person> Register(string? email = null, string name = "Sam")
    {
        email ??= NewEmail();
        var http = f.CreateClient();
        var res = await http.PostAsJsonAsync("/api/auth/register", new { email, password = "secret1", name, termsVersion = Terms.Version });
        if (res.StatusCode != HttpStatusCode.OK)   // the admin account is shared by the tests in this class
            res = await http.PostAsJsonAsync("/api/auth/signin", new { email, password = "secret1" });
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var body = (await res.Content.ReadFromJsonAsync<JsonObject>())!;
        http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", (string)body["token"]!);
        return new Person((string)body["user"]!["uid"]!, email, http);
    }

    static async Task<JsonObject> Ok(Task<HttpResponseMessage> call)
    {
        var res = await call;
        var body = await res.Content.ReadAsStringAsync();
        Assert.True(res.IsSuccessStatusCode, body);
        return JsonNode.Parse(body is "" ? "{}" : body)!.AsObject();
    }
    static async Task<string?> Code(HttpResponseMessage res) => (string?)(await res.Content.ReadFromJsonAsync<JsonObject>())?["code"];
    static Task<HttpResponseMessage> Act(Person p, string name, object args) => p.Http.PostAsJsonAsync("/api/act/" + name, args);

    async Task<JsonObject> UserRow(Person admin, string email)
    {
        var r = await Ok(admin.Http.GetAsync("/api/admin/users?q=" + Uri.EscapeDataString(email)));
        return (JsonObject)((JsonArray)r["users"]!).Single()!;
    }

    [Fact]
    public async Task Only_admins_reach_the_admin_api_and_me_says_who_is_admin()
    {
        var sam = await Register();
        foreach (var path in new[] { "/api/admin/stats", "/api/admin/users", "/api/admin/log" })
            Assert.Equal(HttpStatusCode.Forbidden, (await sam.Http.GetAsync(path)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await f.CreateClient().GetAsync("/api/admin/stats")).StatusCode);
        Assert.False((bool)(await Ok(sam.Http.GetAsync("/api/auth/me")))["admin"]!);

        var boss = await Register(Boss, "Boss");
        Assert.True((bool)(await Ok(boss.Http.GetAsync("/api/auth/me")))["admin"]!);
        await Ok(boss.Http.GetAsync("/api/admin/stats"));
    }

    [Fact]
    public async Task Stats_count_people_lists_notebooks_budgets_notes_and_shares()
    {
        var boss = await Register(Boss, "Boss");
        var before = await Ok(boss.Http.GetAsync("/api/admin/stats"));

        var ann = await Register(name: "Ann"); var bob = await Register(name: "Bob");
        await Ok(Act(ann, "list.create", new { id = "trip", name = "Trip", type = "packing" }));
        await Ok(Act(ann, "item.add", new { owner = ann.Uid, list = "trip", id = "i1", name = "Socks", qty = 1 }));
        await Ok(Act(ann, "list.create", new { id = "nb", name = "Recipes", type = "notes" }));
        await Ok(Act(ann, "note.create", new { owner = ann.Uid, list = "nb", id = "n1", title = "Soup", body = "x" }));
        await Ok(Act(ann, "list.create", new { id = "bud", name = "Pocket money", type = "budget", limit = 500 }));
        await Ok(Act(ann, "entry.add", new { owner = ann.Uid, list = "bud", id = "e1", name = "Coffee", amount = 12.5 }));
        await Ok(Act(ann, "entry.add", new { owner = ann.Uid, list = "bud", id = "e2", name = "Bus", amount = 4 }));
        await Ok(Act(bob, "profile.ensure", new { }));
        await Ok(Act(ann, "share.add", new { email = bob.Email, role = "edit", list = "trip" }));
        await Ok(Act(ann, "share.add", new { email = NewEmail(), role = "view", list = "nb" }));   // not signed up: an invite

        var after = await Ok(boss.Http.GetAsync("/api/admin/stats"));
        int D(string a, string b) => (int)after[a]![b]! - (int)before[a]![b]!;
        Assert.Equal(2, D("users", "total"));
        Assert.Equal(2, D("users", "new7"));
        Assert.Equal(2, D("active", "day"));
        Assert.Equal(1, D("content", "lists"));       // Trip: new accounts have no main list
        Assert.Equal(1, D("content", "notebooks"));
        Assert.Equal(1, D("content", "notes"));
        Assert.Equal(1, D("content", "items"));       // budget amounts are counted on their own, not as items
        Assert.Equal(1, D("content", "budgets"));
        Assert.Equal(2, D("content", "amounts"));
        Assert.Equal(1, D("sharing", "shares"));
        Assert.Equal(1, D("sharing", "invites"));
        Assert.Equal(30, ((JsonArray)after["signups"]!).Count);
        Assert.True((int)after["signups"]![29]!["count"]! >= 2);

        var row = await UserRow(boss, ann.Email);
        Assert.Equal("Ann", (string)row["name"]!);
        Assert.Equal(1, (int)row["lists"]!); Assert.Equal(1, (int)row["notebooks"]!); Assert.Equal(1, (int)row["people"]!);
        Assert.Equal(1, (int)row["budgets"]!); Assert.Equal(2, (int)row["amounts"]!); Assert.Equal(1, (int)row["items"]!);
        Assert.False((bool)row["banned"]!); Assert.NotNull(row["lastSeen"]);
    }

    [Fact]
    public async Task Ban_signs_out_and_blocks_sign_in_until_unbanned()
    {
        var boss = await Register(Boss, "Boss");
        var sam = await Register(name: "Sam");
        await Ok(boss.Http.PostAsJsonAsync($"/api/admin/users/{sam.Uid}/ban", new { reason = "spam" }));

        Assert.Equal(HttpStatusCode.Unauthorized, (await sam.Http.GetAsync("/api/auth/me")).StatusCode);
        var anon = f.CreateClient();
        var res = await anon.PostAsJsonAsync("/api/auth/signin", new { email = sam.Email, password = "secret1" });
        Assert.Equal("auth/user-disabled", await Code(res));
        // a wrong password doesn't tell anyone the account exists and is banned
        res = await anon.PostAsJsonAsync("/api/auth/signin", new { email = sam.Email, password = "wrong!!" });
        Assert.Equal("auth/invalid-credential", await Code(res));
        var row = await UserRow(boss, sam.Email);
        Assert.True((bool)row["banned"]!); Assert.Equal("spam", (string)row["banReason"]!);

        await Ok(boss.Http.PostAsJsonAsync($"/api/admin/users/{sam.Uid}/unban", new { }));
        res = await anon.PostAsJsonAsync("/api/auth/signin", new { email = sam.Email, password = "secret1" });
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);   // same password as before

        var log = await Ok(boss.Http.GetAsync("/api/admin/log"));
        var mine = ((JsonArray)log["entries"]!).Where(e => (string)e!["uid"]! == sam.Uid).Select(e => (string)e!["action"]!).ToList();
        Assert.Equal(["unban", "ban"], mine);   // newest first
    }

    [Fact]
    public async Task Sign_out_everywhere_ends_sessions_but_not_the_account()
    {
        var boss = await Register(Boss, "Boss");
        var sam = await Register();
        await Ok(boss.Http.PostAsJsonAsync($"/api/admin/users/{sam.Uid}/signout", new { }));
        Assert.Equal(HttpStatusCode.Unauthorized, (await sam.Http.GetAsync("/api/auth/me")).StatusCode);
        var res = await f.CreateClient().PostAsJsonAsync("/api/auth/signin", new { email = sam.Email, password = "secret1" });
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
    }

    [Fact]
    public async Task Admins_cannot_ban_or_delete_themselves_or_another_admin()
    {
        var boss = await Register(Boss, "Boss");
        var other = await Register("second-admin@example.com", "Other");
        foreach (var uid in new[] { boss.Uid, other.Uid })
        {
            var res = await boss.Http.PostAsJsonAsync($"/api/admin/users/{uid}/ban", new { reason = "" });
            Assert.Equal("admin-protected", await Code(res));
            res = await boss.Http.PostAsJsonAsync($"/api/admin/users/{uid}/delete", new { confirm = uid == boss.Uid ? Boss : other.Email });
            Assert.Equal("admin-protected", await Code(res));
        }
        Assert.Equal(HttpStatusCode.NotFound, (await boss.Http.PostAsJsonAsync("/api/admin/users/nobody/ban", new { })).StatusCode);
    }

    [Fact]
    public async Task Delete_needs_the_email_and_removes_the_account_its_data_and_its_shares()
    {
        var boss = await Register(Boss, "Boss");
        var ann = await Register(name: "Ann"); var bob = await Register(name: "Bob");
        await Ok(Act(ann, "profile.ensure", new { })); await Ok(Act(bob, "profile.ensure", new { }));
        await Ok(Act(ann, "list.create", new { id = "trip", name = "Trip", type = "packing" }));
        await Ok(Act(ann, "item.add", new { owner = ann.Uid, list = "trip", id = "i1", name = "Tent", qty = 1 }));
        await Ok(Act(ann, "share.add", new { email = bob.Email, role = "edit", list = "trip" }));
        await Ok(Act(bob, "share.add", new { email = ann.Email, role = "view" }));   // Bob also has Ann in his People
        Assert.NotNull((await Ok(bob.Http.GetAsync($"/api/doc?path=users/{bob.Uid}/sharedWithMe/{ann.Uid}")))["data"] as JsonObject);

        var res = await boss.Http.PostAsJsonAsync($"/api/admin/users/{ann.Uid}/delete", new { confirm = "someone@else.com" });
        Assert.Equal("confirm-mismatch", await Code(res));
        var r = await Ok(boss.Http.PostAsJsonAsync($"/api/admin/users/{ann.Uid}/delete", new { confirm = ann.Email.ToUpperInvariant() }));
        Assert.True((int)r["removed"]! >= 5);

        Assert.Equal(HttpStatusCode.Unauthorized, (await ann.Http.GetAsync("/api/auth/me")).StatusCode);
        res = await f.CreateClient().PostAsJsonAsync("/api/auth/signin", new { email = ann.Email, password = "secret1" });
        Assert.Equal("auth/invalid-credential", await Code(res));
        // Bob no longer sees Ann's list, and Ann is gone from his People
        Assert.Null((await Ok(bob.Http.GetAsync($"/api/doc?path=users/{bob.Uid}/sharedWithMe/{ann.Uid}")))["data"] as JsonObject);
        var bobProfile = (JsonObject)(await Ok(bob.Http.GetAsync($"/api/doc?path=users/{bob.Uid}")))["data"]!;
        Assert.False((bobProfile["members"] as JsonObject)?.ContainsKey(ann.Uid) ?? false);
        Assert.Empty(((JsonArray)(await Ok(boss.Http.GetAsync("/api/admin/users?q=" + ann.Email)))["users"]!));
        // the email can be used for a new account
        res = await f.CreateClient().PostAsJsonAsync("/api/auth/register", new { email = ann.Email, password = "secret2", name = "Ann", termsVersion = Terms.Version });
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
    }
}
