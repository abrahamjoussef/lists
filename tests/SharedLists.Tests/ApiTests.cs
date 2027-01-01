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
        b.UseSetting("ImportedPasswordHash:SignerKey", "jxspr8Ki0RYycVU8zykbdLGjFQ3McFUH0uiiTvC8pVMXAn210wjLNmdZJzxUECKbm0QsEmYUSDzZvpjeJ9WmXA==");
        b.UseSetting("ImportedPasswordHash:SaltSeparator", "Bw==");
        b.UseSetting("ImportedPasswordHash:Rounds", "8");
        b.UseSetting("ImportedPasswordHash:MemCost", "14");
        b.UseSetting("Auth:AttemptsPerMinute", "100000");
        b.UseSetting("Admin:Emails", AdminTests.Boss + ", second-admin@example.com");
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
        var res = await http.PostAsJsonAsync("/api/auth/register", new { email, password = "secret1", name, termsVersion = Terms.Version });
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var body = (await res.Content.ReadFromJsonAsync<JsonObject>())!;
        http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", (string)body["token"]!);
        return new Person((string)body["user"]!["uid"]!, email, http);
    }

    static Task<HttpResponseMessage> Act(Person p, string name, object args) => p.Http.PostAsJsonAsync("/api/act/" + name, args);

    static async Task<JsonObject> Ok(Task<HttpResponseMessage> call)
    {
        var res = await call;
        var body = await res.Content.ReadAsStringAsync();
        Assert.True(res.IsSuccessStatusCode, body);
        return JsonNode.Parse(body)!.AsObject();
    }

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
        Assert.Equal("auth/email-already-in-use", await Code(await anon.PostAsJsonAsync("/api/auth/register", new { email, password = "secret1", name = "X", termsVersion = Terms.Version })));
        Assert.Equal("auth/weak-password", await Code(await anon.PostAsJsonAsync("/api/auth/register", new { email = NewEmail(), password = "123", name = "X", termsVersion = Terms.Version })));
        Assert.Equal("auth/invalid-email", await Code(await anon.PostAsJsonAsync("/api/auth/register", new { email = "nope", password = "secret1", name = "X", termsVersion = Terms.Version })));
    }

    [Fact]
    public async Task Sign_up_needs_the_current_terms_and_records_them()
    {
        var anon = f.CreateClient();
        var email = NewEmail();
        // not ticked (or an old app that doesn't send it), and an older version of the terms: no account is made
        Assert.Equal("auth/terms-required", await Code(await anon.PostAsJsonAsync("/api/auth/register", new { email, password = "secret1", name = "X" })));
        Assert.Equal("auth/terms-required", await Code(await anon.PostAsJsonAsync("/api/auth/register", new { email, password = "secret1", name = "X", termsVersion = "2000-01-01" })));
        var accounts = f.Services.GetRequiredService<IAccountStore>();
        Assert.Null(await accounts.FindByEmailAsync(email));

        var before = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        var p = await Register(email);
        var store = f.Services.GetRequiredService<SharedLists.Data.IDocumentStore>();
        var rec = (await store.GetAsync(Terms.DocPath(p.Uid)))!;
        Assert.Equal(Terms.Version, (string)rec["version"]!);
        Assert.InRange((long)rec["acceptedAt"]!, before, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());

        // only the server reads and writes the record
        Assert.Equal(HttpStatusCode.Forbidden, (await p.Http.GetAsync("/api/doc?path=" + Uri.EscapeDataString(Terms.DocPath(p.Uid)))).StatusCode);
    }

    [Fact]
    public async Task Config_gives_the_contact_email_to_anyone()
    {
        var c = (await f.CreateClient().GetFromJsonAsync<JsonObject>("/api/config"))!;
        Assert.Contains("@", (string)c["contactEmail"]!);
    }

    [Fact]
    public async Task Changing_the_password_needs_the_current_one_and_keeps_only_this_device_signed_in()
    {
        var p = await Register();
        var other = f.CreateClient();
        var signedIn = (await (await other.PostAsJsonAsync("/api/auth/signin", new { email = p.Email, password = "secret1" })).Content.ReadFromJsonAsync<JsonObject>())!;
        other.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", (string)signedIn["token"]!);
        Task<HttpResponseMessage> Change(HttpClient http, string? current, string? password) => http.PostAsJsonAsync("/api/auth/password", new { current, password });

        Assert.Equal(HttpStatusCode.Unauthorized, (await Change(f.CreateClient(), "secret1", "brand-new")).StatusCode);
        Assert.Equal("auth/invalid-credential", await Code(await Change(p.Http, "wrong-one", "brand-new")));
        Assert.Equal("auth/invalid-credential", await Code(await Change(p.Http, null, "brand-new")));
        Assert.Equal("auth/weak-password", await Code(await Change(p.Http, "secret1", "short")));
        Assert.Equal(HttpStatusCode.OK, (await other.GetAsync("/api/auth/me")).StatusCode);   // nothing changed so far

        Assert.Equal(HttpStatusCode.OK, (await Change(p.Http, "secret1", "brand-new")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await p.Http.GetAsync("/api/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await other.GetAsync("/api/auth/me")).StatusCode);
        Assert.Equal("auth/invalid-credential", await Code(await f.CreateClient().PostAsJsonAsync("/api/auth/signin", new { email = p.Email, password = "secret1" })));
        Assert.Equal(HttpStatusCode.OK, (await f.CreateClient().PostAsJsonAsync("/api/auth/signin", new { email = p.Email, password = "brand-new" })).StatusCode);
    }

    [Fact]
    public async Task Sign_out_ends_the_session()
    {
        var p = await Register();
        Assert.Equal(HttpStatusCode.OK, (await p.Http.PostAsync("/api/auth/signout", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await p.Http.GetAsync("/api/auth/me")).StatusCode);
    }

    [Fact]
    public async Task Imported_accounts_keep_their_password_and_are_upgraded()
    {
        var accounts = f.Services.GetRequiredService<IAccountStore>();
        var email = NewEmail();
        await accounts.CreateAsync(new Account("oldUid000000000000000000001", email, "Old",
            "fbscrypt:42xEC+ixf3L2lw==:lSrfV15cpx95/sZS2W9c9Kp6i/LVgQNDNC/qzrCnh1SAyZvqmZqAjTdn3aoItz+VHjoZilo78198JAdRuid5lQ==", DateTime.UtcNow));
        var anon = f.CreateClient();
        Assert.Equal("auth/invalid-credential", await Code(await anon.PostAsJsonAsync("/api/auth/signin", new { email, password = "nope123" })));
        var res = await anon.PostAsJsonAsync("/api/auth/signin", new { email, password = "user1password" });
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.Equal("oldUid000000000000000000001", (string)(await res.Content.ReadFromJsonAsync<JsonObject>())!["user"]!["uid"]!);
        Assert.StartsWith("pbkdf2:", (await accounts.FindByEmailAsync(email))!.PasswordHash);
        res = await anon.PostAsJsonAsync("/api/auth/signin", new { email, password = "user1password" });
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
    }

    [Fact]
    public async Task Imported_hash_settings_are_still_read_under_their_older_name()
    {
        // the live app has them as FirebaseHash__*; they keep working until renamed to ImportedPasswordHash__*
        using var old = new WebApplicationFactory<Program>().WithWebHostBuilder(b =>
        {
            b.UseSetting("FirebaseHash:SignerKey", "jxspr8Ki0RYycVU8zykbdLGjFQ3McFUH0uiiTvC8pVMXAn210wjLNmdZJzxUECKbm0QsEmYUSDzZvpjeJ9WmXA==");
            b.UseSetting("FirebaseHash:SaltSeparator", "Bw==");
            b.UseSetting("FirebaseHash:Rounds", "8");
            b.UseSetting("FirebaseHash:MemCost", "14");
        });
        var email = NewEmail();
        await old.Services.GetRequiredService<IAccountStore>().CreateAsync(new Account("oldUid000000000000000000002", email, "Old",
            "fbscrypt:42xEC+ixf3L2lw==:lSrfV15cpx95/sZS2W9c9Kp6i/LVgQNDNC/qzrCnh1SAyZvqmZqAjTdn3aoItz+VHjoZilo78198JAdRuid5lQ==", DateTime.UtcNow));
        var res = await old.CreateClient().PostAsJsonAsync("/api/auth/signin", new { email, password = "user1password" });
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
        Assert.Equal(HttpStatusCode.Unauthorized, (await anon.PostAsJsonAsync("/api/act/item.add", new { owner = "x", list = "main", id = "i", name = "x", qty = 1 })).StatusCode);
    }

    // ---- actions ----

    // an account made before new accounts started with no lists: its main list has no record until it is renamed
    Task OldAccount(Person p) => f.Services.GetRequiredService<SharedLists.Data.IDocumentStore>()
        .MutateAsync($"ulists/{p.Uid}/lists/main", _ => Task.FromResult<JsonObject?>(null));

    static object L(Person owner, string list = "main") => new { owner = owner.Uid, list };

    [Fact]
    public async Task A_new_account_starts_with_no_lists()
    {
        var p = await Register();
        // the main list is recorded as gone, so the app opens on "+ Create a list or notebook"
        var main = (await Read(p, $"ulists/{p.Uid}/lists/main"))!;
        Assert.True((bool)main["deleted"]!);
        Assert.True((bool)main["main"]!);
        // and "Main list" is free to use as a name
        await Ok(Act(p, "list.create", new { id = "l1", name = "Main list", type = "shopping" }));
    }

    [Fact]
    public async Task Raw_record_writes_are_gone()
    {
        var p = await Register();
        var res = await p.Http.PostAsJsonAsync("/api/write", new { path = $"users/{p.Uid}", op = "set", data = new { } });
        Assert.False(res.IsSuccessStatusCode);
        Assert.Equal("invalid-argument", await Code(await Act(p, "no.such.action", new { })));
    }

    [Fact]
    public async Task Profile_is_made_on_sign_in_and_old_member_fields_move()
    {
        var p = await Register(name: "Robin");
        var store = f.Services.GetRequiredService<SharedLists.Data.IDocumentStore>();
        await store.MutateAsync($"users/{p.Uid}", _ => Task.FromResult<JsonObject?>(new JsonObject { ["family"] = new JsonObject { ["u1"] = "Ann" }, ["familyEmails"] = new JsonObject { ["u1"] = "ann@x.com" } }));
        await Ok(Act(p, "profile.ensure", new { }));
        var prof = (await Read(p, $"users/{p.Uid}"))!;
        Assert.Equal("Robin", (string)prof["name"]!);
        Assert.Equal("Ann", (string)prof["members"]!["u1"]!);
        Assert.Null(prof["family"]);
        Assert.Equal(p.Uid, (string)(await Read(p, $"emails/{p.Email}"))!["uid"]!);
    }

    [Fact]
    public async Task Item_add_tick_untick_remove()
    {
        var p = await Register(name: "Dana");
        await Ok(Act(p, "item.add", new { owner = p.Uid, list = "main", id = "i1", name = "Milk", qty = 2, cat = "dairy", note = "1 L" }));
        var it = (await Read(p, $"ulists/{p.Uid}/items/i1"))!;
        Assert.Equal("Milk", (string)it["name"]!); Assert.Equal("Dana", (string)it["addedBy"]!); Assert.False((bool)it["done"]!);
        Assert.Equal("already-exists", await Code(await Act(p, "item.add", new { owner = p.Uid, list = "main", id = "i1", name = "x", qty = 1 })));

        await Ok(Act(p, "item.update", new { owner = p.Uid, list = "main", id = "i1", qty = 3, note = "2 L" }));
        Assert.Equal(3, (int)(await Read(p, $"ulists/{p.Uid}/items/i1"))!["qty"]!);

        var r = await Ok(Act(p, "item.tick", new { owner = p.Uid, list = "main", id = "i1", done = true, day = "2026-11-29" }));
        it = (await Read(p, $"ulists/{p.Uid}/items/i1"))!;
        Assert.True((bool)it["done"]!); Assert.Equal("Dana", (string)it["doneBy"]!);
        var trip = (await Read(p, $"ulists/{p.Uid}/trips/d-2026-11-29"))!;
        Assert.Equal("Milk", (string)trip["items"]!["i1"]!["name"]!);

        await Ok(Act(p, "item.tick", new { owner = p.Uid, list = "main", id = "i1", done = false, day = "2026-11-29" }));
        Assert.Null((await Read(p, $"ulists/{p.Uid}/trips/d-2026-11-29"))!["items"]!["i1"]);

        await Ok(Act(p, "items.remove", new { owner = p.Uid, list = "main", ids = new[] { "i1", "gone" } }));
        Assert.Null(await Read(p, $"ulists/{p.Uid}/items/i1"));
        Assert.Equal("Milk", (string)(await Read(p, $"ulists/{p.Uid}/meta/recent"))!["items"]![0]!["name"]!);
    }

    [Fact]
    public async Task Items_can_have_a_unit_and_part_quantities()
    {
        var p = await Register(name: "Dana");
        await Ok(Act(p, "item.add", new { owner = p.Uid, list = "main", id = "r1", name = "Rice", qty = 1.5, unit = "kg", cat = "pantry" }));
        var it = (await Read(p, $"ulists/{p.Uid}/items/r1"))!;
        Assert.Equal(1.5, (double)it["qty"]!); Assert.Equal("kg", (string)it["unit"]!);
        await Ok(Act(p, "item.update", new { owner = p.Uid, list = "main", id = "r1", qty = 500, unit = "g" }));
        it = (await Read(p, $"ulists/{p.Uid}/items/r1"))!;
        Assert.Equal(500, (double)it["qty"]!); Assert.Equal("g", (string)it["unit"]!);
        await Ok(Act(p, "item.tick", new { owner = p.Uid, list = "main", id = "r1", done = true, day = "2026-12-07" }));
        Assert.Equal("g", (string)(await Read(p, $"ulists/{p.Uid}/trips/d-2026-12-07"))!["items"]!["r1"]!["unit"]!);
        await Ok(Act(p, "item.update", new { owner = p.Uid, list = "main", id = "r1", unit = "" }));
        Assert.Equal("", (string)(await Read(p, $"ulists/{p.Uid}/items/r1"))!["unit"]!);
        // a plain item has no unit field at all
        await Ok(Act(p, "item.add", new { owner = p.Uid, list = "main", id = "m1", name = "Milk", qty = 1 }));
        Assert.Null((await Read(p, $"ulists/{p.Uid}/items/m1"))!["unit"]);
        Assert.Equal("invalid-argument", await Code(await Act(p, "item.add", new { owner = p.Uid, list = "main", id = "x1", name = "x", qty = 1, unit = "barrel" })));
        Assert.Equal("invalid-argument", await Code(await Act(p, "item.add", new { owner = p.Uid, list = "main", id = "x2", name = "x", qty = 10000 })));
        Assert.Equal("invalid-argument", await Code(await Act(p, "item.add", new { owner = p.Uid, list = "main", id = "x3", name = "x", qty = -1 })));
    }

    [Fact]
    public async Task A_repeating_item_comes_back_unticked_and_History_keeps_the_tick()
    {
        var p = await Register(name: "Dana");
        await Ok(Act(p, "item.add", new { owner = p.Uid, list = "main", id = "m1", name = "Milk", qty = 1 }));
        await Ok(Act(p, "item.update", new { owner = p.Uid, list = "main", id = "m1", repeat = "week" }));
        Assert.Equal("invalid-argument", await Code(await Act(p, "item.update", new { owner = p.Uid, list = "main", id = "m1", repeat = "yearly" })));
        // or on chosen days of the week, each once, in order
        foreach (var bad in new[] { "days:", "days:4,1", "days:1,1", "days:7", "days:1;2" })
            Assert.Equal("invalid-argument", await Code(await Act(p, "item.update", new { owner = p.Uid, list = "main", id = "m1", repeat = bad })));
        await Ok(Act(p, "item.update", new { owner = p.Uid, list = "main", id = "m1", repeat = "days:1,4" }));
        await Ok(Act(p, "item.update", new { owner = p.Uid, list = "main", id = "m1", repeat = "week" }));
        await Ok(Act(p, "item.tick", new { owner = p.Uid, list = "main", id = "m1", done = true, day = "2026-12-07" }));
        var doneAt = (double)(await Read(p, $"ulists/{p.Uid}/items/m1"))!["doneAt"]!;
        // a stale tick time changes nothing
        var r = await Ok(Act(p, "item.renew", new { owner = p.Uid, list = "main", id = "m1", doneAt = doneAt - 5 }));
        Assert.False((bool)r["result"]!["renewed"]!);
        r = await Ok(Act(p, "item.renew", new { owner = p.Uid, list = "main", id = "m1", doneAt }));
        Assert.True((bool)r["result"]!["renewed"]!);
        var it = (await Read(p, $"ulists/{p.Uid}/items/m1"))!;
        Assert.False((bool)it["done"]!); Assert.Equal("week", (string)it["repeat"]!);
        Assert.Equal("Milk", (string)(await Read(p, $"ulists/{p.Uid}/trips/d-2026-12-07"))!["items"]!["m1"]!["name"]!);
        // an item that doesn't repeat is not renewed
        await Ok(Act(p, "item.add", new { owner = p.Uid, list = "main", id = "b1", name = "Bread", qty = 1 }));
        await Ok(Act(p, "item.tick", new { owner = p.Uid, list = "main", id = "b1", done = true, day = "2026-12-07" }));
        var bAt = (double)(await Read(p, $"ulists/{p.Uid}/items/b1"))!["doneAt"]!;
        Assert.False((bool)(await Ok(Act(p, "item.renew", new { owner = p.Uid, list = "main", id = "b1", doneAt = bAt })))["result"]!["renewed"]!);
    }

    [Fact]
    public async Task Up_to_ten_things_are_pinned_my_own_and_shared_ones_and_only_I_see_them()
    {
        var p = await Register(name: "Dana"); var o = await Register(name: "Omar");
        await Ok(Act(p, "profile.ensure", new { }));
        async Task<string?> Pin(string owner, string list, bool on = true) { var r = await Act(p, "home.pin", new { owner, list, on }); return r.IsSuccessStatusCode ? null : await Code(r); }
        async Task<List<string>> Pins() => ((await Read(p, $"users/{p.Uid}/home/pins"))?["p"] as JsonObject)?.Select(x => x.Key).Order().ToList() ?? [];
        for (int i = 0; i < 11; i++) await Ok(Act(p, "list.create", new { id = "l" + i, name = "List " + i, type = "shopping" }));
        await Ok(Act(o, "list.create", new { id = "b", name = "Trip money", type = "budget" }));
        await Ok(Act(o, "list.create", new { id = "private", name = "Secret", type = "shopping" }));
        await Ok(Act(o, "share.add", new { email = p.Email, role = "view", list = "b" }));
        // what I can't see, what isn't there, and my own contacts (they show as people) can't be pinned
        Assert.Equal("permission-denied", await Pin(o.Uid, "private")); Assert.Equal("not-found", await Pin(p.Uid, "nope")); Assert.Equal("invalid-argument", await Pin(p.Uid, "reminders"));
        await Ok(Act(p, "list.create", new { id = "people", name = "Contacts", type = "contacts" })); Assert.Equal("invalid-argument", await Pin(p.Uid, "people"));
        // view only is enough, twice is once, and it can be undone
        Assert.Null(await Pin(o.Uid, "b")); Assert.Null(await Pin(o.Uid, "b")); Assert.Equal([$"{o.Uid}~b"], await Pins());
        for (int i = 0; i < 9; i++) Assert.Null(await Pin(p.Uid, "l" + i));
        Assert.Equal(10, (await Pins()).Count); Assert.Equal("too-many", await Pin(p.Uid, "l9")); Assert.Null(await Pin(p.Uid, "l0"));
        Assert.Null(await Pin(p.Uid, "l0", false)); Assert.Null(await Pin(p.Uid, "l9")); Assert.Equal("too-many", await Pin(p.Uid, "l10"));
        // one that is archived, deleted or no longer shared makes room
        await Ok(Act(p, "list.archive", new { id = "l1", archived = true }));
        Assert.Null(await Pin(p.Uid, "l10")); Assert.DoesNotContain($"{p.Uid}~l1", await Pins());
        Assert.Equal("archived", await Pin(p.Uid, "l1"));
        Assert.Equal("too-many", await Pin(p.Uid, "l0"));
        await Ok(Act(o, "share.setAccess", new { uid = p.Uid, list = "b", role = (string?)null }));
        Assert.Null(await Pin(p.Uid, "l0")); Assert.DoesNotContain($"{o.Uid}~b", await Pins());
        await Ok(Act(p, "list.delete", new { id = "l2" })); await Ok(Act(p, "list.create", new { id = "l12", name = "List 12", type = "shopping" }));
        Assert.Null(await Pin(p.Uid, "l12")); Assert.Equal(10, (await Pins()).Count);
        // unpinning works also without access, and nobody else reads my pins
        Assert.Null(await Pin(o.Uid, "b", false));
        Assert.NotEqual(HttpStatusCode.OK, (await o.Http.GetAsync("/api/doc?path=" + Uri.EscapeDataString($"users/{p.Uid}/home/pins"))).StatusCode);
    }

    [Fact]
    public async Task A_list_saved_as_a_template_starts_a_new_list_with_its_items()
    {
        var p = await Register(name: "Dana");
        await Ok(Act(p, "list.create", new { id = "pk", name = "Beach trip", emoji = "🧳", type = "packing" }));
        Assert.Equal("empty", await Code(await Act(p, "template.save", new { owner = p.Uid, list = "pk", id = "t1", name = "Beach" })));
        await Ok(Act(p, "item.add", new { owner = p.Uid, list = "pk", id = "a", name = "Sunscreen", qty = 2, cat = "other" }));
        await Ok(Act(p, "item.add", new { owner = p.Uid, list = "pk", id = "b", name = "Water", qty = 3, unit = "bottle", cat = "other" }));
        await Ok(Act(p, "item.tick", new { owner = p.Uid, list = "pk", id = "b", done = true, day = "2026-12-07" }));
        var r = await Ok(Act(p, "template.save", new { owner = p.Uid, list = "pk", id = "t1", name = "Beach" }));
        Assert.Equal(2, (int)r["result"]!["n"]!);
        var tpl = (await Read(p, $"users/{p.Uid}/templates/all"))!["t"]!["t1"]!;
        Assert.Equal("Beach", (string)tpl["name"]!); Assert.Equal("packing", (string)tpl["type"]!);

        await Ok(Act(p, "list.create", new { id = "pk2", name = "Beach again", emoji = "🧳", type = "packing", template = "t1" }));
        var docs = (await (await p.Http.GetAsync("/api/docs?collection=" + Uri.EscapeDataString($"ulists/{p.Uid}/lists/pk2/items"))).Content.ReadFromJsonAsync<JsonObject>())!["docs"]!.AsArray();
        var copied = docs.Select(d => d!["data"]!).ToList();
        Assert.Equal(["Sunscreen", "Water"], copied.Select(d => (string)d["name"]!).Order().ToArray());
        var water = copied.First(d => (string)d["name"]! == "Water");
        Assert.Equal("bottle", (string)water["unit"]!); Assert.Equal(3, (double)water["qty"]!); Assert.False((bool)water["done"]!);
        var other = await Register(name: "Omar");
        // someone else can't read my templates
        Assert.NotEqual(HttpStatusCode.OK, (await other.Http.GetAsync("/api/doc?path=" + Uri.EscapeDataString($"users/{p.Uid}/templates/all"))).StatusCode);

        await Ok(Act(p, "template.delete", new { id = "t1" }));
        Assert.Null((await Read(p, $"users/{p.Uid}/templates/all"))!["t"]!["t1"]);
        Assert.Equal("not-found", await Code(await Act(p, "list.create", new { id = "pk3", name = "Third", type = "packing", template = "t1" })));
    }

    [Fact]
    public async Task Actions_check_their_input()
    {
        var p = await Register();
        Assert.Equal("invalid-argument", await Code(await Act(p, "item.add", new { owner = p.Uid, list = "main", id = "a/b", name = "x", qty = 1 })));
        Assert.Equal("invalid-argument", await Code(await Act(p, "item.add", new { owner = p.Uid, list = "main", id = "ok", name = "", qty = 1 })));
        Assert.Equal("invalid-argument", await Code(await Act(p, "item.add", new { owner = p.Uid, list = "main", id = "ok", name = "x", qty = 0 })));
        Assert.Equal("invalid-argument", await Code(await Act(p, "item.tick", new { owner = p.Uid, list = "main", id = "ok", done = true, day = "yesterday" })));
        Assert.Equal("not-found", await Code(await Act(p, "item.update", new { owner = p.Uid, list = "main", id = "nope", qty = 1 })));
    }

    [Fact]
    public async Task Lists_are_private_until_shared()
    {
        var a = await Register(); var b = await Register();
        await Ok(Act(a, "item.add", new { owner = a.Uid, list = "main", id = "i1", name = "Bread", qty = 1 }));
        Assert.Equal(HttpStatusCode.Forbidden, (await b.Http.GetAsync($"/api/doc?path=users/{a.Uid}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await b.Http.GetAsync($"/api/docs?collection=ulists/{a.Uid}/items")).StatusCode);
        Assert.Equal("permission-denied", await Code(await Act(b, "item.add", new { owner = a.Uid, list = "main", id = "i2", name = "x", qty = 1 })));
        Assert.Equal("permission-denied", await Code(await Act(b, "items.remove", new { owner = a.Uid, list = "main", ids = new[] { "i1" } })));
    }

    [Fact]
    public async Task Sharing_with_an_account_per_list_edit_or_view()
    {
        var a = await Register(name: "Alex"); var b = await Register(name: "Bea");
        await Ok(Act(b, "profile.ensure", new { }));
        await Ok(Act(a, "list.create", new { id = "trip", name = "Trip", emoji = "🧳", type = "packing" }));
        var r = await Ok(Act(a, "share.add", new { email = b.Email, role = "edit", list = "main" }));
        Assert.Equal("shared", (string)r["result"]!["kind"]!);
        Assert.Equal("edit", (string)(await Read(b, $"users/{b.Uid}/sharedWithMe/{a.Uid}"))!["lists"]!["main"]!);
        Assert.Equal("already-member", await Code(await Act(a, "share.add", new { email = b.Email, role = "edit" })));

        await Ok(Act(b, "item.add", new { owner = a.Uid, list = "main", id = "i1", name = "Eggs", qty = 1 }));
        Assert.Equal("Bea", (string)(await Read(a, $"ulists/{a.Uid}/items/i1"))!["addedBy"]!);

        await Ok(Act(a, "share.setAccess", new { uid = b.Uid, list = "trip", role = "view" }));
        Assert.Equal("Trip", (string)(await Read(b, $"ulists/{a.Uid}/lists/trip"))!["name"]!);
        Assert.Equal("permission-denied", await Code(await Act(b, "item.add", new { owner = a.Uid, list = "trip", id = "x", name = "x", qty = 1 })));
        // edit access never lets someone change the list itself: list actions only touch your own lists
        await Ok(Act(b, "list.update", new { id = "main", name = "Mine" }));
        Assert.Null((await Read(a, $"ulists/{a.Uid}/lists/trip"))!["main"]);

        await Ok(Act(a, "share.setAccess", new { uid = b.Uid, list = "main", role = (string?)null }));
        Assert.Equal(HttpStatusCode.Forbidden, (await b.Http.GetAsync($"/api/docs?collection=ulists/{a.Uid}/items")).StatusCode);

        // sharing back with someone by account
        var back = await Ok(Act(b, "share.add", new { uid = a.Uid, role = "view", list = "main" }));
        Assert.Equal("Alex", (string)back["result"]!["name"]!);
        Assert.Equal("view", (string)(await Read(a, $"users/{a.Uid}/sharedWithMe/{b.Uid}"))!["lists"]!["main"]!);

        await Ok(Act(a, "member.remove", new { uid = b.Uid }));
        Assert.Null(await Read(b, $"users/{b.Uid}/sharedWithMe/{a.Uid}"));
        Assert.Equal(HttpStatusCode.Forbidden, (await b.Http.GetAsync($"/api/doc?path=ulists/{a.Uid}/lists/trip")).StatusCode);
    }

    [Fact]
    public async Task Invites_before_an_account_exists_then_settle()
    {
        var a = await Register(name: "Alex"); var email = NewEmail();
        await Ok(Act(a, "item.add", new { owner = a.Uid, list = "main", id = "i1", name = "Tea", qty = 1 }));
        var r = await Ok(Act(a, "share.add", new { email, role = "view", list = "main" }));
        Assert.Equal("invited", (string)r["result"]!["kind"]!);
        Assert.Equal("already-invited", await Code(await Act(a, "share.add", new { email, role = "view" })));

        var c = await Register(email, "Cleo");
        await Ok(Act(c, "profile.ensure", new { }));
        var inv = await c.Http.GetFromJsonAsync<JsonObject>($"/api/docs?collection=invites/{email}/from");
        Assert.Single(inv!["docs"]!.AsArray());
        Assert.Equal("Tea", (string)(await Read(c, $"ulists/{a.Uid}/items/i1"))!["name"]!);
        Assert.Equal("permission-denied", await Code(await Act(c, "item.add", new { owner = a.Uid, list = "main", id = "i2", name = "x", qty = 1 })));

        await Ok(Act(a, "invites.settle", new { }));
        var prof = (await Read(a, $"users/{a.Uid}"))!;
        Assert.Equal("Cleo", (string)prof["members"]![c.Uid]!);
        Assert.Equal("view", (string)prof["access"]![c.Uid]!["main"]!);
        Assert.Null(prof["invites"]![email]);
        Assert.Equal("view", (string)(await Read(c, $"users/{c.Uid}/sharedWithMe/{a.Uid}"))!["lists"]!["main"]!);
        Assert.Equal("Tea", (string)(await Read(c, $"ulists/{a.Uid}/items/i1"))!["name"]!);
    }

    [Fact]
    public async Task Invites_can_change_and_be_withdrawn()
    {
        var a = await Register(); var email = NewEmail();
        await Ok(Act(a, "share.add", new { email, role = "edit" }));
        await Ok(Act(a, "invite.setAccess", new { email, list = "main", role = "edit" }));
        Assert.Equal("edit", (string)(await Read(a, $"users/{a.Uid}"))!["invites"]![email]!["lists"]!["main"]!);
        await Ok(Act(a, "invite.remove", new { email }));
        Assert.Null((await Read(a, $"users/{a.Uid}"))!["invites"]![email]);
        Assert.Equal("own-email", await Code(await Act(a, "share.add", new { email = a.Email, role = "edit" })));
    }

    [Fact]
    public async Task Deleting_a_list_removes_its_items_history_and_access()
    {
        var a = await Register(); var b = await Register();
        await Ok(Act(b, "profile.ensure", new { }));
        await Ok(Act(a, "list.create", new { id = "party", name = "Party", emoji = "🎉", type = "event" }));
        await Ok(Act(a, "share.add", new { email = b.Email, role = "edit", list = "party" }));
        await Ok(Act(a, "item.add", new { owner = a.Uid, list = "party", id = "i1", name = "Cake", qty = 1 }));
        await Ok(Act(a, "item.tick", new { owner = a.Uid, list = "party", id = "i1", done = true, day = "2026-11-29" }));
        await Ok(Act(a, "list.delete", new { id = "party" }));
        Assert.Null(await Read(a, $"ulists/{a.Uid}/lists/party"));
        var left = await a.Http.GetFromJsonAsync<JsonObject>($"/api/docs?collection=ulists/{a.Uid}/lists/party/items");
        Assert.Empty(left!["docs"]!.AsArray());
        Assert.Null((await Read(a, $"users/{a.Uid}"))!["access"]![b.Uid]!["party"]);
        Assert.Null((await Read(b, $"users/{b.Uid}/sharedWithMe/{a.Uid}"))!["lists"]!["party"]);

        await Ok(Act(a, "list.delete", new { id = "main" }));
        Assert.True((bool)(await Read(a, $"ulists/{a.Uid}/lists/main"))!["deleted"]!);
    }

    [Fact]
    public async Task Renaming_reaches_the_people_I_share_with()
    {
        var a = await Register(name: "Alex"); var b = await Register();
        await Ok(Act(b, "profile.ensure", new { }));
        await Ok(Act(a, "share.add", new { email = b.Email, role = "edit", list = "main" }));
        await Ok(Act(a, "profile.rename", new { name = "Alexandra" }));
        Assert.Equal("Alexandra", (string)(await Read(b, $"users/{b.Uid}/sharedWithMe/{a.Uid}"))!["name"]!);
        Assert.Equal("Alexandra", (string)(await a.Http.GetFromJsonAsync<JsonObject>("/api/auth/me"))!["displayName"]!);
        Assert.Equal("invalid-argument", await Code(await Act(a, "profile.rename", new { name = "Al" })));
    }

    // ---- notes ----

    static async Task<JsonArray> Docs(Person p, string collection) =>
        (await p.Http.GetFromJsonAsync<JsonObject>("/api/docs?collection=" + Uri.EscapeDataString(collection)))!["docs"]!.AsArray();

    [Fact]
    public async Task Notes_keep_a_version_history_shared_with_members()
    {
        var a = await Register(name: "Alex"); var b = await Register(name: "Bea");
        await Ok(Act(b, "profile.ensure", new { }));
        await Ok(Act(a, "list.create", new { id = "ideas", name = "Ideas", emoji = "📝", type = "notes" }));
        await Ok(Act(a, "share.add", new { email = b.Email, role = "edit", list = "ideas" }));
        var n = $"ulists/{a.Uid}/lists/ideas/notes/n1";
        var at = new { owner = a.Uid, list = "ideas" };

        await Ok(Act(a, "note.create", new { at.owner, at.list, id = "n1", title = "Trip", body = "Flights" }));
        Assert.Equal("already-exists", await Code(await Act(a, "note.create", new { at.owner, at.list, id = "n1", title = "x" })));
        // the same person typing on keeps one version
        await Ok(Act(a, "note.save", new { at.owner, at.list, id = "n1", body = "Flights, hotel", @base = 1 }));
        Assert.Single(await Docs(a, n + "/versions"));
        // someone else's save is a new version; saving from an older rev says so but still saves
        var r = await Ok(Act(b, "note.save", new { at.owner, at.list, id = "n1", body = "Flights, hotel, car", @base = 2 }));
        Assert.False((bool)r["result"]!["conflict"]!);
        r = await Ok(Act(a, "note.save", new { at.owner, at.list, id = "n1", body = "Flights only", @base = 2 }));
        Assert.True((bool)r["result"]!["conflict"]!);
        var note = (await Read(b, n))!;
        Assert.Equal("Flights only", (string)note["body"]!); Assert.Equal("Alex", (string)note["updatedBy"]!); Assert.Equal(4, (int)note["rev"]!);
        var versions = await Docs(b, n + "/versions");
        Assert.Equal(["Flights, hotel", "Flights, hotel, car", "Flights only"], versions.Select(v => (string)v!["data"]!["body"]!));
        Assert.Equal(["Alex", "Bea", "Alex"], versions.Select(v => (string)v!["data"]!["by"]!));

        // nothing changed: no new version
        await Ok(Act(a, "note.save", new { at.owner, at.list, id = "n1", title = "Trip", body = "Flights only" }));
        Assert.Equal(3, (await Docs(a, n + "/versions")).Count);

        // restoring an earlier version adds it as a new one
        await Ok(Act(b, "note.restore", new { at.owner, at.list, id = "n1", version = 2 }));
        Assert.Equal("Flights, hotel, car", (string)(await Read(a, n))!["body"]!);
        var last = (await Read(a, n + "/versions/v000004"))!;
        Assert.Equal(2, (int)last["restored"]!); Assert.Equal("Bea", (string)last["by"]!);
        Assert.Equal("not-found", await Code(await Act(a, "note.restore", new { at.owner, at.list, id = "n1", version = 99 })));

        var events = (await Read(b, $"ulists/{a.Uid}/lists/ideas/meta/activity"))!["events"]!.AsArray();
        Assert.Equal(["restored", "edited", "edited", "created"], events.Select(e => (string)e!["kind"]!));

        // view-only members can read notes and their history but not change them
        await Ok(Act(a, "share.setAccess", new { uid = b.Uid, list = "ideas", role = "view" }));
        Assert.Equal(4, (await Docs(b, n + "/versions")).Count);
        Assert.Equal("permission-denied", await Code(await Act(b, "note.save", new { at.owner, at.list, id = "n1", body = "x" })));
        Assert.Equal("permission-denied", await Code(await Act(b, "note.create", new { at.owner, at.list, id = "n2", title = "x" })));
        Assert.Equal("permission-denied", await Code(await Act(b, "note.delete", new { at.owner, at.list, id = "n1" })));

        await Ok(Act(a, "note.delete", new { at.owner, at.list, id = "n1" }));
        Assert.Null(await Read(a, n));
        Assert.Empty(await Docs(a, n + "/versions"));
        Assert.Equal("deleted", (string)(await Read(a, $"ulists/{a.Uid}/lists/ideas/meta/activity"))!["events"]![0]!["kind"]!);
    }

    [Fact]
    public async Task Notes_check_their_input_and_keep_the_latest_versions()
    {
        var a = await Register(name: "Alex"); var b = await Register(name: "Bea");
        await Ok(Act(b, "profile.ensure", new { }));
        await Ok(Act(a, "share.add", new { email = b.Email, role = "edit", list = "main" }));
        var at = new { owner = a.Uid, list = "main" };
        Assert.Equal("invalid-argument", await Code(await Act(a, "note.create", new { at.owner, at.list, id = "n1", title = " ", body = "text" })));
        Assert.Equal("not-found", await Code(await Act(a, "note.save", new { at.owner, at.list, id = "nope", body = "x" })));
        Assert.Equal("invalid-argument", await Code(await Act(a, "note.restore", new { at.owner, at.list, id = "n1", version = "two" })));
        await Ok(Act(a, "note.create", new { at.owner, at.list, id = "n1", title = "Long", body = new string('x', Actions.NoteBodyMax + 10) }));
        Assert.Equal("invalid-argument", await Code(await Act(a, "note.save", new { at.owner, at.list, id = "n1", title = "" })));
        Assert.Equal(Actions.NoteBodyMax, ((string)(await Read(a, $"ulists/{a.Uid}/notes/n1"))!["body"]!).Length);

        // two people taking turns: only the latest versions are kept
        for (int i = 0; i < Actions.NoteVersionsKept + 5; i++)
            await Ok(Act(i % 2 == 0 ? b : a, "note.save", new { at.owner, at.list, id = "n1", body = "v" + i }));
        var versions = await Docs(a, $"ulists/{a.Uid}/notes/n1/versions");
        Assert.Equal(Actions.NoteVersionsKept, versions.Count);
        Assert.Equal("v" + (Actions.NoteVersionsKept + 4), (string)versions[^1]!["data"]!["body"]!);
        Assert.InRange((await Read(a, $"ulists/{a.Uid}/meta/activity"))!["events"]!.AsArray().Count, 2, Actions.ActivityKept);
    }

    [Fact]
    public async Task Formatted_notes_keep_their_formatting_in_every_version()
    {
        var a = await Register(name: "Alex"); var b = await Register(name: "Bea");
        await Ok(Act(b, "profile.ensure", new { }));
        await Ok(Act(a, "share.add", new { email = b.Email, role = "edit", list = "main" }));
        var at = new { owner = a.Uid, list = "main" };
        var n = $"ulists/{a.Uid}/notes/f1";
        await Ok(Act(a, "note.create", new { at.owner, at.list, id = "f1", title = "Plan", body = "Milk", html = "<div><b>Milk</b><script>x()</script><img src=x onerror=y()></div>" }));
        Assert.Equal("<div><b>Milk</b></div>", (string)(await Read(a, n))!["html"]!);
        Assert.Equal("<div><b>Milk</b></div>", (string)(await Read(a, n + "/versions/v000001"))!["html"]!);

        // only the formatting changed: still a change (Bea's, so it is a version of its own)
        await Ok(Act(b, "note.save", new { at.owner, at.list, id = "f1", body = "Milk", html = "<div><span class=\"c-red\">Milk</span></div>" }));
        Assert.Equal("<div><span class=\"c-red\">Milk</span></div>", (string)(await Read(a, n))!["html"]!);
        Assert.Equal(2, (int)(await Read(a, n))!["rev"]!);
        // a title-only change keeps the formatting; an app from before formatting sends only text, which drops it
        await Ok(Act(a, "note.save", new { at.owner, at.list, id = "f1", title = "Plans" }));
        Assert.Equal("<div><span class=\"c-red\">Milk</span></div>", (string)(await Read(a, n))!["html"]!);
        await Ok(Act(a, "note.save", new { at.owner, at.list, id = "f1", body = "Milk and eggs" }));
        Assert.Equal("", (string)(await Read(a, n))!["html"]!);
        // formatting too long to keep: the text is still saved
        await Ok(Act(a, "note.save", new { at.owner, at.list, id = "f1", body = "Long", html = string.Concat(Enumerable.Repeat("<b>x</b>", 10000)) }));
        Assert.Equal("Long", (string)(await Read(a, n))!["body"]!);
        Assert.Equal("", (string)(await Read(a, n))!["html"]!);
        Assert.Equal("invalid-argument", await Code(await Act(a, "note.save", new { at.owner, at.list, id = "f1", html = 5 })));

        // restoring brings the formatting of that version back
        Assert.Equal("<div><span class=\"c-red\">Milk</span></div>", (string)(await Read(a, n + "/versions/v000002"))!["html"]!);
        await Ok(Act(a, "note.restore", new { at.owner, at.list, id = "f1", version = 1 }));
        Assert.Equal("<div><b>Milk</b></div>", (string)(await Read(a, n))!["html"]!);
        Assert.Equal("Milk", (string)(await Read(a, n))!["body"]!);
    }

    [Fact]
    public async Task Notes_lists_stay_notes_and_are_deleted_with_their_notes()
    {
        var a = await Register();
        await Ok(Act(a, "list.create", new { id = "ideas", name = "Ideas", emoji = "📝", type = "notes" }));
        await Ok(Act(a, "list.create", new { id = "shop", name = "Shop", type = "shopping" }));
        Assert.Equal("invalid-argument", await Code(await Act(a, "list.update", new { id = "ideas", name = "Ideas", type = "todo" })));
        Assert.Equal("invalid-argument", await Code(await Act(a, "list.update", new { id = "shop", name = "Shop", type = "notes" })));
        await Ok(Act(a, "list.update", new { id = "ideas", name = "Big ideas", type = "notes" }));

        await Ok(Act(a, "note.create", new { owner = a.Uid, list = "ideas", id = "n1", title = "One" }));
        await Ok(Act(a, "list.delete", new { id = "ideas" }));
        Assert.Empty(await Docs(a, $"ulists/{a.Uid}/lists/ideas/notes"));
        Assert.Empty(await Docs(a, $"ulists/{a.Uid}/lists/ideas/notes/n1/versions"));
        Assert.Null(await Read(a, $"ulists/{a.Uid}/lists/ideas/meta/activity"));
    }

    [Fact]
    public async Task List_names_are_unique_per_person_ignoring_case_and_spaces()
    {
        var a = await Register(); var b = await Register();
        await OldAccount(a);   // the main-list name rules are for accounts made before new ones started empty
        await Ok(Act(a, "list.create", new { id = "l1", name = "Groceries", type = "shopping" }));
        Assert.Equal("duplicate-name", await Code(await Act(a, "list.create", new { id = "l2", name = "  groceries ", type = "todo" })));
        // lists and notebooks share one set of names: they sit side by side in the list bar
        Assert.Equal("duplicate-name", await Code(await Act(a, "list.create", new { id = "l2", name = "GROCERIES", type = "notes" })));
        // the unnamed main list is "Main list" in either language
        Assert.Equal("duplicate-name", await Code(await Act(a, "list.create", new { id = "l2", name = "Main list" })));
        Assert.Equal("duplicate-name", await Code(await Act(a, "list.create", new { id = "l2", name = "القائمة الرئيسية" })));
        await Ok(Act(a, "list.create", new { id = "l2", name = "Trip" }));
        Assert.Equal("duplicate-name", await Code(await Act(a, "list.update", new { id = "l2", name = "Groceries" })));
        Assert.Equal("duplicate-name", await Code(await Act(a, "list.update", new { id = "main", name = "trip" })));
        await Ok(Act(a, "list.update", new { id = "l2", name = "trip" }));   // renaming a list to itself is fine
        await Ok(Act(a, "list.update", new { id = "main", name = "Home" }));
        await Ok(Act(a, "list.create", new { id = "l3", name = "Main list" }));   // free once the main list has its own name
        // someone else may use the same names
        await Ok(Act(b, "list.create", new { id = "l1", name = "Groceries" }));
        // a deleted list's name can be used again
        await Ok(Act(a, "list.delete", new { id = "l1" }));
        await Ok(Act(a, "list.create", new { id = "l4", name = "Groceries" }));
    }

    [Fact]
    public async Task Note_titles_are_unique_within_a_notes_list()
    {
        var a = await Register();
        await Ok(Act(a, "list.create", new { id = "nb", name = "Ideas", type = "notes" }));
        await Ok(Act(a, "list.create", new { id = "nb2", name = "Work", type = "notes" }));
        var at = new { owner = a.Uid, list = "nb" };
        await Ok(Act(a, "note.create", new { at.owner, at.list, id = "n1", title = "Trip", body = "one" }));
        Assert.Equal("duplicate-name", await Code(await Act(a, "note.create", new { at.owner, at.list, id = "n2", title = " trip ", body = "two" })));
        await Ok(Act(a, "note.create", new { owner = a.Uid, list = "nb2", id = "n2", title = "Trip" }));   // another notes list
        await Ok(Act(a, "note.create", new { at.owner, at.list, id = "n2", title = "Plans", body = "two" }));
        Assert.Equal("duplicate-name", await Code(await Act(a, "note.save", new { at.owner, at.list, id = "n2", title = "TRIP" })));
        await Ok(Act(a, "note.save", new { at.owner, at.list, id = "n1", title = "Trip", body = "one, more" }));   // same title, new text
        // restoring a version whose title another note has taken since is refused
        var b = await Register();
        await Ok(Act(b, "profile.ensure", new { }));
        await Ok(Act(a, "share.add", new { email = b.Email, role = "edit", list = "nb" }));
        await Ok(Act(b, "note.save", new { at.owner, at.list, id = "n2", title = "Holiday" }));
        await Ok(Act(a, "note.save", new { at.owner, at.list, id = "n1", title = "Plans" }));
        Assert.Equal("duplicate-name", await Code(await Act(a, "note.restore", new { at.owner, at.list, id = "n2", version = 1 })));
    }

    [Fact]
    public async Task Bad_paths_are_refused()
    {
        var p = await Register();
        Assert.Equal(HttpStatusCode.BadRequest, (await p.Http.GetAsync("/api/doc?path=users")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await p.Http.GetAsync("/api/doc?path=users/../x")).StatusCode);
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
        await Ok(Act(b, "profile.ensure", new { }));
        await Ok(Act(a, "share.add", new { email = b.Email, role = "edit", list = "main" }));

        await using var hub = Hub(b);
        var got = new TaskCompletionSource<string>();
        hub.On<string>("changed", p => got.TrySetResult(p));
        await hub.StartAsync();
        Assert.True(await hub.InvokeAsync<bool>("Watch", $"ulists/{a.Uid}/items"));

        await Ok(Act(a, "item.add", new { owner = a.Uid, list = "main", id = "i9", name = "Jam", qty = 1 }));
        Assert.Equal($"ulists/{a.Uid}/items/i9", await got.Task.WaitAsync(TimeSpan.FromSeconds(10)));

        await using var hub2 = Hub(stranger);
        await hub2.StartAsync();
        Assert.False(await hub2.InvokeAsync<bool>("Watch", $"ulists/{a.Uid}/items"));
    }

    // ---- budgets ----

    [Fact]
    public async Task Budget_entries_add_up_and_a_new_month_files_them_in_history()
    {
        var a = await Register(); var b = await Register(); var viewer = await Register();
        await Ok(Act(b, "profile.ensure", new { })); await Ok(Act(viewer, "profile.ensure", new { }));
        await Ok(Act(a, "list.create", new { id = "bud", name = "Pocket money", type = "budget", emoji = "💰", limit = 500, currency = "SAR" }));
        var list = (await Read(a, $"ulists/{a.Uid}/lists/bud"))!;
        Assert.Equal(500, (double)list["limit"]!); Assert.Equal("SAR", (string)list["currency"]!);

        await Ok(Act(a, "share.add", new { email = b.Email, role = "edit", list = "bud" }));
        await Ok(Act(a, "share.add", new { email = viewer.Email, role = "view", list = "bud" }));
        await Ok(Act(a, "entry.add", new { owner = a.Uid, list = "bud", id = "e1", name = "Coffee", amount = 12.345 }));
        await Ok(Act(b, "entry.add", new { owner = a.Uid, list = "bud", id = "e2", name = "Cinema", amount = 45, note = "with Sam" }));
        Assert.Equal(12.35, (double)(await Read(a, $"ulists/{a.Uid}/lists/bud/items/e1"))!["amount"]!);
        await Ok(Act(b, "entry.update", new { owner = a.Uid, list = "bud", id = "e2", amount = 40 }));
        Assert.Equal(40, (double)(await Read(a, $"ulists/{a.Uid}/lists/bud/items/e2"))!["amount"]!);

        // viewers can't add; amounts must be numbers; entries only go in budgets
        Assert.Equal(HttpStatusCode.Forbidden, (await Act(viewer, "entry.add", new { owner = a.Uid, list = "bud", id = "e3", name = "X", amount = 1 })).StatusCode);
        Assert.Equal("invalid-argument", await Code(await Act(a, "entry.add", new { owner = a.Uid, list = "bud", id = "e3", name = "X", amount = "lots" })));
        Assert.Equal("invalid-argument", await Code(await Act(a, "entry.add", new { owner = a.Uid, list = "bud", id = "e3", name = "X", amount = 2e9 })));
        Assert.Equal("invalid-argument", await Code(await Act(a, "entry.add", new { owner = a.Uid, list = "main", id = "e3", name = "X", amount = 1 })));

        // the owner hears that b spent something, with the amount
        var feed = (await Read(a, $"users/{a.Uid}/inbox/feed"))!["events"]!.AsArray();
        var ev = feed.OfType<JsonObject>().First(e => (string?)e["kind"] == "added");
        Assert.Equal("Cinema (45)", (string)ev["names"]![0]!);
        Assert.True((bool)ev["budget"]!);

        // a new month is this one or the next
        foreach (var bad in new[] { "2026-11", "2027-02", "January", "" })
            Assert.Equal("invalid-argument", await Code(await Act(b, "budget.close", new { owner = a.Uid, list = "bud", day = "2026-12-31", month = bad })));
        var r = await Ok(Act(b, "budget.close", new { owner = a.Uid, list = "bud", day = "2026-12-31", month = "2027-01" }));
        var bud = await Read(a, $"ulists/{a.Uid}/lists/bud");
        Assert.Equal("2027-01", (string)bud!["month"]!);
        Assert.Equal("2026-12-31", (string)bud["monthFrom"]!);
        Assert.Equal(2, (int)r["result"]!["closed"]!);
        Assert.Equal(52.35, (double)r["result"]!["total"]!);
        Assert.Null(await Read(a, $"ulists/{a.Uid}/lists/bud/items/e1"));
        var hist = await a.Http.GetFromJsonAsync<JsonObject>("/api/docs?collection=" + Uri.EscapeDataString($"ulists/{a.Uid}/lists/bud/trips"));
        Assert.Contains("\"kind\":\"period\"", hist!.ToJsonString());
        Assert.Contains("Coffee", hist.ToJsonString());
        // an older copy of the app doesn't say the month: the last one saved doesn't stay behind
        await Ok(Act(a, "entry.add", new { owner = a.Uid, list = "bud", id = "e9", name = "Tea", amount = 5 }));
        await Ok(Act(a, "budget.close", new { owner = a.Uid, list = "bud", day = "2027-01-31" }));
        Assert.Null((await Read(a, $"ulists/{a.Uid}/lists/bud"))!["month"]);
        // moved to History without a new month: the budget waits, and a month can be started with nothing in it
        await Ok(Act(a, "entry.add", new { owner = a.Uid, list = "bud", id = "e10", name = "Tea", amount = 5 }));
        Assert.Equal("invalid-argument", await Code(await Act(a, "budget.close", new { owner = a.Uid, list = "bud", day = "2027-02-01", month = "2027-02", pause = true })));
        Assert.Equal(1, (int)(await Ok(Act(a, "budget.close", new { owner = a.Uid, list = "bud", day = "2027-02-01", pause = true })))["result"]!["closed"]!);
        bud = await Read(a, $"ulists/{a.Uid}/lists/bud");
        Assert.True((bool)bud!["paused"]!); Assert.Null(bud["month"]);
        await Ok(Act(b, "budget.close", new { owner = a.Uid, list = "bud", day = "2027-02-03", month = "2027-02" }));
        bud = await Read(a, $"ulists/{a.Uid}/lists/bud");
        Assert.Null(bud!["paused"]); Assert.Equal("2027-02", (string)bud["month"]!);
    }

    [Fact]
    public async Task A_budget_stays_a_budget_and_its_limit_must_be_positive()
    {
        var a = await Register();
        await Ok(Act(a, "list.create", new { id = "bud", name = "Monthly", type = "budget" }));
        Assert.Null((await Read(a, $"ulists/{a.Uid}/lists/bud"))!["limit"]);
        Assert.Equal("invalid-argument", await Code(await Act(a, "list.update", new { id = "bud", name = "Monthly", type = "shopping" })));
        Assert.Equal("invalid-argument", await Code(await Act(a, "list.update", new { id = "bud", name = "Monthly", type = "budget", limit = -5 })));
        await Ok(Act(a, "list.update", new { id = "bud", name = "Monthly", type = "budget", limit = 3000 }));
        Assert.Equal(3000, (double)(await Read(a, $"ulists/{a.Uid}/lists/bud"))!["limit"]!);
        await Ok(Act(a, "list.create", new { id = "l2", name = "Groceries", type = "shopping" }));
        Assert.Equal("invalid-argument", await Code(await Act(a, "list.update", new { id = "l2", name = "Groceries", type = "budget" })));
        Assert.Equal("duplicate-name", await Code(await Act(a, "list.create", new { id = "l3", name = "monthly", type = "budget" })));
    }

    [Fact]
    public async Task Split_costs_record_who_paid_have_no_limit_and_stay_split_costs()
    {
        var a = await Register(); var b = await Register(); var stranger = await Register();
        await Ok(Act(b, "profile.ensure", new { })); await Ok(Act(stranger, "profile.ensure", new { }));
        await Ok(Act(a, "list.create", new { id = "trip", name = "Trip", type = "split", emoji = "🤝", limit = 500, currency = "SAR" }));
        var list = (await Read(a, $"ulists/{a.Uid}/lists/trip"))!;
        Assert.Equal("split", (string)list["type"]!); Assert.Null(list["limit"]); Assert.Equal("SAR", (string)list["currency"]!);
        await Ok(Act(a, "share.add", new { email = b.Email, role = "edit", list = "trip" }));

        // who paid: someone on the list (stored by name and id); paying myself stores nothing extra
        await Ok(Act(a, "entry.add", new { owner = a.Uid, list = "trip", id = "e1", name = "Dinner", amount = 200, cat = "b_dining", paidBy = b.Uid }));
        var e1 = (await Read(a, $"ulists/{a.Uid}/lists/trip/items/e1"))!;
        Assert.Equal(b.Uid, (string)e1["paidByUid"]!); Assert.Null(e1["catSet"]);
        await Ok(Act(a, "entry.add", new { owner = a.Uid, list = "trip", id = "e2", name = "Hotel", amount = 600, paidBy = a.Uid }));
        Assert.Null((await Read(a, $"ulists/{a.Uid}/lists/trip/items/e2"))!["paidByUid"]);
        Assert.Equal("not-a-member", await Code(await Act(a, "entry.add", new { owner = a.Uid, list = "trip", id = "e3", name = "X", amount = 1, paidBy = stranger.Uid })));

        // a category picked by hand is marked, so "Other" stays "Other"; one changed later too
        await Ok(Act(a, "entry.add", new { owner = a.Uid, list = "trip", id = "e4", name = "Coffee", amount = 10, cat = "other", catSet = true }));
        Assert.True((bool)(await Read(a, $"ulists/{a.Uid}/lists/trip/items/e4"))!["catSet"]!);
        await Ok(Act(a, "entry.update", new { owner = a.Uid, list = "trip", id = "e2", cat = "b_kids" }));
        var e2 = (await Read(a, $"ulists/{a.Uid}/lists/trip/items/e2"))!;
        Assert.Equal("b_kids", (string)e2["cat"]!); Assert.True((bool)e2["catSet"]!);

        // a new category; an amount left out of the totals (shared with everyone), counted again, then left out again
        await Ok(Act(a, "entry.update", new { owner = a.Uid, list = "trip", id = "e4", cat = "b_travel" }));
        Assert.Equal("b_travel", (string)(await Read(a, $"ulists/{a.Uid}/lists/trip/items/e4"))!["cat"]!);
        await Ok(Act(b, "entry.update", new { owner = a.Uid, list = "trip", id = "e4", excluded = true }));
        Assert.True((bool)(await Read(a, $"ulists/{a.Uid}/lists/trip/items/e4"))!["excluded"]!);
        await Ok(Act(a, "entry.update", new { owner = a.Uid, list = "trip", id = "e4", excluded = false }));
        Assert.Null((await Read(a, $"ulists/{a.Uid}/lists/trip/items/e4"))!["excluded"]);
        await Ok(Act(a, "entry.update", new { owner = a.Uid, list = "trip", id = "e4", excluded = true }));

        // settle up files them in History, like a budget's new month; the left-out amount is filed but not added up
        var r = await Ok(Act(b, "budget.close", new { owner = a.Uid, list = "trip", day = "2026-12-31" }));
        Assert.Equal(3, (int)r["result"]!["closed"]!);
        Assert.Equal(800, (double)r["result"]!["total"]!);
        // a split stays a split, and is not a budget or a checklist
        Assert.Equal("invalid-argument", await Code(await Act(a, "list.update", new { id = "trip", name = "Trip", type = "budget" })));
        Assert.Equal("invalid-argument", await Code(await Act(a, "template.save", new { owner = a.Uid, list = "trip", id = "t1", name = "T" })));
    }

    [Fact]
    public async Task Split_costs_record_payments_between_people_and_costs_split_between_some_of_them()
    {
        var a = await Register(); var b = await Register(); var c = await Register(); var stranger = await Register();
        foreach (var x in new[] { b, c, stranger }) await Ok(Act(x, "profile.ensure", new { }));
        await Ok(Act(a, "list.create", new { id = "trip", name = "Trip", type = "split", emoji = "🤝" }));
        await Ok(Act(a, "share.add", new { email = b.Email, role = "edit", list = "trip" }));
        await Ok(Act(a, "share.add", new { email = c.Email, role = "edit", list = "trip" }));
        string P(string id) => $"ulists/{a.Uid}/lists/trip/items/{id}";

        // shared by only some people: stored by id and name; everyone (or nobody) picked stores nothing
        await Ok(Act(a, "entry.add", new { owner = a.Uid, list = "trip", id = "e1", name = "Wine", amount = 60, forUids = new[] { a.Uid, b.Uid } }));
        var e1 = (await Read(a, P("e1")))!;
        Assert.Equal(new[] { a.Uid, b.Uid }, e1["forUids"]!.AsArray().Select(n => (string)n!).ToArray());
        Assert.Equal(2, e1["forNames"]!.AsArray().Count);
        await Ok(Act(a, "entry.add", new { owner = a.Uid, list = "trip", id = "e2", name = "Hotel", amount = 300, forUids = new[] { a.Uid, b.Uid, c.Uid } }));
        Assert.Null((await Read(a, P("e2")))!["forUids"]);
        // a stranger's id is ignored; changed later, and back to everyone
        await Ok(Act(b, "entry.update", new { owner = a.Uid, list = "trip", id = "e2", forUids = new[] { c.Uid, stranger.Uid } }));
        Assert.Equal(new[] { c.Uid }, (await Read(a, P("e2")))!["forUids"]!.AsArray().Select(n => (string)n!).ToArray());
        await Ok(Act(a, "entry.update", new { owner = a.Uid, list = "trip", id = "e2", forUids = (string[]?)null }));
        var e2 = (await Read(a, P("e2")))!; Assert.Null(e2["forUids"]); Assert.Null(e2["forNames"]);

        // a payment: from someone (me unless picked) to another person on the list
        await Ok(Act(b, "entry.add", new { owner = a.Uid, list = "trip", id = "p1", name = "B paid A", amount = 50, pay = true, paidTo = a.Uid }));
        var p1 = (await Read(a, P("p1")))!;
        Assert.True((bool)p1["pay"]!); Assert.Equal(a.Uid, (string)p1["paidToUid"]!); Assert.Null(p1["paidByUid"]);
        Assert.Equal("invalid-argument", await Code(await Act(a, "entry.add", new { owner = a.Uid, list = "trip", id = "p2", name = "X", amount = 5, pay = true, paidTo = a.Uid })));
        Assert.Equal("not-a-member", await Code(await Act(a, "entry.add", new { owner = a.Uid, list = "trip", id = "p3", name = "X", amount = 5, pay = true, paidTo = stranger.Uid })));
        await Ok(Act(a, "entry.update", new { owner = a.Uid, list = "trip", id = "p1", paidTo = c.Uid, amount = 40 }));
        Assert.Equal(c.Uid, (string)(await Read(a, P("p1")))!["paidToUid"]!);

        // settle up: the payment is filed with the rest but isn't spending; who shared what is kept
        var r = await Ok(Act(a, "budget.close", new { owner = a.Uid, list = "trip", day = "2026-12-31", id = "settled1" }));
        Assert.Equal(360, (double)r["result"]!["total"]!);
        var kept = (await Read(a, $"ulists/{a.Uid}/lists/trip/trips/p-settled1"))!["items"]!;
        Assert.True((bool)kept["p1"]!["pay"]!); Assert.Equal(2, kept["e1"]!["forNames"]!.AsArray().Count);
    }

    [Fact]
    public async Task Savings_circles_take_turns_and_fix_their_members_once_started()
    {
        var a = await Register(); var b = await Register(); var c = await Register();
        await Ok(Act(b, "profile.ensure", new { })); await Ok(Act(c, "profile.ensure", new { }));
        object New(string id, object? each = null, string every = "month", string day = "2027-01-31") => new { id, name = "Circle " + id, type = "circle", emoji = "🪙", currency = "SAR", each = each ?? 1000, every, startDay = day };
        await Ok(Act(a, "list.create", New("ci")));
        var list = (await Read(a, $"ulists/{a.Uid}/lists/ci"))!;
        Assert.Equal("circle", (string)list["type"]!); Assert.Equal(1000.0, (double)list["each"]!); Assert.Equal("month", (string)list["every"]!); Assert.Equal("2027-01-31", (string)list["startDay"]!); Assert.Equal("🪙", (string)list["emoji"]!);
        Assert.Equal("invalid-argument", await Code(await Act(a, "list.create", New("x1", each: 0))));
        Assert.Equal("invalid-argument", await Code(await Act(a, "list.create", New("x2", every: "day"))));
        Assert.Equal("invalid-argument", await Code(await Act(a, "list.create", New("x3", day: "2027-02-30"))));

        Task<HttpResponseMessage> Do(Person p, string what, object args)
        {
            var o = System.Text.Json.JsonSerializer.SerializeToNode(args)!.AsObject(); o["owner"] = a.Uid; o["list"] = "ci";
            return Act(p, "circle." + what, o);
        }
        async Task<JsonObject> Member(string id) => (await Read(a, $"ulists/{a.Uid}/lists/ci/items/{id}"))!;
        await Ok(Do(a, "add", new { id = "m1", name = "Amr" }));
        Assert.Equal("invalid-argument", await Code(await Do(a, "start", new { on = true })));   // one person is no circle
        await Ok(Act(a, "share.add", new { email = b.Email, role = "edit", list = "ci" }));
        await Ok(Act(a, "share.add", new { email = c.Email, role = "view", list = "ci" }));
        await Ok(Do(b, "add", new { id = "m2", name = "Bob", uid = b.Uid }));
        await Ok(Do(a, "add", new { id = "m3", name = "Huda" }));
        Assert.Equal(b.Uid, (string)(await Member("m2"))["uid"]!); Assert.Equal(3.0, (double)(await Member("m3"))["turn"]!);
        Assert.Equal("permission-denied", await Code(await Do(c, "add", new { id = "m4", name = "C" })));
        Assert.Equal("not-a-member", await Code(await Do(a, "add", new { id = "m4", name = "C", uid = c.Uid })));
        // the order needs everyone exactly once
        Assert.Equal("invalid-argument", await Code(await Do(a, "order", new { ids = new[] { "m1", "m2" } })));
        Assert.Equal("invalid-argument", await Code(await Do(a, "order", new { ids = new[] { "m1", "m2", "m2" } })));
        await Ok(Do(a, "order", new { ids = new[] { "m3", "m1", "m2" } }));
        Assert.Equal(1.0, (double)(await Member("m3"))["turn"]!);
        Assert.Equal("circle-not-started", await Code(await Do(a, "pay", new { id = "m1", round = 1, paid = true })));

        // started: the people and the amount are fixed; until a payment it can be opened again
        await Ok(Do(a, "start", new { on = true })); await Ok(Do(a, "start", new { on = false })); await Ok(Do(a, "start", new { on = true }));
        Assert.Equal("circle-started", await Code(await Act(a, "items.remove", new { owner = a.Uid, list = "ci", ids = new[] { "m1" } })));
        Assert.Equal("circle-started", await Code(await Act(a, "list.update", New("ci", each: 500))));
        await Ok(Act(a, "list.update", New("ci", day: "2027-02-01")));
        Assert.NotNull((await Read(a, $"ulists/{a.Uid}/lists/ci"))!["startedAt"]);

        // payments are per round
        await Ok(Do(b, "pay", new { id = "m1", round = 1, paid = true })); await Ok(Do(b, "pay", new { id = "m1", round = 2, paid = true }));
        await Ok(Do(b, "pay", new { id = "m1", round = 2, paid = false }));
        var pays = (await Member("m1"))["pays"]!.AsObject(); Assert.NotNull(pays["1"]); Assert.Null(pays["2"]);
        Assert.Equal("invalid-argument", await Code(await Do(a, "pay", new { id = "m1", round = 4, paid = true })));
        Assert.Equal("permission-denied", await Code(await Do(c, "pay", new { id = "m1", round = 1, paid = false })));
        Assert.Equal("circle-started", await Code(await Do(a, "start", new { on = false })));

        // the pot goes round in turn, and only the latest one can be taken back
        Assert.Equal("invalid-argument", await Code(await Do(a, "payout", new { id = "m1", given = true })));
        // and only once everybody has paid that round
        Assert.Equal("circle-not-all-paid", await Code(await Do(b, "payout", new { id = "m3", given = true }))); Assert.Null((await Member("m3"))["gotAt"]);
        foreach (var id in new[] { "m2", "m3" }) await Ok(Do(b, "pay", new { id, round = 1, paid = true }));
        await Ok(Do(b, "payout", new { id = "m3", given = true }));
        foreach (var id in new[] { "m1", "m2", "m3" }) await Ok(Do(b, "pay", new { id, round = 2, paid = true }));
        await Ok(Do(b, "payout", new { id = "m1", given = true }));
        Assert.NotNull((await Member("m3"))["gotAt"]);
        Assert.Equal("invalid-argument", await Code(await Do(a, "payout", new { id = "m3", given = false })));
        await Ok(Do(a, "payout", new { id = "m1", given = false })); Assert.Null((await Member("m1"))["gotAt"]);
        // turns still open can move, one already taken can't; a member can be replaced by name
        Assert.Equal("invalid-argument", await Code(await Do(a, "order", new { ids = new[] { "m1", "m3", "m2" } })));
        await Ok(Do(a, "order", new { ids = new[] { "m3", "m2", "m1" } }));
        await Ok(Do(a, "update", new { id = "m2", name = "Bob's sister", uid = (string?)null })); Assert.Null((await Member("m2"))["uid"]);
        // the owner was told about the payment and the pot
        var feed = (await Read(a, $"users/{a.Uid}/inbox/feed"))!["events"]!.AsArray();
        Assert.Contains(feed, e => (string)e!["kind"]! == "payout" && (bool)e["circle"]!); Assert.Contains(feed, e => (string)e!["kind"]! == "ticked");
        // a circle stays one, and its members only go into circles
        Assert.Equal("invalid-argument", await Code(await Act(a, "list.update", new { id = "ci", name = "Shop", type = "shopping" })));
        Assert.Equal("invalid-argument", await Code(await Act(a, "collect.add", new { owner = a.Uid, list = "ci", id = "p1", name = "X", amount = 10 })));
    }

    [Fact]
    public async Task Someone_can_leave_a_savings_circle_or_be_replaced_midway()
    {
        var a = await Register(); var b = await Register(); await Ok(Act(b, "profile.ensure", new { }));
        await Ok(Act(a, "list.create", new { id = "ci", name = "Circle", type = "circle", emoji = "🪙", currency = "SAR", each = 1000, every = "month", startDay = "2027-01-01" }));
        await Ok(Act(a, "share.add", new { email = b.Email, role = "view", list = "ci" }));
        Task<HttpResponseMessage> Do(Person p, string what, object args)
        {
            var o = System.Text.Json.JsonSerializer.SerializeToNode(args)!.AsObject(); o["owner"] = a.Uid; o["list"] = "ci";
            return Act(p, "circle." + what, o);
        }
        async Task<JsonObject> Member(string id) => (await Read(a, $"ulists/{a.Uid}/lists/ci/items/{id}"))!;
        async Task Pay(int round, params string[] ids) { foreach (var id in ids) await Ok(Do(a, "pay", new { id, round, paid = true })); }
        foreach (var n in new[] { 1, 2, 3, 4, 5 }) await Ok(Do(a, "add", new { id = "m" + n, name = "P" + n }));
        Assert.Equal("circle-not-started", await Code(await Do(a, "leave", new { id = "m3", on = true })));
        await Ok(Do(a, "start", new { on = true }));
        await Pay(1, "m1", "m2", "m3", "m4", "m5"); await Ok(Do(a, "payout", new { id = "m1", given = true }));
        await Pay(2, "m1", "m2", "m3", "m4", "m5"); await Ok(Do(a, "payout", new { id = "m2", given = true })); await Pay(3, "m3");
        Assert.Equal("permission-denied", await Code(await Do(b, "leave", new { id = "m3", on = true })));

        // before their turn: the two who received give back a payment each, one is in hand, and the others close up
        await Ok(Do(a, "leave", new { id = "m3", on = true }));
        var gone = await Member("m3"); var owed = gone["owed"]!.AsObject();
        Assert.Equal(3, owed.Count); Assert.Equal(1.0, (double)owed["m1"]!); Assert.Equal(1.0, (double)owed["m2"]!); Assert.Equal(1.0, (double)owed["pot"]!);
        Assert.Equal(3.0, (double)(await Member("m4"))["turn"]!); Assert.Equal(4.0, (double)(await Member("m5"))["turn"]!);
        Assert.Equal("not-found", await Code(await Do(a, "pay", new { id = "m3", round = 3, paid = true })));
        Assert.Equal("invalid-argument", await Code(await Do(a, "pay", new { id = "m4", round = 5, paid = true })));   // four rounds now
        Assert.Equal("circle-someone-left", await Code(await Do(a, "payout", new { id = "m2", given = false })));
        // a mistake: back in the same place
        await Ok(Do(a, "leave", new { id = "m3", on = false }));
        Assert.Equal(3.0, (double)(await Member("m3"))["turn"]!); Assert.Equal(5.0, (double)(await Member("m5"))["turn"]!); Assert.Null((await Member("m3"))["owed"]);
        // somebody who prepaid the round that goes: refused, unless they owe the one leaving (then it is given back with that)
        await Pay(5, "m4"); Assert.Equal("circle-paid-ahead", await Code(await Do(a, "leave", new { id = "m3", on = true })));
        Assert.Null((await Member("m3"))["leftAt"]);
        await Ok(Do(a, "pay", new { id = "m4", round = 5, paid = false })); await Pay(5, "m1");
        await Ok(Do(a, "leave", new { id = "m3", on = true }));
        Assert.NotNull((await Member("m3"))["back"]!["m1"]); Assert.Null((await Member("m1"))["pays"]!["5"]);
        await Ok(Do(a, "refund", new { id = "m3", from = "m2", given = true })); Assert.NotNull((await Member("m3"))["back"]!["m2"]);
        Assert.Equal("invalid-argument", await Code(await Do(a, "refund", new { id = "m3", from = "m4", given = true })));
        Assert.Equal("circle-someone-left", await Code(await Do(a, "leave", new { id = "m3", on = false })));

        // after receiving: still in the order, owing every round, until it is paid at once
        Assert.Equal("invalid-argument", await Code(await Do(a, "payrest", new { id = "m2" })));
        await Ok(Do(a, "leave", new { id = "m2", on = true })); Assert.Equal(2.0, (double)(await Member("m2"))["turn"]!);
        await Ok(Do(a, "payrest", new { id = "m2" })); Assert.Equal(4, (await Member("m2"))["pays"]!.AsObject().Count);
        // somebody else takes a place: the same turn and payments
        await Ok(Do(a, "takeover", new { id = "m5", name = "Sami" })); await Ok(Do(a, "takeover", new { id = "m5", name = "Sami" }));   // the phone may send it twice
        var sami = await Member("m5"); Assert.Equal("Sami", (string)sami["name"]!); Assert.Equal("P5", (string)sami["was"]!); Assert.Equal(4.0, (double)sami["turn"]!); Assert.NotNull(sami["pays"]!["1"]);
        // joining midway: one more round, never a turn already taken; a mistake can be taken out until they pay
        Assert.Equal("invalid-argument", await Code(await Do(a, "add", new { id = "m6", name = "Late", turn = 2 })));
        Assert.Equal("invalid-argument", await Code(await Do(a, "add", new { id = "m6", name = "Late", turn = 6 })));
        Assert.Equal("already-exists", await Code(await Do(a, "add", new { id = "m3", name = "Again" })));
        await Ok(Do(a, "add", new { id = "m6", name = "Late", turn = 3 }));
        var late = await Member("m6"); Assert.Equal(3.0, (double)late["turn"]!); Assert.Equal(3.0, (double)late["joined"]!); Assert.Equal(5.0, (double)(await Member("m5"))["turn"]!);
        await Ok(Do(a, "remove", new { id = "m6" })); Assert.Null(await Read(a, $"ulists/{a.Uid}/lists/ci/items/m6")); Assert.Equal(4.0, (double)(await Member("m5"))["turn"]!);
        await Ok(Do(a, "add", new { id = "m7", name = "Later" })); Assert.Equal(5.0, (double)(await Member("m7"))["turn"]!);
        await Pay(1, "m7"); await Pay(5, "m7"); Assert.Equal("circle-started", await Code(await Do(a, "remove", new { id = "m7" })));
        Assert.Equal("circle-started", await Code(await Do(a, "remove", new { id = "m4" })));
        // one person alone is no circle
        await Ok(Act(a, "list.create", new { id = "c2", name = "Two", type = "circle", emoji = "🪙", each = 10, every = "week", startDay = "2027-01-01" }));
        foreach (var n in new[] { "x", "y" }) await Ok(Act(a, "circle.add", new { owner = a.Uid, list = "c2", id = n, name = n }));
        await Ok(Act(a, "circle.start", new { owner = a.Uid, list = "c2", on = true }));
        Assert.Equal("invalid-argument", await Code(await Act(a, "circle.leave", new { owner = a.Uid, list = "c2", id = "x", on = true })));
    }

    [Fact]
    public async Task Money_collections_keep_who_paid_how_much_and_how()
    {
        var a = await Register(); var b = await Register(); var c = await Register();
        await Ok(Act(b, "profile.ensure", new { })); await Ok(Act(c, "profile.ensure", new { }));
        await Ok(Act(a, "list.create", new { id = "gift", name = "Gift for Sara", type = "collect", emoji = "💵", currency = "SAR", goal = 1000, each = 100.004 }));
        var list = (await Read(a, $"ulists/{a.Uid}/lists/gift"))!;
        Assert.Equal("collect", (string)list["type"]!); Assert.Equal("SAR", (string)list["currency"]!);
        Assert.Equal(1000.0, (double)list["goal"]!); Assert.Equal(100.0, (double)list["each"]!); Assert.Equal("💵", (string)list["emoji"]!);
        // goal and amount each are optional, but above 0 when given
        await Ok(Act(a, "list.create", new { id = "c2", name = "Second", type = "collect", goal = (double?)null }));
        Assert.Null((await Read(a, $"ulists/{a.Uid}/lists/c2"))!["goal"]);
        Assert.Equal("invalid-argument", await Code(await Act(a, "list.create", new { id = "c3", name = "Third", type = "collect", goal = 0 })));
        Assert.Equal("invalid-argument", await Code(await Act(a, "list.create", new { id = "c3", name = "Third", type = "collect", each = -5 })));

        // someone not using the app, paid in cash
        await Ok(Act(a, "collect.add", new { owner = a.Uid, list = "gift", id = "p1", name = "Uncle Amr", amount = 100, method = "cash" }));
        var p1 = (await Read(a, $"ulists/{a.Uid}/lists/gift/items/p1"))!;
        Assert.Equal("Uncle Amr", (string)p1["name"]!); Assert.Equal(100.0, (double)p1["amount"]!); Assert.Equal("cash", (string)p1["method"]!);
        Assert.True((bool)p1["paid"]!); Assert.NotNull(p1["paidAt"]); Assert.Null(p1["bank"]); Assert.Null(p1["uid"]);
        // a bank transfer keeps the bank's name; someone still to pay has no paid date
        await Ok(Act(a, "collect.add", new { owner = a.Uid, list = "gift", id = "p2", name = "Lina", amount = 150, method = "bank", bank = "Al Rajhi", toBank = "Albilad", paid = false }));
        var p2 = (await Read(a, $"ulists/{a.Uid}/lists/gift/items/p2"))!;
        Assert.Equal("Al Rajhi", (string)p2["bank"]!); Assert.Equal("Albilad", (string)p2["toBank"]!); Assert.False((bool)p2["paid"]!); Assert.Null(p2["paidAt"]);
        Assert.Equal("invalid-argument", await Code(await Act(a, "collect.add", new { owner = a.Uid, list = "gift", id = "p3", name = "X", amount = 0 })));
        Assert.Equal("invalid-argument", await Code(await Act(a, "collect.add", new { owner = a.Uid, list = "gift", id = "p3", name = "X", amount = 10, method = "cheque" })));
        Assert.Equal("invalid-argument", await Code(await Act(a, "collect.add", new { owner = a.Uid, list = "gift", id = "p3", name = "", amount = 10 })));

        // marking as paid dates it; switching to cash drops the bank
        await Ok(Act(a, "collect.update", new { owner = a.Uid, list = "gift", id = "p2", paid = true }));
        p2 = (await Read(a, $"ulists/{a.Uid}/lists/gift/items/p2"))!;
        Assert.True((bool)p2["paid"]!); Assert.NotNull(p2["paidAt"]);
        // the bank it came into can be changed on its own
        await Ok(Act(a, "collect.update", new { owner = a.Uid, list = "gift", id = "p2", toBank = "SNB" }));
        p2 = (await Read(a, $"ulists/{a.Uid}/lists/gift/items/p2"))!;
        Assert.Equal("SNB", (string)p2["toBank"]!); Assert.Equal("Al Rajhi", (string)p2["bank"]!);
        await Ok(Act(a, "collect.update", new { owner = a.Uid, list = "gift", id = "p2", method = "cash", amount = 120 }));
        p2 = (await Read(a, $"ulists/{a.Uid}/lists/gift/items/p2"))!;
        Assert.Equal("cash", (string)p2["method"]!); Assert.Null(p2["bank"]); Assert.Null(p2["toBank"]); Assert.Equal(120.0, (double)p2["amount"]!);
        await Ok(Act(a, "collect.update", new { owner = a.Uid, list = "gift", id = "p2", paid = false }));
        Assert.Null((await Read(a, $"ulists/{a.Uid}/lists/gift/items/p2"))!["paidAt"]);

        // an editor adds themself as one of the list's people; someone outside the list can't be picked by uid
        await Ok(Act(a, "share.add", new { email = b.Email, role = "edit", list = "gift" }));
        await Ok(Act(b, "collect.add", new { owner = a.Uid, list = "gift", id = "p4", name = "Bob", amount = 100, method = "bank", bank = "SNB", uid = b.Uid }));
        Assert.Equal(b.Uid, (string)(await Read(a, $"ulists/{a.Uid}/lists/gift/items/p4"))!["uid"]!);
        Assert.Equal("not-a-member", await Code(await Act(a, "collect.add", new { owner = a.Uid, list = "gift", id = "p5", name = "C", amount = 10, uid = c.Uid })));
        await Ok(Act(a, "collect.update", new { owner = a.Uid, list = "gift", id = "p4", uid = (string?)null, name = "Bob's brother" }));
        Assert.Null((await Read(a, $"ulists/{a.Uid}/lists/gift/items/p4"))!["uid"]);
        // view only: can't add
        await Ok(Act(a, "share.add", new { email = c.Email, role = "view", list = "gift" }));
        Assert.Equal("permission-denied", await Code(await Act(c, "collect.add", new { owner = a.Uid, list = "gift", id = "p6", name = "C", amount = 10 })));

        // people only go into money collections; a collection stays one
        await Ok(Act(a, "list.create", new { id = "shop", name = "Shop", type = "shopping" }));
        Assert.Equal("invalid-argument", await Code(await Act(a, "collect.add", new { owner = a.Uid, list = "shop", id = "p7", name = "X", amount = 10 })));
        Assert.Equal("invalid-argument", await Code(await Act(a, "entry.add", new { owner = a.Uid, list = "gift", id = "p8", name = "X", amount = 1 })));
        Assert.Equal("invalid-argument", await Code(await Act(a, "list.update", new { id = "gift", name = "Gift", type = "shopping" })));
        Assert.Equal("invalid-argument", await Code(await Act(a, "template.save", new { owner = a.Uid, list = "gift", id = "t1", name = "T" })));
        // deleting a person works like any item
        await Ok(Act(a, "items.remove", new { owner = a.Uid, list = "gift", ids = new[] { "p1" } }));
        Assert.Null(await Read(a, $"ulists/{a.Uid}/lists/gift/items/p1"));
    }

    [Fact]
    public async Task Weight_trackers_keep_dated_weigh_ins_and_stay_weight_trackers()
    {
        var a = await Register(); var b = await Register();
        await Ok(Act(b, "profile.ensure", new { }));
        await Ok(Act(a, "list.create", new { id = "w", name = "My weight", type = "weight", emoji = "scale", unit = "kg", start = 92.04, goal = 80 }));
        var list = (await Read(a, $"ulists/{a.Uid}/lists/w"))!;
        Assert.Equal("weight", (string)list["type"]!); Assert.Equal("kg", (string)list["unit"]!);
        Assert.Equal(92.0, (double)list["start"]!); Assert.Equal(80.0, (double)list["goal"]!); Assert.Equal("scale", (string)list["emoji"]!);
        // a goal is optional; an odd unit falls back to kg; weights must make sense
        await Ok(Act(a, "list.create", new { id = "w2", name = "Second", type = "weight", unit = "stone", start = 70, goal = (double?)null }));
        var w2 = (await Read(a, $"ulists/{a.Uid}/lists/w2"))!;
        Assert.Equal("kg", (string)w2["unit"]!); Assert.Null(w2["goal"]);
        Assert.Equal("invalid-argument", await Code(await Act(a, "list.create", new { id = "w3", name = "Third", type = "weight", start = 0 })));
        // lose or gain: the goal must be on that side of the start
        Assert.Equal("lose", (string)list["aim"]!);
        Assert.Equal("invalid-argument", await Code(await Act(a, "list.create", new { id = "w4", name = "Fourth", type = "weight", start = 70, goal = 80, aim = "lose" })));
        Assert.Equal("invalid-argument", await Code(await Act(a, "list.create", new { id = "w4", name = "Fourth", type = "weight", start = 70, goal = 60, aim = "gain" })));
        await Ok(Act(a, "list.create", new { id = "w4", name = "Fourth", type = "weight", start = 60, goal = 70, aim = "gain" }));
        Assert.Equal("gain", (string)(await Read(a, $"ulists/{a.Uid}/lists/w4"))!["aim"]!);

        await Ok(Act(a, "weighin.add", new { owner = a.Uid, list = "w", id = "x1", weight = 90.55, day = "2026-12-01", note = "after the holiday" }));
        var x1 = (await Read(a, $"ulists/{a.Uid}/lists/w/items/x1"))!;
        Assert.Equal(90.6, (double)x1["weight"]!); Assert.Equal("2026-12-01", (string)x1["day"]!); Assert.Equal("after the holiday", (string)x1["name"]!);
        Assert.Equal("invalid-argument", await Code(await Act(a, "weighin.add", new { owner = a.Uid, list = "w", id = "x2", weight = 5000, day = "2026-12-02" })));
        Assert.Equal("invalid-argument", await Code(await Act(a, "weighin.add", new { owner = a.Uid, list = "w", id = "x2", weight = 80, day = "yesterday" })));
        await Ok(Act(a, "weighin.update", new { owner = a.Uid, list = "w", id = "x1", weight = 89.9, day = "2026-12-02", note = "" }));
        x1 = (await Read(a, $"ulists/{a.Uid}/lists/w/items/x1"))!;
        Assert.Equal(89.9, (double)x1["weight"]!); Assert.Equal("2026-12-02", (string)x1["day"]!); Assert.Equal("", (string)x1["name"]!);

        // shared view only: can read, can't write down a weigh-in
        await Ok(Act(a, "share.add", new { email = b.Email, role = "view", list = "w" }));
        Assert.Equal("permission-denied", await Code(await Act(b, "weighin.add", new { owner = a.Uid, list = "w", id = "x3", weight = 80, day = "2026-12-03" })));
        // weigh-ins only go to weight trackers, budget amounts only to budgets
        await Ok(Act(a, "list.create", new { id = "shop", name = "Shop", type = "shopping" }));
        Assert.Equal("invalid-argument", await Code(await Act(a, "weighin.add", new { owner = a.Uid, list = "shop", id = "x4", weight = 80, day = "2026-12-03" })));
        Assert.Equal("invalid-argument", await Code(await Act(a, "entry.add", new { owner = a.Uid, list = "w", id = "x5", name = "X", amount = 1 })));
        // a weight tracker stays a weight tracker
        Assert.Equal("invalid-argument", await Code(await Act(a, "list.update", new { id = "w", name = "My weight", type = "shopping" })));
        Assert.Equal("invalid-argument", await Code(await Act(a, "template.save", new { owner = a.Uid, list = "w", id = "t1", name = "T" })));
        await Ok(Act(a, "list.update", new { id = "w", name = "My weight", type = "weight", unit = "lb", start = 200, goal = 180 }));
        Assert.Equal("lb", (string)(await Read(a, $"ulists/{a.Uid}/lists/w"))!["unit"]!);
        // deleting a weigh-in works like any item
        await Ok(Act(a, "items.remove", new { owner = a.Uid, list = "w", ids = new[] { "x1" } }));
        Assert.Null(await Read(a, $"ulists/{a.Uid}/lists/w/items/x1"));
    }
}
