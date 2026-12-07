using System.Collections.Concurrent;
using System.Text.Json.Nodes;
using SharedLists.Data;

namespace SharedLists;

/// <summary>
/// What the admin page's activity numbers are counted from: one record per day (UTC), activity/{yyyy-MM-dd}:
///   seen:  { uid: last time (ms) that person used the app that day }
///   edits: { uid: how many changes that person saved that day }
///   kinds: { action name: how many times it was saved that day }
/// "Used the app" is any signed-in request (opening the app, reading a list, the live connection), written at most once
/// every few minutes per person. A "change" is one saved action (adding, ticking or removing items, saving a note,
/// sharing...), not the app's own housekeeping (profile.ensure, invites.settle, marking notifications read).
/// activity/ isn't matched by the sharing rules (Data/Rules.cs), so only the server reads it.
/// </summary>
public sealed class Activity(IDocumentStore store, ILogger<Activity> log)
{
    public const string Root = "activity";
    public static readonly TimeSpan SeenEvery = TimeSpan.FromMinutes(5);

    /// <summary>Actions the app runs by itself or that change nothing anyone else sees: not counted as changes.</summary>
    public static readonly IReadOnlySet<string> NotChanges = new HashSet<string> { "profile.ensure", "invites.settle", "inbox.read", "inbox.clear", "list.people" };

    readonly ConcurrentDictionary<string, DateTime> lastWrite = new();

    public static string Day(DateTime utc) => utc.ToString("yyyy-MM-dd");
    static long Ms(DateTime utc) => new DateTimeOffset(DateTime.SpecifyKind(utc, DateTimeKind.Utc)).ToUnixTimeMilliseconds();

    /// <summary>The person used the app just now (at most one write every <see cref="SeenEvery"/> per person).</summary>
    public Task SeenAsync(string uid)
    {
        var now = DateTime.UtcNow;
        if (lastWrite.TryGetValue(uid, out var t) && now - t < SeenEvery && t.Date == now.Date) return Task.CompletedTask;
        lastWrite[uid] = now;
        return WriteAsync(now, uid, null);
    }

    /// <summary>The person saved a change with the named action.</summary>
    public Task ChangedAsync(string uid, string action)
    {
        if (NotChanges.Contains(action)) return Task.CompletedTask;
        var now = DateTime.UtcNow;
        lastWrite[uid] = now;
        return WriteAsync(now, uid, action);
    }

    async Task WriteAsync(DateTime now, string uid, string? action)
    {
        try
        {
            await store.MutateAsync($"{Root}/{Day(now)}", cur =>
            {
                cur ??= new JsonObject();
                Obj(cur, "seen")[uid] = Ms(now);
                if (action is not null)
                {
                    Inc(Obj(cur, "edits"), uid);
                    Inc(Obj(cur, "kinds"), action);
                }
                return Task.FromResult<JsonObject?>(cur);
            });
        }
        catch (Exception e) { log.LogWarning(e, "Couldn't record activity"); }   // never fails the request it's counting
    }

    static JsonObject Obj(JsonObject o, string k) => o[k] as JsonObject ?? (JsonObject)(o[k] = new JsonObject());
    static void Inc(JsonObject o, string k) => o[k] = ((int?)o[k] ?? 0) + 1;

    /// <summary>Takes a deleted person out of every day's record.</summary>
    public static async Task ForgetAsync(IDocumentStore store, string uid)
    {
        foreach (var (day, data) in await store.ListAsync(Root))
        {
            bool Has(string k) => data[k] is JsonObject o && o.ContainsKey(uid);
            if (!Has("seen") && !Has("edits")) continue;
            await store.MutateAsync($"{Root}/{day}", cur =>
            {
                if (cur is null) return Task.FromResult<JsonObject?>(null);
                (cur["seen"] as JsonObject)?.Remove(uid);
                (cur["edits"] as JsonObject)?.Remove(uid);
                return Task.FromResult<JsonObject?>(cur);
            });
        }
    }
}
