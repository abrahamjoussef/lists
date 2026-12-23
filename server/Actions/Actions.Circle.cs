using System.Text.Json.Nodes;

namespace SharedLists;

/// <summary>
/// Savings circles, also called a ROSCA or جمعية (lists of type "circle"). Everyone pays the same amount every round
/// (the list's "each"), and each round one member receives the whole pot, until everybody has had a turn: there are as
/// many rounds as members. The list keeps "every" (week, 2weeks, month), "startDay" (the first round's day) and
/// "startedAt". items/{id} is a member: name, uid (when they are one of the list's people), turn (their place in the
/// order), pays ({round number: when they paid}) and gotAt (when they received the pot).
/// Once the circle has started, its members and the amount are fixed, because both decide what everyone gets back.
/// </summary>
public static partial class Actions
{
    static readonly string[] CircleEvery = ["week", "2weeks", "month"];
    public const int CircleMin = 2, CircleMax = 60;

    sealed record CircleMember(string Id, JsonObject Data)
    {
        public bool Got => Data["gotAt"] is not null;
        public bool Paid(string round) => (Data["pays"] as JsonObject)?[round] is not null;
        public bool AnyPaid => Data["pays"] is JsonObject { Count: > 0 };
    }

    /// <summary>The records path, the list and its members in the order of their turns, for someone who may edit it.</summary>
    static async Task<(string Base, JsonObject List, List<CircleMember> Members)> Circle(Act a, bool? started = null)
    {
        var b = await a.ListBase(edit: true);
        var list = await a.Get(a.ListDocPath());
        if (list is null || (string?)list["type"] != "circle") throw new ActionError("invalid-argument");
        if (started is bool want && want != (list["startedAt"] is not null)) throw new ActionError(want ? "circle-not-started" : "circle-started", 409);
        var members = (await a.Store.ListAsync(b + "items")).Select(x => new CircleMember(x.Id, x.Data))
            .OrderBy(m => (double?)m.Data["turn"] ?? 0).ThenBy(m => (double?)m.Data["createdAt"] ?? 0).ToList();
        return (b, list, members);
    }

    static async Task<object?> CircleAdd(Act a)
    {
        var (b, _, members) = await Circle(a, started: false);
        var id = a.Id("id");
        var name = a.Text("name", 80, required: true);
        if (members.Any(m => m.Id == id)) throw new ActionError("already-exists", 409);
        if (members.Count >= CircleMax) throw new ActionError("too-many");
        var member = new JsonObject
        {
            ["name"] = name, ["turn"] = members.Count == 0 ? 1 : ((double?)members[^1].Data["turn"] ?? 0) + 1, ["note"] = a.Text("note", 120),
            ["qty"] = 1, ["cat"] = "other", ["done"] = false, ["addedBy"] = a.MyName, ["doneBy"] = null, ["createdAt"] = Now(),
        };
        await SetCollectPerson(a, member);
        await a.Set(b + "items/" + id, member);
        await TellItem(a, "added", id, name);
        return null;
    }

    static async Task<object?> CircleUpdate(Act a)
    {
        var (b, _, members) = await Circle(a);
        var m = members.FirstOrDefault(x => x.Id == a.Id("id")) ?? throw new ActionError("not-found", 404);
        var patch = new JsonObject();
        if (a.Has("name")) patch["name"] = a.Text("name", 80, required: true);
        if (a.Has("note")) patch["note"] = a.Text("note", 120);
        if (a.Has("uid")) await SetCollectPerson(a, patch, isPatch: true);
        if (patch.Count == 0) throw new ActionError("invalid-argument");
        await a.Merge(b + "items/" + m.Id, patch);
        return null;
    }

    /// <summary>The whole order of turns, as every member's id once. Someone who already received the pot keeps their turn.</summary>
    static async Task<object?> CircleOrder(Act a)
    {
        var (b, _, members) = await Circle(a);
        var ids = a.Ids("ids", CircleMax);
        if (ids.Count != members.Count || !ids.ToHashSet().SetEquals(members.Select(m => m.Id))) throw new ActionError("invalid-argument");
        for (int i = 0; i < members.Count; i++) if (members[i].Got && ids[i] != members[i].Id) throw new ActionError("invalid-argument");
        await SetTurns(a, b, ids.Select(id => members.First(m => m.Id == id)).ToList());
        return null;
    }
    static async Task SetTurns(Act a, string b, List<CircleMember> order)
    {
        for (int i = 0; i < order.Count; i++)
            if ((double?)order[i].Data["turn"] != i + 1) await a.Merge(b + "items/" + order[i].Id, new JsonObject { ["turn"] = i + 1 });
    }

    /// <summary>Starts the circle, or (on: false) opens it again to change its members, only while nobody has paid or received anything.</summary>
    static async Task<object?> CircleStart(Act a)
    {
        bool on = a.Bool("on");
        var (b, _, members) = await Circle(a, started: !on);
        if (on)
        {
            if (members.Count < CircleMin) throw new ActionError("invalid-argument");
            await SetTurns(a, b, members);
        }
        else if (members.Any(m => m.Got || m.AnyPaid)) throw new ActionError("circle-started", 409);
        await a.Merge(a.ListDocPath(), new JsonObject { ["startedAt"] = on ? Now() : Del() });
        return null;
    }

    static async Task<object?> CirclePay(Act a)
    {
        var (b, list, members) = await Circle(a, started: true);
        var m = members.FirstOrDefault(x => x.Id == a.Id("id")) ?? throw new ActionError("not-found", 404);
        int round = a.Int("round"); bool paid = a.Bool("paid"); var key = round.ToString();
        if (round < 1 || round > members.Count) throw new ActionError("invalid-argument");
        if (m.Paid(key) == paid) return null;   // already so: two people marked it at once
        await a.Merge(b + "items/" + m.Id, new JsonObject { ["pays"] = new JsonObject { [key] = paid ? Now() : Del() } });
        if (paid) await TellItem(a, "ticked", m.Id, $"{(string?)m.Data["name"]} ({FormatAmount((double?)list["each"] ?? 0)})");
        return null;
    }

    /// <summary>The pot is handed over one turn after the other; only the latest one can be taken back.</summary>
    static async Task<object?> CirclePayout(Act a)
    {
        var (b, _, members) = await Circle(a, started: true);
        var m = members.FirstOrDefault(x => x.Id == a.Id("id")) ?? throw new ActionError("not-found", 404);
        bool given = a.Bool("given");
        if (m.Got == given) return null;
        var next = given ? members.First(x => !x.Got) : members.Last(x => x.Got);
        if (next.Id != m.Id) throw new ActionError("invalid-argument");
        await a.Merge(b + "items/" + m.Id, new JsonObject { ["gotAt"] = given ? Now() : Del() });
        if (given) await TellItem(a, "payout", m.Id, (string?)m.Data["name"] ?? "");
        return null;
    }

    // the general item actions leave a circle's members alone once it has started
    static async Task CircleNotStarted(Act a)
    {
        var list = await a.Get(a.ListDocPath());
        if ((string?)list?["type"] == "circle" && list["startedAt"] is not null) throw new ActionError("circle-started", 409);
    }
    static async Task CircleListChange(Act a, string path, JsonObject data)
    {
        var cur = await a.Get(path);
        if (cur?["startedAt"] is not null && (double?)cur["each"] != (double?)data["each"]) throw new ActionError("circle-started", 409);
    }
}
