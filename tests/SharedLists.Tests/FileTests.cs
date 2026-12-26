using System.IO.Compression;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json.Nodes;
using Microsoft.Extensions.Configuration;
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
    /// <summary>Made-up content that starts the way a PDF does.</summary>
    static byte[] Bytes(int size) { var b = new byte[size]; new Random(size).NextBytes(b); "%PDF-1.7\n"u8.CopyTo(b); return b; }
    static byte[] Zip(params string[] names)
    {
        using var mem = new MemoryStream();
        using (var zip = new ZipArchive(mem, ZipArchiveMode.Create, leaveOpen: true)) foreach (var n in names) { using var w = new StreamWriter(zip.CreateEntry(n).Open()); w.Write("x"); }
        return mem.ToArray();
    }
    /// <summary>An older Office file with one named stream (its record sits in the second block of 512 bytes).</summary>
    static byte[] Ole(string stream)
    {
        var b = new byte[1536]; new byte[] { 0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1 }.CopyTo(b, 0);
        var n = Encoding.Unicode.GetBytes(stream + "\0"); n.CopyTo(b, 640); b[640 + 64] = (byte)n.Length; return b;
    }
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
        Assert.Equal("invalid-argument", await Add(ann, ann.Uid, "l1", "f1", "a.pdf", Bytes(100), thumb: "not a picture"));
        Assert.Equal("invalid-argument", await Add(ann, ann.Uid, "nb", "f1", "a.pdf", Bytes(100)));
        Assert.Equal(0, await Kept(ann.Uid, "l1"));
        Assert.Null(await Add(ann, ann.Uid, "l1", "f0", "a.pdf", Bytes(Actions.FileMax)));   // exactly the limit
        Assert.Null(await Add(ann, ann.Uid, "l1", "f1", "a.docx", Zip("[Content_Types].xml", "word/document.xml")));
        // Word files are saved, never shown inside the app's address
        Assert.Equal("attachment", (await f.CreateClient().GetAsync(await Url(ann, ann.Uid, "l1", "f1"))).Content.Headers.ContentDisposition!.DispositionType);
        await Ok(ann, "list.archive", new { id = "l1", archived = true });
        Assert.Equal("archived", await Add(ann, ann.Uid, "l1", "f2", "b.pdf", Bytes(100)));
    }

    [Fact]
    public void A_file_must_be_what_its_name_says()
    {
        static bool Is(string ext, params byte[] b) => FileContent.Matches(ext, b);
        byte[] program = [0x4D, 0x5A, 0x90, 0, 3, 0, 0, 0, 4, 0, 0, 0, 0xFF, 0xFF, 0, 0], page = "<html><script>alert(1)</script>"u8.ToArray(),
            jpg = [0xFF, 0xD8, 0xFF, 0xE0, 0, 16], png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0], zip = Zip("run.exe"),
            docx = Zip("[Content_Types].xml", "word/document.xml"), xlsx = Zip("[Content_Types].xml", "xl/workbook.xml"), pptx = Zip("[Content_Types].xml", "ppt/presentation.xml");
        foreach (var ext in Actions.FileTypes.Keys)
        {
            Assert.False(Is(ext, program), ext); Assert.False(Is(ext, zip), ext);
            if (ext is not ("txt" or "csv")) Assert.False(Is(ext, page), ext);
        }
        Assert.True(Is("pdf", "\r\n%PDF-1.4"u8.ToArray()));
        // a picture saved under another picture's ending still shows, so it is let in
        foreach (var ext in new[] { "jpg", "jpeg", "png", "gif", "webp", "heic" }) { Assert.True(Is(ext, jpg)); Assert.True(Is(ext, png)); Assert.False(Is(ext, docx)); }
        Assert.True(Is("gif", "GIF89a...."u8.ToArray())); Assert.True(Is("webp", "RIFF\0\0\0\0WEBPVP8 "u8.ToArray()));
        Assert.True(Is("heic", "\0\0\0\u0018ftypheic\0\0\0\0mif1heic"u8.ToArray()));
        Assert.True(Is("heic", "\0\0\0\u0018ftypmsf2\0\0\0\0mif1heic"u8.ToArray()));
        Assert.False(Is("heic", "\0\0\0\u0018ftypmp42\0\0\0\0mp42isom"u8.ToArray()));   // a video
        Assert.True(Is("docx", docx)); Assert.True(Is("xlsx", xlsx)); Assert.True(Is("pptx", pptx)); Assert.False(Is("docx", xlsx)); Assert.False(Is("xlsx", pptx));
        Assert.False(Is("docx", docx[..^30]));   // cut short
        Assert.True(Is("doc", Ole("WordDocument"))); Assert.True(Is("xls", Ole("Workbook"))); Assert.True(Is("xls", Ole("Book"))); Assert.True(Is("ppt", Ole("PowerPoint Document")));
        Assert.True(Is("docx", Ole("EncryptedPackage")));   // with a password
        Assert.False(Is("doc", Ole("Workbook"))); Assert.False(Is("doc", Ole("Property")));   // an installer is kept the same way
        Assert.True(Is("txt", Encoding.UTF8.GetBytes("حليب، خبز"))); Assert.True(Is("csv", 0xC8, 0xED, 0xD6, 0x2C, 0x31)); Assert.True(Is("txt", [0xFF, 0xFE, .. Encoding.Unicode.GetBytes("Milk حليب")]));
        Assert.False(Is("txt", [0xFF, 0xFE, .. program]));
    }

    [Fact]
    public async Task A_renamed_program_is_refused_and_leaves_nothing_behind()
    {
        var ann = await Register("Ann");
        await Ok(ann, "list.create", new { id = "l1", name = "Trip", emoji = "🧳", type = "packing" });
        Assert.Equal("file-content", await Add(ann, ann.Uid, "l1", "f1", "bill.pdf", [0x4D, 0x5A, 0x90, 0, 3, 0, 0, 0]));
        Assert.Empty(await Files(ann, ann.Uid, "l1")); Assert.Equal(0, await Kept(ann.Uid, "l1"));
    }

    [Fact]
    public async Task One_person_can_add_twenty_files_an_hour()
    {
        var ann = await Register("Ann"); var bob = await Register("Bob");
        foreach (var p in new[] { ann, bob }) await Ok(p, "list.create", new { id = "l1", name = "Trip", emoji = "🧳", type = "packing" });
        for (int i = 1; i <= 20; i++)
        {
            Assert.Equal("file-content", await Add(ann, ann.Uid, "l1", "bad", "a.pdf", new byte[10]));   // a refused file isn't counted
            Assert.Null(await Add(ann, ann.Uid, "l1", "f" + i, "a.pdf", Bytes(100)));
            await Ok(ann, "file.remove", new { owner = ann.Uid, list = "l1", id = "f" + i });   // deleting doesn't give it back
        }
        Assert.Equal("files-too-many", await Add(ann, ann.Uid, "l1", "f21", "a.pdf", Bytes(100)));
        Assert.Equal(0, await Kept(ann.Uid, "l1"));
        Assert.Null(await Add(bob, bob.Uid, "l1", "f1", "a.pdf", Bytes(100)));   // each person has their own count
    }

    [Fact]
    public void And_fifty_a_day()
    {
        using var limit = new UploadLimit(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Files:PerHour"] = "1000" }).Build());
        for (int i = 0; i < 50; i++) Assert.True(limit.Allow("ann"));
        Assert.False(limit.Allow("ann")); Assert.True(limit.Allow("bob"));
    }

    [Theory]
    [InlineData("C:\\fakepath\\Visa.PDF", "Visa.PDF")]
    [InlineData("../../etc/x.pdf", "x.pdf")]
    [InlineData("a\u202Efdp.exe", "afdp.exe")]
    [InlineData("nothing", "")]
    public void Names_are_kept_plain(string raw, string kept) => Assert.Equal(kept, Actions.FileName(raw));
}
