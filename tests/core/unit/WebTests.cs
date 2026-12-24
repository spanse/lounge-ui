using System.Diagnostics;
using System.IO.Compression;
using System.Net;
using System.Net.Http.Headers;
using System.Text;
using Jellyfin.Plugin.Lounge;
using Xunit;

namespace Lounge.UnitTests.Core;

/// <summary>How other sites are asked, for Curator and the picture of the day.</summary>
public sealed class WebTests
{
    private readonly FakeInternet _internet = new();

    private Web Web => new(_internet);

    [Fact]
    public async Task Tells_what_is_not_there_from_what_went_wrong()
    {
        _internet.On("https://a/yes", """{ "name": "A", "count": 3, "day": "2004-10-05T00:00:00+00:00" }""").On("https://a/broken", "x", HttpStatusCode.InternalServerError);
        var found = (await Web.Get("https://a/yes", default))!.Value;
        Assert.Equal(("A", 3, new DateTime(2004, 10, 5)), (Web.Text(found, "name"), Web.Whole(found, "count"), Web.Date(found, "day")));
        Assert.Equal((null, null, null), (Web.Text(found, "count"), Web.Whole(found, "name"), Web.Date(found, "name")));
        Assert.Empty(Web.List(found, "name"));
        Assert.Null(await Web.Get("https://a/no", default));
        await Assert.ThrowsAsync<HttpRequestException>(() => Web.Get("https://a/broken", default));
    }

    [Theory]
    [InlineData(HttpStatusCode.Unauthorized)]
    [InlineData(HttpStatusCode.Forbidden)]
    public async Task Says_when_a_key_is_refused(HttpStatusCode status)
    {
        _internet.On("https://a/", "no", status);
        await Assert.ThrowsAsync<KeyRefusedException>(() => Web.Get("https://a/", default));
        _internet.On("https://a/", """{ "Error": "Request limit reached!" }""", status);
        await Assert.ThrowsAsync<HttpRequestException>(() => Web.Get("https://a/", default));
    }

    [Fact]
    public async Task Waits_as_long_as_a_busy_site_asks()
    {
        var tries = 0;
        _internet.On("https://a/", (_, _) =>
        {
            var reply = new HttpResponseMessage(tries++ == 0 ? HttpStatusCode.TooManyRequests : HttpStatusCode.OK) { Content = new StringContent("{}") };
            reply.Headers.RetryAfter = new RetryConditionHeaderValue(TimeSpan.FromSeconds(1));
            return reply;
        });
        var time = Stopwatch.StartNew();
        Assert.NotNull(await Web.Get("https://a/", default));
        Assert.Equal(2, tries);
        Assert.True(time.ElapsedMilliseconds >= 950, time.ElapsedMilliseconds + " ms");
    }

    [Fact]
    public async Task Leaves_time_between_two_calls_to_one_site_only()
    {
        _internet.On("https://", "{}");
        var web = Web;
        var time = Stopwatch.StartNew();
        await Task.WhenAll(web.Get("https://a/1", default), web.Get("https://b/1", default), web.Get("https://c/1", default));
        Assert.True(time.ElapsedMilliseconds < 450, "Different sites do not wait for each other: " + time.ElapsedMilliseconds + " ms");
        await web.Get("https://a/2", default);
        Assert.True(time.ElapsedMilliseconds >= 240, time.ElapsedMilliseconds + " ms");
    }

    [Fact]
    public async Task Reads_a_compressed_answer()
    {
        _internet.On("https://a/", (_, _) =>
        {
            var packed = new MemoryStream();
            using (var zip = new GZipStream(packed, CompressionMode.Compress, true))
            {
                zip.Write(Encoding.UTF8.GetBytes("<anime><title>A</title></anime>"));
            }

            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(packed.ToArray()) };
        });
        Assert.Equal("A", (await Web.GetXml("https://a/", default))!.Element("title")!.Value);
    }

    [Fact]
    public async Task Says_no_more_about_itself_than_a_site_needs()
    {
        _internet.On("https://", "{}");
        await Web.Get("https://a/", default, null, ("X-Key", "k"));
        await Web.Get("https://commons.wikimedia.org/", default);
        Assert.Equal("Lounge/1.0", _internet.Asked[0].Request.Headers.UserAgent.ToString());
        Assert.Equal("k", _internet.Asked[0].Request.Headers.GetValues("X-Key").Single());
        Assert.Contains("github.com/spanse/lounge-ui", _internet.Asked[1].Request.Headers.UserAgent.ToString(), StringComparison.Ordinal);
        Assert.False(_internet.Asked[1].Request.Headers.Contains("X-Key"));
    }
}
