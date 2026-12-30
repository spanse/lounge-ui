using System.IO.Compression;
using System.Net;
using System.Text;
using System.Text.Json;
using Jellyfin.Plugin.Lounge;
using Jellyfin.Plugin.Lounge.Curator;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace Lounge.UnitTests.Curator;

/// <summary>Reading each source, with answers in the form that the source gives them.</summary>
public sealed class SourcesTests : IDisposable
{
    private readonly FakeInternet _internet = new();
    private readonly string _folder = Directory.CreateTempSubdirectory("lounge-tests-").FullName;

    private Web Web => new(_internet);

    public void Dispose() => Directory.Delete(_folder, true);

    private static string Codes(GuideShow show) => string.Join(' ', show.Episodes.Select(e => $"{e.Season}x{e.Number}"));

    /* the order of the sources */
    [Fact]
    public void Uses_the_sources_in_the_chosen_order()
    {
        var settings = new PluginConfiguration { ShowSources = "TVmaze,-TMDb,Trakt,AniList" };
        // The ones not named come last. Trakt and the others that need a key wait for it.
        Assert.Equal(["TVmaze", "AniList", "Kitsu", "MyAnimeList"], new SourceChoice(settings).Shows);
        settings.SourceKeys = [new() { Name = "Trakt", First = "abc" }];
        Assert.Equal(["TVmaze", "Trakt", "AniList", "Kitsu", "MyAnimeList"], new SourceChoice(settings).Shows);
    }

    [Theory]
    [InlineData("Nonsense, TVmaze,TVmaze,,-TMDb", "TVmaze,-TMDb,AniList,Kitsu,MyAnimeList,AniDB,TheTVDB,OMDb,Trakt")]
    [InlineData(null, "TMDb,TVmaze,AniList,Kitsu,MyAnimeList,AniDB,TheTVDB,OMDb,Trakt")]
    [InlineData("-,,-", "TMDb,TVmaze,AniList,Kitsu,MyAnimeList,AniDB,TheTVDB,OMDb,Trakt")]
    public void Keeps_only_names_that_it_knows(string? chosen, string kept) => Assert.Equal(kept, SourceChoice.Clean(chosen, SourceChoice.ForShows));

    [Fact]
    public void Starts_with_every_source_that_it_knows()
    {
        var settings = new PluginConfiguration();
        Assert.Equal(settings.ShowSources, string.Join(',', SourceChoice.ForShows.Select(s => s.Name)));
        Assert.Equal(settings.FilmSources, string.Join(',', SourceChoice.ForFilms.Select(s => s.Name)));
    }

    /* reading other sites */
    [Fact]
    public async Task Waits_between_calls_to_one_site()
    {
        _internet.On("example.org", "{}");
        var (web, clock) = (Web, System.Diagnostics.Stopwatch.StartNew());
        await Task.WhenAll(web.Get("https://example.org/1", default), web.Get("https://example.org/2", default));
        Assert.InRange(clock.ElapsedMilliseconds, 200, 5000);
    }

    [Fact]
    public async Task Tries_again_when_a_site_is_busy()
    {
        var calls = 0;
        _internet.On("example.org", (_, _) =>
        {
            var reply = new HttpResponseMessage(calls++ == 0 ? HttpStatusCode.TooManyRequests : HttpStatusCode.OK) { Content = new StringContent("""{ "a": 1 }""") };
            reply.Headers.RetryAfter = new(TimeSpan.FromSeconds(1));
            return reply;
        });
        Assert.Equal(1, Web.Whole((await Web.Get("https://example.org/", default))!.Value, "a"));
        Assert.Equal(2, calls);
    }

    [Fact]
    public async Task Tells_a_missing_page_from_a_refused_key_and_from_an_error()
    {
        _internet.On("refused.org", "no", HttpStatusCode.Unauthorized).On("limit.org", "Request limit reached!", HttpStatusCode.Unauthorized).On("broken.org", "oops", HttpStatusCode.InternalServerError);
        Assert.Null(await Web.Get("https://missing.org/", default));
        await Assert.ThrowsAsync<KeyRefusedException>(() => Web.Get("https://refused.org/", default));
        await Assert.ThrowsAsync<HttpRequestException>(() => Web.Get("https://limit.org/", default));
        await Assert.ThrowsAsync<HttpRequestException>(() => Web.Get("https://broken.org/", default));
    }

    [Fact]
    public async Task Says_nothing_about_the_server_or_who_uses_it()
    {
        _internet.On("example.org", "{}");
        await Web.Get("https://example.org/", default);
        var request = Assert.Single(_internet.Asked).Request;
        Assert.Equal("Lounge/1.0", request.Headers.UserAgent.ToString());
        Assert.Equal(["Accept", "User-Agent"], request.Headers.Select(h => h.Key).Order());
    }

    /* each source */
    [Fact]
    public async Task Reads_TVmaze()
    {
        _internet.On("lookup/shows?thetvdb=77", """{ "id": 5, "name": "Slate", "language": "Japanese", "status": "Ended", "url": "https://www.tvmaze.com/shows/5/slate" }""")
            .On("shows/5/episodes?specials=1", """[{ "season": 1, "number": 1, "name": "Pilot", "airdate": "2015-01-08", "runtime": 42, "url": "https://www.tvmaze.com/episodes/1" }, { "season": 1, "number": null, "name": "Extra", "airdate": "" }]""");
        var show = (await new OpenSources(Web).TvMaze("77", null, "Slate", 2015, default))!;
        Assert.Equal(("Slate", "Japanese", true, "1x1 0x1"), (show.Name, show.Language, show.Ended, Codes(show)));
        Assert.Equal(new GuideEpisode(1, 1, "Pilot", new DateTime(2015, 1, 8, 0, 0, 0, DateTimeKind.Utc), 42, "https://www.tvmaze.com/episodes/1"), show.Episodes[0]);
        Assert.Null(show.Episodes[1].Aired);
    }

    [Fact]
    public async Task Takes_only_a_series_with_the_same_name_and_year_from_a_search()
    {
        _internet.On("search/shows", """[{ "show": { "id": 1, "name": "Slate Road", "premiered": "2015-01-01" } }, { "show": { "id": 2, "name": "Slate", "premiered": "1990-01-01" } }]""").On("/episodes", "[]");
        Assert.Null(await new OpenSources(Web).TvMaze(null, null, "Slate", 2015, default));
    }

    [Fact]
    public async Task Reads_Wikidata_and_leaves_out_a_whole_studio()
    {
        static object Row(string series, string label, int film) => new Dictionary<string, object>
        {
            ["series"] = new { value = "http://www.wikidata.org/entity/" + series }, ["seriesLabel"] = new { value = label }, ["part"] = new { value = "http://www.wikidata.org/entity/Q" + film },
            ["partLabel"] = new { value = "Film " + film }, ["tmdb"] = new { value = $"{film}" }, ["first"] = new { value = "2020-05-01T00:00:00Z" }
        };
        _internet.On("query.wikidata.org", JsonSerializer.Serialize(new { results = new { bindings = new[] { Row("Q1", "Amber series", 10), Row("Q1", "Amber series", 11), Row("Q2", "Pine Studios feature films", 10) } } }));
        var set = Assert.Single(await new OpenSources(Web).Wikidata([10], default));
        Assert.Equal(("Amber series", "https://www.wikidata.org/wiki/Q1"), (set.Name, set.Url));
        Assert.Equal([(10, "https://www.wikidata.org/wiki/Q10"), (11, "https://www.wikidata.org/wiki/Q11")], set.Parts.Select(p => (p.Id, p.Page)));
        Assert.Contains("10", WebUtility.UrlDecode(_internet.Asked[0].Body), StringComparison.Ordinal);
    }

    [Fact]
    public async Task Reads_TheTVDB()
    {
        _internet.On("/login", (_, body) => new(body == """{"apikey":"key","pin":"pin"}""" ? HttpStatusCode.OK : HttpStatusCode.Unauthorized) { Content = new StringContent("""{ "data": { "token": "pass" } }""") })
            .On("series/77/extended", """{ "data": { "name": "スレート", "slug": "slate", "originalLanguage": "jpn", "status": { "name": "Ended" } } }""")
            .On("episodes/default/eng?page=0", """{ "data": { "name": "Slate", "episodes": [{ "id": 9, "seasonNumber": 1, "number": 1, "name": "Pilot", "aired": "2015-01-08", "runtime": 24 }] }, "links": { "next": "more" } }""")
            .On("episodes/default/eng?page=1", """{ "data": { "episodes": [{ "id": 10, "seasonNumber": 1, "number": 2, "name": null, "aired": null }] }, "links": { "next": null } }""");
        var show = (await new KeySources(Web).Tvdb(new() { First = "key", Second = "pin" }, "77", null, default))!;
        Assert.Equal(("Slate", "jpn", true, "1x1 1x2"), (show.Name, show.Language, show.Ended, Codes(show)));
        Assert.Equal("https://thetvdb.com/series/slate/episodes/9", show.Page(show.Episodes[0]));
        Assert.All(_internet.Asked.Skip(1), a => Assert.Equal("Bearer pass", a.Request.Headers.Authorization!.ToString()));
    }

    [Fact]
    public async Task Reads_OMDb_season_by_season()
    {
        _internet.On("Season=1", """{ "Response": "True", "Title": "Slate", "totalSeasons": "2", "Episodes": [{ "Title": "Pilot", "Released": "2015-01-08", "Episode": "1", "imdbID": "tt1" }] }""")
            .On("Season=2", """{ "Response": "True", "Title": "Slate", "totalSeasons": "2", "Episodes": [{ "Title": "Next", "Released": "N/A", "Episode": "1", "imdbID": "tt2" }, { "Title": "?", "Released": "N/A", "Episode": "N/A", "imdbID": "tt3" }] }""");
        var show = (await new KeySources(Web).Omdb(new() { First = "key" }, "tt0", default))!;
        Assert.Equal(("1x1 2x1", false), (Codes(show), show.Specials));
        Assert.Null(show.Episodes[1].Aired);
    }

    [Fact]
    public async Task Reads_Trakt()
    {
        _internet.On("search/tvdb/77", """[{ "show": { "ids": { "slug": "slate" } } }]""")
            .On("shows/slate?", """{ "title": "Slate", "language": "en", "status": "returning series", "ids": { "slug": "slate" } }""")
            .On("shows/slate/seasons", """[{ "episodes": [{ "season": 0, "number": 1, "title": "Extra", "first_aired": "2015-06-01T20:00:00.000Z", "runtime": 10 }] }, { "episodes": [{ "season": 1, "number": 1, "title": "Pilot", "first_aired": null }] }]""");
        var show = (await new KeySources(Web).Trakt(new() { First = "id" }, "77", null, default))!;
        Assert.Equal(("Slate", false, "0x1 1x1"), (show.Name, show.Ended, Codes(show)));
        Assert.Equal("https://trakt.tv/shows/slate/seasons/1/episodes/1", show.Page(show.Episodes[1]));
        Assert.All(_internet.Asked, a => Assert.Equal(["id"], a.Request.Headers.GetValues("trakt-api-key")));
    }

    // The second run is season 2 on TheTVDB, and episodes 3 and 4 of season 1 on TMDb.
    private static readonly List<AnimeEntry> _runs =
    [
        new("TV", 1, 11, 21, 31, null, 7, 77, 1, 0, 1, 0),
        new("TV", 2, 12, 22, 32, null, 7, 77, 1, 2, 2, 0)
    ];

    [Fact]
    public async Task Reads_the_list_of_anime_ids()
    {
        _internet.On("anime-list-mini.json", """[{ "type": "TV", "anidb_id": 1, "anilist_id": 11, "themoviedb_id": { "tv": 7 }, "tvdb_id": 77, "season": { "tvdb": 2, "tmdb": 1 }, "episode_offset": { "tmdb": 12 } }, { "type": "MOVIE", "themoviedb_id": { "movie": [900] } }, { "type": "TV", "anidb_id": 5 }]""");
        var l = await new AnimeSources(Web).List(default);
        Assert.Equal([new AnimeEntry("TV", 1, 11, null, null, null, 7, 77, 1, 12, 2, 0), new AnimeEntry("MOVIE", null, null, null, null, 900, null, null, null, 0, null, 0)], l);
    }

    private static void Numbered(AnimeShow? show)
    {
        Assert.NotNull(show);
        Assert.Equal("1x1 1x2 1x3 1x4", Codes(show.ByTmdb));
        Assert.Equal("1x1 1x2 2x1 2x2", Codes(show.ByTvdb));
        Assert.All(show.ByTmdb.Episodes, e => Assert.NotNull(e.Aired));
        Assert.Equal(("Slate", true), (show.ByTmdb.Name, show.ByTmdb.Ended));
    }

    [Fact]
    public async Task Reads_AniList()
    {
        static string Media(int id, string name, int year) => $$"""{ "id": {{id}}, "title": { "romaji": "x", "english": "{{name}}" }, "episodes": 2, "status": "FINISHED", "duration": 24, "countryOfOrigin": "JP", "siteUrl": "https://anilist.co/anime/{{id}}", "startDate": { "year": {{year}}, "month": 1, "day": 1 }, "endDate": { "year": {{year}}, "month": 1, "day": 8 }, "nextAiringEpisode": null, "airingSchedule": { "nodes": [] } }""";
        _internet.On("graphql.anilist.co", $$"""{ "data": { "Page": { "media": [{{Media(11, "Slate", 2015)}}, {{Media(12, "Slate 2", 2016)}}] } } }""");
        Numbered(await new AnimeSources(Web).Show(SourceChoice.AniList, _runs, null, default));
    }

    [Fact]
    public async Task Reads_Kitsu()
    {
        static string About(string name, int year) => $$"""{ "slug": "slate", "titles": { "canonical": "x", "localized": { "en": "{{name}}" } }, "episodeCount": 2, "episodeLength": 1440, "startDate": "{{year}}-01-01", "endDate": "{{year}}-01-08", "status": "FINISHED", "episodes": { "nodes": [{ "number": 1, "titles": { "localized": { "en-us": "Pilot" } }, "releasedAt": "{{year}}-01-01", "length": 1440 }] } }""";
        _internet.On("kitsu.io/api/graphql", $$"""{ "data": { "a21": {{About("Slate", 2015)}}, "a22": {{About("Slate 2", 2016)}} } }""");
        var show = await new AnimeSources(Web).Show(SourceChoice.Kitsu, _runs, null, default);
        Numbered(show);
        Assert.Equal(("Pilot", 24), (show!.ByTmdb.Episodes[0].Name, show.ByTmdb.Episodes[0].Minutes));
    }

    [Fact]
    public async Task Reads_MyAnimeList()
    {
        _internet.On("anime/31", """{ "data": { "url": "https://myanimelist.net/anime/31", "title": "x", "title_english": "Slate", "episodes": 2, "status": "Finished Airing", "aired": { "from": "2015-01-01T00:00:00+00:00", "to": "2015-01-08T00:00:00+00:00" } } }""")
            .On("anime/31/episodes", """{ "data": [{ "mal_id": 1, "title": "Episode 1", "aired": "2015-01-01T00:00:00+00:00" }], "pagination": { "has_next_page": false } }""");
        var show = (await new AnimeSources(Web).Show(SourceChoice.MyAnimeList, [_runs[0]], null, default))!.ByTmdb;
        Assert.Equal(("Slate", "1x1 1x2"), (show.Name, Codes(show)));
        // "Episode 1" says no more than the number does.
        Assert.Equal(string.Empty, show.Episodes[0].Name);
    }

    private const string AniDb = """
        <anime id="1"><episodecount>2</episodecount><startdate>2015-01-01</startdate><enddate>2015-01-08</enddate>
        <titles><title xml:lang="x-jat" type="main">x</title><title xml:lang="en" type="official">Slate</title></titles>
        <episodes><episode id="4"><epno type="1">1</epno><length>25</length><airdate>2015-01-01</airdate><title xml:lang="en">Pilot</title></episode>
        <episode id="5"><epno type="2">S1</epno><airdate>2015-01-02</airdate></episode></episodes></anime>
        """;

    [Fact]
    public async Task Reads_AniDB_which_always_answers_compressed()
    {
        using var packed = new MemoryStream();
        using (var zip = new GZipStream(packed, CompressionMode.Compress, true))
        {
            zip.Write(Encoding.UTF8.GetBytes(AniDb));
        }

        _internet.On("api.anidb.net", (_, _) => new(HttpStatusCode.OK) { Content = new ByteArrayContent(packed.ToArray()) });
        var show = (await new AnimeSources(Web).Show(SourceChoice.AniDb, [_runs[0]], new() { First = "lounge", Second = "2" }, default))!.ByTmdb;
        Assert.Equal(("Slate", "1x1 1x2", "Pilot"), (show.Name, Codes(show), show.Episodes[0].Name));
        Assert.Contains("client=lounge&clientver=2", _internet.Asked[0].Url, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("<error>client version missing or invalid</error>", typeof(KeyRefusedException))]
    [InlineData("<error>Banned</error>", typeof(HttpRequestException))]
    public async Task Understands_what_AniDB_refuses(string answer, Type error)
    {
        _internet.On("api.anidb.net", answer);
        await Assert.ThrowsAsync(error, () => new AnimeSources(Web).AniDb(1, new() { First = "lounge" }, default));
    }

    [Fact]
    public void Leaves_specials_out_of_the_runs_of_an_anime()
    {
        var special = _runs[0] with { Type = "OVA", TvdbSeason = 0 };
        Assert.Equal(_runs, AnimeSources.Runs([.. _runs, special, _runs[0] with { Type = "SPECIAL" }]));
    }

    /* keeping the answers */
    private Guide Guide(FakeTmdb tmdb, bool isFresh = false)
    {
        var guide = new Guide(tmdb.With(_internet), NullLogger<Guide>.Instance, _folder);
        guide.Begin(default);
        guide.Fresh = isFresh;
        return guide;
    }

    [Fact]
    public async Task Keeps_an_answer_over_a_restart()
    {
        var tmdb = new FakeTmdb { Films = { [1] = new() { Title = "Amber", ReleaseDate = new DateTime(2020, 5, 1), Runtime = 100 } } };
        var guide = Guide(tmdb);
        var film = await guide.Film(1, default);
        Assert.Equal(new GuideFilm("Amber", 2020, null, 100, null, new DateTime(2020, 5, 1)), film);
        guide.Save(true);
        tmdb.Down = true;
        Assert.Equal(film, await Guide(tmdb).Film(1, default));
        Assert.Equal(1, tmdb.Calls);
    }

    // An answer from some time ago.
    private void Kept(string key, object answer, double days)
        => File.WriteAllText(Path.Combine(_folder, "guide.json"), JsonSerializer.Serialize(new Dictionary<string, object> { [key] = new { At = DateTime.UtcNow.AddDays(-days), Answer = answer } }));

    [Theory]
    // On its own, a film is asked for again after two weeks.
    [InlineData(10, false, 0)]
    [InlineData(20, false, 1)]
    // By hand after a day, and not each time it is pressed.
    [InlineData(2, true, 1)]
    [InlineData(0.5, true, 0)]
    public async Task Asks_again_when_an_answer_is_old(double days, bool byHand, int calls)
    {
        Kept("film-1", new GuideFilm("Amber", 2020, "en", 100, null), days);
        var tmdb = new FakeTmdb();
        await Guide(tmdb, byHand).Film(1, default);
        Assert.Equal(calls, tmdb.Calls);
    }

    [Theory]
    [InlineData(false, 0.1, 1)]
    [InlineData(false, 0.02, 0)]
    // A series that has ended does not change any more.
    [InlineData(true, 0.1, 0)]
    public async Task Asks_again_by_hand_for_a_series_that_goes_on(bool ended, double days, int calls)
    {
        Kept("series-1", new GuideShow("Slate", "en", ended, []), days);
        var tmdb = new FakeTmdb();
        await Guide(tmdb, true).Show(1, null, default);
        Assert.Equal(calls, tmdb.Calls);
    }

    [Fact]
    public async Task Drops_an_answer_that_no_title_needs_any_more()
    {
        Kept("film-1", new GuideFilm("Amber", 2020, "en", 100, null), 40);
        // Not after a check that did not get to the end.
        Guide(new FakeTmdb()).Save(false);
        var tmdb = new FakeTmdb { Down = true };
        var guide = Guide(tmdb);
        Assert.NotNull(await guide.Film(1, default));
        guide.Save(true);
        Guide(tmdb).Save(true);
        Assert.Null(await Guide(tmdb).Film(1, default));
    }

    [Fact]
    public async Task Asks_again_when_a_kept_answer_has_another_form()
    {
        Kept("film-1", new[] { 1, 2 }, 1);
        var tmdb = new FakeTmdb { Films = { [1] = new() { Title = "Amber" } } };
        Assert.Equal("Amber", (await Guide(tmdb).Film(1, default))?.Title);
    }

    [Fact]
    public async Task Asks_twice_when_a_connection_is_lost()
    {
        var tmdb = new FakeTmdb { Films = { [1] = new() { Title = "Amber" } }, Hiccups = 1 };
        var guide = Guide(tmdb);
        Assert.Equal("Amber", (await guide.Film(1, default))?.Title);
        Assert.Empty(guide.Failed);
    }

    [Fact]
    public async Task Goes_on_when_a_site_takes_too_long()
    {
        _internet.On("query.wikidata.org", (_, _) => throw new TaskCanceledException());
        var guide = Guide(new FakeTmdb());
        Assert.Empty(await guide.Wikidata(new HashSet<int> { 1 }, default));
        Assert.Equal(["Wikidata"], guide.Failed);

        // Unless it was told to stop.
        using var stop = new CancellationTokenSource();
        guide.Begin(stop.Token);
        await stop.CancelAsync();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => guide.Wikidata(new HashSet<int> { 1 }, stop.Token));
    }

    [Fact]
    public async Task Asks_only_for_the_lot_with_a_new_film()
    {
        _internet.On("query.wikidata.org", """{ "results": { "bindings": [] } }""");
        var films = Enumerable.Range(1, 250).ToHashSet();
        var guide = Guide(new FakeTmdb());
        await guide.Wikidata(films, default);
        var before = _internet.Asked.Count;
        Assert.Equal(4, before);
        films.Add(1000);
        await guide.Wikidata(films, default);
        Assert.Equal(before + 1, _internet.Asked.Count);
    }

    [Fact]
    public async Task Prefers_an_old_answer_to_none()
    {
        Kept("film-1", new GuideFilm("Amber", 2020, "en", 100, null), 100);
        var tmdb = new FakeTmdb { Down = true };
        var guide = Guide(tmdb);
        Assert.Equal("Amber", (await guide.Film(1, default))!.Title);
        Assert.Equal(1, tmdb.Calls);
        Assert.Equal(["TMDb"], guide.Failed);
    }

    [Fact]
    public async Task Stops_asking_TMDb_after_five_failures()
    {
        var tmdb = new FakeTmdb { Down = true };
        var guide = Guide(tmdb);
        for (var i = 0; i < 10; i++)
        {
            await guide.Film(i, default);
        }

        Assert.True(guide.Down);
        Assert.Equal(5, tmdb.Calls);
    }

    [Fact]
    public async Task Stops_asking_a_source_that_refused_its_key()
    {
        _internet.On("omdbapi.com", "{}", HttpStatusCode.Unauthorized);
        var guide = Guide(new FakeTmdb());
        Assert.Null(await guide.Keyed(SourceChoice.Omdb, new() { First = "bad" }, null, "tt1", default));
        Assert.Null(await guide.Keyed(SourceChoice.Omdb, new() { First = "bad" }, null, "tt2", default));
        Assert.Single(_internet.Asked);
        Assert.Equal(["OMDb"], guide.Refused);
        Assert.Empty(guide.Failed);
    }

    [Theory]
    [InlineData(HttpStatusCode.OK, true)]
    [InlineData(HttpStatusCode.Unauthorized, false)]
    [InlineData(HttpStatusCode.InternalServerError, null)]
    public async Task Tries_a_key(HttpStatusCode answer, bool? works)
    {
        _internet.On("api.trakt.tv", "{}", answer);
        Assert.Equal(works, await Guide(new FakeTmdb()).Try(SourceChoice.Trakt, new() { First = "id" }, default));
    }

    [Fact]
    public void Starts_again_when_the_kept_answers_cannot_be_read()
    {
        File.WriteAllText(Path.Combine(_folder, "guide.json"), "{ broken");
        Assert.False(Guide(new FakeTmdb()).Down);
    }
}
