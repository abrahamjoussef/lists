using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using SharedLists.Auth;
using Xunit;

namespace SharedLists.Tests;

/// <summary>Contacts (contact.add / contact.update in Actions.Contacts.cs) and their business cards (photo.add with a side).</summary>
public class ContactTests(AppFactory f) : IClassFixture<AppFactory>
{
    record Person(string Uid, string Email, HttpClient Http);

    async Task<Person> Register(string name)
    {
        var email = $"ct{Guid.NewGuid():N}@example.com";
        var http = f.CreateClient();
        var res = await http.PostAsJsonAsync("/api/auth/register", new { email, password = "secret1", name, termsVersion = Terms.Version });
        var body = (await res.Content.ReadFromJsonAsync<JsonObject>())!;
        http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", (string)body["token"]!);
        var p = new Person((string)body["user"]!["uid"]!, email, http);
        await Ok(p, "profile.ensure", new { });
        return p;
    }
    static async Task Ok(Person p, string name, object args)
    {
        var res = await p.Http.PostAsJsonAsync("/api/act/" + name, args);
        Assert.True(res.IsSuccessStatusCode, $"{name}: {(int)res.StatusCode} {await res.Content.ReadAsStringAsync()}");
    }
    static async Task<string?> Code(Person p, string name, object args) =>
        (string?)(await (await p.Http.PostAsJsonAsync("/api/act/" + name, args)).Content.ReadFromJsonAsync<JsonObject>())!["code"];
    static async Task<JsonObject?> Doc(Person p, string path) =>
        (await p.Http.GetFromJsonAsync<JsonObject>("/api/doc?path=" + Uri.EscapeDataString(path)))!["data"] as JsonObject;
    static string Jpeg(int size) { var b = new byte[size]; Array.Fill(b, (byte)7); b[0] = 0xFF; b[1] = 0xD8; b[2] = 0xFF; return Convert.ToBase64String(b); }
    static async Task<HttpStatusCode> Photo(Person p, string owner, string id) =>
        (await p.Http.GetAsync("/api/photo?path=" + Uri.EscapeDataString($"ulists/{owner}/lists/c1/photos/{id}"))).StatusCode;

    [Fact]
    public async Task Labels_are_cleaned_and_can_all_be_taken_off()
    {
        var ann = await Register("Ann");
        await Ok(ann, "list.create", new { id = "c1", name = "Contacts", emoji = "📇", type = "contacts" });
        await Ok(ann, "contact.add", new { owner = ann.Uid, list = "c1", id = "p1", name = "Omar", labels = new[] { " Gold  market ", "GOLD market", "", "Work" } });
        await Ok(ann, "contact.add", new { owner = ann.Uid, list = "c1", id = "p2", name = "Layla" });
        async Task<string?> Labels(string id) => (await Doc(ann, $"ulists/{ann.Uid}/lists/c1/items/{id}"))!["labels"] is JsonArray a ? string.Join("|", a.Select(x => (string?)x)) : null;
        Assert.Equal("Gold market|Work", await Labels("p1")); Assert.Null(await Labels("p2"));
        await Ok(ann, "contact.update", new { owner = ann.Uid, list = "c1", id = "p1", phone = "1" }); Assert.Equal("Gold market|Work", await Labels("p1"));
        await Ok(ann, "contact.update", new { owner = ann.Uid, list = "c1", id = "p1", labels = Array.Empty<string>() }); Assert.Equal("", await Labels("p1"));
        await Ok(ann, "contact.update", new { owner = ann.Uid, list = "c1", id = "p1", labels = Enumerable.Range(0, 20).Select(i => "L" + i) }); Assert.Equal(10, (await Labels("p1"))!.Split('|').Length);
        Assert.Equal("invalid-argument", await Code(ann, "contact.update", new { owner = ann.Uid, list = "c1", id = "p1", labels = "Work" }));
        Assert.Equal("invalid-argument", await Code(ann, "contact.update", new { owner = ann.Uid, list = "c1", id = "p1", labels = new object[] { 5 } }));
    }

    [Fact]
    public async Task A_contact_keeps_its_details_and_only_editors_change_them()
    {
        var ann = await Register("Ann"); var bob = await Register("Bob"); var eve = await Register("Eve");
        await Ok(ann, "list.create", new { id = "c1", name = "Work", emoji = "📇", type = "contacts" });
        await Ok(ann, "share.add", new { email = bob.Email, role = "view", list = "c1" });
        await Ok(ann, "contact.add", new { owner = ann.Uid, list = "c1", id = "p1", name = "Omar Haddad", job = "Sales manager", company = "Najd Trading", phone = "+966 55 000 0101", email = "omar@example.com" });
        var path = $"ulists/{ann.Uid}/lists/c1/items/p1";
        var c = (await Doc(bob, path))!;
        Assert.Equal("Sales manager", (string?)c["job"]); Assert.Equal("+966 55 000 0101", (string?)c["phone"]); Assert.Null(c["web"]);
        // an empty value takes a detail away; the others stay
        await Ok(ann, "contact.update", new { owner = ann.Uid, list = "c1", id = "p1", job = "", web = "example.com" });
        c = (await Doc(ann, path))!;
        Assert.Null(c["job"]); Assert.Equal("example.com", (string?)c["web"]); Assert.Equal("Najd Trading", (string?)c["company"]);
        foreach (var other in new[] { bob, eve })
        {
            Assert.Equal("permission-denied", await Code(other, "contact.add", new { owner = ann.Uid, list = "c1", id = "p2", name = "X" }));
            Assert.Equal("permission-denied", await Code(other, "contact.update", new { owner = ann.Uid, list = "c1", id = "p1", name = "X" }));
        }
        Assert.Equal("invalid-argument", await Code(ann, "contact.add", new { owner = ann.Uid, list = "c1", id = "p2", name = " " }));
        Assert.Equal("invalid-argument", await Code(ann, "contact.update", new { owner = ann.Uid, list = "c1", id = "p1", name = "" }));
        Assert.Equal("invalid-argument", await Code(ann, "contact.update", new { owner = ann.Uid, list = "c1", id = "p1" }));
        Assert.Equal("not-found", await Code(ann, "contact.update", new { owner = ann.Uid, list = "c1", id = "nope", name = "X" }));
        Assert.Equal("already-exists", await Code(ann, "contact.add", new { owner = ann.Uid, list = "c1", id = "p1", name = "X" }));
        // contacts live only in lists of that kind, and such a list never turns into another kind
        await Ok(ann, "list.create", new { id = "s1", name = "Shop", emoji = "🛒", type = "shopping" });
        Assert.Equal("invalid-argument", await Code(ann, "contact.add", new { owner = ann.Uid, list = "s1", id = "p1", name = "X" }));
        Assert.Equal("invalid-argument", await Code(ann, "list.update", new { owner = ann.Uid, list = "c1", id = "c1", name = "Work", emoji = "📇", type = "shopping" }));
    }

    [Fact]
    public async Task A_business_card_has_a_front_and_a_back_each_replaced_and_removed_on_its_own()
    {
        var ann = await Register("Ann");
        await Ok(ann, "list.create", new { id = "c1", name = "Work", emoji = "📇", type = "contacts" });
        await Ok(ann, "contact.add", new { owner = ann.Uid, list = "c1", id = "p1", name = "Omar" });
        Task Add(string id, string side) => Ok(ann, "photo.add", new { owner = ann.Uid, list = "c1", id, item = "p1", side, data = Jpeg(5000), thumb = Jpeg(500) });
        await Add("f1", "front"); await Add("b1", "back");
        var path = $"ulists/{ann.Uid}/lists/c1/items/p1";
        var c = (await Doc(ann, path))!;
        Assert.Equal("f1", (string?)c["photo"]!["id"]); Assert.Equal("b1", (string?)c["photoBack"]!["id"]);
        await Add("b2", "back");   // replaces the back only
        Assert.Equal(HttpStatusCode.NotFound, await Photo(ann, ann.Uid, "b1")); Assert.Equal(HttpStatusCode.OK, await Photo(ann, ann.Uid, "f1"));
        await Ok(ann, "photo.remove", new { owner = ann.Uid, list = "c1", id = "f1", item = "p1" });
        c = (await Doc(ann, path))!;
        Assert.Null(c["photo"]); Assert.Equal("b2", (string?)c["photoBack"]!["id"]);
        Assert.Equal("invalid-argument", await Code(ann, "photo.add", new { owner = ann.Uid, list = "c1", id = "x1", item = "p1", side = "top", data = Jpeg(5000), thumb = Jpeg(500) }));
        await Add("f2", "front");
        // deleting the contact deletes both photos
        await Ok(ann, "items.remove", new { owner = ann.Uid, list = "c1", ids = new[] { "p1" } });
        Assert.Equal(HttpStatusCode.NotFound, await Photo(ann, ann.Uid, "f2")); Assert.Equal(HttpStatusCode.NotFound, await Photo(ann, ann.Uid, "b2"));
        // other kinds have no back
        await Ok(ann, "list.create", new { id = "s1", name = "Shop", emoji = "🛒", type = "shopping" });
        await Ok(ann, "item.add", new { owner = ann.Uid, list = "s1", id = "i1", name = "Milk", qty = 1 });
        Assert.Equal("invalid-argument", await Code(ann, "photo.add", new { owner = ann.Uid, list = "s1", id = "x2", item = "i1", side = "back", data = Jpeg(5000), thumb = Jpeg(500) }));
    }
}
