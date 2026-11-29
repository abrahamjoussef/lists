using System.Collections.Concurrent;
using System.Text.Json.Nodes;

namespace SharedLists.Data;

/// <summary>
/// The app's data, stored as documents addressed by path (users/{uid}, ulists/{owner}/items/{id}, ...).
/// This keeps the same shape the app used on Firestore, so the client code and the sharing rules
/// carry over unchanged; the documents themselves live in Azure SQL (see SqlDocumentStore).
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
}

public static class DocPath
{
    public static string[] Split(string path) => path.Split('/');

    /// <summary>A document path has an even number of non-empty segments; a collection path an odd number.</summary>
    public static bool IsDocument(string path) => Valid(path) && Split(path).Length % 2 == 0;
    public static bool IsCollection(string path) => Valid(path) && Split(path).Length % 2 == 1;

    public static string Parent(string docPath) => docPath[..docPath.LastIndexOf('/')];
    public static string Id(string docPath) => docPath[(docPath.LastIndexOf('/') + 1)..];

    static bool Valid(string path) =>
        !string.IsNullOrEmpty(path) && path.Length <= 700 &&
        Split(path).All(s => s.Length > 0 && s != "." && s != ".." && !s.Any(char.IsControl));
}

/// <summary>Keeps documents in memory. Used by the tests and when running locally without a database.</summary>
public sealed class InMemoryDocumentStore : IDocumentStore
{
    readonly ConcurrentDictionary<string, string> docs = new();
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
            if (next is null) docs.TryRemove(path, out _);
            else docs[path] = next.ToJsonString();
        }
        finally { gate.Release(); }
    }
}
