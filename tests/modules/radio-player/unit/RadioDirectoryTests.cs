using System.Net;
using System.Text.Json;
using Jellyfin.Plugin.Lounge;
using Jellyfin.Plugin.Lounge.RadioPlayer;
using Xunit;

namespace Lounge.UnitTests.RadioPlayer;

/// <summary>Finding towns and stations, with made-up answers in the shape of the real ones. The names are as they are in the directory.</summary>
public sealed class RadioDirectoryTests
{
    private const string Geo = "https://geocoding-api.open-meteo.com/v1/search", All = "https://all.api.radio-browser.info/json/";

    private static readonly Place _saskatoon = new("Saskatoon", "Saskatchewan", "Canada", "CA", 52.13238, -106.66892);

    private readonly FakeInternet _internet = new();

    private RadioDirectory Directory => new(new Web(_internet));

    private static object Entry(string name, string state = "Saskatchewan", double? lat = null, double? lon = null, string url = "http://radio.example/live", int hls = 0, int bitrate = 64, string code = "CA", Guid? id = null)
        => new { stationuuid = id ?? Guid.NewGuid(), name, state, countrycode = code, url, url_resolved = url, hls, bitrate, geo_lat = lat, geo_long = lon };

    private async Task<List<Station>> Stations(Place place, object[] named, params object[] around)
    {
        _internet.On(All + "stations/search", (request, _) => new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(JsonSerializer.Serialize(request.RequestUri!.Query.Contains("geo_lat", StringComparison.Ordinal) ? around : named))
        });
        return await Directory.Stations(place, CancellationToken.None);
    }

    [Fact]
    public async Task Towns_are_found_and_mountains_are_not()
    {
        _internet.On(Geo, """
            {"results":[
            {"name":"Saskatoon","latitude":52.13238,"longitude":-106.66892,"feature_code":"PPL","country_code":"CA","country":"Canada","admin1":"Saskatchewan"},
            {"name":"Saskatoon Mountain","latitude":49.66672,"longitude":-114.50201,"feature_code":"MT","country_code":"CA","country":"Canada","admin1":"Alberta"}]}
            """);
        Assert.Equal(_saskatoon, Assert.Single(await Directory.Places("saskatoon", CancellationToken.None)));
        Assert.Contains("name=saskatoon", Assert.Single(_internet.Asked).Url, StringComparison.Ordinal);
    }

    [Fact]
    public async Task A_town_that_does_not_exist_gives_nothing()
    {
        _internet.On(Geo, """{"generationtime_ms":0.5}""");
        Assert.Empty(await Directory.Places("xyzzy", CancellationToken.None));
    }

    [Theory]
    [InlineData("CFWD 96.3 \"CRUZ FM\" Saskatoon, SK", "96.3 Cruz FM", "CFWD 96.3", "96.3")]
    [InlineData("CFMC 95.1 \"C95\" Saskatoon, SK -MP3", "C95", "CFMC 95.1", "95.1")]
    [InlineData("CJWW \"Country 600\" Saskatoon, SK", "Country 600", "CJWW", "600")]
    [InlineData("CKOM News/Talk 650 (Saskatoon, SK)", "CKOM News/Talk 650", null, "650")]
    [InlineData("CBC Radio One - Saskatoon, SK (MP3 stream)", "CBC Radio One", null, null)]
    [InlineData("CBC Radio One Saskatoon", "CBC Radio One", null, null)]
    [InlineData("Radio Saskatoon", "Radio Saskatoon", null, null)]
    [InlineData("CFCR Saskatoon Community Radio", "CFCR Saskatoon Community Radio", null, null)]
    [InlineData("Saskatoon", "Saskatoon", null, null)]
    public async Task Stations_get_the_name_that_people_know(string entry, string name, string? about, string? dial)
    {
        var station = Assert.Single(await Stations(_saskatoon, [Entry(entry)]));
        Assert.Equal((name, about, dial, null), (station.Name, station.About, station.Dial, station.Away));
    }

    [Fact]
    public async Task One_station_with_several_entries_is_listed_once_with_the_best_first()
    {
        var found = await Stations(
            _saskatoon,
            [
                Entry("CFMC 95.1 \"C95\" Saskatoon, SK  -AAC", url: "http://a.example/aac", bitrate: 32),
                Entry("CFMC 95.1 \"C95\" Saskatoon, SK -MP3", url: "http://a.example/mp3", bitrate: 48),
                Entry("CBC Radio One Saskatoon", lat: 52.127, lon: -106.6606, url: "https://b.example/list.m3u8", bitrate: 192),
                Entry("CBC Radio One - Saskatoon, SK (MP3 stream)", lat: 52.129, lon: -106.663, url: "https://b.example/mp3", bitrate: 128),
                Entry("CKRM 620 Saskatoon"),
                Entry("620 CKRM The Source Saskatoon")
            ]);
        Assert.Equal(["C95", "CBC Radio One", "CKRM 620"], found.Select(s => s.Name));
        Assert.Equal(["http://a.example/mp3", "http://a.example/aac"], found[0].Feeds.Select(f => f.Url));
        Assert.Equal([false, true], found[1].Feeds.Select(f => f.Hls));
        Assert.Equal(2, found[2].Feeds.Count);
    }

    [Fact]
    public async Task Those_nearby_come_after_the_towns_own_and_say_how_far_away_they_are()
    {
        var found = await Stations(_saskatoon, [Entry("CJMK 98.3 \"98 Cool FM\" Saskatoon, SK")], Entry("Far", lat: 51.4, lon: -106.67), Entry("Middle", lat: 51.7, lon: -106.67), Entry("Suburb", lat: 52.2, lon: -106.6), Entry("Nowhere", lat: 40, lon: -100));
        Assert.Equal([("98 Cool FM", null), ("Suburb", null), ("Middle", 48), ("Far", 81)], found.Select(s => (s.Name, s.Away)));
        Assert.Contains(_internet.Asked, a => a.Url.Contains("geo_distance=300000", StringComparison.Ordinal));
    }

    [Fact]
    public async Task Towns_of_the_same_name_are_told_apart()
    {
        var springfield = new Place("Springfield", "Illinois", "United States", "US", 39.8, -89.64);
        var found = await Stations(
            springfield,
            [
                Entry("WAAA Springfield", "Illinois", code: "US"),
                Entry("WBBB Springfield", "IL", code: "US"),
                Entry("WCCC Springfield", string.Empty, code: "US"),
                Entry("KDDD Springfield", "Missouri", code: "US"),
                Entry("KEEE Springfield", "Illinois", 37.2, -93.3, code: "US"),
                Entry("WFFF Springfielders", "Illinois", code: "US"),
                Entry("WGGG New Springfield", "Illinois", code: "US")
            ]);
        Assert.Equal(["WAAA", "WBBB", "WCCC"], found.Select(s => s.Name[..4]));
    }

    [Fact]
    public async Task Accents_make_no_difference()
    {
        var found = await Stations(new Place("Montréal", "Quebec", "Canada", "CA", 45.5, -73.6), [Entry("Jazz Montreal", "Québec"), Entry("Rock Montréal", "Quebec")]);
        Assert.Equal(2, found.Count);
        Assert.Contains(_internet.Asked, a => a.Url.Contains("name=Montreal", StringComparison.Ordinal));
    }

    [Theory]
    [InlineData("file:///etc/passwd")]
    [InlineData("rtsp://radio.example/live")]
    [InlineData("not an address")]
    public async Task Only_addresses_on_the_web_are_taken(string url) => Assert.Empty(await Stations(_saskatoon, [Entry("Radio Saskatoon", url: url)]));

    [Fact]
    public async Task Another_server_is_asked_when_one_does_not_answer()
    {
        var id = Guid.NewGuid();
        _internet.On(All, "gone", HttpStatusCode.InternalServerError)
            .On("https://de1.api.radio-browser.info/json/stations/byuuid/" + id, JsonSerializer.Serialize(new[] { Entry("Radio", id: id) }));
        Assert.Equal(id, (await Directory.Find(id, CancellationToken.None))!.Id);
        _internet.On("https://de1", "gone", HttpStatusCode.InternalServerError).On("https://fi1", "gone", HttpStatusCode.InternalServerError);
        await Assert.ThrowsAsync<HttpRequestException>(() => Directory.Find(id, CancellationToken.None));
    }

    [Fact]
    public async Task The_same_question_is_only_asked_once_an_hour()
    {
        _internet.On(Geo, """{"results":[]}""");
        var radio = new RadioService(_internet);
        await radio.Places("saskatoon", CancellationToken.None);
        await radio.Places("Saskatoon", CancellationToken.None);
        Assert.Single(_internet.Asked);
    }
}
