using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using SharedLists.Auth;
using Xunit;

namespace SharedLists.Tests;

/// <summary>Photos on items and notes (photo.add / photo.remove in Actions.cs, GET /api/photo in Photos/PhotoApi.cs).</summary>
public class PhotoTests(AppFactory f) : IClassFixture<AppFactory>
{
    record Person(string Uid, string Email, HttpClient Http);

    async Task<Person> Register(string name)
    {
        var email = $"ph{Guid.NewGuid():N}@example.com";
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
    static async Task<JsonObject?> Doc(Person p, string path)
    {
        var r = await p.Http.GetFromJsonAsync<JsonObject>("/api/doc?path=" + Uri.EscapeDataString(path));
        return r!["data"] as JsonObject;
    }
    // a small but real-looking JPEG: the start-of-image marker and some bytes
    static string Jpeg(int size, byte fill = 7) { var b = new byte[size]; Array.Fill(b, fill); b[0] = 0xFF; b[1] = 0xD8; b[2] = 0xFF; return Convert.ToBase64String(b); }

    [Fact]
    public async Task An_item_has_one_photo_people_on_the_list_can_see_it_and_others_cant()
    {
        var ann = await Register("Ann"); var bob = await Register("Bob"); var eve = await Register("Eve");
        await Ok(ann, "list.create", new { id = "l1", name = "Shop", emoji = "🛒", type = "shopping" });
        await Ok(ann, "share.add", new { email = bob.Email, role = "view", list = "l1" });
        await Ok(ann, "item.add", new { owner = ann.Uid, list = "l1", id = "i1", name = "Cheese", qty = 1 });
        await Ok(ann, "photo.add", new { owner = ann.Uid, list = "l1", id = "ph1", item = "i1", data = Jpeg(5000), thumb = Jpeg(500) });
        var it = await Doc(ann, $"ulists/{ann.Uid}/lists/l1/items/i1");
        Assert.Equal("ph1", (string?)it!["photo"]!["id"]); Assert.Equal(Jpeg(500), (string?)it["photo"]!["thumb"]);
        var path = Uri.EscapeDataString($"ulists/{ann.Uid}/lists/l1/photos/ph1");
        var got = await bob.Http.GetAsync("/api/photo?path=" + path);   // view-only people see it
        Assert.Equal(HttpStatusCode.OK, got.StatusCode);
        Assert.Equal("image/jpeg", got.Content.Headers.ContentType!.MediaType);
        Assert.Equal(5000, (await got.Content.ReadAsByteArrayAsync()).Length);
        Assert.Equal(HttpStatusCode.Forbidden, (await eve.Http.GetAsync("/api/photo?path=" + path)).StatusCode);
        Assert.Equal("permission-denied", await Code(bob, "photo.add", new { owner = ann.Uid, list = "l1", id = "ph9", item = "i1", data = Jpeg(5000), thumb = Jpeg(500) }));
        // not a JPEG, or too big: refused
        Assert.Equal("invalid-argument", await Code(ann, "photo.add", new { owner = ann.Uid, list = "l1", id = "ph2", item = "i1", data = Convert.ToBase64String(new byte[5000]), thumb = Jpeg(500) }));
        Assert.Equal("invalid-argument", await Code(ann, "photo.add", new { owner = ann.Uid, list = "l1", id = "ph2", item = "i1", data = Jpeg(Actions.PhotoMax + 1), thumb = Jpeg(500) }));
        // a new photo replaces the old one
        await Ok(ann, "photo.add", new { owner = ann.Uid, list = "l1", id = "ph2", item = "i1", data = Jpeg(6000, 9), thumb = Jpeg(500) });
        Assert.Equal(HttpStatusCode.NotFound, (await ann.Http.GetAsync("/api/photo?path=" + path)).StatusCode);
        // removing the item removes its photo
        await Ok(ann, "items.remove", new { owner = ann.Uid, list = "l1", ids = new[] { "i1" } });
        Assert.Equal(HttpStatusCode.NotFound, (await ann.Http.GetAsync("/api/photo?path=" + Uri.EscapeDataString($"ulists/{ann.Uid}/lists/l1/photos/ph2"))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await ann.Http.GetAsync("/api/photo?path=" + Uri.EscapeDataString($"users/{ann.Uid}"))).StatusCode);
    }

    [Fact]
    public async Task A_note_keeps_up_to_six_photos_and_each_can_be_removed()
    {
        var ann = await Register("Ann");
        await Ok(ann, "list.create", new { id = "nb", name = "Ideas", emoji = "📒", type = "notes" });
        await Ok(ann, "note.create", new { owner = ann.Uid, list = "nb", id = "n1", title = "Garden", body = "plants" });
        for (int i = 1; i <= 6; i++) await Ok(ann, "photo.add", new { owner = ann.Uid, list = "nb", id = "p" + i, note = "n1", data = Jpeg(3000), thumb = Jpeg(400) });
        Assert.Equal("resource-exhausted", await Code(ann, "photo.add", new { owner = ann.Uid, list = "nb", id = "p7", note = "n1", data = Jpeg(3000), thumb = Jpeg(400) }));
        await Ok(ann, "photo.remove", new { owner = ann.Uid, list = "nb", id = "p2", note = "n1" });
        var n = await Doc(ann, $"ulists/{ann.Uid}/lists/nb/notes/n1");
        Assert.Equal(["p1", "p3", "p4", "p5", "p6"], ((JsonArray)n!["photos"]!).Select(x => (string)x!["id"]!).ToArray());
        Assert.Equal("plants", (string?)n["body"]);
        await Ok(ann, "note.delete", new { owner = ann.Uid, list = "nb", id = "n1" });
        Assert.Equal(HttpStatusCode.NotFound, (await ann.Http.GetAsync("/api/photo?path=" + Uri.EscapeDataString($"ulists/{ann.Uid}/lists/nb/photos/p1"))).StatusCode);
    }
}
