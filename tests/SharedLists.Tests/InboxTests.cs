using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using SharedLists.Auth;
using Xunit;

namespace SharedLists.Tests;

/// <summary>In-app notifications (server/Actions/Actions.Inbox.cs): users/{uid}/inbox/feed.</summary>
public class InboxTests(AppFactory f) : IClassFixture<AppFactory>
{
    record Person(string Uid, string Email, HttpClient Http);

    async Task<Person> Register(string name)
    {
        var email = $"p{Guid.NewGuid():N}@example.com";
        var http = f.CreateClient();
        var res = await http.PostAsJsonAsync("/api/auth/register", new { email, password = "secret1", name, termsVersion = Terms.Version });
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var body = (await res.Content.ReadFromJsonAsync<JsonObject>())!;
        http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", (string)body["token"]!);
        var p = new Person((string)body["user"]!["uid"]!, email, http);
        await Ok(p, "profile.ensure", new { });
        return p;
    }

    static async Task Ok(Person p, string name, object args)
    {
        var res = await p.Http.PostAsJsonAsync("/api/act/" + name, args);
        Assert.True(res.IsSuccessStatusCode, await res.Content.ReadAsStringAsync());
    }

    static async Task<List<JsonObject>> Inbox(Person p)
    {
        var res = await p.Http.GetAsync("/api/doc?path=" + Uri.EscapeDataString($"users/{p.Uid}/inbox/feed"));
        res.EnsureSuccessStatusCode();
        var data = (await res.Content.ReadFromJsonAsync<JsonObject>())!["data"] as JsonObject;
        return (data?["events"] as JsonArray ?? []).OfType<JsonObject>().ToList();
    }

    // Ann owns "Groceries" (l1) and shares it with Bob to edit
    async Task<(Person ann, Person bob)> Shared(string role = "edit", string type = "shopping")
    {
        var ann = await Register("Ann"); var bob = await Register("Bob");
        await Ok(ann, "list.create", new { id = "l1", name = "Groceries", emoji = "🛒", type });
        await Ok(ann, "share.add", new { email = bob.Email, role, list = "l1" });
        return (ann, bob);
    }

    [Fact]
    public async Task Sharing_a_list_tells_the_person_and_not_the_sharer()
    {
        var (ann, bob) = await Shared();
        var e = Assert.Single(await Inbox(bob));
        Assert.Equal("shared", (string?)e["kind"]); Assert.Equal("edit", (string?)e["role"]);
        Assert.Equal("Ann", (string?)e["by"]); Assert.Equal("Groceries", (string?)e["listName"]);
        Assert.Equal(ann.Uid, (string?)e["owner"]); Assert.Equal("l1", (string?)e["list"]);
        Assert.False((bool)e["read"]!); Assert.False((bool)e["notebook"]!);
        Assert.Empty(await Inbox(ann));
    }

    [Fact]
    public async Task Sharing_split_costs_says_split_costs_in_the_bell_and_on_the_phone()
    {
        var (_, bob) = await Shared("edit", "split");
        var e = Assert.Single(await Inbox(bob));
        Assert.True((bool)e["split"]!); Assert.True((bool)e["budget"]!);
        Assert.Equal("Ann shared the split costs 🛒 Groceries with you", Actions.PushText(e, false));
        Assert.Equal("Ann شارك معك تقسيم المصاريف 🛒 Groceries", Actions.PushText(e, true));
    }

    [Fact]
    public async Task Sharing_a_notebook_says_notebook_and_a_role_change_updates_the_unread_one()
    {
        var (ann, bob) = await Shared("view", "notes");
        Assert.True((bool)(await Inbox(bob))[0]["notebook"]!);
        await Ok(ann, "share.setAccess", new { uid = bob.Uid, list = "l1", role = "edit" });
        var e = Assert.Single(await Inbox(bob));
        Assert.Equal("edit", (string?)e["role"]);
        // read, then changed again: a new notification
        await Ok(bob, "inbox.read", new { all = true });
        await Ok(ann, "share.setAccess", new { uid = bob.Uid, list = "l1", role = (string?)null });
        var all = await Inbox(bob);
        Assert.Equal(2, all.Count);
        Assert.Equal("unshared", (string?)all[0]["kind"]);
        // setting the same role again says nothing
        await Ok(ann, "share.setAccess", new { uid = bob.Uid, list = "l1", role = (string?)null });
        Assert.Equal(2, (await Inbox(bob)).Count);
    }

    [Fact]
    public async Task Shared_then_unshared_before_it_was_seen_leaves_nothing()
    {
        var (ann, bob) = await Shared();
        await Ok(ann, "share.setAccess", new { uid = bob.Uid, list = "l1", role = (string?)null });
        Assert.Empty(await Inbox(bob));
    }

    [Fact]
    public async Task Items_added_in_a_row_are_one_notification_for_everyone_else()
    {
        var (ann, bob) = await Shared();
        await Ok(bob, "inbox.read", new { all = true });
        foreach (var (id, name) in new[] { ("i1", "Milk"), ("i2", "Eggs"), ("i3", "Bread") })
            await Ok(bob, "item.add", new { owner = ann.Uid, list = "l1", id, name, qty = 1, cat = "other" });
        var e = Assert.Single(await Inbox(ann));
        Assert.Equal("added", (string?)e["kind"]); Assert.Equal("Bob", (string?)e["by"]);
        Assert.Equal(3, (int)e["n"]!);
        Assert.Equal(["Milk", "Eggs", "Bread"], (e["names"] as JsonArray)!.Select(x => (string?)x));
        Assert.Single(await Inbox(bob));   // only the share notice: not his own items
    }

    [Fact]
    public async Task Ticking_tells_others_and_unticking_soon_after_takes_it_back()
    {
        var (ann, bob) = await Shared();
        await Ok(ann, "item.add", new { owner = ann.Uid, list = "l1", id = "i1", name = "Milk", qty = 1, cat = "other" });
        await Ok(bob, "inbox.read", new { all = true });
        await Ok(bob, "item.tick", new { owner = ann.Uid, list = "l1", id = "i1", done = true, day = "2026-12-01" });
        var e = Assert.Single(await Inbox(ann));
        Assert.Equal("ticked", (string?)e["kind"]);
        await Ok(bob, "item.tick", new { owner = ann.Uid, list = "l1", id = "i1", done = false, day = "2026-12-01" });
        Assert.Empty(await Inbox(ann));
    }

    [Fact]
    public async Task Notes_created_edited_and_deleted_are_told()
    {
        var (ann, bob) = await Shared("edit", "notes");
        await Ok(bob, "note.create", new { owner = ann.Uid, list = "l1", id = "n1", title = "Plan", body = "a" });
        await Ok(bob, "note.save", new { owner = ann.Uid, list = "l1", id = "n1", body = "ab" });
        var e = Assert.Single(await Inbox(ann));   // the edit straight after is part of "created"
        Assert.Equal("noteCreated", (string?)e["kind"]); Assert.Equal("n1", (string?)e["note"]);
        await Ok(ann, "inbox.read", new { ids = new[] { (string)e["id"]! } });
        await Ok(bob, "note.save", new { owner = ann.Uid, list = "l1", id = "n1", body = "abc" });
        await Ok(bob, "note.delete", new { owner = ann.Uid, list = "l1", id = "n1" });
        var all = await Inbox(ann);
        Assert.Equal(["noteDeleted", "noteEdited", "noteCreated"], all.Select(x => (string?)x["kind"]));
        Assert.Equal("Plan", (string?)all[0]["title"]);
        Assert.True((bool)all[2]["read"]!); Assert.False((bool)all[0]["read"]!);
    }

    [Fact]
    public async Task Deleting_a_shared_list_and_removing_a_person_are_told()
    {
        var (ann, bob) = await Shared();
        await Ok(bob, "inbox.read", new { all = true });
        await Ok(ann, "list.delete", new { id = "l1" });
        var e = (await Inbox(bob))[0];
        Assert.Equal("listDeleted", (string?)e["kind"]); Assert.Equal("Groceries", (string?)e["listName"]);
        await Ok(ann, "list.create", new { id = "l2", name = "Trip", type = "packing" });
        await Ok(ann, "share.setAccess", new { uid = bob.Uid, list = "l2", role = "view" });
        await Ok(ann, "member.remove", new { uid = bob.Uid });
        Assert.Equal("removed", (string?)(await Inbox(bob))[0]["kind"]);
    }

    [Fact]
    public async Task Invited_before_sign_up_is_told_when_the_invite_settles()
    {
        var ann = await Register("Ann");
        await Ok(ann, "list.create", new { id = "l1", name = "Groceries", type = "shopping" });
        var email = $"p{Guid.NewGuid():N}@example.com";
        await Ok(ann, "share.add", new { email, role = "view", list = "l1" });
        var http = f.CreateClient();
        var res = await http.PostAsJsonAsync("/api/auth/register", new { email, password = "secret1", name = "Cat", termsVersion = Terms.Version });
        var body = (await res.Content.ReadFromJsonAsync<JsonObject>())!;
        http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", (string)body["token"]!);
        var cat = new Person((string)body["user"]!["uid"]!, email, http);
        await Ok(cat, "profile.ensure", new { });
        await Ok(ann, "invites.settle", new { });
        var e = Assert.Single(await Inbox(cat));
        Assert.Equal("shared", (string?)e["kind"]); Assert.Equal("view", (string?)e["role"]);
    }

    [Fact]
    public async Task Only_you_can_read_your_notifications_and_clear_empties_them()
    {
        var (ann, bob) = await Shared();
        var res = await ann.Http.GetAsync("/api/doc?path=" + Uri.EscapeDataString($"users/{bob.Uid}/inbox/feed"));
        Assert.Equal(HttpStatusCode.Forbidden, res.StatusCode);
        await Ok(bob, "inbox.clear", new { });
        Assert.Empty(await Inbox(bob));
    }

    static async Task<JsonObject> Call(Person p, string name, object args)
    {
        var res = await p.Http.PostAsJsonAsync("/api/act/" + name, args);
        Assert.True(res.IsSuccessStatusCode, await res.Content.ReadAsStringAsync());
        return (await res.Content.ReadFromJsonAsync<JsonObject>()) ?? [];
    }
    static async Task<JsonObject?> Doc(Person p, string path)
    {
        var res = await p.Http.GetAsync("/api/doc?path=" + Uri.EscapeDataString(path));
        res.EnsureSuccessStatusCode();
        return (await res.Content.ReadFromJsonAsync<JsonObject>())!["data"] as JsonObject;
    }

    [Fact]
    public async Task Giving_an_item_to_someone_tells_them_and_only_list_editors_can_get_one()
    {
        var (ann, bob) = await Shared();
        var cara = await Register("Cara");
        await Ok(ann, "share.add", new { email = cara.Email, role = "view", list = "l1" });
        await Ok(ann, "inbox.clear", new { }); await Ok(bob, "inbox.clear", new { });
        // everyone on the list can see who can be given things: the owner and the editors, not viewers
        var people = (await Call(cara, "list.people", new { owner = ann.Uid, list = "l1" }))["result"]!["people"]!.AsArray();
        Assert.Equal([ann.Uid, bob.Uid], people.Select(x => (string?)x!["uid"]).ToArray());
        Assert.Equal("Bob", (string?)people[1]!["name"]);

        await Ok(ann, "item.add", new { owner = ann.Uid, list = "l1", id = "i1", name = "Milk", qty = 1 });
        await Ok(bob, "inbox.clear", new { });
        await Ok(ann, "item.assign", new { owner = ann.Uid, list = "l1", id = "i1", uid = bob.Uid });
        var it = (await Doc(bob, $"ulists/{ann.Uid}/lists/l1/items/i1"))!;
        Assert.Equal(bob.Uid, (string?)it["assignee"]); Assert.Equal("Bob", (string?)it["assigneeName"]);
        var e = Assert.Single(await Inbox(bob));
        Assert.Equal("assigned", (string?)e["kind"]); Assert.Equal("Milk", (string?)e["names"]![0]);

        // a viewer can't be given an item, and can't give one
        var res = await ann.Http.PostAsJsonAsync("/api/act/item.assign", new { owner = ann.Uid, list = "l1", id = "i1", uid = cara.Uid });
        Assert.Contains("not-a-member", await res.Content.ReadAsStringAsync());
        res = await cara.Http.PostAsJsonAsync("/api/act/item.assign", new { owner = ann.Uid, list = "l1", id = "i1", uid = cara.Uid });
        Assert.Equal(HttpStatusCode.Forbidden, res.StatusCode);

        // taking it for yourself tells nobody; null takes it off
        await Ok(bob, "item.assign", new { owner = ann.Uid, list = "l1", id = "i1", uid = bob.Uid });
        Assert.Empty(await Inbox(ann));
        await Ok(bob, "item.assign", new { owner = ann.Uid, list = "l1", id = "i1", uid = (string?)null });
        Assert.Null((await Doc(ann, $"ulists/{ann.Uid}/lists/l1/items/i1"))!["assignee"]);
    }
}
