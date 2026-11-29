// dotnet run --project tools/DbSetup -- <command> "<connection string>" [args]
//   schema                              create the tables (safe to run again)
//   grant  <web app name>               let the web app's managed identity read and write
//   import <documents.json> <accounts.json> [--replace-docs]
//                                       add imported accounts that aren't there yet, and the documents
//                                       (documents: [{path, data}]; accounts: the old host's account export,
//                                       whose scrypt hashes are stored as ImportedPasswordHash, see server/Auth/Scrypt.cs)
//                                       (--replace-docs first empties the documents table: for the final copy at switch-over)
//   status                              counts, and when documents were last written
//   delete-user <email>                 remove an account and everything it owns (its lists, profile, email lookup)
// Sign in with `az login` first; the connection string uses Authentication=Active Directory Default.
using System.Data;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Data.SqlClient;

if (args.Length < 2) { Console.Error.WriteLine("usage: <schema|grant|import> <connection string> [args]"); return 1; }
var (cmd, cs) = (args[0], args[1]);
await using var conn = new SqlConnection(cs);
await conn.OpenAsync();

switch (cmd)
{
    case "schema":
    {
        using var s = typeof(Program).Assembly.GetManifestResourceStream("Schema.sql")!;
        var sql = await new StreamReader(s).ReadToEndAsync();
        await Exec(sql);
        Console.WriteLine("Tables ready.");
        return 0;
    }
    case "grant":
    {
        var app = args[2].Replace("]", "]]");
        await Exec($"""
            IF NOT EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'{app.Replace("'", "''")}')
                CREATE USER [{app}] FROM EXTERNAL PROVIDER;
            ALTER ROLE db_datareader ADD MEMBER [{app}];
            ALTER ROLE db_datawriter ADD MEMBER [{app}];
            """);
        Console.WriteLine($"{args[2]} can read and write.");
        return 0;
    }
    case "import":
    {
        var docs = JsonNode.Parse(await File.ReadAllTextAsync(args[2]))!.AsArray();
        var accounts = JsonNode.Parse(await File.ReadAllTextAsync(args[3]))!.AsArray();
        int ua = 0, us = 0, da = 0, ds = 0;
        if (args.Contains("--replace-docs")) Console.WriteLine($"Emptied documents: {await Exec("DELETE FROM dbo.Documents")} removed.");
        foreach (var u in accounts)
        {
            var email = (string?)u!["email"] ?? "";
            var hash = (string?)u["passwordHash"];
            var salt = (string?)u["salt"];
            if (email == "" || (bool?)u["disabled"] == true) { us++; continue; }   // anonymous or disabled: nothing to sign in with
            var created = DateTimeOffset.FromUnixTimeMilliseconds((long?)u["createdAt"] ?? 0).UtcDateTime;
            var n = await Exec("""
                IF NOT EXISTS (SELECT 1 FROM dbo.Users WHERE Uid = @u OR Email = @e)
                    INSERT INTO dbo.Users (Uid, Email, DisplayName, PasswordHash, CreatedAt) VALUES (@u, @e, @n, @h, @c);
                """, ("@u", (string)u["uid"]!), ("@e", email), ("@n", (string?)u["displayName"] ?? ""),
                ("@h", hash is null || salt is null ? "none:" : $"fbscrypt:{salt}:{hash}"), ("@c", created));
            if (n > 0) ua++; else us++;
        }
        foreach (var d in docs)
        {
            var path = (string)d!["path"]!;
            var n = await Exec("""
                IF NOT EXISTS (SELECT 1 FROM dbo.Documents WHERE Path = @p)
                    INSERT INTO dbo.Documents (Path, Parent, DocId, Data) VALUES (@p, @parent, @id, @d);
                """, ("@p", path), ("@parent", path[..path.LastIndexOf('/')]), ("@id", path[(path.LastIndexOf('/') + 1)..]),
                ("@d", d["data"]!.ToJsonString()));
            if (n > 0) da++; else ds++;
        }
        Console.WriteLine($"Accounts: {ua} added, {us} skipped. Documents: {da} added, {ds} already there.");
        return 0;
    }
    case "status":
    {
        await using var q = new SqlCommand("""
            SELECT (SELECT COUNT(*) FROM dbo.Documents), (SELECT COUNT(*) FROM dbo.Users), (SELECT COUNT(*) FROM dbo.Sessions),
                   (SELECT CONVERT(varchar(30), MIN(UpdatedAt), 126) FROM dbo.Documents), (SELECT CONVERT(varchar(30), MAX(UpdatedAt), 126) FROM dbo.Documents)
            """, conn);
        await using var r = await q.ExecuteReaderAsync(); await r.ReadAsync();
        Console.WriteLine($"Documents {r[0]}, accounts {r[1]}, sign-in sessions {r[2]}, documents written {r[3]} to {r[4]} (UTC)");
        return 0;
    }
    case "delete-user":
    {
        var email = args[2].Trim().ToLowerInvariant();
        await using var find = new SqlCommand("SELECT Uid FROM dbo.Users WHERE Email = @e", conn);
        find.Parameters.AddWithValue("@e", email);
        if (await find.ExecuteScalarAsync() is not string uid) { Console.WriteLine("No such account."); return 1; }
        var docs = await Exec("""
            DELETE FROM dbo.Documents
            WHERE Path = 'users/' + @u OR Path LIKE 'users/' + @u + '/%' OR Path LIKE 'ulists/' + @u + '/%' OR Path = 'emails/' + @e
            """, ("@u", uid), ("@e", email));
        await Exec("DELETE FROM dbo.Users WHERE Uid = @u", ("@u", uid));
        Console.WriteLine($"Removed the account and {docs} documents.");
        return 0;
    }
}
Console.Error.WriteLine("unknown command " + cmd);
return 1;

async Task<int> Exec(string sql, params (string, object)[] ps)
{
    await using var c = new SqlCommand(sql, conn);
    foreach (var (k, v) in ps) c.Parameters.AddWithValue(k, v);
    return await c.ExecuteNonQueryAsync();
}
