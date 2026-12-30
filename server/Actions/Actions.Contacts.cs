using System.Text.Json.Nodes;

namespace SharedLists;

/// <summary>
/// Contacts (lists of type "contacts", v171): items/{id} for each person: their name, and optionally a job title, company,
/// mobile, another number, email, website, address, note and labels. The business card is up to two photos (photo.add): the front
/// is kept as the item's photo and the back as its photoBack.
/// </summary>
public static partial class Actions
{
    /// <summary>What a contact can have besides a name, and how long each may be (same as CONTACT_FIELDS in scripts/list-logic.js).</summary>
    static readonly (string Key, int Max)[] ContactFields =
        [("job", 80), ("company", 80), ("phone", 40), ("phone2", 40), ("email", 120), ("web", 200), ("address", 200), ("note", 300)];

    /// <summary>The labels on a contact (v181): up to 10 short names, each once however it is written (same as cleanLabels in scripts/list-logic.js).</summary>
    static JsonArray ContactLabels(Act a) =>
        new([.. a.Strings("labels", 50).Select(s => string.Join(' ', s.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)))
            .Select(s => (s.Length > 40 ? s[..40] : s).Trim()).Where(s => s != "").DistinctBy(s => s.ToLowerInvariant()).Take(10).Select(s => (JsonNode)s)]);

    static async Task<string> ContactBase(Act a)
    {
        var b = await a.ListBase(edit: true);
        if ((string?)(await a.Get(a.ListDocPath()))?["type"] != "contacts") throw new ActionError("invalid-argument");
        return b;
    }

    static async Task<object?> ContactAdd(Act a)
    {
        var b = await ContactBase(a);
        var id = a.Id("id");
        var name = a.Text("name", 80, required: true);
        var contact = new JsonObject { ["name"] = name, ["qty"] = 1, ["cat"] = "other", ["done"] = false, ["addedBy"] = a.MyName, ["doneBy"] = null, ["createdAt"] = Now() };
        foreach (var (key, max) in ContactFields)
            if (a.Text(key, max) is { Length: > 0 } v) contact[key] = v;
        if (a.Has("labels")) contact["labels"] = ContactLabels(a);
        if (await a.Get(b + "items/" + id) is not null) throw new ActionError("already-exists", 409);
        await a.Set(b + "items/" + id, contact);
        await TellItem(a, "added", id, name);
        return null;
    }

    static async Task<object?> ContactUpdate(Act a)
    {
        var b = await ContactBase(a);
        var path = b + "items/" + a.Id("id");
        var patch = new JsonObject();
        if (a.Has("name")) patch["name"] = a.Text("name", 80, required: true);
        foreach (var (key, max) in ContactFields)
            if (a.Has(key)) patch[key] = a.Text(key, max) is { Length: > 0 } v ? v : Del();
        if (a.Has("labels")) patch["labels"] = ContactLabels(a);
        if (patch.Count == 0) throw new ActionError("invalid-argument");
        if (await a.Get(path) is null) throw new ActionError("not-found", 404);
        await a.Merge(path, patch);
        return null;
    }
}
