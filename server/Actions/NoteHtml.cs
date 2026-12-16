using System.Text;
using System.Text.RegularExpressions;
using AngleSharp.Dom;
using AngleSharp.Html.Parser;

namespace SharedLists;

/// <summary>
/// The formatting of a note (v119), kept to a small set of tags and classes: bold, italic, underline,
/// strikethrough, title and heading, bulleted, numbered and checklist rows, and text colour, highlight and size.
/// Whatever a browser sends is rebuilt from that set, so a note can never carry scripts, links, pictures or
/// styles. Same rules as cleanHtml in scripts/rich-text.js.
/// </summary>
public static partial class NoteHtml
{
    public const int Max = 60000;

    static readonly Dictionary<string, string> Tags = new(StringComparer.OrdinalIgnoreCase)
    {
        ["B"] = "b", ["STRONG"] = "b", ["I"] = "i", ["EM"] = "i", ["U"] = "u", ["INS"] = "u", ["S"] = "s", ["STRIKE"] = "s", ["DEL"] = "s",
        ["SPAN"] = "span", ["FONT"] = "span", ["BR"] = "br",
        ["DIV"] = "div", ["P"] = "div", ["H1"] = "h2", ["H2"] = "h2", ["H3"] = "h3", ["H4"] = "h3", ["H5"] = "h3", ["H6"] = "h3",
        ["UL"] = "ul", ["OL"] = "ol", ["LI"] = "li",
        ["SECTION"] = "div", ["ARTICLE"] = "div", ["HEADER"] = "div", ["FOOTER"] = "div", ["BLOCKQUOTE"] = "div", ["PRE"] = "div",
        ["TR"] = "div", ["DT"] = "div", ["DD"] = "div", ["FIGURE"] = "div", ["ADDRESS"] = "div",
    };
    static readonly HashSet<string> Drop = new(StringComparer.OrdinalIgnoreCase)
    {
        "SCRIPT", "STYLE", "TEMPLATE", "IFRAME", "OBJECT", "EMBED", "SVG", "MATH", "NOSCRIPT", "HEAD", "TITLE", "META", "LINK",
        "IMG", "VIDEO", "AUDIO", "CANVAS", "INPUT", "BUTTON", "SELECT", "TEXTAREA", "FORM",
    };
    static readonly HashSet<string> Blocks = ["div", "h2", "h3", "ul", "ol", "li"];
    static readonly string[] Kinds = ["c", "h", "fs"];

    [GeneratedRegex("^(?:c-(?:red|orange|green|blue|purple|grey|def)|h-(?:yellow|green|blue|pink|none)|fs-(?:s|n|l|xl))$")]
    private static partial Regex SpanClass();

    /// <summary>The kept formatting of any HTML; "" when nothing is left.</summary>
    public static string Clean(string? html)
    {
        if (string.IsNullOrEmpty(html)) return "";
        var doc = new HtmlParser().ParseDocument("<!doctype html><body>" + html);
        var sb = new StringBuilder();
        Emit(doc.Body!, sb, 0);
        return sb.ToString();
    }

    static void Emit(INode node, StringBuilder sb, int depth)
    {
        if (depth > 40) return;   // nobody nests formatting 40 deep: leave out what is below
        foreach (var c in node.ChildNodes)
        {
            if (c is IText t) { sb.Append(Esc(t.Data.Replace("​", ""))); continue; }
            if (c is not IElement e || Drop.Contains(e.TagName)) continue;
            Tags.TryGetValue(e.TagName, out var tag);
            if (tag == "br") { sb.Append("<br>"); continue; }
            var inner = new StringBuilder(); Emit(e, inner, depth + 1);
            if (tag is null) { sb.Append(inner); continue; }
            var attrs = "";
            if (tag == "span")
            {
                var cls = (e.GetAttribute("class") ?? "").Split(' ', StringSplitOptions.RemoveEmptyEntries).Where(x => SpanClass().IsMatch(x)).ToList();
                var keep = Kinds.Select(k => cls.LastOrDefault(x => x.StartsWith(k + "-"))).Where(x => x is not null).ToList();
                if (keep.Count == 0 || inner.Length == 0) { sb.Append(inner); continue; }
                attrs = " class=\"" + string.Join(' ', keep) + "\"";
            }
            if (tag == "ul" && (e.GetAttribute("class") ?? "").Split(' ').Contains("checks")) attrs = " class=\"checks\"";
            if (tag == "li" && e.GetAttribute("data-checked") == "1") attrs = " data-checked=\"1\"";
            var dir = e.GetAttribute("dir");
            if (Blocks.Contains(tag) && dir is "rtl" or "ltr" or "auto") attrs += " dir=\"" + dir + "\"";
            if (tag != "div" && tag != "li" && inner.Length == 0) continue;
            sb.Append('<').Append(tag).Append(attrs).Append('>').Append(inner).Append("</").Append(tag).Append('>');
        }
    }

    static string Esc(string s) => s.Replace("&", "&amp;").Replace("<", "&lt;").Replace(">", "&gt;").Replace("\"", "&quot;");
}
