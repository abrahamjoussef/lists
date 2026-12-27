using SharedLists.Texts;
using System.Text.Json.Nodes;

namespace SharedLists;

/// <summary>
/// In-app notifications: what other people did that concerns you, kept in users/{uid}/inbox/feed as
/// { events: [newest first], at } and read only by that person. An event is
/// { id, kind, by, byUid, owner, list, listName, emoji, notebook, at, read, ... } where kind is one of
///   added / ticked            (items: names + ids, one person's run of changes to one list close together is one event)
///   payout                    (a savings circle: names = who received the pot)
///   left                      (a savings circle: names = who dropped out)
///   noteCreated / noteEdited / noteRestored / noteDeleted   (note: id, title)
///   shared                    (role: edit | view, also when the role changed)
///   unshared / listDeleted / removed   (removed: they stopped sharing everything with you)
///   listArchived / listRestored        (the owner put the list away under Archived, or brought it back)
/// Nobody is told about their own changes.
/// </summary>
public static partial class Actions
{
    public const int InboxKept = 60, InboxNamesKept = 5;
    public static readonly TimeSpan InboxMergeWindow = TimeSpan.FromMinutes(10);
    static string InboxPath(string uid) => $"users/{uid}/inbox/feed";

    /// <summary>The list's owner and everyone it is shared with, except the person who made the change.</summary>
    static async Task<List<string>> ListAudience(Act a, string owner, string lid)
    {
        var who = new List<string> { owner };
        var prof = await a.Get($"users/{owner}");
        foreach (var (fid, acc) in prof?["access"] as JsonObject ?? [])
            if (IdRx().IsMatch(fid) && (string?)acc?[lid] is "edit" or "view") who.Add(fid);
        return who.Where(u => u != a.Me.Uid).Distinct().ToList();
    }

    /// <summary>The name, icon and kind of a list, as the event should show it.</summary>
    static async Task<JsonObject> ListInfo(Act a, string owner, string lid)
    {
        var l = await a.Get($"ulists/{owner}/lists/{lid}");
        return new JsonObject
        {
            ["owner"] = owner, ["list"] = lid, ["listName"] = (string?)l?["name"] ?? "",
            ["emoji"] = (string?)l?["emoji"] ?? (lid == "main" ? "🛒" : "📋"), ["notebook"] = (string?)l?["type"] == "notes",
            ["budget"] = Actions.IsMoneyType((string?)l?["type"]), ["split"] = (string?)l?["type"] == "split", ["weight"] = (string?)l?["type"] == "weight", ["collect"] = (string?)l?["type"] == "collect", ["circle"] = (string?)l?["type"] == "circle", ["contacts"] = (string?)l?["type"] == "contacts", ["reminders"] = (string?)l?["type"] == "reminders",
        };
    }

    static JsonObject NewEvent(Act a, string kind, JsonObject list, long at)
    {
        var e = (JsonObject)list.DeepClone();
        e["id"] = $"{at:x}{Random.Shared.Next(0x10000):x4}"; e["kind"] = kind;
        e["by"] = a.MyName; e["byUid"] = a.Me.Uid; e["at"] = at; e["read"] = false;
        return e;
    }

    /// <summary>Puts an event at the top of each person's inbox. fold may instead change (or drop) an unread event
    /// already there: it gets the inbox's events and returns true when it handled the change itself.</summary>
    static async Task Tell(Act a, IEnumerable<string> uids, Func<JsonObject> make, Func<List<JsonObject>, bool>? fold = null)
    {
        foreach (var uid in uids.Distinct())
        {
            if (uid == a.Me.Uid || !IdRx().IsMatch(uid)) continue;
            JsonObject? added = null;
            await a.Mutate(InboxPath(uid), cur =>
            {
                var events = (cur?["events"] as JsonArray ?? []).OfType<JsonObject>().Select(e => (JsonObject)e.DeepClone()).ToList();
                if (fold is null || !fold(events)) { added = make(); events.Insert(0, added); }
                return new JsonObject
                {
                    ["events"] = new JsonArray(events.Take(InboxKept).Select(e => (JsonNode)e).ToArray()),
                    ["at"] = Now(),
                };
            });
            // a new event (not one folded into an unread one) also goes to the person's phone, for the kinds worth a buzz
            if (added is not null) PushEvent(uid, (JsonObject)added.DeepClone());
        }
    }

    // ---- phone notifications (Push/WebPush.cs) for some inbox events ----
    static readonly HashSet<string> PushKinds = ["added", "assigned", "due", "shared", "noteCreated", "reminderShared", "payout", "left"];
    public static void PushEvent(string uid, JsonObject e)
    {
        var push = WebPush.Instance;
        if (push is null || !PushKinds.Contains((string?)e["kind"] ?? "")) return;
        _ = Task.Run(() => push.SendAsync(uid, lang => new WebPush.Message(
            TextStore.Shared.Text("app", "docTitle", lang == "ar"), PushText(e, lang == "ar"),
            PushTag(e), $"./?open={e["owner"]}:{e["list"]}")));
    }
    /// <summary>A phone shows one notification per tag, a newer one taking the older one's place. Each reminder
    /// (and each time it repeats) gets its own tag: some phones (iPhone) replace a same-tag notification silently,
    /// so a reminder that repeats every 15 minutes would only be seen the first time.</summary>
    public static string PushTag(JsonObject e)
    {
        var tag = $"{e["owner"]}/{e["list"]}/{e["kind"]}";
        if ((string?)e["kind"] is "due" or "reminderShared")
            tag += "/" + string.Join(",", (e["ids"] as JsonArray ?? []).Select(x => (string?)x)) + "/" + ((double?)e["due"] ?? 0).ToString("0");
        return tag;
    }
    /// <summary>The event as one sentence in the person's language, the same words as the bell (scripts/notifications.js).</summary>
    public static string PushText(JsonObject e, bool ar)
    {
        string T(string k) => TextStore.Shared.Text("app", k, ar);
        string K = e["reminders"] is JsonValue rm && rm.TryGetValue<bool>(out var rv) && rv ? "Reminders" : e["collect"] is JsonValue cl && cl.TryGetValue<bool>(out var cv) && cv ? "Collect" : e["circle"] is JsonValue ci && ci.TryGetValue<bool>(out var civ) && civ ? "Circle" : e["contacts"] is JsonValue ct && ct.TryGetValue<bool>(out var ctv) && ctv ? "Contacts" : e["weight"] is JsonValue wt && wt.TryGetValue<bool>(out var wv) && wv ? "Weight" : e["split"] is JsonValue sp && sp.TryGetValue<bool>(out var sv) && sv ? "Split" : e["budget"] is JsonValue b && b.TryGetValue<bool>(out var bb) && bb ? "Budget" : e["notebook"] is JsonValue n && n.TryGetValue<bool>(out var nb) && nb ? "Notebook" : "List";
        var kind = (string?)e["kind"] ?? "";
        var key = kind switch { "added" => "nAdded", "payout" => "nCirclePayout", "left" => "nCircleLeft", "ticked" => K is "Collect" or "Circle" ? "nCollectPaid" : "nTicked", "assigned" => "nAssigned", "due" => (string?)e["list"] == RemindersId ? "nDueReminder" : K == "Reminders" ? "nDueReminders" : "nDue", "reminderShared" => "nReminderShared", "noteCreated" => "nNoteCreated", "shared" => "nShared" + K, _ => "" };
        if (key == "") return "";
        var names = (e["names"] as JsonArray ?? []).Select(x => (string?)x).Where(x => !string.IsNullOrEmpty(x)).Take(3).ToList();
        int total = Math.Max((int?)e["n"] ?? 0, names.Count);
        string what = names.Count == 0 ? "" : total > names.Count
            ? T("nMore").Replace("{names}", string.Join(T("nSep"), names)).Replace("{n}", (total - names.Count).ToString())
            : names.Count == 1 ? names[0]! : string.Join(T("nSep"), names.Take(names.Count - 1)) + T("nAnd") + names[^1];
        var list = ((string?)e["emoji"] is { Length: > 0 } em ? (em == "scale" ? "⚖️" : em) + " " : "") + ((string?)e["listName"] is { Length: > 0 } ln ? ln : T("mainList"));
        return T(key).Replace("{name}", (string?)e["by"] ?? "").Replace("{what}", what).Replace("{list}", list).Replace("{note}", (string?)e["title"] ?? "");
    }

    /// <summary>The newest unread event of this kind, by me, on this list, recent enough to add to.</summary>
    static JsonObject? Foldable(List<JsonObject> events, Act a, string kind, string owner, string lid, long now, Func<JsonObject, bool>? also = null) =>
        events.FirstOrDefault(e => (string?)e["kind"] == kind && (string?)e["byUid"] == a.Me.Uid && (string?)e["owner"] == owner
            && (string?)e["list"] == lid && e["read"] is JsonValue r && r.TryGetValue<bool>(out var rd) && !rd
            && now - ((long?)e["at"] ?? 0) < InboxMergeWindow.TotalMilliseconds && (also is null || also(e)));

    // ---- items: "Sam added Milk, Eggs and 2 more to Groceries" / "Sam ticked ..." ----
    static async Task TellItem(Act a, string kind, string itemId, string name)
    {
        string owner = a.Id("owner"), lid = a.Id("list");
        var audience = await ListAudience(a, owner, lid);
        if (audience.Count == 0) return;
        var info = await ListInfo(a, owner, lid);
        long now = Now();
        await Tell(a, audience,
            () => { var e = NewEvent(a, kind, info, now); e["names"] = new JsonArray(name); e["ids"] = new JsonArray(itemId); e["n"] = 1; return e; },
            events =>
            {
                var top = Foldable(events, a, kind, owner, lid, now);
                if (top is null) return false;
                var ids = (top["ids"] as JsonArray ?? []).Select(x => (string?)x).ToList();
                if (ids.Contains(itemId)) { top["at"] = now; return true; }
                var names = top["names"] as JsonArray ?? [];
                if (names.Count < InboxNamesKept) names.Add(name);
                top["names"] = names.DeepClone();
                top["ids"] = new JsonArray(ids.Append(itemId).TakeLast(50).Select(x => (JsonNode?)x).ToArray());
                top["n"] = ((int?)top["n"] ?? names.Count) + 1; top["at"] = now;
                events.Remove(top); events.Insert(0, top);
                return true;
            });
    }

    // ---- "Sam gave you Milk in Groceries" ----
    static async Task TellAssigned(Act a, string uid, string itemId, string name)
    {
        string owner = a.Id("owner"), lid = a.Id("list");
        var info = await ListInfo(a, owner, lid);
        long now = Now();
        await Tell(a, [uid],
            () => { var e = NewEvent(a, "assigned", info, now); e["names"] = new JsonArray(name); e["ids"] = new JsonArray(itemId); e["n"] = 1; return e; },
            events =>
            {
                var top = Foldable(events, a, "assigned", owner, lid, now);
                if (top is null) return false;
                var ids = (top["ids"] as JsonArray ?? []).Select(x => (string?)x).ToList();
                if (ids.Contains(itemId)) { top["at"] = now; return true; }
                var names = top["names"] as JsonArray ?? [];
                if (names.Count < InboxNamesKept) names.Add(name);
                top["ids"] = new JsonArray(ids.Append(itemId).TakeLast(50).Select(x => (JsonNode?)x).ToArray());
                top["n"] = ((int?)top["n"] ?? names.Count) + 1; top["at"] = now;
                events.Remove(top); events.Insert(0, top);
                return true;
            });
    }

    // ticked by mistake and unticked soon after: take it back out of the unread "ticked" event
    static async Task UntellTick(Act a, string itemId)
    {
        string owner = a.Id("owner"), lid = a.Id("list");
        foreach (var uid in await ListAudience(a, owner, lid))
        {
            var feed = await a.Get(InboxPath(uid));
            bool has = (feed?["events"] as JsonArray ?? []).OfType<JsonObject>().Any(e => (string?)e["kind"] == "ticked" && (string?)e["byUid"] == a.Me.Uid
                && (string?)e["owner"] == owner && (string?)e["list"] == lid && e["ids"] is JsonArray ids && ids.Any(x => (string?)x == itemId));
            if (!has) continue;
            await a.Mutate(InboxPath(uid), cur =>
            {
                if (cur?["events"] is not JsonArray arr) return cur;
                var events = arr.OfType<JsonObject>().Select(e => (JsonObject)e.DeepClone()).ToList();
                var top = Foldable(events, a, "ticked", owner, lid, Now(), e => e["ids"] is JsonArray ids && ids.Any(x => (string?)x == itemId));
                if (top is null) return cur;
                var ids = (top["ids"] as JsonArray)!.Select(x => (string?)x).ToList();
                int at = ids.IndexOf(itemId);
                ids.RemoveAt(at);
                if (ids.Count == 0) events.Remove(top);
                else
                {
                    var names = top["names"] as JsonArray ?? [];
                    if (at < names.Count) names.RemoveAt(at);
                    top["names"] = names.DeepClone();
                    top["ids"] = new JsonArray(ids.Select(x => (JsonNode?)x).ToArray());
                    top["n"] = Math.Max(1, ((int?)top["n"] ?? 1) - 1);
                }
                return new JsonObject { ["events"] = new JsonArray(events.Select(e => (JsonNode)e).ToArray()), ["at"] = Now() };
            });
        }
    }

    // ---- notes: one person's edits to one note close together are one event ----
    static async Task TellNote(Act a, string kind, string noteId, string title)
    {
        string owner = a.Id("owner"), lid = a.Id("list");
        var audience = await ListAudience(a, owner, lid);
        if (audience.Count == 0) return;
        var info = await ListInfo(a, owner, lid);
        long now = Now();
        await Tell(a, audience,
            () => { var e = NewEvent(a, kind, info, now); e["note"] = noteId; e["title"] = title; return e; },
            kind != "noteEdited" ? null : events =>
            {
                var top = events.FirstOrDefault(e => (string?)e["note"] == noteId && (string?)e["kind"] is "noteEdited" or "noteCreated")
                    is { } e0 && Foldable([e0], a, (string)e0["kind"]!, owner, lid, now) is not null ? e0 : null;
                if (top is null) return false;
                top["title"] = title; top["at"] = now;
                events.Remove(top); events.Insert(0, top);
                return true;
            });
    }

    // ---- sharing: told to the person it is shared with ----
    static async Task TellShare(Act a, string fid, string lid, string? role)
    {
        var info = await ListInfo(a, a.Me.Uid, lid);
        long now = Now();
        await Tell(a, [fid], () =>
        {
            var e = NewEvent(a, role is null ? "unshared" : "shared", info, now);
            if (role is not null) e["role"] = role;
            return e;
        }, events =>
        {
            // a quick change of mind (edit → view, or shared then unshared) leaves only the latest word
            var top = events.FirstOrDefault(e => (string?)e["kind"] is "shared" or "unshared" && (string?)e["byUid"] == a.Me.Uid
                && (string?)e["list"] == lid && e["read"] is JsonValue r && r.TryGetValue<bool>(out var rd) && !rd
                && now - ((long?)e["at"] ?? 0) < InboxMergeWindow.TotalMilliseconds);
            if (top is null) return false;
            if (role is null && (string?)top["kind"] == "shared") { events.Remove(top); return true; }   // never saw it: nothing to tell
            top["kind"] = role is null ? "unshared" : "shared"; top["at"] = now;
            if (role is null) top.Remove("role"); else top["role"] = role;
            events.Remove(top); events.Insert(0, top);
            return true;
        });
    }

    static async Task TellRemoved(Act a, string fid) =>
        await Tell(a, [fid], () => NewEvent(a, "removed", new JsonObject { ["owner"] = a.Me.Uid }, Now()));

    /// <summary>The owner archived or restored a list: everyone it is shared with is told.</summary>
    static async Task TellArchived(Act a, string lid, bool archived)
    {
        var audience = await ListAudience(a, a.Me.Uid, lid);
        if (audience.Count == 0) return;
        var info = await ListInfo(a, a.Me.Uid, lid);
        await Tell(a, audience, () => NewEvent(a, archived ? "listArchived" : "listRestored", info, Now()));
    }

    static async Task TellListDeleted(Act a, string lid, IEnumerable<string> uids, JsonObject info) =>
        await Tell(a, uids, () => NewEvent(a, "listDeleted", info, Now()));

    /// <summary>inbox.read: { ids: [...] } marks those read, { all: true } marks everything read.</summary>
    static async Task<object?> InboxRead(Act a)
    {
        bool all = a.Has("all") && a.Bool("all");
        HashSet<string> ids = all ? [] : a.Ids("ids", InboxKept).ToHashSet();
        if (!all && ids.Count == 0) return null;
        var path = InboxPath(a.Me.Uid);
        if (await a.Get(path) is null) return null;
        await a.Mutate(path, cur =>
        {
            if (cur?["events"] is not JsonArray arr) return cur;
            foreach (var e in arr.OfType<JsonObject>())
                if (all || ids.Contains((string?)e["id"] ?? "")) e["read"] = true;
            return cur;
        });
        return null;
    }

    /// <summary>inbox.clear: empties my notifications.</summary>
    static async Task<object?> InboxClear(Act a)
    {
        var path = InboxPath(a.Me.Uid);
        if (await a.Get(path) is not null) await a.Set(path, new JsonObject { ["events"] = new JsonArray(), ["at"] = Now() });
        return null;
    }
}
