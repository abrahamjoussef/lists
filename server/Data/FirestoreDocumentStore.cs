using System.Text.Json.Nodes;
using Google.Cloud.Firestore;

namespace SharedLists.Data;

/// <summary>
/// Documents in Firebase's Firestore: one Firestore document per app document, all in the collection "docs",
/// named by the app path with its slashes escaped (users/abc becomes users%2Fabc). Each holds
/// path, parent (the collection it is in), json (the content, as text, so any JSON is kept exactly) and updatedAt.
/// One flat collection keeps the lookups the same as the SQL table had: by path, by parent, and by path prefix.
/// </summary>
public sealed class FirestoreDocumentStore(FirestoreDb db) : IDocumentStore
{
    public const string Collection = "docs";
    CollectionReference Docs => db.Collection(Collection);

    public static string Key(string path) => Uri.EscapeDataString(path);

    public async Task<JsonObject?> GetAsync(string path, CancellationToken ct = default)
    {
        var snap = await Docs.Document(Key(path)).GetSnapshotAsync(ct);
        return snap.Exists ? Parse(snap) : null;
    }

    public async Task<IReadOnlyList<(string Id, JsonObject Data)>> ListAsync(string collection, CancellationToken ct = default)
    {
        var q = await Docs.WhereEqualTo("parent", collection).GetSnapshotAsync(ct);
        return q.Documents.Select(d => (Path: d.GetValue<string>("path"), Data: Parse(d)))
            .OrderBy(x => DocPath.Id(x.Path), StringComparer.Ordinal)
            .Select(x => (DocPath.Id(x.Path), x.Data)).ToList();
    }

    public async Task MutateAsync(string path, Func<JsonObject?, Task<JsonObject?>> change, CancellationToken ct = default)
    {
        var doc = Docs.Document(Key(path));
        // a server transaction locks the document it read until it commits, so two writers can't lose a change
        await db.RunTransactionAsync(async tx =>
        {
            var snap = await tx.GetSnapshotAsync(doc, ct);
            var current = snap.Exists ? Parse(snap) : null;
            var next = await change(current);   // may throw: nothing is written
            if (next is null) { if (snap.Exists) tx.Delete(doc); return; }
            tx.Set(doc, new Dictionary<string, object>
            {
                ["path"] = path,
                ["parent"] = DocPath.Parent(path),
                ["json"] = next.ToJsonString(),
                ["updatedAt"] = FieldValue.ServerTimestamp,
            });
        }, cancellationToken: ct);
    }

    /// <summary>Writes a document as it is, keeping its time: for copying data in (tools/DbSetup).</summary>
    public Task PutAsync(string path, string json, DateTime updatedAt) =>
        Docs.Document(Key(path)).SetAsync(new Dictionary<string, object>
        {
            ["path"] = path, ["parent"] = DocPath.Parent(path), ["json"] = json,
            ["updatedAt"] = Timestamp.FromDateTime(DateTime.SpecifyKind(updatedAt, DateTimeKind.Utc)),
        });

    public async Task<IReadOnlyList<DocInfo>> ScanAsync(string prefix, CancellationToken ct = default)
    {
        var docs = await PrefixAsync(prefix, ct);
        return docs.Select(d => new DocInfo(d.GetValue<string>("path"), UpdatedAt(d)))
            .OrderBy(d => d.Path, StringComparer.Ordinal).ToList();
    }

    public async Task<IReadOnlyList<(string Path, JsonObject Data)>> FindAsync(string collectionPattern, CancellationToken ct = default)
    {
        // everything before the first * narrows the read; the exact match is checked below
        var star = collectionPattern.IndexOf('*');
        var prefix = star < 0 ? collectionPattern + "/" : collectionPattern[..star];
        var docs = await PrefixAsync(prefix, ct);
        return docs.Where(d => DocPath.Matches(d.GetValue<string>("parent"), collectionPattern))
            .Select(d => (Path: d.GetValue<string>("path"), Data: Parse(d)))
            .OrderBy(x => x.Path, StringComparer.Ordinal).ToList();
    }

    public async Task<IReadOnlyList<(string Path, JsonObject Data)>> FindManyAsync(IReadOnlyList<string> collectionPatterns, CancellationToken ct = default)
    {
        // one read of the prefix all the patterns share (e.g. "ulists/"), instead of one read of it per pattern
        static string Before(string p) { var star = p.IndexOf('*'); return star < 0 ? p + "/" : p[..star]; }
        var prefix = collectionPatterns.Select(Before).Aggregate((a, b) =>
        {
            int n = 0; while (n < a.Length && n < b.Length && a[n] == b[n]) n++;
            return a[..n];
        });
        var docs = await PrefixAsync(prefix, ct);
        return docs.Where(d => collectionPatterns.Any(p => DocPath.Matches(d.GetValue<string>("parent"), p)))
            .Select(d => (Path: d.GetValue<string>("path"), Data: Parse(d)))
            .OrderBy(x => x.Path, StringComparer.Ordinal).ToList();
    }

    async Task<IReadOnlyList<DocumentSnapshot>> PrefixAsync(string prefix, CancellationToken ct)
    {
        Query q = Docs;
        if (prefix != "") q = Docs.WhereGreaterThanOrEqualTo("path", prefix).WhereLessThan("path", prefix + "￿");
        return (await q.GetSnapshotAsync(ct)).Documents;
    }

    static JsonObject Parse(DocumentSnapshot d) => JsonNode.Parse(d.GetValue<string>("json"))!.AsObject();
    static DateTime UpdatedAt(DocumentSnapshot d) =>
        d.TryGetValue<Timestamp>("updatedAt", out var t) ? t.ToDateTime() : DateTime.MinValue;
}
