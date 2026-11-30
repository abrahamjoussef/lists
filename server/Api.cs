using System.Security.Claims;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using SharedLists.Auth;
using SharedLists.Data;

namespace SharedLists;

public static class Api
{
    public record Creds(string? Email, string? Password, string? Name, string? TermsVersion = null);
    public record Profile(string? DisplayName);
    public record ResetStart(string? Email);
    public record ResetFinish(string? Code, string? Password);

    static object UserJson(Account a, Admins admins) => new
    {
        uid = a.Uid, email = a.Email, displayName = a.DisplayName, admin = admins.Is(a.Email),
        createdAt = new DateTimeOffset(DateTime.SpecifyKind(a.CreatedAt, DateTimeKind.Utc)).ToUnixTimeMilliseconds(),
    };
    static IResult Err(string code, int status = 400) => Results.Json(new { code }, statusCode: status);
    static Caller Me(ClaimsPrincipal u) => new(u.FindFirstValue("uid")!, u.FindFirstValue("email") ?? "");

    public static void Map(WebApplication app)
    {
        var auth = app.MapGroup("/api/auth");

        auth.MapPost("/register", async (Creds c, AuthService svc, IDocumentStore store, Admins admins) =>
        {
            try
            {
                var (a, token) = await svc.RegisterAsync(c.Email, c.Password, c.Name, c.TermsVersion);
                // which terms this account agreed to, and when (see Auth/Terms.cs)
                await store.MutateAsync(Terms.DocPath(a.Uid), _ => Task.FromResult<JsonObject?>(new JsonObject
                {
                    ["version"] = Terms.Version,
                    ["acceptedAt"] = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
                }));
                // a new account starts with no lists or notebooks: the built-in main list is recorded as
                // already gone, so the app shows "+ Create a list or notebook" instead of an empty "Main list".
                // Accounts made before this have no such record and keep their main list.
                await store.MutateAsync($"ulists/{a.Uid}/lists/main", _ => Task.FromResult<JsonObject?>(new JsonObject
                {
                    ["main"] = true, ["deleted"] = true,
                }));
                return Results.Ok(new { token, user = UserJson(a, admins) });
            }
            catch (AuthError e) { return Err(e.Code); }
        }).RequireRateLimiting("auth");

        auth.MapPost("/signin", async (Creds c, AuthService svc, Admins admins) =>
        {
            try { var (a, token) = await svc.SignInAsync(c.Email, c.Password); return Results.Ok(new { token, user = UserJson(a, admins) }); }
            catch (AuthError e) { return Err(e.Code); }
        }).RequireRateLimiting("auth");

        auth.MapGet("/me", [Authorize] async (ClaimsPrincipal u, IAccountStore accounts, Admins admins) =>
            await accounts.FindByUidAsync(Me(u).Uid) is { } a ? Results.Ok(UserJson(a, admins)) : Results.Unauthorized());

        auth.MapPost("/profile", [Authorize] async (Profile p, ClaimsPrincipal u, IAccountStore accounts, Admins admins) =>
        {
            var name = (p.DisplayName ?? "").Trim();
            if (name.Length > 100) name = name[..100];
            await accounts.SetDisplayNameAsync(Me(u).Uid, name);
            return Results.Ok(UserJson((await accounts.FindByUidAsync(Me(u).Uid))!, admins));
        });
//        auth.MapPost("/profile", [Authorize] async (Profile p, ClaimsPrincipal u, IAccountStore accounts) =>
        auth.MapPost("/signout", [Authorize] async (ClaimsPrincipal u, AuthService svc) =>
        {
            await svc.SignOutAsync(u.FindFirstValue("token")!);
            return Results.Ok();
        });

        auth.MapPost("/reset", async (ResetStart r, HttpRequest req, AuthService svc, IEmailSender mail, ILogger<AuthService> log) =>
        {
            if (!mail.Enabled) return Err("auth/operation-not-allowed");
            var started = await svc.StartResetAsync(r.Email);
            if (started is var (acct, code))
            {
                var link = $"{req.Scheme}://{req.Host}/?reset={Uri.EscapeDataString(code)}";
                try { await mail.SendAsync(acct.Email, "Reset your Shared Lists password",
                    $"Open this link within an hour to choose a new password:\n{link}\n\nIf you didn't ask for this, you can ignore this email.",
                    $"<p>Open this link within an hour to choose a new password:</p><p><a href=\"{link}\">{link}</a></p><p>If you didn't ask for this, you can ignore this email.</p>"); }
                catch (Exception e) { log.LogError(e, "Reset email failed"); return Err("auth/internal-error", 500); }
            }
            return Results.Ok();   // same answer whether or not the email has an account
        }).RequireRateLimiting("auth");

        auth.MapPost("/reset/confirm", async (ResetFinish r, AuthService svc) =>
        {
            try { await svc.FinishResetAsync(r.Code, r.Password); return Results.Ok(); }
            catch (AuthError e) { return Err(e.Code); }
        }).RequireRateLimiting("auth");

        // public settings the pages show: Contact:Email in appsettings.json (or the Contact__Email app setting on Azure)
        app.MapGet("/api/config", (IConfiguration config) => Results.Ok(new { contactEmail = config["Contact:Email"] ?? "" }));

        var data = app.MapGroup("/api").RequireAuthorization();

        data.MapGet("/doc", async (string path, ClaimsPrincipal u, Rules rules, IDocumentStore store) =>
        {
            if (!DocPath.IsDocument(path)) return Err("invalid-argument");
            if (!await rules.CanReadDocAsync(Me(u), path)) return Err("permission-denied", 403);
            var d = await store.GetAsync(path);
            return Results.Ok(new { exists = d is not null, data = d });
        });

        data.MapGet("/docs", async (string collection, ClaimsPrincipal u, Rules rules, IDocumentStore store) =>
        {
            if (!DocPath.IsCollection(collection)) return Err("invalid-argument");
            if (!await rules.CanListAsync(Me(u), collection)) return Err("permission-denied", 403);
            var list = await store.ListAsync(collection);
            return Results.Ok(new { docs = list.Select(x => new { id = x.Id, data = x.Data }) });
        });

        // changes go through named actions (Actions.cs); records can only be read here
        Actions.Map(app);
    }
}

/// <summary>
/// Live updates. The app asks to watch a document or a collection (allowed only if it may read it);
/// whenever a document changes, everyone watching it or its collection gets "changed" with its path
/// and fetches the new data through the API as usual.
/// </summary>
[Authorize]
public sealed class ChangesHub(Rules rules) : Hub
{
    public async Task<bool> Watch(string path)
    {
        var me = new Caller(Context.User!.FindFirstValue("uid")!, Context.User!.FindFirstValue("email") ?? "");
        bool ok = DocPath.IsDocument(path) ? await rules.CanReadDocAsync(me, path)
                : DocPath.IsCollection(path) && await rules.CanListAsync(me, path);
        if (ok) await Groups.AddToGroupAsync(Context.ConnectionId, Group(path));
        return ok;
    }

    public Task Unwatch(string path) => Groups.RemoveFromGroupAsync(Context.ConnectionId, Group(path));

    static string Group(string path) => "w:" + path;

    public static Task NotifyAsync(IHubContext<ChangesHub> hub, string docPath) =>
        hub.Clients.Groups(Group(docPath), Group(DocPath.Parent(docPath))).SendAsync("changed", docPath);
}
