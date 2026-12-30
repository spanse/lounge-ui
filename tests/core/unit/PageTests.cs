using System.IO.Compression;
using System.Text;
using Jellyfin.Plugin.Lounge;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace Lounge.UnitTests.Core;

/// <summary>Adding one tag to Jellyfin's page, and the files that it leads to.</summary>
public sealed class PageTests
{
    private const string Page = "<html><body><p>Jellyfin é</p></body></html>";

    /// <summary>Asks for a page as a browser does. Jellyfin answers with the given text.</summary>
    private static async Task<(HttpContext Context, string Body)> Ask(string path, string answer = Page, string type = "text/html; charset=utf-8", int status = 200, string method = "GET")
    {
        var context = new DefaultHttpContext();
        (context.Request.Method, context.Request.Path) = (method, path);
        context.Request.Headers.AcceptEncoding = "gzip";
        context.Request.Headers.IfNoneMatch = "\"old\"";
        var body = new MemoryStream();
        context.Response.Body = body;
        var app = new ApplicationBuilder(new Services());
        new PageInjector(NullLogger<PageInjector>.Instance).Configure(a => a.Run(async c =>
        {
            c.Items["asked"] = c.Request.Headers.AcceptEncoding.ToString() + c.Request.Headers.IfNoneMatch;
            c.Response.StatusCode = status;
            c.Response.ContentType = type;
            c.Response.Headers.ETag = "\"one\"";
            await c.Response.Body.WriteAsync(Encoding.UTF8.GetBytes(answer));
        }))(app);
        await app.Build()(context);
        return (context, Encoding.UTF8.GetString(body.ToArray()));
    }

    [Theory]
    [InlineData("a();\n  // One.\n// Two.\nb('http://c'); // Three.\n", true, "a();\n\n\nb('http://c'); // Three.\n")]
    [InlineData("/* One,\n   two. */\na {\n  b: c; /* three */\n}\n", false, "\n\na {\n  b: c; \n}\n")]
    public void Sends_no_comments_and_keeps_the_lines(string file, bool script, string sent) => Assert.Equal(sent, PageFiles.Bare(file, script));

    [Theory]
    [InlineData("/web/")]
    [InlineData("/web/index.html")]
    [InlineData("/jellyfin/web/index.html")]
    public async Task Adds_its_script_at_the_end_of_the_page(string path)
    {
        var (context, body) = await Ask(path);
        Assert.Matches("^<html><body><p>Jellyfin é</p><script defer src=\"\\.\\./Lounge/files/start\\.js\\?v=[0-9A-F]{12}\"></script></body></html>$", body);
        Assert.Equal(Encoding.UTF8.GetByteCount(body), context.Response.ContentLength);
        // A copy from before an update is never used again.
        Assert.False(context.Response.Headers.ContainsKey("ETag"));
        Assert.Equal("no-cache", context.Response.Headers.CacheControl);
        Assert.Equal(string.Empty, context.Items["asked"]);
    }

    [Theory]
    [InlineData("/web/main.js", Page, "text/html", 200, "GET")]
    [InlineData("/Items", Page, "text/html", 200, "GET")]
    [InlineData("/web/", Page, "text/html", 200, "POST")]
    [InlineData("/web/", Page, "text/html", 503, "GET")]
    [InlineData("/web/", Page, "application/json", 200, "GET")]
    [InlineData("/web/", "no end", "text/html", 200, "GET")]
    [InlineData("/web/", "", "text/html", 200, "GET")]
    public async Task Leaves_everything_else_as_it_was(string path, string answer, string type, int status, string method)
    {
        var (context, body) = await Ask(path, answer, type, status, method);
        Assert.Equal((answer, status, "\"one\""), (body, context.Response.StatusCode, context.Response.Headers.ETag.ToString()));
    }

    private static FileContentResult? Get(string name) => Get(name, new DefaultHttpContext());

    private static FileContentResult? Get(string name, HttpContext context) =>
        new LoungeController(null!) { ControllerContext = new() { HttpContext = context } }.Files(name) as FileContentResult;

    [Theory]
    [InlineData("start.js", "text/javascript")]
    [InlineData("lounge.js", "text/javascript")]
    [InlineData("tank.js", "text/javascript")]
    [InlineData("moves.js", "text/javascript")]
    [InlineData("sounds.js", "text/javascript")]
    [InlineData("preact.js", "text/javascript")]
    [InlineData("lounge.css", "text/css")]
    [InlineData("jost-latin-wght-normal.woff2", "font/woff2")]
    public void Sends_the_files_of_the_interface(string name, string type)
    {
        var file = Get(name)!;
        Assert.Equal(type, file.ContentType);
        Assert.NotEmpty(file.FileContents);
    }

    [Theory]
    [InlineData("lounge.js", "gzip, deflate, br, zstd", "br")]
    [InlineData("lounge.css", "gzip, deflate", "gzip")]
    [InlineData("lounge.js", "br;q=0, gzip;q=0.5", "gzip")]
    [InlineData("lounge.js", "identity", "")]
    [InlineData("lounge.js", "", "")]
    [InlineData("jost-latin-wght-normal.woff2", "gzip, deflate, br", "")]
    public void Sends_a_file_as_small_as_the_browser_takes_it(string name, string taken, string way)
    {
        var context = new DefaultHttpContext();
        context.Request.Headers.AcceptEncoding = taken;
        var (whole, sent) = (Get(name)!.FileContents, Get(name, context)!.FileContents);
        Assert.Equal(way, context.Response.Headers.ContentEncoding.ToString());
        if (way.Length > 0)
        {
            Assert.True(sent.Length * 3 < whole.Length, $"{sent.Length} of {whole.Length}");
            using var opened = new MemoryStream();
            using Stream packed = way == "br"
                ? new BrotliStream(new MemoryStream(sent), CompressionMode.Decompress)
                : new GZipStream(new MemoryStream(sent), CompressionMode.Decompress);
            packed.CopyTo(opened);
            sent = opened.ToArray();
        }

        Assert.Equal(whole, sent);
        // Whatever is between the server and the browser has to keep them apart.
        Assert.Equal(name.EndsWith("woff2", StringComparison.Ordinal) ? "" : "Accept-Encoding", context.Response.Headers.Vary.ToString());
    }

    [Theory]
    [InlineData("lounge.js/16-app")]
    [InlineData("settings.html")]
    [InlineData("../start.js")]
    [InlineData("LOUNGE.JS")]
    public void Sends_nothing_else(string name) => Assert.Null(Get(name));

    [Fact]
    public void Joins_the_parts_in_the_order_of_their_names_with_those_of_the_modules()
    {
        var script = Encoding.UTF8.GetString(Get("lounge.js")!.FileContents);
        int At(string part) => script.IndexOf(part, StringComparison.Ordinal);
        Assert.StartsWith("(function () {\n'use strict';\n", script, StringComparison.Ordinal);
        Assert.EndsWith("})();\n", script, StringComparison.Ordinal);
        int[] found = [At("const ICONS"), At("function tailor("), At("class Curator "), At("class Daily "), At("class App "), At("extend(\n"), At("window.Lounge = {")];
        Assert.DoesNotContain(-1, found);
        Assert.Equal(found.Order(), found);
        var styles = Encoding.UTF8.GetString(Get("lounge.css")!.FileContents);
        Assert.StartsWith("\n@font-face {", styles, StringComparison.Ordinal);
        Assert.Contains("#lounge .l-themes {", styles, StringComparison.Ordinal);
    }

    private sealed class Services : IServiceProvider
    {
        public object? GetService(Type serviceType) => null;
    }
}
