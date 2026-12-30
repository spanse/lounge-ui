using System.Text.Json;
using Jellyfin.Plugin.Lounge.Curator;
using MediaBrowser.Controller.Entities;
using MediaBrowser.Controller.Entities.TV;
using MediaBrowser.Model.Configuration;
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
        ["episodes-double"] = l =>
        {
            var show = l.Show("Slate", 6);
            l.Fill(show, (1, 4));
            l.Episodes(show).Single(e => e.IndexNumber == 3).RunTimeTicks = TimeSpan.FromMinutes(81).Ticks;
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
        ["unseen-empty"] = l => l.Touch("Films/Cobalt (2021)/Cobalt.nfo"),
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
        ["match-filed"] = l =>
        {
            // The season folders are in the folder of the download, which was taken for season 1.
            var show = l.Show("Slate", 2, 2);
            l.Fill(show);
            foreach (var e in l.Episodes(show).Where(e => e.ParentIndexNumber == 2))
            {
                e.SeasonId = l.Seasons(show).First(s => s.IndexNumber == 1).Id;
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
        ["match-film"] = l => l.Episode(l.Show("Slate", 3), 1, null, "Slate.mkv").RunTimeTicks = TimeSpan.FromMinutes(100).Ticks,
        ["match-episode"] = l => l.Film("Cobalt", 2021, "Films/Cobalt/Cobalt S01E02.mkv"),
        ["match-early"] = l => l.Tmdb.Films[Library.Id(l.Film("Cobalt", Library.Today.Year, "Films/Cobalt/Cobalt.mkv"))].ReleaseDate = Library.Today.AddDays(90),

        /* details and artwork */
        ["details-about"] = l => l.Film("Cobalt", 2021).Overview = string.Empty,
        ["details-number"] = l =>
        {
            var show = l.Show("Slate", 2);
            l.Fill(show);
            l.Episode(show, 1, null, "Slate Interview.mkv");
        },
        ["details-filename"] = l =>
        {
            var show = l.Show("Slate", 2);
            l.Fill(show, (1, 2));
            l.Episode(show, 1, 2, "Slate.S01E02.1080p.WEB.mkv", "Slate.S01E02.1080p.WEB");
        },
        ["details-placeholder"] = l =>
        {
            var show = l.Show("Slate", 3);
            l.Fill(show);
            l.Episodes(show).Last().Name = "Episode 3";
        },
        ["details-genres"] = l => l.Film("Cobalt", 2021).Genres = [],
        ["details-rating"] = l =>
        {
            l.Film("Cobalt", 2021).OfficialRating = string.Empty;
            l.HasAgeLimit = true;
        },
        ["artwork-none"] = l => l.Film("Cobalt", 2021).ImageInfos = [],
        ["artwork-frame"] = l => l.Film("Cobalt", 2021).ImageInfos[0].Width = 900,
        ["artwork-seasons"] = l =>
        {
            var show = l.Show("Slate", 2);
            l.Fill(show);
            l.Seasons(show).Single().ImageInfos = [];
        },
        ["artwork-backdrop"] = l =>
        {
            var film = l.Film("Cobalt", 2021);
            film.ImageInfos = film.ImageInfos[..1];
        },

        /* languages */
        ["audio-none"] = l => Tracks(l, "ja", "jpn", "eng"),
        ["audio-label"] = l => Tracks(l, "en", "fre", "eng"),
        ["audio-maybe"] = l => Tracks(l, "ja", null, "eng"),
        ["subtitles-stranded"] = l => Tracks(l, "ja", "jpn", "jpn"),
        ["subtitles-partial"] = l => Tracks(l, "ja", "jpn", "eng").Title = "Signs and songs",
        ["subtitles-none"] = l => Tracks(l, "en", "eng", "fre"),
        ["subtitles-unused"] = l =>
        {
            Tracks(l, "en", "eng", "fre");
            l.Touch("Films/Cobalt (2021)/Subs/2_English.srt");
        },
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
        ["quality-cam"] = l => l.Film("Cobalt", 2021, "Films/Cobalt (2021)/Cobalt.2021.HDCAM.x264.mkv"),

        // Without another picture inside for the devices that do not know Dolby Vision.
        ["playing-dolby"] = l => Picture(l, p => (p.Codec, p.DvProfile, p.RpuPresentFlag, p.BlPresentFlag, p.DvBlSignalCompatibilityId) = ("hevc", 5, 1, 1, 0)),
        ["playing-tenbit"] = l => Picture(l, p => (p.Codec, p.BitDepth) = ("h264", 10)),
        ["playing-old"] = l => Picture(l, p => p.Codec = "mpeg4"),
        ["playing-interlaced"] = l => Picture(l, p => (p.Codec, p.IsInterlaced) = ("h264", true)),
        ["duplicates-same"] = l =>
        {
            var first = l.Film("Cobalt", 2021);
            File.Copy(first.Path, l.Film("Moss", 2022).Path, true);
        },
        ["duplicates-films"] = l => Twice(l, "Films/Cobalt (2021)/Cobalt (2021) 720p.mkv"),
        ["duplicates-differ"] = l => Twice(l, "Films/Copper Canyon/Copper Canyon.mkv"),
        ["duplicates-versions"] = l => l.Version(l.Film("Cobalt", 2021), "Films/Cobalt (2021)/Cobalt (2021) - 4K.mkv"),
        ["duplicates-libraries"] = l =>
        {
            l.MoreLibraries.Add(new() { Name = "Films in 4K", CollectionType = CollectionTypeOptions.movies, Locations = [l.Full("Large")] });
            Twice(l, "Large/Cobalt (2021)/Cobalt (2021).mkv");
        },
        ["duplicates-episodes"] = l =>
        {
            var show = l.Show("Slate", 8);
            l.Fill(show);
            l.Episode(show, 1, 2, "Slate S01E02 720p.mkv");
        },
        ["duplicates-folders"] = l =>
        {
            TwoFolders(l);
            l.ShowLibrary.LibraryOptions.EnableAutomaticSeriesGrouping = false;
        },
        ["other-unreadable"] = l => l.Streams(l.Film("Cobalt", 2021)).RemoveAt(0),
        ["other-silent"] = l => l.Streams(l.Film("Cobalt", 2021)).RemoveAt(1),
        ["other-length"] = l => l.Film("Cobalt", 2021).RunTimeTicks = TimeSpan.FromMinutes(20).Ticks,
        ["other-short"] = l =>
        {
            var show = l.Show("Slate", 6);
            l.Fill(show);
            l.Episodes(show).First().RunTimeTicks = TimeSpan.FromMinutes(11).Ticks;
        },
        ["other-place"] = l => l.Film("Cobalt", 2021, "Films/Amber (2020)/Cobalt (2021).mkv"),
        ["other-first"] = l => Dubbed(l, "en"),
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
        },
        ["unchecked-unnumbered"] = l =>
        {
            var show = l.Show("Slate", 3);
            foreach (var name in new[] { "First", "Second", "Third" })
            {
                l.Episode(show, 1, null, $"Slate {name}.mkv");
            }
        },

        // Whatever goes wrong with one title, the others are checked.
        ["unchecked-failed"] = l => l.Film("Cobalt", 2021).ImageInfos = null!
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
        ["unchecked-unnumbered"] = ["details-number"],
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
    public async Task Does_not_take_the_resolution_for_an_episode()
    {
        // Jellyfin found no details for it, as there is no such episode, and may have put it in no season.
        var show = _library.Show("Slate", 4);
        _library.Fill(show, (1, 4));
        var loose = _library.Episode(show, 1, 1080, "Slate Interview 1080p.mkv");
        _library.Seasons(show).Single().IndexNumber = null;
        (loose.ParentIndexNumber, loose.Overview) = (null, string.Empty);
        _library.Episode(show, 1, 4, "Slate Reunion 1080p.mkv").IndexNumber = 1080;
        var report = await _library.Check();
        Assert.Equal(["episodes-some", "match-misread"], report.Findings.Where(f => f.Group != "filed").Select(Name).Order());
        var f = report.Findings.Single(f => f.Group == "misread");
        Assert.Equal([new Part("No number", "shown as S01E1080, 2 files")], f.Parts);
        Assert.Equal(["No number", "No number"], f.Entries.Select(e => e.Under));
        Assert.Equal(3, report.Findings.SingleOrDefault(f => f.Group == "filed")?.Count);
    }

    [Fact]
    public async Task Knows_a_film_among_series_with_a_year_in_its_name()
    {
        // Jellyfin takes 2012 for season 20, episode 12.
        var show = _library.Show("Slate", 3);
        _library.Episode(show, 20, 12, "Slate.2012.1080p.mkv", folder: ".").RunTimeTicks = TimeSpan.FromMinutes(100).Ticks;
        _library.Seasons(show).Single().ImageInfos = [];
        Assert.Equal(["match-film"], (await _library.Check()).Findings.Select(Name));
    }

    [Fact]
    public async Task Lists_files_by_the_season_in_their_own_name()
    {
        var show = _library.Show("Slate", 2, 2);
        _library.Fill(show);
        var other = _library.Episode(show, 1, 1080, "Slate Interview 1080p.mkv");
        foreach (var e in _library.Episodes(show).Where(e => e.ParentIndexNumber == 2).Append(other))
        {
            (_library.Streams(e)[0].Width, _library.Streams(e)[0].Height) = (640, 480);
        }

        var f = await Only(Kind.Quality);
        Assert.Equal([new Part("Season 2", "All 2 episodes", true), new Part("No number", "1 file")], f.Parts);
        Assert.Equal(["Season 2", "Season 2", "No number"], f.Entries.Select(e => e.Under));
    }

    [Fact]
    public async Task Reads_numbers_that_begin_with_the_season()
    {
        var show = _library.Show("Slate", 4, 4);
        foreach (var n in new[] { 201, 202, 204 })
        {
            _library.Episode(show, 2, n, $"Slate {n}.mkv");
        }

        var report = await _library.Check();
        Assert.Equal([new Part("Season 1", "All 4 episodes", true), new Part("Season 2", "Episode 3")], report.Findings.Single(f => f.Kind == Kind.Episodes).Parts);
        var f = report.Findings.Single(f => f.Kind == Kind.Match);
        Assert.Equal(("match-misread", 3), (Name(f), f.Count));
        Assert.Equal(new Part("S02E01", "shown as E201"), f.Parts[0]);
    }

    [Fact]
    public async Task Leaves_an_episode_whose_number_is_that_high()
    {
        var show = _library.Show("Slate", 120);
        for (var n = 101; n < 120; n++)
        {
            _library.Episode(show, 1, n, $"Slate {n}.mkv");
        }

        Assert.Equal(["episodes-some"], (await _library.Check()).Findings.Select(Name));
    }

    [Fact]
    public async Task Takes_two_folders_of_a_series_as_one()
    {
        // Also when each is known by an id from elsewhere, as long as one has both.
        var rest = TwoFolders(_library);
        var first = _library.Series.First();
        (first.ProviderIds["Tvdb"], rest.ProviderIds) = ("77", new() { ["Tvdb"] = "77" });
        Assert.Empty((await _library.Check()).Findings.Select(Name));
    }

    [Fact]
    public async Task Does_not_miss_a_film_that_is_there_under_a_wrong_match()
    {
        Set(_library, _library.Film("Amber"), ("Amber Returns", new DateTime(2022, 1, 1)));
        _library.Film("Cobalt", 2021, "Films/Amber Returns (2022)/Amber Returns (2022).mkv");
        Assert.DoesNotContain((await _library.Check()).Findings, f => f.Kind == Kind.Films);
    }

    [Fact]
    public async Task Does_not_miss_the_films_that_belong_to_a_wrong_match()
    {
        // The year in the name is that of another film.
        Set(_library, _library.Film("Amber", 2020, "Films/Amber (1984)/Amber (1984).mkv"), ("Amber Returns", new DateTime(2022, 1, 1)));
        Assert.Equal(["match-name"], (await _library.Check()).Findings.Select(Name));
    }

    [Theory]
    [InlineData("match-name")]
    [InlineData("match-length")]
    [InlineData("duplicates-differ")]
    public async Task Does_not_question_a_match_that_was_chosen_by_hand(string problem)
    {
        _problems[problem](_library);
        foreach (var film in _library.Films)
        {
            _library.Picked[film.Id] = new() { ["Tmdb"] = film.ProviderIds["Tmdb"] };
        }

        Assert.DoesNotContain((await _library.Check()).Findings, f => f.Kind == Kind.Match || f.Group == "differ");

        // Until it has another one.
        foreach (var film in _library.Films)
        {
            _library.Picked[film.Id] = new() { ["Tmdb"] = "12345" };
        }

        Assert.Contains((await _library.Check()).Findings, f => Name(f) == problem);
    }

    [Fact]
    public async Task Does_not_question_a_series_that_was_chosen_by_hand()
    {
        var show = _library.Show("Slate", 2);
        _library.Fill(show);
        show.Name = _library.Tmdb.Shows[Library.Id(show)].Name = "Copper Canyon";
        Assert.Equal(["match-name"], (await _library.Check()).Findings.Select(Name));
        _library.Picked[show.Id] = new() { ["Tmdb"] = show.ProviderIds["Tmdb"] };
        Assert.Empty((await _library.Check()).Findings.Select(Name));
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

    /* files */
    [Fact]
    public async Task Knows_the_versions_that_were_put_together_by_hand()
    {
        // Jellyfin leaves these out of its own list, so their files seemed to be unknown.
        var first = _library.Film("Cobalt", 2021);
        _library.Version(first, "Films/Cobalt Remastered/Cobalt.mkv");
        var f = Assert.Single((await _library.Check()).Findings);
        Assert.Equal(("duplicates-versions", 2), (Name(f), f.Count));
    }

    [Fact]
    public async Task Takes_a_version_in_the_wanted_language_or_size_for_the_others()
    {
        var film = _library.Film("Cobalt", 2021);
        var other = _library.Version(film, "Films/Cobalt (2021)/Cobalt (2021) - English.mkv");
        _library.Streams(film)[1].Language = "jpn";
        (_library.Streams(film)[0].Width, _library.Streams(film)[0].Height, _library.Streams(film)[0].Codec) = (640, 480, "mpeg4");
        Assert.Equal(["duplicates-versions"], (await _library.Check()).Findings.Select(Name));
        _library.Streams(other)[1].Language = "jpn";
        Assert.Equal(["audio-label", "duplicates-versions"], (await _library.Check()).Findings.Select(Name).Order());
    }

    [Fact]
    public async Task Says_how_much_space_copies_take()
    {
        Twice(_library, "Films/Cobalt (2021)/Cobalt (2021) 720p.mkv");
        _library.Touch("Films/Cobalt (2021)/Cobalt (2021).mkv", 3_000_000);
        _library.Touch("Films/Cobalt (2021)/Cobalt (2021) 720p.mkv", 2_000_000);
        var f = await Only(Kind.Duplicates);
        Assert.Equal((2_000_000, "Keeping one frees 2 MB"), (f.Spare, f.Detail));
        Assert.Equal([new Part("1080p", "3 MB, 100 min"), new Part("1080p", "2 MB, 100 min")], f.Parts);
    }

    [Fact]
    public async Task Gives_copies_one_key_whichever_file_comes_first()
    {
        var first = _library.Film("Cobalt", 2021);
        Twice(_library, "Films/Cobalt (2021)/Cobalt (2021) 720p.mkv");
        var key = (await Only(Kind.Duplicates)).Key;
        _library.Touch(Path.GetRelativePath(_library.Full("."), first.Path), 10);
        Assert.Equal(key, (await Only(Kind.Duplicates)).Key);
    }

    [Fact]
    public async Task Finds_one_file_under_the_numbers_of_two_episodes()
    {
        var show = _library.Show("Slate", 6);
        _library.Fill(show);
        var l = _library.Episodes(show).ToList();
        File.Copy(l[1].Path, l[4].Path, true);
        var f = Assert.Single((await _library.Check()).Findings);
        Assert.Equal(("duplicates-same", 2), (Name(f), f.Count));
        Assert.All(f.Entries, e => Assert.Equal("S01E02 and S01E05, the same file", e.Under));
    }

    [Fact]
    public async Task Adds_up_a_film_in_several_files()
    {
        var film = _library.Film("Cobalt", 2021, "Films/Cobalt (2021)/Cobalt (2021) cd1.mkv");
        film.RunTimeTicks = TimeSpan.FromMinutes(52).Ticks;
        Assert.Equal(["other-length"], (await _library.Check()).Findings.Select(Name));
        _library.Part(film, "Films/Cobalt (2021)/Cobalt (2021) cd2.mkv", 48);
        Assert.Empty((await _library.Check()).Findings.Select(Name));
    }

    [Fact]
    public async Task Does_not_miss_a_backdrop_where_none_is_wanted()
    {
        var show = _library.Show("Slate", 2);
        _library.Fill(show);
        show.ImageInfos = show.ImageInfos[..1];
        Assert.Equal(["artwork-backdrop"], (await _library.Check()).Findings.Select(Name));

        // Set in the library, or because nobody knows which title it is.
        _library.ShowLibrary.LibraryOptions.TypeOptions = [new TypeOptions { Type = "Series", ImageOptions = [new ImageOption { Type = ImageType.Backdrop, Limit = 0 }] }];
        Assert.Empty((await _library.Check()).Findings.Select(Name));
        _library.ShowLibrary.LibraryOptions.TypeOptions = [];
        show.ProviderIds = [];
        Assert.Equal(["match-none"], (await _library.Check()).Findings.Select(Name));
    }

    [Fact]
    public async Task Puts_a_title_in_the_library_that_is_nearest_to_it()
    {
        _library.MoreLibraries.Add(new() { Name = "Classics", CollectionType = CollectionTypeOptions.movies, Locations = [_library.Full("Films/Classics")] });
        _library.Film("Cobalt", 1951, "Films/Classics/Cobalt (1951)/Cobalt (1951).mkv").ImageInfos = [];
        var f = Assert.Single((await _library.Check()).Findings);
        Assert.Equal(("artwork-none", "Classics"), (Name(f), f.Library));
    }

    [Fact]
    public async Task Stops_when_a_library_scan_begins_while_it_reads()
    {
        _library.Film("Cobalt", 2021).ImageInfos = [];
        _library.OnRead = () => _library.IsScanning = true;
        var checks = _library.Start();
        Assert.Empty((await checks.Run()).Findings);
        Assert.True(checks.Halfway);
    }

    [Theory]
    [InlineData(480, 600, 440, true)]
    [InlineData(480, 854, 480, false)]
    [InlineData(720, 854, 480, true)]
    [InlineData(720, 1280, 536, false)]
    [InlineData(720, 960, 720, false)]
    [InlineData(1080, 1280, 720, true)]
    [InlineData(1080, 1920, 800, false)]
    public async Task Calls_a_video_small_below_the_chosen_size(int lines, int width, int height, bool small)
    {
        Picture(_library, p => (p.Width, p.Height) = (width, height));
        _library.Settings.LowResolution = lines;
        Assert.Equal(small ? ["quality-small"] : [], (await _library.Check()).Findings.Select(Name));
    }

    /* subtitle files */
    [Fact]
    public async Task Says_what_to_call_a_subtitle_file_that_is_not_used()
    {
        Tracks(_library, "en", "eng", "fre");
        foreach (var name in new[] { "Subs/2_English.srt", "Subs/3_English.srt", "Subs/4_French.srt", "Subs/5_English Forced.srt", "Subs/6.srt", "Cobalt - English.srt" })
        {
            _library.Touch("Films/Cobalt (2021)/" + name);
        }

        Assert.Equal(
            [
                "Cobalt - English.srt. Rename it to Cobalt (2021).en.srt",
                "2_English.srt. Move it beside the video as Cobalt (2021).en.2.srt",
                "3_English.srt. Move it beside the video as Cobalt (2021).en.3.srt",
                "6.srt. Move it beside the video as Cobalt (2021).en.4.srt if it is in English"
            ],
            (await Only(Kind.Subtitles)).Entries.Select(e => e.Name));
    }

    [Fact]
    public async Task Finds_the_subtitle_file_of_each_episode()
    {
        var show = _library.Show("Slate", 3);
        _library.Fill(show);
        foreach (var e in _library.Episodes(show))
        {
            _library.Streams(e).RemoveAt(2);
        }

        // Beside the videos, in a folder named after the episode, and by the number. The third has none.
        _library.Touch("Shows/Slate (2015)/Season 1/Subs/Slate S01E01/3_eng.srt");
        _library.Touch("Shows/Slate (2015)/Season 1/Subs/s01e02.en.srt");
        var found = (await _library.Check()).Findings;
        var f = Assert.Single(found, f => f.Group == "unused");
        Assert.Equal((2, "Season 1"), (f.Count, f.Entries[0].Under));
        Assert.Equal(1, Assert.Single(found, f => Name(f) == "subtitles-none").Count);
    }

    /* other languages */
    [Fact]
    public async Task Looks_for_any_of_the_chosen_languages()
    {
        Tracks(_library, "ja", "jpn", "fre");
        Assert.Equal(["audio-none", "subtitles-stranded"], (await _library.Check()).Findings.Select(Name).Order());
        (_library.Settings.AudioLanguages, _library.Settings.SubtitleLanguages) = ("en,ja", "fr,en");
        var report = await _library.Check();
        Assert.Empty(report.Findings.Select(Name));
        Assert.Equal(["English", "Japanese"], report.Audio);
        Assert.Equal(["French", "English"], report.Subtitles);
    }

    [Fact]
    public async Task Does_not_doubt_a_missing_label_in_a_title_from_the_country_of_the_language()
    {
        // The same file is in order for one and a guess for another.
        Tracks(_library, "ja", null, "jpn");
        _library.Settings.SubtitleLanguages = "ja";
        Assert.Equal(["audio-maybe"], (await _library.Check()).Findings.Select(Name));
        _library.Settings.AudioLanguages = "ja";
        Assert.Equal(["unchecked-audio"], (await _library.Check()).Findings.Select(Name));
    }

    [Fact]
    public async Task Does_not_take_a_commentary_for_the_language_of_a_title()
    {
        // A French film. Only the one who talks about it speaks English.
        var streams = Dubbed(_library, "fr");
        streams[3].Title = "Director's Commentary";
        var f = await Only(Kind.Audio);
        Assert.Equal(("none", "Audio: French, commentary"), (f.Group, f.Detail));
        streams[2].Title = "English (Commentary)";
        Assert.Equal(["audio-none", "subtitles-stranded"], (await _library.Check()).Findings.Select(Name).Order());
    }

    [Theory]
    [InlineData("en", null, false, "Plays French first")]
    [InlineData("en", null, true, null)]
    // Its own language first is right, unless that is someone who talks about it.
    [InlineData("fr", null, false, null)]
    [InlineData("fr", "Audiokommentar", false, "Plays commentary first")]
    public async Task Says_when_the_wrong_track_plays_first(string made, string? title, bool both, string? said)
    {
        var streams = Dubbed(_library, made);
        (streams[1].Title, streams[3].IsDefault) = (title, both);
        Assert.Equal(said, (await _library.Check()).Findings.SingleOrDefault(f => Name(f) == "other-first")?.Detail);
    }

    [Fact]
    public async Task Counts_the_languages_in_the_library()
    {
        Tracks(_library, "ja", "jpn", "eng");
        _library.Film("Amber");
        Assert.Equal([new Spoken("en", "English", 1, 2), new Spoken("ja", "Japanese", 1, 0)], (await _library.Check()).Languages);
    }

    [Fact]
    public async Task Finds_a_match_by_an_id_from_elsewhere()
    {
        var film = _library.Film("Cobalt", 2021);
        _library.Tmdb.Others["tt0001"] = Library.Id(film);
        film.ProviderIds = new() { ["Imdb"] = "tt0001" };
        Assert.Empty((await _library.Check()).Findings);
    }

    [Fact]
    public async Task Accepts_a_match_from_any_source_but_not_the_collection_a_film_is_in()
    {
        var film = _library.Film("Cobalt", 2021);
        _library.Settings.FilmSources = Library.Only(SourceChoice.ForFilms);
        film.ProviderIds = new() { ["AniDB"] = "5" };
        Assert.Empty((await _library.Check()).Findings.Select(Name));
        film.ProviderIds = new() { ["TmdbCollection"] = "5" };
        Assert.Equal(["match-none"], (await _library.Check()).Findings.Select(Name));
    }

    /* numbers and titles */
    [Fact]
    public async Task Finds_files_of_a_season_that_has_not_begun()
    {
        var show = _library.Show("Slate", 3, 2);
        var season = _library.Tmdb.Shows[Library.Id(show)].Seasons[1].Episodes;
        (season[0].AirDate, season[1].AirDate) = (Library.Today.AddDays(30), Library.Today.AddDays(37));
        _library.Fill(show);
        _library.Episode(show, 2, 1);
        var f = await Only(Kind.Match);
        Assert.Equal(("early", 1), (f.Group, f.Count));
        Assert.Equal([new Part("Season 2", Date: Library.Today.AddDays(30))], f.Parts);

        // Once it has begun, some countries have all of it at once.
        season[0].AirDate = Library.Today.AddDays(-1);
        _library.Episode(show, 2, 2);
        Assert.DoesNotContain((await _library.Check()).Findings, f => f.Kind == Kind.Match);
    }

    [Fact]
    public async Task Finds_a_series_taken_for_a_new_one_of_the_same_name()
    {
        // Too few episodes to tell by their numbers.
        var show = _library.Show("Slate", 3);
        _library.Tmdb.Shows[Library.Id(show)].Seasons[0].Episodes.ForEach(e => e.AirDate = Library.Today.AddDays(100));
        foreach (var n in new[] { 1, 2, 3 })
        {
            _library.Episode(show, 1, n);
        }

        Assert.Equal(["match-early"], (await _library.Check()).Findings.Select(Name));
    }

    [Fact]
    public async Task Leaves_a_placeholder_where_nothing_better_is_known()
    {
        var show = _library.Show("Slate", 3);
        _library.Fill(show);
        var (last, listed) = (_library.Episodes(show).Last(), _library.Tmdb.Shows[Library.Id(show)].Seasons[0].Episodes.Last());
        (last.Name, listed.Name, last.Overview) = ("Episode 3", "Episode 3", string.Empty);
        Assert.Equal(["details-about"], (await _library.Check()).Findings.Select(Name));
        (last.Name, listed.Name) = ("TBA", "The Lantern");
        Assert.Equal(["details-placeholder"], (await _library.Check()).Findings.Select(Name));

        // The listing is in English, and says nothing about titles in German.
        _library.ShowLibrary.LibraryOptions.PreferredMetadataLanguage = "de";
        Assert.Equal(["details-about"], (await _library.Check()).Findings.Select(Name));
    }

    [Fact]
    public async Task Fetches_nothing_for_what_is_locked()
    {
        var film = _library.Film("Cobalt", 2021);
        film.Overview = string.Empty;
        Assert.Equal([film.Id], (await Only(Kind.Details)).Items);
        film.IsLocked = true;
        var f = await Only(Kind.Details);
        Assert.Empty(f.Items);
        Assert.StartsWith("Locked", f.Detail, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Leaves_out_a_library()
    {
        // Its folder can be inside that of another, and its films are no less there.
        Set(_library, _library.Film("Amber"), ("Amber Returns", new DateTime(2022, 1, 1)));
        var other = new VirtualFolderInfo { Name = "Old films", ItemId = "old", CollectionType = CollectionTypeOptions.movies, Locations = [_library.Full("Films/Old")] };
        _library.MoreLibraries.Add(other);
        var film = _library.Film("Amber Returns", 2022, "Films/Old/Amber Returns.avi");
        (film.ProviderIds["Tmdb"], film.ImageInfos) = ("900", []);
        _library.Tmdb.Films[900] = new() { Title = film.Name, ReleaseDate = new DateTime(2022, 1, 1), OriginalLanguage = "en", Runtime = 100 };
        _library.Touch("Films/Old/Moss.mkv");
        Assert.Equal(["artwork-none", "unseen-files"], (await _library.Check()).Findings.Select(Name).Order());
        _library.Settings.UncheckedLibraries = ["old"];
        Assert.Empty((await _library.Check()).Findings.Select(Name));

        // Or that is turned off in Jellyfin.
        _library.Settings.UncheckedLibraries = [];
        other.LibraryOptions = new() { Enabled = false };
        Assert.Empty((await _library.Check()).Findings.Select(Name));
    }

    [Fact]
    public async Task Knows_an_episode_by_the_day_it_aired()
    {
        // Jellyfin gives a file with only a day no number.
        var show = _library.Show("Slate", 4);
        foreach (var n in new[] { 1, 2, 4 })
        {
            var day = _library.Tmdb.Shows[Library.Id(show)].Seasons[0].Episodes[n - 1].AirDate!.Value;
            _library.Episode(show, 1, null, $"Slate {day:yyyy-MM-dd}.mkv");
        }

        var found = (await _library.Check()).Findings;
        Assert.Equal([new Part("Season 1", "Episode 3")], Assert.Single(found, f => f.Kind == Kind.Episodes).Parts);
        Assert.EndsWith("(S01E01 on TMDb)", Assert.Single(found, f => Name(f) == "details-number").Entries[0].Name, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Follows_the_order_that_Jellyfin_was_told_to_use()
    {
        // The disc has the two seasons the other way around, and one of its episodes is not here.
        var show = _library.Show("Slate", 3, 3);
        show.DisplayOrder = "dvd";
        _library.Tmdb.Orders[(Library.Id(show), "dvd")] = new() { Groups = [.. new[] { 1, 2 }.Select(s => new FakeTmdb.Group { Order = s, Episodes = [.. Enumerable.Range(1, 3).Select(e => new FakeTmdb.Place { SeasonNumber = 3 - s, EpisodeNumber = e, Order = e - 1 })] })] };
        foreach (var (s, e) in new[] { (1, 1), (1, 2), (1, 3), (2, 1), (2, 3) })
        {
            var title = Library.Title(3 - s, e);
            _library.Episode(show, s, e, $"Slate S0{s}E0{e} {title}.mkv", title);
        }

        var f = Assert.Single((await _library.Check()).Findings);
        Assert.Equal([new Part("Season 2", "Episode 2")], f.Parts);
        var id = Library.Id(show);
        Assert.Equal(new Entry($"2. {Library.Title(1, 2)}", null, "Season 2", $"https://www.themoviedb.org/tv/{id}/season/1/episode/2"), Assert.Single(f.Entries));
    }

    [Theory]
    // Another translation, which the listing has.
    [InlineData(2, "Copper A", "Le cuivre")]
    // One before an episode that is right, so the numbers are.
    [InlineData(3, "Something Else Entirely", "Meadow A")]
    // The name of the show, and what kind of episode it is.
    [InlineData(6, "Slate Special - Thunder A", "Thunder A and the Rest of the Story")]
    public async Task Accepts_another_title_when_the_number_is_right(int number, string file, string shown)
    {
        var show = _library.Show("Slate", 6);
        foreach (var n in Enumerable.Range(1, 6))
        {
            var title = Library.Title(1, n);
            _library.Tmdb.Shows[Library.Id(show)].Seasons[0].Episodes[n - 1].Name = n == 2 ? "Copper A" : title;
            _library.Episode(show, 1, n, $"Slate S01E0{n} {(n == number ? file : title)}.mkv", n == number ? shown : title);
        }

        Assert.Empty((await _library.Check()).Findings.Select(Name));
    }

    [Fact]
    public async Task Says_nothing_about_a_long_episode_when_the_next_one_is_there()
    {
        var show = _library.Show("Slate", 6);
        _library.Fill(show);
        _library.Episodes(show).Single(e => e.IndexNumber == 3).RunTimeTicks = TimeSpan.FromMinutes(81).Ticks;
        Assert.Empty((await _library.Check()).Findings.Select(Name));
    }

    [Fact]
    public async Task Accepts_a_short_episode_that_is_listed_as_short()
    {
        var show = _library.Show("Slate", 6);
        _library.Fill(show);
        _library.Episodes(show).First().RunTimeTicks = TimeSpan.FromMinutes(11).Ticks;
        _library.Tmdb.Shows[Library.Id(show)].Seasons[0].Episodes[0].Runtime = 11;
        Assert.Empty((await _library.Check()).Findings.Select(Name));
    }

    /* the wrong title */
    // A show without a year in its own folder, and the year in the folder of the download, as most downloads have it.
    private Series Undated(int year, Func<int, string> file, int seasons = 1)
    {
        var show = _library.Show("Slate", Enumerable.Repeat(4, seasons).ToArray());
        show.Path = _library.Full("Shows/Slate");
        foreach (var n in Enumerable.Range(1, 4))
        {
            _library.Episode(show, seasons, null, file(n), folder: $"Slate.{year}.S0{seasons}.1080p.WEB");
        }

        return show;
    }

    [Fact]
    public async Task Tells_shows_with_the_same_name_apart_by_the_year_in_a_folder_below()
    {
        string[] titles = ["Blood and Duty", "The Silent City", "Trail of Blood", "Awakenings"];
        Undated(2021, n => $"Slate.0{n}.{titles[n - 1].Replace(' ', '.')}.1080p.WEB.mkv");
        var findings = (await _library.Check()).Findings;
        var f = Assert.Single(findings, f => f.Kind == Kind.Match);
        Assert.Equal([new Part("Shown as", "Slate (2015)"), new Part("File name", "Slate (2021)")], f.Parts);
        Assert.Equal(new Called("Series", "Slate", 2021), f.Named);
        Assert.False(f.Unsure);
        Assert.Equal(4, f.Count);
        // Nothing is missing from a show that these files are not from.
        Assert.DoesNotContain(findings, f => f.Kind is Kind.Episodes or Kind.Specials);
        Assert.Contains(findings, f => Name(f) == "unchecked-numbers");
    }

    [Fact]
    public async Task Is_not_sure_when_only_the_year_differs()
    {
        Undated(2021, n => $"Slate.0{n}.1080p.WEB.mkv");
        Assert.True((await Only(Kind.Match)).Unsure);
    }

    [Fact]
    public async Task Accepts_the_year_of_a_later_season()
    {
        Undated(2019, n => $"Slate.0{n}.1080p.WEB.mkv", 5);
        Assert.DoesNotContain((await _library.Check()).Findings, f => f.Kind == Kind.Match);
    }

    [Fact]
    public async Task Accepts_the_year_of_a_release_when_the_titles_fit()
    {
        Undated(2023, n => $"Slate.0{n}.{Library.Title(1, n)}.1080p.WEB.mkv");
        Assert.DoesNotContain((await _library.Check()).Findings, f => f.Kind == Kind.Match);
    }

    [Fact]
    public async Task Doubts_a_film_that_was_named_after_the_year_in_front_of_its_title()
    {
        _library.Film("1970", 2021, "Films/Collection/1970/1970 - The Quiet Harbour.avi");
        var f = await Only(Kind.Match);
        Assert.Equal([new Part("Shown as", "1970 (2021)"), new Part("File name", "The Quiet Harbour (1970)")], f.Parts);
        Assert.False(f.Unsure);
    }

    [Fact]
    public async Task Says_once_that_a_film_has_no_match_and_what_to_call_it()
    {
        var film = _library.Film("Quiet Harbour", 1995, "Films/Collection/1995 - Quiet Harbour.avi");
        film.ProviderIds.Clear();
        var f = Assert.Single((await _library.Check()).Findings);
        Assert.Equal([new Part("File", "1995 - Quiet Harbour.avi"), new Part("Rename to", "Quiet Harbour (1995)")], f.Parts);
        Assert.EndsWith("Quiet%20Harbour", Assert.Single(f.Links).Url, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Says_what_the_files_call_a_show_without_a_match()
    {
        var show = _library.Show("Slate", 3);
        show.ProviderIds.Clear();
        foreach (var n in Enumerable.Range(1, 3))
        {
            _library.Episode(show, 1, n, $"The.Slate.Diaries.S01E0{n}.mkv");
        }

        var f = Assert.Single((await _library.Check()).Findings);
        Assert.Contains(new Part("File name", "The Slate Diaries"), f.Parts);
        Assert.Equal(new Called("Series", "The Slate Diaries", 2015), f.Named);
    }

    [Theory]
    [InlineData("Films/Copper.Canyon.2019.1080p.WEB.mkv", "Copper Canyon", 2019)]
    [InlineData("Films/1970 - Copper Canyon.mkv", "Copper Canyon", 1970)]
    // The year is only on the folder, or is the title.
    [InlineData("Films/Copper Canyon (2019)/copper.canyon.mkv", "copper canyon", 2019)]
    [InlineData("Films/1917/1917.mkv", "1917", null)]
    public async Task Says_what_to_look_for_when_a_match_is_wrong(string file, string name, int? year)
    {
        _library.Film("Cobalt", 2021, file);
        Assert.Equal(new Called("Movie", name, year), (await Only(Kind.Match)).Named);
    }

    [Fact]
    public async Task Finds_episodes_in_a_season_without_a_number()
    {
        var show = _library.Show("Slate", 2);
        _library.Fill(show);
        var season = _library.Seasons(show).Single();
        (season.Name, season.IndexNumber, season.ImageInfos) = ("Slate 1080p", null, []);
        var f = Assert.Single((await _library.Check()).Findings);
        Assert.Equal("match-filed", Name(f));
        Assert.Equal([new Part("Season 1", "under Slate 1080p, 2 files")], f.Parts);
    }

    [Fact]
    public async Task Leaves_specials_with_the_season_they_are_kept_in()
    {
        var show = _library.Show("Slate", 2);
        _library.Fill(show);
        _library.Episode(show, 1, 1, "Slate S00E01.mkv").ParentIndexNumber = 0;
        Assert.DoesNotContain((await _library.Check()).Findings, f => f.Kind == Kind.Match);
    }

    [Fact]
    public async Task Calls_a_film_that_is_still_coming_in_unfinished_and_not_unreadable()
    {
        var film = _library.Film("Cobalt", 2021);
        _library.Touch("Films/Cobalt (2021)/Cobalt (2021).mkv", 80_000_000);
        _library.Streams(film).RemoveAt(0);
        Assert.Equal(["other-parts"], (await _library.Check()).Findings.Select(Name));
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

    // In French first, and then in English.
    private static List<MediaStream> Dubbed(Library l, string made)
    {
        Tracks(l, made, "fre", "eng");
        var streams = l.Streams(l.Films.Last());
        streams[1].IsDefault = true;
        streams.Add(new() { Type = MediaStreamType.Audio, Language = "eng" });
        return streams;
    }

    private static void Twice(Library l, string file)
    {
        var first = l.Film("Cobalt", 2021);
        l.Film("Cobalt", 2021, file).ProviderIds["Tmdb"] = first.ProviderIds["Tmdb"];
    }

    private static void Picture(Library l, Action<MediaStream> change) => change(l.Streams(l.Film("Cobalt", 2021))[0]);

    // One series, with a folder for each season below the library's own.
    private static Series TwoFolders(Library l)
    {
        var show = l.Show("Slate", 2, 2);
        l.Fill(show, (2, 1), (2, 2));
        var rest = l.Show("Slate S02", 0);
        rest.ProviderIds["Tmdb"] = show.ProviderIds["Tmdb"];
        rest.Name = "Slate";
        l.Episode(rest, 2, 1);
        l.Episode(rest, 2, 2);
        return rest;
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
