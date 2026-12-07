using SharedLists.Texts;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using SharedLists.Data;

namespace SharedLists;

/// <summary>
/// Turning phone notifications on and off. GET /api/push/key gives the server's public key; the phone
/// subscribes with it and sends the subscription to POST /api/push/subscribe, kept at users/{uid}/push/subs
/// (one entry per phone, keyed by a hash of its endpoint). Apps never read that record.
/// </summary>
public static class PushApi
{
    public static void Map(WebApplication app)
    {
        var g = app.MapGroup("/api/push").RequireAuthorization();
        g.MapGet("/key", async (WebPush push) => Results.Ok(new { key = await push.PublicKeyAsync() }));
        g.MapPost("/subscribe", async (Sub s, ClaimsPrincipal u, IDocumentStore store) =>
        {
            var uid = u.FindFirstValue("uid")!;
            if (!Uri.TryCreate(s.Endpoint, UriKind.Absolute, out var ep) || ep.Scheme != "https" || s.Endpoint!.Length > 1000
                || string.IsNullOrEmpty(s.P256dh) || s.P256dh.Length > 200 || string.IsNullOrEmpty(s.Auth) || s.Auth.Length > 100)
                return Results.Json(new { code = "invalid-argument" }, statusCode: 400);
            try { if (WebPush.UnB64(s.P256dh).Length != 65 || WebPush.UnB64(s.Auth).Length != 16) throw new FormatException(); }
            catch { return Results.Json(new { code = "invalid-argument" }, statusCode: 400); }
            var id = Id(s.Endpoint);
            await store.MutateAsync($"users/{uid}/push/subs", cur =>
            {
                var m = cur?["s"] as JsonObject ?? [];
                m[id] = new JsonObject { ["endpoint"] = s.Endpoint, ["p256dh"] = s.P256dh, ["auth"] = s.Auth, ["lang"] = s.Lang == "ar" ? "ar" : "en", ["at"] = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() };
                // a person keeps at most 10 phones and browsers; the oldest goes first
                while (m.Count > 10) m.Remove(m.OrderBy(kv => (long?)kv.Value?["at"] ?? 0).First().Key);
                return Task.FromResult<JsonObject?>(new JsonObject { ["s"] = m.DeepClone() });
            });
            return Results.Ok(new { ok = true });
        });
        g.MapPost("/unsubscribe", async (Sub s, ClaimsPrincipal u, IDocumentStore store) =>
        {
            var uid = u.FindFirstValue("uid")!;
            if (string.IsNullOrEmpty(s.Endpoint)) return Results.Json(new { code = "invalid-argument" }, statusCode: 400);
            var id = Id(s.Endpoint);
            await store.MutateAsync($"users/{uid}/push/subs", cur => { if (cur?["s"] is JsonObject m) m.Remove(id); return Task.FromResult(cur); });
            return Results.Ok(new { ok = true });
        });
        // a test buzz to my own phones (the "Send a test" button)
        g.MapPost("/test", async (ClaimsPrincipal u, WebPush push) =>
        {
            var uid = u.FindFirstValue("uid")!;
            await push.SendAsync(uid, lang => new WebPush.Message(TextStore.Shared.Text("app", "docTitle", lang == "ar"), TextStore.Shared.Text("app", "pushTestBody", lang == "ar"), "test", "./"));
            return Results.Ok(new { ok = true });
        });
    }

    static string Id(string endpoint) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(endpoint)))[..24].ToLowerInvariant();

    public sealed record Sub(string? Endpoint, string? P256dh, string? Auth, string? Lang);
}
