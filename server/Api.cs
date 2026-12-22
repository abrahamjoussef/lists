using System.Security.Claims;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using SharedLists.Auth;
using SharedLists.Data;
using SharedLists.Help;
using SharedLists.Texts;

namespace SharedLists;

public static class Api
{
    public record Creds(string? Email, string? Password, string? Name, string? TermsVersion = null);
    public record Profile(string? DisplayName);
    public record ResetStart(string? Email, string? Lang = null);
    public record ResetFinish(string? Code, string? Password);
    public record PasswordChange(string? Current, string? Password);
    public record HelpQuestion(string? Question, string? Lang, string? Topic = null);

    static object UserJson(Account a, Admins admins) => new
    {
        uid = a.Uid, email = a.Email, displayName = a.DisplayName, admin = admins.Is(a.Email),
        createdAt = new DateTimeOffset(DateTime.SpecifyKind(a.CreatedAt, DateTimeKind.Utc)).ToUnixTimeMilliseconds(),
    };
    static object HelpJson(HelpAnswer a, bool ar) => new
    {
        answer = a.Answer, topic = a.Topic,
        related = a.Related.Select(HelpService.Topic).OfType<HelpTopic>().Select(t => new { id = t.Id, question = ar ? t.QAr : t.QEn }),
    };
    static IResult Err(string code, int status = 400) => Results.Json(new { code }, statusCode: status);
    /// <summary>The app's address for links in emails: Site:Url when set, else the address this request came to.</summary>
    static string SiteUrl(IConfiguration config, HttpRequest req) =>
        config["Site:Url"] is { Length: > 0 } url ? url.TrimEnd('/') : $"{req.Scheme}://{req.Host}";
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

        auth.MapPost("/password", [Authorize] async (PasswordChange p, ClaimsPrincipal u, AuthService svc) =>
        {
            try { await svc.ChangePasswordAsync(Me(u).Uid, u.FindFirstValue("token")!, p.Current, p.Password); return Results.Ok(); }
            catch (AuthError e) { return Err(e.Code); }
        }).RequireRateLimiting("auth");

        auth.MapPost("/reset", async (ResetStart r, HttpRequest req, AuthService svc, IEmailSender mail, ResetEmailLimit limit, IConfiguration config, ILogger<AuthService> log) =>
        {
            if (!mail.Enabled) return Err("auth/operation-not-allowed");
            if (!limit.Allow(AuthService.Normalize(r.Email))) return Err("auth/too-many-requests", 429);
            var started = await svc.StartResetAsync(r.Email);
            if (started is var (acct, code))
            {
                var ar = r.Lang == "ar";
                var link = $"{SiteUrl(config, req)}/new-password/?reset={Uri.EscapeDataString(code)}";
                var text = EmailText.Fill(TextStore.Shared.Text("app", "resetMailBody", ar), new Dictionary<string, string> { ["link"] = link });
                try { await mail.SendAsync(acct.Email, TextStore.Shared.Text("app", "resetMailSubject", ar), text, EmailHtml.Reset(link, ar)); }
                catch (Exception e) { log.LogError(e, "Reset email failed"); return Err("auth/internal-error", 500); }
            }
            return Results.Ok();   // same answer whether or not the email has an account
        }).RequireRateLimiting("auth");

        // opening the link: does it still work, and for which account? (the link itself was sent to that email)
        auth.MapPost("/reset/check", async (ResetFinish r, AuthService svc) =>
        {
            try { return Results.Ok(new { email = (await svc.CheckResetAsync(r.Code)).Email }); }
            catch (AuthError e) { return Err(e.Code); }
        }).RequireRateLimiting("auth");

        auth.MapPost("/reset/confirm", async (ResetFinish r, AuthService svc, Admins admins) =>
        {
            try
            {
                var (a, token) = await svc.FinishResetAsync(r.Code, r.Password);
                return token is null ? Results.Ok(new { }) : Results.Ok(new { token, user = UserJson(a, admins) });
            }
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

        // "Email {name}" in Sharing: sent by the app, from Email:From (ShareEmail.cs)
        data.MapPost("/share-email", async (ShareEmail.Request r, ClaimsPrincipal u, HttpRequest req, IDocumentStore store, IAccountStore accounts, IEmailSender mail, IConfiguration config, ILogger<EmailSettings> log) =>
        {
            if (!mail.Enabled) return Err("email-unavailable");
            try { return await ShareEmail.SendAsync(r, Me(u), SiteUrl(config, req), store, accounts, mail) is { } code ? Err(code) : Results.Ok(new { }); }
            catch (Exception e) { log.LogError(e, "Sharing email failed"); return Err("email-failed", 500); }
        }).RequireRateLimiting("share-email");

        // the in-app help chat (Help/HelpService.cs): questions about using the app only
        // send a question, or a topic id (a tapped suggestion); answers in the person's language
        data.MapPost("/help", (HelpQuestion q) =>
        {
            bool ar = q.Lang == "ar";
            if (!string.IsNullOrEmpty(q.Topic))
            {
                if (HelpService.Topic(q.Topic) is not { } t) return Err("invalid-argument");
                return Results.Ok(HelpJson(new HelpAnswer(ar ? t.AAr : t.AEn, t.Id, []), ar));
            }
            var question = (q.Question ?? "").Trim();
            if (question.Length == 0 || question.Length > HelpService.MaxQuestion) return Err("invalid-argument");
            return Results.Ok(HelpJson(HelpService.Ask(question, q.Lang), HelpService.UseArabic(question, q.Lang)));
        }).RequireRateLimiting("help");
        // every topic's question, in the person's language, for the help panel's "Browse topics"
        data.MapGet("/help/topics", (string? lang) =>
            Results.Ok(new { topics = HelpTopics.All.Select(t => new { id = t.Id, question = lang == "ar" ? t.QAr : t.QEn }) }));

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
