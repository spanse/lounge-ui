using System.Text.Json;
using Jellyfin.Plugin.Lounge.Curator;
using MediaBrowser.Controller.Entities;
using MediaBrowser.Model.Entities;
using Xunit;

namespace Lounge.UnitTests.Curator;

/// <summary>
/// Every kind of problem, each in a small library where that is the only thing wrong. A test here fails when a problem is
/// missed, and also when something else is reported that is in order.
/// </summary>
public sealed class ChecksTests : IDisposable
{
    private readonly Library _library = new();

    /// <summary>Gets a library for each problem, under the names of its kind and group. The page has words for the same list.</summary>
    private static readonly Dictionary<string, Action<Library>> _problems = new()
    {
        /* what is missing */
        ["episodes-all"] = l => l.Episode(l.Show("Slate", 3), 1, null, "Slate Interview.mkv"),
        ["episodes-seasons"] = l => l.Fill(l.Show("Slate", 3, 3), (2, 1), (2, 2), (2, 3)),
        ["episodes-some"] = l => l.Fill(l.Show("Slate", 6), (1, 2), (1, 4)),
        ["episodes-numbers"] = l =>
        {
            var show = l.Show("Slate", 10, 10);
            l.Fill(show, (1, 2), (2, 7), (2, 8), (2, 9), (2, 10));
            foreach (var n in new[] { 31, 32, 33, 34 })
            {
                l.Episode(show, 2, n);
            }
        },
        ["episodes-extra"] = l =>
        {
            var show = l.Show("Slate", 2);
            l.Fill(show);
            show.ProviderIds["Tvdb"] = "77";
            l.Settings.ShowSources = Library.Only(SourceChoice.ForShows, SourceChoice.Tmdb, SourceChoice.TvMaze);
            l.Settings.CompareAllSources = true;
            l.Internet.On("lookup/shows?thetvdb=77", """{ "id": 5, "name": "Slate", "language": "English", "status": "Ended", "url": "https://www.tvmaze.com/shows/5" }""")
                .On("shows/5/episodes", """[{ "season": 1, "number": 1, "name": "One", "airdate": "2015-01-08" }, { "season": 1, "number": 2, "name": "Two", "airdate": "2015-01-15" }, { "season": 1, "number": 3, "name": "Unaired pilot", "airdate": "2015-02-01" }]""");
        },
        ["films-"] = l => Set(l, l.Film("Amber"), ("Amber Returns", new DateTime(2022, 1, 1))),
        ["films-other"] = l =>
        {
            var film = l.Film("Amber");
            l.Settings.FilmSources = Library.Only(SourceChoice.ForFilms, SourceChoice.Tmdb, SourceChoice.Wikidata);
            l.Internet.On("query.wikidata.org", Wikidata((Library.Id(film), "Amber", "2020-05-01"), (900, "Amber Returns", "2022-01-01")));
        },
        ["specials-full"] = l => Special(l, 45),
        ["specials-short"] = l => Special(l, 5),
        ["specials-unknown"] = l => Special(l, null),
        ["upcoming-shows"] = l =>
        {
            var show = l.Show("Slate", 3);
            l.Tmdb.Shows[Library.Id(show)].Seasons[0].Episodes[2].AirDate = Library.Today.AddDays(10);
            l.Fill(show);
        },
        ["upcoming-films"] = l => Set(l, l.Film("Amber"), ("Amber Returns", Library.Today.AddDays(100))),

        /* on the disk */
        ["unseen-packed"] = l =>
        {
            l.Touch("Films/Cobalt (2021)/cobalt.part01.rar", 60_000_000);
            l.Touch("Films/Cobalt (2021)/cobalt.part02.rar", 60_000_000);
        },
        ["unseen-files"] = l => l.Touch("Films/Cobalt (2021)/Cobalt (2021).mkv"),
        ["unseen-discs"] = l =>
        {
            var show = l.Show("Slate", 2);
            l.Fill(show);
            var disc = l.Episode(show, 1, 1, "Slate Disc.iso");
            (disc.IndexNumber, disc.VideoType) = (null, VideoType.Iso);
        },
        ["duplicates-archives"] = l => l.Touch("Films/Amber (2020)/amber.rar", 60_000_000),
        ["duplicates-discs"] = l =>
        {
            var film = l.Film("Cobalt", 2021, "Films/Cobalt (2021)/BDMV/index.bdmv");
            (film.Path, film.VideoType) = (l.Full("Films/Cobalt (2021)"), VideoType.BluRay);
            l.Touch("Films/Cobalt (2021)/Bonus/BDMV/index.bdmv");
        },
        ["other-parts"] = l => l.Touch("Films/Cobalt (2021)/Cobalt.mkv.part"),
        ["other-gone"] = l => File.Delete(l.Film("Cobalt", 2021).Path),
        ["unchecked-folder"] = l =>
        {
            foreach (var d in Directory.GetFileSystemEntries(l.Full("Shows")))
            {
                File.Delete(d);
            }
        },

        /* matches */
        ["match-none"] = l =>
        {
            l.Film("Cobalt", 2021).ProviderIds.Clear();
            l.Settings.FilmSources = Library.Only(SourceChoice.ForFilms);
        },
        ["match-name"] = l => l.Film("Cobalt", 2021, "Films/Copper Canyon (2021)/Copper Canyon (2021).mkv"),
        ["match-length"] = l => l.Film("Cobalt", 2021, "Films/Cobalt/Cobalt.mkv").RunTimeTicks = TimeSpan.FromMinutes(70).Ticks,
        ["match-numbers"] = l =>
        {
            var show = l.Show("Slate", 2);
            foreach (var n in Enumerable.Range(20, 10).Append(1))
            {
                l.Episode(show, 1, n);
            }
        },
        ["match-misread"] = l =>
        {
            var show = l.Show("Slate", 4);
            l.Fill(show, (1, 4));
            l.Episode(show, 1, 7, "Slate S01E04.mkv");
        },
        ["match-seasons"] = l =>
        {
            var show = l.Show("Slate", 2, 2);
            l.Episode(show, 1, 1);
            l.Episode(show, 1, 2);
            foreach (var n in new[] { 1, 2 })
            {
                l.Episode(show, 2, n, folder: "Season 03");
            }
        },
        ["match-clash"] = l =>
        {
            var show = l.Show("Slate", 4);
            l.Fill(show);
            l.Episode(show, 1, 4, "Slate S01E04 Another Story Entirely.mkv", "Another Story Entirely");
            l.Episode(show, 1, 4, "Slate S01E04 Some Different Tale.mkv", "Some Different Tale");
        },
        ["match-shift"] = l =>
        {
            var show = l.Show("Slate", 4);
            l.Fill(show, (1, 4));
            l.Episode(show, 1, 4, $"Slate S01E04 {Library.Title(1, 1)}.mkv", Library.Title(1, 2));
        },
        ["match-titles"] = l =>
        {
            var show = l.Show("Slate", 4);
            l.Fill(show, (1, 4));
            l.Episode(show, 1, 4, "Slate S01E04 Sous la Mer.mkv");
        },

        /* details and artwork */
        ["details-about"] = l => l.Film("Cobalt", 2021).Overview = string.Empty,
        ["details-number"] = l =>
        {
            var show = l.Show("Slate", 2);
            l.Fill(show);
            l.Episode(show, 1, null, "Slate Interview.mkv");
        },
        ["artwork-none"] = l => l.Film("Cobalt", 2021).ImageInfos = [],
        ["artwork-frame"] = l => l.Film("Cobalt", 2021).ImageInfos[0].Width = 900,
        ["artwork-seasons"] = l =>
        {
            var show = l.Show("Slate", 2);
            l.Fill(show);
            l.Seasons(show).Single().ImageInfos = [];
        },

        /* languages */
        ["audio-none"] = l => Tracks(l, "ja", "jpn", "eng"),
        ["audio-label"] = l => Tracks(l, "en", "fre", "eng"),
        ["audio-maybe"] = l => Tracks(l, "ja", null, "eng"),
        ["subtitles-stranded"] = l => Tracks(l, "ja", "jpn", "jpn"),
        ["subtitles-partial"] = l => Tracks(l, "ja", "jpn", "eng").Title = "Signs and songs",
        ["subtitles-none"] = l => Tracks(l, "en", "eng", "fre"),
        ["unchecked-audio"] = l => Tracks(l, "en", null, "eng"),
        ["unchecked-subtitles"] = l => Tracks(l, "en", "eng", null),
        ["unchecked-discs"] = l =>
        {
            var film = l.Film("Cobalt", 2021, "Films/Cobalt (2021)/Cobalt (2021).iso");
            film.VideoType = VideoType.Iso;
            l.Streams(film).RemoveAt(2);
        },

        /* copies and the rest */
        ["quality-small"] = l =>
        {
            var video = l.Streams(l.Film("Cobalt", 2021))[0];
            (video.Width, video.Height) = (640, 480);
        },
        ["duplicates-films"] = l => Twice(l, "Films/Cobalt (2021)/Cobalt (2021) 720p.mkv"),
        ["duplicates-differ"] = l => Twice(l, "Films/Copper Canyon/Copper Canyon.mkv"),
        ["duplicates-episodes"] = l =>
        {
            var show = l.Show("Slate", 8);
            l.Fill(show);
            l.Episode(show, 1, 2, "Slate S01E02 720p.mkv");
        },
        ["other-unreadable"] = l => l.Streams(l.Film("Cobalt", 2021)).RemoveAt(0),
        ["other-length"] = l => l.Film("Cobalt", 2021).RunTimeTicks = TimeSpan.FromMinutes(20).Ticks,
        ["other-place"] = l => l.Film("Cobalt", 2021, "Films/Amber (2020)/Cobalt (2021).mkv"),
        ["other-credits"] = l =>
        {
            var show = l.Show("Slate", 2);
            l.Fill(show);
            l.Episode(show, 1, 9, "Slate NCOP.mkv");
        },

        /* could not check */
        ["unchecked-shows"] = l =>
        {
            var show = l.Show("Slate", 2);
            l.Fill(show);
            l.Tmdb.Shows.Clear();
        },
        ["unchecked-films"] = l => l.Tmdb.Films.Remove(Library.Id(l.Film("Cobalt", 2021))),
        ["unchecked-numbers"] = l => _problems!["match-numbers"](l),
        ["unchecked-misread"] = l =>
        {
            var show = l.Show("Slate", 24);
            l.Fill(show, Enumerable.Range(13, 12).Select(n => (1, n)).ToArray());
            foreach (var n in Enumerable.Range(1, 8))
            {
                l.Episode(show, 1, n, $"Slate S01E{n:00} Another Story Entirely.mkv", "Another Story Entirely");
                l.Episode(show, 1, n, $"Slate S01E{n:00} Some Different Tale.mkv", "Some Different Tale");
            }
        }
    };

    // What the same mistake also leads to, and rightly.
    private static readonly Dictionary<string, string[]> _along = new()
    {
        ["episodes-all"] = ["details-number"],
        ["match-numbers"] = ["unchecked-numbers"],
        ["unchecked-numbers"] = ["match-numbers"],
        ["subtitles-stranded"] = ["audio-none"],
        ["subtitles-partial"] = ["audio-none"],
        ["unchecked-misread"] = ["match-clash"],
        ["duplicates-differ"] = ["match-name"]
    };

    public static TheoryData<string> Problems => [.. _problems.Keys];

    public void Dispose() => _library.Dispose();

    [Fact]
    public async Task Finds_nothing_wrong_with_a_library_in_order()
    {
        _library.Film("Amber");
        _library.Fill(_library.Show("Slate", 6, 6));
        var report = await _library.Check();
        Assert.Empty(report.Findings.Select(Name));
        Assert.Empty(report.Notes);
    }

    [Theory]
    [MemberData(nameof(Problems))]
    public async Task Finds_the_problem_and_nothing_else(string problem)
    {
        // Beside a film that is in order.
        _library.Film("Amber");
        _problems[problem](_library);
        var report = await _library.Check();
        Assert.Empty(report.Notes);
        Assert.Equal(_along.GetValueOrDefault(problem, []).Append(problem).Order(), report.Findings.Select(Name).Distinct().Order());
        Assert.All(report.Findings, f =>
        {
            Assert.NotEmpty(f.Title);
            Assert.InRange(f.Count, 1, 1000);
            Assert.NotEmpty(f.Library);
        });
        Assert.Equal(report.Findings.Count, report.Findings.Select(f => f.Key).Distinct().Count());
    }

    /// <summary>The page is tested with the same list, so a new problem needs a library here and words there.</summary>
    [Fact]
    public void Has_a_library_for_every_problem()
    {
        var listed = JsonSerializer.Deserialize<string[]>(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "problems.json")))!;
        Assert.Equal(listed.Order(StringComparer.Ordinal), _problems.Keys.Order(StringComparer.Ordinal));
    }

    /* what a finding says */
    private async Task<Finding> Only(string kind) => Assert.Single((await _library.Check()).Findings, f => f.Kind == kind);

    [Fact]
    public async Task Says_what_is_missing_and_where_it_is_listed()
    {
        var show = _library.Show("Slate", 6, 6);
        _library.Fill(show, (1, 2), (1, 3), (1, 5));
        var f = await Only(Kind.Episodes);
        Assert.Equal(("Slate", "Shows", 3, 9, 12), (f.Title, f.Library, f.Count, f.Have, f.Total));
        Assert.Equal([new Part("Season 1", "Episodes 2–3, 5")], f.Parts);
        var id = Library.Id(show);
        Assert.Equal([new Link("TMDb", $"https://www.themoviedb.org/tv/{id}")], f.Links);
        Assert.Equal(new Entry($"2. {Library.Title(1, 2)}", null, "Season 1", $"https://www.themoviedb.org/tv/{id}/season/1/episode/2"), f.Entries[0]);
        Assert.False(f.Unsure);
    }

    [Fact]
    public async Task Leaves_an_episode_from_today_for_tomorrow()
    {
        var show = _library.Show("Slate", 3);
        _library.Tmdb.Shows[Library.Id(show)].Seasons[0].Episodes[2].AirDate = Library.Today;
        _library.Fill(show);
        Assert.DoesNotContain((await _library.Check()).Findings, f => f.Kind == Kind.Episodes);
    }

    [Fact]
    public async Task Counts_an_episode_that_is_still_in_an_archive()
    {
        var show = _library.Show("Slate", 6);
        _library.Fill(show, (1, 2), (1, 3));
        _library.Touch("Shows/Slate (2015)/Season 1/Slate S01E02/slate.s01e02.rar", 60_000_000);
        var f = await Only(Kind.Episodes);
        Assert.Equal(1, f.Count);
        Assert.Contains("1 more in archives", f.Detail, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Knows_an_episode_by_its_title_when_the_numbers_do_not_agree()
    {
        // The files have the order from a disc, so each number is that of another episode.
        var show = _library.Show("Slate", 6);
        foreach (var (file, listed) in new[] { (1, 6), (2, 5), (3, 4), (4, 3), (5, 2), (6, 1) })
        {
            var title = Library.Title(1, listed);
            _library.Episode(show, 1, file, $"Slate S01E{file:00} {title}.mkv", title);
        }

        Assert.DoesNotContain((await _library.Check()).Findings, f => f.Kind == Kind.Episodes);
    }

    [Fact]
    public async Task Takes_two_folders_of_a_series_as_one()
    {
        var show = _library.Show("Slate", 2, 2);
        _library.Fill(show, (2, 1), (2, 2));
        var rest = _library.Show("Slate Part Two", 0);
        rest.ProviderIds["Tmdb"] = show.ProviderIds["Tmdb"];
        (rest.Name, rest.ProductionYear) = ("Slate", 2015);
        _library.Episode(rest, 2, 1);
        _library.Episode(rest, 2, 2);
        Assert.DoesNotContain((await _library.Check()).Findings, f => f.Kind == Kind.Episodes);
    }

    [Fact]
    public async Task Does_not_miss_a_film_that_is_there_under_a_wrong_match()
    {
        Set(_library, _library.Film("Amber"), ("Amber Returns", new DateTime(2022, 1, 1)));
        _library.Film("Cobalt", 2021, "Films/Amber Returns (2022)/Amber Returns (2022).mkv");
        Assert.DoesNotContain((await _library.Check()).Findings, f => f.Kind == Kind.Films);
    }

    [Fact]
    public async Task Counts_a_second_file_in_English_for_the_first()
    {
        Twice(_library, "Films/Cobalt (2021)/Cobalt (2021) 720p.mkv");
        var first = _library.Films.First();
        _library.Streams(first)[1].Language = "jpn";
        _library.Tmdb.Films[Library.Id(first)].OriginalLanguage = "ja";
        Assert.DoesNotContain((await _library.Check()).Findings, f => f.Kind == Kind.Audio);
    }

    [Fact]
    public async Task Finds_a_match_by_an_id_from_elsewhere()
    {
        var film = _library.Film("Cobalt", 2021);
        _library.Tmdb.Others["tt0001"] = Library.Id(film);
        film.ProviderIds = new() { ["Imdb"] = "tt0001" };
        Assert.Empty((await _library.Check()).Findings);
    }

    /* sources */
    [Fact]
    public async Task Uses_the_next_source_when_the_first_does_not_have_a_series()
    {
        var show = _library.Show("Slate", 2);
        _library.Fill(show);
        _library.Tmdb.Shows.Clear();
        _library.Settings.ShowSources = Library.Only(SourceChoice.ForShows, SourceChoice.Tmdb, SourceChoice.TvMaze);
        _library.Internet.On("search/shows?q=Slate", """[{ "show": { "id": 5, "name": "Slate", "premiered": "2015-01-08", "url": "https://www.tvmaze.com/shows/5" } }]""")
            .On("shows/5/episodes", """[{ "season": 1, "number": 1, "name": "One", "airdate": "2015-01-08" }, { "season": 1, "number": 2, "name": "Two", "airdate": "2015-01-15" }, { "season": 1, "number": 3, "name": "Three", "airdate": "2015-01-22" }]""");
        var f = await Only(Kind.Episodes);
        Assert.Equal((1, "TVmaze"), (f.Count, f.Source));
    }

    [Fact]
    public async Task Says_when_TMDb_cannot_be_reached_and_checks_the_rest()
    {
        _library.Film("Cobalt", 2021).ImageInfos = [];
        for (var i = 0; i < 6; i++)
        {
            _library.Film("Film " + (char)('A' + i));
        }

        _library.Tmdb.Down = true;
        var report = await _library.Check();
        Assert.Equal(["TMDb could not be reached."], report.Notes);
        Assert.Equal(["artwork-none"], report.Findings.Select(Name));
    }

    [Fact]
    public async Task Asks_no_one_when_every_source_is_off()
    {
        _library.Fill(_library.Show("Slate", 6), (1, 2));
        _library.Film("Amber");
        _library.Settings.ShowSources = Library.Only(SourceChoice.ForShows);
        _library.Settings.FilmSources = Library.Only(SourceChoice.ForFilms);
        var report = await _library.Check();
        Assert.Empty(report.Findings);
        Assert.Equal(0, _library.Tmdb.Calls);
        Assert.Empty(_library.Internet.Asked);
    }

    [Fact]
    public async Task Changes_nothing_on_the_disk()
    {
        _library.Fill(_library.Show("Slate", 3), (1, 2));
        Twice(_library, "Films/Cobalt (2021)/Cobalt (2021) 720p.mkv");
        string[] Files() => Directory.EnumerateFiles(_library.Full("."), "*", SearchOption.AllDirectories).Select(f => f + File.GetLastWriteTimeUtc(f).Ticks).Order().ToArray();
        var before = Files();
        await _library.Check();
        Assert.Equal(before, Files());
    }

    private static string Name(Finding f) => f.Kind + "-" + f.Group;

    /* parts of a library */
    private static void Set(Library l, BaseItem film, (string Title, DateTime Released) other)
    {
        l.Tmdb.Films[Library.Id(film)].BelongsToCollection = new() { Id = 50 };
        l.Tmdb.Sets[50] = new() { Name = "Amber Collection", Parts = [new() { Id = Library.Id(film), Title = film.Name, ReleaseDate = new DateTime(2020, 5, 1) }, new() { Id = 900, Title = other.Title, ReleaseDate = other.Released }] };
    }

    private static void Special(Library l, int? minutes)
    {
        var show = l.Show("Slate", 2);
        l.Fill(show);
        l.Tmdb.Shows[Library.Id(show)].Seasons.Add(new() { SeasonNumber = 0, Episodes = [FakeTmdb.Of(1, "A Night in the Studio", new DateTime(2016, 1, 1), minutes)] });
    }

    private static MediaStream Tracks(Library l, string made, string? audio, string? subtitles)
    {
        var film = l.Film("Cobalt", 2021);
        l.Tmdb.Films[Library.Id(film)].OriginalLanguage = made;
        var streams = l.Streams(film);
        streams[1].Language = audio;
        streams[2].Language = subtitles;
        return streams[2];
    }

    private static void Twice(Library l, string file)
    {
        var first = l.Film("Cobalt", 2021);
        l.Film("Cobalt", 2021, file).ProviderIds["Tmdb"] = first.ProviderIds["Tmdb"];
    }

    private static string Wikidata(params (int Id, string Title, string Released)[] films) => JsonSerializer.Serialize(new
    {
        results = new
        {
            bindings = films.Select(f => new Dictionary<string, object>
            {
                ["series"] = new { value = "http://www.wikidata.org/entity/Q1" }, ["seriesLabel"] = new { value = "Amber series" },
                ["part"] = new { value = "http://www.wikidata.org/entity/Q" + f.Id }, ["partLabel"] = new { value = f.Title },
                ["tmdb"] = new { value = f.Id.ToString(System.Globalization.CultureInfo.InvariantCulture) }, ["first"] = new { value = f.Released + "T00:00:00Z" }
            })
        }
    });
}
