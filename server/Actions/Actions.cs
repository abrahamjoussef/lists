using System.Security.Claims;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.SignalR;
using SharedLists.Auth;
using SharedLists.Data;

namespace SharedLists;

/// <summary>Thrown by an action to refuse it; the code is what the app shows a message for.</summary>
public sealed class ActionError(string code, int status = 400) : Exception(code)
{
    public string Code { get; } = code;
    public int Status { get; } = status;
}

/// <summary>
/// Every change the app makes is one of these named actions. The browser says what the person did
/// ("tick this item", "share this list with sam@..."); the server checks it, decides what that means
/// for the stored records (history, suggestions, both sides of a share, ...) and saves it.
/// The browser can only read records directly; it can't write them.
/// </summary>
public static partial class Actions
{
    static readonly string[] ListTypes = ["shopping", "todo", "packing", "event", "general", "notes", "budget", "split", "weight", "collect", "circle", "contacts", "reminders"];
    static readonly string[] ListIcons = ["🛒", "✅", "🧳", "📝", "🎉", "💊", "🏠", "🍖", "🧺", "🎁", "🌙", "🏖️", "👶", "🧹", "📦", "💰", "💳", "🤝", "scale", "⏰", "💵", "🪙", "📇"];

    // budgets: entries of a name and an amount, added up against an optional limit (pocket money, monthly spending)
    public const double AmountMax = 1_000_000_000;
    // checklists, notebooks and budgets keep different records, so a list never changes from one kind to another
    static string KindOf(string? type) => type is "notes" or "budget" or "split" or "weight" or "collect" or "circle" or "contacts" or "reminders" ? type : "list";
    /// <summary>Lists whose entries are amounts: budgets, and split costs (what each person paid, shared equally).</summary>
    public static bool IsMoneyType(string? type) => type is "budget" or "split";
    /// <summary>A weight tracker's weights: kg or lb, from 1 to 1500, kept to 1 decimal place.</summary>
    public const double WeightMin = 1, WeightMax = 1500;

    // notes: every save is kept as a version; saves by the same person close together share one version
    public const int NoteTitleMax = 120, NoteBodyMax = 20000, NoteVersionsKept = 50, ActivityKept = 100;
    public static readonly TimeSpan NoteMergeWindow = TimeSpan.FromMinutes(10);

    [GeneratedRegex("^[A-Za-z0-9_-]{1,64}$")] private static partial Regex IdRx();
    [GeneratedRegex(@"^\d{4}-\d{2}-\d{2}$")] private static partial Regex DayRx();
    [GeneratedRegex(@"^[^@\s/]+@[^@\s/]+\.[^@\s/]+$")] private static partial Regex EmailRx();

    public static void Map(WebApplication app)
    {
        app.MapPost("/api/act/{name}", async (string name, JsonObject? args, ClaimsPrincipal u, HttpContext http,
            Rules rules, IDocumentStore store, IAccountStore accounts, IHubContext<ChangesHub> hub, Activity activity) =>
        {
            var acct = await accounts.FindByUidAsync(u.FindFirstValue("uid")!);
            if (acct is null) return Results.Unauthorized();
            var a = new Act(new Caller(acct.Uid, acct.Email), acct, args ?? [], rules, store, accounts);
            try
            {
                if (!Handlers.TryGetValue(name, out var handler)) throw new ActionError("invalid-argument");
                var result = await handler(a);
                await activity.ChangedAsync(acct.Uid, name);   // counted on the admin page
                return Results.Ok(new { result, changed = a.Changed });
            }
            catch (ActionError e) { return Results.Json(new { code = e.Code }, statusCode: e.Status); }
            finally { foreach (var p in a.Changed) await ChangesHub.NotifyAsync(hub, p); }
        }).RequireAuthorization();
    }

    /// <summary>A repeat an item can have: day, week, 2weeks, month, or days of the week as "days:0,3"
    /// (0 = Sunday … 6 = Saturday, each day once, smallest first).</summary>
    public static bool OkRepeat(string? s)
    {
        if (s is "day" or "week" or "2weeks" or "month") return true;
        if (s is null || !s.StartsWith("days:") || s.Length > 18) return false;
        var last = -1;
        foreach (var p in s[5..].Split(','))
        {
            if (p.Length != 1 || p[0] < '0' || p[0] > '6' || p[0] - '0' <= last) return false;
            last = p[0] - '0';
        }
        return true;
    }
    public static readonly HashSet<string> BudgetCats = ["b_food", "b_dining", "b_transport", "b_bills", "b_home", "b_health", "b_shopping", "b_kids", "b_fun", "b_clothes", "b_care", "b_edu", "b_travel", "b_gifts", "b_subs", "b_charity", "b_pets", "b_coffee", "b_fuel", "b_car", "b_rent", "b_phone", "b_tech", "b_sport", "b_events", "b_helper", "b_gov", "b_savings", "b_loans", "b_family", "b_furniture", "b_laundry", "b_insurance", "b_work", "b_hajj", "b_stationery", "b_water", "other"];
    const int PinsMax = 10;
    const int TemplatesMax = 30, TemplateItemsMax = 300;
    /// <summary>Largest photo and thumbnail kept (bytes of JPEG); the app sends ~150 KB and ~6 KB.</summary>
    public const int PhotoMax = 450_000, ThumbMax = 24_000, NotePhotosMax = 6;
    /// <summary>Units an item's quantity can have (same ids as UNITS in scripts/list-logic.js).</summary>
    public static readonly HashSet<string> Units = ["kg", "g", "l", "ml", "lb", "pack", "box", "bottle", "can", "bag", "dozen", "bunch", "loaf", "piece"];

    static readonly Dictionary<string, Func<Act, Task<object?>>> Handlers = new()
    {
        // ---- profile ----
        ["profile.ensure"] = async a =>
        {
            var me = a.Me;
            var prof = await a.Get($"users/{me.Uid}");
            var patch = new JsonObject { ["name"] = a.MyName, ["email"] = me.Email };
            // people I share with used to be kept as family/familyEmails: move them to members/memberEmails once
            if (prof?["family"] is JsonObject || prof?["familyEmails"] is JsonObject)
            {
                patch["members"] = Join(prof["family"], prof["members"]);
                patch["memberEmails"] = Join(prof["familyEmails"], prof["memberEmails"]);
                patch["family"] = Del(); patch["familyEmails"] = Del();
            }
            await a.Merge($"users/{me.Uid}", patch);
            if (me.Email != "") await a.Set($"emails/{me.Email}", new JsonObject { ["uid"] = me.Uid, ["name"] = a.MyName });
            return null;
        },
        ["profile.rename"] = async a =>
        {
            var name = a.Text("name", 40, required: true);
            if (name.Count(char.IsLetter) < 3) throw new ActionError("invalid-argument");
            await a.Accounts.SetDisplayNameAsync(a.Me.Uid, name);
            a.MyName = name;
            await a.Merge($"users/{a.Me.Uid}", new JsonObject { ["name"] = name });
            if (a.Me.Email != "") await a.Merge($"emails/{a.Me.Email}", new JsonObject { ["uid"] = a.Me.Uid, ["name"] = name });
            // the people I share with see my new name
            var prof = await a.Get($"users/{a.Me.Uid}");
            foreach (var fid in Keys(prof?["members"]).Concat(Keys(prof?["family"])).Distinct())
                if (IdRx().IsMatch(fid)) await a.Merge($"users/{fid}/sharedWithMe/{a.Me.Uid}", new JsonObject { ["name"] = name });
            return null;
        },

        // ---- items ----
        ["item.add"] = async a =>
        {
            if (a.Id("list") == RemindersId && a.Id("owner") == a.Me.Uid) await EnsureRemindersPage(a, a.Me.Uid);
            var b = await a.ListBase(edit: true);
            var id = a.Id("id");
            var name = a.Text("name", 120, required: true);
            var item = new JsonObject
            {
                ["name"] = name, ["qty"] = a.Qty(), ["cat"] = a.Text("cat", 30),
                ["note"] = a.Text("note", 120), ["done"] = false, ["addedBy"] = a.MyName, ["doneBy"] = null,
                ["createdAt"] = Now(),
            };
            if (a.Has("unit") && a.Unit() is { Length: > 0 } unit) item["unit"] = unit;
            if (await a.Get(b + "items/" + id) is not null) throw new ActionError("already-exists", 409);
            await a.Set(b + "items/" + id, item);
            await TellItem(a, "added", id, name);
            return null;
        },
        ["item.update"] = async a =>
        {
            var b = await a.ListBase(edit: true);
            var path = b + "items/" + a.Id("id");
            var patch = new JsonObject();
            if (a.Has("name")) patch["name"] = a.Text("name", 120, required: true);
            if (a.Has("note")) patch["note"] = a.Text("note", 120);
            if (a.Has("cat")) patch["cat"] = a.Text("cat", 30);
            if (a.Has("qty")) patch["qty"] = a.Qty();
            if (a.Has("unit")) patch["unit"] = a.Unit();
            if (a.Has("repeat")) patch["repeat"] = a.Repeat();
            // v129: only the Reminders page has times and reminders; on lists, a time sent by an older app is left out
            bool timed = a.Id("list") == RemindersId;
            // remind again every so many minutes after the due time, until the item is ticked (0 = only once)
            int? every = timed && a.Has("every") ? a.Every() : null;
            if (every is int newEvery) patch["every"] = newEvery == 0 ? Del() : newEvery;
            // the repeats stop after this time (e.g. every 15 minutes from 7 pm until 8 pm); none = until ticked
            double? until = null;
            if (timed && a.Has("until")) { until = a.IsNull("until") ? null : a.When("until"); patch["until"] = until is null ? Del() : until; }
            double? due = null;
            if (timed && a.Has("due")) { due = a.IsNull("due") ? null : a.When("due"); patch["due"] = due is null ? Del() : due; }
            // v132: a reminder that comes back keeps where this round started and the person's time zone
            if (timed && a.Has("tz")) patch["tz"] = a.Tz();
            if (patch.Count == 0) throw new ActionError("invalid-argument");
            var cur = await a.Get(path) ?? throw new ActionError("not-found", 404);
            // a reminder someone shared with me: only they change it
            if (cur["from"] is JsonObject) throw new ActionError("permission-denied", 403);
            await a.Merge(path, patch);
            // the round starts at the time set (moving the time or the repeat starts it again from there)
            if (timed && (a.Has("due") || a.Has("repeat")) && (a.Has("due") ? due : (double?)cur["due"]) is double start) await a.Merge(path, new JsonObject { ["roundAt"] = start });
            if (timed && (a.Has("due") || every is not null || a.Has("until") || a.Has("repeat")))
            {
                bool isDone = cur["done"] is JsonValue dn && dn.TryGetValue<bool>(out var dv) && dv;
                double? at = a.Has("due") ? due : (double?)cur["due"];
                int ev = every ?? ((double?)cur["every"] is double ce ? (int)ce : 0);
                double? end = a.Has("until") ? until : (double?)cur["until"];
                long now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
                // a time already past is shown as overdue, with nothing left to remind about,
                // unless it reminds again: then it moves on to its next time
                if (at is double t && t <= now && ev > 0 && !isDone && Reminders.NextAt(t, ev, now) is var n && !(n > end)) { at = n; await a.Merge(path, new JsonObject { ["due"] = at }); }
                // a round that is already over moves on to the next one, if it comes back
                else if (at is double t2 && t2 <= now && !isDone && await a.Get(path) is JsonObject fresh && Reminders.NextRound(fresh, now) is double nr)
                { at = nr; await a.Set(path, fresh); }
                await SetReminder(a, a.Id("id"), isDone || at is null || at <= now ? null : at);
            }
            await AfterReminderChange(a, a.Id("owner"), a.Id("list"), a.Id("id"));
            return null;
        },
        // who can be given an item on this list: the owner and everyone who may edit it
        ["list.people"] = async a =>
        {
            await a.ListBase(edit: false);
            return new { people = await ListPeople(a, a.Id("owner"), a.Id("list")) };
        },
        // "Amira gets the milk": uid of one of the list's people, or null for nobody
        ["item.assign"] = async a =>
        {
            var b = await a.ListBase(edit: true);
            var id = a.Id("id");
            var path = b + "items/" + id;
            var it = await a.Get(path) ?? throw new ActionError("not-found", 404);
            if (a.IsNull("uid"))
            {
                await a.Merge(path, new JsonObject { ["assignee"] = Del(), ["assigneeName"] = Del() });
                return null;
            }
            var uid = a.Id("uid");
            var person = (await ListPeople(a, a.Id("owner"), a.Id("list"))).FirstOrDefault(x => x.Uid == uid) ?? throw new ActionError("not-a-member");
            await a.Merge(path, new JsonObject { ["assignee"] = uid, ["assigneeName"] = person.Name });
            if (uid != a.Me.Uid && (string?)it["assignee"] != uid) await TellAssigned(a, uid, id, (string?)it["name"] ?? "");
            return null;
        },
        // a repeating item ticked some time ago is due again: back on the list, unticked (History keeps the tick)
        ["item.renew"] = async a =>
        {
            var b = await a.ListBase(edit: true);
            var path = b + "items/" + a.Id("id");
            var it = await a.Get(path) ?? throw new ActionError("not-found", 404);
            bool done = it["done"] is JsonValue d && d.TryGetValue<bool>(out var dv) && dv;
            // only the tick the phone saw: if someone ticked or unticked it since, leave it
            if (!done || string.IsNullOrEmpty((string?)it["repeat"]) || (double?)it["doneAt"] != a.Num("doneAt")) return new { renewed = false };
            await a.Merge(path, new JsonObject { ["done"] = false, ["doneBy"] = null, ["doneAt"] = null });
            return new { renewed = true };
        },
        // ticking also files the item in History under that day ("day" is the person's own calendar day)
        ["item.tick"] = async a =>
        {
            var b = await a.ListBase(edit: true);
            var id = a.Id("id");
            var done = a.Bool("done");
            var day = a.Day();
            var it = await a.Get(b + "items/" + id) ?? throw new ActionError("not-found", 404);
            long now = Now();
            await a.Merge(b + "items/" + id, new JsonObject
            {
                ["done"] = done, ["doneBy"] = done ? a.MyName : null, ["doneAt"] = done ? now : null,
            });
            JsonNode entry = done
                ? new JsonObject { ["name"] = it["name"]?.DeepClone(), ["qty"] = it["qty"]?.DeepClone(), ["unit"] = (string?)it["unit"] ?? "", ["cat"] = it["cat"]?.DeepClone(),
                                   ["note"] = (string?)it["note"] ?? "", ["by"] = a.MyName, ["at"] = now }
                : Del();
            await a.Merge(b + "trips/d-" + day, new JsonObject { ["day"] = day, ["at"] = now, ["items"] = new JsonObject { [id] = entry } });
            bool wasDone = it["done"] is JsonValue wd && wd.TryGetValue<bool>(out var wdv) && wdv;
            // a ticked item needs no reminder; unticked, a due time still ahead counts again
            // v132: a reminder that comes back is done for this round only: it moves on to its next start
            if (done && a.Id("list") == RemindersId && OkRepeat((string?)it["repeat"]) && await a.Get(b + "items/" + id) is JsonObject fresh && Reminders.NextRound(fresh, now) is double nr)
            { await a.Set(b + "items/" + id, fresh); await SetReminder(a, id, nr); await AfterReminderChange(a, a.Id("owner"), a.Id("list"), id); }
            else if (a.Id("list") == RemindersId && (double?)it["due"] is double itDue) await SetReminder(a, id, done || itDue <= now ? null : itDue);
            if (done && !wasDone) await TellItem(a, "ticked", id, (string?)it["name"] ?? "");
            else if (!done && wasDone) await UntellTick(a, id);
            return new { at = done ? now : (long?)null };
        },
        // removing items (one, the ticked ones, or yesterday's ticked ones) keeps their names as suggestions
        ["items.remove"] = async a =>
        {
            var b = await a.ListBase(edit: true);
            var ids = a.Ids("ids", 500);
            await CircleNotStarted(a);
            var removed = new List<JsonObject>();
            foreach (var id in ids)
            {
                var it = await a.Get(b + "items/" + id);
                if (it is null) continue;
                removed.Add(it);
                await a.Delete(b + "items/" + id);
                if (it["due"] is not null) await SetReminder(a, id, null);
                await ReminderRemoved(a, a.Id("owner"), a.Id("list"), it, id);
                foreach (var side in new[] { "photo", "photoBack" })
                    if ((string?)it[side]?["id"] is string ph) await a.Delete(b + "photos/" + ph);
            }
            if (removed.Count > 0)
            {
                var recent = (await a.Get(b + "meta/recent"))?["items"] as JsonArray;
                await a.Set(b + "meta/recent", new JsonObject { ["items"] = MergeRecent(recent, removed) });
            }
            return new { removed = removed.Count };
        },

        // ---- budget entries (lists of type "budget"): items/{id} with a name and an amount ----
        ["entry.add"] = async a =>
        {
            var b = await a.BudgetBase();
            var id = a.Id("id");
            var name = a.Text("name", 120, required: true);
            var amount = a.Amount("amount");
            if (await a.Get(b + "items/" + id) is not null) throw new ActionError("already-exists", 409);
            var entry = new JsonObject
            {
                ["name"] = name, ["amount"] = amount, ["note"] = a.Text("note", 120), ["qty"] = 1, ["cat"] = a.Has("cat") ? a.BudgetCat() : "other",
                ["done"] = false, ["addedBy"] = a.MyName, ["doneBy"] = null, ["createdAt"] = Now(),
            };
            // the category was picked by hand (not guessed from the name), so "Other" stays "Other"
            if (a.Has("cat") && a.Has("catSet") && a.Bool("catSet")) entry["catSet"] = true;
            // split costs: who paid, when someone else paid than the person adding it
            if (a.Has("paidBy") && !a.IsNull("paidBy"))
            {
                var puid = a.Id("paidBy");
                if (puid != a.Me.Uid)
                {
                    var person = (await ListPeople(a, a.Id("owner"), a.Id("list"))).FirstOrDefault(x => x.Uid == puid) ?? throw new ActionError("not-a-member");
                    entry["paidBy"] = person.Name; entry["paidByUid"] = puid;
                }
            }
            // split costs: a payment from one person to another ("Amr paid Sara 50"), not something bought
            if (a.Has("pay") && a.Bool("pay"))
            {
                var people = await ListPeople(a, a.Id("owner"), a.Id("list"));
                var to = people.FirstOrDefault(x => x.Uid == a.Id("paidTo")) ?? throw new ActionError("not-a-member");
                if (to.Uid == ((string?)entry["paidByUid"] ?? a.Me.Uid)) throw new ActionError("invalid-argument");
                entry["pay"] = true; entry["paidTo"] = to.Name; entry["paidToUid"] = to.Uid;
            }
            // split costs: shared by only some of the people (everyone when none or all are picked)
            else if (a.Has("forUids") && !a.IsNull("forUids")) await SetSplitFor(a, entry);
            await a.Set(b + "items/" + id, entry);
            await TellItem(a, "added", id, $"{name} ({FormatAmount(amount)})");
            return null;
        },
        ["entry.update"] = async a =>
        {
            var b = await a.BudgetBase();
            var path = b + "items/" + a.Id("id");
            var patch = new JsonObject();
            if (a.Has("name")) patch["name"] = a.Text("name", 120, required: true);
            if (a.Has("amount")) patch["amount"] = a.Amount("amount");
            if (a.Has("cat")) { patch["cat"] = a.BudgetCat(); patch["catSet"] = true; }
            // who paid: one of the budget's people (owner or editors), or null for whoever added it
            if (a.Has("paidBy"))
            {
                if (a.IsNull("paidBy")) { patch["paidBy"] = Del(); patch["paidByUid"] = Del(); }
                else
                {
                    var puid = a.Id("paidBy");
                    var person = (await ListPeople(a, a.Id("owner"), a.Id("list"))).FirstOrDefault(x => x.Uid == puid) ?? throw new ActionError("not-a-member");
                    patch["paidBy"] = person.Name; patch["paidByUid"] = puid;
                }
            }
            if (a.Has("note")) patch["note"] = a.Text("note", 120);
            // split costs: who a payment went to
            if (a.Has("paidTo"))
            {
                var to = (await ListPeople(a, a.Id("owner"), a.Id("list"))).FirstOrDefault(x => x.Uid == a.Id("paidTo")) ?? throw new ActionError("not-a-member");
                patch["paidTo"] = to.Name; patch["paidToUid"] = to.Uid;
            }
            // split costs: who shares an expense (null = everyone)
            if (a.Has("forUids"))
            {
                if (a.IsNull("forUids")) { patch["forUids"] = Del(); patch["forNames"] = Del(); }
                else if (!await SetSplitFor(a, patch)) { patch["forUids"] = Del(); patch["forNames"] = Del(); }
            }
            // left out of the totals (kept in the list, not added up), or counted again
            if (a.Has("excluded")) patch["excluded"] = a.Bool("excluded") ? true : Del();
            if (patch.Count == 0) throw new ActionError("invalid-argument");
            if (await a.Get(path) is null) throw new ActionError("not-found", 404);
            await a.Merge(path, patch);
            return null;
        },
        // "start a new month": the entries so far are filed in History as one period with its total, and the budget starts again at 0
        ["budget.close"] = async a =>
        {
            var b = await a.BudgetBase();
            var day = a.Day();
            var list = await a.Get(a.ListDocPath());
            // the month a budget starts: this one or the next (split costs have none, and copies of the app older than v168 don't say)
            string? month = a.Has("month") ? a.Text("month", 7, required: true) : null;
            if (month is not null)
            {
                var first = DateOnly.TryParseExact(day, "yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.None, out var d) ? d : throw new ActionError("invalid-argument");
                string Key(DateOnly x) => x.ToString("yyyy-MM", System.Globalization.CultureInfo.InvariantCulture);
                if ((string?)list?["type"] != "budget" || (month != Key(first) && month != Key(first.AddMonths(1)))) throw new ActionError("invalid-argument");
            }
            // pause: file the amounts without starting a month; the budget waits until one is started or an amount is added
            var pause = a.Has("pause") && a.Bool("pause");
            if (pause && (month is not null || (string?)list?["type"] != "budget")) throw new ActionError("invalid-argument");
            var started = month is null ? null : new JsonObject { ["month"] = month, ["monthFrom"] = day, ["paused"] = Del() };
            var entries = await a.Store.ListAsync(b + "items");
            if (entries.Count == 0)
            {
                // a waiting budget starts its month: there is nothing to file
                if (started is not null && list?["paused"] is not null) await a.Merge(a.ListDocPath(), started);
                return new { closed = 0 };
            }
            long now = Now();
            var kept = new JsonObject();
            double total = 0; long from = now;
            foreach (var (id, it) in entries)
            {
                double amt = (double?)it["amount"] ?? 0;
                // entries left out of the totals are filed too, but not added up
                bool excluded = it["excluded"] is JsonValue ev && ev.TryGetValue<bool>(out var ex) && ex;
                bool pay = it["pay"] is JsonValue pv && pv.TryGetValue<bool>(out var pb) && pb;
                // payments between people are filed with the rest but aren't spending
                if (!excluded && !pay) total += amt;
                long at = (long?)it["createdAt"] ?? now; from = Math.Min(from, at);
                kept[id] = new JsonObject { ["name"] = it["name"]?.DeepClone(), ["amount"] = amt, ["note"] = (string?)it["note"] ?? "", ["by"] = it["addedBy"]?.DeepClone(), ["at"] = at,
                                            ["cat"] = (string?)it["cat"] ?? "other", ["paidBy"] = (string?)it["paidBy"] ?? (string?)it["addedBy"] };
                if (excluded) kept[id]!["excluded"] = true;
                if (pay) { kept[id]!["pay"] = true; kept[id]!["paidTo"] = it["paidTo"]?.DeepClone(); }
                if (it["forNames"] is JsonArray fn) kept[id]!["forNames"] = fn.DeepClone();
            }
            // the app names the period (so it can show it at once); without a name it is named by the time
            var pid = a.Has("id") ? a.Id("id") : now.ToString();
            await a.Set(b + "trips/p-" + pid, new JsonObject
            {
                ["kind"] = "period", ["day"] = day, ["at"] = now, ["from"] = from, ["total"] = Math.Round(total, 2),
                ["limit"] = list?["limit"]?.DeepClone(), ["closedBy"] = a.MyName, ["items"] = kept,
            });
            foreach (var (id, _) in entries) await a.Delete(b + "items/" + id);
            // without a month the app works it out from History, so an older one must not stay behind
            if (started is not null) await a.Merge(a.ListDocPath(), started);
            else if (pause || list?["month"] is not null || list?["paused"] is not null)
                await a.Merge(a.ListDocPath(), new JsonObject { ["month"] = Del(), ["monthFrom"] = Del(), ["paused"] = pause ? true : Del() });
            return new { closed = entries.Count, total = Math.Round(total, 2) };
        },

        // ---- weight tracker (lists of type "weight"): items/{id} with a weight, the day it was weighed and a short note ----
        // the note is kept as the item's name, so search and notifications treat it like any item
        ["weighin.add"] = async a =>
        {
            var b = await a.WeightBase();
            var id = a.Id("id");
            var weight = a.Weight("weight");
            var day = a.Day();
            var note = a.Text("note", 120);
            if (await a.Get(b + "items/" + id) is not null) throw new ActionError("already-exists", 409);
            await a.Set(b + "items/" + id, new JsonObject
            {
                ["name"] = note, ["weight"] = weight, ["day"] = day, ["qty"] = 1, ["cat"] = "other",
                ["done"] = false, ["addedBy"] = a.MyName, ["doneBy"] = null, ["createdAt"] = Now(),
            });
            var unit = (string?)(await a.Get(a.ListDocPath()))?["unit"] == "lb" ? "lb" : "kg";
            await TellItem(a, "added", id, $"{weight.ToString(System.Globalization.CultureInfo.InvariantCulture)} {unit}");
            return null;
        },
        ["weighin.update"] = async a =>
        {
            var b = await a.WeightBase();
            var path = b + "items/" + a.Id("id");
            var patch = new JsonObject();
            if (a.Has("weight")) patch["weight"] = a.Weight("weight");
            if (a.Has("day")) patch["day"] = a.Day();
            if (a.Has("note")) patch["name"] = a.Text("note", 120);
            if (patch.Count == 0) throw new ActionError("invalid-argument");
            if (await a.Get(path) is null) throw new ActionError("not-found", 404);
            await a.Merge(path, patch);
            return null;
        },

        // ---- collect money (lists of type "collect"): items/{id} for each person giving: their name, the amount,
        // how they paid (cash, or a bank transfer from their bank to one of mine, or another way) and whether it came yet ----
        // A person can be one of the list's people (uid) or anyone else, typed by name.
        ["collect.add"] = async a =>
        {
            var b = await a.CollectBase();
            var id = a.Id("id");
            var name = a.Text("name", 80, required: true);
            var amount = a.Amount("amount");
            if (amount <= 0) throw new ActionError("invalid-argument");
            var method = a.Has("method") ? a.CollectMethod() : "cash";
            var paid = !a.Has("paid") || a.Bool("paid");
            if (await a.Get(b + "items/" + id) is not null) throw new ActionError("already-exists", 409);
            long now = Now();
            var entry = new JsonObject
            {
                ["name"] = name, ["amount"] = amount, ["method"] = method, ["paid"] = paid, ["note"] = a.Text("note", 120), ["qty"] = 1, ["cat"] = "other",
                ["done"] = false, ["addedBy"] = a.MyName, ["doneBy"] = null, ["createdAt"] = now,
            };
            if (method == "bank") { entry["bank"] = a.Text("bank", 60); entry["toBank"] = a.Text("toBank", 60); }
            if (paid) entry["paidAt"] = now;
            await SetCollectPerson(a, entry);
            await a.Set(b + "items/" + id, entry);
            await TellItem(a, "added", id, $"{name} ({FormatAmount(amount)})");
            return null;
        },
        ["collect.update"] = async a =>
        {
            var b = await a.CollectBase();
            var path = b + "items/" + a.Id("id");
            var cur = await a.Get(path) ?? throw new ActionError("not-found", 404);
            var patch = new JsonObject();
            if (a.Has("name")) patch["name"] = a.Text("name", 80, required: true);
            if (a.Has("amount")) { var amount = a.Amount("amount"); if (amount <= 0) throw new ActionError("invalid-argument"); patch["amount"] = amount; }
            if (a.Has("method"))
            {
                var method = a.CollectMethod();
                patch["method"] = method;
                patch["bank"] = method == "bank" ? a.Text("bank", 60) : Del();
                patch["toBank"] = method == "bank" ? a.Text("toBank", 60) : Del();
            }
            else if ((string?)cur["method"] == "bank")
            {
                if (a.Has("bank")) patch["bank"] = a.Text("bank", 60);
                if (a.Has("toBank")) patch["toBank"] = a.Text("toBank", 60);
            }
            if (a.Has("paid"))
            {
                var paid = a.Bool("paid");
                bool was = cur["paid"] is not JsonValue pv || !pv.TryGetValue<bool>(out var pb) || pb;
                patch["paid"] = paid;
                if (paid && !was) patch["paidAt"] = Now(); else if (!paid) patch["paidAt"] = Del();
            }
            if (a.Has("note")) patch["note"] = a.Text("note", 120);
            if (a.Has("uid")) await SetCollectPerson(a, patch, isPatch: true);
            if (patch.Count == 0) throw new ActionError("invalid-argument");
            await a.Merge(path, patch);
            if (patch["paid"] is JsonValue np && (bool)np && patch["paidAt"] is not null)
                await TellItem(a, "ticked", a.Id("id"), $"{(string?)patch["name"] ?? (string?)cur["name"]} ({FormatAmount((double?)patch["amount"] ?? (double?)cur["amount"] ?? 0)})");
            return null;
        },

        // ---- contacts (Actions.Contacts.cs) ----
        ["contact.add"] = ContactAdd,
        ["contact.update"] = ContactUpdate,

        // ---- savings circle (Actions.Circle.cs) ----
        ["circle.add"] = CircleAdd,
        ["circle.update"] = CircleUpdate,
        ["circle.order"] = CircleOrder,
        ["circle.start"] = CircleStart,
        ["circle.pay"] = CirclePay,
        ["circle.payout"] = CirclePayout,
        ["circle.remove"] = CircleRemove,
        ["circle.leave"] = CircleLeave,
        ["circle.refund"] = CircleRefund,
        ["circle.payrest"] = CirclePayRest,
        ["circle.takeover"] = CircleTakeover,

        // ---- lists (only their owner creates, changes or deletes them) ----
        ["list.create"] = async a =>
        {
            var id = a.Id("id");
            if (id == "main") throw new ActionError("invalid-argument");
            var path = $"ulists/{a.Me.Uid}/lists/{id}";
            if (await a.Get(path) is not null) throw new ActionError("already-exists", 409);
            NotTheRemindersPage(id);
            var data = a.ListFields(main: false);
            // reminders live on the built-in Reminders page, not in lists people make
            if ((string?)data["type"] == "reminders") throw new ActionError("invalid-argument");
            await CheckListName(a, (string)data["name"]!, id);
            data["createdAt"] = Now(); data["createdBy"] = a.MyName;
            await a.Set(path, data);
            // started from one of my templates: its items go straight in
            if (a.Has("template") && !a.IsNull("template"))
            {
                var tpl = (await a.Get($"users/{a.Me.Uid}/templates/all"))?["t"]?[a.Id("template")] as JsonObject ?? throw new ActionError("not-found", 404);
                long now = Now(); int n = 0;
                foreach (var x in (tpl["items"] as JsonArray ?? []).OfType<JsonObject>().Take(TemplateItemsMax))
                {
                    var item = new JsonObject
                    {
                        ["name"] = (string?)x["name"] ?? "Item", ["qty"] = x["qty"]?.DeepClone() ?? 1, ["cat"] = (string?)x["cat"] ?? "other",
                        ["note"] = (string?)x["note"] ?? "", ["done"] = false, ["addedBy"] = a.MyName, ["doneBy"] = null, ["createdAt"] = now,
                    };
                    if (x["unit"] is JsonValue u && Units.Contains((string?)u ?? "")) item["unit"] = (string?)u;
                    if (x["repeat"] is JsonValue r && OkRepeat((string?)r)) item["repeat"] = (string?)r;
                    await a.Set($"ulists/{a.Me.Uid}/lists/{id}/items/t{now:x}{n++:x3}", item);
                }
            }
            return null;
        },
        // ---- templates: a list's items kept to start new lists from (users/{me}/templates/all) ----
        ["template.save"] = async a =>
        {
            var b = await a.ListBase(edit: false);
            var lid = a.Id("list"); var tid = a.Id("id");
            var name = a.Text("name", 40, required: true);
            var l = await a.Get(a.ListDocPath());
            var type = (string?)l?["type"] ?? "shopping";
            if (type is "notes" or "budget" or "split" or "weight" or "collect" or "circle" or "contacts" or "reminders") throw new ActionError("invalid-argument");
            var items = new JsonArray();
            foreach (var (_, d) in (await a.Store.ListAsync(b + "items")).OrderBy(x => (double?)x.Data["createdAt"] ?? 0).Take(TemplateItemsMax))
            {
                var x = new JsonObject { ["name"] = (string?)d["name"] ?? "", ["qty"] = d["qty"]?.DeepClone() ?? 1, ["cat"] = (string?)d["cat"] ?? "other", ["note"] = (string?)d["note"] ?? "" };
                if (!string.IsNullOrEmpty((string?)d["unit"])) x["unit"] = (string?)d["unit"];
                if (!string.IsNullOrEmpty((string?)d["repeat"])) x["repeat"] = (string?)d["repeat"];
                items.Add(x);
            }
            if (items.Count == 0) throw new ActionError("empty");
            var path = $"users/{a.Me.Uid}/templates/all";
            var cur = (await a.Get(path))?["t"] as JsonObject;
            if (cur is not null && cur[tid] is null && cur.Count >= TemplatesMax) throw new ActionError("too-many");
            await a.Merge(path, new JsonObject { ["t"] = new JsonObject { [tid] = new JsonObject
            {
                ["name"] = name, ["emoji"] = (string?)l?["emoji"] ?? "🛒", ["type"] = type, ["items"] = items, ["at"] = Now(),
            } } });
            return new { n = items.Count };
        },
        ["template.delete"] = async a =>
        {
            await a.Merge($"users/{a.Me.Uid}/templates/all", new JsonObject { ["t"] = new JsonObject { [a.Id("id")] = Del() } });
            return null;
        },
        ["list.update"] = async a =>
        {
            var id = a.Id("id");
            NotTheRemindersPage(id);
            var path = $"ulists/{a.Me.Uid}/lists/{id}";
            if (id != "main" && await a.Get(path) is null) throw new ActionError("not-found", 404);
            var data = a.ListFields(main: id == "main");
            // a notes list can't become a checklist or the other way round: their records are different
            var oldType = (string?)(await a.Get(path))?["type"] ?? "shopping";
            if (KindOf(oldType) != KindOf((string?)data["type"])) throw new ActionError("invalid-argument");
            if (oldType == "circle") await CircleListChange(a, path, data);
            await CheckListName(a, (string)data["name"]!, id);
            if (id == "main") data["main"] = true;
            await a.Merge(path, data);
            return null;
        },
        // the main list existed before dates were recorded: date it once from when the account was made
        ["list.dateMain"] = async a =>
        {
            var path = $"ulists/{a.Me.Uid}/lists/main";
            var cur = await a.Get(path);
            if (cur?["createdAt"] is null)
                await a.Merge(path, new JsonObject { ["createdAt"] = new DateTimeOffset(DateTime.SpecifyKind(a.Account.CreatedAt, DateTimeKind.Utc)).ToUnixTimeMilliseconds(), ["main"] = true });
            return null;
        },
        ["list.delete"] = async a =>
        {
            var id = a.Id("id");
            NotTheRemindersPage(id);
            var me = a.Me.Uid;
            var b = $"ulists/{me}/" + (id == "main" ? "" : $"lists/{id}/");
            var told = await ListAudience(a, me, id);
            var info = await ListInfo(a, me, id);
            await DropListAccess(a, id);
            // the main list's record is kept, marked deleted, so it doesn't come back on the next visit
            if (id == "main") await a.Merge($"ulists/{me}/lists/main", new JsonObject { ["deleted"] = true, ["deletedAt"] = Now(), ["main"] = true });
            else await a.Delete($"ulists/{me}/lists/{id}");
            foreach (var coll in new[] { "items", "trips", "meta", "notes", "photos" })
                foreach (var (docId, _) in await a.Store.ListAsync(b + coll))
                {
                    if (coll == "notes") await DeleteVersions(a, $"{b}notes/{docId}");
                    await a.Delete($"{b}{coll}/{docId}");
                }
            await DropFiles(a, b);
            await TellListDeleted(a, id, told, info);
            return null;
        },

        // v94: archiving puts a list, notebook or budget away without deleting anything. It leaves My pocket (for the
        // people it is shared with too) and shows under "Archived", where it can still be opened but not changed,
        // until its owner restores it. { id, archived: true | false }
        ["list.archive"] = async a =>
        {
            var id = a.Id("id");
            NotTheRemindersPage(id);
            var on = a.Bool("archived");
            var path = $"ulists/{a.Me.Uid}/lists/{id}";
            var cur = await a.Get(path);
            if (id != "main" && cur is null) throw new ActionError("not-found", 404);
            if (id == "main" && cur?["deleted"] is JsonValue dv && dv.TryGetValue<bool>(out var dl) && dl) throw new ActionError("not-found", 404);
            if (IsArchived(cur) == on) return null;
            var patch = on
                ? new JsonObject { ["archived"] = true, ["archivedAt"] = Now(), ["archivedBy"] = a.MyName }
                : new JsonObject { ["archived"] = Del(), ["archivedAt"] = Del(), ["archivedBy"] = Del() };
            if (id == "main") patch["main"] = true;
            await a.Merge(path, patch);
            await TellArchived(a, id, on);
            return null;
        },

        // v185: up to ten things pinned to the top of My pocket, one's own or shared with one. Pins are personal: they
        // are kept in users/{me}/home/pins as { p: { "owner~list": when } } and nobody else sees them.
        // { owner, list, on: true | false }
        ["home.pin"] = async a =>
        {
            string owner = a.Id("owner"), lid = a.Id("list"), key = owner + "~" + lid, path = $"users/{a.Me.Uid}/home/pins";
            // unpinning always works, also when the list is gone or no longer shared
            if (!a.Bool("on")) { await a.Merge(path, new JsonObject { ["p"] = new JsonObject { [key] = Del() } }); return null; }
            NotTheRemindersPage(lid);
            await a.ListBase(edit: false);
            var list = await a.Get(a.ListDocPath());
            if (!Pinnable(lid, list)) throw new ActionError(IsArchived(list) ? "archived" : "not-found", IsArchived(list) ? 409 : 404);
            // my own contacts show as people in My pocket, not as a list
            if (owner == a.Me.Uid && (string?)list?["type"] == "contacts") throw new ActionError("invalid-argument");
            var cur = (await a.Get(path))?["p"] as JsonObject;
            if (cur?[key] is not null) return null;
            // ten already: the ones that no longer show (deleted, archived, no longer shared) make room
            var gone = new List<string>();
            if (cur is not null && cur.Count >= PinsMax)
                foreach (var (k, _) in cur)
                    if (k.Split('~') is not [var o, var l] || await a.RoleOn(o, l) == "" || !Pinnable(l, await a.Get($"ulists/{o}/lists/{l}"))) gone.Add(k);
            bool full = false;
            await a.Mutate(path, doc =>
            {
                doc ??= new JsonObject();
                if (doc["p"] is not JsonObject pins) doc["p"] = pins = new JsonObject();
                foreach (var k in gone) pins.Remove(k);
                full = pins[key] is null && pins.Count >= PinsMax;
                if (!full) pins[key] = Now();
                return doc;
            });
            if (full) throw new ActionError("too-many");
            return null;
        },

        // ---- notes (lists of type "notes") ----
        // a note is ulists/.../notes/{id}; each saved version is .../notes/{id}/versions/v000001, v000002, ...
        // and the list's meta/activity says who created, changed, restored or deleted which note, newest first
        ["note.create"] = async a =>
        {
            var b = await a.ListBase(edit: true);
            var id = a.Id("id");
            var path = b + "notes/" + id;
            var title = a.Text("title", NoteTitleMax, required: true); var body = a.NoteBody(); var html = a.NoteHtml();
            if (await a.Get(path) is not null) throw new ActionError("already-exists", 409);
            await CheckNoteTitle(a, b, title, id);
            long now = Now();
            await a.Set(path, new JsonObject
            {
                ["title"] = title, ["body"] = body, ["html"] = html, ["createdAt"] = now, ["createdBy"] = a.MyName,
                ["updatedAt"] = now, ["updatedBy"] = a.MyName, ["updatedByUid"] = a.Me.Uid, ["rev"] = 1, ["versions"] = 1,
            });
            await a.Set(path + "/versions/" + VersionId(1), Version(a, title, body, html, now, 1, null));
            await LogActivity(a, b, id, title, "created", now);
            await TellNote(a, "noteCreated", id, title);
            return new { rev = 1 };
        },
        // "base" is the rev the person started editing from: if someone else saved since, it's still saved
        // (their text stays in the history) and the answer says conflict so the app can tell them
        ["note.save"] = async a =>
        {
            var b = await a.ListBase(edit: true);
            var path = b + "notes/" + a.Id("id");
            var cur = await a.Get(path) ?? throw new ActionError("not-found", 404);
            var title = a.Has("title") ? a.Text("title", NoteTitleMax, required: true) : (string?)cur["title"] ?? "";
            var body = a.Has("body") ? a.NoteBody() : (string?)cur["body"] ?? "";
            // formatting (v119); an app from before v119 sends only the text, and then the formatting goes
            var html = a.Has("html") ? a.NoteHtml() : a.Has("body") ? "" : (string?)cur["html"] ?? "";
            if (NameKey(title) != NameKey((string?)cur["title"] ?? "")) await CheckNoteTitle(a, b, title, DocPath.Id(path));
            int rev = (int?)cur["rev"] ?? 1;
            bool conflict = a.Has("base") && a.Int("base") != rev && (string?)cur["updatedByUid"] != a.Me.Uid;
            if (title == ((string?)cur["title"] ?? "") && body == ((string?)cur["body"] ?? "") && html == ((string?)cur["html"] ?? "")) return new { rev, conflict };
            return new { rev = await SaveNote(a, b, path, cur, title, body, html, null), conflict };
        },
        // bring back an earlier version: saved as a new version, so nothing in between is lost
        ["note.restore"] = async a =>
        {
            var b = await a.ListBase(edit: true);
            var path = b + "notes/" + a.Id("id");
            int n = a.Int("version");
            var cur = await a.Get(path) ?? throw new ActionError("not-found", 404);
            var ver = await a.Get(path + "/versions/" + VersionId(n)) ?? throw new ActionError("not-found", 404);
            // an old version without a title keeps the note's title; a title another note has taken since is refused
            var title = (string?)ver["title"] is { Length: > 0 } vt ? vt : (string?)cur["title"] ?? "";
            if (NameKey(title) != NameKey((string?)cur["title"] ?? "")) await CheckNoteTitle(a, b, title, DocPath.Id(path));
            return new { rev = await SaveNote(a, b, path, cur, title, (string?)ver["body"] ?? "", global::SharedLists.NoteHtml.Clean((string?)ver["html"]), n) };
        },
        ["note.delete"] = async a =>
        {
            var b = await a.ListBase(edit: true);
            var id = a.Id("id");
            var path = b + "notes/" + id;
            var cur = await a.Get(path);
            if (cur is null) return null;
            await DeleteVersions(a, path);
            await a.Delete(path);
            foreach (var ph in cur["photos"] as JsonArray ?? []) if ((string?)ph?["id"] is string pid) await a.Delete(b + "photos/" + pid);
            await LogActivity(a, b, id, (string?)cur["title"] ?? "", "deleted", Now());
            await TellNote(a, "noteDeleted", id, (string?)cur["title"] ?? "");
            return null;
        },

        // ---- photos (v97): a JPEG made small on the phone (scripts/photos.js), kept at {list}/photos/{id} and shown through
        // GET /api/photo (Photos/PhotoApi.cs). The item or note keeps a tiny thumbnail so lists show it without loading the photo.
        // An item has one photo (a new one replaces it); a note has up to NotePhotosMax.
        // A contact has two, the front and the back of the business card (side: "back").
        // { owner, list, id, item | note, side?, data, thumb } with data and thumb in base64
        ["photo.add"] = async a =>
        {
            var b = await a.ListBase(edit: true);
            var pid = a.Id("id");
            var data = a.Jpeg("data", PhotoMax); var thumb = a.Jpeg("thumb", ThumbMax);
            bool forItem = a.Has("item");
            var target = b + (forItem ? "items/" + a.Id("item") : "notes/" + a.Id("note"));
            var cur = await a.Get(target) ?? throw new ActionError("not-found", 404);
            var field = "photo";
            if (a.Has("side"))
            {
                if (!forItem || (string?)(await a.Get(a.ListDocPath()))?["type"] != "contacts") throw new ActionError("invalid-argument");
                field = a.Text("side", 10) switch { "front" => "photo", "back" => "photoBack", _ => throw new ActionError("invalid-argument") };
            }
            if (await a.Get(b + "photos/" + pid) is not null) throw new ActionError("already-exists", 409);
            var notePhotos = forItem ? null : cur["photos"] as JsonArray ?? [];
            if (notePhotos is { Count: >= NotePhotosMax }) throw new ActionError("resource-exhausted", 429);
            long now = Now();
            await a.Set(b + "photos/" + pid, new JsonObject { ["data"] = data, ["by"] = a.MyName, ["at"] = now, [forItem ? "item" : "note"] = DocPath.Id(target) });
            var info = new JsonObject { ["id"] = pid, ["thumb"] = thumb, ["by"] = a.MyName, ["at"] = now };
            if (forItem)
            {
                if ((string?)cur[field]?["id"] is string old) await a.Delete(b + "photos/" + old);
                await a.Merge(target, new JsonObject { [field] = info });
            }
            else
            {
                var list = (JsonArray)notePhotos!.DeepClone(); list.Add(info);
                await a.Merge(target, new JsonObject { ["photos"] = list });
            }
            return null;
        },
        // ---- attachments (v163): files on the whole list, added through POST /api/file (Actions.Files.cs). { owner, list, id }
        ["file.remove"] = RemoveFile,

        ["photo.remove"] = async a =>
        {
            var b = await a.ListBase(edit: true);
            var pid = a.Id("id");
            bool forItem = a.Has("item");
            var target = b + (forItem ? "items/" + a.Id("item") : "notes/" + a.Id("note"));
            var cur = await a.Get(target);
            await a.Delete(b + "photos/" + pid);
            if (cur is null) return null;
            if (forItem)
            {
                foreach (var side in new[] { "photo", "photoBack" })
                    if ((string?)cur[side]?["id"] == pid) await a.Merge(target, new JsonObject { [side] = Del() });
            }
            else if (cur["photos"] is JsonArray ps)
                await a.Merge(target, new JsonObject { ["photos"] = new JsonArray(ps.Where(x => (string?)x?["id"] != pid).Select(x => x!.DeepClone()).ToArray()) });
            return null;
        },

        // ---- sharing ----
        // add someone by email: shares the given list (if any) when they have an account, otherwise saves an invite
        ["share.add"] = async a =>
        {
            // by email (from the Sharing box), or by account (sharing back with someone who shared with me)
            string email; string? fid = null; string fname = "";
            if (a.Has("uid"))
            {
                fid = a.Id("uid");
                var acc = await a.Accounts.FindByUidAsync(fid) ?? throw new ActionError("not-found", 404);
                email = acc.Email; fname = acc.DisplayName;
            }
            else email = a.Email("email");
            if (email == a.Me.Email || fid == a.Me.Uid) throw new ActionError("own-email");
            var role = a.Role(required: true)!;
            var lid = a.Has("list") ? a.Id("list") : null;
            if (lid is not null) NotTheRemindersPage(lid);
            var prof = await a.Get($"users/{a.Me.Uid}");
            if (fid is null)
            {
                if (prof?["invites"]?[email] is JsonObject) throw new ActionError("already-invited");
                var who = await a.Get($"emails/{email}");
                fid = (string?)who?["uid"];
                fname = (string?)who?["name"] ?? "";
            }
            if (fid is null || !IdRx().IsMatch(fid))
            {
                var lists = new JsonObject(); if (lid is not null) lists[lid] = role;
                long at = Now();
                await a.Merge($"users/{a.Me.Uid}", new JsonObject { ["invites"] = new JsonObject { [email] = new JsonObject { ["lists"] = lists, ["at"] = at } } });
                await a.Merge($"invites/{email}/from/{a.Me.Uid}", new JsonObject { ["name"] = a.MyName, ["email"] = a.Me.Email, ["lists"] = lists.DeepClone(), ["at"] = at });
                return new { kind = "invited", email };
            }
            if (!a.Has("uid") && prof?["members"]?[fid] is not null) throw new ActionError("already-member");
            var upd = new JsonObject { ["members"] = new JsonObject { [fid] = fname }, ["memberEmails"] = new JsonObject { [fid] = email } };
            if (lid is not null) upd["access"] = new JsonObject { [fid] = new JsonObject { [lid] = role } };
            await a.Merge($"users/{a.Me.Uid}", upd);
            var sw = new JsonObject { ["name"] = a.MyName, ["email"] = a.Me.Email, ["at"] = Now() };
            if (lid is not null) sw["lists"] = new JsonObject { [lid] = role };
            await a.Merge($"users/{fid}/sharedWithMe/{a.Me.Uid}", sw);
            if (lid is not null && (string?)prof?["access"]?[fid]?[lid] != role) await TellShare(a, fid, lid, role);
            return new { kind = "shared", uid = fid, name = fname, email };
        },
        // what one person may do on one of my lists: "edit", "view", or null for nothing
        ["share.setAccess"] = async a =>
        {
            var fid = a.Id("uid"); var lid = a.Id("list"); var role = a.Role(required: false);
            if (role is not null) NotTheRemindersPage(lid);
            JsonNode v = role is null ? Del() : JsonValue.Create(role)!;
            var before = (string?)(await a.Get($"users/{a.Me.Uid}"))?["access"]?[fid]?[lid];
            await a.Merge($"users/{a.Me.Uid}", new JsonObject { ["access"] = new JsonObject { [fid] = new JsonObject { [lid] = v } } });
            await a.Merge($"users/{fid}/sharedWithMe/{a.Me.Uid}", new JsonObject { ["name"] = a.MyName, ["email"] = a.Me.Email, ["lists"] = new JsonObject { [lid] = v.DeepClone() } });
            if (before != role && IdRx().IsMatch(fid)) await TellShare(a, fid, lid, role);
            return null;
        },
        ["invite.setAccess"] = async a =>
        {
            var email = a.Email("email"); var lid = a.Id("list"); var role = a.Role(required: false);
            if (role is not null) NotTheRemindersPage(lid);
            JsonNode v = role is null ? Del() : JsonValue.Create(role)!;
            await a.Merge($"users/{a.Me.Uid}", new JsonObject { ["invites"] = new JsonObject { [email] = new JsonObject { ["lists"] = new JsonObject { [lid] = v } } } });
            await a.Merge($"invites/{email}/from/{a.Me.Uid}", new JsonObject { ["name"] = a.MyName, ["email"] = a.Me.Email, ["lists"] = new JsonObject { [lid] = v.DeepClone() } });
            return null;
        },
        ["invite.remove"] = async a =>
        {
            var email = a.Email("email");
            await a.Merge($"users/{a.Me.Uid}", new JsonObject { ["invites"] = new JsonObject { [email] = Del() } });
            await a.Delete($"invites/{email}/from/{a.Me.Uid}");
            return null;
        },
        // people I invited who have since made an account become normal members, with the same lists
        ["invites.settle"] = async a =>
        {
            var prof = await a.Get($"users/{a.Me.Uid}");
            int n = 0;
            foreach (var (em, inv) in (prof?["invites"] as JsonObject ?? []).ToList())
            {
                if (inv is not JsonObject) continue;
                var who = await a.Get($"emails/{em}");
                var fid = (string?)who?["uid"];
                if (fid is null || fid == a.Me.Uid || !IdRx().IsMatch(fid)) continue;
                var lists = inv["lists"] as JsonObject ?? [];
                var name = (string?)who!["name"] ?? em.Split('@')[0];
                await a.Merge($"users/{a.Me.Uid}", new JsonObject
                {
                    ["members"] = new JsonObject { [fid] = name }, ["memberEmails"] = new JsonObject { [fid] = em },
                    ["access"] = new JsonObject { [fid] = lists.DeepClone() }, ["invites"] = new JsonObject { [em] = Del() },
                });
                await a.Merge($"users/{fid}/sharedWithMe/{a.Me.Uid}", new JsonObject { ["name"] = a.MyName, ["email"] = a.Me.Email, ["lists"] = lists.DeepClone(), ["at"] = Now() });
                await a.Delete($"invites/{em}/from/{a.Me.Uid}");
                foreach (var (lid, r) in lists) if ((string?)r is "edit" or "view" && IdRx().IsMatch(lid)) await TellShare(a, fid, lid, (string?)r);
                n++;
            }
            return new { settled = n };
        },
        // ---- my notifications (Actions.Inbox.cs) ----
        ["inbox.read"] = InboxRead,
        // ---- the Reminders page (Actions.Reminders.cs) ----
        ["reminders.ensure"] = RemindersEnsure,
        ["reminder.share"] = ReminderShare,
        ["inbox.clear"] = InboxClear,

        ["member.remove"] = async a =>
        {
            var fid = a.Id("uid");
            var hadLists = (await a.Get($"users/{a.Me.Uid}"))?["access"]?[fid] is JsonObject acc && acc.Count > 0;
            await a.Merge($"users/{a.Me.Uid}", new JsonObject
            {
                ["members"] = new JsonObject { [fid] = Del() }, ["memberEmails"] = new JsonObject { [fid] = Del() },
                ["family"] = new JsonObject { [fid] = Del() }, ["familyEmails"] = new JsonObject { [fid] = Del() },
                ["access"] = new JsonObject { [fid] = Del() },
            });
            await a.Delete($"users/{fid}/sharedWithMe/{a.Me.Uid}");
            if (hadLists && fid != a.Me.Uid) await TellRemoved(a, fid);
            return null;
        },
    };

    /// <summary>Puts an item's due time in the reminders queue (Push/Reminders.cs), or takes it out (at null).</summary>
    static Task SetReminder(Act a, string id, double? at)
    {
        var key = Reminders.Key(a.Id("owner"), a.Id("list"), id);
        return a.Store.MutateAsync(Reminders.QueuePath, cur =>
        {
            var r = cur?["r"] as JsonObject ?? [];
            if (at is double t) { r[key] = new JsonObject { ["at"] = t }; Reminders.Due((long)t); } else r.Remove(key);
            return Task.FromResult<JsonObject?>(new JsonObject { ["r"] = r.DeepClone() });
        });
    }

    static readonly string[] CollectMethods = ["cash", "bank", "other"];
    // collect money: the person giving is one of the list's people ("uid") or someone typed by name (no uid)
    static async Task SetCollectPerson(Act a, JsonObject into, bool isPatch = false)
    {
        if (!a.Has("uid")) return;
        if (a.IsNull("uid")) { if (isPatch) into["uid"] = Del(); return; }
        var uid = a.Id("uid");
        _ = (await ListPeople(a, a.Id("owner"), a.Id("list"))).FirstOrDefault(x => x.Uid == uid) ?? throw new ActionError("not-a-member");
        into["uid"] = uid;
    }

    // split costs: the people an expense is shared by, from the uids in "forUids" (only the list's people count).
    // Writes forUids + forNames and returns true, or writes nothing when none or everyone is picked (shared by all).
    static async Task<bool> SetSplitFor(Act a, JsonObject into)
    {
        var picked = a.Ids("forUids", 50).ToHashSet();
        var people = await ListPeople(a, a.Id("owner"), a.Id("list"));
        var some = people.Where(p => picked.Contains(p.Uid)).ToList();
        if (some.Count == 0 || some.Count >= people.Count) return false;
        into["forUids"] = new JsonArray(some.Select(p => (JsonNode)JsonValue.Create(p.Uid)!).ToArray());
        into["forNames"] = new JsonArray(some.Select(p => (JsonNode)JsonValue.Create(p.Name)!).ToArray());
        return true;
    }

    public sealed record Person(string Uid, string Name);
    /// <summary>The owner of a list and everyone who may edit it, owner first.</summary>
    static async Task<List<Person>> ListPeople(Act a, string owner, string lid)
    {
        var prof = await a.Get($"users/{owner}");
        var ownerName = (string?)prof?["name"] ?? (owner == a.Me.Uid ? a.MyName : "");
        var people = new List<Person> { new(owner, ownerName) };
        foreach (var (fid, acc) in prof?["access"] as JsonObject ?? [])
            if (IdRx().IsMatch(fid) && fid != owner && (string?)acc?[lid] == "edit")
                people.Add(new(fid, (string?)prof?["members"]?[fid] ?? (string?)prof?["family"]?[fid] ?? ""));
        return people;
    }
    /// <summary>Is it there to be seen in My pocket? (The main list can exist without a record of its own.)</summary>
    static bool Pinnable(string lid, JsonObject? list) =>
        (list is not null || lid == "main") && !IsArchived(list) && !(list?["deleted"] is JsonValue v && v.TryGetValue<bool>(out var gone) && gone);

    public static bool IsArchived(JsonObject? list) => list?["archived"] is JsonValue v && v.TryGetValue<bool>(out var b) && b;

    // a deleted list is taken out of everyone's access and invites
    static async Task DropListAccess(Act a, string lid)
    {
        var prof = await a.Get($"users/{a.Me.Uid}");
        foreach (var (fid, acc) in prof?["access"] as JsonObject ?? [])
        {
            if (acc?[lid] is null || !IdRx().IsMatch(fid)) continue;
            await a.Merge($"users/{a.Me.Uid}", new JsonObject { ["access"] = new JsonObject { [fid] = new JsonObject { [lid] = Del() } } });
            await a.Merge($"users/{fid}/sharedWithMe/{a.Me.Uid}", new JsonObject { ["lists"] = new JsonObject { [lid] = Del() } });
        }
        foreach (var (em, inv) in prof?["invites"] as JsonObject ?? [])
        {
            if (inv?["lists"]?[lid] is null) continue;
            await a.Merge($"users/{a.Me.Uid}", new JsonObject { ["invites"] = new JsonObject { [em] = new JsonObject { ["lists"] = new JsonObject { [lid] = Del() } } } });
            await a.Merge($"invites/{em}/from/{a.Me.Uid}", new JsonObject { ["lists"] = new JsonObject { [lid] = Del() } });
        }
    }

    // ---- names: no two of one person's lists, and no two notes in one notes list, share a name ----
    // compared ignoring case and extra spaces; an unnamed main list counts as "Main list" in both languages
    public static string NameKey(string s) => string.Join(' ', s.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)).ToLowerInvariant();
    static readonly string[] MainListNames = ["main list", "القائمة الرئيسية"];

    static async Task CheckListName(Act a, string name, string selfId)
    {
        var key = NameKey(name);
        if (key == "") return;
        bool sawMain = false;
        foreach (var (id, d) in await a.Store.ListAsync($"ulists/{a.Me.Uid}/lists"))
        {
            if (id == "main") sawMain = true;
            if (id == selfId || id == RemindersId || d["deleted"] is JsonValue dv && dv.TryGetValue<bool>(out var del) && del) continue;
            var other = NameKey((string?)d["name"] ?? "");
            if (other == key || (other == "" && id == "main" && MainListNames.Contains(key))) throw new ActionError("duplicate-name", 409);
        }
        // the main list has no record until it is first renamed, but it is still there as "Main list"
        if (!sawMain && selfId != "main" && MainListNames.Contains(key)) throw new ActionError("duplicate-name", 409);
    }

    static async Task CheckNoteTitle(Act a, string b, string title, string selfId)
    {
        var key = NameKey(title);
        foreach (var (id, d) in await a.Store.ListAsync(b + "notes"))
            if (id != selfId && NameKey((string?)d["title"] ?? "") == key) throw new ActionError("duplicate-name", 409);
    }

    public static string VersionId(int n) => "v" + n.ToString("D6");

    static JsonObject Version(Act a, string title, string body, string html, long at, int n, int? restored)
    {
        var v = new JsonObject { ["title"] = title, ["body"] = body, ["html"] = html, ["by"] = a.MyName, ["byUid"] = a.Me.Uid, ["at"] = at, ["n"] = n };
        if (restored is not null) v["restored"] = restored;
        return v;
    }

    /// <summary>Saves a note's new text and files it in the note's history; returns the note's new rev.</summary>
    static async Task<int> SaveNote(Act a, string b, string path, JsonObject cur, string title, string body, string html, int? restored)
    {
        long now = Now();
        int rev = ((int?)cur["rev"] ?? 1) + 1, n = (int?)cur["versions"] ?? 0;
        var last = n > 0 ? await a.Get(path + "/versions/" + VersionId(n)) : null;
        // the same person typing on: their latest version grows instead of a new one being added
        bool sameSitting = restored is null && last is not null && last["restored"] is null
            && (string?)last["byUid"] == a.Me.Uid && now - ((long?)last["at"] ?? 0) < NoteMergeWindow.TotalMilliseconds;
        if (!sameSitting) n++;
        await a.Set(path + "/versions/" + VersionId(n), Version(a, title, body, html, now, n, restored));
        if (!sameSitting && n > NoteVersionsKept) await a.Delete(path + "/versions/" + VersionId(n - NoteVersionsKept));
        await a.Merge(path, new JsonObject
        {
            ["title"] = title, ["body"] = body, ["html"] = html, ["updatedAt"] = now, ["updatedBy"] = a.MyName, ["updatedByUid"] = a.Me.Uid,
            ["rev"] = rev, ["versions"] = n,
        });
        await LogActivity(a, b, DocPath.Id(path), title, restored is null ? "edited" : "restored", now);
        await TellNote(a, restored is null ? "noteEdited" : "noteRestored", DocPath.Id(path), title);
        return rev;
    }

    static async Task DeleteVersions(Act a, string notePath)
    {
        foreach (var (vid, _) in await a.Store.ListAsync(notePath + "/versions")) await a.Delete($"{notePath}/versions/{vid}");
    }

    /// <summary>Adds to the list's activity (newest first); one person's edits to one note close together are one entry.</summary>
    static async Task LogActivity(Act a, string b, string noteId, string title, string kind, long at)
    {
        var events = ((await a.Get(b + "meta/activity"))?["events"] as JsonArray ?? []).OfType<JsonObject>().Select(e => (JsonObject)e.DeepClone()).ToList();
        var top = events.FirstOrDefault();
        if (kind == "edited" && top is not null && (string?)top["note"] == noteId && (string?)top["byUid"] == a.Me.Uid
            && (string?)top["kind"] is "edited" or "created" && at - ((long?)top["at"] ?? 0) < NoteMergeWindow.TotalMilliseconds)
        {
            top["title"] = title; top["at"] = at;
        }
        else events.Insert(0, new JsonObject { ["note"] = noteId, ["title"] = title, ["kind"] = kind, ["by"] = a.MyName, ["byUid"] = a.Me.Uid, ["at"] = at });
        await a.Set(b + "meta/activity", new JsonObject { ["events"] = new JsonArray(events.Take(ActivityKept).Select(e => (JsonNode)e).ToArray()) });
    }

    /// <summary>Same as mergeRecent in list-logic.js: newest first, one entry per name, at most 30.</summary>
    public static JsonArray MergeRecent(JsonArray? recent, IEnumerable<JsonObject> added)
    {
        var list = (recent ?? []).OfType<JsonObject>()
            .Select(r => (Name: (string?)r["name"] ?? "", Cat: (string?)r["cat"] ?? "other")).Where(r => r.Name != "").ToList();
        foreach (var it in added)
        {
            var name = (string?)it["name"] ?? ""; if (name == "") continue;
            list.RemoveAll(r => string.Equals(r.Name, name, StringComparison.OrdinalIgnoreCase));
            list.Insert(0, (name, (string?)it["cat"] ?? "other"));
        }
        return new JsonArray(list.Take(30).Select(r => (JsonNode)new JsonObject { ["name"] = r.Name, ["cat"] = r.Cat }).ToArray());
    }

    public static string FormatAmount(double v) => v.ToString("#,0.##", System.Globalization.CultureInfo.InvariantCulture);

    static JsonObject Del() => new() { ["$delete"] = true };
    static long Now() => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
    static IEnumerable<string> Keys(JsonNode? n) => n is JsonObject o ? o.Select(kv => kv.Key) : [];
    static JsonObject Join(JsonNode? older, JsonNode? newer)
    {
        var r = new JsonObject();
        foreach (var src in new[] { older, newer }) if (src is JsonObject o) foreach (var (k, v) in o) r[k] = v?.DeepClone();
        return r;
    }

    /// <summary>One action being carried out: its arguments, who asked, and which records it changed.</summary>
    sealed class Act(Caller me, Account account, JsonObject args, Rules rules, IDocumentStore store, IAccountStore accounts)
    {
        public Caller Me => me;
        public Account Account => account;
        public IAccountStore Accounts => accounts;
        public IDocumentStore Store => store;
        public string MyName { get; set; } = account.DisplayName != "" ? account.DisplayName : account.Email.Split('@')[0];
        public List<string> Changed { get; } = [];

        public bool Has(string k) => args.ContainsKey(k);
        public bool IsNull(string k) => args[k] is null;
        public string Text(string k, int max, bool required = false)
        {
            var v = args[k] is JsonValue jv && jv.TryGetValue<string>(out var s) ? s.Trim() : (args[k] is null ? "" : throw new ActionError("invalid-argument"));
            if (v.Length > max) v = v[..max];
            if (required && v == "") throw new ActionError("invalid-argument");
            return v;
        }
        public string Id(string k) => args[k] is JsonValue jv && jv.TryGetValue<string>(out var s) && IdRx().IsMatch(s) ? s : throw new ActionError("invalid-argument");
        public List<string> Ids(string k, int max) =>
            args[k] is JsonArray arr && arr.Count <= max
                ? arr.Select(n => n is JsonValue v && v.TryGetValue<string>(out var s) && IdRx().IsMatch(s) ? s : throw new ActionError("invalid-argument")).Distinct().ToList()
                : throw new ActionError("invalid-argument");
        public List<string> Strings(string k, int max) =>
            args[k] is JsonArray arr && arr.Count <= max
                ? arr.Select(n => n is JsonValue v && v.TryGetValue<string>(out var s) ? s : throw new ActionError("invalid-argument")).ToList()
                : throw new ActionError("invalid-argument");
        public string NoteBody()
        {
            var v = args["body"] is JsonValue jv && jv.TryGetValue<string>(out var s) ? s : (args["body"] is null ? "" : throw new ActionError("invalid-argument"));
            return v.Length > NoteBodyMax ? v[..NoteBodyMax] : v;
        }
        /// <summary>A note's formatting, cleaned (NoteHtml.cs); too long to keep and only the text is kept.</summary>
        public string NoteHtml()
        {
            var v = args["html"] is JsonValue jv && jv.TryGetValue<string>(out var s) ? s : (args["html"] is null ? "" : throw new ActionError("invalid-argument"));
            if (v.Length > global::SharedLists.NoteHtml.Max * 2) return "";
            var clean = global::SharedLists.NoteHtml.Clean(v);
            return clean.Length > global::SharedLists.NoteHtml.Max ? "" : clean;
        }
        /// <summary>The person's offset from UTC in minutes (Riyadh = 180).</summary>
        public int Tz() => args["tz"] is JsonValue jv && jv.TryGetValue<double>(out var d) && d >= -840 && d <= 840 && d == Math.Floor(d) ? (int)d : throw new ActionError("invalid-argument");
        public int Int(string k) => args[k] is JsonValue jv && jv.TryGetValue<double>(out var d) && d >= 0 && d <= int.MaxValue && d == Math.Floor(d) ? (int)d : throw new ActionError("invalid-argument");
        public bool Bool(string k) => args[k] is JsonValue jv && jv.TryGetValue<bool>(out var b) ? b : throw new ActionError("invalid-argument");
        /// <summary>How many: more than 0 and up to 9999, kept to 2 decimal places ("1.5 kg").</summary>
        public double Qty() => args["qty"] is JsonValue jv && jv.TryGetValue<double>(out var d) && double.IsFinite(d) && d > 0 && d <= 9999
            ? Math.Round(d, 2, MidpointRounding.AwayFromZero) : throw new ActionError("invalid-argument");
        /// <summary>A budget entry's spending category (same ids as TYPES.budget.cats in scripts/list-types.js).</summary>
        public string BudgetCat() => args["cat"] is JsonValue jv && jv.TryGetValue<string>(out var s) && BudgetCats.Contains(s) ? s : throw new ActionError("invalid-argument");
        /// <summary>How often an item comes back after it is ticked: "" (never), day, week, 2weeks, month,
        /// or chosen days of the week as "days:0,3" (0 = Sunday … 6 = Saturday, each once, in order).</summary>
        public string Repeat() => args["repeat"] is null ? "" : args["repeat"] is JsonValue jv && jv.TryGetValue<string>(out var s) && (s == "" || OkRepeat(s)) ? s : throw new ActionError("invalid-argument");
        /// <summary>A JPEG in base64, at most max bytes; returned as base64 again.</summary>
        public string Jpeg(string k, int max)
        {
            if (args[k] is not JsonValue jv || !jv.TryGetValue<string>(out var s) || s.Length > max * 4 / 3 + 8) throw new ActionError("invalid-argument");
            byte[] bytes;
            try { bytes = Convert.FromBase64String(s); } catch (FormatException) { throw new ActionError("invalid-argument"); }
            if (bytes.Length < 100 || bytes.Length > max || bytes[0] != 0xFF || bytes[1] != 0xD8 || bytes[2] != 0xFF) throw new ActionError("invalid-argument");
            return Convert.ToBase64String(bytes);
        }
        /// <summary>A moment in time (ms since 1970), between 2020 and 2100.</summary>
        public double When(string k) => args[k] is JsonValue jv && jv.TryGetValue<double>(out var d) && d >= 1.5778368e12 && d <= 4.1024448e12 ? Math.Floor(d) : throw new ActionError("invalid-argument");
        /// <summary>Minutes between reminders: 0 (only once), or 15 minutes to a year.</summary>
        public int Every() => args["every"] is null ? 0 : args["every"] is JsonValue jv && jv.TryGetValue<double>(out var d) && (d == 0 || d >= Reminders.MinEvery && d <= Reminders.MaxEvery) && d == Math.Floor(d) ? (int)d : throw new ActionError("invalid-argument");
        public double Num(string k) => args[k] is JsonValue jv && jv.TryGetValue<double>(out var d) && double.IsFinite(d) ? d : throw new ActionError("invalid-argument");
        /// <summary>The unit of an item's quantity: one of Units, or "" for none.</summary>
        public string Unit() => args["unit"] is null ? "" : args["unit"] is JsonValue jv && jv.TryGetValue<string>(out var s) && (s == "" || Units.Contains(s)) ? s : throw new ActionError("invalid-argument");
        /// <summary>A day that exists, as "2026-12-31".</summary>
        public string Day(string k) => args[k] is JsonValue jv && jv.TryGetValue<string>(out var s) && DateOnly.TryParseExact(s, "yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.None, out _) ? s : throw new ActionError("invalid-argument");
        public string Day() => args["day"] is JsonValue jv && jv.TryGetValue<string>(out var s) && DayRx().IsMatch(s) ? s : throw new ActionError("invalid-argument");
        public string Email(string k)
        {
            var e = AuthService.Normalize(args[k] is JsonValue jv && jv.TryGetValue<string>(out var s) ? s : "");
            return e.Length <= 254 && EmailRx().IsMatch(e) ? e : throw new ActionError("invalid-email");
        }
        public string? Role(bool required)
        {
            var r = args["role"] is JsonValue jv && jv.TryGetValue<string>(out var s) ? s : null;
            if (r is "edit" or "view") return r;
            if (r is null && !required) return null;
            throw new ActionError("invalid-argument");
        }
        public JsonObject ListFields(bool main)
        {
            var name = Text("name", 40, required: !main);
            var emoji = args["emoji"] is JsonValue jv && jv.TryGetValue<string>(out var e) && ListIcons.Contains(e) ? e : "🛒";
            var type = args["type"] is JsonValue tv && tv.TryGetValue<string>(out var t) && ListTypes.Contains(t) ? t : "shopping";
            var fields = new JsonObject { ["name"] = name, ["emoji"] = emoji, ["description"] = Text("description", 120), ["type"] = type };
            // a budget can have a limit to spend (none: it just adds up) and a currency shown after amounts
            // split costs: a currency, no limit
            if (type == "split") fields["currency"] = Text("currency", 6);
            // collect money: a currency, an optional total to collect and an optional amount asked of each person
            if (type == "collect")
            {
                fields["currency"] = Text("currency", 6);
                double? goal = args["goal"] is null ? null : Amount("goal"), each = args["each"] is null ? null : Amount("each");
                if (goal <= 0 || each <= 0) throw new ActionError("invalid-argument");
                fields["goal"] = goal; fields["each"] = each;
            }
            // a savings circle: what each person pays every round, how often, and the first round's day
            if (type == "circle")
            {
                fields["currency"] = Text("currency", 6);
                var each = Amount("each");
                if (each <= 0) throw new ActionError("invalid-argument");
                fields["each"] = each;
                fields["every"] = args["every"] is JsonValue ev && ev.TryGetValue<string>(out var ey) && CircleEvery.Contains(ey) ? ey : throw new ActionError("invalid-argument");
                fields["startDay"] = Day("startDay");
            }
            // a weight tracker: kg or lb, the starting weight and an optional goal
            if (type == "weight")
            {
                fields["unit"] = args["unit"] is JsonValue uv && uv.TryGetValue<string>(out var u) && u == "lb" ? "lb" : "kg";
                fields["start"] = args["start"] is null ? null : Weight("start");
                fields["goal"] = args["goal"] is null ? null : Weight("goal");
                // lose or gain; a goal must be on that side of the start
                var aim = args["aim"] is JsonValue av && av.TryGetValue<string>(out var am) && am == "gain" ? "gain" : "lose";
                fields["aim"] = aim;
                if (fields["start"] is JsonValue sv && fields["goal"] is JsonValue gv && (aim == "gain" ? (double)gv <= (double)sv : (double)gv >= (double)sv))
                    throw new ActionError("invalid-argument");
            }
            if (type == "budget")
            {
                double? limit = args["limit"] is null ? null : Amount("limit");
                if (limit <= 0) throw new ActionError("invalid-argument");
                fields["limit"] = limit;
                fields["currency"] = Text("currency", 6);
            }
            return fields;
        }
        /// <summary>An amount of money: a number up to a billion either way, kept to 2 decimal places.</summary>
        public double Amount(string k) =>
            args[k] is JsonValue jv && jv.TryGetValue<double>(out var d) && double.IsFinite(d) && Math.Abs(d) <= AmountMax
                ? Math.Round(d, 2, MidpointRounding.AwayFromZero) : throw new ActionError("invalid-argument");
        public string ListDocPath() => $"ulists/{Id("owner")}/lists/{Id("list")}";
        /// <summary>A weight (kg or lb): more than 1 and up to 1500, kept to 1 decimal place.</summary>
        public double Weight(string k) =>
            args[k] is JsonValue jv && jv.TryGetValue<double>(out var d) && double.IsFinite(d) && d >= WeightMin && d <= WeightMax
                ? Math.Round(d, 1, MidpointRounding.AwayFromZero) : throw new ActionError("invalid-argument");
        /// <summary>Like ListBase(edit: true), for a list that must be a weight tracker.</summary>
        public async Task<string> WeightBase()
        {
            var b = await ListBase(edit: true);
            if ((string?)(await Get(ListDocPath()))?["type"] != "weight") throw new ActionError("invalid-argument");
            return b;
        }
        /// <summary>Like ListBase(edit: true), for a list that must be a money collection.</summary>
        public async Task<string> CollectBase()
        {
            var b = await ListBase(edit: true);
            if ((string?)(await Get(ListDocPath()))?["type"] != "collect") throw new ActionError("invalid-argument");
            return b;
        }
        /// <summary>How a person paid into a collection: cash, bank (a transfer, with the bank's name) or other.</summary>
        public string CollectMethod() => args["method"] is JsonValue jv && jv.TryGetValue<string>(out var s) && CollectMethods.Contains(s) ? s : throw new ActionError("invalid-argument");
        /// <summary>Like ListBase(edit: true), for a list that must be a budget.</summary>
        public async Task<string> BudgetBase()
        {
            var b = await ListBase(edit: true);
            if (!IsMoneyType((string?)(await Get(ListDocPath()))?["type"])) throw new ActionError("invalid-argument");
            return b;
        }

        /// <summary>The records path of the list named by "owner" and "list", after checking this person may use it.</summary>
        public Task<string> RoleOn(string owner, string lid) => rules.RoleAsync(me, owner, lid);

        public async Task<string> ListBase(bool edit)
        {
            var owner = Id("owner"); var lid = Id("list");
            var role = await rules.RoleAsync(me, owner, lid);
            if (role == "" || (edit && role == "view")) throw new ActionError("permission-denied", 403);
            // an archived list is kept as it was: nobody changes it until its owner restores it
            if (edit && IsArchived(await Get($"ulists/{owner}/lists/{lid}"))) throw new ActionError("archived", 409);
            return $"ulists/{owner}/" + (lid == "main" ? "" : $"lists/{lid}/");
        }

        public Task<JsonObject?> Get(string path) => store.GetAsync(path);
        public async Task Set(string path, JsonObject data) { await store.MutateAsync(path, _ => Task.FromResult<JsonObject?>(DocMerge.Set(data))); Changed.Add(path); }
        public async Task Merge(string path, JsonObject data) { await store.MutateAsync(path, cur => Task.FromResult<JsonObject?>(DocMerge.Merge(cur, data))); Changed.Add(path); }
        public async Task Mutate(string path, Func<JsonObject?, JsonObject?> change) { await store.MutateAsync(path, cur => Task.FromResult(change(cur))); Changed.Add(path); }
        public async Task Delete(string path) { await store.MutateAsync(path, _ => Task.FromResult<JsonObject?>(null)); Changed.Add(path); }
    }
}
