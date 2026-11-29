using System.Security.Claims;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using SharedLists.Auth;
using SharedLists.Data;

namespace SharedLists;

public static class Api
{
    public record Creds(string? Email, string? Password, string? Name);
    public record Profile(string? DisplayName);
    public record ResetStart(string? Email);
    public record ResetFinish(string? Code, string? Password);
    public record Write(string? Path, string? Op, JsonObject? Data);

    static object UserJson(Account a) => new
    {
        uid = a.Uid, email = a.Email, displayName = a.DisplayName,
        createdAt = new DateTimeOffset(DateTime.SpecifyKind(a.CreatedAt, DateTimeKind.Utc)).ToUnixTimeMilliseconds(),
    };
    static IResult Err(string code, int status = 400) => Results.Json(new { code }, statusCode: status);
    static Caller Me(ClaimsPrincipal u) => new(u.FindFirstValue("uid")!, u.FindFirstValue("email") ?? "");

    public static void Map(WebApplication app)
    {
        var auth = app.MapGroup("/api/auth");

        auth.MapPost("/register", async (Creds c, AuthService svc) =>
        {
            try { var (a, token) = await svc.RegisterAsync(c.Email, c.Password, c.Name); return Results.Ok(new { token, user = UserJson(a) }); }
            catch (AuthError e) { return Err(e.Code); }
        }).RequireRateLimiting("auth");

        auth.MapPost("/signin", async (Creds c, AuthService svc) =>
        {
            try { var (a, token) = await svc.SignInAsync(c.Email, c.Password); return Results.Ok(new { token, user = UserJson(a) }); }
            catch (AuthError e) { return Err(e.Code); }
        }).RequireRateLimiting("auth");

        auth.MapGet("/me", [Authorize] async (ClaimsPrincipal u, IAccountStore accounts) =>
            await accounts.FindByUidAsync(Me(u).Uid) is { } a ? Results.Ok(UserJson(a)) : Results.Unauthorized());

        auth.MapPost("/profile", [Authorize] async (Profile p, ClaimsPrincipal u, IAccountStore accounts) =>
        {
            var name = (p.DisplayName ?? "").Trim();
            if (name.Length > 100) name = name[..100];
            await accounts.SetDisplayNameAsync(Me(u).Uid, name);
            return Results.Ok(UserJson((await accounts.FindByUidAsync(Me(u).Uid))!));
        });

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

        data.MapPost("/write", async (Write w, ClaimsPrincipal u, Rules rules, IDocumentStore store, IHubContext<ChangesHub> hub) =>
        {
            var path = w.Path ?? "";
            if (!DocPath.IsDocument(path) || w.Op is not ("set" or "merge" or "update" or "delete")) return Err("invalid-argument");
            if (w.Op != "delete" && w.Data is null) return Err("invalid-argument");
            if (w.Data is not null && w.Data.ToJsonString().Length > 900_000) return Err("invalid-argument");
            var me = Me(u);
            string? failure = null;
            bool changed = false;
            await store.MutateAsync(path, async before =>
            {
                JsonObject? after = w.Op switch
                {
                    "set" => DocMerge.Set(w.Data!),
                    "merge" => DocMerge.Merge(before, w.Data!),
                    "update" when before is not null => DocMerge.Update(before, w.Data!),
                    "update" => null,
                    _ => null,
                };
                if (w.Op == "update" && before is null) { failure = "not-found"; return before; }
                if (before is null && after is null) return null;   // deleting what isn't there: nothing to do
                if (!await rules.CanWriteAsync(me, path, before, after)) { failure = "permission-denied"; return before; }
                changed = true;
                return after;
            });
            if (failure is not null) return Err(failure, failure == "permission-denied" ? 403 : 404);
            if (changed) await ChangesHub.NotifyAsync(hub, path);
            return Results.Ok();
        });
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
