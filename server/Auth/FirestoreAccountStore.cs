using Google.Cloud.Firestore;

namespace SharedLists.Auth;

/// <summary>
/// Accounts, sign-in sessions and password reset codes in Firestore:
///   accounts/{uid}           email, displayName, passwordHash, createdAt
///   accountEmails/{email}    uid (keeps each email to one account; the email is escaped)
///   sessions/{token hash}    uid, expiresAt
///   resets/{token hash}      uid, expiresAt
/// </summary>
public sealed class FirestoreAccountStore(FirestoreDb db) : IAccountStore
{
    CollectionReference Accounts => db.Collection("accounts");
    CollectionReference Emails => db.Collection("accountEmails");
    CollectionReference Sessions => db.Collection("sessions");
    CollectionReference Resets => db.Collection("resets");

    static string EmailKey(string email) => Uri.EscapeDataString(email.ToLowerInvariant());
    static string Hex(byte[] h) => Convert.ToHexString(h);
    static Timestamp Ts(DateTime t) => Timestamp.FromDateTime(DateTime.SpecifyKind(t, DateTimeKind.Utc));

    public async Task<Account?> FindByEmailAsync(string email)
    {
        var e = await Emails.Document(EmailKey(email)).GetSnapshotAsync();
        return e.Exists ? await FindByUidAsync(e.GetValue<string>("uid")) : null;
    }

    public async Task<Account?> FindByUidAsync(string uid)
    {
        var s = await Accounts.Document(uid).GetSnapshotAsync();
        return s.Exists ? ToAccount(s) : null;
    }

    static Account ToAccount(DocumentSnapshot s) => new(s.Id, s.GetValue<string>("email"), s.GetValue<string>("displayName"),
        s.GetValue<string>("passwordHash"), s.GetValue<Timestamp>("createdAt").ToDateTime());

    public async Task<bool> CreateAsync(Account a)
    {
        var emailDoc = Emails.Document(EmailKey(a.Email));
        var accDoc = Accounts.Document(a.Uid);
        return await db.RunTransactionAsync(async tx =>
        {
            if ((await tx.GetSnapshotAsync(emailDoc)).Exists || (await tx.GetSnapshotAsync(accDoc)).Exists) return false;
            tx.Create(emailDoc, new Dictionary<string, object> { ["uid"] = a.Uid });
            tx.Create(accDoc, new Dictionary<string, object>
            {
                ["email"] = a.Email.ToLowerInvariant(), ["displayName"] = a.DisplayName,
                ["passwordHash"] = a.PasswordHash, ["createdAt"] = Ts(a.CreatedAt),
            });
            return true;
        });
    }

    public Task SetPasswordHashAsync(string uid, string hash) => Accounts.Document(uid).UpdateAsync("passwordHash", hash);
    public Task SetDisplayNameAsync(string uid, string name) => Accounts.Document(uid).UpdateAsync("displayName", name);

    public Task CreateSessionAsync(byte[] h, string uid, DateTime exp) =>
        Sessions.Document(Hex(h)).SetAsync(new Dictionary<string, object> { ["uid"] = uid, ["expiresAt"] = Ts(exp) });

    public async Task<string?> UseSessionAsync(byte[] h, DateTime newExp)
    {
        var doc = Sessions.Document(Hex(h));
        var s = await doc.GetSnapshotAsync();
        if (!s.Exists) return null;
        var exp = s.GetValue<Timestamp>("expiresAt").ToDateTime();
        if (exp <= DateTime.UtcNow) return null;
        // only write the new expiry about once a day per session
        if (exp < newExp.AddDays(-1)) await doc.UpdateAsync("expiresAt", Ts(newExp));
        return s.GetValue<string>("uid");
    }

    public async Task DeleteSessionAsync(byte[] h) => await Sessions.Document(Hex(h)).DeleteAsync();
    public Task DeleteSessionsAsync(string uid, byte[]? keep = null) => DeleteWhereUidAsync(Sessions, uid, keep is null ? null : Hex(keep));

    public Task CreateResetAsync(byte[] h, string uid, DateTime exp) =>
        Resets.Document(Hex(h)).SetAsync(new Dictionary<string, object> { ["uid"] = uid, ["expiresAt"] = Ts(exp) });

    public async Task<string?> FindResetAsync(byte[] h)
    {
        var s = await Resets.Document(Hex(h)).GetSnapshotAsync();
        return s.Exists && s.GetValue<Timestamp>("expiresAt").ToDateTime() > DateTime.UtcNow ? s.GetValue<string>("uid") : null;
    }

    public async Task<string?> TakeResetAsync(byte[] h)
    {
        var doc = Resets.Document(Hex(h));
        return await db.RunTransactionAsync(async tx =>
        {
            var s = await tx.GetSnapshotAsync(doc);
            if (!s.Exists) return null;
            tx.Delete(doc);
            return s.GetValue<Timestamp>("expiresAt").ToDateTime() > DateTime.UtcNow ? s.GetValue<string>("uid") : null;
        });
    }

    public async Task<IReadOnlyList<Account>> ListAccountsAsync() =>
        (await Accounts.GetSnapshotAsync()).Documents.Select(ToAccount).ToList();

    public async Task<IReadOnlyDictionary<string, DateTime>> LastSeenAsync() =>
        (await Sessions.GetSnapshotAsync()).Documents
            .GroupBy(d => d.GetValue<string>("uid"))
            .ToDictionary(g => g.Key, g => g.Max(d => d.GetValue<Timestamp>("expiresAt").ToDateTime()) - AuthService.SessionLife);

    public async Task DeleteAccountAsync(string uid)
    {
        var s = await Accounts.Document(uid).GetSnapshotAsync();
        if (s.Exists) await Emails.Document(EmailKey(s.GetValue<string>("email"))).DeleteAsync();
        await Accounts.Document(uid).DeleteAsync();
        await DeleteWhereUidAsync(Sessions, uid);
        await DeleteWhereUidAsync(Resets, uid);
    }

    static async Task DeleteWhereUidAsync(CollectionReference c, string uid, string? keep = null)
    {
        foreach (var d in (await c.WhereEqualTo("uid", uid).GetSnapshotAsync()).Documents)
            if (d.Id != keep) await d.Reference.DeleteAsync();
    }
}
