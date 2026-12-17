using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using SharedLists.Auth;
using SharedLists.Data;
using Xunit;

namespace SharedLists.Tests;

/// <summary>Phone notifications (Push/WebPush.cs, Push/PushApi.cs) and due-date reminders (Push/Reminders.cs).</summary>
public class PushTests(AppFactory f) : IClassFixture<AppFactory>
{
    record Person(string Uid, string Email, HttpClient Http);

    async Task<Person> Register(string name)
    {
        var email = $"p{Guid.NewGuid():N}@example.com";
        var http = f.CreateClient();
        var res = await http.PostAsJsonAsync("/api/auth/register", new { email, password = "secret1", name, termsVersion = Terms.Version });
        var body = (await res.Content.ReadFromJsonAsync<JsonObject>())!;
        http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", (string)body["token"]!);
        var p = new Person((string)body["user"]!["uid"]!, email, http);
        await Ok(p, "profile.ensure", new { });
        return p;
    }
    static async Task Ok(Person p, string name, object args)
    {
        var res = await p.Http.PostAsJsonAsync("/api/act/" + name, args);
        Assert.True(res.IsSuccessStatusCode, await res.Content.ReadAsStringAsync());
    }
    static async Task<List<JsonObject>> Inbox(Person p)
    {
        var res = await p.Http.GetAsync("/api/doc?path=" + Uri.EscapeDataString($"users/{p.Uid}/inbox/feed"));
        var data = (await res.Content.ReadFromJsonAsync<JsonObject>())!["data"] as JsonObject;
        return (data?["events"] as JsonArray ?? []).OfType<JsonObject>().ToList();
    }

    [Fact]
    public void Encryption_matches_the_RFC_8291_example()
    {
        static byte[] U(string s) => WebPush.UnB64(s);
        var asPub = U("BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8");
        var server = ECDiffieHellman.Create(new ECParameters
        {
            Curve = ECCurve.NamedCurves.nistP256, D = U("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw"),
            Q = new ECPoint { X = asPub[1..33], Y = asPub[33..65] },
        });
        var body = WebPush.Encrypt(U("BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4"),
            U("BTBZMqHH6r4Tts7J_aSIgg"), Encoding.UTF8.GetBytes("When I grow up, I want to be a watermelon"), U("DGv6ra1nlYgDCS1FRnbzlw"), server);
        Assert.Equal("DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN", WebPush.B64(body));
    }

    [Fact]
    public async Task A_phone_subscribes_with_the_servers_key_and_bad_subscriptions_are_refused()
    {
        var p = await Register("Ann");
        var key = (string)(await p.Http.GetFromJsonAsync<JsonObject>("/api/push/key"))!["key"]!;
        Assert.Equal(65, WebPush.UnB64(key).Length);
        Assert.Equal(key, (string)(await p.Http.GetFromJsonAsync<JsonObject>("/api/push/key"))!["key"]!);   // the same key every time
        using var phone = ECDiffieHellman.Create(ECCurve.NamedCurves.nistP256);
        var q = phone.ExportParameters(false).Q;
        var p256 = WebPush.B64([4, .. q.X!, .. q.Y!]);
        var ok = await p.Http.PostAsJsonAsync("/api/push/subscribe", new { endpoint = "https://push.example.com/abc", p256dh = p256, auth = WebPush.B64(RandomNumberGenerator.GetBytes(16)), lang = "ar" });
        Assert.Equal(HttpStatusCode.OK, ok.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await p.Http.PostAsJsonAsync("/api/push/subscribe", new { endpoint = "http://push.example.com/abc", p256dh = p256, auth = "AAAAAAAAAAAAAAAAAAAAAA" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await p.Http.PostAsJsonAsync("/api/push/subscribe", new { endpoint = "https://push.example.com/abc", p256dh = "xyz", auth = "AAAAAAAAAAAAAAAAAAAAAA" })).StatusCode);
        // nobody can read the subscriptions or the server's keys, not even their owner
        Assert.NotEqual(HttpStatusCode.OK, (await p.Http.GetAsync("/api/doc?path=" + Uri.EscapeDataString($"users/{p.Uid}/push/subs"))).StatusCode);
        Assert.NotEqual(HttpStatusCode.OK, (await p.Http.GetAsync("/api/doc?path=" + Uri.EscapeDataString("config/vapid"))).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await f.CreateClient().GetAsync("/api/push/key")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await p.Http.PostAsJsonAsync("/api/push/unsubscribe", new { endpoint = "https://push.example.com/abc" })).StatusCode);
    }

    [Fact]
    public async Task List_items_get_no_time_or_reminder_only_the_Reminders_page_does()
    {
        var ann = await Register("Ann"); var bob = await Register("Bob");
        await Ok(ann, "list.create", new { id = "l1", name = "Chores", emoji = "✅", type = "todo" });
        await Ok(ann, "share.add", new { email = bob.Email, role = "edit", list = "l1" });
        long soon = DateTimeOffset.UtcNow.AddDays(50).ToUnixTimeMilliseconds();   // far ahead, clear of the other tests' reminders
        await Ok(ann, "item.add", new { owner = ann.Uid, list = "l1", id = "r1", name = "Pay rent", qty = 1 });
        // an older app sending a time with other changes: the change is kept, the time left out
        await Ok(ann, "item.update", new { owner = ann.Uid, list = "l1", id = "r1", name = "Pay the rent", due = soon, every = 60 });
        var it = (await Doc($"ulists/{ann.Uid}/lists/l1/items/r1"))!;
        Assert.Equal("Pay the rent", (string?)it["name"]); Assert.Null(it["due"]); Assert.Null(it["every"]);
        Assert.Equal("invalid-argument", (string?)(await (await ann.Http.PostAsJsonAsync("/api/act/item.update", new { owner = ann.Uid, list = "l1", id = "r1", due = soon })).Content.ReadFromJsonAsync<JsonObject>())!["code"]);
        // a time left on a list item from before: nobody is reminded, and it leaves the queue
        await f.Services.GetRequiredService<IDocumentStore>().MutateAsync($"ulists/{ann.Uid}/lists/l1/items/r1", cur => { cur!["due"] = soon; return Task.FromResult(cur); });
        await f.Services.GetRequiredService<IDocumentStore>().MutateAsync("reminders/queue", cur => { cur ??= new JsonObject(); if (cur["r"] is not JsonObject) cur["r"] = new JsonObject(); cur["r"]![$"{ann.Uid}|l1|r1"] = new JsonObject { ["at"] = soon }; return Task.FromResult<JsonObject?>(cur); });
        await Ok(ann, "inbox.clear", new { }); await Ok(bob, "inbox.clear", new { });
        var rem = f.Services.GetRequiredService<Reminders>();
        Reminders.Due(soon);
        await rem.RunDueAsync(soon + 1000);
        Assert.Empty(await Inbox(ann)); Assert.Empty(await Inbox(bob));
        Assert.Null((await Doc("reminders/queue"))?["r"]?[$"{ann.Uid}|l1|r1"]);
    }

    [Fact]
    public async Task A_reminder_set_to_repeat_comes_back_every_so_often_until_ticked()
    {
        var ann = await Register("Ann");
        long soon = DateTimeOffset.UtcNow.AddMinutes(5).ToUnixTimeMilliseconds();
        await Ok(ann, "item.add", new { owner = ann.Uid, list = "reminders", id = "w1", name = "Drink water", qty = 1 });
        await Ok(ann, "item.update", new { owner = ann.Uid, list = "reminders", id = "w1", due = soon, every = 120 });
        await Ok(ann, "inbox.clear", new { });
        var rem = f.Services.GetRequiredService<Reminders>();
        async Task<double?> Due() => (double?)((await (await ann.Http.GetAsync("/api/doc?path=" + Uri.EscapeDataString($"ulists/{ann.Uid}/lists/reminders/items/w1"))).Content.ReadFromJsonAsync<JsonObject>())!["data"]!["due"]);
        Assert.Equal(1, await rem.RunDueAsync(soon + 1000));
        Assert.Equal(soon + 120 * 60000, await Due());   // the item shows its next time
        Assert.Equal(0, await rem.RunDueAsync(soon + 60 * 60000));   // not again before two hours
        Assert.Equal(1, await rem.RunDueAsync(soon + 120 * 60000 + 1000));
        // the app asleep for a day: one reminder on waking, then the next one still ahead
        Assert.Equal(1, await rem.RunDueAsync(soon + 26 * 3600000L + 1000));
        Assert.Equal(soon + 28 * 3600000L, await Due());
        Assert.Equal(3, (await Inbox(ann)).Count);
        // ticked: no more reminders
        await Ok(ann, "item.tick", new { owner = ann.Uid, list = "reminders", id = "w1", done = true, day = "2026-12-17" });
        Assert.Equal(0, await rem.RunDueAsync(soon + 30 * 3600000L));
        // a past time with a repeat moves on to its next time instead of going quiet; 0 stops repeating
        await Ok(ann, "item.tick", new { owner = ann.Uid, list = "reminders", id = "w1", done = false, day = "2026-12-17" });
        long past = DateTimeOffset.UtcNow.AddMinutes(-50).ToUnixTimeMilliseconds();
        await Ok(ann, "item.update", new { owner = ann.Uid, list = "reminders", id = "w1", due = past, every = 60 });
        Assert.Equal(past + 60 * 60000, await Due());
        await Ok(ann, "item.update", new { owner = ann.Uid, list = "reminders", id = "w1", every = 0 });
        foreach (var bad in new object[] { 5, -60, 1.5, 600000 })
            Assert.Equal("invalid-argument", (string?)(await (await ann.Http.PostAsJsonAsync("/api/act/item.update", new { owner = ann.Uid, list = "reminders", id = "w1", every = bad })).Content.ReadFromJsonAsync<JsonObject>())!["code"]);
    }

    [Fact]
    public async Task A_window_of_reminders_comes_back_every_week_and_ticking_moves_it_on()
    {
        var ann = await Register("Ann");
        long seven = DateTimeOffset.UtcNow.AddDays(80).ToUnixTimeMilliseconds(), M = 60000, W = 7 * 24 * 60 * M;   // far ahead, clear of the other tests
        // every 15 minutes from 7 until 8, and all of that again every week
        await Ok(ann, "item.add", new { owner = ann.Uid, list = "reminders", id = "k1", name = "Kids' medicine", qty = 1 });
        await Ok(ann, "item.update", new { owner = ann.Uid, list = "reminders", id = "k1", due = seven, every = 15, until = seven + 60 * M, repeat = "week", tz = 180 });
        Assert.Equal("invalid-argument", (string?)(await (await ann.Http.PostAsJsonAsync("/api/act/item.update", new { owner = ann.Uid, list = "reminders", id = "k1", tz = 2000 })).Content.ReadFromJsonAsync<JsonObject>())!["code"]);
        await Ok(ann, "inbox.clear", new { });
        var rem = f.Services.GetRequiredService<Reminders>();
        async Task<JsonObject> Item() => (await (await ann.Http.GetAsync("/api/doc?path=" + Uri.EscapeDataString($"ulists/{ann.Uid}/lists/reminders/items/k1"))).Content.ReadFromJsonAsync<JsonObject>())!["data"]!.AsObject();
        for (int m = 0; m <= 120; m += 5) await rem.RunDueAsync(seven + m * M + 1000);
        Assert.Equal(5, (await Inbox(ann)).Count);
        // the window is over: it waits for next week, 7 until 8 again
        var it = await Item();
        Assert.Equal(seven + W, (double)it["due"]!); Assert.Equal(seven + W, (double)it["roundAt"]!); Assert.Equal(seven + W + 60 * M, (double)it["until"]!);
        Assert.Equal(1, await rem.RunDueAsync(seven + W + 1000));
        // ticked during the window: done for this week, back the next
        await Ok(ann, "item.tick", new { owner = ann.Uid, list = "reminders", id = "k1", done = true, day = "2026-12-17" });
        it = await Item();
        Assert.False((bool)it["done"]!); Assert.Equal(seven + 2 * W, (double)it["due"]!);
        Assert.Equal(0, await rem.RunDueAsync(seven + W + 30 * M));
        Assert.Equal(1, await rem.RunDueAsync(seven + 2 * W + 1000));
    }

    [Theory]
    [InlineData("days:0,3", 180, "2026-12-17T23:05:00+03:00", "2026-12-20T23:05:00+03:00")]   // Thursday -> Sunday
    [InlineData("days:4", 180, "2026-12-17T23:05:00+03:00", "2026-12-24T23:05:00+03:00")]     // same day: a week on
    [InlineData("month", 0, "2026-01-31T09:00:00+00:00", "2026-02-28T09:00:00+00:00")]
    [InlineData("2weeks", 0, "2026-01-31T09:00:00+00:00", "2026-02-14T09:00:00+00:00")]
    public void The_next_round_follows_the_persons_own_calendar(string repeat, int tz, string from, string next)
    {
        var f0 = DateTimeOffset.Parse(from).ToUnixTimeMilliseconds();
        Assert.Equal(DateTimeOffset.Parse(next).ToUnixTimeMilliseconds(), Reminders.NextStart(f0, repeat, tz, f0));
    }

    [Fact]
    public async Task Repeats_stop_after_their_until_time()
    {
        var ann = await Register("Ann");
        long seven = DateTimeOffset.UtcNow.AddDays(40).ToUnixTimeMilliseconds(), M = 60000;   // far ahead, clear of the other tests' reminders
        // every 15 minutes from 7 until 8: 7:00, 7:15, 7:30, 7:45, 8:00 and no more
        await Ok(ann, "item.add", new { owner = ann.Uid, list = "reminders", id = "m1", name = "Medicine", qty = 1 });
        await Ok(ann, "item.update", new { owner = ann.Uid, list = "reminders", id = "m1", due = seven, every = 15, until = seven + 60 * M });
        await Ok(ann, "inbox.clear", new { });
        var rem = f.Services.GetRequiredService<Reminders>();
        for (int m = 0; m <= 120; m += 5) await rem.RunDueAsync(seven + m * M + 1000);
        Assert.Equal(5, (await Inbox(ann)).Count);
        // taking "until" away again: it repeats until ticked
        await Ok(ann, "item.update", new { owner = ann.Uid, list = "reminders", id = "m1", until = (object?)null });
    }

    async Task<JsonObject?> Doc(string path) => await f.Services.GetRequiredService<IDocumentStore>().GetAsync(path);
    static async Task Refused(Person p, string name, object args)
    {
        var res = await p.Http.PostAsJsonAsync("/api/act/" + name, args);
        Assert.False(res.IsSuccessStatusCode, name + " should be refused");
    }

    [Fact]
    public async Task Reminders_are_one_built_in_page_that_cant_be_made_renamed_or_shared()
    {
        var ann = await Register("Ann");
        // nobody makes a Reminders list any more
        await Refused(ann, "list.create", new { id = "rm", name = "My reminders", emoji = "⏰", type = "reminders" });
        // the page appears with the first reminder
        Assert.Null(await Doc($"ulists/{ann.Uid}/lists/reminders"));
        long soon = DateTimeOffset.UtcNow.AddDays(61).ToUnixTimeMilliseconds();
        await Ok(ann, "item.add", new { owner = ann.Uid, list = "reminders", id = "x1", name = "Call grandma", qty = 1, cat = "other" });
        var page = (await Doc($"ulists/{ann.Uid}/lists/reminders"))!;
        Assert.Equal("reminders", (string?)page["type"]);
        Assert.True((bool?)page["builtIn"]);
        // it can't be renamed, archived, deleted or shared as a whole
        await Refused(ann, "list.update", new { id = "reminders", name = "Mine", emoji = "⏰", type = "reminders" });
        await Refused(ann, "list.archive", new { id = "reminders", archived = true });
        await Refused(ann, "list.delete", new { id = "reminders" });
        await Refused(ann, "share.add", new { email = "someone@example.com", role = "edit", list = "reminders" });
        Assert.NotNull(await Doc($"ulists/{ann.Uid}/lists/reminders"));
        await Ok(ann, "item.update", new { owner = ann.Uid, list = "reminders", id = "x1", due = soon });
        await Ok(ann, "inbox.clear", new { });
        await f.Services.GetRequiredService<Reminders>().RunDueAsync(soon + 1000);
        var e = Assert.Single(await Inbox(ann));
        Assert.Equal("due", (string?)e["kind"]);
        Assert.Equal("⏰ Reminder: Call grandma", Actions.PushText(e, false));
    }

    [Fact]
    public async Task A_repeating_reminder_reaches_the_phone_every_time_not_only_the_first()
    {
        var ann = await Register("Ann");
        long start = DateTimeOffset.UtcNow.AddDays(62).ToUnixTimeMilliseconds();
        await Ok(ann, "item.add", new { owner = ann.Uid, list = "reminders", id = "pill", name = "Take my medicine", qty = 1, cat = "other" });
        await Ok(ann, "item.update", new { owner = ann.Uid, list = "reminders", id = "pill", due = start, every = 15, until = start + 60 * 60000 });
        await Ok(ann, "inbox.clear", new { });
        var rem = f.Services.GetRequiredService<Reminders>();
        for (int i = 0; i < 3; i++) await rem.RunDueAsync(start + i * 15 * 60000 + 1000);
        var sent = (await Inbox(ann)).Where(x => (string?)x["kind"] == "due" && (x["ids"] as JsonArray)?[0]?.ToString() == "pill").ToList();
        Assert.Equal(3, sent.Count);
        // each one is its own notification on the phone: the same tag would let a phone (iPhone) swap it in silently
        Assert.Equal(3, sent.Select(Actions.PushTag).Distinct().Count());
    }

    [Fact]
    public async Task One_reminder_can_be_shared_and_reminds_each_person_on_their_own_page()
    {
        var ann = await Register("Ann");
        var bob = await Register("Bob");
        var stranger = await Register("Cy");
        await Ok(ann, "share.add", new { email = bob.Email, role = "edit" });   // Bob is one of Ann's people (no list shared)
        long soon = DateTimeOffset.UtcNow.AddDays(63).ToUnixTimeMilliseconds();
        await Ok(ann, "item.add", new { owner = ann.Uid, list = "reminders", id = "r1", name = "Mum's birthday", qty = 1, cat = "other" });
        await Ok(ann, "item.update", new { owner = ann.Uid, list = "reminders", id = "r1", due = soon });
        // only people Ann shares with (or who share with her)
        await Refused(ann, "reminder.share", new { owner = ann.Uid, list = "reminders", id = "r1", uids = new[] { stranger.Uid } });
        await Ok(bob, "inbox.clear", new { });
        await Ok(ann, "reminder.share", new { owner = ann.Uid, list = "reminders", id = "r1", uids = new[] { bob.Uid } });
        var cid = $"s{ann.Uid}_r1";
        var copy = (await Doc($"ulists/{bob.Uid}/lists/reminders/items/{cid}"))!;
        Assert.Equal("Mum's birthday", (string?)copy["name"]);
        Assert.Equal(soon, (double?)copy["due"]);
        Assert.Equal("Ann", (string?)copy["from"]?["name"]);
        Assert.Equal("Bob", (string?)(await Doc($"ulists/{ann.Uid}/lists/reminders/items/r1"))!["with"]?[bob.Uid]);
        var told = Assert.Single(await Inbox(bob));
        Assert.Equal("Ann shared a reminder with you: Mum's birthday", Actions.PushText(told, false));
        // Bob can't change it; when Ann does, his copy follows
        await Refused(bob, "item.update", new { owner = bob.Uid, list = "reminders", id = cid, name = "Something else" });
        await Ok(ann, "item.update", new { owner = ann.Uid, list = "reminders", id = "r1", name = "Mum's birthday cake", due = soon + 60000 });
        copy = (await Doc($"ulists/{bob.Uid}/lists/reminders/items/{cid}"))!;
        Assert.Equal("Mum's birthday cake", (string?)copy["name"]);
        Assert.Equal(soon + 60000, (double?)copy["due"]);
        // both are reminded
        await Ok(ann, "inbox.clear", new { }); await Ok(bob, "inbox.clear", new { });
        await f.Services.GetRequiredService<Reminders>().RunDueAsync(soon + 61000);
        Assert.Contains(await Inbox(ann), x => (string?)x["kind"] == "due");
        Assert.Contains(await Inbox(bob), x => (string?)x["kind"] == "due");
        // Bob takes it off his page: Ann's no longer lists him
        await Ok(bob, "items.remove", new { owner = bob.Uid, list = "reminders", ids = new[] { cid } });
        Assert.Null((await Doc($"ulists/{ann.Uid}/lists/reminders/items/r1"))!["with"]?[bob.Uid]);
        // shared again, then Ann deletes it: Bob's copy goes too
        await Ok(ann, "reminder.share", new { owner = ann.Uid, list = "reminders", id = "r1", uids = new[] { bob.Uid } });
        Assert.NotNull(await Doc($"ulists/{bob.Uid}/lists/reminders/items/{cid}"));
        await Ok(ann, "items.remove", new { owner = ann.Uid, list = "reminders", ids = new[] { "r1" } });
        Assert.Null(await Doc($"ulists/{bob.Uid}/lists/reminders/items/{cid}"));
    }

    [Fact]
    public async Task Reminders_lists_from_before_move_into_the_page()
    {
        var ann = await Register("Ann");
        var store = f.Services.GetRequiredService<IDocumentStore>();
        await store.MutateAsync($"ulists/{ann.Uid}/lists/old", _ => Task.FromResult<JsonObject?>(new JsonObject { ["name"] = "My reminders", ["emoji"] = "⏰", ["type"] = "reminders" }));
        await store.MutateAsync($"ulists/{ann.Uid}/lists/old/items/a1", _ => Task.FromResult<JsonObject?>(new JsonObject { ["name"] = "Water the plants", ["done"] = false, ["qty"] = 1, ["cat"] = "other" }));
        var res = await ann.Http.PostAsJsonAsync("/api/act/reminders.ensure", new { });
        Assert.True(res.IsSuccessStatusCode);
        Assert.Equal(1, (int?)(await res.Content.ReadFromJsonAsync<JsonObject>())!["result"]?["moved"]);
        Assert.Null(await Doc($"ulists/{ann.Uid}/lists/old"));
        Assert.Equal("Water the plants", (string?)(await Doc($"ulists/{ann.Uid}/lists/reminders/items/a1"))?["name"]);
    }

    /// <summary>Counts reads of the reminders queue (PR 75: the minute timer must not keep the database awake).</summary>
    sealed class CountingStore(IDocumentStore inner) : IDocumentStore
    {
        public int QueueReads;
        public Task<JsonObject?> GetAsync(string path, CancellationToken ct = default) { if (path == Reminders.QueuePath) Interlocked.Increment(ref QueueReads); return inner.GetAsync(path, ct); }
        public Task<IReadOnlyList<(string Id, JsonObject Data)>> ListAsync(string c, CancellationToken ct = default) => inner.ListAsync(c, ct);
        public Task MutateAsync(string p, Func<JsonObject?, Task<JsonObject?>> ch, CancellationToken ct = default) => inner.MutateAsync(p, ch, ct);
        public Task<IReadOnlyList<DocInfo>> ScanAsync(string p, CancellationToken ct = default) => inner.ScanAsync(p, ct);
        public Task<IReadOnlyList<(string Path, JsonObject Data)>> FindAsync(string p, CancellationToken ct = default) => inner.FindAsync(p, ct);
    }

    [Fact]
    public async Task Reminders_read_the_database_only_when_one_is_due()
    {
        var store = new CountingStore(new InMemoryDocumentStore());
        var rem = new Reminders(store, f.Services.GetRequiredService<Microsoft.AspNetCore.SignalR.IHubContext<ChangesHub>>(), Microsoft.Extensions.Logging.Abstractions.NullLogger<Reminders>.Instance);
        long far = DateTimeOffset.UtcNow.AddYears(5).ToUnixTimeMilliseconds();
        await rem.RunDueAsync(far - 2000);   // first look after a start: reads once to learn what is coming
        var reads = store.QueueReads;
        for (int i = 0; i < 5; i++) Assert.Equal(0, await rem.RunDueAsync(far - 1000));   // a quiet minute after another
        Assert.Equal(reads, store.QueueReads);
        // an item gets a due time: the timer reads the queue once that time comes, not before
        Reminders.Due(far + 60000);
        await rem.RunDueAsync(far + 30000);
        Assert.Equal(reads, store.QueueReads);
        await rem.RunDueAsync(far + 61000);
        Assert.Equal(reads + 1, store.QueueReads);
    }
}
