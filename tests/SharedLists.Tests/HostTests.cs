using System.Net;
using Xunit;
using Microsoft.AspNetCore.Mvc.Testing;

namespace SharedLists.Tests;

public class HostTests(WebApplicationFactory<Program> factory) : IClassFixture<WebApplicationFactory<Program>>
{
    private HttpClient Client() => factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });

    [Fact]
    public async Task Serves_the_app_at_the_root()
    {
        var res = await Client().GetAsync("/");
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.Contains("<title data-i18n=\"docTitle\">Tickwise</title>", await res.Content.ReadAsStringAsync());
        Assert.Equal("no-cache", res.Headers.CacheControl?.ToString());
    }

    [Theory]
    [InlineData("/scripts/app.js", "text/javascript")]
    [InlineData("/scripts/translations.js", "text/javascript")]
    [InlineData("/styles.css", "text/css")]
    [InlineData("/manifest.webmanifest", "application/manifest+json")]
    [InlineData("/icons/icon-192.png", "image/png")]
    [InlineData("/about/index.html", "text/html")]
    public async Task Serves_app_files_with_the_right_type(string path, string type)
    {
        var res = await Client().GetAsync(path);
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.Equal(type, res.Content.Headers.ContentType?.MediaType);
    }

    [Fact]
    public async Task Service_worker_is_never_cached_stale()
    {
        var res = await Client().GetAsync("/sw.js");
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.Equal("no-cache", res.Headers.CacheControl?.ToString());
    }

    [Fact]
    public async Task Versioned_files_are_cached_long()
    {
        var res = await Client().GetAsync("/scripts/app.js?v=29");
        Assert.Contains("immutable", res.Headers.CacheControl?.ToString());
    }

    [Fact]
    public async Task About_without_slash_redirects_so_relative_links_work()
    {
        var res = await Client().GetAsync("/about");
        Assert.Equal(HttpStatusCode.MovedPermanently, res.StatusCode);
        Assert.EndsWith("/about/", res.Headers.Location?.ToString());
    }

    [Theory]
    [InlineData("/package.json")]
    [InlineData("/tests/list-logic.test.js")]
    [InlineData("/tests/data-store.test.js")]
    [InlineData("/tools/DbSetup/Program.cs")]
    [InlineData("/SharedLists.dll")]
    [InlineData("/appsettings.json")]
    public async Task Does_not_expose_repo_or_server_files(string path)
    {
        var res = await Client().GetAsync(path);
        Assert.Equal(HttpStatusCode.NotFound, res.StatusCode);
    }

    [Fact]
    public async Task Health_check_answers()
    {
        var res = await Client().GetAsync("/healthz");
        Assert.Equal("ok", await res.Content.ReadAsStringAsync());
    }
}
