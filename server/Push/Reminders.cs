using System.Text.Json.Nodes;
using Microsoft.AspNetCore.SignalR;
using SharedLists.Data;

namespace SharedLists;

/// <summary>
/// Due dates on items: when an item with a due time is not ticked by then, the person it is given to
/// (or, if nobody, everyone on the list) gets a "due" notification in the bell and on their phone.
/// Items with a due time are kept in one queue record, reminders/queue = { r: { "owner|list|item": { at } } },
/// written by the item actions (Actions.SetReminder) and read here once a minute. Apps never read it.
/// The free plan sleeps when nobody uses the app, so a reminder can come a little late (sent on waking).
/// </summary>
public sealed class Reminders(IDocumentStore store, IHubContext<ChangesHub> hub, ILogger<Reminders> log) : BackgroundService
{
    public const string QueuePath = "reminders/queue";
    /// <summary>Limits for an item's "every" (minutes between repeated reminders).</summary>
    public const int MinEvery = 15, MaxEvery = 525600;
    public static string Key(string owner, string lid, string id) => $"{owner}|{lid}|{id}";

    // the earliest reminder still to come, kept in memory so the minute timer only reads the queue when one is due.
    // Starts at 0 (unknown: read once after start). The app runs as one instance, so this is the only copy.
    static long nextAt;
    /// <summary>Called when an item gets a due time (Actions.SetReminder).</summary>
    public static void Due(long at) { long cur; while (at < (cur = Interlocked.Read(ref nextAt)) && Interlocked.CompareExchange(ref nextAt, at, cur) != cur) { } }

    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(60));
        do
        {
            try { await RunDueAsync(DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()); }
            catch (Exception e) { log.LogWarning(e, "reminders failed"); }
        } while (await timer.WaitForNextTickAsync(stop));
    }

    /// <summary>Sends every reminder due by now and takes it out of the queue. Returns how many were sent.</summary>
    public async Task<int> RunDueAsync(long now)
    {
        // nothing due yet: don't touch the database (the free Azure SQL offer pauses only when nobody queries it)
        if (Interlocked.Read(ref nextAt) > now) return 0;
        var q = (await store.GetAsync(QueuePath))?["r"] as JsonObject;
        Interlocked.Exchange(ref nextAt, q is null ? long.MaxValue : q.Select(kv => (double?)kv.Value?["at"] ?? double.MaxValue).Where(a => a > now).DefaultIfEmpty(double.MaxValue).Min() is var m && m < long.MaxValue ? (long)m : long.MaxValue);
        if (q is null || q.Count == 0) return 0;
        var due = q.Where(kv => (double?)kv.Value?["at"] <= now).Select(kv => (kv.Key, At: (double)kv.Value!["at"]!)).ToList();
        int sent = 0;
        foreach (var (key, at) in due)
        {
            var parts = key.Split('|');
            double? next = null;
            // v129: only the Reminders page reminds; a time left on a list item from before is dropped
            if (parts.Length == 3 && parts[1] == "reminders" && await SendAsync(parts[0], parts[1], parts[2], at, now) is var (ok, nx) && ok) { sent++; next = nx; }
            await store.MutateAsync(QueuePath, cur =>
            {
                // only if it wasn't moved meanwhile; a repeating reminder takes its next time
                if (cur?["r"] is JsonObject r && (double?)r[key]?["at"] == at)
                {
                    if (next is double n) { r[key] = new JsonObject { ["at"] = n }; Due((long)n); } else r.Remove(key);
                }
                return Task.FromResult(cur);
            });
        }
        return sent;
    }

    /// <summary>The time after "at" when a reminder that repeats every "every" minutes comes next: the first one still ahead of now.</summary>
    public static double NextAt(double at, int every, long now)
    {
        double step = every * 60000.0, next = at + step;
        if (next <= now) next += Math.Ceiling((now - next + 1) / step) * step;
        return next;
    }

    /// <summary>Sends one reminder. Returns whether it was sent, and for an item that reminds again, its next time
    /// (already written to the item as its new due time, so everyone sees when the next reminder comes).</summary>
    async Task<(bool sent, double? next)> SendAsync(string owner, string lid, string id, double at, long runNow)
    {
        var basePath = $"ulists/{owner}/" + (lid == "main" ? "" : $"lists/{lid}/");
        var itemPath = basePath + "items/" + id;
        var it = await store.GetAsync(itemPath);
        if (it is null || (it["done"] is JsonValue d && d.TryGetValue<bool>(out var done) && done) || (double?)it["due"] != at) return (false, null);
        var list = await store.GetAsync($"ulists/{owner}/lists/{lid}");
        var prof = await store.GetAsync($"users/{owner}");
        // to the person it's given to, if they can still see the list; else to everyone on the list
        var everyone = new List<string> { owner };
        foreach (var (fid, acc) in prof?["access"] as JsonObject ?? [])
            if ((string?)acc?[lid] is "edit" or "view") everyone.Add(fid);
        var assignee = (string?)it["assignee"];
        var to = assignee is not null && everyone.Contains(assignee) ? [assignee] : everyone.Distinct().ToList();
        long now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        foreach (var uid in to)
        {
            var e = new JsonObject
            {
                ["id"] = $"{now:x}{Random.Shared.Next(0x10000):x4}", ["kind"] = "due", ["by"] = "", ["byUid"] = "", ["at"] = now, ["read"] = false,
                ["owner"] = owner, ["list"] = lid, ["listName"] = (string?)list?["name"] ?? "",
                ["emoji"] = (string?)list?["emoji"] ?? (lid == "main" ? "🛒" : "📋"), ["notebook"] = false, ["budget"] = false, ["reminders"] = (string?)list?["type"] == "reminders",
                ["names"] = new JsonArray((string?)it["name"] ?? ""), ["ids"] = new JsonArray(id), ["n"] = 1, ["due"] = at,
            };
            var path = $"users/{uid}/inbox/feed";
            await store.MutateAsync(path, cur =>
            {
                var events = (cur?["events"] as JsonArray ?? []).OfType<JsonObject>().Select(x => (JsonNode)x.DeepClone()).ToList();
                events.Insert(0, e.DeepClone());
                return Task.FromResult<JsonObject?>(new JsonObject { ["events"] = new JsonArray(events.Take(Actions.InboxKept).ToArray()), ["at"] = now });
            });
            await ChangesHub.NotifyAsync(hub, path);
            Actions.PushEvent(uid, e);
        }
        if ((double?)it["every"] is not double ev || ev < MinEvery || ev > MaxEvery) return (true, null);
        var next = NextAt(at, (int)ev, Math.Max(runNow, now));
        if (next > ((double?)it["until"] ?? double.MaxValue)) return (true, null);   // the last one of its repeats
        bool moved = false;
        await store.MutateAsync(itemPath, cur =>
        {
            // only if nobody changed the time or ticked it meanwhile
            if (cur is null || (double?)cur["due"] != at || (cur["done"] is JsonValue cd && cd.TryGetValue<bool>(out var cdone) && cdone)) return Task.FromResult(cur);
            cur["due"] = next; moved = true;
            return Task.FromResult<JsonObject?>(cur);
        });
        if (!moved) return (true, null);
        await ChangesHub.NotifyAsync(hub, itemPath);
        return (true, next);
    }
}
