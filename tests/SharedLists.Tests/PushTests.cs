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
    public async Task A_due_item_not_ticked_reminds_the_person_its_given_to_once()
    {
        var ann = await Register("Ann"); var bob = await Register("Bob");
        await Ok(ann, "list.create", new { id = "l1", name = "Chores", emoji = "✅", type = "todo" });
        await Ok(ann, "share.add", new { email = bob.Email, role = "edit", list = "l1" });
        await Ok(ann, "inbox.clear", new { }); await Ok(bob, "inbox.clear", new { });
        long soon = DateTimeOffset.UtcNow.AddMinutes(5).ToUnixTimeMilliseconds();
        await Ok(ann, "item.add", new { owner = ann.Uid, list = "l1", id = "r1", name = "Pay rent", qty = 1 });
        await Ok(ann, "item.update", new { owner = ann.Uid, list = "l1", id = "r1", due = soon });
        await Ok(ann, "item.assign", new { owner = ann.Uid, list = "l1", id = "r1", uid = bob.Uid });
        await Ok(bob, "inbox.clear", new { });
        await Ok(ann, "item.add", new { owner = ann.Uid, list = "l1", id = "t1", name = "Water plants", qty = 1 });
        await Ok(ann, "item.update", new { owner = ann.Uid, list = "l1", id = "t1", due = soon });
        await Ok(ann, "item.tick", new { owner = ann.Uid, list = "l1", id = "t1", done = true, day = "2026-12-07" });   // done: no reminder
        // a time already past shows as overdue, with nothing to remind about
        await Ok(ann, "item.add", new { owner = ann.Uid, list = "l1", id = "p1", name = "Old bill", qty = 1 });
        await Ok(ann, "item.update", new { owner = ann.Uid, list = "l1", id = "p1", due = DateTimeOffset.UtcNow.AddHours(-1).ToUnixTimeMilliseconds() });
        await Ok(ann, "inbox.clear", new { }); await Ok(bob, "inbox.clear", new { });
        var rem = f.Services.GetRequiredService<Reminders>();
        Assert.Equal(0, await rem.RunDueAsync(soon - 1000));   // not yet
        Assert.Equal(1, await rem.RunDueAsync(soon + 1000));
        var e = Assert.Single(await Inbox(bob));
        Assert.Equal("due", (string?)e["kind"]); Assert.Equal("Pay rent", (string?)e["names"]![0]);
        Assert.Empty(await Inbox(ann));   // given to Bob, so only Bob
        Assert.Equal(0, await rem.RunDueAsync(soon + 60000));   // only once
        Assert.Equal("Pay rent is due in ✅ Chores", Actions.PushText(e, false));
        Assert.Equal("invalid-argument", (string?)(await (await ann.Http.PostAsJsonAsync("/api/act/item.update", new { owner = ann.Uid, list = "l1", id = "r1", due = 5 })).Content.ReadFromJsonAsync<JsonObject>())!["code"]);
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
