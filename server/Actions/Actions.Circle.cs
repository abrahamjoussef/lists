using System.Text.Json.Nodes;

namespace SharedLists;

/// <summary>
/// Savings circles, also called a ROSCA or جمعية (lists of type "circle"). Everyone pays the same amount every round
/// (the list's "each"), and each round one member receives the whole pot, until everybody has had a turn: there are as
/// many rounds as members. The list keeps "every" (week, 2weeks, month), "startDay" (the first round's day) and
/// "startedAt". items/{id} is a member: name, uid (when they are one of the list's people), turn (their place in the
/// order), pays ({round number: when they paid}) and gotAt (when they received the pot).
/// Once the circle has started the amount is fixed, and members only join or leave in ways that come out even for everybody.
/// Joining (circle.add, "joined" = the round they came in) adds a round, and the new member pays the earlier rounds too: each of
/// those receivers now pays one round more than before, and gets one payment more.
/// Somebody can still drop out (circle.leave, which sets leftAt), or hand their place to somebody else (circle.takeover, "was").
/// - Before receiving the pot, their round goes. "owed" says who gives them back what they paid ({member id: 1} for each one
///   who received a pot they paid into, "pot": how many payments are still in hand), and "back" when it was given.
/// - After receiving it, they stay in the order and still owe every round.
/// </summary>
public static partial class Actions
{
    static readonly string[] CircleEvery = ["week", "2weeks", "month"];
    public const int CircleMin = 2, CircleMax = 60;

    sealed record CircleMember(string Id, JsonObject Data)
    {
        public bool Got => Data["gotAt"] is not null;
        public bool Paid(string round) => (Data["pays"] as JsonObject)?[round] is not null;
        public bool Out => Data["leftAt"] is not null && !Got;   // left before their turn: no longer in the order
        public bool Owed(string from) => (Data["owed"] as JsonObject)?[from] is not null;
        public bool AnyPaid => Data["pays"] is JsonObject { Count: > 0 };
    }

    /// <summary>The records path, the list and its members in the order of their turns, for someone who may edit it.</summary>
    static async Task<(string Base, JsonObject List, List<CircleMember> Members)> Circle(Act a, bool? started = null)
    {
        var (b, list, all) = await CircleAll(a, started);
        return (b, list, all.Where(m => !m.Out).ToList());
    }
    static async Task<(string Base, JsonObject List, List<CircleMember> All)> CircleAll(Act a, bool? started = null)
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
        var (b, list, all) = await CircleAll(a);
        var members = all.Where(m => !m.Out).ToList();
        var id = a.Id("id");
        var name = a.Text("name", 80, required: true);
        if (all.Any(m => m.Id == id)) throw new ActionError("already-exists", 409);
        if (members.Count >= CircleMax) throw new ActionError("too-many");
        var member = new JsonObject
        {
            ["name"] = name, ["turn"] = members.Count == 0 ? 1 : ((double?)members[^1].Data["turn"] ?? 0) + 1, ["note"] = a.Text("note", 120),
            ["qty"] = 1, ["cat"] = "other", ["done"] = false, ["addedBy"] = a.MyName, ["doneBy"] = null, ["createdAt"] = Now(),
        };
        await SetCollectPerson(a, member);
        if (list["startedAt"] is not null)
        {
            int got = members.Count(m => m.Got), turn = a.Has("turn") ? a.Int("turn") : members.Count + 1;
            if (got == members.Count || turn <= got || turn > members.Count + 1) throw new ActionError("invalid-argument");   // over, or a turn already taken
            member["joined"] = got + 1.0; member["turn"] = (double)turn;
            await a.Set(b + "items/" + id, member);
            members.Insert(turn - 1, new CircleMember(id, member));
            await SetTurns(a, b, members);
        }
        else await a.Set(b + "items/" + id, member);
        await TellItem(a, "added", id, name);
        return null;
    }

    /// <summary>Somebody added by mistake after the start, who has paid and received nothing, is taken out again.</summary>
    static async Task<object?> CircleRemove(Act a)
    {
        var (b, _, members) = await Circle(a, started: true);
        var m = members.FirstOrDefault(x => x.Id == a.Id("id")) ?? throw new ActionError("not-found", 404);
        if (m.Data["joined"] is null || m.AnyPaid || m.Got) throw new ActionError("circle-started", 409);
        if (members.Any(x => x.Paid(members.Count.ToString()))) throw new ActionError("circle-paid-ahead", 409);
        await a.Delete(b + "items/" + m.Id);
        await SetTurns(a, b, members.Where(x => x != m).ToList());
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

    /// <summary>The pot is handed over one turn after the other, once everybody has paid that round; only the latest one can be taken back.</summary>
    static async Task<object?> CirclePayout(Act a)
    {
        var (b, _, all) = await CircleAll(a, started: true);
        var members = all.Where(x => !x.Out).ToList();
        var m = members.FirstOrDefault(x => x.Id == a.Id("id")) ?? throw new ActionError("not-found", 404);
        bool given = a.Bool("given");
        if (m.Got == given) return null;
        var next = given ? members.First(x => !x.Got) : members.Last(x => x.Got);
        if (next.Id != m.Id) throw new ActionError("invalid-argument");
        if (given && !members.All(x => x.Paid((members.IndexOf(m) + 1).ToString()))) throw new ActionError("circle-not-all-paid", 409);
        if (!given && all.Any(x => x.Out && x.Owed(m.Id))) throw new ActionError("circle-someone-left", 409);
        await a.Merge(b + "items/" + m.Id, new JsonObject { ["gotAt"] = given ? Now() : Del() });
        if (given) await TellItem(a, "payout", m.Id, (string?)m.Data["name"] ?? "");
        return null;
    }

    /// <summary>Somebody drops out (on), or it was a mistake (on: false). The same plan as leavePlan in scripts/list-logic.js.</summary>
    static async Task<object?> CircleLeave(Act a)
    {
        var (b, _, all) = await CircleAll(a, started: true);
        var m = all.FirstOrDefault(x => x.Id == a.Id("id")) ?? throw new ActionError("not-found", 404);
        bool on = a.Bool("on");
        if (on == (m.Data["leftAt"] is not null)) return null;
        var members = all.Where(x => !x.Out).ToList(); int got = members.Count(x => x.Got);
        if (!on)
        {
            if (m.Out)
            {
                // only while nothing has moved since: no money given back, and no other pot handed over
                if (m.Data["back"] is JsonObject { Count: > 0 } || (int?)(double?)m.Data["leftGot"] != got) throw new ActionError("circle-someone-left", 409);
                var order = members.ToList(); order.Insert(Math.Clamp((int)((double?)m.Data["leftTurn"] ?? 0) - 1, got, members.Count), m);
                await SetTurns(a, b, order);
            }
            await a.Merge(b + "items/" + m.Id, new JsonObject { ["leftAt"] = Del(), ["leftTurn"] = Del(), ["leftGot"] = Del(), ["owed"] = Del() });
            return null;
        }
        if (m.Got) await a.Merge(b + "items/" + m.Id, new JsonObject { ["leftAt"] = Now() });
        else
        {
            var rest = members.Where(x => x.Id != m.Id).ToList(); var last = members.Count.ToString();
            if (rest.Count < CircleMin && rest.Any(x => !x.Got)) throw new ActionError("invalid-argument");   // one person is no circle
            var owed = new JsonObject(); var back = new JsonObject();
            for (int i = 0; i < got; i++) if (m.Paid((i + 1).ToString())) owed[members[i].Id] = 1;
            int inHand = Enumerable.Range(got + 1, members.Count - got).Count(r => m.Paid(r.ToString()));
            if (inHand > 0) owed["pot"] = inHand;
            // the last round goes: whoever paid it already, and owes the one leaving, has given that back with it
            foreach (var x in rest.Where(x => x.Paid(last)))
            {
                if (owed[x.Id] is null) throw new ActionError("circle-paid-ahead", 409);
                back[x.Id] = Now();
                await a.Merge(b + "items/" + x.Id, new JsonObject { ["pays"] = new JsonObject { [last] = Del() } });
            }
            await a.Merge(b + "items/" + m.Id, new JsonObject { ["leftAt"] = Now(), ["leftTurn"] = members.IndexOf(m) + 1, ["leftGot"] = got, ["owed"] = owed, ["back"] = back });
            await SetTurns(a, b, rest);
        }
        await TellItem(a, "left", m.Id, (string?)m.Data["name"] ?? "");
        return null;
    }

    /// <summary>Money given back to somebody who left before their turn, by one member or ("pot") from the money in hand.</summary>
    static async Task<object?> CircleRefund(Act a)
    {
        var (b, _, all) = await CircleAll(a, started: true);
        var m = all.FirstOrDefault(x => x.Id == a.Id("id")) ?? throw new ActionError("not-found", 404);
        var from = a.Id("from"); bool given = a.Bool("given");
        if (!m.Out || !m.Owed(from)) throw new ActionError("invalid-argument");
        await a.Merge(b + "items/" + m.Id, new JsonObject { ["back"] = new JsonObject { [from] = given ? Now() : Del() } });
        return null;
    }

    /// <summary>Somebody who left after receiving the pot pays every round they still owe at once.</summary>
    static async Task<object?> CirclePayRest(Act a)
    {
        var (b, list, members) = await Circle(a, started: true);
        var m = members.FirstOrDefault(x => x.Id == a.Id("id")) ?? throw new ActionError("not-found", 404);
        if (m.Data["leftAt"] is null) throw new ActionError("invalid-argument");
        var pays = new JsonObject();
        for (int r = 1; r <= members.Count; r++) if (!m.Paid(r.ToString())) pays[r.ToString()] = Now();
        if (pays.Count == 0) return null;
        int n = pays.Count;
        await a.Merge(b + "items/" + m.Id, new JsonObject { ["pays"] = pays });
        await TellItem(a, "ticked", m.Id, $"{(string?)m.Data["name"]} ({FormatAmount(((double?)list["each"] ?? 0) * n)})");
        return null;
    }

    /// <summary>Somebody new takes over a member's place: the same turn, payments and debts, under another name.</summary>
    static async Task<object?> CircleTakeover(Act a)
    {
        var (b, _, members) = await Circle(a, started: true);
        var m = members.FirstOrDefault(x => x.Id == a.Id("id")) ?? throw new ActionError("not-found", 404);
        var name = a.Text("name", 80, required: true);
        if (name == (string?)m.Data["name"] && m.Data["was"] is not null) return null;   // sent again after a lost answer: already done
        var patch = new JsonObject { ["name"] = name, ["was"] = (string?)m.Data["name"], ["note"] = "", ["leftAt"] = Del() };
        await SetCollectPerson(a, patch, isPatch: true);
        await a.Merge(b + "items/" + m.Id, patch);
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
