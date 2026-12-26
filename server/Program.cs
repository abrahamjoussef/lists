using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.StaticFiles;
using Microsoft.Net.Http.Headers;
using SharedLists;
using SharedLists.Auth;
using SharedLists.Data;
using SharedLists.Help;
using SharedLists.Texts;

// The app's files are copied next to the binary (see SharedLists.csproj), so serve from there
// both when running locally and on Azure.
var builder = WebApplication.CreateBuilder(new WebApplicationOptions
{
    Args = args,
    ContentRootPath = AppContext.BaseDirectory,
    WebRootPath = Path.Combine(AppContext.BaseDirectory, "wwwroot"),
});
var services = builder.Services;
var config = builder.Configuration;

// ---- data: Firebase's Firestore when Firestore:ProjectId is set (Firestore:Credentials holds the service
// account key, as JSON), else Azure SQL when a connection string is set, otherwise in memory (local runs and tests) ----
var firestoreProject = config["Firestore:ProjectId"];
var sql = config.GetConnectionString("Sql");
if (!string.IsNullOrEmpty(firestoreProject))
{
    var fdb = new Google.Cloud.Firestore.FirestoreDbBuilder
    {
        ProjectId = firestoreProject,
        JsonCredentials = config["Firestore:Credentials"] is { Length: > 0 } key ? key : null,
        // FIRESTORE_EMULATOR_HOST (only set for local test runs) points it at the Firestore emulator instead
        EmulatorDetection = Google.Api.Gax.EmulatorDetection.EmulatorOrProduction,
    }.Build();
    services.AddSingleton(fdb);
    services.AddSingleton<IDocumentStore>(new FirestoreDocumentStore(fdb));
    services.AddSingleton<IAccountStore>(new FirestoreAccountStore(fdb));
}
else if (!string.IsNullOrEmpty(sql))
{
    services.AddSingleton<IDocumentStore>(new SqlDocumentStore(sql));
    services.AddSingleton<IAccountStore>(new SqlAccountStore(sql));
}
else if (builder.Environment.IsProduction())
{
    throw new InvalidOperationException("Neither Firestore:ProjectId nor ConnectionStrings:Sql is set");
}
else
{
    services.AddSingleton<IDocumentStore, InMemoryDocumentStore>();
    services.AddSingleton<IAccountStore, InMemoryAccountStore>();
}
services.AddSingleton<Rules>();
services.AddSingleton<Admins>();   // who is an admin, kept in the database (see Admin.cs)
services.AddHostedService(sp => sp.GetRequiredService<Admins>());
services.AddSingleton<TextStore>();   // every English and Arabic text, kept in the database (Texts/Texts.cs)
services.AddHostedService(sp => sp.GetRequiredService<TextStore>());
// phone notifications (Push/WebPush.cs) and due-date reminders (Push/Reminders.cs)
services.AddHttpClient("push", c => c.Timeout = TimeSpan.FromSeconds(15));
services.AddSingleton<WebPush>();
services.AddSingleton<Reminders>();
// Site:MovedTo (Azure setting Site__MovedTo) = this copy is the app's OLD address: it only forwards visitors to the
// new one (see the forwarding below), so it must not send due-date reminders too, or people would get each one twice.
var movedTo = builder.Configuration["Site:MovedTo"]?.TrimEnd('/');
if (string.IsNullOrEmpty(movedTo))
    services.AddHostedService(sp => sp.GetRequiredService<Reminders>());
services.AddSingleton<Activity>();   // who used the app and what changed, per day, for the admin page

// ---- accounts ----
// hash settings for passwords of accounts imported from the app's previous host (see Auth/Scrypt.cs).
// "FirebaseHash" is the older name of these settings, still read so the live app keeps working until it is renamed.
var ih = config.GetSection("ImportedPasswordHash");
if (!ih.Exists()) ih = config.GetSection("FirebaseHash");
ImportedPasswordHash? importedHash = ih.Exists() ? new ImportedPasswordHash(ih["SignerKey"]!, ih["SaltSeparator"]!, ih.GetValue<int>("Rounds"), ih.GetValue<int>("MemCost")) : null;
services.AddSingleton(sp => new AuthService(sp.GetRequiredService<IAccountStore>(), importedHash, sp.GetRequiredService<ILogger<AuthService>>()));
// every email goes out from Email:From, once Email:Host (and Email:Password) are set on the server
var email = config.GetSection("Email").Get<EmailSettings>() ?? new EmailSettings();
services.AddSingleton<IEmailSender>(email.Ready ? new SmtpEmailSender(email) : new NoEmailSender());
services.AddSingleton<ResetEmailLimit>();
services.AddSingleton<UploadLimit>();   // how many attachments one account can add (Actions/FileContent.cs)
services.AddAuthentication(SessionAuthHandler.SchemeName)
    .AddScheme<AuthenticationSchemeOptions, SessionAuthHandler>(SessionAuthHandler.SchemeName, null);
services.AddAuthorization();
services.AddSignalR();
// the four pages carry their texts (Texts/PageTexts.cs), so send them compressed; only HTML, nothing with personal data
services.AddResponseCompression(o => { o.EnableForHttps = true; o.MimeTypes = ["text/html"]; });

// at most Auth:AttemptsPerMinute (20) sign-in, sign-up or reset attempts a minute from one address
services.AddRateLimiter(o =>
{
    o.RejectionStatusCode = 429;
    o.OnRejected = (ctx, ct) => new ValueTask(ctx.HttpContext.Response.WriteAsJsonAsync(
        new { code = ctx.HttpContext.Request.Path.StartsWithSegments("/api/help") || ctx.HttpContext.Request.Path.StartsWithSegments("/api/share-email") ? "too-many-requests" : "auth/too-many-requests" }, ct));
    o.AddPolicy("auth", ctx => RateLimitPartition.GetFixedWindowLimiter(
        ctx.Connection.RemoteIpAddress?.ToString() ?? "?",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = config.GetValue("Auth:AttemptsPerMinute", 20), Window = TimeSpan.FromMinutes(1) }));
    // help chat: at most Help:PerMinute (20) questions a minute from one account
    o.AddPolicy("help", ctx => RateLimitPartition.GetFixedWindowLimiter(
        ctx.User.FindFirst("uid")?.Value ?? ctx.Connection.RemoteIpAddress?.ToString() ?? "?",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = config.GetValue("Help:PerMinute", 20), Window = TimeSpan.FromMinutes(1) }));
    // sharing emails: at most Email:SharesPerHour (20) an hour from one account
    o.AddPolicy("share-email", ctx => RateLimitPartition.GetFixedWindowLimiter(
        ctx.User.FindFirst("uid")?.Value ?? ctx.Connection.RemoteIpAddress?.ToString() ?? "?",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = config.GetValue("Email:SharesPerHour", 20), Window = TimeSpan.FromHours(1) }));
});

// App Service passes the visitor's address and https in X-Forwarded-* headers
services.Configure<ForwardedHeadersOptions>(o =>
{
    o.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    o.KnownIPNetworks.Clear();
    o.KnownProxies.Clear();
});

var app = builder.Build();
WebPush.Instance = app.Services.GetRequiredService<WebPush>();

app.UseForwardedHeaders();
app.Use(async (ctx, next) =>
{
    var h = ctx.Response.Headers;
    h["X-Content-Type-Options"] = "nosniff";
    h["Referrer-Policy"] = "strict-origin-when-cross-origin";
    h["X-Frame-Options"] = "DENY";
    if (!app.Environment.IsDevelopment())
        h[HeaderNames.StrictTransportSecurity] = "max-age=31536000";
    if (ctx.Request.Path.StartsWithSegments("/api"))
        h[HeaderNames.CacheControl] = "no-store";
    await next();
});

app.MapGet("/healthz", () => Results.Text("ok"));

// The old address (sharedlists.azurewebsites.net since v108): every request is sent on to the same page at the new
// address. sw.js is answered with a small service worker instead (a redirect can't replace one): it clears the old
// copy kept on the phone, removes itself and moves any open app window to the new address.
if (!string.IsNullOrEmpty(movedTo))
{
    var to = System.Text.Json.JsonSerializer.Serialize(movedTo);
    var farewellWorker =
        "const TO = " + to + ";\n" +
        "self.addEventListener('install', () => self.skipWaiting());\n" +
        "self.addEventListener('activate', e => e.waitUntil((async () => {\n" +
        "  for (const k of await caches.keys()) await caches.delete(k);\n" +
        "  await self.registration.unregister();\n" +
        "  for (const c of await self.clients.matchAll({ type: 'window' })) { const u = new URL(c.url); c.navigate(TO + u.pathname + u.search + u.hash); }\n" +
        "})()));\n";
    app.Use(async (ctx, next) =>
    {
        if (ctx.Request.Path.StartsWithSegments("/healthz")) { await next(); return; }
        if (ctx.Request.Path.Equals("/sw.js"))
        {
            ctx.Response.Headers[HeaderNames.CacheControl] = "no-cache";
            ctx.Response.ContentType = "text/javascript; charset=utf-8";
            await ctx.Response.WriteAsync(farewellWorker);
            return;
        }
        ctx.Response.Redirect(movedTo + ctx.Request.PathBase + ctx.Request.Path + ctx.Request.QueryString);   // 302, so the move can still be undone
    });
}

// the app, admin/, about/ and terms/ with their words from the database (Texts/PageTexts.cs)
app.UseResponseCompression();
app.UsePageTexts(app.Environment.WebRootPath);

// /about -> /about/ so the page's relative links resolve, then index.html for folders
app.UseDefaultFiles();

var types = new FileExtensionContentTypeProvider();
types.Mappings[".webmanifest"] = "application/manifest+json";

app.UseStaticFiles(new StaticFileOptions
{
    ContentTypeProvider = types,
    OnPrepareResponse = ctx =>
    {
        var req = ctx.Context.Request;
        var name = ctx.File.Name;
        string cache;
        if (name is "sw.js" or "index.html" or "manifest.webmanifest")
            cache = "no-cache";                              // always check, so updates reach phones
        else if (req.Query.ContainsKey("v"))
            cache = "public, max-age=31536000, immutable";   // styles.css?v=29 etc. change name on update
        else
            cache = "public, max-age=86400";
        ctx.Context.Response.Headers[HeaderNames.CacheControl] = cache;
    },
});

app.UseAuthentication();   // before the rate limiter, so the help limit can count per account
app.UseRateLimiter();
app.UseAuthorization();
Api.Map(app);
Admin.Map(app);
PushApi.Map(app);
PhotoApi.Map(app);
Actions.MapFiles(app);   // attachments on lists (Actions/Actions.Files.cs)
app.MapHub<ChangesHub>("/hub");

app.Run();

public partial class Program;
