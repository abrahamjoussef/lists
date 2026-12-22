using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using SharedLists.Auth;
using SharedLists.Data;
using SharedLists.Texts;
using Xunit;

namespace SharedLists.Tests;

/// <summary>Every English and Arabic text comes from the database (Texts/TextStore.cs) and admins can change it.</summary>
public class TextsTests(AppFactory f) : IClassFixture<AppFactory>
{
    async Task<HttpClient> SignIn(string email, string name = "Sam")
    {
        var http = f.CreateClient();
        var res = await http.PostAsJsonAsync("/api/auth/register", new { email, password = "secret1", name, termsVersion = Terms.Version });
        if (res.StatusCode != HttpStatusCode.OK) res = await http.PostAsJsonAsync("/api/auth/signin", new { email, password = "secret1" });
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var body = (await res.Content.ReadFromJsonAsync<JsonObject>())!;
        http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", (string)body["token"]!);
        return http;
    }

    static async Task<JsonObject> Ok(Task<HttpResponseMessage> call)
    {
        var res = await call;
        var body = await res.Content.ReadAsStringAsync();
        Assert.True(res.IsSuccessStatusCode, body);
        return JsonNode.Parse(body is "" ? "{}" : body)!.AsObject();
    }

    static JsonObject PageTexts(string html)
    {
        const string open = "<script type=\"application/json\" id=\"texts\">";
        int a = html.IndexOf(open) + open.Length, b = html.IndexOf("</script>", a);
        return JsonNode.Parse(html[a..b])!.AsObject();
    }

    [Theory]
    [InlineData("/", "app", "tabTick", "Shop", "التسوق")]
    [InlineData("/new-password/", "app", "newPassTitle", "Choose a new password", "اختر كلمة مرور جديدة")]
    [InlineData("/admin/", "admin", "tOverview", "Overview", "نظرة عامة")]
    [InlineData("/about/", "site", "navFaq", "FAQ", "الأسئلة")]
    [InlineData("/terms/", "terms", "privacyTitle", "Privacy note", "ملاحظة الخصوصية")]
    public async Task Pages_carry_their_texts_from_the_database(string path, string page, string key, string en, string ar)
    {
        var res = await f.CreateClient().GetAsync(path);
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.Equal("no-cache", res.Headers.CacheControl?.ToString());
        var html = await res.Content.ReadAsStringAsync();
        var texts = PageTexts(html);
        Assert.Equal(en, (string)texts["en"]![key]!);
        Assert.Equal(ar, (string)texts["ar"]![key]!);
        Assert.Equal(TextCatalog.Seed.Page(page).Count, texts["en"]!.AsObject().Count);
        // the English is already in the page, before any script runs
        Assert.Matches("data-(i|i-html|i18n|t)=\"" + key + "\"[^>]*>" + System.Text.RegularExpressions.Regex.Escape(System.Net.WebUtility.HtmlEncode(en)) + "<", html);

        // the browser's copy is still good: 304
        var again = new HttpRequestMessage(HttpMethod.Get, path);
        again.Headers.IfNoneMatch.Add(res.Headers.ETag!);
        Assert.Equal(HttpStatusCode.NotModified, (await f.CreateClient().SendAsync(again)).StatusCode);
    }

    [Fact]
    public async Task Texts_cannot_be_read_as_documents()
    {
        var http = await SignIn($"t{Guid.NewGuid():N}@example.com");
        Assert.Equal(HttpStatusCode.Forbidden, (await http.GetAsync("/api/doc?path=texts/app")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await http.GetAsync("/api/doc?path=admins/all")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await http.GetAsync("/api/admin/texts")).StatusCode);
    }

    [Fact]
    public async Task An_admin_changes_a_text_and_the_page_shows_it_then_puts_it_back()
    {
        var boss = await SignIn(AdminTests.Boss, "Boss");
        var all = await Ok(boss.GetAsync("/api/admin/texts"));
        var site = all["pages"]!.AsArray().Single(p => (string)p!["page"]! == "site")!;
        var faq = site["texts"]!.AsArray().Single(e => (string)e!["key"]! == "faqTitle")!;
        Assert.Equal((string)faq["defaultEn"]!, (string)faq["en"]!);

        var before = await f.CreateClient().GetAsync("/about/");
        var saved = await Ok(boss.PostAsJsonAsync("/api/admin/texts", new { page = "site", key = "faqTitle", en = "Questions & answers", ar = "سؤال وجواب" }));
        Assert.Equal("Questions & answers", (string)saved["en"]!);
        Assert.Equal(AdminTests.Boss, (string)saved["by"]!);

        var after = await f.CreateClient().GetAsync("/about/");
        Assert.NotEqual(before.Headers.ETag, after.Headers.ETag);
        var html = await after.Content.ReadAsStringAsync();
        Assert.Contains(">Questions &amp; answers<", html);
        Assert.Equal("سؤال وجواب", (string)PageTexts(html)["ar"]!["faqTitle"]!);

        var log = await Ok(boss.GetAsync("/api/admin/log"));
        Assert.Contains(log["entries"]!.AsArray(), e => (string)e!["action"]! == "text" && (string)e["detail"]! == "site · faqTitle");

        // an empty Arabic text shows the English
        await Ok(boss.PostAsJsonAsync("/api/admin/texts", new { page = "site", key = "faqTitle", en = "FAQ", ar = "" }));
        Assert.Equal("FAQ", (string)PageTexts(await f.CreateClient().GetStringAsync("/about/"))["ar"]!["faqTitle"]!);

        // back to the original
        await Ok(boss.PostAsJsonAsync("/api/admin/texts", new { page = "site", key = "faqTitle", en = (string)faq["defaultEn"]!, ar = (string)faq["defaultAr"]! }));
        Assert.Equal(before.Headers.ETag, (await f.CreateClient().GetAsync("/about/")).Headers.ETag);
    }

    [Theory]
    [InlineData("app", "hi", "Hello!", "مرحبًا {name}", "placeholders")]          // {name} dropped from the English
    [InlineData("app", "hi", "Hi {name} {extra}", "مرحبًا {name}", "placeholders")]
    [InlineData("app", "docTitle", "", "تيك وايز", "invalid-argument")]
    [InlineData("app", "docTitle", "<img src=x onerror=alert(1)>", "", "html")]
    [InlineData("site", "pv5", "<a href=\"javascript:alert(1)\">Terms</a>", "", "html")]
    [InlineData("app", "no-such-key", "x", "x", "not-found")]
    [InlineData("nope", "docTitle", "x", "x", "not-found")]
    public async Task Changes_that_would_break_a_page_are_refused(string page, string key, string en, string ar, string code)
    {
        var boss = await SignIn(AdminTests.Boss, "Boss");
        var res = await boss.PostAsJsonAsync("/api/admin/texts", new { page, key, en, ar });
        Assert.False(res.IsSuccessStatusCode);
        Assert.Equal(code, (string?)(await res.Content.ReadFromJsonAsync<JsonObject>())!["code"]);
    }

    [Fact]
    public void Simple_formatting_and_links_are_allowed()
    {
        Assert.True(TextStore.SafeHtml("Read the <a href=\"../terms/\">terms</a> and <b>bold</b>, <em>this</em><br>and <span class=\"contact\"></span>."));
        Assert.False(TextStore.SafeHtml("<script>alert(1)</script>"));
        Assert.False(TextStore.SafeHtml("<a href=\"x\" onclick=\"alert(1)\">x</a>"));
        Assert.False(TextStore.SafeHtml("<b onmouseover=x>"));
    }

    [Fact]
    public async Task Start_up_adds_new_texts_follows_the_seed_where_unchanged_and_keeps_admin_edits()
    {
        var store = new InMemoryDocumentStore();
        var seed = TextCatalog.Seed.Page("app");
        string k1 = seed[0].Key, k2 = seed[1].Key;
        await store.MutateAsync("texts/app", _ => Task.FromResult<JsonObject?>(new JsonObject
        {
            ["keys"] = new JsonObject
            {
                // edited by an admin: stays
                [k1] = new JsonObject { ["en"] = "Edited", ["ar"] = "معدّل", ["defaultEn"] = "Old", ["defaultAr"] = "قديم", ["at"] = 1, ["by"] = "a@b.c" },
                // never edited, and the seed has new wording: follows the seed
                [k2] = new JsonObject { ["en"] = "Old", ["ar"] = "قديم", ["defaultEn"] = "Old", ["defaultAr"] = "قديم" },
                // no longer used: dropped
                ["gone"] = new JsonObject { ["en"] = "x", ["ar"] = "x", ["defaultEn"] = "x", ["defaultAr"] = "x" },
            },
        }));
        var texts = new TextStore(store, NullLogger<TextStore>.Instance);
        await texts.StartAsync(default);
        await texts.ReadyAsync();
        var c = texts.Current;
        Assert.Equal(("Edited", "معدّل", seed[0].En), (c.Find("app", k1)!.En, c.Find("app", k1)!.Ar, c.Find("app", k1)!.DefaultEn));
        Assert.Equal((seed[1].En, seed[1].Ar), (c.Find("app", k2)!.En, c.Find("app", k2)!.Ar));
        Assert.Null(c.Find("app", "gone"));
        Assert.Equal(seed.Count, c.Page("app").Count);
        foreach (var page in TextStore.Pages) Assert.NotNull(await store.GetAsync("texts/" + page));
        Assert.Equal(seed.Select(e => e.Key), c.Page("app").Select(e => e.Key));   // in the seed's order
    }

    [Fact]
    public void The_help_topics_come_from_the_help_texts()
    {
        var topics = TextCatalog.Seed.HelpTopics;
        Assert.True(topics.Length >= 20);
        var share = topics.Single(t => t.Id == "share");
        Assert.Equal(TextCatalog.Seed.Find("help", "share.q")!.En, share.QEn);
        Assert.Equal(TextCatalog.Seed.Find("help", "share.a")!.Ar, share.AAr);
        Assert.Contains("share", share.Keys);
        Assert.Contains(share.Keys, k => k.Any(ch => ch >= '؀' && ch <= 'ۿ'));
    }

    [Fact]
    public void Every_text_has_english_and_arabic_and_only_simple_formatting()
    {
        foreach (var page in TextStore.Pages)
            foreach (var e in TextCatalog.Seed.Page(page))
            {
                Assert.False(string.IsNullOrWhiteSpace(e.En), page + " " + e.Key);
                Assert.False(string.IsNullOrWhiteSpace(e.Ar), page + " " + e.Key);
                Assert.True(TextStore.SafeHtml(e.En) && TextStore.SafeHtml(e.Ar), page + " " + e.Key);
            }
    }
}

/// <summary>Admins are kept in the database; super admins (from Admin:Emails at first) add and remove the others.</summary>
public class AdminListTests(AppFactory f) : IClassFixture<AppFactory>
{
    async Task<HttpClient> SignIn(string email, string name = "Sam")
    {
        var http = f.CreateClient();
        var res = await http.PostAsJsonAsync("/api/auth/register", new { email, password = "secret1", name, termsVersion = Terms.Version });
        if (res.StatusCode != HttpStatusCode.OK) res = await http.PostAsJsonAsync("/api/auth/signin", new { email, password = "secret1" });
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var body = (await res.Content.ReadFromJsonAsync<JsonObject>())!;
        http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", (string)body["token"]!);
        return http;
    }

    static async Task<string?> Code(HttpResponseMessage res) => (string?)(await res.Content.ReadFromJsonAsync<JsonObject>())?["code"];

    [Fact]
    public async Task A_super_admin_adds_an_admin_who_can_then_open_the_admin_page_and_removes_them()
    {
        var boss = await SignIn(AdminTests.Boss, "Boss");
        var email = $"helper{Guid.NewGuid():N}@example.com";
        var helper = await SignIn(email, "Helper");
        Assert.Equal(HttpStatusCode.Forbidden, (await helper.GetAsync("/api/admin/stats")).StatusCode);

        var list = JsonNode.Parse(await boss.GetStringAsync("/api/admin/admins"))!;
        Assert.True((bool)list["canManage"]!);
        Assert.Contains(list["admins"]!.AsArray(), a => (string)a!["email"]! == AdminTests.Boss && (bool)a["super"]!);

        Assert.True((await boss.PostAsJsonAsync("/api/admin/admins", new { email = email.ToUpperInvariant() })).IsSuccessStatusCode);
        Assert.Equal("already-admin", await Code(await boss.PostAsJsonAsync("/api/admin/admins", new { email })));
        Assert.Equal("invalid-email", await Code(await boss.PostAsJsonAsync("/api/admin/admins", new { email = "not an email" })));

        // the new admin is kept in the database and can use the admin page
        var doc = await f.Services.GetRequiredService<IDocumentStore>().GetAsync(Admins.DocPath);
        Assert.NotNull(doc!["admins"]![email]);
        Assert.Equal(HttpStatusCode.OK, (await helper.GetAsync("/api/admin/stats")).StatusCode);
        Assert.True((bool)JsonNode.Parse(await helper.GetStringAsync("/api/auth/me"))!["admin"]!);
        var row = JsonNode.Parse(await boss.GetStringAsync("/api/admin/admins"))!["admins"]!.AsArray().Single(a => (string)a!["email"]! == email)!;
        Assert.False((bool)row["super"]!);
        Assert.Equal("Helper", (string)row["name"]!);
        Assert.Equal(AdminTests.Boss, (string)row["by"]!);

        // an ordinary admin can't change the admins, and nobody can remove a super admin
        Assert.False((bool)JsonNode.Parse(await helper.GetStringAsync("/api/admin/admins"))!["canManage"]!);
        Assert.Equal("super-admin-only", await Code(await helper.PostAsJsonAsync("/api/admin/admins", new { email = "x@example.com" })));
        Assert.Equal("super-admin-only", await Code(await helper.PostAsJsonAsync("/api/admin/admins/remove", new { email })));
        Assert.Equal("admin-protected", await Code(await boss.PostAsJsonAsync("/api/admin/admins/remove", new { email = AdminTests.Boss })));

        Assert.True((await boss.PostAsJsonAsync("/api/admin/admins/remove", new { email })).IsSuccessStatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await helper.GetAsync("/api/admin/stats")).StatusCode);

        var log = JsonNode.Parse(await boss.GetStringAsync("/api/admin/log"))!["entries"]!.AsArray();
        Assert.Contains(log, e => (string)e!["action"]! == "admin.add" && (string)e["email"]! == email);
        Assert.Contains(log, e => (string)e!["action"]! == "admin.remove" && (string)e["email"]! == email);
    }

    [Fact]
    public async Task The_first_start_stores_the_setting_emails_as_super_admins()
    {
        var doc = await f.Services.GetRequiredService<IDocumentStore>().GetAsync(Admins.DocPath);
        for (int i = 0; doc is null && i < 50; i++) { await Task.Delay(50); doc = await f.Services.GetRequiredService<IDocumentStore>().GetAsync(Admins.DocPath); }
        var super = doc!["super"]!.AsArray().Select(n => (string)n!).ToList();
        Assert.Contains(AdminTests.Boss, super);
        Assert.Contains("second-admin@example.com", super);
    }
}
