using System.Collections.Concurrent;
using System.Text.Json.Nodes;

namespace SharedLists.Data;

/// <summary>
/// The app's data, stored as documents addressed by path (users/{uid}, ulists/{owner}/items/{id}, ...).
/// The paths are the ones the app has always used, so stored data and the sharing rules
/// carried over unchanged; the documents themselves live in Azure SQL (see SqlDocumentStore).
/// </summary>
public interface IDocumentStore
{
    Task<JsonObject?> GetAsync(string path, CancellationToken ct = default);

    /// <summary>The documents directly inside a collection, as (id, data).</summary>
    Task<IReadOnlyList<(string Id, JsonObject Data)>> ListAsync(string collection, CancellationToken ct = default);

    /// <summary>
    /// Reads the document, lets <paramref name="change"/> decide its new content (null deletes it),
    /// and saves it, all under a lock so two people writing the same document can't lose a change.
    /// <paramref name="change"/> may throw to cancel the write (for example when it isn't allowed).
    /// </summary>
    Task MutateAsync(string path, Func<JsonObject?, Task<JsonObject?>> change, CancellationToken ct = default);

    /// <summary>Every document whose path starts with <paramref name="prefix"/> ("" for all), with when it last changed. For the admin page.</summary>
    Task<IReadOnlyList<DocInfo>> ScanAsync(string prefix, CancellationToken ct = default);

    /// <summary>
    /// The documents in every collection matching <paramref name="collectionPattern"/>, where * stands for one path segment
    /// (e.g. "ulists/*/lists" is everyone's extra lists). For the admin page.
    /// </summary>
    Task<IReadOnlyList<(string Path, JsonObject Data)>> FindAsync(string collectionPattern, CancellationToken ct = default);

    /// <summary>
    /// The documents of every collection matching any of <paramref name="collectionPatterns"/>. Stores where a Find reads
    /// a whole prefix anyway (Firestore) read the shared prefix once instead of once per pattern. For the admin page.
    /// </summary>
    async Task<IReadOnlyList<(string Path, JsonObject Data)>> FindManyAsync(IReadOnlyList<string> collectionPatterns, CancellationToken ct = default)
    {
        var all = new List<(string Path, JsonObject Data)>();
        foreach (var p in collectionPatterns) all.AddRange(await FindAsync(p, ct));
        return all;
    }
}

public sealed record DocInfo(string Path, DateTime UpdatedAt);

public static class DocPath
{
    public static string[] Split(string path) => path.Split('/');

    /// <summary>A document path has an even number of non-empty segments; a collection path an odd number.</summary>
    public static bool IsDocument(string path) => Valid(path) && Split(path).Length % 2 == 0;
    public static bool IsCollection(string path) => Valid(path) && Split(path).Length % 2 == 1;

    public static string Parent(string docPath) => docPath[..docPath.LastIndexOf('/')];
    public static string Id(string docPath) => docPath[(docPath.LastIndexOf('/') + 1)..];

    /// <summary>Whether a collection path matches a pattern in which * stands for exactly one segment.</summary>
    public static bool Matches(string collection, string pattern)
    {
        var (c, p) = (Split(collection), Split(pattern));
        if (c.Length != p.Length) return false;
        for (int i = 0; i < c.Length; i++) if (p[i] != "*" && p[i] != c[i]) return false;
        return true;
    }

    static bool Valid(string path) =>
        !string.IsNullOrEmpty(path) && path.Length <= 700 &&
        Split(path).All(s => s.Length > 0 && s != "." && s != ".." && !s.Any(char.IsControl));
}

/// <summary>Keeps documents in memory. Used by the tests and when running locally without a database.</summary>
public sealed class InMemoryDocumentStore : IDocumentStore
{
    readonly ConcurrentDictionary<string, string> docs = new();
    readonly ConcurrentDictionary<string, DateTime> times = new();
    readonly SemaphoreSlim gate = new(1, 1);

    public Task<JsonObject?> GetAsync(string path, CancellationToken ct = default) =>
        Task.FromResult(docs.TryGetValue(path, out var json) ? JsonNode.Parse(json)!.AsObject() : null);

    public Task<IReadOnlyList<(string, JsonObject)>> ListAsync(string collection, CancellationToken ct = default)
    {
        var prefix = collection + "/";
        IReadOnlyList<(string, JsonObject)> list = docs
            .Where(kv => kv.Key.StartsWith(prefix, StringComparison.Ordinal) && !kv.Key[prefix.Length..].Contains('/'))
            .OrderBy(kv => kv.Key, StringComparer.Ordinal)
            .Select(kv => (DocPath.Id(kv.Key), JsonNode.Parse(kv.Value)!.AsObject()))
            .ToList();
        return Task.FromResult(list);
    }

    public async Task MutateAsync(string path, Func<JsonObject?, Task<JsonObject?>> change, CancellationToken ct = default)
    {
        await gate.WaitAsync(ct);
        try
        {
            var current = docs.TryGetValue(path, out var json) ? JsonNode.Parse(json)!.AsObject() : null;
            var next = await change(current);
            if (next is null) { docs.TryRemove(path, out _); times.TryRemove(path, out _); }
            else { docs[path] = next.ToJsonString(); times[path] = DateTime.UtcNow; }
        }
        finally { gate.Release(); }
    }

    public Task<IReadOnlyList<DocInfo>> ScanAsync(string prefix, CancellationToken ct = default)
    {
        IReadOnlyList<DocInfo> list = docs.Keys.Where(k => k.StartsWith(prefix, StringComparison.Ordinal))
            .OrderBy(k => k, StringComparer.Ordinal).Select(k => new DocInfo(k, times.GetValueOrDefault(k))).ToList();
        return Task.FromResult(list);
    }

    public Task<IReadOnlyList<(string Path, JsonObject Data)>> FindAsync(string collectionPattern, CancellationToken ct = default)
    {
        IReadOnlyList<(string, JsonObject)> list = docs
            .Where(kv => kv.Key.Contains('/') && DocPath.Matches(DocPath.Parent(kv.Key), collectionPattern))
            .OrderBy(kv => kv.Key, StringComparer.Ordinal)
            .Select(kv => (kv.Key, JsonNode.Parse(kv.Value)!.AsObject()))
            .ToList();
        return Task.FromResult(list);
    }
}
