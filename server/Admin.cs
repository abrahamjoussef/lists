using System.Security.Claims;
using System.Security.Cryptography;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.SignalR;
using SharedLists.Auth;
using SharedLists.Data;

namespace SharedLists;

/// <summary>
/// Who is an admin: the accounts whose email is in the Admin:Emails setting (comma separated).
/// It is empty in appsettings.json; on Azure it is the app setting Admin__Emails, so the list stays out of the code
/// and can be changed without a release (App Service > Environment variables).
/// </summary>
public sealed class Admins(IConfiguration config)
{
    public IReadOnlySet<string> Emails => (config["Admin:Emails"] ?? "")
        .Split([',', ';', ' '], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
        .Select(AuthService.Normalize).ToHashSet();

    public bool Is(string? email) => !string.IsNullOrEmpty(email) && Emails.Contains(AuthService.Normalize(email));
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
    public const int LogShown = 100, UsersShown = 200;

    public record BanArgs(string? Reason);
    public record DeleteArgs(string? Confirm);

    static long Ms(DateTime utc) => new DateTimeOffset(DateTime.SpecifyKind(utc, DateTimeKind.Utc)).ToUnixTimeMilliseconds();
    static IResult Err(string code, int status = 400) => Results.Json(new { code }, statusCode: status);

    public static void Map(WebApplication app)
    {
        var g = app.MapGroup("/api/admin").RequireAuthorization().AddEndpointFilter(async (ctx, next) =>
        {
            var email = ctx.HttpContext.User.FindFirstValue("email");
            return ctx.HttpContext.RequestServices.GetRequiredService<Admins>().Is(email) ? await next(ctx) : Err("permission-denied", 403);
        });

        g.MapGet("/stats", async (IAccountStore accounts, IDocumentStore store) =>
        {
            var s = await Snapshot.TakeAsync(accounts, store);
            var now = DateTime.UtcNow;
            int Seen(int days) => s.LastSeen.Values.Count(t => t > now.AddDays(-days));
            int Joined(int days) => s.Accounts.Count(a => a.CreatedAt > now.AddDays(-days));
            // sign-ups per day for the last 30 days (UTC days), oldest first
            var today = now.Date;
            var signups = Enumerable.Range(0, 30).Select(i => today.AddDays(i - 29))
                .Select(d => new { day = d.ToString("yyyy-MM-dd"), count = s.Accounts.Count(a => a.CreatedAt.Date == d) }).ToList();
            return Results.Ok(new
            {
                users = new { total = s.Accounts.Count, banned = s.Accounts.Count(a => a.Banned), new7 = Joined(7), new30 = Joined(30) },
                active = new { day = Seen(1), week = Seen(7), month = Seen(30) },
                signups,
                content = new
                {
                    lists = s.Owners.Values.Sum(o => o.Lists), notebooks = s.Owners.Values.Sum(o => o.Notebooks),
                    notes = s.Owners.Values.Sum(o => o.Notes), items = s.Owners.Values.Sum(o => o.Items),
                    budgets = s.Owners.Values.Sum(o => o.Budgets), amounts = s.Owners.Values.Sum(o => o.Amounts),
                },
                sharing = new
                {
                    shares = s.Owners.Values.Sum(o => o.Shares), sharers = s.Owners.Values.Count(o => o.Shares > 0),
                    people = s.Owners.Values.Sum(o => o.People), invites = s.Owners.Values.Sum(o => o.Invites),
                },
                changes = new { day = s.Docs.Count(d => d.UpdatedAt > now.AddDays(-1)), week = s.Docs.Count(d => d.UpdatedAt > now.AddDays(-7)) },
                at = Ms(now),
            });
        });

        g.MapGet("/users", async (string? q, ClaimsPrincipal u, IAccountStore accounts, IDocumentStore store, Admins admins) =>
        {
            var s = await Snapshot.TakeAsync(accounts, store);
            var bans = (await store.ListAsync("bans")).ToDictionary(b => b.Id, b => b.Data);
            q = (q ?? "").Trim().ToLowerInvariant();
            var match = s.Accounts
                .Where(a => q == "" || a.Email.Contains(q) || a.DisplayName.ToLowerInvariant().Contains(q) || a.Uid == q)
                .OrderByDescending(a => a.CreatedAt).ToList();
            var me = u.FindFirstValue("uid");
            return Results.Ok(new
            {
                total = match.Count,
                users = match.Take(UsersShown).Select(a =>
                {
                    var o = s.Owners.GetValueOrDefault(a.Uid) ?? new Owner();
                    var ban = bans.GetValueOrDefault(a.Uid);
                    return new
                    {
                        uid = a.Uid, email = a.Email, name = a.DisplayName, createdAt = Ms(a.CreatedAt),
                        lastSeen = s.LastSeen.TryGetValue(a.Uid, out var t) ? Ms(t) : (long?)null,
                        banned = a.Banned, banReason = a.Banned ? (string?)ban?["reason"] : null, bannedAt = a.Banned ? (long?)ban?["at"] : null,
                        admin = admins.Is(a.Email), me = a.Uid == me,
                        lists = o.Lists, notebooks = o.Notebooks, budgets = o.Budgets, notes = o.Notes, items = o.Items, amounts = o.Amounts,
                        people = o.People, shares = o.Shares,
                    };
                }),
            });
        });

        g.MapGet("/log", async (IDocumentStore store) =>
        {
            var all = await store.ListAsync("adminlog");   // ids sort by time
            return Results.Ok(new { entries = all.Reverse().Take(LogShown).Select(e => e.Data) });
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

    sealed class Owner
    {
        public int Lists, Notebooks, Budgets, Notes, Items, Amounts, People, Shares, Invites;
    }

    /// <summary>Everything the numbers are worked out from, read once per request (the app is small enough for that).</summary>
    sealed record Snapshot(IReadOnlyList<Account> Accounts, IReadOnlyDictionary<string, DateTime> LastSeen,
        IReadOnlyList<DocInfo> Docs, Dictionary<string, Owner> Owners)
    {
        public static async Task<Snapshot> TakeAsync(IAccountStore accounts, IDocumentStore store)
        {
            var accts = await accounts.ListAccountsAsync();
            var seen = await accounts.LastSeenAsync();
            var docs = await store.ScanAsync("");
            var owners = new Dictionary<string, Owner>();
            Owner O(string uid) => owners.TryGetValue(uid, out var o) ? o : owners[uid] = new Owner();

            // lists, notebooks and budgets: ulists/{owner}/lists/{id}; the main list counts when it has a record or items
            var mainRecord = new HashSet<string>();
            var budgets = new HashSet<string>();   // "{owner}/{id}" of each budget, so its amounts aren't counted as items
            foreach (var (path, data) in await store.FindAsync("ulists/*/lists"))
            {
                var owner = DocPath.Split(path)[1];
                if (DocPath.Id(path) == "main") mainRecord.Add(owner);
                if (data["deleted"] is JsonValue dv && dv.TryGetValue<bool>(out var del) && del) continue;
                switch ((string?)data["type"])
                {
                    case "notes": O(owner).Notebooks++; break;
                    case "budget": O(owner).Budgets++; budgets.Add(owner + "/" + DocPath.Id(path)); break;
                    default: O(owner).Lists++; break;
                }
            }
            // what each person owns: ulists/{owner}/... items, budget amounts and notes (main list and extra lists alike)
            var hasMainItems = new HashSet<string>();
            foreach (var d in docs)
            {
                var s = DocPath.Split(d.Path);
                if (s.Length < 4 || s[0] != "ulists") continue;
                var coll = s[^2];
                if (coll == "items")
                {
                    if (s.Length == 4) hasMainItems.Add(s[1]);
                    if (s.Length == 6 && s[2] == "lists" && budgets.Contains(s[1] + "/" + s[3])) O(s[1]).Amounts++;
                    else O(s[1]).Items++;
                }
                else if (coll == "notes") O(s[1]).Notes++;
            }
            foreach (var owner in hasMainItems.Except(mainRecord)) O(owner).Lists++;
            // sharing: users/{owner}.members (people), .access[person][list] (one share each), .invites (not signed up yet)
            foreach (var (path, prof) in await store.FindAsync("users"))
            {
                var o = O(DocPath.Id(path));
                o.People = (prof["members"] as JsonObject)?.Count ?? 0;
                o.Shares = (prof["access"] as JsonObject)?.Sum(kv => (kv.Value as JsonObject)?.Count ?? 0) ?? 0;
                o.Invites = (prof["invites"] as JsonObject)?.Count ?? 0;
            }
            return new Snapshot(accts, seen, docs, owners);
        }
    }
}
