namespace SharedLists.Auth;

/// <summary>
/// The terms of use and privacy note people agree to when they create an account (terms/index.html).
/// When their meaning changes, set a new Version here, in TERMS_VERSION in account.js and on the page.
/// Each account's agreement is kept in the document terms/{uid} = { version, acceptedAt }. The sharing rules
/// (Data/Rules.cs) don't match that path, so only the server reads or writes it.
/// </summary>
public static class Terms
{
    public const string Version = "2026-11-30";

    public static string DocPath(string uid) => "terms/" + uid;
}
