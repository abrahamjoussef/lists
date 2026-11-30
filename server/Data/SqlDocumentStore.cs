using System.Data;
using System.Text.Json.Nodes;
using Microsoft.Data.SqlClient;

namespace SharedLists.Data;

/// <summary>
/// Documents in Azure SQL: one row per document in dbo.Documents (see Schema.sql).
/// </summary>
public sealed class SqlDocumentStore(string connectionString) : IDocumentStore
{
    public async Task<JsonObject?> GetAsync(string path, CancellationToken ct = default)
    {
        await using var conn = await OpenAsync(ct);
        await using var cmd = new SqlCommand("SELECT Data FROM dbo.Documents WHERE Path = @p", conn);
        cmd.Parameters.Add("@p", SqlDbType.NVarChar, 800).Value = path;
        var json = await cmd.ExecuteScalarAsync(ct) as string;
        return json is null ? null : JsonNode.Parse(json)!.AsObject();
    }

    public async Task<IReadOnlyList<(string Id, JsonObject Data)>> ListAsync(string collection, CancellationToken ct = default)
    {
        await using var conn = await OpenAsync(ct);
        await using var cmd = new SqlCommand("SELECT DocId, Data FROM dbo.Documents WHERE Parent = @c ORDER BY DocId", conn);
        cmd.Parameters.Add("@c", SqlDbType.NVarChar, 800).Value = collection;
        var list = new List<(string, JsonObject)>();
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct)) list.Add((r.GetString(0), JsonNode.Parse(r.GetString(1))!.AsObject()));
        return list;
    }

    public async Task MutateAsync(string path, Func<JsonObject?, Task<JsonObject?>> change, CancellationToken ct = default)
    {
        await using var conn = await OpenAsync(ct);
        await using var tx = (SqlTransaction)await conn.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);

        // UPDLOCK + HOLDLOCK locks the row (or the gap where it would go) until commit
        await using var read = new SqlCommand("SELECT Data FROM dbo.Documents WITH (UPDLOCK, HOLDLOCK) WHERE Path = @p", conn, tx);
        read.Parameters.Add("@p", SqlDbType.NVarChar, 800).Value = path;
        var json = await read.ExecuteScalarAsync(ct) as string;
        var current = json is null ? null : JsonNode.Parse(json)!.AsObject();

        var next = await change(current);   // may throw: the transaction is rolled back on dispose

        SqlCommand write;
        if (next is null)
        {
            if (current is null) { await tx.CommitAsync(ct); return; }
            write = new SqlCommand("DELETE FROM dbo.Documents WHERE Path = @p", conn, tx);
        }
        else if (current is null)
        {
            write = new SqlCommand(
                "INSERT INTO dbo.Documents (Path, Parent, DocId, Data, UpdatedAt) VALUES (@p, @parent, @id, @d, SYSUTCDATETIME())", conn, tx);
            write.Parameters.Add("@parent", SqlDbType.NVarChar, 800).Value = DocPath.Parent(path);
            write.Parameters.Add("@id", SqlDbType.NVarChar, 400).Value = DocPath.Id(path);
        }
        else
        {
            write = new SqlCommand("UPDATE dbo.Documents SET Data = @d, UpdatedAt = SYSUTCDATETIME() WHERE Path = @p", conn, tx);
        }
        await using (write)
        {
            write.Parameters.Add("@p", SqlDbType.NVarChar, 800).Value = path;
            if (next is not null) write.Parameters.Add("@d", SqlDbType.NVarChar, -1).Value = next.ToJsonString();
            await write.ExecuteNonQueryAsync(ct);
        }
        await tx.CommitAsync(ct);
    }

    public async Task<IReadOnlyList<DocInfo>> ScanAsync(string prefix, CancellationToken ct = default)
    {
        await using var conn = await OpenAsync(ct);
        await using var cmd = new SqlCommand(@"SELECT Path, UpdatedAt FROM dbo.Documents WHERE Path LIKE @p ESCAPE '\' ORDER BY Path", conn);
        cmd.Parameters.Add("@p", SqlDbType.NVarChar, 800).Value = Like(prefix) + "%";
        var list = new List<DocInfo>();
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct)) list.Add(new DocInfo(r.GetString(0), r.GetDateTime(1)));
        return list;
    }

    public async Task<IReadOnlyList<(string Path, JsonObject Data)>> FindAsync(string collectionPattern, CancellationToken ct = default)
    {
        await using var conn = await OpenAsync(ct);
        // LIKE's % can span several segments, so the exact match is checked again below
        await using var cmd = new SqlCommand(@"SELECT Path, Parent, Data FROM dbo.Documents WHERE Parent LIKE @p ESCAPE '\' ORDER BY Path", conn);
        cmd.Parameters.Add("@p", SqlDbType.NVarChar, 800).Value = string.Join("/", DocPath.Split(collectionPattern).Select(s => s == "*" ? "%" : Like(s)));
        var list = new List<(string, JsonObject)>();
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
            if (DocPath.Matches(r.GetString(1), collectionPattern)) list.Add((r.GetString(0), JsonNode.Parse(r.GetString(2))!.AsObject()));
        return list;
    }

    static string Like(string s) => s.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_").Replace("[", "\\[");

    async Task<SqlConnection> OpenAsync(CancellationToken ct)
    {
        var conn = new SqlConnection(connectionString) { RetryLogicProvider = SqlRetry.Provider };
        await conn.OpenAsync(ct);
        return conn;
    }
}
