using System.Collections.Concurrent;
using System.Data;
using Microsoft.Data.SqlClient;

namespace SharedLists.Auth;

/// <summary>
/// A person's account. PasswordHash is "pbkdf2:..." (ASP.NET Core Identity's format) for accounts
/// made or signed into here, or "fbscrypt:{salt}:{hash}" for an account imported from the app's
/// previous host that hasn't signed in since (see ImportedPasswordHash); it is upgraded to pbkdf2 on its first sign-in.
/// An account an admin has banned has "banned:" in front of its hash, so it can't sign in until it is unbanned
/// (the old hash is kept behind the prefix, so unbanning gives the same password back).
/// </summary>
public sealed record Account(string Uid, string Email, string DisplayName, string PasswordHash, DateTime CreatedAt)
{
    public const string BannedPrefix = "banned:";
    public bool Banned => PasswordHash.StartsWith(BannedPrefix, StringComparison.Ordinal);
}

public interface IAccountStore
{
    Task<Account?> FindByEmailAsync(string email);
    Task<Account?> FindByUidAsync(string uid);
    /// <returns>false when the email is already taken</returns>
    Task<bool> CreateAsync(Account a);
    Task SetPasswordHashAsync(string uid, string hash);
    Task SetDisplayNameAsync(string uid, string name);

    Task CreateSessionAsync(byte[] tokenHash, string uid, DateTime expires);
    /// <summary>The session's account uid, or null if unknown or expired. Pushes the expiry out (sliding).</summary>
    Task<string?> UseSessionAsync(byte[] tokenHash, DateTime newExpiry);
    Task DeleteSessionAsync(byte[] tokenHash);
    /// <summary>Signs the account out everywhere, except the session <paramref name="keep"/> when given.</summary>
    Task DeleteSessionsAsync(string uid, byte[]? keep = null);

    Task CreateResetAsync(byte[] tokenHash, string uid, DateTime expires);
    /// <summary>Whose password reset code this is while it still works, without using it up; or null.</summary>
    Task<string?> FindResetAsync(byte[] tokenHash);
    /// <summary>Uses up a password reset code: returns its uid once, or null.</summary>
    Task<string?> TakeResetAsync(byte[] tokenHash);

    // ---- for the admin page ----
    Task<IReadOnlyList<Account>> ListAccountsAsync();
    /// <summary>When each account last used the app: its most recent session use (sessions are renewed about once a day).</summary>
    Task<IReadOnlyDictionary<string, DateTime>> LastSeenAsync();
    /// <summary>Removes the account; its sessions and reset codes go with it.</summary>
    Task DeleteAccountAsync(string uid);
}

public sealed class InMemoryAccountStore : IAccountStore
{
    readonly ConcurrentDictionary<string, Account> byUid = new();
    readonly ConcurrentDictionary<string, (string Uid, DateTime Exp)> sessions = new(), resets = new();
    readonly object gate = new();

    public Task<Account?> FindByEmailAsync(string email) =>
        Task.FromResult(byUid.Values.FirstOrDefault(a => a.Email == email.ToLowerInvariant()));
    public Task<Account?> FindByUidAsync(string uid) => Task.FromResult(byUid.GetValueOrDefault(uid));

    public Task<bool> CreateAsync(Account a)
    {
        lock (gate)
        {
            if (byUid.Values.Any(x => x.Email == a.Email) || byUid.ContainsKey(a.Uid)) return Task.FromResult(false);
            byUid[a.Uid] = a;
            return Task.FromResult(true);
        }
    }
    public Task SetPasswordHashAsync(string uid, string hash) { byUid[uid] = byUid[uid] with { PasswordHash = hash }; return Task.CompletedTask; }
    public Task SetDisplayNameAsync(string uid, string name) { byUid[uid] = byUid[uid] with { DisplayName = name }; return Task.CompletedTask; }

    public Task CreateSessionAsync(byte[] h, string uid, DateTime exp) { sessions[Convert.ToHexString(h)] = (uid, exp); return Task.CompletedTask; }
    public Task<string?> UseSessionAsync(byte[] h, DateTime newExp)
    {
        var k = Convert.ToHexString(h);
        if (!sessions.TryGetValue(k, out var s) || s.Exp < DateTime.UtcNow) return Task.FromResult<string?>(null);
        sessions[k] = (s.Uid, newExp);
        return Task.FromResult<string?>(s.Uid);
    }
    public Task DeleteSessionAsync(byte[] h) { sessions.TryRemove(Convert.ToHexString(h), out _); return Task.CompletedTask; }
    public Task DeleteSessionsAsync(string uid, byte[]? keep = null)
    {
        var kept = keep is null ? null : Convert.ToHexString(keep);
        foreach (var k in sessions.Where(kv => kv.Value.Uid == uid && kv.Key != kept).Select(kv => kv.Key).ToList()) sessions.TryRemove(k, out _);
        return Task.CompletedTask;
    }
    public Task CreateResetAsync(byte[] h, string uid, DateTime exp) { resets[Convert.ToHexString(h)] = (uid, exp); return Task.CompletedTask; }

    public Task<IReadOnlyList<Account>> ListAccountsAsync() => Task.FromResult<IReadOnlyList<Account>>(byUid.Values.ToList());
    public Task<IReadOnlyDictionary<string, DateTime>> LastSeenAsync()
    {
        IReadOnlyDictionary<string, DateTime> d = sessions.Values.GroupBy(s => s.Uid)
            .ToDictionary(g => g.Key, g => g.Max(s => s.Exp) - AuthService.SessionLife);
        return Task.FromResult(d);
    }
    public Task DeleteAccountAsync(string uid)
    {
        byUid.TryRemove(uid, out _);
        foreach (var k in sessions.Where(kv => kv.Value.Uid == uid).Select(kv => kv.Key).ToList()) sessions.TryRemove(k, out _);
        foreach (var k in resets.Where(kv => kv.Value.Uid == uid).Select(kv => kv.Key).ToList()) resets.TryRemove(k, out _);
        return Task.CompletedTask;
    }
    public Task<string?> FindResetAsync(byte[] h) =>
        Task.FromResult(resets.TryGetValue(Convert.ToHexString(h), out var r) && r.Exp > DateTime.UtcNow ? r.Uid : null);
    public Task<string?> TakeResetAsync(byte[] h) =>
        Task.FromResult(resets.TryRemove(Convert.ToHexString(h), out var r) && r.Exp > DateTime.UtcNow ? r.Uid : null);
}

public sealed class SqlAccountStore(string connectionString) : IAccountStore
{
    public Task<Account?> FindByEmailAsync(string email) =>
        FindAsync("SELECT Uid, Email, DisplayName, PasswordHash, CreatedAt FROM dbo.Users WHERE Email = @v", email.ToLowerInvariant());
    public Task<Account?> FindByUidAsync(string uid) =>
        FindAsync("SELECT Uid, Email, DisplayName, PasswordHash, CreatedAt FROM dbo.Users WHERE Uid = @v", uid);

    async Task<Account?> FindAsync(string sql, string v)
    {
        await using var conn = await OpenAsync();
        await using var cmd = new SqlCommand(sql, conn);
        cmd.Parameters.Add("@v", SqlDbType.NVarChar, 320).Value = v;
        await using var r = await cmd.ExecuteReaderAsync();
        return await r.ReadAsync() ? new Account(r.GetString(0), r.GetString(1), r.GetString(2), r.GetString(3), r.GetDateTime(4)) : null;
    }

    public async Task<bool> CreateAsync(Account a)
    {
        try
        {
            await ExecAsync("INSERT INTO dbo.Users (Uid, Email, DisplayName, PasswordHash, CreatedAt) VALUES (@u, @e, @n, @h, @c)",
                ("@u", a.Uid), ("@e", a.Email), ("@n", a.DisplayName), ("@h", a.PasswordHash), ("@c", a.CreatedAt));
            return true;
        }
        catch (SqlException e) when (e.Number is 2601 or 2627) { return false; }   // unique key: email taken
    }
    public Task SetPasswordHashAsync(string uid, string hash) => ExecAsync("UPDATE dbo.Users SET PasswordHash = @h WHERE Uid = @u", ("@h", hash), ("@u", uid));
    public Task SetDisplayNameAsync(string uid, string name) => ExecAsync("UPDATE dbo.Users SET DisplayName = @n WHERE Uid = @u", ("@n", name), ("@u", uid));

    public Task CreateSessionAsync(byte[] h, string uid, DateTime exp) =>
        ExecAsync("INSERT INTO dbo.Sessions (TokenHash, Uid, ExpiresAt) VALUES (@t, @u, @x)", ("@t", h), ("@u", uid), ("@x", exp));

    public async Task<string?> UseSessionAsync(byte[] h, DateTime newExp)
    {
        await using var conn = await OpenAsync();
        // only write the new expiry about once a day per session
        await using var cmd = new SqlCommand("""
            UPDATE dbo.Sessions SET ExpiresAt = @x WHERE TokenHash = @t AND ExpiresAt > SYSUTCDATETIME() AND ExpiresAt < DATEADD(day, -1, @x);
            SELECT Uid FROM dbo.Sessions WHERE TokenHash = @t AND ExpiresAt > SYSUTCDATETIME();
            """, conn);
        cmd.Parameters.Add("@t", SqlDbType.Binary, 32).Value = h;
        cmd.Parameters.Add("@x", SqlDbType.DateTime2).Value = newExp;
        return await cmd.ExecuteScalarAsync() as string;
    }
    public Task DeleteSessionAsync(byte[] h) => ExecAsync("DELETE FROM dbo.Sessions WHERE TokenHash = @t", ("@t", h));
    public Task DeleteSessionsAsync(string uid, byte[]? keep = null) => keep is null
        ? ExecAsync("DELETE FROM dbo.Sessions WHERE Uid = @u", ("@u", uid))
        : ExecAsync("DELETE FROM dbo.Sessions WHERE Uid = @u AND TokenHash <> @k", ("@u", uid), ("@k", keep));

    public Task CreateResetAsync(byte[] h, string uid, DateTime exp) =>
        ExecAsync("INSERT INTO dbo.PasswordResets (TokenHash, Uid, ExpiresAt) VALUES (@t, @u, @x)", ("@t", h), ("@u", uid), ("@x", exp));
    public async Task<string?> FindResetAsync(byte[] h)
    {
        await using var conn = await OpenAsync();
        await using var cmd = new SqlCommand("SELECT Uid, ExpiresAt FROM dbo.PasswordResets WHERE TokenHash = @t", conn);
        cmd.Parameters.Add("@t", SqlDbType.Binary, 32).Value = h;
        await using var r = await cmd.ExecuteReaderAsync();
        return await r.ReadAsync() && r.GetDateTime(1) > DateTime.UtcNow ? r.GetString(0) : null;
    }
    public async Task<string?> TakeResetAsync(byte[] h)
    {
        await using var conn = await OpenAsync();
        await using var cmd = new SqlCommand("DELETE FROM dbo.PasswordResets OUTPUT DELETED.Uid, DELETED.ExpiresAt WHERE TokenHash = @t", conn);
        cmd.Parameters.Add("@t", SqlDbType.Binary, 32).Value = h;
        await using var r = await cmd.ExecuteReaderAsync();
        return await r.ReadAsync() && r.GetDateTime(1) > DateTime.UtcNow ? r.GetString(0) : null;
    }

    public async Task<IReadOnlyList<Account>> ListAccountsAsync()
    {
        await using var conn = await OpenAsync();
        await using var cmd = new SqlCommand("SELECT Uid, Email, DisplayName, PasswordHash, CreatedAt FROM dbo.Users", conn);
        await using var r = await cmd.ExecuteReaderAsync();
        var list = new List<Account>();
        while (await r.ReadAsync()) list.Add(new Account(r.GetString(0), r.GetString(1), r.GetString(2), r.GetString(3), r.GetDateTime(4)));
        return list;
    }

    public async Task<IReadOnlyDictionary<string, DateTime>> LastSeenAsync()
    {
        await using var conn = await OpenAsync();
        await using var cmd = new SqlCommand("SELECT Uid, MAX(ExpiresAt) FROM dbo.Sessions GROUP BY Uid", conn);
        await using var r = await cmd.ExecuteReaderAsync();
        var d = new Dictionary<string, DateTime>();
        while (await r.ReadAsync()) d[r.GetString(0)] = r.GetDateTime(1) - AuthService.SessionLife;
        return d;
    }

    public Task DeleteAccountAsync(string uid) => ExecAsync("DELETE FROM dbo.Users WHERE Uid = @u", ("@u", uid));   // sessions and resets cascade

    async Task ExecAsync(string sql, params (string Name, object Value)[] ps)
    {
        await using var conn = await OpenAsync();
        await using var cmd = new SqlCommand(sql, conn);
        foreach (var (n, v) in ps) cmd.Parameters.AddWithValue(n, v);
        await cmd.ExecuteNonQueryAsync();
    }

    async Task<SqlConnection> OpenAsync()
    {
        var c = new SqlConnection(connectionString) { RetryLogicProvider = SharedLists.Data.SqlRetry.Provider };
        await c.OpenAsync();
        return c;
    }
}
