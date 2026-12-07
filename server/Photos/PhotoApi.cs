using System.Security.Claims;
using System.Text.RegularExpressions;
using SharedLists.Data;

namespace SharedLists;

/// <summary>
/// GET /api/photo?path=ulists/{owner}/[lists/{lid}/]photos/{id}: a photo on an item or note, as a JPEG, for anyone who may
/// read that list. Photo ids are never reused, so the phone may keep it for good. Added and removed with the
/// photo.add / photo.remove actions (Actions.cs).
/// </summary>
public static partial class PhotoApi
{
    [GeneratedRegex(@"^ulists/[A-Za-z0-9_-]{1,128}/(lists/[A-Za-z0-9_-]{1,64}/)?photos/[A-Za-z0-9_-]{1,64}$")] private static partial Regex PathRx();

    public static void Map(WebApplication app)
    {
        app.MapGet("/api/photo", async (string path, ClaimsPrincipal u, Rules rules, IDocumentStore store, HttpContext http) =>
        {
            if (!PathRx().IsMatch(path)) return Results.BadRequest();
            var caller = new Caller(u.FindFirstValue("uid")!, u.FindFirstValue("email") ?? "");
            if (!await rules.CanReadDocAsync(caller, path)) return Results.StatusCode(403);
            var d = await store.GetAsync(path);
            if ((string?)d?["data"] is not string b64) return Results.NotFound();
            http.Response.Headers.CacheControl = "private, max-age=31536000, immutable";
            return Results.File(Convert.FromBase64String(b64), "image/jpeg");
        }).RequireAuthorization();
    }
}
