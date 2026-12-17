using System.Text.Json.Nodes;

namespace SharedLists;

/// <summary>
/// v126: Reminders are one built-in page per person, not lists people make. The page is the list record
/// ulists/{uid}/lists/reminders (type "reminders"), made the first time it is needed; it can't be renamed,
/// archived, deleted or shared as a whole. Its items are reminders: a name, an optional note, a time (due),
/// and how often it reminds again (every, until).
///
/// One reminder can be shared with chosen people (people I share with, or who share with me). Each of them gets
/// their own copy on their own Reminders page, items/s{owner}_{id}, with from = { uid, name } and src = the
/// original's id. The copy reminds them on their phone at the same times; they can tick it or take it off their
/// page, but only the person who made it can change it. The original keeps who has it in with = { uid: name }.
/// </summary>
public static partial class Actions
{
    public const string RemindersId = "reminders";
    const int ReminderShareMax = 20;
    static string RemindersBase(string uid) => $"ulists/{uid}/lists/{RemindersId}/";
    static string CopyId(string owner, string id) { var c = $"s{owner}_{id}"; return c.Length <= 64 ? c : c[..64]; }
    static bool IsTrue(JsonNode? n) => n is JsonValue v && v.TryGetValue<bool>(out var b) && b;

    /// <summary>Makes the person's Reminders page if they don't have it yet.</summary>
    static async Task EnsureRemindersPage(Act a, string uid)
    {
        var path = $"ulists/{uid}/lists/{RemindersId}";
        if (await a.Get(path) is not null) return;
        await a.Set(path, new JsonObject
        {
            ["name"] = "Reminders", ["emoji"] = "⏰", ["description"] = "", ["type"] = "reminders", ["builtIn"] = true, ["createdAt"] = Now(),
        });
    }

    /// <summary>The Reminders page is not a list: it can't be renamed, archived, deleted or shared.</summary>
    static void NotTheRemindersPage(string lid) { if (lid == RemindersId) throw new ActionError("invalid-argument"); }

    /// <summary>Puts any reminder's due time in the queue (or out, with at null), for any person's list.</summary>
    static Task QueueReminder(Act a, string owner, string lid, string id, double? at) =>
        a.Store.MutateAsync(Reminders.QueuePath, cur =>
        {
            var r = cur?["r"] as JsonObject ?? [];
            var key = Reminders.Key(owner, lid, id);
            if (at is double t) { r[key] = new JsonObject { ["at"] = t }; Reminders.Due((long)t); } else r.Remove(key);
            return Task.FromResult<JsonObject?>(new JsonObject { ["r"] = r.DeepClone() });
        });

    /// <summary>Makes the page (the app calls this before opening it) and moves the reminders of any Reminders
    /// lists made in v125 into it; those lists are then removed.</summary>
    static async Task<object?> RemindersEnsure(Act a)
    {
        var me = a.Me.Uid;
        await EnsureRemindersPage(a, me);
        int moved = 0;
        foreach (var (lid, l) in await a.Store.ListAsync($"ulists/{me}/lists"))
        {
            if (lid == RemindersId || lid == "main" || (string?)l["type"] != "reminders") continue;
            var b = $"ulists/{me}/lists/{lid}/";
            long now = Now();
            foreach (var (id, it) in await a.Store.ListAsync(b + "items"))
            {
                var nid = await a.Get(RemindersBase(me) + "items/" + id) is null ? id : $"{id[..Math.Min(id.Length, 50)]}m{now % 100000}";
                var copy = (JsonObject)it.DeepClone();
                copy.Remove("assignee"); copy.Remove("assigneeName");
                await a.Set(RemindersBase(me) + "items/" + nid, copy);
                await QueueReminder(a, me, lid, id, null);
                if ((double?)copy["due"] is double due && due > now && !IsTrue(copy["done"])) await QueueReminder(a, me, RemindersId, nid, due);
                moved++;
            }
            await DropListAccess(a, lid);
            await a.Delete($"ulists/{me}/lists/{lid}");
            foreach (var coll in new[] { "items", "trips", "meta", "photos" })
                foreach (var (docId, _) in await a.Store.ListAsync(b + coll)) await a.Delete($"{b}{coll}/{docId}");
        }
        return new { moved };
    }

    /// <summary>People a reminder can be shared with: those I share with, and those who share with me.</summary>
    static async Task<Dictionary<string, string>> ReminderPeople(Act a)
    {
        var me = a.Me.Uid;
        var r = new Dictionary<string, string>();
        var prof = await a.Get($"users/{me}");
        foreach (var src in new[] { prof?["members"], prof?["family"] })
            foreach (var (fid, nm) in src as JsonObject ?? [])
                if (IdRx().IsMatch(fid) && fid != me) r[fid] = (string?)nm ?? "";
        foreach (var (fid, d) in await a.Store.ListAsync($"users/{me}/sharedWithMe"))
            if (IdRx().IsMatch(fid) && fid != me) r[fid] = (string?)d["name"] is { Length: > 0 } n ? n : r.GetValueOrDefault(fid, "");
        return r;
    }

    /// <summary>{ id, uids: [...] }: exactly these people have this reminder of mine on their Reminders page.</summary>
    static async Task<object?> ReminderShare(Act a)
    {
        var me = a.Me.Uid;
        var id = a.Id("id");
        var uids = a.Ids("uids", ReminderShareMax).Where(u => u != me).ToList();
        var path = RemindersBase(me) + "items/" + id;
        var it = await a.Get(path) ?? throw new ActionError("not-found", 404);
        if (it["from"] is JsonObject) throw new ActionError("permission-denied", 403);
        var people = await ReminderPeople(a);
        if (uids.Any(u => !people.ContainsKey(u))) throw new ActionError("not-a-member");
        var before = (it["with"] as JsonObject ?? []).Select(kv => kv.Key).ToHashSet();
        var with = new JsonObject();
        foreach (var u in uids) with[u] = people[u];
        await a.Merge(path, new JsonObject { ["with"] = Del() });
        if (with.Count > 0) await a.Merge(path, new JsonObject { ["with"] = with });
        foreach (var gone in before.Where(u => !uids.Contains(u)))
            await DropCopy(a, gone, id);
        it["with"] = with.DeepClone();
        await SyncCopies(a, id, it);
        var added = uids.Where(u => !before.Contains(u)).ToList();
        if (added.Count > 0) await TellReminderShared(a, added, id, (string?)it["name"] ?? "", (double?)it["due"]);
        return null;
    }

    static async Task DropCopy(Act a, string uid, string id)
    {
        if (!IdRx().IsMatch(uid)) return;
        var cid = CopyId(a.Me.Uid, id);
        if (await a.Get(RemindersBase(uid) + "items/" + cid) is null) return;
        await a.Delete(RemindersBase(uid) + "items/" + cid);
        await QueueReminder(a, uid, RemindersId, cid, null);
    }

    /// <summary>Writes the reminder (as it is now, in "it") to everyone in its "with": same words and times.
    /// A copy keeps its own tick.</summary>
    static async Task SyncCopies(Act a, string id, JsonObject it)
    {
        var me = a.Me.Uid;
        long now = Now();
        foreach (var (uid, _) in it["with"] as JsonObject ?? [])
        {
            if (!IdRx().IsMatch(uid) || uid == me) continue;
            await EnsureRemindersPage(a, uid);
            var cid = CopyId(me, id);
            var cpath = RemindersBase(uid) + "items/" + cid;
            var cur = await a.Get(cpath);
            bool done = IsTrue(cur?["done"]);
            var copy = new JsonObject
            {
                ["name"] = (string?)it["name"] ?? "", ["note"] = (string?)it["note"] ?? "", ["qty"] = 1, ["cat"] = "other",
                ["done"] = done, ["doneBy"] = cur?["doneBy"]?.DeepClone(), ["doneAt"] = cur?["doneAt"]?.DeepClone(),
                ["addedBy"] = a.MyName, ["createdAt"] = (double?)cur?["createdAt"] ?? now,
                ["from"] = new JsonObject { ["uid"] = me, ["name"] = a.MyName }, ["src"] = id,
            };
            if ((double?)it["due"] is double due) copy["due"] = due;
            if ((double?)it["every"] is double ev) copy["every"] = ev;
            if ((double?)it["until"] is double un) copy["until"] = un;
            if (OkRepeat((string?)it["repeat"])) { copy["repeat"] = (string?)it["repeat"]; copy["roundAt"] = it["roundAt"]?.DeepClone(); copy["tz"] = it["tz"]?.DeepClone(); }
            await a.Set(cpath, copy);
            await QueueReminder(a, uid, RemindersId, cid, !done && (double?)it["due"] is double d && d > now ? d : null);
        }
    }

    /// <summary>After a change to one of my reminders: its copies follow (item.update, item.tick do not change copies' ticks).</summary>
    static async Task AfterReminderChange(Act a, string owner, string lid, string id)
    {
        if (lid != RemindersId || owner != a.Me.Uid) return;
        var it = await a.Get(RemindersBase(owner) + "items/" + id);
        if (it is null || it["with"] is not JsonObject w || w.Count == 0) return;
        await SyncCopies(a, id, it);
    }

    /// <summary>A reminder leaves a Reminders page: the original takes its copies with it; a copy just leaves
    /// that person's page (and the original no longer lists them).</summary>
    static async Task ReminderRemoved(Act a, string owner, string lid, JsonObject it, string id)
    {
        if (lid != RemindersId || owner != a.Me.Uid) return;
        if (it["from"] is JsonObject from && (string?)from["uid"] is string fu && IdRx().IsMatch(fu) && (string?)it["src"] is string src && IdRx().IsMatch(src))
        {
            var opath = RemindersBase(fu) + "items/" + src;
            if (await a.Get(opath) is not null) await a.Merge(opath, new JsonObject { ["with"] = new JsonObject { [a.Me.Uid] = Del() } });
            return;
        }
        foreach (var (uid, _) in it["with"] as JsonObject ?? []) await DropCopy(a, uid, id);
    }

    // ---- "Sara shared a reminder with you: Call grandma" ----
    static async Task TellReminderShared(Act a, List<string> uids, string id, string name, double? due)
    {
        long now = Now();
        foreach (var uid in uids)
        {
            var info = new JsonObject
            {
                ["owner"] = uid, ["list"] = RemindersId, ["listName"] = "", ["emoji"] = "⏰",
                ["notebook"] = false, ["budget"] = false, ["reminders"] = true,
            };
            var cid = CopyId(a.Me.Uid, id);
            await Tell(a, [uid], () =>
            {
                var e = NewEvent(a, "reminderShared", info, now);
                e["names"] = new JsonArray(name); e["ids"] = new JsonArray(cid); e["n"] = 1;
                if (due is double d) e["due"] = d;
                return e;
            });
        }
    }
}
