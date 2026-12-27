using System.Security.Claims;
using System.Security.Cryptography;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.SignalR;
using SharedLists.Auth;
using SharedLists.Data;
using SharedLists.Texts;

namespace SharedLists;

/// <summary>
/// Who is an admin, kept in the database in admins/all: {super: [emails], admins: {email: {at, by}}}.
/// Super admins can add and remove the other admins on the admin page (Admins tab); ordinary admins can do
/// everything else there. The first time the server starts with no admins/all, the emails in the Admin:Emails setting
/// (comma separated; on Azure the app setting Admin__Emails) become the super admins. Those emails always stay super
/// admins as well, so a mistake on the admin page can never lock everyone out.
/// admins/ isn't matched by the sharing rules (Data/Rules.cs), so only the server reads it.
/// </summary>
public sealed class Admins(IConfiguration config, IDocumentStore store, ILogger<Admins> log) : IHostedService
{
    public const string DocPath = "admins/all";
    public sealed record Entry(string Email, bool Super, long? At, string? By);

    volatile IReadOnlyDictionary<string, Entry> list = new Dictionary<string, Entry>();
    readonly SemaphoreSlim gate = new(1, 1);
    Task? ready;

    /// <summary>The emails in the Admin:Emails setting: always super admins.</summary>
    public IReadOnlySet<string> SettingEmails => (config["Admin:Emails"] ?? "")
        .Split([',', ';', ' '], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
        .Select(AuthService.Normalize).ToHashSet();

    /// <summary>Everyone who is an admin, super admins first.</summary>
    public IReadOnlyList<Entry> All
    {
        get
        {
            var map = new Dictionary<string, Entry>(list);
            foreach (var e in SettingEmails) map[e] = map.TryGetValue(e, out var x) ? x with { Super = true } : new Entry(e, true, null, null);
            return map.Values.OrderByDescending(e => e.Super).ThenBy(e => e.Email).ToList();
        }
    }

    public bool Is(string? email) => !string.IsNullOrEmpty(email) && (SettingEmails.Contains(AuthService.Normalize(email)) || list.ContainsKey(AuthService.Normalize(email)));

    public bool IsSuper(string? email) => !string.IsNullOrEmpty(email) &&
        (SettingEmails.Contains(AuthService.Normalize(email)) || list.GetValueOrDefault(AuthService.Normalize(email))?.Super == true);

    public Task StartAsync(CancellationToken ct)
    {
        ready = Task.Run(async () =>
        {
            for (int attempt = 1; ; attempt++)
            {
                try { await ChangeAsync(_ => { }); return; }
                catch (Exception e) when (attempt < 5)
                {
                    log.LogWarning(e, "Reading the admins failed (attempt {Attempt}); trying again", attempt);
                    await Task.Delay(TimeSpan.FromSeconds(10 * attempt));
                }
                catch (Exception e) { log.LogError(e, "Reading the admins failed; only Admin:Emails are admins"); return; }
            }
        });
        return Task.CompletedTask;
    }

    public Task StopAsync(CancellationToken ct) => Task.CompletedTask;

    public Task ReadyAsync() => ready ?? Task.CompletedTask;

    /// <summary>Adds an ordinary admin. False when they already are one.</summary>
    public async Task<bool> AddAsync(string email, string by)
    {
        await ReadyAsync();
        email = AuthService.Normalize(email);
        if (Is(email)) return false;
        await ChangeAsync(admins => admins[email] = new JsonObject { ["at"] = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), ["by"] = by });
        return true;
    }

    /// <summary>Removes an ordinary admin. Super admins can't be removed here.</summary>
    public async Task<bool> RemoveAsync(string email)
    {
        await ReadyAsync();
        email = AuthService.Normalize(email);
        if (IsSuper(email) || !list.ContainsKey(email)) return false;
        await ChangeAsync(admins => admins.Remove(email));
        return true;
    }

    /// <summary>Reads admins/all (creating it from Admin:Emails the first time), applies a change and keeps the result.</summary>
    async Task ChangeAsync(Action<JsonObject> change)
    {
        await gate.WaitAsync();
        try
        {
            JsonObject? saved = null;
            await store.MutateAsync(DocPath, cur =>
            {
                var doc = cur ?? new JsonObject
                {
                    ["super"] = new JsonArray(SettingEmails.Select(e => (JsonNode)JsonValue.Create(e)!).ToArray()),
                    ["admins"] = new JsonObject(),
                };
                if (doc["admins"] is not JsonObject admins) doc["admins"] = admins = new JsonObject();
                change(admins);
                saved = doc;
                return Task.FromResult<JsonObject?>(doc);
            });
            var map = new Dictionary<string, Entry>();
            foreach (var e in (saved!["super"] as JsonArray ?? []).Select(n => (string?)n).OfType<string>())
                map[AuthService.Normalize(e)] = new Entry(AuthService.Normalize(e), true, null, null);
            foreach (var (e, v) in (JsonObject)saved["admins"]!)
                if (!map.ContainsKey(e)) map[e] = new Entry(e, false, (long?)v?["at"], (string?)v?["by"]);
            list = map;
        }
        finally { gate.Release(); }
    }
}

/// <summary>
/// The admin page (admin/index.html): numbers about how the app is used, and looking after accounts
/// (ban and unban, sign out everywhere, delete with everything the person owns). Every change an admin makes
/// is kept in adminlog/{id}. Admins can't ban or delete themselves or another admin.
/// Bans keep their reason in bans/{uid}; the ban itself is the "banned:" mark on the account (see Account).
/// adminlog/ and bans/ aren't matched by the sharing rules (Data/Rules.cs), so only the server reads them.
/// </summary>
public static class Admin
{
    public const int LogShown = 100, UsersShown = 200, Days = 30;

    public record BanArgs(string? Reason);
    public record DeleteArgs(string? Confirm);
    public record PasswordArgs(string? Password);
    public record AdminArgs(string? Email);
    public record TextArgs(string? Page, string? Key, string? En, string? Ar);

    static long Ms(DateTime utc) => new DateTimeOffset(DateTime.SpecifyKind(utc, DateTimeKind.Utc)).ToUnixTimeMilliseconds();
    static IResult Err(string code, int status = 400) => Results.Json(new { code }, statusCode: status);

    public static void Map(WebApplication app)
    {
        var g = app.MapGroup("/api/admin").RequireAuthorization().AddEndpointFilter(async (ctx, next) =>
        {
            var email = ctx.HttpContext.User.FindFirstValue("email");
            var admins = ctx.HttpContext.RequestServices.GetRequiredService<Admins>();
            await admins.ReadyAsync();
            return admins.Is(email) ? await next(ctx) : Err("permission-denied", 403);
        });

        g.MapGet("/stats", async (IAccountStore accounts, IDocumentStore store, Admins admins) =>
        {
            var s = await Snapshot.TakeAsync(accounts, store);
            var now = DateTime.UtcNow;
            var today = now.Date;
            int SeenWithin(TimeSpan span) => s.LastSeen.Values.Count(t => t > now - span);
            int Joined(int days) => s.Accounts.Count(a => a.CreatedAt > now.AddDays(-days));
            // the last 30 UTC days, oldest first. Days before activity was first recorded have no active/changes number (null).
            var daily = Enumerable.Range(0, Days).Select(i => today.AddDays(i - (Days - 1))).Select(d =>
            {
                var rec = s.Activity.GetValueOrDefault(Activity.Day(d));
                bool tracked = s.TrackedSince is not null && string.CompareOrdinal(Activity.Day(d), s.TrackedSince) >= 0;
                return new
                {
                    day = Activity.Day(d),
                    signups = s.Accounts.Count(a => a.CreatedAt.Date == d),
                    active = tracked ? (int?)(rec?.Seen.Count ?? 0) : null,
                    changes = tracked ? (int?)(rec?.Edits.Values.Sum() ?? 0) : null,
                };
            }).ToList();
            var week = s.LastDays(7, today);
            var kinds = new Dictionary<string, int>();
            foreach (var d in week) foreach (var (k, n) in d.Kinds) kinds[k] = kinds.GetValueOrDefault(k) + n;
            var groups = kinds.GroupBy(kv => GroupOf(kv.Key)).ToDictionary(g => g.Key, g => g.Sum(kv => kv.Value));
            var o = s.Owners.Values;
            return Results.Ok(new
            {
                at = Ms(now), days = Days, trackedSince = s.TrackedSince,
                people = new
                {
                    total = s.Accounts.Count, new7 = Joined(7), new30 = Joined(30),
                    banned = s.Accounts.Count(a => a.Banned), admins = s.Accounts.Count(a => admins.Is(a.Email)),
                    active1 = SeenWithin(TimeSpan.FromDays(1)), active7 = SeenWithin(TimeSpan.FromDays(7)), active30 = SeenWithin(TimeSpan.FromDays(30)),
                    away = s.Accounts.Count(a => s.IsAway(a, now)),
                },
                content = new
                {
                    lists = o.Sum(x => x.Lists), items = o.Sum(x => x.Items), itemsDone = o.Sum(x => x.ItemsDone),
                    notebooks = o.Sum(x => x.Notebooks), notes = o.Sum(x => x.Notes),
                    budgets = o.Sum(x => x.Budgets), amounts = o.Sum(x => x.Amounts),
                    splits = o.Sum(x => x.Splits), splitAmounts = o.Sum(x => x.SplitAmounts),
                    weights = o.Sum(x => x.Weights), weighIns = o.Sum(x => x.WeighIns), collects = o.Sum(x => x.Collects), givers = o.Sum(x => x.Givers), circles = o.Sum(x => x.Circles), circleMembers = o.Sum(x => x.CircleMembers), contactLists = o.Sum(x => x.ContactLists), contacts = o.Sum(x => x.Contacts),
                    reminderLists = o.Sum(x => x.ReminderLists), reminders = o.Sum(x => x.Reminders),
                },
                // what people use of the features added since v94 (all counted on things that still exist)
                features = new
                {
                    archived = o.Sum(x => x.Archived), archivedLists = o.Sum(x => x.ArchivedLists),
                    archivedNotebooks = o.Sum(x => x.ArchivedNotebooks), archivedBudgets = o.Sum(x => x.ArchivedBudgets),
                    photos = o.Sum(x => x.Photos), photoPeople = o.Count(x => x.Photos > 0),
                    due = o.Sum(x => x.Due), overdue = o.Sum(x => x.Overdue), duePeople = o.Count(x => x.Due > 0),
                    assigned = o.Sum(x => x.Assigned), repeating = o.Sum(x => x.Repeating), withUnit = o.Sum(x => x.WithUnit),
                    templates = o.Sum(x => x.Templates), templatePeople = o.Count(x => x.Templates > 0),
                    pushPeople = o.Count(x => x.PushDevices > 0), pushDevices = o.Sum(x => x.PushDevices),
                },
                sharing = new
                {
                    shared = o.Sum(x => x.Shared), links = o.Sum(x => x.Shares), sharers = o.Count(x => x.Shares > 0),
                    invites = o.Sum(x => x.Invites), invited = s.InvitedEmails.Count,
                },
                changes = new
                {
                    today = s.Activity.GetValueOrDefault(Activity.Day(today))?.Edits.Values.Sum() ?? 0,
                    week = week.Sum(d => d.Edits.Values.Sum()),
                    people = week.SelectMany(d => d.Edits.Keys).Distinct().Count(),
                    groups,
                },
                daily,
            });
        });

        // q: name, email or uid; filter: all | active (used the app in the last 7 days) | new (joined in the last 30 days)
        // | away (joined over 30 days ago and hasn't opened the app since then)
        // | banned | admins; sort: joined | seen | name | changes (in the last 7 days) | content (lists, notebooks and budgets)
        g.MapGet("/users", async (string? q, string? filter, string? sort, ClaimsPrincipal u, IAccountStore accounts, IDocumentStore store, Admins admins) =>
        {
            var s = await Snapshot.TakeAsync(accounts, store);
            var bans = (await store.ListAsync("bans")).ToDictionary(b => b.Id, b => b.Data);
            var now = DateTime.UtcNow;
            var week = s.LastDays(7, now.Date);
            int Changes(string uid) => week.Sum(d => d.Edits.GetValueOrDefault(uid));
            DateTime? Seen(string uid) => s.LastSeen.TryGetValue(uid, out var t) ? t : null;
            Owner Of(string uid) => s.Owners.GetValueOrDefault(uid) ?? new Owner();
            q = (q ?? "").Trim().ToLowerInvariant();
            var found = s.Accounts
                .Where(a => q == "" || a.Email.Contains(q) || a.DisplayName.ToLowerInvariant().Contains(q) || a.Uid == q).ToList();
            bool Active(Account a) => Seen(a.Uid) > now.AddDays(-7);
            bool New(Account a) => a.CreatedAt > now.AddDays(-30);
            bool Away(Account a) => s.IsAway(a, now);
            var counts = new
            {
                all = found.Count, active = found.Count(Active), @new = found.Count(New), away = found.Count(Away),
                banned = found.Count(a => a.Banned), admins = found.Count(a => admins.Is(a.Email)),
            };
            IEnumerable<Account> match = (filter ?? "all") switch
            {
                "active" => found.Where(Active),
                "new" => found.Where(New),
                "away" => found.Where(Away),
                "banned" => found.Where(a => a.Banned),
                "admins" => found.Where(a => admins.Is(a.Email)),
                _ => found,
            };
            match = (sort ?? "joined") switch
            {
                "seen" => match.OrderByDescending(a => Seen(a.Uid) ?? DateTime.MinValue),
                "name" => match.OrderBy(a => a.DisplayName == "" ? a.Email : a.DisplayName, StringComparer.CurrentCultureIgnoreCase),
                "changes" => match.OrderByDescending(a => Changes(a.Uid)).ThenByDescending(a => Seen(a.Uid) ?? DateTime.MinValue),
                "content" => match.OrderByDescending(a => Of(a.Uid).Lists + Of(a.Uid).Notebooks + Of(a.Uid).Budgets + Of(a.Uid).Splits + Of(a.Uid).Weights + Of(a.Uid).Collects + Of(a.Uid).Circles + Of(a.Uid).ContactLists + Of(a.Uid).ReminderLists).ThenByDescending(a => a.CreatedAt),
                _ => match.OrderByDescending(a => a.CreatedAt),
            };
            var list = match.ToList();
            var me = u.FindFirstValue("uid");
            return Results.Ok(new
            {
                total = list.Count, counts,
                canResetPasswords = admins.IsSuper(u.FindFirstValue("email")),   // only super admins see "Reset password"
                users = list.Take(UsersShown).Select(a =>
                {
                    var o = Of(a.Uid);
                    var ban = bans.GetValueOrDefault(a.Uid);
                    return new
                    {
                        uid = a.Uid, email = a.Email, name = a.DisplayName, createdAt = Ms(a.CreatedAt),
                        lastSeen = Seen(a.Uid) is DateTime t ? Ms(t) : (long?)null, changes7 = Changes(a.Uid),
                        banned = a.Banned, banReason = a.Banned ? (string?)ban?["reason"] : null, bannedAt = a.Banned ? (long?)ban?["at"] : null,
                        admin = admins.Is(a.Email), me = a.Uid == me,
                        lists = o.Lists, notebooks = o.Notebooks, budgets = o.Budgets, notes = o.Notes, items = o.Items, amounts = o.Amounts,
                        people = o.People, shares = o.Shares, shared = o.Shared, invites = o.Invites,
                        splits = o.Splits, splitAmounts = o.SplitAmounts, weights = o.Weights, weighIns = o.WeighIns, collects = o.Collects, givers = o.Givers, circles = o.Circles, circleMembers = o.CircleMembers, contactLists = o.ContactLists, contacts = o.Contacts, reminderLists = o.ReminderLists, reminders = o.Reminders, archived = o.Archived, photos = o.Photos,
                        due = o.Due, overdue = o.Overdue, assigned = o.Assigned, repeating = o.Repeating,
                        templates = o.Templates, pushDevices = o.PushDevices,
                    };
                }),
            });
        });

        g.MapGet("/log", async (IDocumentStore store) =>
        {
            var all = await store.ListAsync("adminlog");   // ids sort by time
            return Results.Ok(new { entries = all.Reverse().Take(LogShown).Select(e => e.Data) });
        });

        // ---- admins (kept in the database, see Admins): everyone sees the list, super admins change it ----
        g.MapGet("/admins", async (ClaimsPrincipal u, IAccountStore accounts, Admins admins) =>
        {
            var all = admins.All;
            var names = new Dictionary<string, string>();
            foreach (var a in all) if (await accounts.FindByEmailAsync(a.Email) is { } acc) names[a.Email] = acc.DisplayName;
            return Results.Ok(new
            {
                canManage = admins.IsSuper(u.FindFirstValue("email")),
                admins = all.Select(a => new { email = a.Email, super = a.Super, at = a.At, by = a.By, name = names.GetValueOrDefault(a.Email), hasAccount = names.ContainsKey(a.Email) }),
            });
        });
        g.MapPost("/admins", async (AdminArgs args, ClaimsPrincipal u, IDocumentStore store, Admins admins) =>
        {
            if (!admins.IsSuper(u.FindFirstValue("email"))) return Err("super-admin-only", 403);
            var email = AuthService.Normalize(args.Email ?? "");
            if (email.Length > 254 || !System.Text.RegularExpressions.Regex.IsMatch(email, @"^[^@\s]+@[^@\s]+\.[^@\s]+$")) return Err("invalid-email");
            if (!await admins.AddAsync(email, u.FindFirstValue("email")!)) return Err("already-admin");
            await LogNote(store, u, "admin.add", email, null);
            return Results.Ok(new { ok = true });
        });
        g.MapPost("/admins/remove", async (AdminArgs args, ClaimsPrincipal u, IDocumentStore store, Admins admins) =>
        {
            if (!admins.IsSuper(u.FindFirstValue("email"))) return Err("super-admin-only", 403);
            var email = AuthService.Normalize(args.Email ?? "");
            if (admins.IsSuper(email)) return Err("admin-protected", 403);
            if (!await admins.RemoveAsync(email)) return Err("not-found", 404);
            await LogNote(store, u, "admin.remove", email, null);
            return Results.Ok(new { ok = true });
        });

        // ---- texts: every English and Arabic text of the app, site, terms, help chat and this page (Texts/TextStore.cs) ----
        g.MapGet("/texts", async (TextStore texts) =>
        {
            await texts.ReadyAsync();
            var c = texts.Current;
            return Results.Ok(new
            {
                pages = TextStore.Pages.Select(p => new
                {
                    page = p,
                    texts = c.Page(p).Select(e => new { key = e.Key, en = e.En, ar = e.Ar, defaultEn = e.DefaultEn, defaultAr = e.DefaultAr, at = e.At, by = e.By }),
                }),
            });
        });
        g.MapPost("/texts", async (TextArgs args, ClaimsPrincipal u, IDocumentStore store, TextStore texts) =>
        {
            var (err, detail) = await texts.SaveAsync(args.Page ?? "", args.Key ?? "", args.En, args.Ar, u.FindFirstValue("email")!);
            if (err is not null) return Results.Json(new { code = err, detail }, statusCode: err == "not-found" ? 404 : 400);
            await LogNote(store, u, "text", null, args.Page + " · " + args.Key);
            var e = texts.Current.Find(args.Page!, args.Key!)!;
            return Results.Ok(new { key = e.Key, en = e.En, ar = e.Ar, defaultEn = e.DefaultEn, defaultAr = e.DefaultAr, at = e.At, by = e.By });
        });

        g.MapPost("/users/{uid}/ban", async (string uid, BanArgs args, ClaimsPrincipal u, IAccountStore accounts, IDocumentStore store, Admins admins) =>
        {
            var (target, err) = await Target(uid, u, accounts, admins);
            if (err is not null) return err;
            var reason = (args.Reason ?? "").Trim(); if (reason.Length > 200) reason = reason[..200];
            if (!target!.Banned) await accounts.SetPasswordHashAsync(uid, Account.BannedPrefix + target.PasswordHash);
            await accounts.DeleteSessionsAsync(uid);   // signed out everywhere at once
            await store.MutateAsync("bans/" + uid, _ => Task.FromResult<JsonObject?>(new JsonObject
            {
                ["reason"] = reason, ["at"] = Ms(DateTime.UtcNow), ["by"] = u.FindFirstValue("email"),
            }));
            await Log(store, u, "ban", target, reason);
            return Results.Ok();
        });

        g.MapPost("/users/{uid}/unban", async (string uid, ClaimsPrincipal u, IAccountStore accounts, IDocumentStore store, Admins admins) =>
        {
            var (target, err) = await Target(uid, u, accounts, admins);
            if (err is not null) return err;
            if (target!.Banned) await accounts.SetPasswordHashAsync(uid, target.PasswordHash[Account.BannedPrefix.Length..]);
            await store.MutateAsync("bans/" + uid, _ => Task.FromResult<JsonObject?>(null));
            await Log(store, u, "unban", target, null);
            return Results.Ok();
        });

        g.MapPost("/users/{uid}/signout", async (string uid, ClaimsPrincipal u, IAccountStore accounts, IDocumentStore store, Admins admins) =>
        {
            var (target, err) = await Target(uid, u, accounts, admins);
            if (err is not null) return err;
            await accounts.DeleteSessionsAsync(uid);
            await Log(store, u, "signout", target!, null);
            return Results.Ok();
        });

        // super admins only: give someone a new password (typed, or made here and shown once), and sign them out everywhere.
        // The password itself is never logged or kept anywhere but as the account's hash.
        g.MapPost("/users/{uid}/password", async (string uid, PasswordArgs args, ClaimsPrincipal u, IAccountStore accounts, IDocumentStore store,
            Admins admins, AuthService auth) =>
        {
            if (!admins.IsSuper(u.FindFirstValue("email"))) return Err("super-admin-only", 403);
            var (target, err) = await Target(uid, u, accounts, admins);
            if (err is not null) return err;
            var typed = string.IsNullOrWhiteSpace(args.Password) ? "" : args.Password;   // kept exactly as typed, like sign-in
            if (typed.Length > 200) return Err("invalid-argument");
            if (typed != "" && typed.Length < AuthService.MinPassword) return Err("auth/weak-password");
            var password = typed == "" ? AuthService.NewTemporaryPassword() : typed;
            await auth.SetPasswordAsync(target!.Uid, password);
            await Log(store, u, "password", target, typed == "" ? "made" : "typed");
            return Results.Ok(new { password = typed == "" ? password : null });
        });

        // the admin types the person's email to confirm
        g.MapPost("/users/{uid}/delete", async (string uid, DeleteArgs args, ClaimsPrincipal u, IAccountStore accounts, IDocumentStore store,
            Admins admins, IHubContext<ChangesHub> hub) =>
        {
            var (target, err) = await Target(uid, u, accounts, admins);
            if (err is not null) return err;
            if (AuthService.Normalize(args.Confirm) != target!.Email) return Err("confirm-mismatch");
            var removed = await DeleteEverythingAsync(target, accounts, store, hub);
            await Log(store, u, "delete", target, $"{removed} records");
            return Results.Ok(new { removed });
        });
    }

    /// <summary>The account an admin action is about, or why it can't be done to it.</summary>
    static async Task<(Account?, IResult?)> Target(string uid, ClaimsPrincipal u, IAccountStore accounts, Admins admins)
    {
        if (uid.Length > 128) return (null, Err("invalid-argument"));
        var a = await accounts.FindByUidAsync(uid);
        if (a is null) return (null, Err("not-found", 404));
        if (a.Uid == u.FindFirstValue("uid") || admins.Is(a.Email)) return (null, Err("admin-protected", 403));
        return (a, null);
    }

    /// <summary>
    /// Removes an account and what it owns: its profile, lists, notebooks and notes, its email lookup, terms record and ban,
    /// its invites, and every trace of it in other people's sharing (they stop seeing it under "Shared with me" and
    /// it leaves their People). Notes it wrote in other people's notebooks stay: they belong to those notebooks.
    /// </summary>
    public static async Task<int> DeleteEverythingAsync(Account a, IAccountStore accounts, IDocumentStore store, IHubContext<ChangesHub> hub)
    {
        await accounts.DeleteSessionsAsync(a.Uid);   // out first, so nothing new is written while the rest goes
        var changed = new List<string>();
        async Task Delete(string path) { await store.MutateAsync(path, _ => Task.FromResult<JsonObject?>(null)); changed.Add(path); }

        bool Own(string path, string root) => path == root || path.StartsWith(root + "/", StringComparison.Ordinal);
        foreach (var root in new[] { "users/" + a.Uid, "ulists/" + a.Uid })
            foreach (var d in await store.ScanAsync(root))
                if (Own(d.Path, root)) await Delete(d.Path);
        foreach (var path in new[] { "emails/" + a.Email, Terms.DocPath(a.Uid), "bans/" + a.Uid })
            if (await store.GetAsync(path) is not null) await Delete(path);
        // invites this person sent, and lists they shared with others
        foreach (var (path, _) in await store.FindAsync("invites/*/from")) if (DocPath.Id(path) == a.Uid) await Delete(path);
        foreach (var (path, _) in await store.FindAsync("users/*/sharedWithMe")) if (DocPath.Id(path) == a.Uid) await Delete(path);
        // other people who shared with this person
        foreach (var (path, prof) in await store.FindAsync("users"))
        {
            bool has(string k) => prof[k] is JsonObject o && o.ContainsKey(a.Uid);
            if (!new[] { "members", "memberEmails", "access", "family", "familyEmails" }.Any(has)) continue;
            await store.MutateAsync(path, cur =>
            {
                if (cur is null) return Task.FromResult<JsonObject?>(null);
                foreach (var k in new[] { "members", "memberEmails", "access", "family", "familyEmails" })
                    if (cur[k] is JsonObject o) o.Remove(a.Uid);
                return Task.FromResult<JsonObject?>(cur);
            });
            changed.Add(path);
        }
        await SharedLists.Activity.ForgetAsync(store, a.Uid);
        await accounts.DeleteAccountAsync(a.Uid);
        foreach (var p in changed) await ChangesHub.NotifyAsync(hub, p);
        return changed.Count;
    }

    static async Task Log(IDocumentStore store, ClaimsPrincipal u, string action, Account target, string? detail)
    {
        var now = DateTime.UtcNow;
        var id = now.ToString("yyyyMMddHHmmssfff") + "-" + Convert.ToHexString(RandomNumberGenerator.GetBytes(3)).ToLowerInvariant();
        await store.MutateAsync("adminlog/" + id, _ => Task.FromResult<JsonObject?>(new JsonObject
        {
            ["at"] = Ms(now), ["by"] = u.FindFirstValue("email"), ["action"] = action,
            ["uid"] = target.Uid, ["email"] = target.Email, ["name"] = target.DisplayName, ["detail"] = detail,
        }));
    }

    /// <summary>An admin-log entry about something other than an account (admins added or removed, texts changed).</summary>
    static async Task LogNote(IDocumentStore store, ClaimsPrincipal u, string action, string? email, string? detail)
    {
        var now = DateTime.UtcNow;
        var id = now.ToString("yyyyMMddHHmmssfff") + "-" + Convert.ToHexString(RandomNumberGenerator.GetBytes(3)).ToLowerInvariant();
        await store.MutateAsync("adminlog/" + id, _ => Task.FromResult<JsonObject?>(new JsonObject
        {
            ["at"] = Ms(now), ["by"] = u.FindFirstValue("email"), ["action"] = action, ["email"] = email, ["detail"] = detail,
        }));
    }

    /// <summary>Which group of the admin page's "Changes" an action belongs to.</summary>
    public static string GroupOf(string action) => action.Split('.')[0] switch
    {
        "item" or "items" => "items",
        "entry" or "budget" => "budgets",
        "photo" => "photos",
        "template" => "templates",
        "note" => "notes",
        "list" or "file" => "lists",
        "share" or "invite" or "member" => "sharing",
        _ => "other",
    };

    sealed class Owner
    {
        public int Lists, Notebooks, Budgets, Notes, Items, ItemsDone, Amounts, People, Shares, Shared, Invites;
        public int Splits, SplitAmounts, Weights, WeighIns, Collects, Givers, Circles, CircleMembers, ContactLists, Contacts, ReminderLists, Reminders, Archived, ArchivedLists, ArchivedNotebooks, ArchivedBudgets;
        public int Photos, Due, Overdue, Assigned, Repeating, WithUnit, Templates, PushDevices;
    }

    sealed record Day(Dictionary<string, long> Seen, Dictionary<string, int> Edits, Dictionary<string, int> Kinds);

    /// <summary>Everything the numbers are worked out from, read once per request (the app is small enough for that).</summary>
    sealed record Snapshot(IReadOnlyList<Account> Accounts, IReadOnlyDictionary<string, DateTime> LastSeen,
        Dictionary<string, Owner> Owners, IReadOnlyDictionary<string, Day> Activity, string? TrackedSince, IReadOnlySet<string> InvitedEmails)
    {
        /// <summary>Has an account for over 30 days, isn't banned, and hasn't used the app in the last 30.</summary>
        public bool IsAway(Account a, DateTime now) =>
            !a.Banned && a.CreatedAt <= now.AddDays(-30) && !(LastSeen.TryGetValue(a.Uid, out var t) && t > now.AddDays(-30));

        /// <summary>The activity records of the last n UTC days, today included.</summary>
        public List<Day> LastDays(int n, DateTime today) =>
            Enumerable.Range(0, n).Select(i => Activity.GetValueOrDefault(SharedLists.Activity.Day(today.AddDays(-i)))).OfType<Day>().ToList();

        public static async Task<Snapshot> TakeAsync(IAccountStore accounts, IDocumentStore store)
        {
            var accts = await accounts.ListAccountsAsync();
            var uids = accts.Select(a => a.Uid).ToHashSet();
            var emails = accts.Select(a => a.Email).ToHashSet();
            var owners = new Dictionary<string, Owner>();
            Owner O(string uid) => owners.TryGetValue(uid, out var o) ? o : owners[uid] = new Owner();
            static bool True(JsonNode? n) => n is JsonValue v && v.TryGetValue<bool>(out var b) && b;

            // activity/{day}: who used the app and what they changed (see Activity.cs)
            var activity = new Dictionary<string, Day>();
            foreach (var (id, d) in await store.ListAsync(SharedLists.Activity.Root))
                activity[id] = new Day(
                    (d["seen"] as JsonObject ?? []).Where(kv => uids.Contains(kv.Key)).ToDictionary(kv => kv.Key, kv => (long?)kv.Value ?? 0),
                    (d["edits"] as JsonObject ?? []).Where(kv => uids.Contains(kv.Key)).ToDictionary(kv => kv.Key, kv => (int?)kv.Value ?? 0),
                    (d["kinds"] as JsonObject ?? []).ToDictionary(kv => kv.Key, kv => (int?)kv.Value ?? 0));
            var trackedSince = activity.Keys.Order(StringComparer.Ordinal).FirstOrDefault();

            // last time each person used the app: the activity records, and for the time before they were kept,
            // the sign-in sessions (a session's expiry is pushed back at most once a day, so that is up to a day behind)
            var seen = new Dictionary<string, DateTime>();
            foreach (var (uid, t) in await accounts.LastSeenAsync()) if (uids.Contains(uid)) seen[uid] = t;
            foreach (var day in activity.Values)
                foreach (var (uid, ms) in day.Seen)
                {
                    var t = DateTimeOffset.FromUnixTimeMilliseconds(ms).UtcDateTime;
                    if (!seen.TryGetValue(uid, out var cur) || t > cur) seen[uid] = t;
                }

            // Everything under ulists/ and users/ is read once each (on Firestore every Find of a pattern reads its whole prefix).
            var listDocs = await store.FindManyAsync(["ulists/*/lists", "ulists/*/items", "ulists/*/lists/*/items", "ulists/*/lists/*/notes"]);
            var profiles = await store.FindManyAsync(["users", "users/*/push", "users/*/templates"]);
            IEnumerable<(string Path, JsonObject Data)> In(IReadOnlyList<(string Path, JsonObject Data)> docs, string pattern) =>
                docs.Where(d => DocPath.Matches(DocPath.Parent(d.Path), pattern));

            // lists, notebooks, budgets and split costs that exist: ulists/{owner}/lists/{id} without deleted:true.
            // The old main list (ulists/{owner}/items) counts as a list when it has no record but has items.
            var kinds = new Dictionary<string, string>();   // "{owner}/{id}" -> list | notes | budget | split
            var mainRecord = new HashSet<string>();
            foreach (var (path, data) in In(listDocs, "ulists/*/lists"))
            {
                var owner = DocPath.Split(path)[1]; var id = DocPath.Id(path);
                if (id == "main") mainRecord.Add(owner);
                if (!uids.Contains(owner) || True(data["deleted"])) continue;
                var kind = kinds[owner + "/" + id] = (string?)data["type"] switch { "notes" => "notes", "budget" => "budget", "split" => "split", "weight" => "weight", "collect" => "collect", "circle" => "circle", "contacts" => "contacts", "reminders" => "reminders", _ => "list" };
                if (True(data["archived"]))
                {
                    var o = O(owner); o.Archived++;
                    if (kind == "notes") o.ArchivedNotebooks++; else if (kind == "list") o.ArchivedLists++; else o.ArchivedBudgets++;
                }
            }
            var mainItems = In(listDocs, "ulists/*/items").ToList();
            foreach (var (path, _) in mainItems)
            {
                var owner = DocPath.Split(path)[1];
                if (uids.Contains(owner) && !mainRecord.Contains(owner)) kinds.TryAdd(owner + "/main", "list");
            }
            foreach (var (key, kind) in kinds)
            {
                var o = O(key[..key.IndexOf('/')]);
                if (kind == "notes") o.Notebooks++; else if (kind == "budget") o.Budgets++; else if (kind == "split") o.Splits++; else if (kind == "weight") o.Weights++; else if (kind == "collect") o.Collects++; else if (kind == "circle") o.Circles++; else if (kind == "contacts") o.ContactLists++; else if (kind == "reminders") o.ReminderLists++; else o.Lists++;
            }

            // items, budget amounts and notes, only on lists that still exist (leftovers of deleted lists aren't counted)
            string? KindOf(string path)
            {
                var s = DocPath.Split(path);   // ulists/{owner}/items/{id} or ulists/{owner}/lists/{list}/{items|notes}/{id}
                var key = s.Length == 4 ? s[1] + "/main" : s[1] + "/" + s[3];
                return kinds.GetValueOrDefault(key);
            }
            var nowMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            foreach (var (path, data) in mainItems.Concat(In(listDocs, "ulists/*/lists/*/items")))
            {
                var kind = KindOf(path); if (kind is null) continue;
                var o = O(DocPath.Split(path)[1]);
                if (data["photo"] is JsonObject) o.Photos++;
                if (kind == "budget") { o.Amounts++; continue; }
                if (kind == "split") { o.SplitAmounts++; continue; }
                if (kind == "weight") { o.WeighIns++; continue; }
                if (kind == "collect") { o.Givers++; continue; }
                if (kind == "circle") { o.CircleMembers++; continue; }
                if (kind == "contacts") { o.Contacts++; if (data["photoBack"] is JsonObject) o.Photos++; continue; }
                if (kind == "reminders") { o.Reminders++; continue; }
                o.Items++;
                bool done = True(data["done"]);
                if (done) o.ItemsDone++;
                if (data["due"] is JsonValue due && due.TryGetValue<double>(out var at)) { o.Due++; if (!done && at < nowMs) o.Overdue++; }
                if (!string.IsNullOrEmpty((string?)data["assignee"])) o.Assigned++;
                if (!string.IsNullOrEmpty((string?)data["repeat"])) o.Repeating++;
                if (!string.IsNullOrEmpty((string?)data["unit"])) o.WithUnit++;
            }
            foreach (var (path, data) in In(listDocs, "ulists/*/lists/*/notes"))
                if (KindOf(path) == "notes")
                {
                    var o = O(DocPath.Split(path)[1]); o.Notes++;
                    o.Photos += (data["photos"] as JsonArray)?.Count ?? 0;
                }

            // templates (users/{uid}/templates/all) and phones with notifications on (users/{uid}/push/subs)
            foreach (var (path, data) in In(profiles, "users/*/templates"))
                if (DocPath.Id(path) == "all" && uids.Contains(DocPath.Split(path)[1])) O(DocPath.Split(path)[1]).Templates += (data["t"] as JsonObject)?.Count ?? 0;
            foreach (var (path, data) in In(profiles, "users/*/push"))
                if (DocPath.Id(path) == "subs" && uids.Contains(DocPath.Split(path)[1])) O(DocPath.Split(path)[1]).PushDevices += (data["s"] as JsonObject)?.Count ?? 0;

            // sharing, from each owner's profile users/{owner}:
            //   members: the people on their People page (accounts that still exist)
            //   access[person][list] = edit | view: one share per person per list, notebook or budget that still exists
            //   invites[email]: people invited before they had an account. Someone who has since signed up but whose
            //   invite the inviter's app hasn't turned into a share yet (invites.settle) isn't waiting any more.
            var invited = new HashSet<string>();
            foreach (var (path, prof) in In(profiles, "users"))
            {
                var owner = DocPath.Id(path);
                if (!uids.Contains(owner)) continue;
                var o = O(owner);
                o.People = (prof["members"] as JsonObject)?.Count(kv => uids.Contains(kv.Key) && kv.Key != owner) ?? 0;
                var shared = new HashSet<string>();
                foreach (var (fid, acc) in prof["access"] as JsonObject ?? [])
                {
                    if (!uids.Contains(fid) || fid == owner || acc is not JsonObject lists) continue;
                    foreach (var (lid, role) in lists)
                        if ((string?)role is "edit" or "view" && kinds.ContainsKey(owner + "/" + lid)) { o.Shares++; shared.Add(lid); }
                }
                o.Shared = shared.Count;
                foreach (var (email, _) in prof["invites"] as JsonObject ?? [])
                    if (!emails.Contains(email)) { o.Invites++; invited.Add(email); }
            }
            return new Snapshot(accts, seen, owners, activity, trackedSince, invited);
        }
    }
}
