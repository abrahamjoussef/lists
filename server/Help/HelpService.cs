using System.Text.RegularExpressions;

namespace SharedLists.Help;

public sealed record HelpAnswer(string Answer, string? Topic, string[] Related);

/// <summary>
/// The in-app help chat. It only answers questions about using Shared Lists: it picks the topic in
/// HelpTopics whose keywords best match the question and gives its answer in the person's language.
/// Anything that matches no topic gets a polite "I can only help with Shared Lists" reply.
/// No AI and no outside service: it costs nothing to run.
/// </summary>
public static class HelpService
{
    public const int MaxQuestion = 500;

    public static string OffTopic(bool ar) => ar
        ? "عذرًا، أستطيع المساعدة فقط في الأسئلة عن استخدام قوائم مشتركة. جرّب أحد الأسئلة أدناه، أو اسأل مثلًا: «كيف أشارك قائمة؟»"
        : "Sorry, I can only help with questions about using Shared Lists. Try one of the questions below, or ask, for example: “How do I share a list?”";

    /// <summary>Arabic when the app is in Arabic, or when the language isn't given and the question is in Arabic.</summary>
    public static bool UseArabic(string question, string? lang) => lang == "ar" || (lang != "en" && Regex.IsMatch(question, @"\p{IsArabic}"));

    public static HelpAnswer Ask(string question, string? lang)
    {
        bool ar = UseArabic(question, lang);
        var ranked = Rank(question);
        if (ranked.Count == 0)
            return new HelpAnswer(OffTopic(ar), null, ["share", "tick", "notebook"]);
        var best = ranked[0];
        // up to two other close topics, offered as follow-up questions
        var related = ranked.Skip(1).Take(2).Select(t => t.Id).ToArray();
        return new HelpAnswer(ar ? best.AAr : best.AEn, best.Id, related);
    }

    public static HelpTopic? Topic(string id) => HelpTopics.All.FirstOrDefault(t => t.Id == id);

    static List<HelpTopic> Rank(string question)
    {
        var q = Normalize(question);
        var scored = new List<(HelpTopic t, int s)>();
        foreach (var t in HelpTopics.All)
        {
            int score = 0;
            foreach (var k in t.Keys)
            {
                var nk = Normalize(k).Trim();
                if (nk.Length == 0) continue;
                // whole words or phrases only, so "add" doesn't match "address"; Arabic may add "ال" (the)
                if (Regex.IsMatch(q, @"\s(ال|و|بال|لل)?" + Regex.Escape(nk) + @"\s")) score += nk.Contains(' ') ? 3 : 2;
                else if (nk.Length >= 5 && q.Contains(nk)) score += 1;
            }
            if (score > 0) scored.Add((t, score));
        }
        return scored.OrderByDescending(x => x.s).Select(x => x.t).ToList();
    }

    static string Normalize(string s)
    {
        s = s.ToLowerInvariant();
        // Arabic: drop diacritics and tatweel, unify alef / yaa / taa marbuta spellings
        s = Regex.Replace(s, @"[ً-ٰٟـ]", "");
        s = Regex.Replace(s, "[أإآ]", "ا").Replace('ى', 'ي').Replace('ة', 'ه');
        s = s.Replace("’", "'");
        s = Regex.Replace(s, @"[^\p{L}\p{N}']+", " ");
        return " " + s.Trim() + " ";
    }
}
