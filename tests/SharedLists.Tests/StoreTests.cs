using System.Text.Json.Nodes;
using Google.Cloud.Firestore;
using SharedLists.Auth;
using SharedLists.Data;
using Xunit;

namespace SharedLists.Tests;

/// <summary>
/// The same checks for every place the data can live: in memory (local runs and the other tests) and Firebase's Firestore,
/// where the live app keeps it since 8 Dec 2026. The Firestore runs need the Firestore emulator:
///   npx firebase emulators:start --only firestore --project demo-lists   (then FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 dotnet test)
/// Without FIRESTORE_EMULATOR_HOST only the in-memory store is checked.
/// </summary>
public class StoreTests
{
    static readonly bool Emulator = !string.IsNullOrEmpty(Environment.GetEnvironmentVariable("FIRESTORE_EMULATOR_HOST"));
    public static TheoryData<string> Stores() => Emulator ? new TheoryData<string> { "memory", "firestore" } : new TheoryData<string> { "memory" };

    static FirestoreDb Db() => new FirestoreDbBuilder { ProjectId = "demo-lists", EmulatorDetection = Google.Api.Gax.EmulatorDetection.EmulatorOnly }.Build();
    static IDocumentStore Docs(string kind) => kind == "firestore" ? new FirestoreDocumentStore(Db()) : new InMemoryDocumentStore();
    static IAccountStore Accounts(string kind) => kind == "firestore" ? new FirestoreAccountStore(Db()) : new InMemoryAccountStore();
    // each run writes under its own prefix, so runs against one emulator don't see each other
    static string Run() => "t" + Guid.NewGuid().ToString("N")[..10];

    [Theory, MemberData(nameof(Stores))]
    public async Task Documents_are_written_read_listed_and_deleted(string kind)
    {
        var s = Docs(kind); var r = Run();
        Assert.Null(await s.GetAsync($"users/{r}"));
        await s.MutateAsync($"users/{r}", cur => Task.FromResult<JsonObject?>(new JsonObject { ["name"] = "Sara", ["n"] = 1, ["ar"] = "سارة 🛒" }));
        var got = await s.GetAsync($"users/{r}");
        Assert.Equal("Sara", (string?)got!["name"]); Assert.Equal("سارة 🛒", (string?)got["ar"]);
        // a change sees the current content
        await s.MutateAsync($"users/{r}", cur => { cur!["n"] = (int)cur["n"]! + 1; return Task.FromResult<JsonObject?>(cur); });
        Assert.Equal(2, (int?)(await s.GetAsync($"users/{r}"))!["n"]);
        // a change that throws writes nothing
        await Assert.ThrowsAsync<InvalidOperationException>(() => s.MutateAsync($"users/{r}", _ => throw new InvalidOperationException()));
        Assert.Equal(2, (int?)(await s.GetAsync($"users/{r}"))!["n"]);
        // null deletes
        await s.MutateAsync($"users/{r}", _ => Task.FromResult<JsonObject?>(null));
        Assert.Null(await s.GetAsync($"users/{r}"));
    }

    [Theory, MemberData(nameof(Stores))]
    public async Task Lists_scans_and_finds_by_collection(string kind)
    {
        var s = Docs(kind); var r = Run();
        Task Put(string path) => s.MutateAsync(path, _ => Task.FromResult<JsonObject?>(new JsonObject { ["p"] = path }));
        await Put($"ulists/{r}a/items/b2"); await Put($"ulists/{r}a/items/a1"); await Put($"ulists/{r}a/lists/l1");
        await Put($"ulists/{r}a/lists/l1/items/x"); await Put($"ulists/{r}b/lists/l9");
        // only the documents directly inside, by id
        var items = await s.ListAsync($"ulists/{r}a/items");
        Assert.Equal(["a1", "b2"], items.Select(i => i.Id));
        Assert.Equal($"ulists/{r}a/items/a1", (string?)items[0].Data["p"]);
        Assert.Empty(await s.ListAsync($"ulists/{r}c/items"));
        // everything under a prefix, in path order
        var scan = await s.ScanAsync($"ulists/{r}a/");
        Assert.Equal([$"ulists/{r}a/items/a1", $"ulists/{r}a/items/b2", $"ulists/{r}a/lists/l1", $"ulists/{r}a/lists/l1/items/x"], scan.Select(d => d.Path));
        // a pattern with * matches one segment
        var lists = await s.FindAsync($"ulists/*/lists");
        Assert.Contains(lists, l => l.Path == $"ulists/{r}a/lists/l1");
        Assert.Contains(lists, l => l.Path == $"ulists/{r}b/lists/l9");
        Assert.DoesNotContain(lists, l => l.Path.EndsWith("/items/x"));
    }

    [Theory, MemberData(nameof(Stores))]
    public async Task Two_writers_on_one_document_lose_nothing(string kind)
    {
        var s = Docs(kind); var path = $"counters/{Run()}";
        await Task.WhenAll(Enumerable.Range(0, 8).Select(_ => s.MutateAsync(path, cur =>
        {
            var o = cur ?? new JsonObject { ["n"] = 0 };
            o["n"] = (int)o["n"]! + 1;
            return Task.FromResult<JsonObject?>(o);
        })));
        Assert.Equal(8, (int?)(await s.GetAsync(path))!["n"]);
    }

    [Theory, MemberData(nameof(Stores))]
    public async Task Accounts_sessions_and_reset_codes(string kind)
    {
        var a = Accounts(kind); var r = Run();
        var acc = new Account(r, $"{r}@example.com", "Sara", "pbkdf2:x", DateTime.UtcNow);
        Assert.True(await a.CreateAsync(acc));
        Assert.False(await a.CreateAsync(acc with { Uid = r + "2", Email = $"{r}@example.com" }));   // the email is taken
        Assert.Equal(r, (await a.FindByEmailAsync($"{r}@EXAMPLE.com"))?.Uid);
        await a.SetDisplayNameAsync(r, "Sara K"); await a.SetPasswordHashAsync(r, "pbkdf2:y");
        var back = await a.FindByUidAsync(r);
        Assert.Equal("Sara K", back!.DisplayName); Assert.Equal("pbkdf2:y", back.PasswordHash);
        // a session works until it is deleted; an expired one doesn't
        byte[] tok = Guid.NewGuid().ToByteArray(), old = Guid.NewGuid().ToByteArray();
        await a.CreateSessionAsync(tok, r, DateTime.UtcNow.AddDays(1));
        await a.CreateSessionAsync(old, r, DateTime.UtcNow.AddDays(-1));
        Assert.Equal(r, await a.UseSessionAsync(tok, DateTime.UtcNow.AddDays(30)));
        Assert.Null(await a.UseSessionAsync(old, DateTime.UtcNow.AddDays(30)));
        Assert.True((await a.LastSeenAsync()).ContainsKey(r));
        await a.DeleteSessionAsync(tok);
        Assert.Null(await a.UseSessionAsync(tok, DateTime.UtcNow.AddDays(30)));
        // signing out everywhere else keeps this one
        byte[] here = Guid.NewGuid().ToByteArray(), there = Guid.NewGuid().ToByteArray();
        await a.CreateSessionAsync(here, r, DateTime.UtcNow.AddDays(1)); await a.CreateSessionAsync(there, r, DateTime.UtcNow.AddDays(1));
        await a.DeleteSessionsAsync(r, here);
        Assert.Equal(r, await a.UseSessionAsync(here, DateTime.UtcNow.AddDays(30)));
        Assert.Null(await a.UseSessionAsync(there, DateTime.UtcNow.AddDays(30)));
        await a.DeleteSessionsAsync(r);
        Assert.Null(await a.UseSessionAsync(here, DateTime.UtcNow.AddDays(30)));
        // a reset code works once; looking at it doesn't use it up
        byte[] code = Guid.NewGuid().ToByteArray();
        await a.CreateResetAsync(code, r, DateTime.UtcNow.AddHours(1));
        Assert.Equal(r, await a.FindResetAsync(code)); Assert.Equal(r, await a.FindResetAsync(code));
        Assert.Equal(r, await a.TakeResetAsync(code));
        Assert.Null(await a.TakeResetAsync(code)); Assert.Null(await a.FindResetAsync(code));
        byte[] late = Guid.NewGuid().ToByteArray();
        await a.CreateResetAsync(late, r, DateTime.UtcNow.AddMinutes(-1));
        Assert.Null(await a.FindResetAsync(late));
        // deleting the account frees its email
        Assert.Contains(await a.ListAccountsAsync(), x => x.Uid == r);
        await a.DeleteAccountAsync(r);
        Assert.Null(await a.FindByUidAsync(r)); Assert.Null(await a.FindByEmailAsync($"{r}@example.com"));
        Assert.True(await a.CreateAsync(acc with { Uid = r + "3" }));
    }
}
