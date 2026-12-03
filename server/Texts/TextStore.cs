using System.Reflection;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using SharedLists.Data;
using SharedLists.Help;

namespace SharedLists.Texts;

/// <summary>One piece of text in English and Arabic, as kept in the database, with the wording it was first given (the default).</summary>
public sealed record TextEntry(string Page, string Key, string En, string Ar, string DefaultEn, string DefaultAr, long? At, string? By)
{
    public bool Edited => En != DefaultEn || Ar != DefaultAr;
}

/// <summary>
/// All the words people see, in English and Arabic, kept in the database: one document per page, texts/{page}
/// (in dbo.Documents, like everything else), holding {keys: {key: {en, ar, defaultEn, defaultAr, at, by}}}.
/// Pages: app (the app), site (about/), terms (terms/), help (the help chat) and admin (admin/).
///
/// The default wording comes from server/Texts/seed/{page}.json (built into the server). At start-up every page document
/// is brought in line with it: new keys are added, keys no longer used are dropped, and a text nobody has edited
/// follows the seed when the seed changes. A text an admin changed on the admin page (Texts tab) keeps their wording.
/// texts/ isn't matched by the sharing rules (Data/Rules.cs), so only the server reads it.
/// </summary>
public sealed class TextStore(IDocumentStore store, ILogger<TextStore> log) : IHostedService
{
    public static readonly string[] Pages = ["app", "site", "terms", "help", "admin"];
    public const int MaxLength = 5000;

    /// <summary>The words in use right now. Starts as the seed, so pages work while the database is being read.</summary>
    public TextCatalog Current => current;
    volatile TextCatalog current = TextCatalog.Seed;

    /// <summary>The latest texts of the running server, for code without a service provider (the help chat's topics).</summary>
    public static TextCatalog Shared => shared ?? TextCatalog.Seed;
    static volatile TextCatalog? shared;

    Task? ready;
    readonly SemaphoreSlim gate = new(1, 1);

    public Task StartAsync(CancellationToken ct)
    {
        shared = current;
        // in the background: the free database can take a minute to wake, and the seed serves until then
        ready = Task.Run(async () =>
        {
            for (int attempt = 1; ; attempt++)
            {
                try { await SyncAsync(); return; }
                catch (Exception e) when (attempt < 5)
                {
                    log.LogWarning(e, "Reading the texts failed (attempt {Attempt}); trying again", attempt);
                    await Task.Delay(TimeSpan.FromSeconds(10 * attempt));
                }
                catch (Exception e) { log.LogError(e, "Reading the texts failed; the built-in wording is used"); return; }
            }
        });
        return Task.CompletedTask;
    }

    public Task StopAsync(CancellationToken ct) => Task.CompletedTask;

    /// <summary>Waits until the database has been read (after start-up).</summary>
    public Task ReadyAsync() => ready ?? Task.CompletedTask;

    async Task SyncAsync()
    {
        var pages = new Dictionary<string, List<TextEntry>>();
        foreach (var page in Pages)
        {
            JsonObject? saved = null;
            await store.MutateAsync("texts/" + page, cur =>
            {
                var next = Merge(page, cur);
                saved = next;
                // unchanged: write nothing
                return Task.FromResult(cur is not null && JsonNode.DeepEquals(cur, next) ? cur : next)!;
            });
            pages[page] = Read(page, saved!);
        }
        Publish(new TextCatalog(pages));
    }

    void Publish(TextCatalog c) { current = c; shared = c; }

    /// <summary>The page document after lining it up with the seed.</summary>
    static JsonObject Merge(string page, JsonObject? cur)
    {
        var old = cur?["keys"] as JsonObject;
        var keys = new JsonObject();
        foreach (var s in TextCatalog.Seed.Page(page))
        {
            if (old?[s.Key] is JsonObject o)
            {
                string en = Str(o, "en"), ar = Str(o, "ar"), dEn = Str(o, "defaultEn"), dAr = Str(o, "defaultAr");
                var e = new JsonObject
                {
                    ["en"] = en == dEn ? s.En : en, ["ar"] = ar == dAr ? s.Ar : ar,
                    ["defaultEn"] = s.En, ["defaultAr"] = s.Ar,
                };
                if (o["at"] is not null) e["at"] = o["at"]!.DeepClone();
                if (o["by"] is not null) e["by"] = o["by"]!.DeepClone();
                keys[s.Key] = e;
            }
            else keys[s.Key] = new JsonObject { ["en"] = s.En, ["ar"] = s.Ar, ["defaultEn"] = s.En, ["defaultAr"] = s.Ar };
        }
        return new JsonObject { ["keys"] = keys };
    }

    static List<TextEntry> Read(string page, JsonObject doc) =>
        ((doc["keys"] as JsonObject) ?? []).Select(kv =>
        {
            var o = kv.Value!.AsObject();
            return new TextEntry(page, kv.Key, Str(o, "en"), Str(o, "ar"), Str(o, "defaultEn"), Str(o, "defaultAr"),
                o["at"]?.GetValue<long>(), (string?)o["by"]);
        }).ToList();

    static string Str(JsonObject o, string k) => (string?)o[k] ?? "";

    /// <summary>
    /// Saves new wording for one text. Returns an error code, or null when saved:
    /// not-found (no such text), invalid-argument (empty English, too long), placeholders (a {name} the app fills in is
    /// missing or new), html (only simple tags are allowed: a, b, strong, em, i, br, span).
    /// </summary>
    public async Task<(string? Error, string? Detail)> SaveAsync(string page, string key, string? en, string? ar, string by)
    {
        await ReadyAsync();
        en = (en ?? "").Trim(); ar = (ar ?? "").Trim();
        var e = current.Find(page, key);
        if (e is null) return ("not-found", null);
        if (en.Length == 0 || en.Length > MaxLength || ar.Length > MaxLength) return ("invalid-argument", null);
        foreach (var (value, def) in new[] { (en, e.DefaultEn), (ar, e.DefaultAr) })
        {
            if (value.Length == 0) continue;   // empty Arabic: the English is shown
            var want = Placeholders(def);
            var have = Placeholders(value);
            if (!want.SetEquals(have)) return ("placeholders", string.Join(", ", want.Select(p => "{" + p + "}")));
            if (!SafeHtml(value)) return ("html", null);
        }
        await gate.WaitAsync();
        try
        {
            JsonObject? saved = null;
            await store.MutateAsync("texts/" + page, cur =>
            {
                var doc = cur ?? Merge(page, null);
                if (doc["keys"]?[key] is not JsonObject o) throw new KeyNotFoundException(key);
                o["en"] = en; o["ar"] = ar;
                o["at"] = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(); o["by"] = by;
                saved = doc;
                return Task.FromResult<JsonObject?>(doc);
            });
            Publish(current.With(page, Read(page, saved!)));
            return (null, null);
        }
        catch (KeyNotFoundException) { return ("not-found", null); }
        finally { gate.Release(); }
    }

    public static HashSet<string> Placeholders(string s) => Regex.Matches(s, @"\{(\w+)\}").Select(m => m.Groups[1].Value).ToHashSet();

    static readonly Regex Tag = new(@"<[^>]*>?", RegexOptions.Compiled);
    static readonly Regex AllowedTag = new(
        @"^<(/?(b|strong|em|i|br|span|a)|br\s*/)(\s+(href|class|dir)=""[^""<>]*"")*\s*/?>$", RegexOptions.Compiled | RegexOptions.IgnoreCase);

    /// <summary>Only simple tags, and no script links, so a text can't run code on the pages.</summary>
    public static bool SafeHtml(string s) =>
        Tag.Matches(s).All(m => AllowedTag.IsMatch(m.Value) && !Regex.IsMatch(m.Value, @"href=""\s*(javascript|data|vbscript):", RegexOptions.IgnoreCase));
}

/// <summary>A fixed set of texts: what the pages and the help chat use until the next change.</summary>
public sealed class TextCatalog
{
    readonly Dictionary<string, List<TextEntry>> pages;
    readonly Dictionary<(string, string), TextEntry> index;

    public TextCatalog(Dictionary<string, List<TextEntry>> pages)
    {
        this.pages = pages;
        index = pages.Values.SelectMany(l => l).ToDictionary(e => (e.Page, e.Key));
        Stamp = Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(
            JsonSerializer.SerializeToUtf8Bytes(pages.OrderBy(p => p.Key).SelectMany(p => p.Value.Select(e => new[] { e.Page, e.Key, e.En, e.Ar })))))[..16];
        help = new Lazy<HelpTopic[]>(BuildHelp);
    }

    /// <summary>A short fingerprint of every text: changes whenever any wording changes.</summary>
    public string Stamp { get; }

    public IReadOnlyList<TextEntry> Page(string page) => pages.TryGetValue(page, out var l) ? l : [];
    public TextEntry? Find(string page, string key) => index.GetValueOrDefault((page, key));
    public IEnumerable<string> PageNames => pages.Keys;

    /// <summary>One language of a page as key → text; an empty Arabic text falls back to the English.</summary>
    public Dictionary<string, string> Lang(string page, string lang) =>
        Page(page).ToDictionary(e => e.Key, e => lang == "ar" && e.Ar.Length > 0 ? e.Ar : e.En);

    public string Text(string page, string key, bool ar) =>
        Find(page, key) is { } e ? (ar && e.Ar.Length > 0 ? e.Ar : e.En) : key;

    public TextCatalog With(string page, List<TextEntry> entries)
    {
        var copy = new Dictionary<string, List<TextEntry>>(pages) { [page] = entries };
        return new TextCatalog(copy);
    }

    // ---- the help chat's topics: {id}.q, {id}.a and {id}.keys (comma separated words) on the help page ----
    readonly Lazy<HelpTopic[]> help;
    public HelpTopic[] HelpTopics => help.Value;

    HelpTopic[] BuildHelp()
    {
        var list = new List<HelpTopic>();
        foreach (var e in Page("help").Where(e => e.Key.EndsWith(".q")))
        {
            var id = e.Key[..^2];
            string Get(string k, bool ar) => Text("help", id + k, ar);
            var keys = (Find("help", id + ".keys") is { } k ? k.En + "," + k.Ar : "")
                .Split([',', '،'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
            list.Add(new HelpTopic(id, Get(".q", false), Get(".a", false), Get(".q", true), Get(".a", true), keys));
        }
        return list.ToArray();
    }

    // ---- the seed: server/Texts/seed/{page}.json, built into the server ----
    public static readonly TextCatalog Seed = LoadSeed();

    static TextCatalog LoadSeed()
    {
        var asm = Assembly.GetExecutingAssembly();
        var pages = new Dictionary<string, List<TextEntry>>();
        foreach (var page in TextStore.Pages)
        {
            using var s = asm.GetManifestResourceStream("texts." + page + ".json")
                ?? throw new InvalidOperationException("Missing seed texts for " + page);
            var doc = JsonNode.Parse(s)!.AsObject();
            pages[page] = doc.Select(kv =>
            {
                string en = (string)kv.Value!["en"]!, ar = (string)kv.Value["ar"]!;
                return new TextEntry(page, kv.Key, en, ar, en, ar, null, null);
            }).ToList();
        }
        return new TextCatalog(pages);
    }
}
