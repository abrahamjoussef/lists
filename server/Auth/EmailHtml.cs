using System.Net;
using SharedLists.Texts;

namespace SharedLists.Auth;

/// <summary>
/// The designed version of the app's emails: a blue top with a headline, then the button. Mail apps understand little
/// CSS, so this is made of tables with the styles written on each element. The wording is in the texts, page "app".
/// Everything someone typed (names, list names) is encoded before it goes in.
/// </summary>
public static class EmailHtml
{
    const string Deep = "#075985", Sky = "#e0f2fe", Ink = "#1f2a24", Muted = "#5c6961", Line = "#e6e2d8", Gold = "#fbbf24";
    const string Font = "font-family:Arial,Helvetica,sans-serif";

    public const string LogoId = "logo@tickwise";
    public static readonly byte[] Logo = LoadLogo();

    /// <summary>One thing in a sharing email.</summary>
    public record Shared(string Icon, string Name, bool CanEdit);

    static string E(string s) => WebUtility.HtmlEncode(s);

    /// <summary>A text with its {name} parts filled in, ready for HTML.</summary>
    static string T(string key, bool ar, params (string Key, string Value)[] parts) =>
        EmailText.Fill(E(TextStore.Shared.Text("app", key, ar)), parts.ToDictionary(p => p.Key, p => p.Value));

    /// <summary>The icon someone picked for a list. The app keeps the weight tracker's as the word "scale"; anything that isn't an icon becomes the basket, as in the app.</summary>
    public static string Icon(string? emoji) =>
        emoji == "scale" ? "⚖️" : string.IsNullOrEmpty(emoji) || emoji.Length > 8 || emoji.Any(c => c < 0x2000) ? "🛒" : emoji;

    public static string Reset(string link, bool ar)
    {
        var head = T("resetMailHead", ar);
        var sub = T("resetMailSub", ar);
        var art = $"""<img src="cid:{LogoId}" width="120" height="120" alt="" class="art" style="display:block;border:0;width:120px;height:120px">""";
        var body = $"""
            {P(T("resetMailIntro", ar))}
            {Button(link, T("resetMailBtn", ar))}
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px"><tr>
            <td bgcolor="{Sky}" style="background:{Sky};border-radius:14px;padding:18px 20px;{Font};font-size:15px;line-height:1.5;color:{Ink}"><b>{T("resetMailNot", ar)}</b><br>{T("resetMailNotText", ar)}</td>
            </tr></table>
            {Small($"{T("mailLinkHelp", ar)}<br><a href=\"{E(link)}\" dir=\"ltr\" style=\"color:#0369a1;word-break:break-all\">{E(link)}</a>")}
            """;
        return Page(head, sub, art, body, link, ar);
    }

    /// <param name="sender">Who shares.</param>
    /// <param name="name">Who gets the email; empty when not known.</param>
    /// <param name="isNew">True for someone who has no account yet.</param>
    public static string Share(string sender, string name, string email, IReadOnlyList<Shared> items, string link, bool isNew, bool ar)
    {
        var who = E(sender);
        var head = items.Count == 1 ? T("mailHeadOne", ar, ("name", who), ("list", E(items[0].Name)))
            : T("mailHeadMany", ar, ("name", who), ("n", items.Count.ToString()));
        var sub = name.Length > 0 && !isNew ? T("mailSub", ar, ("name", E(name))) : T("mailSubNew", ar);
        var art = $"""
            <div class="who" style="width:104px;height:104px;line-height:104px;background:#1f7272;border:4px solid #ffffff;border-radius:56px;{Font};font-size:36px;font-weight:bold;color:#ffffff;text-align:center;white-space:nowrap">{E(Initials(sender))}</div>
            """;
        var notes = new List<string>();
        if (items.Any(i => i.CanEdit)) notes.Add(T("mailEditNote", ar));
        if (items.Any(i => !i.CanEdit)) notes.Add(T("mailViewNote", ar));
        var body = $"""
            {Tiles(items, ar)}
            {Button(link, T(isNew ? "mailBtnNew" : "mailBtn", ar))}
            {P(T(isNew ? "mailSignUp" : "mailSignIn", ar, ("email", $"<b dir=\"ltr\">{E(email)}</b>")))}
            {Small(string.Join(" ", notes))}
            """;
        return Page(head, sub, art, body, link, ar);
    }

    /// <summary>"Sam Lee" is SL, "Sam" is S.</summary>
    static string Initials(string name)
    {
        var words = name.Split(' ', StringSplitOptions.RemoveEmptyEntries)
            .Select(w => w.EnumerateRunes().FirstOrDefault(System.Text.Rune.IsLetterOrDigit)).Where(r => r.Value != 0).ToList();
        var picked = words.Count > 1 ? new[] { words[0], words[^1] } : words.ToArray();
        // a thin gap keeps Arabic letters from joining into a word
        return string.Join(picked.Any(r => r.Value is >= 0x600 and < 0x780) ? " " : "", picked.Select(r => r.ToString().ToUpperInvariant()));
    }

    // three in a row; under each other on a phone (the "tile" class)
    static string Tiles(IReadOnlyList<Shared> items, bool ar)
    {
        var rows = items.Chunk(3).Select(row =>
        {
            var cells = Enumerable.Range(0, 3).Select(i => i >= row.Length ? """<td class="gap" width="32%" style="font-size:0">&nbsp;</td>""" : $"""
                <td class="tile" width="32%" valign="top" bgcolor="{Sky}" style="background:{Sky};border-radius:16px;padding:16px;{Font};color:{Ink};text-align:{(ar ? "right" : "left")};word-break:break-word">
                <div style="font-size:30px;line-height:38px">{E(row[i].Icon)}</div>
                <div style="font-size:16px;line-height:1.3;font-weight:bold;padding:4px 0">{E(row[i].Name)}</div>
                <div style="font-size:14px;font-weight:bold;color:{Deep}">{T(row[i].CanEdit ? "mailCanEdit" : "viewOnly", ar)}</div></td>
                """);
            return "<tr>" + string.Join("""<td class="gap" width="2%" style="font-size:0">&nbsp;</td>""", cells) + "</tr>";
        });
        return """<table role="presentation" class="tiles" width="100%" cellpadding="0" cellspacing="0" border="0" style="table-layout:fixed">"""
            + string.Join("""<tr class="gap"><td colspan="5" height="12" style="height:12px;font-size:0;line-height:12px">&nbsp;</td></tr>""", rows)
            + """</table><div style="height:22px;line-height:22px;font-size:0">&nbsp;</div>""";
    }

    static string P(string html) => $"""<p style="margin:0 0 20px;{Font};font-size:16px;line-height:1.5;color:{Ink}">{html}</p>""";
    static string Small(string html) => $"""<p style="margin:0;{Font};font-size:14px;line-height:1.5;color:{Muted}">{html}</p>""";

    static string Button(string link, string label) => $"""
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 22px"><tr><td align="center" bgcolor="{Gold}" style="background:{Gold};border-radius:12px"><a href="{E(link)}" style="display:block;padding:16px 32px;{Font};font-size:18px;line-height:22px;font-weight:bold;color:#3a2500;text-decoration:none">{label}</a></td></tr></table>
        """;

    static string Page(string head, string sub, string art, string body, string link, bool ar)
    {
        var (dir, side, other) = ar ? ("rtl", "right", "left") : ("ltr", "left", "right");
        var site = new Uri(link).GetLeftPart(UriPartial.Authority);
        return $$"""
            <!DOCTYPE html>
            <html lang="{{(ar ? "ar" : "en")}}" dir="{{dir}}">
            <head>
            <meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1">
            <meta name="color-scheme" content="light">
            <meta name="supported-color-schemes" content="light">
            <title>{{head}}</title>
            <style>
            @media (max-width:520px){
              .outer{padding:0!important}
              .top,.main{padding:26px 22px!important}
              .headline{font-size:27px!important}
              .art{width:84px!important;height:84px!important}
              .who{width:68px!important;height:68px!important;line-height:68px!important;font-size:24px!important}
              .tiles,.tiles tbody{display:block!important;width:100%!important}
              .tiles tr{display:block!important}
              .tiles tr.gap{display:none!important}
              .tile{display:block!important;width:auto!important;margin:0 0 10px!important}
              .gap{display:none!important}
            }
            </style>
            </head>
            <body style="margin:0;padding:0;background:#f6f4ee">
            <div style="display:none;max-height:0;overflow:hidden;font-size:1px;color:#f6f4ee">{{sub}}</div>
            <table role="presentation" dir="{{dir}}" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f6f4ee" style="background:#f6f4ee"><tr><td class="outer" align="center" style="padding:28px 12px">
            <table role="presentation" dir="{{dir}}" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:#ffffff">
            <tr><td class="top" bgcolor="{{Deep}}" style="background:{{Deep}};padding:32px 40px">
            <table role="presentation" dir="{{dir}}" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
            <td valign="middle" align="{{side}}" style="{{Font}};text-align:{{side}};word-break:break-word">
            <div style="font-size:17px;font-weight:bold;color:#bae6fd;padding-bottom:12px">{{T("docTitle", ar)}}</div>
            <h1 class="headline" style="margin:0;{{Font}};font-size:34px;line-height:1.2;font-weight:bold;color:#ffffff">{{head}}</h1>
            <div style="font-size:17px;line-height:1.45;color:#e0f2fe;padding-top:12px">{{sub}}</div>
            </td>
            <td valign="middle" align="{{other}}" width="1%" style="padding-{{side}}:20px">{{art}}</td>
            </tr></table>
            </td></tr>
            <tr><td class="main" align="{{side}}" style="padding:32px 40px;text-align:{{side}}">
            {{body}}
            </td></tr>
            <tr><td align="center" style="padding:18px 40px 26px;border-top:1px solid {{Line}};{{Font}};font-size:13px;color:{{Muted}};text-align:center">{{T("mailFooter", ar)}} · <a href="{{E(site)}}/" dir="ltr" style="color:{{Muted}}">{{E(new Uri(site).Host)}}</a></td></tr>
            </table>
            </td></tr></table>
            </body>
            </html>
            """;
    }

    static byte[] LoadLogo()
    {
        using var s = typeof(EmailHtml).Assembly.GetManifestResourceStream("email.logo.png")!;
        using var m = new MemoryStream();
        s.CopyTo(m);
        return m.ToArray();
    }
}
