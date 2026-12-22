using System.Collections.Concurrent;
using System.Net;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Net.Http.Headers;

namespace SharedLists.Texts;

/// <summary>
/// Serves the pages (the app, admin/, about/, terms/ and new-password/, which uses the app's texts) with their words from the database put in:
/// - the page's English and Arabic texts as JSON in &lt;script type="application/json" id="texts"&gt;&lt;/script&gt;,
///   which the page's script reads (no extra request, and the app's offline copy carries its words with it);
/// - the English text inside every empty element marked data-i, data-i-html, data-i18n or data-t, so the page
///   reads right before any script runs (and for search engines). Scripts switch it to Arabic when needed.
/// Pages are rebuilt only when the file or a text changes, and answer 304 when the browser already has them.
/// </summary>
public static class PageTexts
{
    static readonly Dictionary<string, (string File, string Page)> Routes = new(StringComparer.Ordinal)
    {
        ["/"] = ("index.html", "app"), ["/index.html"] = ("index.html", "app"),
        ["/admin/"] = ("admin/index.html", "admin"), ["/admin/index.html"] = ("admin/index.html", "admin"),
        ["/about/"] = ("about/index.html", "site"), ["/about/index.html"] = ("about/index.html", "site"),
        ["/terms/"] = ("terms/index.html", "terms"), ["/terms/index.html"] = ("terms/index.html", "terms"),
        ["/new-password/"] = ("new-password/index.html", "app"), ["/new-password/index.html"] = ("new-password/index.html", "app"),
    };

    static readonly ConcurrentDictionary<string, (string Key, byte[] Body, string ETag)> Cache = new();

    static readonly JsonSerializerOptions Json = new() { Encoder = JavaScriptEncoder.Create(System.Text.Unicode.UnicodeRanges.All) };   // Arabic as is; < > & ' still escaped, so the JSON can't end the script

    public static IApplicationBuilder UsePageTexts(this IApplicationBuilder app, string webRoot) => app.Use(async (ctx, next) =>
    {
        var req = ctx.Request;
        if (!(HttpMethods.IsGet(req.Method) || HttpMethods.IsHead(req.Method)) || !Routes.TryGetValue(req.Path.Value ?? "", out var route))
        {
            await next();
            return;
        }
        var path = Path.Combine(webRoot, route.File);
        if (!File.Exists(path)) { await next(); return; }
        var catalog = ctx.RequestServices.GetRequiredService<TextStore>().Current;
        var stamp = File.GetLastWriteTimeUtc(path).Ticks + ":" + catalog.Stamp;
        var page = Cache.TryGetValue(route.File, out var c) && c.Key == stamp ? c : Cache[route.File] = Build(path, route.Page, catalog, stamp);

        var res = ctx.Response;
        res.Headers[HeaderNames.CacheControl] = "no-cache";   // always check, so new words and releases reach phones
        res.Headers[HeaderNames.ETag] = page.ETag;
        if (req.Headers.IfNoneMatch.ToString().Split(',').Any(t => t.Trim() == page.ETag))
        {
            res.StatusCode = StatusCodes.Status304NotModified;
            return;
        }
        res.ContentType = "text/html; charset=utf-8";
        res.ContentLength = page.Body.Length;
        if (HttpMethods.IsGet(req.Method)) await res.Body.WriteAsync(page.Body);
    });

    static (string, byte[], string) Build(string file, string page, TextCatalog catalog, string stamp)
    {
        var html = Render(File.ReadAllText(file), page, catalog);
        var body = Encoding.UTF8.GetBytes(html);
        var etag = "\"" + Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(body))[..20] + "\"";
        return (stamp, body, etag);
    }

    static readonly Regex Empty = new(@"<(\w+)(\s[^>]*?\bdata-(i|i-html|i18n|t)=""([^""]+)""[^>]*)></\1>", RegexOptions.Compiled);

    public static string Render(string html, string page, TextCatalog catalog)
    {
        var en = catalog.Lang(page, "en");
        var json = JsonSerializer.Serialize(new { en, ar = catalog.Lang(page, "ar") }, Json);
        html = html.Replace("<script type=\"application/json\" id=\"texts\"></script>",
            "<script type=\"application/json\" id=\"texts\">" + json + "</script>");
        return Empty.Replace(html, m =>
        {
            if (!en.TryGetValue(m.Groups[4].Value, out var text)) return m.Value;
            var inner = m.Groups[3].Value == "i-html" ? text : WebUtility.HtmlEncode(text);
            return "<" + m.Groups[1].Value + m.Groups[2].Value + ">" + inner + "</" + m.Groups[1].Value + ">";
        });
    }
}
