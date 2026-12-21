// dotnet run --project tools/DbSetup -- <command> "<connection string>" [args]
//   schema                              create the tables (safe to run again)
//   grant  <web app name>               let the web app's managed identity read and write
//   import <documents.json> <accounts.json> [--replace-docs]
//                                       add imported accounts that aren't there yet, and the documents
//                                       (documents: [{path, data}]; accounts: the old host's account export,
//                                       whose scrypt hashes are stored as ImportedPasswordHash, see server/Auth/Scrypt.cs)
//                                       (--replace-docs first empties the documents table: for the final copy at switch-over)
//   status                              counts, and when documents were last written
//   copy <target connection string>     copy every table into an empty database that has the schema
//   from-firestore <project id> <key.json> [--replace]
//                                       copy every account and document from a Firestore database into this one
//                                       (key.json: a service account key for that project; --replace first empties
//                                       Users, Sessions, PasswordResets and Documents here, so it can be run again)
//   to-firestore <project id> <key.json>
//                                       copy every account, session, reset code and document into a Firestore database
//                                       (key.json: a service account key for that project)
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
    case "copy":
    {
        // copy "<from>" "<to>": every row of every table into an empty database that already has the schema
        await using var to = new SqlConnection(args[2]);
        await to.OpenAsync();
        foreach (var t in new[] { "Users", "Documents", "Sessions", "PasswordResets" })
        {
            await using (var chk = new SqlCommand($"SELECT COUNT(*) FROM dbo.{t}", to))
                if ((int)(await chk.ExecuteScalarAsync())! > 0) { Console.Error.WriteLine($"{t} is not empty in the target; stopping."); return 1; }
            await using var read = new SqlCommand($"SELECT * FROM dbo.{t}", conn);
            await using var r = await read.ExecuteReaderAsync();
            using var bulk = new SqlBulkCopy(to, SqlBulkCopyOptions.KeepIdentity | SqlBulkCopyOptions.KeepNulls, null) { DestinationTableName = "dbo." + t };
            for (var i = 0; i < r.FieldCount; i++) bulk.ColumnMappings.Add(r.GetName(i), r.GetName(i));
            await bulk.WriteToServerAsync(r);
            await using var cnt = new SqlCommand($"SELECT COUNT(*) FROM dbo.{t}", to);
            Console.WriteLine($"{t}: {await cnt.ExecuteScalarAsync()} rows copied.");
        }
        return 0;
    }
    case "to-firestore":
    {
        var fdb = new Google.Cloud.Firestore.FirestoreDbBuilder { ProjectId = args[2], JsonCredentials = await File.ReadAllTextAsync(args[3]) }.Build();
        var accounts = new SharedLists.Auth.FirestoreAccountStore(fdb);
        var docs = new SharedLists.Data.FirestoreDocumentStore(fdb);
        int na = 0, ns = 0, nr = 0, nd = 0;
        await using (var q = new SqlCommand("SELECT Uid, Email, DisplayName, PasswordHash, CreatedAt FROM dbo.Users", conn))
        await using (var r = await q.ExecuteReaderAsync())
            while (await r.ReadAsync())
                if (await accounts.CreateAsync(new(r.GetString(0), r.GetString(1), r.GetString(2), r.GetString(3), r.GetDateTime(4)))) na++;
                else Console.WriteLine($"account {r.GetString(0)} already there; left as it is");
        await using (var q = new SqlCommand("SELECT TokenHash, Uid, ExpiresAt FROM dbo.Sessions WHERE ExpiresAt > SYSUTCDATETIME()", conn))
        await using (var r = await q.ExecuteReaderAsync())
            while (await r.ReadAsync()) { await accounts.CreateSessionAsync((byte[])r[0], r.GetString(1), r.GetDateTime(2)); ns++; }
        await using (var q = new SqlCommand("SELECT TokenHash, Uid, ExpiresAt FROM dbo.PasswordResets WHERE ExpiresAt > SYSUTCDATETIME()", conn))
        await using (var r = await q.ExecuteReaderAsync())
            while (await r.ReadAsync()) { await accounts.CreateResetAsync((byte[])r[0], r.GetString(1), r.GetDateTime(2)); nr++; }
        await using (var q = new SqlCommand("SELECT Path, Data, UpdatedAt FROM dbo.Documents", conn))
        await using (var r = await q.ExecuteReaderAsync())
            while (await r.ReadAsync()) { await docs.PutAsync(r.GetString(0), r.GetString(1), r.GetDateTime(2)); nd++; }
        Console.WriteLine($"Copied {na} accounts, {ns} sessions, {nr} reset codes, {nd} documents.");
        Console.WriteLine($"Firestore now has {(await accounts.ListAccountsAsync()).Count} accounts and {(await docs.ScanAsync("")).Count} documents.");
        return 0;
    }
    case "from-firestore":
    {
        // the reverse of to-firestore: Firestore (the live app's data) into this SQL Server database.
        // Accounts keep their uid, email, name, password hash and creation time, so everyone signs in with the same password
        // (accounts still on an imported "fbscrypt:" hash also need the ImportedPasswordHash settings on the server).
        // Sign-in sessions are not copied: the app is at a new address, so everyone signs in once.
        var fdb = new Google.Cloud.Firestore.FirestoreDbBuilder { ProjectId = args[2], JsonCredentials = await File.ReadAllTextAsync(args[3]) }.Build();
        var accounts = await new SharedLists.Auth.FirestoreAccountStore(fdb).ListAccountsAsync();
        var docs = await fdb.Collection(SharedLists.Data.FirestoreDocumentStore.Collection).GetSnapshotAsync();
        Console.WriteLine($"Firestore has {accounts.Count} accounts and {docs.Count} documents.");
        if (args.Contains("--replace"))
            Console.WriteLine($"Emptied this database: {await Exec("DELETE FROM dbo.Sessions; DELETE FROM dbo.PasswordResets; DELETE FROM dbo.Users; DELETE FROM dbo.Documents;")} rows removed.");
        else
        {
            await using var chk = new SqlCommand("SELECT (SELECT COUNT(*) FROM dbo.Users) + (SELECT COUNT(*) FROM dbo.Documents)", conn);
            if ((int)(await chk.ExecuteScalarAsync())! > 0) { Console.Error.WriteLine("This database already has accounts or documents. Add --replace to empty it first."); return 1; }
        }
        int na = 0, nd = 0, nskip = 0;
        foreach (var a in accounts)
        {
            na += await Exec("INSERT INTO dbo.Users (Uid, Email, DisplayName, PasswordHash, CreatedAt) VALUES (@u, @e, @n, @h, @c)",
                ("@u", a.Uid), ("@e", a.Email), ("@n", a.DisplayName), ("@h", a.PasswordHash), ("@c", a.CreatedAt));
        }
        foreach (var d in docs.Documents)
        {
            if (!d.TryGetValue<string>("path", out var path) || !d.TryGetValue<string>("json", out var json)) { nskip++; continue; }
            var at = d.TryGetValue<Google.Cloud.Firestore.Timestamp>("updatedAt", out var t) ? t.ToDateTime() : DateTime.UtcNow;
            nd += await Exec("INSERT INTO dbo.Documents (Path, Parent, DocId, Data, UpdatedAt) VALUES (@p, @parent, @id, @d, @at)",
                ("@p", path), ("@parent", path[..path.LastIndexOf('/')]), ("@id", path[(path.LastIndexOf('/') + 1)..]), ("@d", json), ("@at", at));
        }
        Console.WriteLine($"Copied {na} accounts and {nd} documents" + (nskip > 0 ? $" ({nskip} unreadable documents skipped)." : "."));
        return 0;
    }
    case "firestore-catch-up":
    {
        // firestore-catch-up <project id> <key.json> <UTC time>: documents written in SQL after the copy,
        // unless Firestore already has a newer version (written by the app since the switch)
        var fdb = new Google.Cloud.Firestore.FirestoreDbBuilder { ProjectId = args[2], JsonCredentials = await File.ReadAllTextAsync(args[3]) }.Build();
        var docs = new SharedLists.Data.FirestoreDocumentStore(fdb);
        var since = DateTime.Parse(args[4], null, System.Globalization.DateTimeStyles.AdjustToUniversal | System.Globalization.DateTimeStyles.AssumeUniversal);
        await using var q = new SqlCommand("SELECT Path, Data, UpdatedAt FROM dbo.Documents WHERE UpdatedAt > @s", conn);
        q.Parameters.AddWithValue("@s", since);
        await using var r = await q.ExecuteReaderAsync();
        while (await r.ReadAsync())
        {
            var path = r.GetString(0);
            var fs = (await docs.ScanAsync(path)).FirstOrDefault(d => d.Path == path);
            if (fs is not null && fs.UpdatedAt >= r.GetDateTime(2)) { Console.WriteLine($"{path}: Firestore is newer, kept"); continue; }
            await docs.PutAsync(path, r.GetString(1), r.GetDateTime(2));
            Console.WriteLine($"{path}: copied ({r.GetDateTime(2):HH:mm:ss})");
        }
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
