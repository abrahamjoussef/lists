using System.Text.Json.Nodes;

namespace SharedLists.Data;

/// <summary>
/// Write semantics the app relies on (mirrored in data-store.js applyOp):
///  set     replaces the whole document
///  merge   deep-merges maps into the existing document (arrays and plain values are replaced)
///  update  replaces the given top-level fields; fails if the document doesn't exist
/// A field whose value is {"$delete": true} (removeField() in the client) is removed, at any depth.
/// </summary>
public static class DocMerge
{
    public static bool IsDelete(JsonNode? n) =>
        n is JsonObject o && o.Count == 1 && o.TryGetPropertyValue("$delete", out var v) && v is JsonValue jv && jv.TryGetValue<bool>(out var b) && b;

    public static JsonObject Set(JsonObject data) => Strip(data);

    public static JsonObject Merge(JsonObject? current, JsonObject data)
    {
        var result = current is null ? new JsonObject() : (JsonObject)current.DeepClone();
        MergeInto(result, data);
        return result;
    }

    public static JsonObject Update(JsonObject current, JsonObject data)
    {
        var result = (JsonObject)current.DeepClone();
        foreach (var (k, v) in data)
        {
            if (IsDelete(v)) result.Remove(k);
            else result[k] = v is JsonObject o ? Strip(o) : v?.DeepClone();
        }
        return result;
    }

    static void MergeInto(JsonObject target, JsonObject src)
    {
        foreach (var (k, v) in src)
        {
            if (IsDelete(v)) { target.Remove(k); continue; }
            if (v is JsonObject o)
            {
                if (target[k] is not JsonObject t) { t = new JsonObject(); target[k] = t; }
                MergeInto(t, o);
            }
            else target[k] = v?.DeepClone();
        }
    }

    /// <summary>A copy without delete markers (a delete inside a plain set just leaves the field out).</summary>
    static JsonObject Strip(JsonObject o)
    {
        var r = new JsonObject();
        foreach (var (k, v) in o)
        {
            if (IsDelete(v)) continue;
            r[k] = v is JsonObject c ? Strip(c) : v?.DeepClone();
        }
        return r;
    }
}
