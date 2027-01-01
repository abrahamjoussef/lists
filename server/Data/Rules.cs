using System.Text.Json.Nodes;

namespace SharedLists.Data;

public record Caller(string Uid, string Email);

/// <summary>
/// Who may read and write which documents. A line-for-line port of the sharing rules the app had on its previous host:
/// lists are shared one by one, users/{owner}.access[memberUid][listId] = 'edit' | 'view', and
/// users/{owner}.invites[email].lists[listId] for people who had no account yet when invited.
/// Anything not matched here is refused. The app only reads records directly; every change goes through
/// Actions.cs, which uses RoleAsync below, so the write branches here are kept only as the record of the old rules.
/// </summary>
public sealed class Rules(IDocumentStore store)
{
    public enum Op { Get, List, Create, Update, Delete }

    public async Task<bool> CanReadDocAsync(Caller c, string path) => await AllowedAsync(c, path, Op.Get, null, null);

    /// <summary>Listing a collection is allowed when reading any document in it would be.</summary>
    public async Task<bool> CanListAsync(Caller c, string collection) => await AllowedAsync(c, collection + "/*", Op.List, null, null);


    async Task<bool> AllowedAsync(Caller c, string path, Op op, JsonObject? before, JsonObject? after)
    {
        var s = path.Split('/');
        bool read = op is Op.Get or Op.List, write = !read;
        string me = c.Uid, myEmail = c.Email.ToLowerInvariant();

        // emails/{email}: exact lookups only, and only your own entry can be written
        if (s is ["emails", _])
            return op switch
            {
                Op.Get => true,
                Op.Create => Str(after, "uid") == me,
                Op.Update => Str(before, "uid") == me && Str(after, "uid") == me,
                _ => false,
            };

        // invites/{email}/from/{fromUid}
        if (s is ["invites", var email, "from", var fromUid])
            return op switch
            {
                Op.Get => me == fromUid || myEmail == email,
                Op.List => myEmail == email,
                Op.Create or Op.Update => me == fromUid && email != myEmail,
                Op.Delete => me == fromUid || myEmail == email,
                _ => false,
            };

        // users/{uid}: your own profile only
        if (s is ["users", var u]) return op != Op.List && me == u;

        // users/{uid}/templates/all: your own saved list templates, read only (the server writes them)
        if (s is ["users", var ut, "templates", _]) return read && me == ut;

        // users/{uid}/home/pins: what you pinned in My pocket, read only (the server writes it)
        if (s is ["users", var uh, "home", _]) return read && me == uh;

        // users/{uid}/inbox/feed: your own notifications, read only (the server writes them)
        if (s is ["users", var u3, "inbox", _]) return read && me == u3;

        // users/{uid}/sharedWithMe/{fromUid}
        if (s is ["users", var u2, "sharedWithMe", var from])
            return read ? me == u2 : me == from || me == u2;

        if (s.Length >= 2 && s[0] == "ulists")
        {
            var owner = s[1];
            // ulists/{owner}/lists/{lid}: list name/icon/type, only its owner changes it
            if (s is [_, _, "lists", var lid])
            {
                if (op == Op.List) return me == owner;
                return read ? await CanReadListAsync(c, owner, lid) : me == owner;
            }
            // ulists/{owner}/lists/{lid}/{sub}/...: items, history and suggestions of an extra list
            if (s.Length >= 6 && s.Length % 2 == 0 && s[2] == "lists")
                return read ? await CanReadListAsync(c, owner, s[3]) : await CanWriteListAsync(c, owner, s[3]);
            // ulists/{owner}/{coll}/...: the same for the main list
            if (s.Length >= 4 && s.Length % 2 == 0 && s[2] != "lists")
                return read ? await CanReadListAsync(c, owner, "main") : await CanWriteListAsync(c, owner, "main");
        }
        return false;
    }

    /// <summary>"owner", "edit", "view" or "" (no access) for this person on owner's list lid ("main" for the main list).</summary>
    public async Task<string> RoleAsync(Caller c, string owner, string lid) =>
        c.Uid == owner ? "owner" : await RoleOnAsync(c, owner, lid);

    async Task<string> RoleOnAsync(Caller c, string owner, string lid)
    {
        var d = await store.GetAsync("users/" + owner);
        var r = Str(d?["access"]?[c.Uid] as JsonObject, lid);
        if (!string.IsNullOrEmpty(r)) return r;
        var email = c.Email.ToLowerInvariant();
        if (email == "") return "";
        return Str(d?["invites"]?[email]?["lists"] as JsonObject, lid) ?? "";
    }

    async Task<bool> CanReadListAsync(Caller c, string owner, string lid) =>
        c.Uid == owner || await RoleOnAsync(c, owner, lid) is "edit" or "view";

    async Task<bool> CanWriteListAsync(Caller c, string owner, string lid) =>
        c.Uid == owner || await RoleOnAsync(c, owner, lid) == "edit";

    static string? Str(JsonObject? o, string key) =>
        o is not null && o.TryGetPropertyValue(key, out var v) && v is JsonValue jv && jv.TryGetValue<string>(out var s) ? s : null;
}
