using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using SharedLists.Auth;
using Microsoft.Extensions.DependencyInjection;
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
        Assert.Equal(2, D("people", "total"));
        Assert.Equal(2, D("people", "new7"));
        Assert.Equal(2, D("people", "active1"));
        Assert.Equal(1, D("content", "lists"));       // Trip: new accounts have no main list
        Assert.Equal(1, D("content", "notebooks"));
        Assert.Equal(1, D("content", "notes"));
        Assert.Equal(1, D("content", "items"));       // budget amounts are counted on their own, not as items
        Assert.Equal(1, D("content", "budgets"));
        Assert.Equal(2, D("content", "amounts"));
        Assert.Equal(1, D("sharing", "links"));
        Assert.Equal(1, D("sharing", "shared"));
        Assert.Equal(1, D("sharing", "invites"));
        Assert.Equal(1, D("sharing", "invited"));
        // nine changes saved by Ann; Bob's profile.ensure is the app's housekeeping, not a change
        Assert.Equal(9, D("changes", "week"));
        Assert.Equal(9, D("changes", "today"));
        var daily = (JsonArray)after["daily"]!;
        Assert.Equal(30, daily.Count);
        Assert.True((int)daily[29]!["signups"]! >= 2);
        Assert.True((int)daily[29]!["changes"]! >= 9);
        Assert.NotNull(after["trackedSince"]);

        var row = await UserRow(boss, ann.Email);
        Assert.Equal("Ann", (string)row["name"]!);
        Assert.Equal(1, (int)row["lists"]!); Assert.Equal(1, (int)row["notebooks"]!); Assert.Equal(1, (int)row["people"]!);
        Assert.Equal(1, (int)row["budgets"]!); Assert.Equal(2, (int)row["amounts"]!); Assert.Equal(1, (int)row["items"]!);
        Assert.Equal(9, (int)row["changes7"]!);
        Assert.False((bool)row["banned"]!); Assert.NotNull(row["lastSeen"]);
    }

    [Fact]
    public async Task Stats_count_split_costs_archived_and_the_newer_features()
    {
        var boss = await Register(Boss, "Boss");
        var before = await Ok(boss.Http.GetAsync("/api/admin/stats"));
        var ann = await Register(name: "Ann");
        static string Jpeg(int size) { var b = new byte[size]; Array.Fill(b, (byte)7); b[0] = 0xFF; b[1] = 0xD8; b[2] = 0xFF; return Convert.ToBase64String(b); }

        await Ok(Act(ann, "list.create", new { id = "trip", name = "Trip", type = "split", currency = "SAR" }));
        await Ok(Act(ann, "entry.add", new { owner = ann.Uid, list = "trip", id = "e1", name = "Taxi", amount = 40 }));
        await Ok(Act(ann, "list.create", new { id = "pk", name = "Beach", type = "packing" }));
        await Ok(Act(ann, "item.add", new { owner = ann.Uid, list = "pk", id = "i1", name = "Water", qty = 2, unit = "l" }));
        await Ok(Act(ann, "item.add", new { owner = ann.Uid, list = "pk", id = "i2", name = "Sun cream", qty = 1 }));
        await Ok(Act(ann, "item.update", new { owner = ann.Uid, list = "pk", id = "i2", repeat = "month" }));
        // v129: times are for the Reminders page only
        await Ok(Act(ann, "item.add", new { owner = ann.Uid, list = "reminders", id = "r1", name = "Call mum", qty = 1 }));
        await Ok(Act(ann, "item.update", new { owner = ann.Uid, list = "reminders", id = "r1", due = DateTimeOffset.UtcNow.AddDays(3).ToUnixTimeMilliseconds() }));
        await Ok(Act(ann, "item.assign", new { owner = ann.Uid, list = "pk", id = "i1", uid = ann.Uid }));
        await Ok(Act(ann, "photo.add", new { owner = ann.Uid, list = "pk", id = "ph1", item = "i1", data = Jpeg(5000), thumb = Jpeg(500) }));
        await Ok(Act(ann, "template.save", new { owner = ann.Uid, list = "pk", id = "t1", name = "Beach" }));
        await Ok(Act(ann, "list.create", new { id = "old", name = "Old", type = "todo" }));
        await Ok(Act(ann, "list.archive", new { id = "old", archived = true }));
        using var phone = System.Security.Cryptography.ECDiffieHellman.Create(System.Security.Cryptography.ECCurve.NamedCurves.nistP256);
        var q = phone.ExportParameters(false).Q;
        Assert.True((await ann.Http.PostAsJsonAsync("/api/push/subscribe", new { endpoint = "https://push.example.com/" + ann.Uid,
            p256dh = SharedLists.WebPush.B64([4, .. q.X!, .. q.Y!]), auth = SharedLists.WebPush.B64(new byte[16]) })).IsSuccessStatusCode);

        var after = await Ok(boss.Http.GetAsync("/api/admin/stats"));
        int D(string a, string b) => (int)after[a]![b]! - (int)before[a]![b]!;
        Assert.Equal(1, D("content", "splits"));
        Assert.Equal(1, D("content", "splitAmounts"));
        Assert.Equal(0, D("content", "budgets"));     // split costs aren't budgets any more
        Assert.Equal(0, D("content", "amounts"));
        Assert.Equal(2, D("content", "lists"));       // Beach and the archived Old
        Assert.Equal(2, D("content", "items"));       // amounts on split costs aren't items
        Assert.Equal(1, D("features", "archived")); Assert.Equal(1, D("features", "archivedLists"));
        Assert.Equal(1, D("features", "photos"));
        Assert.Equal(0, D("features", "due")); Assert.Equal(0, D("features", "overdue"));   // v129: list items have no times; reminders count on their own
        Assert.Equal(1, D("features", "assigned")); Assert.Equal(1, D("features", "repeating")); Assert.Equal(1, D("features", "withUnit"));
        Assert.Equal(1, D("features", "templates")); Assert.Equal(1, D("features", "templatePeople"));
        Assert.Equal(1, D("features", "pushPeople")); Assert.Equal(1, D("features", "pushDevices"));
        Assert.True((int)after["changes"]!["groups"]!["photos"]! >= 1);
        Assert.True((int)after["changes"]!["groups"]!["templates"]! >= 1);

        var row = await UserRow(boss, ann.Email);
        Assert.Equal(1, (int)row["splits"]!); Assert.Equal(1, (int)row["splitAmounts"]!); Assert.Equal(0, (int)row["budgets"]!);
        Assert.Equal(1, (int)row["archived"]!); Assert.Equal(1, (int)row["photos"]!); Assert.Equal(0, (int)row["due"]!);
        Assert.Equal(1, (int)row["assigned"]!); Assert.Equal(1, (int)row["repeating"]!); Assert.Equal(1, (int)row["templates"]!);
        Assert.Equal(1, (int)row["pushDevices"]!);
    }

    [Fact]
    public async Task Changes_count_saved_actions_not_records_touched()
    {
        var boss = await Register(Boss, "Boss");
        var ann = await Register(name: "Ann");
        var before = await Ok(boss.Http.GetAsync("/api/admin/stats"));
        // opening the app (profile.ensure) and reading notifications touch records but aren't changes
        for (int i = 0; i < 3; i++) await Ok(Act(ann, "profile.ensure", new { }));
        await Ok(Act(ann, "inbox.read", new { all = true }));
        // the same item edited three times is three changes
        await Ok(Act(ann, "list.create", new { id = "shop", name = "Shop", type = "shopping" }));
        await Ok(Act(ann, "item.add", new { owner = ann.Uid, list = "shop", id = "i1", name = "Milk", qty = 1 }));
        await Ok(Act(ann, "item.update", new { owner = ann.Uid, list = "shop", id = "i1", name = "Oat milk" }));
        await Ok(Act(ann, "item.update", new { owner = ann.Uid, list = "shop", id = "i1", name = "Soy milk" }));
        // a refused action isn't counted
        Assert.False((await Act(ann, "item.update", new { owner = ann.Uid, list = "shop", id = "nope", name = "x" })).IsSuccessStatusCode);

        var after = await Ok(boss.Http.GetAsync("/api/admin/stats"));
        Assert.Equal(4, (int)after["changes"]!["week"]! - (int)before["changes"]!["week"]!);
        Assert.Equal(3, (int)after["changes"]!["groups"]!["items"]! - ((int?)before["changes"]!["groups"]!["items"] ?? 0));
        Assert.Equal(4, (int)(await UserRow(boss, ann.Email))["changes7"]!);
    }

    [Fact]
    public async Task Leftovers_and_settled_invites_are_not_counted()
    {
        var boss = await Register(Boss, "Boss");
        var ann = await Register(name: "Ann");
        await Ok(Act(ann, "profile.ensure", new { }));
        var before = await Ok(boss.Http.GetAsync("/api/admin/stats"));
        await Ok(Act(ann, "list.create", new { id = "gone", name = "Gone", type = "todo" }));
        await Ok(Act(ann, "item.add", new { owner = ann.Uid, list = "gone", id = "i1", name = "A", qty = 1 }));
        await Ok(Act(ann, "item.add", new { owner = ann.Uid, list = "gone", id = "i2", name = "B", qty = 1 }));
        await Ok(Act(ann, "item.tick", new { owner = ann.Uid, list = "gone", id = "i2", done = true, day = "2026-12-02" }));
        var mid = await Ok(boss.Http.GetAsync("/api/admin/stats"));
        Assert.Equal(2, (int)mid["content"]!["items"]! - (int)before["content"]!["items"]!);
        Assert.Equal(1, (int)mid["content"]!["itemsDone"]! - (int)before["content"]!["itemsDone"]!);
        await Ok(Act(ann, "list.delete", new { id = "gone" }));

        // an invite whose person has signed up since, before Ann's app turned it into a share
        var later = NewEmail();
        await Ok(Act(ann, "list.create", new { id = "trip", name = "Trip", type = "packing" }));
        await Ok(Act(ann, "share.add", new { email = later, role = "view", list = "trip" }));
        Assert.Equal(1, (int)(await Ok(boss.Http.GetAsync("/api/admin/stats")))["sharing"]!["invited"]! - (int)before["sharing"]!["invited"]!);
        await Register(later, "Later");

        var after = await Ok(boss.Http.GetAsync("/api/admin/stats"));
        Assert.Equal((int)before["content"]!["items"]!, (int)after["content"]!["items"]!);
        Assert.Equal((int)before["content"]!["lists"]! + 1, (int)after["content"]!["lists"]!);
        Assert.Equal((int)before["sharing"]!["invited"]!, (int)after["sharing"]!["invited"]!);
    }

    [Fact]
    public async Task People_who_stopped_opening_the_app_are_counted_and_listed()
    {
        var boss = await Register(Boss, "Boss");
        var fresh = await Register(name: "Fay New");
        var before = await Ok(boss.Http.GetAsync("/api/admin/stats"));
        var accounts = f.Services.GetRequiredService<IAccountStore>();
        var old = DateTime.UtcNow.AddDays(-40);
        Account Old(string hash) => new("old" + Guid.NewGuid().ToString("N"), NewEmail(), "Old", hash, old);
        Account gone = Old("x"), banned = Old(Account.BannedPrefix + "x"), young = Old("x") with { CreatedAt = DateTime.UtcNow.AddDays(-5) };
        foreach (var a in new[] { gone, banned, young }) Assert.True(await accounts.CreateAsync(a));

        // only the one who joined over 30 days ago, isn't banned and never came back
        var after = await Ok(boss.Http.GetAsync("/api/admin/stats"));
        Assert.Equal((int)before["people"]!["away"]! + 1, (int)after["people"]!["away"]!);
        var r = await Ok(boss.Http.GetAsync("/api/admin/users?filter=away"));
        var uids = ((JsonArray)r["users"]!).Select(u => (string)u!["uid"]!).ToList();
        Assert.Contains(gone.Uid, uids);
        foreach (var uid in new[] { banned.Uid, young.Uid, fresh.Uid }) Assert.DoesNotContain(uid, uids);
        Assert.Equal((int)after["people"]!["away"]!, (int)r["counts"]!["away"]!);
    }

    [Fact]
    public async Task People_can_be_filtered_and_sorted()
    {
        var boss = await Register(Boss, "Boss");
        var zed = await Register(name: "Zed Busy");
        var amy = await Register(name: "Amy Quiet");
        await Ok(Act(zed, "list.create", new { id = "a", name = "A", type = "todo" }));
        await Ok(Act(zed, "item.add", new { owner = zed.Uid, list = "a", id = "i1", name = "x", qty = 1 }));
        await Ok(boss.Http.PostAsJsonAsync($"/api/admin/users/{amy.Uid}/ban", new { reason = "" }));

        var banned = await Ok(boss.Http.GetAsync("/api/admin/users?filter=banned"));
        Assert.Contains(((JsonArray)banned["users"]!), r => (string)r!["uid"]! == amy.Uid);
        Assert.All((JsonArray)banned["users"]!, r => Assert.True((bool)r!["banned"]!));
        Assert.True((int)banned["counts"]!["banned"]! >= 1);
        var admins = await Ok(boss.Http.GetAsync("/api/admin/users?filter=admins"));
        Assert.All((JsonArray)admins["users"]!, r => Assert.True((bool)r!["admin"]!));
        var busy = await Ok(boss.Http.GetAsync("/api/admin/users?sort=changes"));
        var first = ((JsonArray)busy["users"]!)[0]!;
        Assert.True((int)first["changes7"]! >= 2);
        var byName = ((JsonArray)(await Ok(boss.Http.GetAsync("/api/admin/users?sort=name&q=quiet")))["users"]!);
        Assert.Equal(amy.Uid, (string)byName.Single()!["uid"]!);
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
        // and nothing of hers is left in the activity records
        var store = f.Services.GetRequiredService<SharedLists.Data.IDocumentStore>();
        foreach (var (_, day) in await store.ListAsync("activity"))
            Assert.DoesNotContain(ann.Uid, day.ToJsonString());
        // the email can be used for a new account
        res = await f.CreateClient().PostAsJsonAsync("/api/auth/register", new { email = ann.Email, password = "secret2", name = "Ann", termsVersion = Terms.Version });
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
    }

    [Fact]
    public async Task Super_admin_resets_a_password_typed_or_made_and_the_person_is_signed_out()
    {
        var boss = await Register(Boss, "Boss");
        var sam = await Register();
        Assert.True((bool)(await Ok(boss.Http.GetAsync("/api/admin/users")))["canResetPasswords"]!);

        // typed by the admin: nothing comes back, old password stops working, sessions end
        var r = await Ok(boss.Http.PostAsJsonAsync($"/api/admin/users/{sam.Uid}/password", new { password = "fresh-pass" }));
        Assert.Null(r["password"]);
        Assert.Equal(HttpStatusCode.Unauthorized, (await sam.Http.GetAsync("/api/auth/me")).StatusCode);
        var anon = f.CreateClient();
        Assert.NotEqual(HttpStatusCode.OK, (await anon.PostAsJsonAsync("/api/auth/signin", new { email = sam.Email, password = "secret1" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await anon.PostAsJsonAsync("/api/auth/signin", new { email = sam.Email, password = "fresh-pass" })).StatusCode);

        // too short
        var res = await boss.Http.PostAsJsonAsync($"/api/admin/users/{sam.Uid}/password", new { password = "abc" });
        Assert.Equal("auth/weak-password", await Code(res));

        // made by the server: shown once, readable, works for sign-in
        r = await Ok(boss.Http.PostAsJsonAsync($"/api/admin/users/{sam.Uid}/password", new { password = "" }));
        var made = (string)r["password"]!;
        Assert.Matches("^[a-zA-Z2-9]{4}-[a-zA-Z2-9]{4}-[a-zA-Z2-9]{4}$", made);
        Assert.Equal(HttpStatusCode.OK, (await anon.PostAsJsonAsync("/api/auth/signin", new { email = sam.Email, password = made })).StatusCode);

        // logged without the password
        var log = await Ok(boss.Http.GetAsync("/api/admin/log"));
        var mine = ((JsonArray)log["entries"]!).Where(e => (string)e!["uid"]! == sam.Uid).ToList();
        Assert.Equal(["password", "password"], mine.Select(e => (string)e!["action"]!));
        Assert.DoesNotContain(made, log.ToJsonString());
        Assert.DoesNotContain("fresh-pass", log.ToJsonString());
    }

    [Fact]
    public async Task A_new_password_does_not_lift_a_ban()
    {
        var boss = await Register(Boss, "Boss");
        var sam = await Register();
        await Ok(boss.Http.PostAsJsonAsync($"/api/admin/users/{sam.Uid}/ban", new { reason = "spam" }));
        await Ok(boss.Http.PostAsJsonAsync($"/api/admin/users/{sam.Uid}/password", new { password = "fresh-pass" }));
        var anon = f.CreateClient();
        var res = await anon.PostAsJsonAsync("/api/auth/signin", new { email = sam.Email, password = "fresh-pass" });
        Assert.Equal("auth/user-disabled", await Code(res));
        await Ok(boss.Http.PostAsJsonAsync($"/api/admin/users/{sam.Uid}/unban", new { }));
        Assert.Equal(HttpStatusCode.OK, (await anon.PostAsJsonAsync("/api/auth/signin", new { email = sam.Email, password = "fresh-pass" })).StatusCode);
    }

    [Fact]
    public async Task Only_super_admins_reset_passwords_and_never_an_admins()
    {
        var boss = await Register(Boss, "Boss");
        var helper = await Register(NewEmail(), "Helper");
        await Ok(boss.Http.PostAsJsonAsync("/api/admin/admins", new { email = helper.Email }));   // an admin, not a super admin
        var sam = await Register();

        Assert.False((bool)(await Ok(helper.Http.GetAsync("/api/admin/users")))["canResetPasswords"]!);
        var res = await helper.Http.PostAsJsonAsync($"/api/admin/users/{sam.Uid}/password", new { password = "fresh-pass" });
        Assert.Equal(HttpStatusCode.Forbidden, res.StatusCode);
        Assert.Equal("super-admin-only", await Code(res));
        res = await sam.Http.PostAsJsonAsync($"/api/admin/users/{sam.Uid}/password", new { password = "fresh-pass" });
        Assert.Equal(HttpStatusCode.Forbidden, res.StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await f.CreateClient().PostAsJsonAsync("/api/auth/signin", new { email = sam.Email, password = "secret1" })).StatusCode);

        // a super admin can't reset another admin's password, or their own, from here
        foreach (var uid in new[] { helper.Uid, boss.Uid })
            Assert.Equal("admin-protected", await Code(await boss.Http.PostAsJsonAsync($"/api/admin/users/{uid}/password", new { password = "fresh-pass" })));
    }
}
