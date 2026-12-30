using Emby.Naming.Common;
using Emby.Naming.TV;
using Jellyfin.Plugin.Lounge.Curator;
using MediaBrowser.Model.Entities;
using Xunit;

namespace Lounge.UnitTests.Curator;

/// <summary>The rules that read names, numbers and languages.</summary>
public class RulesTests
{
    [Theory]
    [InlineData("The.Quiet.Harbour.2019.1080p.BluRay.x264", "The Quiet Harbour")]
    [InlineData("Quiet Harbour (2019)", "Quiet Harbour")]
    [InlineData("Quiet_Harbour_[Group]", "Quiet Harbour")]
    [InlineData("Quiet Harbour - 4K HDR", "Quiet Harbour")]
    [InlineData("1917 (2019)", "1917")]
    [InlineData("1917", "1917")]
    [InlineData("1970 - The Quiet Harbour", "The Quiet Harbour")]
    [InlineData("1917 - 1080p", "1917")]
    [InlineData("[Group] Quiet Harbour [1080p]", "Quiet Harbour")]
    [InlineData("[Quiet Harbour]", "[Quiet Harbour]")]
    [InlineData("Quiet.Harbour.PROPER.WEB.h264", "Quiet Harbour")]
    [InlineData("Quiet.Harbour.LIMITED.1080p.BluRay", "Quiet Harbour")]
    // Words that are only release details right before others.
    [InlineData("The Spider's Web", "The Spider's Web")]
    [InlineData("The.Spiders.Web.1973.1080p", "The Spiders Web")]
    [InlineData("Uncut Stones (2019)", "Uncut Stones")]
    [InlineData("The Limited Edition", "The Limited Edition")]
    [InlineData("Dr. Harbour vs. The Sea (2019)", "Dr Harbour vs The Sea")]
    // Which version it is, and who made it.
    [InlineData("Quiet.Harbour.REMASTERED.1969.1080p", "Quiet Harbour")]
    [InlineData("Quiet.Harbour.REMASTERED.1080p", "Quiet Harbour")]
    [InlineData("Quiet Harbour - Director's Cut (1969)", "Quiet Harbour")]
    [InlineData("Quiet.Harbour.FRENCH.1080p.1969", "Quiet Harbour")]
    [InlineData("Learning French (1969)", "Learning French")]
    [InlineData("www.site.org - Quiet Harbour 2019", "Quiet Harbour")]
    public void Finds_the_title_in_a_name(string name, string title) => Assert.Equal(title, Rules.CleanName(name));

    [Theory]
    [InlineData("Quiet.Harbour.2019.1080p", "Quiet Harbour (2019)")]
    [InlineData("Quiet Harbour, 2019", "Quiet Harbour (2019)")]
    [InlineData("2019 - Quiet Harbour", "Quiet Harbour (2019)")]
    [InlineData("(2019) Quiet Harbour", "Quiet Harbour (2019)")]
    // A year right in front of another belongs to the title.
    [InlineData("Harbour 2049 (2017)", "Harbour 2049 (2017)")]
    [InlineData("Harbour.2049.2017.1080p", "Harbour 2049 (2017)")]
    [InlineData("2012.2009.1080p", "2012 (2009)")]
    [InlineData("1984 (1984)", "1984 (1984)")]
    [InlineData("1984", "1984")]
    public void Writes_a_name_as_a_title_and_a_year(string name, string titled) => Assert.Equal(titled, Rules.Titled(name));

    [Theory]
    [InlineData("Fire Fox", "Firefox")]
    [InlineData("Amélie", "Amelie")]
    [InlineData("Tom & Ada", "Tom and Ada")]
    [InlineData("It's Late", "Its Late")]
    [InlineData("It’s Late!", "its late")]
    public void Takes_two_spellings_as_the_same(string a, string b) => Assert.Equal(Rules.Squash(a), Rules.Squash(b));

    [Theory]
    [InlineData("Film (2019)", new[] { 2019 })]
    [InlineData("1917 (2019)", new[] { 1917, 2019 })]
    [InlineData("Film 1080p", new int[0])]
    [InlineData("Film 2160p", new int[0])]
    [InlineData("Film 12019", new int[0])]
    public void Finds_the_years_in_a_name(string name, int[] years) => Assert.Equal(years, Rules.Years(name));

    [Theory]
    [InlineData("Show S01E02.mkv", 1, 2)]
    [InlineData("Show.s1e2.mkv", 1, 2)]
    [InlineData("Show S01 E02.mkv", 1, 2)]
    [InlineData("Show S02E1015.mkv", 2, 1015)]
    [InlineData("Show S01EP02.mkv", 1, 2)]
    [InlineData("Show 1x02.mkv", 1, 2)]
    [InlineData("Show Season 1 Episode 2.mkv", 1, 2)]
    public void Reads_the_episode_code(string name, int season, int episode) => Assert.Equal((season, episode), Rules.CodeInFile(name));

    [Theory]
    [InlineData("Show 102.mkv")]
    [InlineData("Boss1e2.mkv")]
    [InlineData("Show 1920x1080.mkv")]
    [InlineData("Show 5x5.mkv")]
    public void Reads_no_code_where_there_is_none(string name) => Assert.Null(Rules.CodeInFile(name));

    [Theory]
    [InlineData("Season 2", 2)]
    [InlineData("Show S03", 3)]
    [InlineData("Season.04", 4)]
    [InlineData("Staffel 2", 2)]
    [InlineData("2. Staffel", 2)]
    [InlineData("Saison 03", 3)]
    [InlineData("Temporada 1", 1)]
    [InlineData("Sezóna 4", 4)]
    [InlineData("Series 5", 5)]
    [InlineData("Show S01-S07", null)]
    [InlineData("Season 1-3", null)]
    [InlineData("Seasonal", null)]
    [InlineData("Show", null)]
    public void Reads_the_season_of_a_folder(string name, int? season) => Assert.Equal(season, Rules.SeasonInFolder(name));

    [Theory]
    [InlineData("Show S01E02 - The Long Way Down.mkv", "The Long Way Down")]
    [InlineData("Show.S01E02.The.Long.Way.Down.1080p.WEB.mkv", "The Long Way Down")]
    [InlineData("Show - 12 - The Long Way.mkv", "The Long Way")]
    [InlineData("Show S01E02 - 014 - The Long Way.mkv", "The Long Way")]
    [InlineData("01. The Long Way.mkv", "The Long Way")]
    [InlineData("Show 1x02 The Long Way.mkv", "The Long Way")]
    [InlineData("Show S01E02E03 The Long Way.mkv", "The Long Way")]
    [InlineData("Show.S01E02.The.Long.Way.GERMAN.DL.1080p.WEB.mkv", "The Long Way")]
    // A language is only a release detail right before others.
    [InlineData("Show S01E02 Learning French.mkv", "Learning French")]
    [InlineData("Show S01E02 The English Job 1080p.mkv", "The English Job")]
    [InlineData("Show S01E02.mkv", null)]
    [InlineData("Show S01E02 English Dub.mkv", null)]
    [InlineData("Show S01E02 1080p.mkv", null)]
    public void Finds_the_episode_title_in_a_file_name(string file, string? title) => Assert.Equal(title, Rules.TitleInFile(file));

    [Fact]
    public void Reads_the_other_numbers_in_a_file_name()
    {
        Assert.Equal(21, Rules.AbsoluteInFile("Show - S02E01 - 021 - Title.mkv"));
        Assert.All(["Show s01e01&e02", "Show S01E01-E02", "Show S01E01E02", "Show 1x01-1x02"], n => Assert.Equal(2, Rules.LastInFile(n + ".mkv")));
        Assert.Equal("2", Rules.HalfInFile("Show S01E01 pt2.mkv"));
        Assert.Equal("II", Rules.HalfInFile("Show S01E01 Part II.mkv"));
        Assert.Null(Rules.HalfInFile("Show S01E01 Party.mkv"));
    }

    [Theory]
    [InlineData("/s/Show/Season 1/Show S01E05.mkv", 1, 2, 1, 5)]
    [InlineData("/s/Show/Season 3/Show - 04 - Title.mkv", 1, 2, 3, 4)]
    [InlineData("/s/Show/Season 3/Show - 301 - Title.mkv", 3, 1, 3, 1)]
    [InlineData("/s/Show/Season 2/Pilot.mkv", 2, 7, 2, 7)]
    [InlineData("/s/Show/Pilot.mkv", null, 7, 1, 7)]
    public void Trusts_the_file_over_what_the_library_says(string path, int? season, int? episode, int ownSeason, int ownEpisode)
        => Assert.Equal((ownSeason, ownEpisode), Rules.NumberOf(path, season, episode));

    [Fact]
    public void Has_no_number_when_nothing_gives_one() => Assert.Null(Rules.NumberOf("/s/Show/Pilot.mkv", 1, null));

    [Theory]
    // How the video was made, a year or an anniversary is no episode.
    [InlineData("Show/Show 1080p.mkv", "S01E1080", null)]
    [InlineData("Show/Show 4K.mkv", "S01E04", null)]
    [InlineData("Show/Season 1/Pilot - 1080p.mkv", "S01E108", null)]
    [InlineData("Show/Show.Special.2012.1080p.BluRay.x264-GRP.mkv", "S20E12", null)]
    [InlineData("Show/Season 0/Show Special 2012.mkv", "S00E2012", null)]
    [InlineData("Show/Show 60th Anniversary.mkv", "S01E60", null)]
    [InlineData("Show/Season 1/02 1080p.mkv", "S01E1080", "S01E02")]
    [InlineData("Show/Season 1/02 The Title 1080p.mkv", "S01E1080", "S01E02")]
    [InlineData("Show/Show - 04 - The Harbour 2012.mkv", "S20E12", "S01E04")]
    // Nor is a number that belongs to the name of the show.
    [InlineData("The 100 (2014)/Season 1/The 100 Unaired.mkv", "S01E100", null)]
    [InlineData("The 100 (2014)/Season 1/The 100 02.mkv", "S01E100", "S01E02")]
    [InlineData("Show 24 (2001)/Season 1/Show 24 - 02 [1080p].mkv", "S01E24", "S01E02")]
    [InlineData("24 (2001)/Season 1/24 Redemption.mkv", "S01E24", null)]
    [InlineData("24 (2001)/Season 1/24 - 02 - Title.mkv", "S01E24", "S01E02")]
    [InlineData("Show 1962/Season 1/Show 1962 02.mkv", "S01E1962", "S01E02")]
    // Or the season, or a title.
    [InlineData("Show/Season 2/Show 2nd Season - 05.mkv", "S02E02", "S02E05")]
    [InlineData("Show/Season 2/Season 2 - 05.mkv", "S02E02", "S02E05")]
    [InlineData("Show/Season 1/Show E02 Area 51.mkv", "S01E51", "S01E02")]
    [InlineData("Show/Season 1/Show - 05 - The Harbour Part 2.mkv", "S01E02", "S01E05")]
    // These are right.
    [InlineData("Show/Season 1/Show 02 1080p.mkv", "S01E02", "S01E02")]
    [InlineData("Show/Season 1/Show 1080.mkv", "S01E1080", "S01E1080")]
    [InlineData("Show/Season 1/Show - 1080 [1080p].mkv", "S01E1080", "S01E1080")]
    [InlineData("Show/Season 1/Show 2 of 6.mkv", "S01E02", "S01E02")]
    [InlineData("Show/Season 1/Show Part 2.mkv", "S01E02", "S01E02")]
    [InlineData("Show/Season 1/Show 05 - The Harbour - 2.mkv", "S01E05", "S01E05")]
    [InlineData("Show/Season 1/Show 07 - 42 [1080p].mkv", "S01E07", "S01E07")]
    [InlineData("Show/Season 1/Show - 1 - 02 - Title.mkv", "S01E02", "S01E02")]
    [InlineData("Show/Season 1/Show.102.Title.mkv", "S01E02", "S01E02")]
    [InlineData("24 (2001)/Season 1/24 - Title.mkv", "S01E24", "S01E24")]
    [InlineData("24 (2001)/Season 1/24.mkv", "S01E24", "S01E24")]
    [InlineData("The Animated Show/Season 1/An Animated Series 01 1080p.mkv", "S01E01", "S01E01")]
    public void Tells_when_Jellyfin_misreads_a_number(string file, string shown, string? own)
    {
        // Jellyfin's own reader, so that this also tells when it learns to read a name.
        var path = "/s/" + file;
        var folder = Path.GetDirectoryName(path)!;
        var read = new EpisodeResolver(new NamingOptions()).Resolve(path, false);
        var season = read?.SeasonNumber ?? SeasonPathParser.Parse(folder, Path.GetDirectoryName(folder), true, true).SeasonNumber;
        static string? Code(int? season, int? episode) => episode is null ? null : $"S{season ?? 1:00}E{episode:00}";
        Assert.Equal(shown, Code(season, read?.EpisodeNumber));
        var number = Rules.NumberOf(path, season, read?.EpisodeNumber);
        Assert.Equal(own, Code(number?.Season, number?.Episode));
    }

    [Theory]
    [InlineData("Show NCOP.mkv", 90.0, true)]
    [InlineData("Show Creditless Ending.mkv", 9000.0, true)]
    [InlineData("Show OP 2.mkv", 90.0, true)]
    [InlineData("Show OP 2.mkv", 1500.0, false)]
    [InlineData("Show S01E01 The Opening.mkv", 1500.0, false)]
    [InlineData("Show S01E01.mkv", 90.0, false)]
    public void Knows_openings_and_endings(string file, double seconds, bool credits) => Assert.Equal(credits, Rules.IsCredits(file, TimeSpan.FromSeconds(seconds).Ticks));

    [Theory]
    [InlineData("/a/Show S01E01 The Start.mkv", "/b/Show S01E01 The Start 720p.mkv", true)]
    [InlineData("/a/Show S01E01 The Start.mkv", "/a/Show S01E01 Another Day.mkv", false)]
    [InlineData("/a/Show S01E01 pt1.mkv", "/a/Show S01E01 pt2.mkv", false)]
    [InlineData("/a/Show S01E01.mkv", "/a/Show S02E01.mkv", false)]
    [InlineData("/a/01.mkv", "/b/01.mkv", false)]
    [InlineData("/a/Pilot.mkv", "/a/Pilot 720p.mkv", true)]
    public void Tells_copies_from_other_episodes(string a, string b, bool same)
    {
        Assert.Equal(same, Rules.SameEpisode(a, b));
        Assert.Equal(same, Rules.SameEpisode(b, a));
    }

    [Theory]
    [InlineData("Slate 2024-03-05.mkv", 2024, 3, 5)]
    [InlineData("Slate.2024.03.05.Guest.1080p.mkv", 2024, 3, 5)]
    [InlineData("Slate 05-03-2024.mkv", 2024, 3, 5)]
    public void Reads_the_day_in_a_name(string name, int year, int month, int day) => Assert.Equal(new DateTime(year, month, day, 0, 0, 0, DateTimeKind.Utc), Rules.DayInFile(name));

    [Theory]
    [InlineData("Slate 2024-13-05.mkv")]
    [InlineData("Slate 2023-02-29.mkv")]
    [InlineData("Slate 2024.mkv")]
    public void Reads_no_day_where_there_is_none(string name) => Assert.Null(Rules.DayInFile(name));

    [Theory]
    [InlineData("Cobalt S01E02", true)]
    [InlineData("Cobalt Season 1 Episode 2", true)]
    [InlineData("Cobalt 1x02", false)]
    [InlineData("Cobalt (2021)", false)]
    public void Knows_a_film_that_is_an_episode(string name, bool episode) => Assert.Equal(episode, Rules.IsEpisode(name));

    [Theory]
    [InlineData("Cobalt.2021.HDCAM.x264", true)]
    [InlineData("Cobalt 2021 1080p TELESYNC", true)]
    [InlineData("Cobalt.2021.TS.x264", true)]
    [InlineData("Cobalt.DVDSCR.XviD", true)]
    // In a title, and as the name of a file format.
    [InlineData("Cam (2018)", false)]
    [InlineData("Cam (2018) 1080p WEB-DL", false)]
    [InlineData("Cobalt.2021.1080p.BluRay.TS", false)]
    [InlineData("Cobalt.2021.HDTV.ts", false)]
    public void Knows_a_film_that_was_filmed_in_a_cinema(string name, bool filmed) => Assert.Equal(filmed, Rules.IsFilmed(name));

    /* the name of a match against the name of its file */
    [Theory]
    [InlineData("Quiet Harbour", 2019, "Quiet Harbour (2019)")]
    [InlineData("Quiet Harbour", 2019, "Quiet Harbour (2020)")]
    [InlineData("Quiet Harbour", 2019, "Quiet.Harbour.1080p")]
    [InlineData("Quiet Harbour: The Last Tide", 2019, "Quiet Harbour 3 (2019)")]
    [InlineData("The Long Winter Road", 2019, "TLWR (2019)")]
    public void Accepts_a_match_that_fits(string title, int year, string file) => Assert.Null(Rules.FilmMismatch(title, null, year, file, null));

    [Theory]
    [InlineData("Quiet Harbour", 2019, "Copper Canyon (2019)", false)]
    [InlineData("Quiet Harbour", 2019, "Quiet Harbour (1987)", true)]
    [InlineData("1970", 2021, "1970 - Quiet Harbour", true)]
    public void Doubts_a_match_that_does_not_fit(string title, int year, string file, bool byYear)
    {
        var why = Rules.FilmMismatch(title, null, year, file, null);
        Assert.NotNull(why);
        Assert.Equal(byYear, why.ByYear);
    }

    [Theory]
    // Shown in one language, and named in another.
    [InlineData("Der stille Hafen", "Quiet Harbour", "Quiet Harbour (2019)", null)]
    [InlineData("Der stille Hafen", null, "Quiet Harbour (2019)", "Quiet Harbour")]
    // Another alphabet says nothing.
    [InlineData("静かな港", "静かな港", "Quiet Harbour (2019)", null)]
    [InlineData("Quiet Harbour", "静かな港", "静かな港 (2019)", null)]
    public void Accepts_any_of_the_titles_of_a_film(string title, string? original, string file, string? listed) => Assert.Null(Rules.FilmMismatch(title, original, 2019, file, null, listed));

    [Fact]
    public void Learns_nothing_from_a_folder_for_a_decade()
    {
        Assert.Null(Rules.FilmMismatch("Quiet Harbour", null, 1995, "Quiet Harbour", "1990"));
        Assert.NotNull(Rules.FilmMismatch("1990", null, 1991, "Quiet Harbour", "1990s"));
    }

    [Theory]
    [InlineData("Slate.01.Blood.and.Duty.WEBRip.mkv", "Slate", "blood and duty")]
    [InlineData("Slate - 01 (1080p).mkv", "Slate", null)]
    [InlineData("Other.01.Blood.and.Duty.mkv", "Slate", null)]
    public void Finds_a_title_after_the_name_of_the_show(string file, string show, string? title) => Assert.Equal(title, Rules.TitleAfterShow(file, show));

    [Theory]
    [InlineData("The.Slate.Diaries.S01E01.Pilot.mkv", "The Slate Diaries")]
    [InlineData("S01E01 - Pilot.mkv", null)]
    [InlineData("Slate - 01.mkv", null)]
    public void Reads_which_show_a_file_is_from(string file, string? show) => Assert.Equal(show, Rules.ShowInFile(file));

    [Theory]
    [InlineData("Slate.2021.S01.1080p", "Slate", new[] { 2021 })]
    [InlineData("Slate S01E02 Summer of 1984.mkv", "Slate", new int[0])]
    [InlineData("Class of 1999 S01", "Class of 1999", new int[0])]
    public void Reads_the_year_of_a_show(string name, string show, int[] years) => Assert.Equal(years, Rules.ShowYears(name, show));

    [Theory]
    [InlineData("Slate.S01E02.1080p.WEB", "Slate.S01E02.1080p.WEB.mkv", true)]
    [InlineData("Slate - S01E02", "Slate.S01E02.mkv", true)]
    [InlineData("Uncut 4K", "Uncut 4K.mkv", true)]
    [InlineData("The Long Way", "The Long Way.mkv", false)]
    [InlineData(null, "The Long Way.mkv", false)]
    public void Knows_a_title_that_is_only_the_file_name(string? title, string file, bool same) => Assert.Equal(same, Rules.IsFileName(title, file));

    /* languages */
    [Theory]
    [InlineData("en", "eng", null, true)]
    [InlineData("en", "en-GB", null, true)]
    [InlineData("en", "English", null, true)]
    [InlineData("en", "jpn", "English", false)]
    [InlineData("en", "und", "English 5.1", true)]
    [InlineData("en", null, null, false)]
    [InlineData("en", "enm", null, false)]
    [InlineData("fr", "fre", null, true)]
    [InlineData("fr", "fra", null, true)]
    [InlineData("fr", null, "Français (Forcé)", true)]
    [InlineData("ja", null, "日本語字幕", true)]
    [InlineData("pt", "pt_BR", null, true)]
    [InlineData("nb", "nor", null, true)]
    [InlineData("no", "nob", null, true)]
    [InlineData("zh", "chi", null, true)]
    [InlineData("zh", null, "Cantonese 2.0", true)]
    [InlineData("de", null, "Commentary", false)]
    public void Knows_the_language_of_a_track(string code, string? language, string? title, bool same)
        => Assert.Equal(same, Tongue.Of(code, Library.Languages).Has(new MediaStream { Language = language, Title = title }));

    [Theory]
    [InlineData("und", true)]
    [InlineData(null, true)]
    [InlineData(" ", true)]
    [InlineData("eng", false)]
    public void Knows_a_track_without_a_label(string? language, bool unlabelled) => Assert.Equal(unlabelled, Rules.IsUnlabelled(new MediaStream { Language = language }));

    [Fact]
    public void Uses_the_language_of_the_server_when_none_is_chosen()
    {
        string[] Names(string? chosen, string? own) => Tongue.All(chosen, own, Library.Languages).Select(t => t.Name).ToArray();
        Assert.Equal(["French"], Names(string.Empty, "fr-CA"));
        Assert.Equal(["English"], Names(null, null));
        Assert.Equal(["Japanese", "Norwegian"], Names("ja, nb,no,jpn", "fr"));
        Assert.Equal(["Greek"], Names("el", null));
    }

    [Fact]
    public void Understands_the_language_that_a_source_names()
    {
        var chinese = Tongue.Of("zh", Library.Languages);
        // TMDb has a code of its own for Cantonese, and TVmaze writes the name.
        Assert.All(["zh", "cn", "Chinese", "zho"], l => Assert.True(chinese.Is(l)));
        Assert.False(chinese.Is("ja"));
    }

    [Theory]
    [InlineData("Signs & Songs", false, false, true)]
    [InlineData("English", true, false, true)]
    [InlineData("English", true, true, false)]
    [InlineData("Full", true, false, false)]
    [InlineData("Designs", false, false, false)]
    [InlineData("Français (Forcés)", false, false, true)]
    [InlineData("Español forzados", false, false, true)]
    public void Knows_subtitles_that_only_cover_signs(string title, bool forced, bool isDefault, bool partial)
        => Assert.Equal(partial, Rules.IsPartial(new MediaStream { Title = title, IsForced = forced, IsDefault = isDefault }));

    /* numbers */
    private static List<GuideEpisode> Listed(params int[] seasons)
        => seasons.SelectMany((n, s) => Enumerable.Range(1, n).Select(e => new GuideEpisode(s + 1, e, $"Title {s + 1} {e}", new DateTime(2001 + s, 1, 1, 0, 0, 0, DateTimeKind.Utc).AddDays(7 * e)))).ToList();

    [Fact]
    public void Finds_the_gap_in_a_season()
    {
        var gaps = Rules.Compare([(1, 1), (1, 3), (2, 1), (2, 2)], Listed(3, 2));
        Assert.Equal([(1, 2)], gaps.Missing.Select(e => (e.Season, e.Number)));
        Assert.Equal(0, gaps.Unknown);
    }

    [Fact]
    public void Understands_numbers_that_run_straight_through()
    {
        // Ten in each of two seasons, kept as 1 to 20 with number 13 missing.
        var gaps = Rules.Compare(Enumerable.Range(1, 20).Where(n => n != 13).Select(n => (1, n)).ToList(), Listed(10, 10));
        Assert.Equal([(2, 3)], gaps.Missing.Select(e => (e.Season, e.Number)));
    }

    [Fact]
    public void Understands_seasons_where_the_listing_runs_on()
    {
        var mine = Enumerable.Range(1, 2).SelectMany(s => Enumerable.Range(1, 10).Select(e => (s, e))).ToList();
        Assert.Empty(Rules.Compare(mine, Listed(20)).Missing);
    }

    [Fact]
    public void Understands_years_as_seasons()
    {
        var gaps = Rules.Compare([(2001, 1), (2001, 2), (2002, 1)], Listed(2, 2));
        Assert.Equal([(2, 2)], gaps.Missing.Select(e => (e.Season, e.Number)));
        Assert.Equal((2002, 2), gaps.Own(gaps.Missing[0]));
        Assert.NotNull(gaps.Note);
    }

    [Fact]
    public void Understands_seasons_that_carry_on_from_an_earlier_run()
    {
        var mine = Enumerable.Range(1, 3).SelectMany(s => Enumerable.Range(1, 20).Select(e => (s + 8, e))).Where(x => x != (10, 5)).ToList();
        var gaps = Rules.Compare(mine, Listed(20, 20, 20));
        Assert.Equal((10, 5), gaps.Own(Assert.Single(gaps.Missing)));
    }

    [Fact]
    public void Counts_numbers_that_no_one_lists() => Assert.Equal(2, Rules.Compare([(1, 1), (1, 2), (1, 98), (1, 99)], Listed(2)).Unknown);

    [Fact]
    public void Writes_seasons_as_short_as_possible()
    {
        var all = Enumerable.Range(0, 5).SelectMany(s => Enumerable.Range(1, 10).Select(e => (s, e))).ToList();
        var some = all.Where(x => x.s is 2 or 3 or 4 || (x.s == 1 && x.e is 2 or 3 or 4 or 9 && x.s == 1) || (x.s == 0 && x.e == 7)).ToList();
        Assert.Equal(
            [new Part("Specials", "Episode 7"), new Part("Season 1", "Episodes 2–4, 9"), new Part("Seasons 2–4", "All 30 episodes", true)],
            Rules.Seasons(some, all));
    }

    [Fact]
    public void Writes_lists_and_counts()
    {
        Assert.Equal("2–4, 9, 12", Rules.Runs([12, 4, 3, 2, 9, 9]));
        Assert.Equal("a, b and 2 more", Rules.Some(["a", "b", "c", "d"], 2));
        Assert.Equal("1 file", Rules.Plural(1, "file"));
        Assert.Equal("0 files", Rules.Plural(0, "file"));
    }

    [Fact]
    public void Finds_an_episode_by_the_title_in_its_file()
    {
        List<(string, GuideEpisode)> listed = [.. new[] { "The Heist (1)", "Reef Blower", "Help Wanted", "The Heist (2)", "Lost & Found", "Home", "Home" }.Select((t, i) => (Rules.TitleKey(t), new GuideEpisode(1, i + 1, t, null)))];
        int[] Held(string file) => Rules.ByTitle(file, listed).Select(e => e.Number).ToArray();
        Assert.Equal([1], Held("Show S01E09 The Heist, Part 1.mkv"));
        Assert.Equal([3, 2], Held("Show S01E09 Help Wanted + Reef Blower.mkv"));
        Assert.Equal([2], Held("Show S01E09 Reef Blowers.mkv"));
        Assert.Equal([4], Held("Show S01E09 The Heist, Part Two.mkv"));
        // Two in one file, or one title with the same signs in it.
        Assert.Equal([3, 2], Held("Show S01E09 Help Wanted & Reef Blower.mkv"));
        Assert.Equal([3, 2], Held("Show S01E09 Help Wanted, Reef Blower.mkv"));
        Assert.Equal([5], Held("Show S01E09 Lost & Found.mkv"));
        Assert.Empty(Held("Show S01E09 Help Wanted & Something Else.mkv"));
        // The longer story that an episode is part of.
        Assert.Equal([2], Held("Show S01E09 The Long Story - Reef Blower.mkv"));
        // A title used twice says nothing.
        Assert.Empty(Held("Show S01E09 Home.mkv"));
    }

    [Theory]
    [InlineData("The Heist, Part Two", "The Heist (2)")]
    [InlineData("The Heist Part II", "The Heist, Pt. 2")]
    public void Takes_every_way_to_count_parts_as_the_same(string a, string b) => Assert.Equal(Rules.TitleKey(a), Rules.TitleKey(b));
}
