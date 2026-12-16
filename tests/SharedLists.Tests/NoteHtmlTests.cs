using Xunit;

namespace SharedLists.Tests;

// v119: formatted notes keep only a small set of tags and classes (server/Actions/NoteHtml.cs)
public class NoteHtmlTests
{
    [Theory]
    [InlineData("<div><b>Bold</b> <i>it</i> <u>u</u> <s>s</s></div>", "<div><b>Bold</b> <i>it</i> <u>u</u> <s>s</s></div>")]
    [InlineData("<h2>Title</h2><h3>Sub</h3><p>Para</p>", "<h2>Title</h2><h3>Sub</h3><div>Para</div>")]
    [InlineData("<ul class=\"checks x\"><li data-checked=\"1\">Done</li><li data-checked=\"yes\">Open</li></ul>", "<ul class=\"checks\"><li data-checked=\"1\">Done</li><li>Open</li></ul>")]
    [InlineData("<ol><li>One</li></ol><ul><li>Dot</li></ul>", "<ol><li>One</li></ol><ul><li>Dot</li></ul>")]
    [InlineData("<span class=\"c-red fs-xl h-yellow evil\">Hi</span>", "<span class=\"c-red h-yellow fs-xl\">Hi</span>")]
    [InlineData("<span class=\"c-red c-blue\">Last wins</span>", "<span class=\"c-blue\">Last wins</span>")]
    [InlineData("<span style=\"color:red\" class=\"nope\">Plain</span>", "Plain")]
    [InlineData("<div dir=\"rtl\">مرحبا</div><div dir=\"javascript\">x</div>", "<div dir=\"rtl\">مرحبا</div><div>x</div>")]
    [InlineData("<script>alert(1)</script><style>b{}</style>ok", "ok")]
    [InlineData("<img src=x onerror=alert(1)><a href=\"javascript:alert(1)\" onclick=\"x()\">link</a>", "link")]
    [InlineData("<div onclick=\"x()\" style=\"x\" class=\"c-red\">a &amp; &lt;b&gt; \"q\"</div>", "<div>a &amp; &lt;b&gt; &quot;q&quot;</div>")]
    [InlineData("<svg><script>alert(1)</script></svg><math><mi>x</mi></math>", "")]
    [InlineData("<b></b><div></div><br>", "<div></div><br>")]
    [InlineData("a​b", "ab")]
    [InlineData("", "")]
    public void Keeps_only_the_formatting_a_note_can_have(string html, string expected) => Assert.Equal(expected, NoteHtml.Clean(html));

    [Fact]
    public void Cleaning_twice_changes_nothing()
    {
        const string html = "<h2>Plan</h2><div>Buy <b>milk</b> and <span class=\"c-green fs-l\">eggs</span></div><ul class=\"checks\"><li data-checked=\"1\">Call</li><li>Pack</li></ul>";
        Assert.Equal(html, NoteHtml.Clean(NoteHtml.Clean(html)));
    }

    [Fact]
    public void Very_deep_nesting_is_cut_off()
    {
        var html = string.Concat(Enumerable.Repeat("<b>", 200)) + "deep" + string.Concat(Enumerable.Repeat("</b>", 200));
        Assert.DoesNotContain("deep", NoteHtml.Clean(html));
    }
}
