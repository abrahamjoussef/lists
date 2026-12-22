using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Options;

namespace SharedLists.Auth;

/// <summary>Error codes ("auth/...") match the ones the app shows messages for (app.js authMsg).</summary>
public sealed class AuthError(string code) : Exception(code) { public string Code { get; } = code; }

public sealed partial class AuthService(IAccountStore accounts, ImportedPasswordHash? importedHash, ILogger<AuthService> log)
{
    public static readonly TimeSpan SessionLife = TimeSpan.FromDays(180);
    static readonly PasswordHasher<string> Hasher = new();

    [GeneratedRegex(@"^[^@\s]+@[^@\s]+\.[^@\s]+$")] private static partial Regex EmailRx();

    public static string Normalize(string? email) => (email ?? "").Trim().ToLowerInvariant();

    /// <param name="termsVersion">the version of the terms the person ticked "I agree" to; must be <see cref="Terms.Version"/></param>
    public async Task<(Account, string Token)> RegisterAsync(string? email, string? password, string? name, string? termsVersion)
    {
        if (termsVersion != Terms.Version) throw new AuthError("auth/terms-required");
        email = Normalize(email);
        if (email.Length > 254 || !EmailRx().IsMatch(email)) throw new AuthError("auth/invalid-email");
        if (string.IsNullOrEmpty(password) || password.Length < 6) throw new AuthError("auth/weak-password");
        name = (name ?? "").Trim();
        if (name.Length > 100) name = name[..100];
        var acct = new Account(NewUid(), email, name, "pbkdf2:" + Hasher.HashPassword("", password), DateTime.UtcNow);
        if (!await accounts.CreateAsync(acct)) throw new AuthError("auth/email-already-in-use");
        return (acct, await NewSessionAsync(acct.Uid));
    }

    public async Task<(Account, string Token)> SignInAsync(string? email, string? password)
    {
        email = Normalize(email);
        if (!EmailRx().IsMatch(email)) throw new AuthError("auth/invalid-email");
        var acct = await accounts.FindByEmailAsync(email);
        if (acct is null || string.IsNullOrEmpty(password) || !await CheckPasswordAsync(acct, password))
            throw new AuthError("auth/invalid-credential");
        // only someone who knows the password learns that the account is banned
        if (acct.Banned) throw new AuthError("auth/user-disabled");
        return (acct, await NewSessionAsync(acct.Uid));
    }

    async Task<bool> CheckPasswordAsync(Account acct, string password)
    {
        var h = acct.PasswordHash;
        if (acct.Banned)   // check the kept hash, without upgrading it
        {
            h = h[Account.BannedPrefix.Length..];
            return h.StartsWith("pbkdf2:") && Hasher.VerifyHashedPassword("", h[7..], password) != PasswordVerificationResult.Failed
                || h.StartsWith(ImportedPasswordHash.Prefix) && importedHash is not null && h.Split(':') is [_, var salt, var hash] && Try(() => importedHash.Verify(password, salt, hash));
        }
        if (h.StartsWith("pbkdf2:"))
        {
            var r = Hasher.VerifyHashedPassword("", h[7..], password);
            if (r == PasswordVerificationResult.SuccessRehashNeeded)
                await accounts.SetPasswordHashAsync(acct.Uid, "pbkdf2:" + Hasher.HashPassword("", password));
            return r != PasswordVerificationResult.Failed;
        }
        if (h.StartsWith(ImportedPasswordHash.Prefix))
        {
            var parts = h.Split(':');
            if (importedHash is null) { log.LogError("An imported account signed in but the imported password hash settings are missing"); return false; }
            bool ok;
            try { ok = parts.Length == 3 && importedHash.Verify(password, parts[1], parts[2]); }
            catch (FormatException e) { log.LogError(e, "Unreadable imported password hash for account {Uid}", acct.Uid); return false; }
            if (!ok) return false;
            // move this person onto the standard hash now that we know the password
            await accounts.SetPasswordHashAsync(acct.Uid, "pbkdf2:" + Hasher.HashPassword("", password));
            return true;
        }
        return false;   // e.g. "none:" for an account that only ever signed in some other way
    }

    static bool Try(Func<bool> f) { try { return f(); } catch (FormatException) { return false; } }

    public async Task<string> NewSessionAsync(string uid)
    {
        var token = NewToken();
        await accounts.CreateSessionAsync(Hash(token), uid, DateTime.UtcNow + SessionLife);
        return token;
    }

    public Task SignOutAsync(string token) => accounts.DeleteSessionAsync(Hash(token));

    /// <summary>Makes a one-hour, single-use reset code for this email, or null if there is no such account.</summary>
    public async Task<(Account, string Code)?> StartResetAsync(string? email)
    {
        var acct = await accounts.FindByEmailAsync(Normalize(email));
        if (acct is null) return null;
        var code = NewToken();
        await accounts.CreateResetAsync(Hash(code), acct.Uid, DateTime.UtcNow.AddHours(1));
        return (acct, code);
    }

    /// <summary>The account a reset link is for, while the link still works; the link is not used up.</summary>
    public async Task<Account> CheckResetAsync(string? code)
    {
        var uid = string.IsNullOrEmpty(code) ? null : await accounts.FindResetAsync(Hash(code));
        return (uid is null ? null : await accounts.FindByUidAsync(uid)) ?? throw new AuthError("auth/invalid-action-code");
    }

    /// <summary>
    /// Saves the new password from a reset link and signs in the person who opened it. No token for a banned account:
    /// its new password waits behind the ban.
    /// </summary>
    public async Task<(Account, string? Token)> FinishResetAsync(string? code, string? password)
    {
        if (string.IsNullOrEmpty(password) || password.Length < 6) throw new AuthError("auth/weak-password");
        var uid = string.IsNullOrEmpty(code) ? null : await accounts.TakeResetAsync(Hash(code));
        if (uid is null) throw new AuthError("auth/invalid-action-code");
        await SetPasswordAsync(uid, password);
        var acct = await accounts.FindByUidAsync(uid) ?? throw new AuthError("auth/invalid-action-code");
        return (acct, acct.Banned ? null : await NewSessionAsync(uid));
    }

    /// <summary>
    /// "Change password" in the account menu: needs the current password. The device it was changed on
    /// (<paramref name="token"/>) stays signed in; every other one is signed out.
    /// </summary>
    public async Task ChangePasswordAsync(string uid, string token, string? current, string? password)
    {
        if (string.IsNullOrEmpty(password) || password.Length < MinPassword) throw new AuthError("auth/weak-password");
        var acct = await accounts.FindByUidAsync(uid);
        if (acct is null || string.IsNullOrEmpty(current) || !await CheckPasswordAsync(acct, current))
            throw new AuthError("auth/invalid-credential");
        await SetPasswordAsync(uid, password, token);
    }

    /// <summary>
    /// Gives an account a new password and signs it out everywhere (but not <paramref name="keepToken"/>). Used by a reset code and by a super admin's
    /// "Reset password" on the admin page. A banned account stays banned: the new password waits behind the ban.
    /// </summary>
    public async Task SetPasswordAsync(string uid, string password, string? keepToken = null)
    {
        if (string.IsNullOrEmpty(password) || password.Length < MinPassword) throw new AuthError("auth/weak-password");
        var banned = (await accounts.FindByUidAsync(uid))?.Banned == true;   // a new password doesn't lift a ban
        await accounts.SetPasswordHashAsync(uid, (banned ? Account.BannedPrefix : "") + "pbkdf2:" + Hasher.HashPassword("", password));
        await accounts.DeleteSessionsAsync(uid, keepToken is null ? null : Hash(keepToken));   // sign out everywhere else
    }

    public const int MinPassword = 6;

    /// <summary>A password that is easy to read out or type: 12 letters and digits in groups of four, without look-alikes (0/O, 1/l/I).</summary>
    public static string NewTemporaryPassword()
    {
        const string chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        var c = Enumerable.Range(0, 12).Select(_ => chars[RandomNumberGenerator.GetInt32(chars.Length)]).ToArray();
        return $"{new string(c, 0, 4)}-{new string(c, 4, 4)}-{new string(c, 8, 4)}";
    }

    public static byte[] Hash(string token) => SHA256.HashData(Encoding.UTF8.GetBytes(token));
    static string NewToken() => Base64Url(RandomNumberGenerator.GetBytes(32));
    static string Base64Url(byte[] b) => Convert.ToBase64String(b).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    // 28 letters and digits, like the uids of imported accounts, so new and old accounts look the same in paths
    static string NewUid()
    {
        const string abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
        return string.Create(28, 0, (span, _) => { for (int i = 0; i < span.Length; i++) span[i] = abc[RandomNumberGenerator.GetInt32(abc.Length)]; });
    }
}

/// <summary>Reads "Authorization: Bearer {token}" (or ?access_token= for the live-updates connection).</summary>
public sealed class SessionAuthHandler(IOptionsMonitor<AuthenticationSchemeOptions> o, ILoggerFactory l, UrlEncoder e, IAccountStore accounts, Activity activity)
    : AuthenticationHandler<AuthenticationSchemeOptions>(o, l, e)
{
    public const string SchemeName = "Session";

    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        string? token = null;
        var h = Request.Headers.Authorization.ToString();
        if (h.StartsWith("Bearer ", StringComparison.Ordinal)) token = h[7..].Trim();
        else if (Request.Path.StartsWithSegments("/hub")) token = Request.Query["access_token"];
        if (string.IsNullOrEmpty(token) || token.Length > 100) return AuthenticateResult.NoResult();

        var uid = await accounts.UseSessionAsync(AuthService.Hash(token), DateTime.UtcNow + AuthService.SessionLife);
        if (uid is null) return AuthenticateResult.Fail("expired");
        var acct = await accounts.FindByUidAsync(uid);
        if (acct is null) return AuthenticateResult.Fail("no account");
        if (acct.Banned) return AuthenticateResult.Fail("banned");
        await activity.SeenAsync(acct.Uid);   // for "active" on the admin page

        var id = new ClaimsIdentity([new Claim("uid", acct.Uid), new Claim("email", acct.Email), new Claim("token", token)], SchemeName);
        return AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(id), SchemeName));
    }
}
