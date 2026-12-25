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

    private static readonly Place _springfield = new("Springfield", "Illinois", "United States", "US", 39.80172, -89.64371);

    private readonly FakeInternet _internet = new();

    private RadioDirectory Directory => new(new Web(_internet));

    private static object Entry(string name, string state = "Illinois", double? lat = null, double? lon = null, string url = "http://radio.example/live", int hls = 0, int bitrate = 64, string code = "US", Guid? id = null, string? country = null)
        => new { stationuuid = id ?? Guid.NewGuid(), name, state, countrycode = code, country, url, url_resolved = url, hls, bitrate, geo_lat = lat, geo_long = lon };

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
            {"name":"Springfield","latitude":39.80172,"longitude":-89.64371,"feature_code":"PPLA","country_code":"US","country":"United States","admin1":"Illinois"},
            {"name":"Springfield Mountain","latitude":45.1,"longitude":-110.5,"feature_code":"MT","country_code":"US","country":"United States","admin1":"Montana"}]}
            """);
        Assert.Equal(_springfield, Assert.Single(await Directory.Places("springfield", CancellationToken.None)));
        Assert.Contains("name=springfield", Assert.Single(_internet.Asked).Url, StringComparison.Ordinal);
    }

    // Open-Meteo only knows names, and finds nothing for "Springfield, Illinois".
    [Theory]
    [InlineData("Springfield", "Illinois|Missouri|Queensland")]
    [InlineData("Springfield, Illinois", "Illinois")]
    [InlineData("springfield,IL", "Illinois")]
    [InlineData("Springfield, IL, USA", "Illinois")]
    [InlineData("Springfield Illinois", "Illinois")]
    [InlineData("Springfield, United States", "Illinois|Missouri")]
    [InlineData("Springfield, QLD", "Queensland")]
    [InlineData("Springfield, Atlantis", "Illinois|Missouri|Queensland")]
    [InlineData("Saskatoon, Saskatchewan", "Saskatchewan")]
    [InlineData("Saskatoon, SK", "Saskatchewan")]
    [InlineData("Saskatoon, Sask.", "Saskatchewan")]
    [InlineData("Saskatoon SK", "Saskatchewan")]
    [InlineData("Montréal, QC", "Quebec")]
    [InlineData("Montreal, Québec", "Quebec")]
    [InlineData("Munich, Germany", "Bavaria")]
    [InlineData("München, Bayern", "Bavaria")]
    [InlineData("München, Deutschland", "Bavaria")]
    [InlineData("Köln, NRW", "North Rhine-Westphalia")]
    [InlineData("Bath, UK", "England")]
    [InlineData(" , ", "")]
    [InlineData("Nowhere Special", "")]
    public async Task A_town_can_say_where_it_is(string words, string regions)
    {
        (string Name, string Own, string Region, string OwnRegion, string Code, string Country, string OwnCountry)[] towns =
        [
            ("Springfield", "", "Illinois", "", "US", "United States", ""), ("Springfield", "", "Missouri", "", "US", "United States", ""),
            ("Springfield", "", "Queensland", "", "AU", "Australia", ""), ("Saskatoon", "", "Saskatchewan", "", "CA", "Canada", ""),
            ("Montreal", "Montréal", "Quebec", "Québec", "CA", "Canada", ""), ("Munich", "München", "Bavaria", "Bayern", "DE", "Germany", "Deutschland"),
            ("Cologne", "Köln", "North Rhine-Westphalia", "Nordrhein-Westfalen", "DE", "Germany", "Deutschland"), ("Bath", "", "England", "", "GB", "United Kingdom", "")
        ];
        _internet.On(Geo, (request, _) =>
        {
            var query = System.Web.HttpUtility.ParseQueryString(request.RequestUri!.Query);
            string Say(string english, string own) => query["language"] == "de" && own.Length > 0 ? own : english;
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(JsonSerializer.Serialize(new
                {
                    results = towns.Select((t, i) => (Town: t, Id: i)).Where(t => new[] { t.Town.Name, t.Town.Own }.Contains(query["name"], StringComparer.OrdinalIgnoreCase)).Select(t => new
                    {
                        id = t.Id,
                        name = Say(t.Town.Name, t.Town.Own),
                        latitude = 10.0 + t.Id,
                        longitude = 10.0,
                        feature_code = "PPL",
                        country_code = t.Town.Code,
                        country = Say(t.Town.Country, t.Town.OwnCountry),
                        admin1 = Say(t.Town.Region, t.Town.OwnRegion)
                    })
                }))
            };
        });
        Assert.Equal(regions, string.Join('|', (await Directory.Places(words, CancellationToken.None)).Select(p => p.Region)));
    }

    [Fact]
    public async Task A_town_that_does_not_exist_gives_nothing()
    {
        _internet.On(Geo, """{"generationtime_ms":0.5}""");
        Assert.Empty(await Directory.Places("xyzzy", CancellationToken.None));
    }

    [Theory]
    [InlineData("WXYW 96.3 \"WAVE FM\" Springfield, IL", "96.3 Wave FM", "WXYW 96.3", "96.3")]
    [InlineData("WXYZ 95.1 \"Sun 95\" Springfield, IL -MP3", "Sun 95", "WXYZ 95.1", "95.1")]
    [InlineData("WXYC \"Country 600\" Springfield, IL", "Country 600", "WXYC", "600")]
    [InlineData("WXYT News/Talk 650 (Springfield, IL)", "WXYT News/Talk 650", null, "650")]
    [InlineData("Classic Rock - Springfield, IL (MP3 stream)", "Classic Rock", null, null)]
    [InlineData("Classic Rock Springfield", "Classic Rock", null, null)]
    [InlineData("Radio Springfield", "Radio Springfield", null, null)]
    [InlineData("WXYR Springfield Community Radio", "WXYR Springfield Community Radio", null, null)]
    [InlineData("Springfield", "Springfield", null, null)]
    public async Task Stations_get_the_name_that_people_know(string entry, string name, string? about, string? dial)
    {
        var station = Assert.Single(await Stations(_springfield, [Entry(entry)]));
        Assert.Equal((name, about, dial, null), (station.Name, station.About, station.Dial, station.Away));
    }

    [Fact]
    public async Task One_station_with_several_entries_is_listed_once_with_the_best_first()
    {
        var found = await Stations(
            _springfield,
            [
                Entry("WXYZ 95.1 \"Sun 95\" Springfield, IL  -AAC", url: "http://a.example/aac", bitrate: 32),
                Entry("WXYZ 95.1 \"Sun 95\" Springfield, IL -MP3", url: "http://a.example/mp3", bitrate: 48),
                Entry("Classic Rock Springfield", lat: 39.80, lon: -89.64, url: "https://b.example/list.m3u8", bitrate: 192),
                Entry("Classic Rock - Springfield, IL (MP3 stream)", lat: 39.81, lon: -89.65, url: "https://b.example/mp3", bitrate: 128),
                Entry("WXYK 620 Springfield"),
                Entry("620 WXYK The Source Springfield")
            ]);
        Assert.Equal(["Sun 95", "Classic Rock", "WXYK 620"], found.Select(s => s.Name));
        Assert.Equal(["http://a.example/mp3", "http://a.example/aac"], found[0].Feeds.Select(f => f.Url));
        Assert.Equal([false, true], found[1].Feeds.Select(f => f.Hls));
        Assert.Equal(2, found[2].Feeds.Count);
    }

    [Fact]
    public async Task Those_nearby_come_after_the_towns_own_and_say_how_far_away_they_are()
    {
        var found = await Stations(_springfield, [Entry("WXYJ 98.3 \"98 Cool FM\" Springfield, IL")], Entry("Far", lat: 39.07, lon: -89.64), Entry("Middle", lat: 39.37, lon: -89.64), Entry("Suburb", lat: 39.87, lon: -89.6), Entry("Nowhere", lat: 40, lon: -110));
        Assert.Equal([("98 Cool FM", null), ("Suburb", null), ("Middle", 48), ("Far", 81)], found.Select(s => (s.Name, s.Away)));
        Assert.Contains(_internet.Asked, a => a.Url.Contains("geo_distance=300000", StringComparison.Ordinal));
    }

    [Fact]
    public async Task Towns_of_the_same_name_are_told_apart()
    {
        var found = await Stations(
            _springfield,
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
        var found = await Stations(new Place("Montréal", "Quebec", "Canada", "CA", 45.5, -73.6), [Entry("Jazz Montreal", "Québec", code: "CA"), Entry("Rock Montréal", "Quebec", code: "CA")]);
        Assert.Equal(2, found.Count);
        Assert.Contains(_internet.Asked, a => a.Url.Contains("name=Montreal", StringComparison.Ordinal));
    }

    [Theory]
    [InlineData("Rome", "IT", 41.9, 12.5, "Roma", "it", "Classica Roma", "Classica Roma")]
    [InlineData("Munich", "DE", 48.1, 11.6, "München", "de", "Radio Beispiel München", "Radio Beispiel")]
    [InlineData("Beijing", "CN", 39.9, 116.4, "北京", "zh", "北京音乐广播", "北京音乐广播")]
    public async Task Towns_are_also_looked_for_by_the_name_their_people_use(string english, string code, double lat, double lon, string local, string language, string entries, string expected)
    {
        _internet.On(Geo, (request, _) => new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(JsonSerializer.Serialize(new { results = new[] { new { name = "Elsewhere", latitude = 1.0, longitude = 1.0 }, new { name = request.RequestUri!.Query.Contains($"language={language}&", StringComparison.Ordinal) ? local : english, latitude = lat, longitude = lon } } }))
        });
        var found = await Stations(new Place(english, null, null, code, lat, lon), [.. entries.Split('|').Select(e => Entry(e, string.Empty, code: code))]);
        Assert.Equal([expected], found.Select(s => s.Name));
        Assert.Contains(_internet.Asked, a => a.Url.Contains("&name=" + Uri.EscapeDataString(local), StringComparison.Ordinal) && a.Url.Contains("countrycode", StringComparison.Ordinal));
    }

    [Theory]
    [InlineData(-89.6, "Radio 610", "610")]
    [InlineData(-89.6, "Radio 612", null)]
    [InlineData(151.2, "Radio 612", "612")]
    [InlineData(151.2, "Radio 702kHz", "702")]
    [InlineData(13.4, "Radio 1000", null)]
    [InlineData(139.7, "Radio 80.0", "80.0")]
    public async Task Frequencies_are_those_of_that_part_of_the_world(double lon, string entry, string? dial)
        => Assert.Equal(dial, Assert.Single(await Stations(new Place("Town", null, null, "ZZ", 10, lon), [], Entry(entry, lat: 10, lon: lon))).Dial);

    [Theory]
    [InlineData("MX", "La Buena 101.9 - XHAB-FM", "XHAB 101.9 FM", 1)]
    [InlineData("US", "WAVE 95.1 The Hits", "95.1 WAVE", 1)]
    [InlineData("US", "WAVE Jazz", "WAVE Rock", 2)]
    [InlineData("US", "WAVE 95.1", "WAVE 95.1 HD2 Rock", 2)]
    [InlineData("DE", "WAVE 95.1 Pop", "WAVE 95.1 Rock", 2)]
    public async Task Call_signs_tell_that_entries_are_one_station(string code, string one, string other, int stations)
        => Assert.Equal(stations, (await Stations(new Place("Town", null, null, code, 20, -100), [], Entry(one, lat: 20, lon: -100, code: code), Entry(other, lat: 20, lon: -100, code: code))).Count);

    [Theory]
    [InlineData("file:///etc/passwd")]
    [InlineData("rtsp://radio.example/live")]
    [InlineData("not an address")]
    public async Task Only_addresses_on_the_web_are_taken(string url) => Assert.Empty(await Stations(_springfield, [Entry("Radio Springfield", url: url)]));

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
        await radio.Places("springfield", CancellationToken.None);
        await radio.Places("Springfield", CancellationToken.None);
        Assert.Single(_internet.Asked);
    }
}
