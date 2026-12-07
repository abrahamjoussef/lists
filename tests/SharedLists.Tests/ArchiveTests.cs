using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using SharedLists.Auth;
using Xunit;

namespace SharedLists.Tests;

/// <summary>v94: archiving a list, notebook or budget (list.archive) keeps everything but stops changes until it is restored.</summary>
public class ArchiveTests(AppFactory f) : IClassFixture<AppFactory>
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

    static Task<HttpResponseMessage> Act(Person p, string name, object args) => p.Http.PostAsJsonAsync("/api/act/" + name, args);
    static async Task Ok(Person p, string name, object args)
    {
        var res = await Act(p, name, args);
        Assert.True(res.IsSuccessStatusCode, await res.Content.ReadAsStringAsync());
    }
    static async Task<string?> Code(HttpResponseMessage res) => (string?)(await res.Content.ReadFromJsonAsync<JsonObject>())?["code"];

    static async Task<JsonObject?> Read(Person p, string path)
    {
        var res = await p.Http.GetAsync("/api/doc?path=" + Uri.EscapeDataString(path));
        res.EnsureSuccessStatusCode();
        return (await res.Content.ReadFromJsonAsync<JsonObject>())!["data"] as JsonObject;
    }

    [Fact]
    public async Task Archived_list_is_kept_read_only_and_comes_back_when_restored()
    {
        var ann = await Register("Ann"); var bob = await Register("Bob");
        await Ok(ann, "list.create", new { id = "trip", name = "Trip", emoji = "🧳", type = "packing" });
        await Ok(ann, "item.add", new { owner = ann.Uid, list = "trip", id = "i1", name = "Socks", qty = 1 });
        await Ok(ann, "share.add", new { email = bob.Email, role = "edit", list = "trip" });

        await Ok(ann, "list.archive", new { id = "trip", archived = true });
        var rec = (await Read(ann, $"ulists/{ann.Uid}/lists/trip"))!;
        Assert.True((bool)rec["archived"]!); Assert.True((long)rec["archivedAt"]! > 0); Assert.Equal("Ann", (string?)rec["archivedBy"]);
        // everything is still there, and Bob can still read it
        Assert.Equal("Socks", (string?)(await Read(bob, $"ulists/{ann.Uid}/lists/trip/items/i1"))!["name"]);
        Assert.Equal("edit", (string?)(await Read(bob, $"users/{bob.Uid}/sharedWithMe/{ann.Uid}"))!["lists"]!["trip"]);
        // nobody can change it while it is archived
        foreach (var p in new[] { ann, bob })
        {
            var res = await Act(p, "item.add", new { owner = ann.Uid, list = "trip", id = "i2" + p.Uid[..4], name = "Hat", qty = 1 });
            Assert.Equal(HttpStatusCode.Conflict, res.StatusCode); Assert.Equal("archived", await Code(res));
        }
        Assert.Equal("archived", await Code(await Act(bob, "item.tick", new { owner = ann.Uid, list = "trip", id = "i1", done = true, day = "2026-12-07" })));
        // Bob is told; only the owner can archive or restore
        var feed = (await Read(bob, $"users/{bob.Uid}/inbox/feed"))!["events"]!.AsArray();
        Assert.Equal("listArchived", (string?)feed[0]!["kind"]); Assert.Equal("Trip", (string?)feed[0]!["listName"]);
        Assert.False((await Act(bob, "list.archive", new { id = "trip", archived = false })).IsSuccessStatusCode);
        Assert.True((bool)(await Read(ann, $"ulists/{ann.Uid}/lists/trip"))!["archived"]!);

        await Ok(ann, "list.archive", new { id = "trip", archived = false });
        rec = (await Read(ann, $"ulists/{ann.Uid}/lists/trip"))!;
        Assert.Null(rec["archived"]); Assert.Null(rec["archivedAt"]); Assert.Equal("Trip", (string?)rec["name"]);
        await Ok(bob, "item.tick", new { owner = ann.Uid, list = "trip", id = "i1", done = true, day = "2026-12-07" });
        feed = (await Read(bob, $"users/{bob.Uid}/inbox/feed"))!["events"]!.AsArray();
        Assert.Equal("listRestored", (string?)feed[0]!["kind"]);
    }

    [Fact]
    public async Task Notebooks_can_be_archived_and_missing_lists_cannot()
    {
        var ann = await Register("Ann");
        // new accounts start without the main list (it is marked deleted), so there is nothing to archive
        Assert.Equal(HttpStatusCode.NotFound, (await Act(ann, "list.archive", new { id = "main", archived = true })).StatusCode);

        await Ok(ann, "list.create", new { id = "nb", name = "Ideas", type = "notes" });
        await Ok(ann, "note.create", new { owner = ann.Uid, list = "nb", id = "n1", title = "One", body = "x" });
        await Ok(ann, "list.archive", new { id = "nb", archived = true });
        Assert.Equal("archived", await Code(await Act(ann, "note.save", new { owner = ann.Uid, list = "nb", id = "n1", body = "y" })));
        // a deleted archived list goes for good
        await Ok(ann, "list.delete", new { id = "nb" });
        Assert.Null(await Read(ann, $"ulists/{ann.Uid}/lists/nb"));

        Assert.Equal(HttpStatusCode.NotFound, (await Act(ann, "list.archive", new { id = "nope", archived = true })).StatusCode);
    }
}
