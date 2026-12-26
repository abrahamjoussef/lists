using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Net.Http.Headers;
using System.Collections.Concurrent;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using SharedLists.Auth;
using SharedLists.Data;

namespace SharedLists;

/// <summary>
/// Attachments on a checklist (v163): up to FilesMax photos or documents that belong to the whole list.
///   {list}/meta/files          { files: [{ id, name, ext, size, thumb?, by, at }] }   what the list shows
///   {list}/files/{id}-{n}      { data }                                              the file itself, base64, in parts
/// A file is kept in parts because one Firestore document holds at most 1 MB (the SQL store has no such limit).
///   POST /api/file             form: owner, list, id, thumb (optional JPEG, base64), file; people who may edit the list
///   GET  /api/file/link?path=  { url }: an address for one file that works for an hour, for people who may read the list
///   GET  /api/file/open?t=     that address. The browser opens it itself (an iPhone shows PDFs only that way), so it
///                              can't send the sign-in token; what t stands for is known only to this server.
/// The server checks each file itself: who adds it, its size, its kind by name and by what is inside (FileContent.cs), and how
/// many the person added lately (UploadLimit).
/// Removed with the file.remove action, and with the list (list.delete).
/// </summary>
public static partial class Actions
{
    public const int FilesMax = 3, FileMax = 10 * 1024 * 1024, FilePart = 600_000, FileNameMax = 120;

    /// <summary>
    /// The kinds of file that can be attached and what they are sent as. Web pages, SVG pictures and programs are left out
    /// on purpose: opened from the app's own address they could act as the person looking at them.
    /// </summary>
    public static readonly IReadOnlyDictionary<string, string> FileTypes = new Dictionary<string, string>
    {
        ["pdf"] = "application/pdf",
        ["jpg"] = "image/jpeg", ["jpeg"] = "image/jpeg", ["png"] = "image/png", ["gif"] = "image/gif", ["webp"] = "image/webp", ["heic"] = "image/heic",
        ["doc"] = "application/msword", ["docx"] = "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        ["xls"] = "application/vnd.ms-excel", ["xlsx"] = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        ["ppt"] = "application/vnd.ms-powerpoint", ["pptx"] = "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        ["txt"] = "text/plain; charset=utf-8", ["csv"] = "text/csv; charset=utf-8",
    };

    [GeneratedRegex(@"^(ulists/[A-Za-z0-9_-]{1,128}/(?:lists/[A-Za-z0-9_-]{1,64}/)?)files/([A-Za-z0-9_-]{1,64})$")] private static partial Regex FilePathRx();

    /// <summary>The file's own name without folders or control characters, at most FileNameMax long with its ending kept.</summary>
    public static string FileName(string? raw)
    {
        var s = new string((raw ?? "").Where(c => !char.IsControl(c)
            && char.GetUnicodeCategory(c) != System.Globalization.UnicodeCategory.Format).ToArray());   // no hidden marks that make "exe.pdf" read backwards
        s = s[(s.LastIndexOfAny(['/', '\\']) + 1)..].Trim();
        var dot = s.LastIndexOf('.');
        if (dot <= 0 || dot == s.Length - 1 || s.Length - dot > 6) return "";
        var ext = s[dot..];
        return s.Length <= FileNameMax ? s : s[..(FileNameMax - ext.Length)].TrimEnd() + ext;
    }

    static string PartPath(string b, string id, int n) => $"{b}files/{id}-{n}";
    static JsonArray FilesOf(JsonObject? meta) => meta?["files"] as JsonArray ?? [];
    static int Parts(long size) => (int)((size + FilePart - 1) / FilePart);

    static async Task AddFile(Act a, string name, byte[] bytes, UploadLimit limit)
    {
        var b = await a.ListBase(edit: true);
        var id = a.Id("id");
        var type = (string?)(await a.Get(a.ListDocPath()))?["type"];   // the main list of an old account has no type: a shopping list
        if (KindOf(type) != "list") throw new ActionError("invalid-argument");
        name = FileName(name);
        var ext = name[(name.LastIndexOf('.') + 1)..].ToLowerInvariant();
        if (name == "" || !FileTypes.ContainsKey(ext)) throw new ActionError("file-type");
        if (bytes.Length == 0) throw new ActionError("file-empty");
        if (bytes.Length > FileMax) throw new ActionError("file-too-big", 413);
        if (!FileContent.Matches(ext, bytes)) throw new ActionError("file-content");
        var info = new JsonObject { ["id"] = id, ["name"] = name, ["ext"] = ext, ["size"] = bytes.Length, ["by"] = a.MyName, ["at"] = Now() };
        if (a.Has("thumb")) info["thumb"] = a.Jpeg("thumb", ThumbMax);

        var cur = FilesOf(await a.Get(b + "meta/files"));
        if (cur.Count >= FilesMax) throw new ActionError("files-full", 409);
        if (await a.Store.GetAsync(PartPath(b, id, 0)) is not null) throw new ActionError("already-exists", 409);
        if (!limit.Allow(a.Me.Uid)) throw new ActionError("files-too-many", 429);
        // the parts first, so a file the list shows is always complete; the list's record then has the last word on how many
        int parts = Parts(bytes.Length);
        try
        {
            for (int n = 0; n < parts; n++)
            {
                var part = Convert.ToBase64String(bytes, n * FilePart, Math.Min(FilePart, bytes.Length - n * FilePart));
                await a.Store.MutateAsync(PartPath(b, id, n), _ => Task.FromResult<JsonObject?>(new JsonObject { ["data"] = part }));
            }
            await a.Mutate(b + "meta/files", meta =>
            {
                var files = (JsonArray)FilesOf(meta).DeepClone();
                if (files.Count >= FilesMax) throw new ActionError("files-full", 409);
                files.Add(info);
                return new JsonObject { ["files"] = files };
            });
        }
        catch { await DropParts(a, b, id, parts); throw; }
    }

    static async Task DropParts(Act a, string b, string id, int parts)
    {
        for (int n = 0; n < parts; n++) await a.Store.MutateAsync(PartPath(b, id, n), _ => Task.FromResult<JsonObject?>(null));
    }

    static async Task<object?> RemoveFile(Act a)
    {
        var b = await a.ListBase(edit: true);
        var id = a.Id("id");
        JsonNode? gone = null;
        await a.Mutate(b + "meta/files", meta =>
        {
            gone = FilesOf(meta).FirstOrDefault(f => (string?)f?["id"] == id);
            return new JsonObject { ["files"] = new JsonArray(FilesOf(meta).Where(f => (string?)f?["id"] != id).Select(f => f!.DeepClone()).ToArray()) };
        });
        if (gone is not null) await DropParts(a, b, id, Parts((long?)gone["size"] ?? 0));
        return null;
    }

    /// <summary>A deleted list's files (found by address, without reading them).</summary>
    static async Task DropFiles(Act a, string b)
    {
        foreach (var d in await a.Store.ScanAsync(b + "files/")) await a.Store.MutateAsync(d.Path, _ => Task.FromResult<JsonObject?>(null));
    }

    // addresses given out by /api/file/link; forgotten when the server restarts (the app then asks for a new one)
    sealed record OpenLink(Caller Who, string Path, DateTime Until);
    static readonly ConcurrentDictionary<string, OpenLink> links = new();
    static readonly TimeSpan LinkLife = TimeSpan.FromHours(1);

    public static void MapFiles(WebApplication app)
    {
        app.MapPost("/api/file", async (HttpContext http, ClaimsPrincipal u, Rules rules, IDocumentStore store, IAccountStore accounts,
            IHubContext<ChangesHub> hub, Activity activity, UploadLimit uploads) =>
        {
            const int Room = 200_000;   // the thumbnail and the form around the file
            if (http.Features.Get<IHttpMaxRequestBodySizeFeature>() is { IsReadOnly: false } limit) limit.MaxRequestBodySize = FileMax + Room;
            if (http.Request.ContentLength > FileMax + Room) return Results.Json(new { code = "file-too-big" }, statusCode: 413);
            var acct = await accounts.FindByUidAsync(u.FindFirstValue("uid")!);
            if (acct is null) return Results.Unauthorized();
            if (!http.Request.HasFormContentType) return Results.Json(new { code = "invalid-argument" }, statusCode: 400);
            IFormCollection form;
            try { form = await http.Request.ReadFormAsync(http.RequestAborted); }
            catch (BadHttpRequestException e) when (e.StatusCode == 413) { return Results.Json(new { code = "file-too-big" }, statusCode: 413); }
            catch (Exception e) when (e is InvalidDataException or BadHttpRequestException) { return Results.Json(new { code = "invalid-argument" }, statusCode: 400); }
            var args = new JsonObject();
            foreach (var k in new[] { "owner", "list", "id", "thumb" }) if (form.TryGetValue(k, out var v)) args[k] = v.ToString();
            var a = new Act(new Caller(acct.Uid, acct.Email), acct, args, rules, store, accounts);
            try
            {
                if (form.Files.GetFile("file") is not { } file) throw new ActionError("invalid-argument");
                if (file.Length > FileMax) throw new ActionError("file-too-big", 413);
                using var mem = new MemoryStream((int)file.Length);
                await file.CopyToAsync(mem, http.RequestAborted);
                await AddFile(a, file.FileName, mem.ToArray(), uploads);
                await activity.ChangedAsync(acct.Uid, "file.add");
                return Results.Ok(new { });
            }
            catch (ActionError e) { return Results.Json(new { code = e.Code }, statusCode: e.Status); }
            finally { foreach (var p in a.Changed) await ChangesHub.NotifyAsync(hub, p); }
        }).RequireAuthorization();

        app.MapGet("/api/file/link", async (string path, ClaimsPrincipal u, Rules rules, IDocumentStore store) =>
        {
            if (!FilePathRx().IsMatch(path)) return Results.BadRequest();
            var who = new Caller(u.FindFirstValue("uid")!, u.FindFirstValue("email") ?? "");
            if (!await rules.CanReadDocAsync(who, path)) return Results.StatusCode(403);
            if (await FindFile(store, path) is null) return Results.NotFound();
            var now = DateTime.UtcNow;
            foreach (var (k, l) in links) if (l.Until < now) links.TryRemove(k, out _);
            var t = Convert.ToHexString(RandomNumberGenerator.GetBytes(24)).ToLowerInvariant();
            links[t] = new OpenLink(who, path, now + LinkLife);
            return Results.Ok(new { url = "api/file/open?t=" + t });
        }).RequireAuthorization();

        // dl=1: saved instead of shown. Only PDFs, pictures and plain text are ever shown in the browser.
        app.MapGet("/api/file/open", async (string t, string? dl, Rules rules, IDocumentStore store, HttpContext http) =>
        {
            // still checked now: the person may have lost the list since the address was made
            if (!links.TryGetValue(t, out var l) || l.Until < DateTime.UtcNow || !await rules.CanReadDocAsync(l.Who, l.Path)
                || await FindFile(store, l.Path) is not { } f) return Results.NotFound();
            string name = (string)f["name"]!, ext = (string)f["ext"]!;
            var m = FilePathRx().Match(l.Path);
            using var mem = new MemoryStream((int)f["size"]!);
            for (int n = 0; n < Parts((long)f["size"]!); n++)
            {
                if ((string?)(await store.GetAsync(PartPath(m.Groups[1].Value, m.Groups[2].Value, n)))?["data"] is not string part) return Results.NotFound();
                mem.Write(Convert.FromBase64String(part));
            }
            var type = FileTypes.GetValueOrDefault(ext, "application/octet-stream");
            bool show = dl != "1" && (ext is "pdf" or "txt" || type.StartsWith("image/"));
            var cd = new ContentDispositionHeaderValue(show ? "inline" : "attachment");
            cd.SetHttpFileName(name);
            http.Response.Headers.ContentDisposition = cd.ToString();
            http.Response.Headers.CacheControl = "private, max-age=3600";
            return Results.File(mem.ToArray(), type, enableRangeProcessing: true);
        });
    }

    static async Task<JsonObject?> FindFile(IDocumentStore store, string path)
    {
        var m = FilePathRx().Match(path);
        return FilesOf(await store.GetAsync(m.Groups[1].Value + "meta/files")).FirstOrDefault(f => (string?)f?["id"] == m.Groups[2].Value) as JsonObject;
    }
}
