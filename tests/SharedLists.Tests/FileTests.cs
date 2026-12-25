using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using SharedLists.Auth;
using SharedLists.Data;
using Xunit;

namespace SharedLists.Tests;

/// <summary>Attachments on a list (POST /api/file, /api/file/link, /api/file/open and file.remove in Actions/Actions.Files.cs).</summary>
public class FileTests(AppFactory f) : IClassFixture<AppFactory>
{
    record Person(string Uid, string Email, HttpClient Http);

    async Task<Person> Register(string name)
    {
        var email = $"fi{Guid.NewGuid():N}@example.com";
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
    /// <summary>Uploads a file; null when it was accepted, else the refusal's code.</summary>
    static async Task<string?> Add(Person p, string owner, string list, string id, string name, byte[] bytes, string? thumb = null)
    {
        using var form = new MultipartFormDataContent { { new StringContent(owner), "owner" }, { new StringContent(list), "list" }, { new StringContent(id), "id" } };
        if (thumb is not null) form.Add(new StringContent(thumb), "thumb");
        form.Add(new ByteArrayContent(bytes), "file", name);
        var res = await p.Http.PostAsync("/api/file", form);
        return res.IsSuccessStatusCode ? null : (string?)(await res.Content.ReadFromJsonAsync<JsonObject>())!["code"];
    }
    static async Task<JsonArray> Files(Person p, string owner, string list) =>
        (await p.Http.GetFromJsonAsync<JsonObject>("/api/doc?path=" + Uri.EscapeDataString($"ulists/{owner}/lists/{list}/meta/files")))!["data"]?["files"] as JsonArray ?? [];
    static Task<HttpResponseMessage> Link(Person p, string owner, string list, string id) =>
        p.Http.GetAsync("/api/file/link?path=" + Uri.EscapeDataString($"ulists/{owner}/lists/{list}/files/{id}"));
    static async Task<string> Url(Person p, string owner, string list, string id) =>
        "/" + (string)(await (await Link(p, owner, list, id)).Content.ReadFromJsonAsync<JsonObject>())!["url"]!;
    static byte[] Bytes(int size) { var b = new byte[size]; new Random(size).NextBytes(b); return b; }
    async Task<int> Kept(string owner, string list) => (await f.Services.GetRequiredService<IDocumentStore>().ScanAsync($"ulists/{owner}/lists/{list}/files/")).Count;

    [Fact]
    public async Task A_file_comes_back_whole_for_people_on_the_list_and_nobody_else()
    {
        var ann = await Register("Ann"); var bob = await Register("Bob"); var eve = await Register("Eve");
        await Ok(ann, "list.create", new { id = "l1", name = "Trip", emoji = "🧳", type = "packing" });
        await Ok(ann, "share.add", new { email = bob.Email, role = "view", list = "l1" });
        var big = Bytes(Actions.FilePart * 2 + 123);   // kept in three parts
        Assert.Null(await Add(ann, ann.Uid, "l1", "f1", "تذاكر الطيران.pdf", big));
        var it = Assert.Single(await Files(bob, ann.Uid, "l1"))!;
        Assert.Equal("تذاكر الطيران.pdf", (string?)it["name"]); Assert.Equal(big.Length, (int)it["size"]!); Assert.Equal("Ann", (string?)it["by"]);
        Assert.Equal(3, await Kept(ann.Uid, "l1"));

        // someone who may only look opens it, with no sign-in on the address itself
        var url = await Url(bob, ann.Uid, "l1", "f1");
        var res = await f.CreateClient().GetAsync(url);
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.Equal("application/pdf", res.Content.Headers.ContentType!.MediaType);
        Assert.Equal("inline", res.Content.Headers.ContentDisposition!.DispositionType);
        Assert.Equal("تذاكر الطيران.pdf", res.Content.Headers.ContentDisposition.FileNameStar);
        Assert.Equal(big, await res.Content.ReadAsByteArrayAsync());
        Assert.Equal("attachment", (await f.CreateClient().GetAsync(url + "&dl=1")).Content.Headers.ContentDisposition!.DispositionType);

        Assert.Equal(HttpStatusCode.Forbidden, (await Link(eve, ann.Uid, "l1", "f1")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await Link(ann, ann.Uid, "l1", "nope")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await f.CreateClient().GetAsync("/api/file/open?t=guess")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await f.CreateClient().PostAsync("/api/file", new MultipartFormDataContent())).StatusCode);
        Assert.Equal("permission-denied", await Add(bob, ann.Uid, "l1", "f2", "a.pdf", Bytes(10)));
        // taken off the list, Bob's address stops working
        await Ok(ann, "member.remove", new { uid = bob.Uid });
        Assert.Equal(HttpStatusCode.NotFound, (await f.CreateClient().GetAsync(url)).StatusCode);
    }

    [Fact]
    public async Task A_list_holds_three_files_and_removing_one_makes_room()
    {
        var ann = await Register("Ann");
        await Ok(ann, "list.create", new { id = "l1", name = "Trip", emoji = "🧳", type = "packing" });
        for (int i = 1; i <= Actions.FilesMax; i++) Assert.Null(await Add(ann, ann.Uid, "l1", "f" + i, $"{i}.pdf", Bytes(1000)));
        Assert.Equal(3, Actions.FilesMax);
        Assert.Equal("files-full", await Add(ann, ann.Uid, "l1", "f4", "4.pdf", Bytes(1000)));
        await Ok(ann, "file.remove", new { owner = ann.Uid, list = "l1", id = "f2" });
        Assert.Equal(["f1", "f3"], (await Files(ann, ann.Uid, "l1")).Select(x => (string)x!["id"]!).ToArray());
        Assert.Equal(2, await Kept(ann.Uid, "l1"));
        // four sent at the same moment: still never more than three, and nothing of the refused ones is left behind
        var codes = await Task.WhenAll(Enumerable.Range(5, 4).Select(i => Add(ann, ann.Uid, "l1", "f" + i, $"{i}.pdf", Bytes(1000))));
        Assert.Equal(1, codes.Count(c => c is null));
        Assert.Equal(3, (await Files(ann, ann.Uid, "l1")).Count);
        Assert.Equal(3, await Kept(ann.Uid, "l1"));
        await Ok(ann, "list.delete", new { id = "l1" });
        Assert.Equal(0, await Kept(ann.Uid, "l1"));
    }

    [Fact]
    public async Task Refuses_big_files_unsafe_kinds_and_lists_that_cant_change()
    {
        var ann = await Register("Ann");
        await Ok(ann, "list.create", new { id = "l1", name = "Trip", emoji = "🧳", type = "packing" });
        await Ok(ann, "list.create", new { id = "nb", name = "Ideas", emoji = "📒", type = "notes" });
        Assert.Equal("file-too-big", await Add(ann, ann.Uid, "l1", "f1", "a.pdf", Bytes(Actions.FileMax + 1)));
        foreach (var name in new[] { "page.html", "pic.svg", "run.exe", "noending", ".pdf", "a.pdf.html" })
            Assert.Equal("file-type", await Add(ann, ann.Uid, "l1", "f1", name, Bytes(100)));
        Assert.Equal("file-empty", await Add(ann, ann.Uid, "l1", "f1", "a.pdf", []));
        Assert.Equal("invalid-argument", await Add(ann, ann.Uid, "l1", "f1", "a.jpg", Bytes(100), thumb: "not a picture"));
        Assert.Equal("invalid-argument", await Add(ann, ann.Uid, "nb", "f1", "a.pdf", Bytes(100)));
        Assert.Equal(0, await Kept(ann.Uid, "l1"));
        Assert.Null(await Add(ann, ann.Uid, "l1", "f1", "a.docx", Bytes(Actions.FileMax)));   // exactly the limit
        // Word files are saved, never shown inside the app's address
        Assert.Equal("attachment", (await f.CreateClient().GetAsync(await Url(ann, ann.Uid, "l1", "f1"))).Content.Headers.ContentDisposition!.DispositionType);
        await Ok(ann, "list.archive", new { id = "l1", archived = true });
        Assert.Equal("archived", await Add(ann, ann.Uid, "l1", "f2", "b.pdf", Bytes(100)));
    }

    [Theory]
    [InlineData("C:\\fakepath\\Visa.PDF", "Visa.PDF")]
    [InlineData("../../etc/x.pdf", "x.pdf")]
    [InlineData("a\u202Efdp.exe", "afdp.exe")]
    [InlineData("nothing", "")]
    public void Names_are_kept_plain(string raw, string kept) => Assert.Equal(kept, Actions.FileName(raw));
}
