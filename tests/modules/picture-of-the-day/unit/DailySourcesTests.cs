using System.Net;
using System.Text.Json;
using Jellyfin.Plugin.Lounge;
using Jellyfin.Plugin.Lounge.Daily;
using Xunit;

namespace Lounge.UnitTests.Daily;

/// <summary>What is taken from each source, with made-up answers. Only what may be shown, and fits a wide screen, is.</summary>
public sealed class DailySourcesTests
{
    private const string Pexels = "https://api.pexels.com/v1/videos/search", Commons = "https://commons.wikimedia.org/w/api.php", Nasa = "https://images-api.nasa.gov/search";

    private readonly FakeInternet _internet = new();

    private Task<List<Shot>> Find(string source, string words = "a word", string key = "") => new DailySources(new Web(_internet)).Find(source, words, key, CancellationToken.None);

    private static string Json(object value) => JsonSerializer.Serialize(value);

    private static object File(int width, int height = 1080, string type = "video/mp4") => new { link = $"https://files/{width}.mp4", file_type = type, width, height };

    private static object Video(int id = 7, int duration = 12, object[]? files = null) => new { id, duration, url = $"https://www.pexels.com/video/jellyfish-in-blue-water-{id}/", user = new { name = "Ada" }, video_files = files ?? [File(1920)] };

    [Fact]
    public async Task Pexels_gives_videos_with_a_title_and_an_author()
    {
        _internet.On(Pexels, Json(new { videos = new[] { Video() } }));
        Assert.Equal(new Shot("pexels-7", true, "Jellyfish in blue water", "Ada", "Pexels License", "https://www.pexels.com/license/", "https://www.pexels.com/video/jellyfish-in-blue-water-7/", "Pexels", "https://files/1920.mp4", 12), Assert.Single(await Find("Pexels", "moon jellyfish", "the key")));
        var (url, request, _) = Assert.Single(_internet.Asked);
        Assert.Contains("query=moon%20jellyfish", url, StringComparison.Ordinal);
        Assert.Equal("the key", request.Headers.GetValues("Authorization").Single());
        Assert.DoesNotContain("key", url, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData(5, false)]
    [InlineData(6, true)]
    [InlineData(90, true)]
    [InlineData(91, false)]
    public async Task Pexels_videos_are_neither_very_short_nor_long(int seconds, bool taken)
    {
        _internet.On(Pexels, Json(new { videos = new[] { Video(duration: seconds) } }));
        Assert.Equal(taken, (await Find("Pexels")).Count == 1);
    }

    [Fact]
    public async Task Pexels_files_are_the_nearest_to_full_hd()
    {
        async Task<string?> Taken(params object[] files)
        {
            _internet.On(Pexels, Json(new { videos = new[] { Video(files: files) } }));
            return (await Find("Pexels")).SingleOrDefault()?.Url;
        }

        Assert.Equal("https://files/1920.mp4", await Taken(File(1280, 720), File(3840, 2160), File(1920)));
        Assert.Equal("https://files/1280.mp4", await Taken(File(1280, 720), File(2560, 1440)));
        Assert.Equal("https://files/2560.mp4", await Taken(File(960, 540), File(2560, 1440)));
        Assert.Null(await Taken(File(960, 540)));
        Assert.Null(await Taken(File(1920, 3400)));
        Assert.Null(await Taken(File(1920, type: "video/quicktime")));
    }

    [Fact]
    public async Task Pexels_says_when_it_does_not_accept_the_key()
    {
        _internet.On(Pexels, "{}", HttpStatusCode.Unauthorized);
        await Assert.ThrowsAsync<KeyRefusedException>(() => Find("Pexels", key: "wrong"));
    }

    private static string Picture(string licence = "CC BY-SA 4.0", int width = 4000, int height = 2600, string mime = "image/jpeg", string restrictions = "", string? artist = "<a href=\"x\">Ada &amp;  Co</a>")
    {
        var about = new Dictionary<string, object> { ["LicenseShortName"] = new { value = licence }, ["LicenseUrl"] = new { value = "https://licence" }, ["Restrictions"] = new { value = restrictions } };
        if (artist is not null)
        {
            about["Artist"] = new { value = artist };
        }

        return Json(new { query = new { pages = new[] { new { pageid = 5, title = "File:A blue reef.jpg", imageinfo = new[] { new { width, height, mime, url = "https://full", thumburl = "https://smaller", descriptionurl = "https://commons.wikimedia.org/wiki/File:A?x=1", extmetadata = about } } } } } });
    }

    [Fact]
    public async Task Commons_gives_featured_pictures_with_their_credit()
    {
        _internet.On(Commons, Picture());
        Assert.Equal(new Shot("commons-5", false, "A blue reef", "Ada & Co", "CC BY-SA 4.0", "https://licence", "https://commons.wikimedia.org/wiki/File:A", "Wikimedia Commons", "https://smaller", 0), Assert.Single(await Find("Wikimedia Commons", "Orion Nebula")));
        Assert.Contains("Category%3AFeatured%20pictures%20of%20Orion%20Nebula", Assert.Single(_internet.Asked).Url, StringComparison.Ordinal);
        _internet.On(Commons, Picture(artist: null));
        Assert.Equal("See the source page", Assert.Single(await Find("Wikimedia Commons")).By);
    }

    [Theory]
    [InlineData("CC0", true)]
    [InlineData("Public domain", true)]
    [InlineData("PD-USGov", true)]
    [InlineData("CC BY 2.0", true)]
    [InlineData("CC BY-SA 3.0", true)]
    [InlineData("CC BY-NC 4.0", false)]
    [InlineData("CC BY-ND 4.0", false)]
    [InlineData("CC BY-NC-SA 4.0", false)]
    [InlineData("GFDL", false)]
    [InlineData("FAL", false)]
    [InlineData("Copyrighted free use", false)]
    [InlineData("", false)]
    public async Task Commons_pictures_need_an_open_licence(string licence, bool taken)
    {
        _internet.On(Commons, Picture(licence));
        Assert.Equal(taken, (await Find("Wikimedia Commons")).Count == 1);
    }

    [Fact]
    public async Task Commons_pictures_without_the_right_shape_or_rights_are_left_out()
    {
        foreach (var bad in (string[])[Picture(width: 2100, height: 1400), Picture(width: 2600, height: 2600), Picture(width: 9000, height: 2000), Picture(mime: "image/tiff"), Picture(restrictions: "trademarked")])
        {
            _internet.On(Commons, bad);
            Assert.Empty(await Find("Wikimedia Commons"));
        }
    }

    [Fact]
    public async Task Commons_mistakes_are_not_taken_for_an_empty_answer()
    {
        _internet.On(Commons, """{ "error": { "info": "too busy" } }""");
        Assert.Contains("too busy", (await Assert.ThrowsAsync<HttpRequestException>(() => Find("Wikimedia Commons"))).Message, StringComparison.Ordinal);
        _internet.On(Commons, """{ "batchcomplete": true }""");
        Assert.Empty(await Find("Wikimedia Commons"));
    }

    private static string Space(string title = "A bright nebula", string description = "Seen by a telescope.", string? photographer = null, string id = "PIA01", int width = 2400, int height = 1500, string file = "http://nasa/PIA01~large.jpg") =>
        Json(new { collection = new { items = new[] { new { data = new[] { new { nasa_id = id, title, description, photographer } }, links = new[] { new { href = "http://nasa/PIA01~thumb.jpg", width = 640, height = 400 }, new { href = file, width, height } } } } } });

    [Fact]
    public async Task Nasa_gives_pictures_over_a_safe_connection()
    {
        _internet.On(Nasa, Space());
        Assert.Equal(new Shot("nasa-PIA01", false, "A bright nebula", "NASA", "Public domain", "https://www.nasa.gov/nasa-brand-center/images-and-media/", "https://images.nasa.gov/details/PIA01", "NASA", "https://nasa/PIA01~large.jpg", 0), Assert.Single(await Find("NASA", "spiral galaxy")));
        Assert.Contains("q=spiral%20galaxy", Assert.Single(_internet.Asked).Url, StringComparison.Ordinal);
        _internet.On(Nasa, Space(photographer: "Ada Lovelace"));
        Assert.Equal("Ada Lovelace", Assert.Single(await Find("NASA")).By);
    }

    [Fact]
    public async Task Nasa_pictures_that_belong_to_others_or_are_drawn_are_left_out()
    {
        foreach (var bad in (string[])[Space(description: "Copyright Ada"), Space(description: "© Ada"), Space(description: "With the European Space Agency"), Space(photographer: "NASA/ESA"), Space(photographer: "University of Ada"), Space(title: "Artist's concept of a star"), Space(description: "This illustration shows a star"), Space(id: "../a"), Space(width: 1800, height: 1100), Space(width: 5000, height: 3000), Space(width: 2000, height: 2000), Space(file: "http://nasa/a.tif")])
        {
            _internet.On(Nasa, bad);
            Assert.True((await Find("NASA")).Count == 0, bad);
        }
    }

    [Fact]
    public void Every_subject_works_without_a_key()
    {
        Assert.Equal(DailySources.Themes.Count, DailySources.Themes.Select(t => t.Key).Distinct().Count());
        foreach (var theme in DailySources.Themes)
        {
            var free = DailySources.For(theme, false).ToList();
            Assert.NotEmpty(free);
            Assert.DoesNotContain("Pexels", free);
            Assert.Equal(theme.Pexels.Length > 0, DailySources.For(theme, true).First() == "Pexels");
            Assert.All(DailySources.For(theme, true), source => Assert.NotEmpty(DailySources.Words(theme, source)));
        }
    }
}
