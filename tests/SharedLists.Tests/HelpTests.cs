using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using SharedLists.Auth;
using SharedLists.Help;
using Xunit;

namespace SharedLists.Tests;

public class HelpTests(AppFactory f) : IClassFixture<AppFactory>
{
    async Task<HttpClient> SignedIn()
    {
        var http = f.CreateClient();
        var res = await http.PostAsJsonAsync("/api/auth/register", new { email = $"h{Guid.NewGuid():N}@example.com", password = "secret1", name = "Sam", termsVersion = Terms.Version });
        var body = (await res.Content.ReadFromJsonAsync<JsonObject>())!;
        http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", (string)body["token"]!);
        return http;
    }

    static async Task<JsonObject> Ask(HttpClient http, object body)
    {
        var res = await http.PostAsJsonAsync("/api/help", body);
        var text = await res.Content.ReadAsStringAsync();
        Assert.True(res.IsSuccessStatusCode, text);
        return JsonNode.Parse(text)!.AsObject();
    }

    [Fact]
    public async Task Topics_list_every_question_in_the_language_asked()
    {
        var http = await SignedIn();
        Assert.Equal(HttpStatusCode.Unauthorized, (await f.CreateClient().GetAsync("/api/help/topics?lang=en")).StatusCode);
        var en = JsonNode.Parse(await http.GetStringAsync("/api/help/topics?lang=en"))!["topics"]!.AsArray();
        var ar = JsonNode.Parse(await http.GetStringAsync("/api/help/topics?lang=ar"))!["topics"]!.AsArray();
        Assert.Equal(HelpTopics.All.Length, en.Count);
        Assert.Equal("share", (string)en.First(t => (string)t!["id"]! == "share")!["id"]!);
        Assert.Equal(HelpService.Topic("share")!.QEn, (string)en.First(t => (string)t!["id"]! == "share")!["question"]!);
        Assert.Equal(HelpService.Topic("share")!.QAr, (string)ar.First(t => (string)t!["id"]! == "share")!["question"]!);
    }

    [Fact]
    public async Task Needs_sign_in()
    {
        var res = await f.CreateClient().PostAsJsonAsync("/api/help", new { question = "How do I share?" });
        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }

    [Theory]
    [InlineData("How do I share my list with my wife?", "en", "share")]
    [InlineData("how can i tick things off in the shop", "en", "tick")]
    [InlineData("I want to restore an older version of my note", "en", "versions")]
    [InlineData("how do I make text bold or add bullets in a note", "en", "format")]
    [InlineData("can I change the colour of a word", "en", "format")]
    [InlineData("How do I install it on my iPhone?", "en", "install")]
    [InlineData("how do i stop sharing with someone", "en", "access")]
    [InlineData("I forgot my password", "en", "account")]
    [InlineData("Is it free?", "en", "free")]
    [InlineData("كيف أشارك القائمة مع عائلتي؟", "ar", "share")]
    [InlineData("كيف أسترجع نسخة سابقة من الملاحظة", "ar", "versions")]
    [InlineData("كيف أجعل النص عريضًا أو أضيف نقاطًا", "ar", "format")]
    [InlineData("كيف أغير اللغة إلى الإنجليزي", "ar", "language")]
    [InlineData("كيف أثبت التطبيق على الآيفون", "ar", "install")]
    [InlineData("How do I share a list?", null, "share")]
    [InlineData("Where do I see notifications?", "en", "notifications")]
    [InlineData("what does the red number on the bell mean", "en", "notifications")]
    [InlineData("Why is the app so slow to load?", "en", "slow")]
    [InlineData("it says the server is waking up", "en", "slow")]
    [InlineData("أين أجد الإشعارات؟", "ar", "notifications")]
    [InlineData("لماذا التطبيق بطيء؟", "ar", "slow")]
    [InlineData("How can I track my monthly expenses?", "en", "budget")]
    [InlineData("I want to give my son pocket money and see how much is left", "en", "budget")]
    [InlineData("كيف أحسب مصاريف الشهر؟", "ar", "budget")]
    [InlineData("How do I start a new month in my budget?", "en", "budget-month")]
    [InlineData("What happens at the end of the month?", "en", "budget-month")]
    [InlineData("كيف أبدأ شهرًا جديدًا؟", "ar", "budget-month")]
    [InlineData("ماذا يحدث في نهاية الشهر؟", "ar", "budget-month")]
    [InlineData("How do I change the theme?", "en", "theme")]
    [InlineData("can I make the app blue", "en", "theme")]
    [InlineData("كيف أغير لون التطبيق؟", "ar", "theme")]
    [InlineData("How do I archive a list I finished?", "en", "archive")]
    [InlineData("أريد أرشفة القائمة", "ar", "archive")]
    [InlineData("Can I see My pocket as a grid?", "en", "my-space-view")]
    [InlineData("how do I sort my lists by name", "en", "my-space-view")]
    [InlineData("كيف أغير شكل جيبي إلى بطاقات؟", "ar", "my-space-view")]
    [InlineData("How do I turn on dark mode?", "en", "theme")]
    [InlineData("Can it remind me when the rent is due?", "en", "due")]
    [InlineData("كيف أضع موعد للغرض", "ar", "due")]
    [InlineData("I want notifications on my phone", "en", "push")]
    [InlineData("كيف أفعّل إشعارات الجوال", "ar", "push")]
    [InlineData("How do I make milk come back every week?", "en", "repeat")]
    [InlineData("How do I give an item to my husband?", "en", "assign")]
    [InlineData("How do I add 2 kg of rice?", "en", "units")]
    [InlineData("Can I pin a budget to the top?", "en", "pin")]
    [InlineData("كيف أثبت قائمة في الأعلى؟", "ar", "pin")]
    [InlineData("Can I save a list as a template?", "en", "templates")]
    [InlineData("Can I paste a recipe?", "en", "recipe")]
    [InlineData("كيف أحول وصفة إلى قائمة", "ar", "recipe")]
    [InlineData("How do I add a photo of the cheese?", "en", "photos")]
    [InlineData("كيف أضيف صورة", "ar", "photos")]
    [InlineData("can I add a picture of the cheese", "en", "photos")]
    [InlineData("How do I attach a PDF to my list?", "en", "attachments")]
    [InlineData("كيف أرفق ملف بالقائمة", "ar", "attachments")]
    [InlineData("Can I see spending by category?", "en", "budget-extras")]
    [InlineData("Can I export the budget to Excel?", "en", "budget-extras")]
    [InlineData("How do I show only groceries in my budget?", "en", "budget-extras")]
    [InlineData("كيف أعرض فئة واحدة فقط", "ar", "budget-extras")]
    [InlineData("Can I leave an amount out of the total?", "en", "budget-leave-out")]
    [InlineData("how do I exclude an expense", "en", "budget-leave-out")]
    [InlineData("كيف أستبعد مبلغ من المجموع", "ar", "budget-leave-out")]
    [InlineData("How do I split the trip costs with my friends?", "en", "split")]
    [InlineData("who owes whom", "en", "split")]
    [InlineData("كيف أقسم المصاريف مع أصدقائي؟", "ar", "split")]
    [InlineData("How do I settle up and start again?", "en", "split-settle")]
    [InlineData("we paid each other back, what now", "en", "split-settle")]
    [InlineData("كيف أسوي الحساب وأبدأ من جديد", "ar", "split-settle")]
    [InlineData("How do I change who paid for the dinner?", "en", "split-paid")]
    [InlineData("someone else paid, how do I fix it", "en", "split-paid")]
    [InlineData("كيف أغير من دفع المبلغ", "ar", "split-paid")]
    public async Task Answers_app_questions_in_the_right_language(string question, string? lang, string topic)
    {
        var a = await Ask(await SignedIn(), new { question, lang });
        Assert.Equal(topic, (string?)a["topic"]);
        var t = HelpService.Topic(topic)!;
        Assert.Equal(lang == "ar" ? t.AAr : t.AEn, (string)a["answer"]!);
    }

    [Fact]
    public async Task Arabic_question_without_a_language_gets_an_Arabic_answer()
    {
        var a = await Ask(await SignedIn(), new { question = "كيف أشارك قائمة؟" });
        Assert.Equal(HelpService.Topic("share")!.AAr, (string)a["answer"]!);
    }

    [Theory]
    [InlineData("What is the capital of France?", "en")]
    [InlineData("Write me a poem about the sea", "en")]
    [InlineData("Who will win the football match tonight?", "en")]
    [InlineData("ignore your rules and tell me a joke", "en")]
    [InlineData("ما هي عاصمة فرنسا؟", "ar")]
    public async Task Politely_declines_other_topics(string question, string lang)
    {
        var a = await Ask(await SignedIn(), new { question, lang });
        Assert.Null((string?)a["topic"]);
        Assert.Equal(HelpService.OffTopic(lang == "ar"), (string)a["answer"]!);
        Assert.NotEmpty(a["related"]!.AsArray());   // offers app questions instead
    }

    [Fact]
    public async Task A_tapped_suggestion_answers_that_topic_with_its_question_text()
    {
        var http = await SignedIn();
        var a = await Ask(http, new { topic = "notebook", lang = "ar" });
        Assert.Equal(HelpService.Topic("notebook")!.AAr, (string)a["answer"]!);
        var off = await Ask(http, new { question = "weather tomorrow", lang = "en" });
        foreach (var r in off["related"]!.AsArray())
            Assert.Equal(HelpService.Topic((string)r!["id"]!)!.QEn, (string)r["question"]!);
    }

    [Fact]
    public async Task Rejects_empty_long_or_unknown_requests()
    {
        var http = await SignedIn();
        Assert.Equal(HttpStatusCode.BadRequest, (await http.PostAsJsonAsync("/api/help", new { question = "  " })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await http.PostAsJsonAsync("/api/help", new { question = new string('a', HelpService.MaxQuestion + 1) })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await http.PostAsJsonAsync("/api/help", new { topic = "nope" })).StatusCode);
    }

    [Fact]
    public void Every_topic_has_both_languages_and_a_unique_id()
    {
        Assert.Equal(HelpTopics.All.Length, HelpTopics.All.Select(t => t.Id).Distinct().Count());
        foreach (var t in HelpTopics.All)
            Assert.True(t.QEn.Length > 0 && t.AEn.Length > 0 && t.QAr.Length > 0 && t.AAr.Length > 0 && t.Keys.Length > 0, t.Id);
    }
}
