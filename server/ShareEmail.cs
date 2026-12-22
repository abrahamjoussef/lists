using System.Text.Json.Nodes;
using SharedLists.Auth;
using SharedLists.Data;
using SharedLists.Texts;

namespace SharedLists;

/// <summary>
/// "Email {name}" in Sharing: the app itself tells someone what was shared with them. The names and the wording come
/// from what is saved, not from the phone, and it only goes to people the sender already shares something with.
/// </summary>
public static class ShareEmail
{
    public record Request(string? Email, string? Lang);

    /// <returns>An error code, or null when the email was sent.</returns>
    public static async Task<string?> SendAsync(Request r, Caller me, string site, IDocumentStore store, IAccountStore accounts, IEmailSender mail)
    {
        var email = AuthService.Normalize(r.Email);
        var prof = await store.GetAsync($"users/{me.Uid}");
        if (email.Length == 0 || prof is null) return "not-shared";

        var invite = prof["invites"]?[email] as JsonObject;
        JsonObject? access = invite?["lists"] as JsonObject;
        string? name = null;
        if (invite is null)
        {
            var uid = new[] { "memberEmails", "familyEmails" }.SelectMany(k => prof[k] as JsonObject ?? [])
                .FirstOrDefault(p => AuthService.Normalize((string?)p.Value) == email).Key;
            if (uid is null) return "not-shared";
            access = prof["access"]?[uid] as JsonObject;
            name = (string?)prof["members"]?[uid] ?? (string?)prof["family"]?[uid];
        }

        var ar = r.Lang == "ar";
        string T(string key) => TextStore.Shared.Text("app", key, ar);
        var lines = new List<string>();
        var shared = new List<EmailHtml.Shared>();
        foreach (var (lid, role) in access ?? [])
        {
            if ((string?)role is not ("edit" or "view")) continue;
            var list = await store.GetAsync($"ulists/{me.Uid}/lists/{lid}");
            if (list?["deleted"] is JsonValue d && d.TryGetValue<bool>(out var gone) && gone) continue;
            if (list is null && lid != "main") continue;
            var title = EmailText.Name((string?)list?["name"]);
            if (title.Length == 0) title = T(lid == "main" ? "mainList" : "list");
            lines.Add($"• {title} — {T((string?)role == "view" ? "viewOnly" : "mailCanEdit")}");
            shared.Add(new(EmailHtml.Icon((string?)list?["emoji"]), title, (string?)role == "edit"));
        }
        if (lines.Count == 0) return "not-shared";

        var sender = EmailText.Name((await accounts.FindByUidAsync(me.Uid))?.DisplayName);
        if (sender.Length == 0) sender = me.Email.Split('@')[0];
        var link = site + (invite is null ? "/" : "/?invite=" + Uri.EscapeDataString(email));
        var parts = new Dictionary<string, string>
        {
            ["name"] = EmailText.Name(name), ["me"] = sender, ["lists"] = string.Join("\n", lines), ["link"] = link, ["email"] = email,
        };
        var text = EmailText.Fill(T(invite is null ? "mailBody" : "mailBodyNew"), parts);
        // the subject's {name} is the sender
        var subject = EmailText.Fill(T("mailSubject"), new Dictionary<string, string> { ["name"] = sender });
        await mail.SendAsync(email, subject, text, EmailHtml.Share(sender, EmailText.Name(name), email, shared, link, invite is not null, ar));
        return null;
    }
}
