using System.Collections.Concurrent;
using System.Globalization;
using Jellyfin.Data.Enums;
using MediaBrowser.Controller.Dto;
using MediaBrowser.Controller.Entities;
using MediaBrowser.Controller.Entities.Movies;
using MediaBrowser.Controller.Entities.TV;
using MediaBrowser.Controller.Library;
using MediaBrowser.Model.Entities;
using MediaBrowser.Model.Globalization;
using MediaBrowser.Model.IO;
using Microsoft.Extensions.Logging;
using static Jellyfin.Plugin.Lounge.Curator.Rules;

namespace Jellyfin.Plugin.Lounge.Curator;

/// <summary>
/// What a library should have, by the settings: the languages of the sound and the subtitles, any of which will do, the size
/// below which a video is small, whether age ratings matter because an account has an age limit, and which language the
/// server fetches details in. Picked has the ids of each title whose match was chosen by hand, and Unchecked the libraries to
/// leave out.
/// </summary>
public record Wanted(Tongue[] Audio, Tongue[] Subtitles, int Lines = 720, bool Ratings = false, string? Details = null, IReadOnlyDictionary<Guid, Dictionary<string, string>>? Picked = null, string[]? Unchecked = null);

/// <summary>Reads the library once and runs every rule over it. It changes nothing.</summary>
public partial class Checks(ILibraryManager library, IMediaSourceManager media, ILocalizationManager languages, Guide guide, HostPaths paths, SourceChoice sources, Wanted wanted, ILogger logger, Action<string, int, int> progress, CancellationToken stop)
{
    private readonly Report _report = new() { At = DateTime.UtcNow, Version = Report.Current, Audio = wanted.Audio.Select(t => t.Name).ToArray(), Subtitles = wanted.Subtitles.Select(t => t.Name).ToArray(), Lines = wanted.Lines };

    // Each library by the folders it is in, and the folders of those that are not checked.
    private readonly Dictionary<string, VirtualFolderInfo> _libraries = new(Disk.Paths);
    private readonly HashSet<string> _outside = new(Disk.Paths);

    // The films in those, by their ids on TMDb.
    private int[] _elsewhere = [];

    // What Jellyfin was told to leave as it is.
    private HashSet<Guid> _locked = [];
    private readonly Dictionary<Guid, IReadOnlyList<MediaStream>> _streams = [];

    // The other files that Jellyfin shows as versions of a title.
    private readonly Dictionary<Guid, List<Video>> _versions = [];
    private readonly List<Show> _shows = [];
    private List<Movie> _films = [];
    private Dictionary<Guid, GuideFilm> _filmGuide = [];

    // The films in each folder.
    private ILookup<string, Movie>? _folders;

    // The years in the names of the files, by the title in them.
    private ILookup<string, int[]>? _fileNames;

    // How many numbers of a show are claimed by files that hold different episodes.
    private readonly Dictionary<Show, int> _misread = [];

    // The number each file has by its own name, which most checks ask for again.
    private readonly ConcurrentDictionary<Guid, (int Season, int Episode)?> _numbers = new();
    private readonly HashSet<Guid> _mismatched = [];

    // Titles that a rule could not deal with.
    private readonly HashSet<Guid> _failed = [];

    // Matched to a show from another year.
    private readonly HashSet<Guid> _otherYear = [];

    // Downloads that are still coming in, by path.
    private HashSet<string> _arriving = [];

    // The films and episodes in each folder.
    private ILookup<string, Video>? _videos;

    // The subtitle files on the disk, by the folder of the videos they are for.
    private Dictionary<string, List<string>> _subtitles = [];

    // The share of a show's episodes whose title differs from the file name.
    private readonly Dictionary<Show, double> _retitled = [];

    // The listed episodes each file holds, by the title or the day in its name.
    private readonly Dictionary<Show, Dictionary<Guid, List<GuideEpisode>>> _held = [];

    // One show. Several folders matched to the same show count as one.
    private sealed class Show
    {
        public required Series Main { get; init; }

        public required List<Series> Parts { get; init; }

        public required List<Episode> Episodes { get; init; }

        public required List<Season> Seasons { get; init; }

        public GuideShow? Guide { get; set; }

        public HashSet<(int Season, int Episode)> Packed { get; } = [];

        public string Name => Main.Name;
    }

    /// <summary>The libraries there are rules for: those with films and series that are not turned off.</summary>
    public static IEnumerable<VirtualFolderInfo> Checkable(ILibraryManager library)
        => library.GetVirtualFolders().Where(f => f.CollectionType is null or CollectionTypeOptions.movies or CollectionTypeOptions.tvshows or CollectionTypeOptions.mixed && f.LibraryOptions?.Enabled != false);

    /// <summary>Gets a value indicating whether a library scan began while the library was being read. Then much looks missing that is not.</summary>
    public bool Halfway { get; private set; }

    public async Task<Report> Run()
    {
        var quiet = !library.IsScanRunning;
        progress("Reading the library", 0, 0);
        ReadLibrary();
        var disk = ReadDisk();
        if (quiet && library.IsScanRunning)
        {
            Halfway = true;
            return _report;
        }

        _arriving = disk.Unfinished.Select(f => f.Path).ToHashSet(Disk.Paths);
        _subtitles = disk.Subtitles;
        await LookUp().ConfigureAwait(false);

        progress("Comparing", 0, 0);
        CheckDisk(disk);
        foreach (var show in _shows)
        {
            await Try(show.Main, async () =>
            {
                // Compared with another show, everything would seem to be missing.
                if (IsFilm(show) is null && !CheckYears(show))
                {
                    await CheckListings(show).ConfigureAwait(false);
                }

                CheckShowDetails(show);
                CheckShowFiles(show);
                CheckShowCopies(show);
            }).ConfigureAwait(false);
        }

        foreach (var film in _films)
        {
            await Try(film, () =>
            {
                CheckFilm(film);
                CheckFilmFile(film);
            }).ConfigureAwait(false);
        }

        await CheckFilmSets().ConfigureAwait(false);
        await CheckFilmCopies().ConfigureAwait(false);
        await CheckTracks().ConfigureAwait(false);
        AddNotes();
        _report.Findings = _report.Findings.OrderBy(f => f.Title, StringComparer.OrdinalIgnoreCase).ToList();
        return _report;
    }

    // One title that a rule cannot deal with must not stop the others.
    private async Task Try(BaseItem title, Func<Task> check)
    {
        stop.ThrowIfCancellationRequested();
        try
        {
            await check().ConfigureAwait(false);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            logger.LogError(e, "Curator could not check {Title}", title.Name);
            if (_failed.Add(title.Id))
            {
                Add(Kind.Unchecked, "failed", title, 1, [FolderOf(title)], new Finding());
            }
        }
    }

    private Task Try(BaseItem title, Action check) => Try(title, () =>
    {
        check();
        return Task.CompletedTask;
    });

    /* --------------------------------------------------------------- reading */
    private void ReadLibrary()
    {
        var mine = Checkable(library).Where(f => wanted.Unchecked?.Contains(f.ItemId) != true).ToList();
        foreach (var f in mine)
        {
            foreach (var l in f.Locations)
            {
                _libraries[Path.TrimEndingDirectorySeparator(l)] = f;
            }
        }

        _outside.UnionWith(library.GetVirtualFolders().SelectMany(f => f.Locations).Select(Path.TrimEndingDirectorySeparator).Where(l => !_libraries.ContainsKey(l)));

        // Seasons without a folder of their own have no path.
        List<T> All<T>(BaseItemKind kind)
            where T : BaseItem
            => Every<T>(kind).Where(i => Root(i.Path) is not null).ToList();

        List<T> Every<T>(BaseItemKind kind)
            where T : BaseItem
            => library.GetItemList(new InternalItemsQuery { IncludeItemTypes = [kind], Recursive = true, IsVirtualItem = false, GroupByPresentationUniqueKey = false, DtoOptions = new DtoOptions(true) }).OfType<T>().DistinctBy(i => i.Id).ToList();

        var films = Every<Movie>(BaseItemKind.Movie).ToLookup(f => Root(f.Path) is not null);
        _films = ReadVersions(films[true].ToList());
        _elsewhere = films[false].Select(f => int.TryParse(Id(f, "Tmdb"), CultureInfo.InvariantCulture, out var id) ? id : 0).ToArray();
        var episodes = ReadVersions(All<Episode>(BaseItemKind.Episode)).ToLookup(e => e.SeriesId);
        var seasons = Every<Season>(BaseItemKind.Season).ToLookup(s => s.SeriesId);
        var series = All<Series>(BaseItemKind.Series);

        // A folder can be known by another id than the next one of the same show. Those with both tell which belong together.
        var both = series.Where(s => Id(s, "Tmdb") is not null && Id(s, "Tvdb") is not null).GroupBy(s => Id(s, "Tvdb")!).Where(g => g.Select(s => Id(s, "Tmdb")).Distinct().Count() == 1).ToDictionary(g => g.Key, g => Id(g.First(), "Tmdb")!);
        foreach (var g in series.GroupBy(s => Id(s, "Tmdb") is { } t ? "tmdb" + t : Id(s, "Tvdb") is { } v ? both.TryGetValue(v, out var same) ? "tmdb" + same : "tvdb" + v : s.Id.ToString("N")))
        {
            var parts = g.OrderByDescending(s => episodes[s.Id].Count()).ThenBy(s => s.Path, StringComparer.Ordinal).ToList();
            _shows.Add(new Show { Main = parts[0], Parts = parts, Episodes = parts.SelectMany(s => episodes[s.Id]).ToList(), Seasons = parts.SelectMany(s => seasons[s.Id]).ToList() });
        }

        _locked = _films.Concat<BaseItem>(series).Concat(_shows.SelectMany(s => s.Episodes)).Where(i => i.IsLocked).Select(i => i.Id).ToHashSet();
        var all = _films.Cast<Video>().Concat(_shows.SelectMany(s => s.Episodes)).SelectMany(Versions).DistinctBy(v => v.Id).ToList();
        for (var i = 0; i < all.Count; i++)
        {
            if (i % 50 == 0)
            {
                stop.ThrowIfCancellationRequested();
                progress("Reading audio and subtitle tracks", i, all.Count);
            }

            _streams[all[i].Id] = media.GetMediaStreams(all[i].Id);
        }

        // Counted by the label, as there are only a few of those.
        int Files(IEnumerable<string> labels, MediaStreamType type) => _streams.Values.Count(l => l.Any(s => s.Type == type && labels.Contains(s.Language)));
        _report.Languages = _streams.Values.SelectMany(l => l).Where(s => s.Type is MediaStreamType.Audio or MediaStreamType.Subtitle && !IsUnlabelled(s)).Select(s => s.Language).Distinct().ToList()
            .GroupBy(l => Tongue.Of(l.Split('-', '_')[0].Trim(), languages) is var t ? (t.Code, t.Name) : default).Select(g => new Spoken(g.Key.Code, g.Key.Name, Files(g, MediaStreamType.Audio), Files(g, MediaStreamType.Subtitle)))
            .OrderByDescending(s => s.Audio).ThenByDescending(s => s.Subtitles).ThenBy(s => s.Name, StringComparer.Ordinal).ToList();
    }

    // Finds the other versions of each title, and leaves those out of the list itself.
    private List<T> ReadVersions<T>(List<T> all)
        where T : Video
    {
        foreach (var some in all.Chunk(500))
        {
            var more = library.GetItemIdsWithAlternateVersions(some.Select(v => v.Id).ToList());
            foreach (var v in some.Where(v => more.Contains(v.Id)))
            {
                _versions[v.Id] = library.GetLocalAlternateVersionIds(v).Select(id => library.GetItemById<Video>(id)).OfType<Video>().Concat(library.GetLinkedAlternateVersions(v)).Where(o => o.Id != v.Id && o.Path is not null).DistinctBy(o => o.Id).ToList();
            }
        }

        var others = _versions.Values.SelectMany(l => l).Select(v => v.Id).ToHashSet();
        return all.Where(v => v.PrimaryVersionId is null || !others.Contains(v.Id)).ToList();
    }

    // Every file of a title, its own first.
    private IEnumerable<Video> Versions(Video title) => (_versions.GetValueOrDefault(title.Id) ?? []).Prepend(title);

    private Disk ReadDisk()
    {
        var known = new HashSet<string>(Disk.Paths);
        foreach (var v in _films.Cast<Video>().Concat(_shows.SelectMany(s => s.Episodes)).SelectMany(Versions))
        {
            known.Add(v.Path);
            known.UnionWith(v.LocalAlternateVersions ?? []);
            known.UnionWith(v.AdditionalParts ?? []);
        }

        // Extras and anything else Jellyfin knows by its file.
        foreach (var v in library.GetItemList(new InternalItemsQuery { IncludeItemTypes = [BaseItemKind.Video, BaseItemKind.Trailer, BaseItemKind.MusicVideo], Recursive = true, GroupByPresentationUniqueKey = false, DtoOptions = new DtoOptions(false) }))
        {
            if (v.Path is not null)
            {
                known.Add(v.Path);
            }
        }

        // Jellyfin itself says what it was told to leave out.
        var disk = new Disk([.. _libraries.Keys, .. _outside], (path, folder) => library.IgnoreFile(new FileSystemMetadata { Exists = true, FullName = path, Name = Path.GetFileName(path), Extension = Path.GetExtension(path), IsDirectory = folder }, null!));
        var n = 0;
        foreach (var root in _libraries.Keys)
        {
            progress("Looking through the folders", n++, _libraries.Count);
            disk.Read(root, known, stop);
        }

        return disk;
    }

    private async Task LookUp()
    {
        guide.Begin(stop);
        var done = 0;
        var total = _shows.Count + _films.Count;
        await Task.WhenAll(_shows.Select(async show =>
        {
            // The others are only asked where they are needed.
            show.Guide = sources.Shows.Length > 0 ? await Listing(show, sources.Shows[0]).ConfigureAwait(false) : null;

            progress("Looking up episodes and films", Interlocked.Increment(ref done), total);
        })).ConfigureAwait(false);
        var films = await Task.WhenAll(_films.Select(async film =>
        {
            // TMDb also says how long a film is and which language it was made in.
            var found = sources.Films.Contains(SourceChoice.Tmdb) && await TmdbId(film, true).ConfigureAwait(false) is { } id ? await guide.Film(id, stop).ConfigureAwait(false) : null;
            progress("Looking up episodes and films", Interlocked.Increment(ref done), total);
            return (film.Id, found);
        })).ConfigureAwait(false);
        _filmGuide = films.Where(f => f.found is not null).ToDictionary(f => f.Id, f => f.found!);
    }

    private async Task<GuideShow?> Listing(Show show, string source)
    {
        var (tvdb, imdb, key) = (Id(show.Main, "Tvdb"), Id(show.Main, "Imdb"), sources.Key(source));
        switch (source)
        {
            case SourceChoice.Tmdb:
                return await TmdbId(show.Main, false).ConfigureAwait(false) is { } id ? await guide.Show(id, show.Main.DisplayOrder, stop).ConfigureAwait(false) : null;
            case SourceChoice.TvMaze:
                return await guide.TvMaze(tvdb, imdb, show.Name, show.Main.ProductionYear, stop).ConfigureAwait(false);
            case SourceChoice.Tvdb or SourceChoice.Omdb or SourceChoice.Trakt:
                return await guide.Keyed(source, key!, tvdb, imdb, stop).ConfigureAwait(false);
        }

        var tmdb = int.TryParse(Id(show.Main, "Tmdb"), CultureInfo.InvariantCulture, out var n) ? n : (int?)null;
        if ((tmdb is null && tvdb is null) || await guide.Anime(source, key, tmdb, tvdb, stop).ConfigureAwait(false) is not { } anime)
        {
            return null;
        }

        // TMDb and TheTVDB often split an anime into seasons differently. The files follow one of them.
        var mine = show.Episodes.SelectMany(Numbers).Where(x => x.Season > 0).ToHashSet();
        int Fits(GuideShow g) => g.Episodes.Count(e => mine.Contains((e.Season, e.Number)));
        return Fits(anime.ByTvdb) > Fits(anime.ByTmdb) ? anime.ByTvdb : anime.ByTmdb;
    }

    // Compares with the first source. The next stands in when that one does not have the show, or lists one that does not fit.
    private async Task CheckListings(Show show)
    {
        var (findings, notes) = (_report.Findings.Count, _report.Notes.Count);
        void Forget()
        {
            _report.Findings.RemoveRange(findings, _report.Findings.Count - findings);
            _report.Notes.RemoveRange(notes, _report.Notes.Count - notes);
            _mismatched.Remove(show.Main.Id);
        }

        var first = show.Guide;
        var used = -1;
        for (var i = 0; i < sources.Shows.Length && used < 0; i++)
        {
            show.Guide = i == 0 ? first : await Listing(show, sources.Shows[i]).ConfigureAwait(false);
            if (show.Guide is null)
            {
                continue;
            }

            Forget();
            CheckEpisodeTitles(show);
            used = CheckEpisodes(show) ? i : used;
        }

        if (used < 0)
        {
            // None fits, so say what is wrong with the first choice.
            show.Guide = first;
            Forget();
            CheckEpisodeTitles(show);
            CheckEpisodes(show);
            return;
        }

        var main = show.Guide!;
        var specials = main.Specials;
        for (var i = used + 1; i < sources.Shows.Length && (sources.All || !specials); i++)
        {
            show.Guide = await Listing(show, sources.Shows[i]).ConfigureAwait(false);
            _held[show] = Held(show);

            // Some list no specials, so those come from the next one that does.
            var fits = CheckEpisodes(show, main, !sources.All);
            specials |= fits && show.Guide!.Specials;
        }

        show.Guide = main;
        _held[show] = Held(show);
    }

    private async Task<int?> TmdbId(BaseItem item, bool film)
    {
        if (int.TryParse(Id(item, "Tmdb"), CultureInfo.InvariantCulture, out var id))
        {
            return id;
        }

        foreach (var (name, source) in new[] { ("Imdb", "Imdb"), ("Tvdb", "TvDb") })
        {
            if (Id(item, name) is { } other && await guide.Find(source, other, film, stop).ConfigureAwait(false) is { } found)
            {
                return found;
            }
        }

        return null;
    }

    /* ---------------------------------------------------------- missing things */
    // False if the listing does not fit the files. With a main listing, only what that one lacks is reported.
    private bool CheckEpisodes(Show show, GuideShow? main = null, bool onlySpecials = false)
    {
        if (show.Guide is not { } listing)
        {
            return false;
        }

        var known = main?.Episodes.Select(e => (e.Season, e.Number)).ToHashSet();
        var titles = main?.Episodes.Select(e => TitleKey(e.Name)).Where(t => t.Length > 0).ToHashSet();
        bool Extra(GuideEpisode e) => known is null || (!(e.Season > 0 && known.Contains((e.Season, e.Number))) && !titles!.Contains(TitleKey(e.Name)));
        var links = new List<Link>();
        if (listing.Url is not null)
        {
            links.Add(new Link(listing.Source, listing.Url));
        }

        // Aired yesterday or earlier: today's may not be out here yet.
        var aired = listing.Episodes.Where(e => e.Aired < DateTime.UtcNow.Date).ToList();
        var real = show.Episodes.Where(e => !IsCredits(e.Path, e.RunTimeTicks)).ToList();
        var crowded = ByNumber(show).Where(g => g.Count() > 3).Select(g => g.Key).ToHashSet();
        var have = real.SelectMany(Numbers).Where(n => !crowded.Contains(n)).ToHashSet();
        var numbered = have.Count(e => e.Item1 > 0);
        var gaps = Straight(real, aired, crowded) ?? Compare(have, aired);
        // Titles settle it where the numbers do not agree: a file under another number still holds the episode it is named after.
        var byTitle = _held.GetValueOrDefault(show) ?? [];
        var held = byTitle.Values.SelectMany(l => l).Select(e => (e.Season, e.Number)).ToHashSet();
        var absent = gaps.Missing;
        if (!gaps.Counted && real.Count(e => byTitle.TryGetValue(e.Id, out var l) && Number(e) is { } n && l.All(x => (x.Season, x.Number) != n)) > 2)
        {
            var others = real.Where(e => !byTitle.ContainsKey(e.Id)).SelectMany(Numbers).ToHashSet();
            absent = aired.Where(e => e.Season > 0 && !others.Contains((e.Season, e.Number))).ToList();
        }

        var regular = aired.Count(e => e.Season > 0);

        // Most of the files are not in the listing at all: this is very likely another show with a similar name.
        var strange = _retitled.GetValueOrDefault(show) > 0.6;
        if (gaps.Unknown > 5 && gaps.Unknown > numbered * (strange ? 0.3 : 0.6))
        {
            if (main is not null)
            {
                return false;
            }

            _mismatched.Add(show.Main.Id);
            Add(Kind.Unchecked, show, "numbers", 1, new Finding { Detail = $"{gaps.Unknown:N0} of {Plural(numbered, "episode")} not on {listing.Source}", Source = listing.Source, Links = links });
            Add(Kind.Match, show, "numbers", gaps.Unknown, new Finding { Total = numbered, Unsure = true, Parts = [new Part("Matched to", $"{listing.Name}, {Plural(regular, "episode")}"), new Part("In library", $"{Plural(numbered, "episode")}, {gaps.Unknown:N0} not on {listing.Source}")], Source = listing.Source, Links = links });
            return false;
        }

        // Files without any number may be all of these episodes, or none.
        if (have.Count == 0 && held.Count == 0 && real.Count(e => Number(e) is null) > 2)
        {
            if (main is null)
            {
                Add(Kind.Unchecked, show, "unnumbered", real.Count, new Finding { Source = listing.Source, Links = links });
            }

            return false;
        }

        var gone = absent.Where(Extra).Where(e => !held.Contains((e.Season, e.Number))).ToList();
        var missing = gone.Where(e => !show.Packed.Contains((e.Season, e.Number))).ToList();
        var packed = gone.Count - missing.Count;
        var all = aired.Where(e => e.Season > 0 && (gaps.Note is null || e.Aired is not null)).Select(gaps.Own).ToList();
        if (main is null && InLongFiles(real, missing, gaps.Own) is { Count: > 0 } inside)
        {
            missing.RemoveAll(inside.ContainsKey);
            Add(Kind.Episodes, show, "double", inside.Count, new Finding
            {
                Source = listing.Source, Links = links, Unsure = true, Parts = Seasons(inside.Keys.Select(gaps.Own), all), Entries = inside.OrderBy(x => gaps.Own(x.Key)).Select(x => (Own: gaps.Own(x.Key), File: x.Value))
                    .Select(x => new Entry($"{Path.GetFileName(x.File.Path)} may also hold episode {x.Own.Episode}", paths.Outside(x.File.Path), SeasonName(x.Own.Season))).ToList()
            });
        }

        if (missing.Count > 0 && _misread.GetValueOrDefault(show) > Math.Max(5, have.Count * 0.05))
        {
            // Any gap found now would come from the numbers, not from the files.
            Add(Kind.Unchecked, show, "misread", 1, new Finding { Detail = $"{Plural(_misread[show], "episode number")} used by more than one episode", Source = listing.Source, Links = links });
        }
        else if (missing.Count > 0 && !onlySpecials)
        {
            var differs = gaps.Unknown > Math.Max(3, numbered * 0.1);
            var parts = Seasons(missing.Select(gaps.Own), all);
            var group = main is not null ? "extra" : regular == missing.Count + packed ? "all" : parts.Any(p => p.Whole) ? "seasons" : differs ? "numbers" : "some";
            Add(Kind.Episodes, show, main is null ? string.Empty : listing.Source, missing.Count, new Finding
            {
                Source = listing.Source, Links = links, Group = group, Unsure = differs && !parts.Any(p => p.Whole), Parts = parts, Total = regular, Have = regular - gone.Count, Entries = Listed(missing, gaps.Own, listing),
                Detail = string.Join(". ", new[] { gaps.Note?.Replace("TMDb", listing.Source, StringComparison.Ordinal), differs ? $"{Plural(gaps.Unknown, "file")} with numbers {listing.Source} does not list" : null, packed > 0 ? $"{packed:N0} more in archives that are not extracted" : null }.OfType<string>())
            });
        }

        // Specials are numbered loosely, so a name match also counts as having it.
        var names = show.Episodes.Where(e => e.ParentIndexNumber is null or 0 || !IsNumbered(e)).SelectMany(e => new[] { e.Name, Path.GetFileNameWithoutExtension(e.Path) }).Select(Squash).Where(n => n.Length > 0).ToList();
        var specials = aired.Where(Extra).Where(e => e.Season == 0 && !have.Contains((0, e.Number)) && !held.Contains((0, e.Number)) && !(Squash(e.Name) is { Length: > 5 } n && names.Any(x => x.Contains(n, StringComparison.Ordinal)))).ToList();
        if (show.Episodes.Count == 0)
        {
            return true;
        }

        if (main is null)
        {
            CheckUpcoming(show, listing, absent, links);
        }

        // Most listings mix a few full specials with many clips.
        foreach (var g in specials.GroupBy(e => e.Minutes >= 20 ? "full" : e.Minutes > 0 ? "short" : "unknown"))
        {
            var l = g.ToList();
            Add(Kind.Specials, show, (g.Key == "full" ? string.Empty : g.Key) + (main is null ? string.Empty : listing.Source), l.Count, new Finding { Source = listing.Source, Links = links, Group = g.Key, Parts = l.Select(e => new Part(e.Name, e.Aired!.Value.Year.ToString(CultureInfo.InvariantCulture))).ToList(), Entries = Listed(l, e => (e.Season, e.Number), listing) });
        }

        return true;
    }

    // The missing episodes that are probably in the file of the one before, as that is about twice as long as the others.
    private Dictionary<GuideEpisode, Episode> InLongFiles(List<Episode> real, List<GuideEpisode> missing, Func<GuideEpisode, (int Season, int Episode)> own)
    {
        var found = new Dictionary<GuideEpisode, Episode>();
        foreach (var season in real.Where(e => e.RunTimeTicks is > 0 && Number(e) is { Season: > 0 }).GroupBy(e => Number(e)!.Value.Season).Where(g => g.Count() > 2))
        {
            var usual = Middle(season.Select(e => e.RunTimeTicks!.Value));
            var files = season.Where(e => HalfInFile(e.Path) is null && Numbers(e).Count() == 1).DistinctBy(e => Number(e)!.Value).ToDictionary(e => Number(e)!.Value.Episode);
            foreach (var m in missing.Where(m => own(m).Season == season.Key))
            {
                if (files.TryGetValue(own(m).Episode - 1, out var e) && e.RunTimeTicks > usual * 1.7 && e.RunTimeTicks < usual * 2.6)
                {
                    found[m] = e;
                }
            }
        }

        return found;
    }

    private static double Middle(IEnumerable<long> l) => l.Order().ToList() is var all && all.Count > 0 ? (all[(all.Count - 1) / 2] + all[all.Count / 2]) / 2.0 : 0;

    // Announced episodes, for shows that are being kept up with.
    private void CheckUpcoming(Show show, GuideShow listing, List<GuideEpisode> absent, List<Link> links)
    {
        var today = DateTime.UtcNow.Date;
        var next = listing.Episodes.Where(e => e.Season > 0 && e.Aired >= today && e.Aired < today.AddDays(90)).OrderBy(e => e.Aired).ThenBy(e => e.Number).ToList();
        var last = listing.Episodes.Where(e => e.Season > 0 && e.Aired < today).MaxBy(e => (e.Season, e.Number))?.Season;
        if (next.Count > 0 && last is not null && listing.Episodes.Count(e => e.Season == last && e.Aired < today) > absent.Count(e => e.Season == last))
        {
            Add(Kind.Upcoming, show, "shows", next.Count, new Finding { Source = listing.Source, Links = links, Parts = next.Select(e => new Part($"S{e.Season} E{e.Number}", string.Empty, false, e.Aired)).ToList(), Entries = Listed(next, e => (e.Season, e.Number), listing) });
        }
    }

    // Names that also count from the first season, such as "S02E01 - 021", say exactly which episode a file is.
    private Gaps? Straight(List<Episode> real, List<GuideEpisode> aired, HashSet<(int, int)> crowded)
    {
        var regular = aired.Where(e => e.Season > 0).OrderBy(e => e.Season).ThenBy(e => e.Number).ToList();
        var counted = real.Select(e => AbsoluteInFile(e.Path)).OfType<int>().Where(n => n > 0 && n <= regular.Count).ToHashSet();
        if (counted.Count < 20 || counted.Count < real.Count * 0.6 || counted.Count <= regular.TakeWhile(e => e.Season == 1).Count() * 0.2)
        {
            return null;
        }

        var held = counted.Select(n => (regular[n - 1].Season, regular[n - 1].Number)).ToHashSet();
        var last = regular[^1].Season;
        var unknown = 0;
        foreach (var n in real.Where(e => AbsoluteInFile(e.Path) is null).SelectMany(Numbers).Where(n => !crowded.Contains(n)).ToList())
        {
            // A second run in a folder of its own is often numbered as if it were the first.
            var at = held.Contains(n) && regular.Any(e => e.Season == last && e.Number == n.Episode) ? (last, n.Episode) : n;
            unknown += regular.Any(e => (e.Season, e.Number) == at) || at.Item1 == 0 ? 0 : 1;
            held.Add(at);
        }

        return new Gaps(regular.Where(e => !held.Contains((e.Season, e.Number))).ToList(), unknown, true, e => (e.Season, e.Number));
    }

    private (int Season, int Episode)? Number(Episode e) => _numbers.GetOrAdd(e.Id, _ => NumberOf(e.Path, e.ParentIndexNumber, e.IndexNumber));

    // In "Show 301" the 3 is the season. Jellyfin shows such a file as episode 301, which it only is if there is one.
    private void SplitNumbers(Show show)
    {
        var listed = (show.Guide?.Episodes ?? []).Select(e => (e.Season, e.Number)).ToHashSet();
        foreach (var folder in show.Episodes.Where(e => CodeInFile(Path.GetFileName(e.Path)) is null).GroupBy(e => Path.GetDirectoryName(e.Path)))
        {
            var season = SeasonInFolder(Path.GetFileName(folder.Key) ?? string.Empty);
            var files = folder.Select(e => (e.Id, Own: _numbers[e.Id] = NumberOf(e.Path, e.ParentIndexNumber, e.IndexNumber))).Where(f => f.Own is { Season: > 0 })
                .Select(f => (f.Id, Own: f.Own!.Value, Split: (Season: f.Own.Value.Episode / 100, Episode: f.Own.Value.Episode % 100))).ToList();
            if (files.Count > 0 && !files.Any(f => listed.Contains(f.Own)) && files.Count(f => listed.Contains(f.Split)) > files.Count * 0.8
                && (season is null ? files.DistinctBy(f => f.Split.Season).Count() > 1 : files.All(f => f.Split.Season == season)))
            {
                files.ForEach(f => _numbers[f.Id] = f.Split);
            }
        }
    }

    private IEnumerable<(int Season, int Episode)> Numbers(Episode e)
    {
        if (Number(e) is not { } first)
        {
            return [];
        }

        var last = (LastInFile(e.Path) ?? (e.IndexNumber == first.Episode ? e.IndexNumberEnd : null)) is { } end ? Math.Clamp(end, first.Episode, first.Episode + 50) : first.Episode;
        return Enumerable.Range(first.Episode, last - first.Episode + 1).Select(n => (first.Season, n));
    }

    private static List<Entry> Listed(IEnumerable<GuideEpisode> l, Func<GuideEpisode, (int Season, int Episode)> own, GuideShow listing)
        => l.Select(e => (e.Name, Own: own(e), Page: listing.Page(e))).OrderBy(e => e.Own).Select(e => new Entry(e.Name.Length > 0 ? $"{e.Own.Episode}. {e.Name}" : $"Episode {e.Own.Episode}", null, SeasonName(e.Own.Season), e.Page)).ToList();

    private async Task CheckFilmSets()
    {
        // A film that is certainly something else says nothing about what is missing.
        var wrong = _report.Findings.Where(f => f.Kind == Kind.Match && !f.Unsure).Select(f => f.ItemId).ToHashSet();
        var films = _films.Where(f => !wrong.Contains(f.Id.ToString("N"))).ToList();
        var mine = films.Select(f => (Film: f, Tmdb: int.TryParse(Id(f, "Tmdb"), CultureInfo.InvariantCulture, out var id) ? id : (int?)null)).ToList();
        var ids = mine.Select(f => f.Tmdb).OfType<int>().ToHashSet();
        var have = ids.Concat(_elsewhere).ToHashSet();

        // Films whose series an earlier source had, and every film those sources listed.
        var done = new HashSet<Guid>();
        var listed = new HashSet<int>();
        foreach (var source in sources.Films)
        {
            var sets = new List<(string Key, GuideSet Set, List<Movie> Films)>();
            if (source == SourceChoice.Tmdb)
            {
                foreach (var g in films.Where(f => _filmGuide.GetValueOrDefault(f.Id)?.SetId is not null).GroupBy(f => _filmGuide[f.Id].SetId!.Value))
                {
                    if (await guide.Set(g.Key, stop).ConfigureAwait(false) is { } set)
                    {
                        sets.Add((g.Key.ToString(CultureInfo.InvariantCulture), set, g.ToList()));
                    }
                }
            }
            else
            {
                foreach (var set in source == SourceChoice.Wikidata ? await guide.Wikidata(ids, stop).ConfigureAwait(false) : await guide.AnimeFilms(ids, stop).ConfigureAwait(false))
                {
                    var parts = set.Parts.Select(p => p.Id).ToHashSet();
                    var name = set.Url![(set.Url!.LastIndexOf('/') + 1)..];
                    sets.Add((source == SourceChoice.Wikidata ? name : source + name, set, mine.Where(f => f.Tmdb is { } id && parts.Contains(id)).Select(f => f.Film).ToList()));
                }
            }

            // The smallest first, as a film can be in a series and in the franchise around it. Each film is told of once.
            var told = new HashSet<int>();
            foreach (var (key, set, held) in sets.OrderBy(s => s.Set.Parts.Count))
            {
                if (held.Count == 0 || (!sources.All && held.All(f => done.Contains(f.Id))))
                {
                    continue;
                }

                CheckFilmSet(key, set, held, have, p => !listed.Contains(p.Id) && told.Add(p.Id));
            }

            done.UnionWith(sets.Where(s => s.Set.Parts.Count > 1).SelectMany(s => s.Films).Select(f => f.Id));
            listed.UnionWith(sets.SelectMany(s => s.Set.Parts).Select(p => p.Id));
        }
    }

    private void CheckFilmSet(string key, GuideSet set, List<Movie> films, HashSet<int> have, Func<GuidePart, bool> isNew)
    {
        // The film may be on disk under a wrong match.
        _fileNames ??= _films.ToLookup(f => Squash(CleanName(Path.GetFileNameWithoutExtension(f.Path))).TrimEnd('s'), f => Years(Path.GetFileName(f.Path)));
        bool OnDisk(GuidePart p) => _fileNames[Squash(p.Title).TrimEnd('s')].Any(y => y.Length == 0 || y.Contains(p.Released!.Value.Year));
        var today = DateTime.UtcNow.Date;
        var owned = films.SelectMany(f => new[] { f.Name, _filmGuide.GetValueOrDefault(f.Id)?.Title }).Select(Squash).ToHashSet();
        var absent = set.Parts.Where(p => p.Released is not null && !have.Contains(p.Id) && !owned.Contains(Squash(p.Title)) && !OnDisk(p)).OrderBy(p => p.Released).Where(isNew).ToList();
        films = films.OrderBy(f => f.ProductionYear).ToList();
        void Say(string kind, List<GuidePart> l, List<Part> parts)
        {
            if (l.Count > 0)
            {
                var held = films.Select(f => f.Name).Distinct().ToList();
                Add(new Finding
                {
                    Key = $"{kind}-{key}", Kind = kind, Group = kind == Kind.Upcoming ? "films" : set.Source == sources.Films[0] ? string.Empty : "other", Title = set.Name, Count = l.Count, ItemId = films[0].Id.ToString("N"), Library = LibraryOf(films[0].Path),
                    Have = held.Count, Total = held.Count + l.Count, Detail = $"In library: {Some(held, 6)}", Parts = parts, Source = set.Source, Links = [new Link(set.Source, set.Url!)],
                    Folders = films.Select(FolderOf).Distinct().Select(paths.Outside).ToArray(), Entries = l.Select(p => new Entry($"{p.Title} ({p.Released!.Value.Year})", null, null, p.Page)).ToList()
                });
            }
        }

        var missing = absent.Where(p => p.Released < today).ToList();
        Say(Kind.Films, missing, missing.Select(p => new Part(p.Title, p.Released!.Value.Year.ToString(CultureInfo.InvariantCulture))).ToList());
        var soon = absent.Where(p => p.Released >= today && p.Released < today.AddYears(1)).ToList();
        Say(Kind.Upcoming, soon, soon.Select(p => new Part(p.Title, string.Empty, false, p.Released)).ToList());
    }

    /* ----------------------------------------------------------- on the disk */
    private void CheckDisk(Disk disk)
    {
        var tops = _shows.SelectMany(s => s.Parts.Select(p => (p.Path, Show: s))).DistinctBy(x => x.Path, Disk.Paths).ToDictionary(x => x.Path, x => x.Show, Disk.Paths);
        foreach (var g in disk.Packed.GroupBy(p => p.Top.Length > 0 ? p.Top : p.Root))
        {
            var show = tops.GetValueOrDefault(g.Key);
            var here = show?.Episodes.SelectMany(Numbers).ToHashSet() ?? [];
            var left = new List<(string Name, string Path, long Bytes)>();
            var unseen = new List<(string Name, string Path, long Bytes)>();
            foreach (var p in g)
            {
                var codes = p.Names.Select(n => CodeInFile(n) ?? CodeInFile(Path.GetFileName(p.Folder))).OfType<(int, int)>().ToList();
                var copied = codes.Count > 0 && show is not null ? codes.All(here.Contains) : p.HasVideo;
                (copied ? left : unseen).Add((Path.GetFileName(p.Folder), p.Folder, p.Bytes));
                if (!copied && show is not null)
                {
                    show.Packed.UnionWith(codes);
                }
            }

            void Report(string kind, string key, List<(string Name, string Path, long Bytes)> l)
            {
                if (l.Count > 0)
                {
                    Add(new Finding { Key = $"{kind}-{key}-{g.Key}", Kind = kind, Group = key, Title = show?.Name ?? Path.GetFileName(g.Key), ItemId = show?.Main.Id.ToString("N"), Library = LibraryOf(g.Key), Count = l.Count, Detail = Disk.Bytes(l.Sum(x => x.Bytes)), Spare = kind == Kind.Duplicates ? l.Sum(x => x.Bytes) : 0, Folders = [paths.Outside(g.Key)], Entries = l.Select(x => new Entry(x.Name, paths.Outside(x.Path))).ToList() });
                }
            }

            Report(Kind.Unseen, "packed", unseen);
            Report(Kind.Duplicates, "archives", left);
        }

        void Loose(string kind, string key, IEnumerable<(string Root, string Top, string Path, long Bytes)> l)
        {
            foreach (var g in l.GroupBy(f => f.Top.Length > 0 ? f.Top : f.Path))
            {
                var show = tops.GetValueOrDefault(g.Key);
                Add(new Finding { Key = $"{kind}-{key}-{g.Key}", Kind = kind, Group = key, Title = show?.Name ?? Path.GetFileName(g.Key), ItemId = show?.Main.Id.ToString("N"), Library = LibraryOf(g.Key), Count = g.Count(), Detail = Disk.Bytes(g.Sum(f => f.Bytes)), Spare = kind == Kind.Duplicates ? g.Sum(f => f.Bytes) : 0, Folders = [paths.Outside(g.Key)], Entries = g.OrderBy(f => f.Path, StringComparer.Ordinal).Select(f => new Entry(Path.GetFileName(f.Path), paths.Outside(f.Path))).ToList() });
            }
        }

        Loose(Kind.Unseen, "files", disk.Unlisted);
        Loose(Kind.Duplicates, "discs", disk.NestedDiscs);
        Loose(Kind.Other, "parts", disk.Unfinished);
        foreach (var f in disk.Empty)
        {
            var show = tops.GetValueOrDefault(f.Path);
            Add(new Finding { Key = $"{Kind.Unseen}-empty-{f.Path}", Kind = Kind.Unseen, Group = "empty", Title = show?.Name ?? Path.GetFileName(f.Path), ItemId = show?.Main.Id.ToString("N"), Library = LibraryOf(f.Path), Count = 1, Folders = [paths.Outside(f.Path)], Entries = disk.Files.Where(n => n != f.Path && Disk.Within(n, f.Path)).Order(StringComparer.Ordinal).Select(n => new Entry(Path.GetFileName(n), paths.Outside(n))).ToList() });
        }

        // Entries whose file has gone. Only for folders that could be read, or a disconnected drive would list everything.
        var gone = _films.Cast<Video>().Concat(_shows.SelectMany(s => s.Episodes)).SelectMany(Versions).Where(v => disk.Roots.Contains(Root(v.Path)!, Disk.Paths) && !disk.Files.Contains(v.Path) && !disk.Unreadable.Any(u => Disk.Within(v.Path, u)) && !File.Exists(v.Path) && !Directory.Exists(v.Path)).ToList();
        foreach (var g in gone.GroupBy(v => v is Episode e ? e.SeriesId : v.Id))
        {
            Add(Kind.Other, g.First(), "gone", g);
        }

        foreach (var root in disk.Unreadable.Distinct().Take(5))
        {
            Add(new Finding { Key = $"{Kind.Unchecked}-folder-{root}", Kind = Kind.Unchecked, Group = "folder", Title = paths.Outside(root), Library = LibraryOf(root), Count = 1, Folders = [paths.Outside(root)] });
        }
    }

    /* ----------------------------------------------------- matches and details */
    // Shows with the same name are told apart by year. The show's own folder often has none, but the folders and files in it do.
    // True if they are from another show than the match.
    private bool CheckYears(Show show)
    {
        var main = show.Main;
        if (!HasMatch(main) || IsPicked(main) || main.ProductionYear is not { } shown || Years(Path.GetFileName(main.Path)).Length > 0)
        {
            return false;
        }

        // A later season has a later year.
        var fits = (show.Guide?.Episodes ?? []).Select(e => e.Aired?.Year).OfType<int>().Append(shown).ToHashSet();
        var dated = new List<(string Name, int Year)>();
        var other = new List<(string Name, int Year)>();
        foreach (var e in show.Episodes)
        {
            var names = Path.GetRelativePath(main.Path, e.Path).Split('/', '\\').Where(n => n != "..").ToList();
            var years = names.SelectMany(n => ShowYears(n, main.Name).Select(y => (Name: n, Year: y))).ToList();
            if (years.Count > 0)
            {
                dated.Add(years[0]);
                if (!years.Any(y => fits.Any(f => Math.Abs(f - y.Year) <= 1)))
                {
                    other.Add(years[0]);
                }
            }
        }

        // Without a listing, a later year may be that of a later season.
        if (other.Count < 2 || other.Count < show.Episodes.Count * 0.6 || (show.Guide is null && other.Min(o => o.Year) > shown))
        {
            return false;
        }

        // The year could be that of a release. Episode titles that are all unknown settle it.
        var listed = Keys(show);
        var titles = show.Episodes.Select(e => TitleInFile(e.Path) ?? TitleAfterShow(e.Path, main.Name)).OfType<string>().Select(TitleKey).Where(t => t.Length > 3).ToList();
        var known = titles.Count(t => listed.Any(l => l.Key == t));
        if (listed.Count > 0 && known > titles.Count * 0.3)
        {
            return false;
        }

        _mismatched.Add(main.Id);
        _otherYear.Add(main.Id);
        var year = other.GroupBy(o => o.Year).OrderByDescending(g => g.Count()).First().Key;
        var called = ShownInFiles(show) ?? CleanName(Path.GetFileName(main.Path));
        var files = Titled(called, year);
        Add(Kind.Match, main, "name", show.Episodes, new Finding { Named = new Called("Series", called, year), Unsure = titles.Count < 3 || listed.Count < 3, Parts = [new Part("Shown as", Titled(main.Name, shown)), new Part("File name", files)], Links = Matched(main, files) });
        Add(Kind.Unchecked, show, "numbers", 1, new Finding { Detail = "The files are from another year" });
        return true;
    }

    // What most of the files call the show.
    private static string? ShownInFiles(Show show)
        => show.Episodes.Select(e => ShowInFile(e.Path)).OfType<string>().GroupBy(Squash).OrderByDescending(g => g.Count()).FirstOrDefault() is { } g && g.Count() * 2 > show.Episodes.Count ? g.First() : null;

    // Jellyfin takes the season from the nearest folder below the show, so one more folder in between puts every episode in the same season.
    private List<Season> CheckSeasons(Show show)
    {
        var homes = show.Seasons.ToDictionary(s => s.Id);
        var filed = show.Episodes.Where(e => !IsCredits(e.Path, e.RunTimeTicks) && homes.TryGetValue(e.SeasonId, out var s)
            // Specials are often kept with the season they belong to.
            && (s.IndexNumber is null ? IsNumbered(e) : e.ParentIndexNumber is > 0 and var n && n != s.IndexNumber)).ToList();
        if (filed.Count > 0)
        {
            var f = Of(show, filed);
            f.Parts = filed.GroupBy(e => (Season: e.ParentIndexNumber, e.SeasonId)).OrderBy(g => g.Key.Season).Select(g => new Part(g.Key.Season is { } n ? SeasonName(n) : "No season", $"under {homes[g.Key.SeasonId].Name}, {Plural(g.Count(), "file")}")).ToList();
            Add(Kind.Match, show, "filed", filed.Count, f);
        }

        return filed.Select(e => homes[e.SeasonId]).Distinct().ToList();
    }

    private void CheckShowDetails(Show show)
    {
        var film = IsFilm(show);
        if (film is not null)
        {
            var f = Of(show, [film]);
            f.Unsure = true;
            Add(Kind.Match, show, "film", 1, f);
        }

        foreach (var s in show.Parts)
        {
            if (film is not null)
            {
                // Its match is for something else.
            }
            else if (!HasMatch(s))
            {
                var folder = Path.GetFileName(s.Path);
                var name = ShownInFiles(show) ?? CleanName(folder);
                Add(Kind.Match, s, "none", show.Episodes, new Finding { Named = Named(s)! with { Name = name }, Parts = Squash(name) == Squash(CleanName(folder)) ? [new Part("Folder", folder)] : [new Part("Folder", folder), new Part("File name", name)], Links = [Search(name)] });
            }
            else if (!_otherYear.Contains(s.Id) && !IsPicked(s) && FilmMismatch(s.Name, s.OriginalTitle, s.ProductionYear, Path.GetFileName(s.Path), null, show.Guide?.Name) is { } other)
            {
                // Shows are often stored under another name, so this is only a hint.
                Add(Kind.Match, s, "name", [], new Finding { Unsure = true, Parts = [new Part("Shown as", Titled(s.Name, s.ProductionYear)), new Part("Folder", other.Name)], Links = Matched(s) });
            }

            if (Artwork(s) is { } art)
            {
                Add(Kind.Artwork, s, string.Empty, [], new Finding { Group = art });
            }

            CheckLabels(s, []);
        }

        void AddBare(string key, List<Episode> episodes)
        {
            var f = Of(show, episodes);
            f.Items = Ids(episodes);
            Add(Kind.Details, show, key, episodes.Count, f);
        }

        // Added before their titles were known, and not looked up again since.
        var called = (show.Guide?.Episodes ?? []).DistinctBy(e => (e.Season, e.Number)).ToDictionary(e => (e.Season, e.Number), e => e.Name);
        var early = show.Episodes.Where(e => IsPlaceholder(e.Name) && IsNumbered(e) && called.GetValueOrDefault(Number(e)!.Value) is { Length: > 0 } title && !IsPlaceholder(title)).ToList();
        if (early.Count > 0 && IsInEnglish(show.Main) && HasMatch(show.Main) && !_mismatched.Contains(show.Main.Id))
        {
            AddBare("placeholder", early);
        }
        else
        {
            early.Clear();
        }

        // Without a number, or with a wrong one, nothing can be found. Those are listed for that.
        var blank = show.Episodes.Except(early).Where(e => IsNumbered(e) && string.IsNullOrWhiteSpace(e.Overview) && !IsCredits(e.Path, e.RunTimeTicks)).ToList();
        if (blank.Count > 0 && HasMatch(show.Main) && !_otherYear.Contains(show.Main.Id))
        {
            AddBare("about", blank);
        }

        var unnamed = show.Episodes.Where(e => e.IndexNumber is not null && IsFileName(e.Name, e.Path)).ToList();
        if (unnamed.Count > 0 && HasMatch(show.Main))
        {
            AddBare("filename", unnamed);
        }

        // The files of a season that has not begun are of something else, or have the wrong number.
        var ahead = (show.Guide?.Episodes ?? []).Where(e => e.Season > 0).GroupBy(e => e.Season).Select(g => (Season: g.Key, First: g.Min(e => e.Aired))).Where(s => IsAhead(s.First)).ToDictionary(s => s.Season, s => s.First);
        var unaired = show.Episodes.Where(e => Number(e) is { } n && ahead.ContainsKey(n.Season)).ToList();
        if (unaired.Count > 0 && !_mismatched.Contains(show.Main.Id))
        {
            var f = Of(show, unaired);
            f.Parts = unaired.Select(e => Number(e)!.Value.Season).Distinct().Order().Select(n => new Part(SeasonName(n), Date: ahead[n])).ToList();
            Add(Kind.Match, show, "early", unaired.Count, f);
        }

        var credits = show.Episodes.Where(e => IsCredits(e.Path, e.RunTimeTicks)).ToList();
        if (credits.Count > 0)
        {
            Add(Kind.Other, show, "credits", credits);
        }

        var discs = show.Episodes.Where(e => e.VideoType is VideoType.BluRay or VideoType.Dvd or VideoType.Iso).ToList();
        if (discs.Count > 0)
        {
            Add(Kind.Unseen, show, "discs", discs);
        }

        var loose = show.Episodes.Where(e => e.IndexNumber is null && e != film).Except(credits).Except(discs).ToList();
        if (loose.Count > 0)
        {
            // The title or the day in the name can tell the number.
            var held = _held.GetValueOrDefault(show) ?? [];
            var f = Of(show, loose);
            f.Entries = loose.OrderBy(e => e.ParentIndexNumber ?? 1).ThenBy(e => e.Path, StringComparer.Ordinal).Select(e => new Entry(Path.GetFileName(e.Path) + (held.TryGetValue(e.Id, out var l) ? $" ({Codes(l)} on {show.Guide!.Source})" : string.Empty), paths.Outside(e.Path), "No number")).ToList();
            Add(Kind.Details, show, "number", loose.Count, f);
        }

        var moved = show.Seasons.Where(s => s.Path is not null && s.IndexNumber is { } n && SeasonInFolder(Path.GetFileName(s.Path)) is { } f && f != n).ToList();
        // The files say the same, in more detail.
        if (moved.Count > 0 && !_report.Findings.Any(f => f.Group == "misread" && f.ItemId == show.Main.Id.ToString("N")))
        {
            Add(Kind.Match, show, "seasons", moved.Count, new Finding { Parts = moved.Select(s => (s, Folder: SeasonInFolder(Path.GetFileName(s.Path))!.Value)).OrderBy(x => x.Folder).Select(x => new Part(SeasonName(x.Folder), $"shown as {x.s.IndexNumber}")).ToList(), Entries = moved.Select(s => new Entry(Path.GetFileName(s.Path), paths.Outside(s.Path))).ToList() });
        }

        // Not of a season that is only there because of a misread number, or for want of one.
        var bare = show.Seasons.Except(moved).Except(CheckSeasons(show)).Where(s => s.IndexNumber is not null && !s.HasImage(ImageType.Primary) && show.Episodes.Any(e => e.SeasonId == s.Id && (e.IndexNumber is null || IsNumbered(e)))).ToList();
        if (bare.Count > 0)
        {
            Add(Kind.Artwork, show, "seasons", bare.Count, new Finding { Items = Ids(bare), Parts = bare.OrderBy(s => s.IndexNumber).Select(s => s.Name).Distinct().Select(n => new Part(n)).ToList(), Entries = bare.Select(s => new Entry(s.Name, s.Path is null ? null : paths.Outside(s.Path))).ToList() });
        }
    }

    // Not a matter of a few days, by which some countries are earlier than others.
    private static bool IsAhead(DateTime? released) => released > DateTime.UtcNow.Date.AddDays(7);

    // Whether Jellyfin fetches the details of a title in English, which is what the listings are in.
    private bool IsInEnglish(BaseItem title)
        => new[] { title.PreferredMetadataLanguage, _libraries[Root(title.Path)!].LibraryOptions?.PreferredMetadataLanguage, wanted.Details, "en" }.First(l => !string.IsNullOrWhiteSpace(l))!.StartsWith("en", StringComparison.OrdinalIgnoreCase);

    private static List<(string Key, GuideEpisode Episode)> Keys(Show show) => (show.Guide?.Episodes ?? []).Select(e => (Key: TitleKey(e.Name), Episode: e)).Where(e => e.Key.Length > 2).ToList();

    // A file named after the day it aired holds what aired that day.
    private Dictionary<Guid, List<GuideEpisode>> Held(Show show)
    {
        var titles = Keys(show);
        var days = (show.Guide?.Episodes ?? []).Where(e => e.Season > 0 && e.Aired is not null).ToLookup(e => e.Aired!.Value.Date);
        List<GuideEpisode> OnItsDay(Episode e) => Number(e) is null && DayInFile(Path.GetFileName(e.Path)) is { } day ? days[day].ToList() : [];
        return show.Episodes.Select(e => (e.Id, Held: ByTitle(e.Path, titles) is { Count: > 0 } l ? l : OnItsDay(e))).Where(x => x.Held.Count > 0).ToDictionary(x => x.Id, x => x.Held);
    }

    private static string Codes(IEnumerable<GuideEpisode> l) => string.Join(", ", l.Select(o => $"S{o.Season:00}E{o.Number:00}"));

    // A single long file without a number in a series library is most likely a film.
    private Episode? IsFilm(Show show)
        => show.Episodes is [{ RunTimeTicks: > TimeSpan.TicksPerMinute * 60 } only] && Number(only) is null && DayInFile(Path.GetFileName(only.Path)) is null ? only : null;

    // Jellyfin has a number for it, and that is not something else in its name.
    private bool IsNumbered(Episode e) => e.IndexNumber is not null && Number(e) is not null;

    // Compares each episode's title with the one in its file name, and finds files that claim the same number.
    private void CheckEpisodeTitles(Show show)
    {
        SplitNumbers(show);
        var titled = show.Episodes.Select(e => (Episode: e, InFile: TitleInFile(e.Path))).Where(x => x.InFile is not null).ToList();
        var known = titled.Where(x => !string.IsNullOrEmpty(x.Episode.Overview)).ToList();

        // What the listing calls the episode with the file's own number. The details shown can be in another language.
        var listed = (show.Guide?.Episodes ?? []).DistinctBy(e => (e.Season, e.Number)).ToDictionary(e => (e.Season, e.Number), e => e.Name);
        // Some names say more than the title, as in "Slate Special - The Harbour".
        bool Says(string inFile, string? title) => Alike(inFile, title) >= 0.5 || inFile.Split(" - ").Select(Squash).Any(p => p.Length > 4 && p != Squash(show.Name) && Squash(title).Contains(p, StringComparison.Ordinal));
        bool Fits(Episode e, string inFile) => Says(inFile, e.Name) || (Number(e) is { } n && n == (e.ParentIndexNumber ?? 1, e.IndexNumber ?? -1) && Says(inFile, listed.GetValueOrDefault(n)));
        var wrong = known.Where(x => !Fits(x.Episode, x.InFile!)).ToList();
        var titles = Keys(show);
        var found = _held[show] = Held(show);
        if (known.Count >= 10)
        {
            _retitled[show] = (double)wrong.Count / known.Count;
        }

        // Text after the number that never fits is not a title. Some names have the guest there instead.
        if (found.Count == 0 && known.Count >= 10 && wrong.Count > known.Count * 0.9)
        {
            wrong.Clear();
        }

        // The last episode of each season whose title is right. A mistake in the numbers would have moved that one too.
        var right = known.Except(wrong).Where(x => x.Episode.ParentIndexNumber is > 0).GroupBy(x => x.Episode.ParentIndexNumber!.Value).ToDictionary(g => g.Key, g => g.Max(x => x.Episode.IndexNumber ?? 0));

        // When the title in the file name belongs to another episode, the details shown are certainly the wrong ones.
        // Otherwise it may only be another translation, and certainly is if a later one is right.
        foreach (var g in wrong.GroupBy(x => found.TryGetValue(x.Episode.Id, out var l) && TitleKey(x.Episode.Name) is var shown && titles.Any(o => o.Key == shown && !l.Contains(o.Episode)))
            .Select(g => (g.Key, List: g.Where(x => g.Key || (x.Episode.IndexNumber ?? 0) > right.GetValueOrDefault(x.Episode.ParentIndexNumber ?? 1)).ToList())).Where(g => g.List.Count > 0))
        {
            Add(Kind.Match, show, g.Key ? "shift" : "titles", g.List.Count, new Finding
            {
                Unsure = !g.Key, Total = known.Count, Parts = SeasonsOf(show, g.List.Select(x => x.Episode)),
                Entries = g.List.OrderBy(x => Number(x.Episode)).Select(x => new Entry(
                    $"{x.Episode.IndexNumber}. Shown as {x.Episode.Name}. File name: {x.InFile}{(g.Key ? $" ({Codes(found[x.Episode.Id])} on {show.Guide!.Source})" : string.Empty)}", paths.Outside(x.Episode.Path), SeasonName(x.Episode.ParentIndexNumber ?? 1))).ToList()
            });
        }

        var clash = ByNumber(show).Where(g => g.DistinctBy(e => e.Path).Count() > 1 && !AreCopies(g) && !AreHalves(g)).SelectMany(g => g).ToList();

        // Files whose own name or folder gives another number, or none at all.
        var film = IsFilm(show);
        var other = show.Episodes.Where(e => e.IndexNumber is not null && e != film && !IsCredits(e.Path, e.RunTimeTicks)).Select(e => (Episode: e, Own: Number(e), Shown: (Season: e.ParentIndexNumber ?? 1, Episode: e.IndexNumber!.Value))).Where(x => x.Own != x.Shown).OrderBy(x => x.Own is null).ThenBy(x => x.Own).ToList();
        if (other.Count > 0)
        {
            var parts = new List<Part>();
            foreach (var g in other.GroupBy(x => (x.Own?.Season, Shown: x.Shown.Season)))
            {
                parts.AddRange(g.Key.Season is not { } own ? g.GroupBy(x => x.Shown).Select(n => new Part("No number", $"shown as S{n.Key.Season:00}E{n.Key.Episode:00}{(n.Count() > 1 ? $", {n.Count():N0} files" : string.Empty)}"))
                    : own != g.Key.Shown ? [new Part(SeasonName(own), $"shown as {SeasonName(g.Key.Shown).ToLowerInvariant()}, {Plural(g.Count(), "file")}")]
                    : g.Select(x => new Part($"S{own:00}E{x.Own!.Value.Episode:00}", $"shown as E{x.Shown.Episode:00}")));
            }

            Add(Kind.Match, show, "misread", other.Count, new Finding { Total = show.Episodes.Count, Parts = parts, Entries = other.Select(x => new Entry(Path.GetFileName(x.Episode.Path), paths.Outside(x.Episode.Path), x.Own is { } own ? SeasonName(own.Season) : "No number")).ToList() });
        }

        if (clash.Count > 0)
        {
            _misread[show] = clash.Select(e => Number(e)).Distinct().Count();
            Add(Kind.Match, show, "clash", clash);
        }
    }

    private IEnumerable<IGrouping<(int, int), Episode>> ByNumber(Show show)
        => show.Episodes.Where(e => IsNumbered(e) && !IsCredits(e.Path, e.RunTimeTicks)).GroupBy(e => Number(e)!.Value);

    // Four or more files with one number were most likely misread, not copies.
    private static bool AreCopies(IEnumerable<Episode> l) => l.ToList() is var all && all.Count < 4 && all.All(a => all.All(b => a == b || SameEpisode(a.Path, b.Path)));

    private static bool AreHalves(IEnumerable<Episode> l) => l.Select(e => HalfInFile(e.Path)).ToList() is var halves && halves.All(h => h is not null) && halves.Distinct().Count() == halves.Count && l.Select(e => CodeInFile(Path.GetFileName(e.Path))).Distinct().Count() == 1;

    private void CheckFilm(Movie film)
    {
        var listing = _filmGuide.GetValueOrDefault(film.Id);
        var file = Path.GetFileName(film.Path);
        var bare = film.VideoType is VideoType.VideoFile or VideoType.Iso ? Path.GetFileNameWithoutExtension(file) : file;
        var home = Path.GetDirectoryName(film.Path) ?? string.Empty;
        _folders ??= _films.ToLookup(f => Path.GetDirectoryName(f.Path) ?? string.Empty, Disk.Paths);
        if (IsEpisode(bare))
        {
            // Whatever it was taken for, it is not a film.
            _mismatched.Add(film.Id);
            Add(Kind.Match, film, "episode", [film], new Finding { Parts = [new Part("Shown as", Titled(film.Name, film.ProductionYear)), new Part("File", file)] });
        }
        else if (!HasMatch(film))
        {
            var better = Titled(bare);
            Add(Kind.Match, film, "none", [film], new Finding { Parts = Years(bare).Length == 0 || better == bare ? [new Part("File", file)] : [new Part("File", file), new Part("Rename to", better)], Links = [Search(CleanName(bare))] });
        }
        else
        {
            // A folder with several films in it says nothing about this one.
            var folder = _folders[home].Count() == 1 && !_libraries.ContainsKey(home) ? Path.GetFileName(home) : null;
            var why = IsPicked(film) ? null : FilmMismatch(film.Name, film.OriginalTitle, film.ProductionYear, bare, folder, listing?.Title);
            var other = why is not null ? new Part("File name", why.Name)
                : listing?.Year is { } year && film.ProductionYear is { } shown && Math.Abs(year - shown) > 1 ? new Part("TMDb match", Titled(listing.Title, year))
                : null;
            if (other is not null)
            {
                _mismatched.Add(film.Id);
                Add(Kind.Match, film, "name", [film], new Finding { Unsure = why is not { ByYear: true }, Parts = [new Part("Shown as", Titled(film.Name, film.ProductionYear)), other], Links = Matched(film) });
            }
            else if (IsAhead(listing?.Released))
            {
                // With no year in the name, Jellyfin can take a film for the new one of the same name.
                _mismatched.Add(film.Id);
                Add(Kind.Match, film, "early", [film], new Finding { Parts = [new Part("Shown as", Titled(film.Name, film.ProductionYear)), new Part("Out on", Date: listing!.Released)], Links = Matched(film) });
            }

            if (string.IsNullOrWhiteSpace(film.Overview))
            {
                Add(Kind.Details, film, "about", [film]);
            }

            CheckLabels(film, [film]);
        }

        if (!_libraries.ContainsKey(home) && film.VideoType == VideoType.VideoFile)
        {
            // In the same folder as the other film, or in one of its own inside that.
            foreach (var place in new[] { home, Path.GetDirectoryName(home) }.OfType<string>().Where(p => !_libraries.ContainsKey(p)))
            {
                var name = CleanName(Path.GetFileName(place));
                if (Alike(film.Name, name) < 0.45 && _folders[place].Any(f => f != film && Squash(f.Name) == Squash(name)))
                {
                    Add(Kind.Other, film, "place", [film], new Finding { Parts = [new Part("Folder", Path.GetFileName(place))] });
                    break;
                }
            }
        }

        if (Artwork(film) is { } art)
        {
            Add(Kind.Artwork, film, string.Empty, [film], new Finding { Group = art });
        }
    }

    // What browsing and age limits rely on.
    private void CheckLabels(BaseItem item, IEnumerable<BaseItem> files)
    {
        if (HasMatch(item) && item.Genres is null or { Length: 0 })
        {
            Add(Kind.Details, item, "genres", files);
        }

        if (HasMatch(item) && wanted.Ratings && string.IsNullOrWhiteSpace(item.OfficialRating) && string.IsNullOrWhiteSpace(item.CustomRating))
        {
            Add(Kind.Details, item, "rating", files);
        }
    }

    // A poster that is wider than it is tall is nearly always a frame from the video. A library can be set to do without the
    // pictures that belong behind a page.
    private string? Artwork(BaseItem item)
    {
        var image = item.GetImageInfo(ImageType.Primary, 0);
        return image is null ? "none"
            : image.Width > image.Height && image.Height > 0 ? "frame"
            : HasMatch(item) && !item.HasImage(ImageType.Backdrop) && _libraries[Root(item.Path)!].LibraryOptions?.GetTypeOptions(item.GetType().Name)?.IsEnabled(ImageType.Backdrop) != false ? "backdrop"
            : null;
    }

    /* ------------------------------------------------------ audio and subtitles */
    private enum Track
    {
        Fine,
        None,
        Partial,
        Unlabelled,
        Unknown
    }

    // A second file of the same title in the wanted language counts for the first.
    private Track Look(IEnumerable<Video> copies, MediaStreamType type)
    {
        var videos = copies.SelectMany(Versions).ToList();
        var tracks = videos.SelectMany(v => _streams[v.Id]).Where(s => s.Type == type && !IsCommentary(s)).ToList();
        bool IsWanted(MediaStream s) => (type == MediaStreamType.Audio ? wanted.Audio : wanted.Subtitles).Any(t => t.Has(s));
        if (type == MediaStreamType.Audio && tracks.Count == 0)
        {
            return Track.Unknown;
        }

        if (tracks.Any(s => IsWanted(s) && !(type == MediaStreamType.Subtitle && IsPartial(s))))
        {
            return Track.Fine;
        }

        // Some releases label the full track with the language of the audio, beside a wanted one for signs.
        if (type == MediaStreamType.Subtitle && tracks.Any(IsWanted) && tracks.Any(s => !IsWanted(s) && (s.Title ?? string.Empty).Contains("full", StringComparison.OrdinalIgnoreCase)))
        {
            return Track.Unlabelled;
        }

        // Jellyfin cannot list what is inside a disc or disc image.
        if (type == MediaStreamType.Subtitle && videos.Any(v => v.VideoType != VideoType.VideoFile))
        {
            return Track.Unknown;
        }

        return tracks.Any(IsUnlabelled) ? Track.Unlabelled : tracks.Any(IsWanted) ? Track.Partial : Track.None;
    }

    private async Task CheckTracks()
    {
        foreach (var show in _shows)
        {
            await Try(show.Main, () =>
            {
                var groups = show.Episodes.Where(e => !IsCredits(e.Path, e.RunTimeTicks)).GroupBy(Number).SelectMany(g => g.Key is not null && AreCopies(g) ? [g.Cast<Video>().ToList()] : g.Select(e => new List<Video> { e })).ToList();
                Tracks(groups, _mismatched.Contains(show.Main.Id) ? null : show.Guide?.Language, (kind, key, what, bad, unsure, files) =>
                {
                    var found = Of(show, bad.Cast<Episode>());
                    (found.Unsure, found.Detail, found.Entries) = (unsure, what, files ?? found.Entries);
                    Add(kind, show, key, bad.Count, found);
                });
            }).ConfigureAwait(false);
        }

        foreach (var g in _films.GroupBy(f => Id(f, "Tmdb") ?? f.Id.ToString("N")))
        {
            await Try(g.First(), () => Tracks([g.Cast<Video>().ToList()], _mismatched.Contains(g.First().Id) ? null : _filmGuide.GetValueOrDefault(g.First().Id)?.Language, (kind, key, what, bad, unsure, files) =>
            {
                var found = new Finding { Unsure = unsure, Detail = what };
                Add(kind, bad[0], key, bad, found);
                found.Entries = files ?? found.Entries;
            })).ConfigureAwait(false);
        }
    }

    private void Tracks(List<List<Video>> titles, string? language, Action<string, string, string, List<Video>, bool, List<Entry>?> found)
    {
        List<Video> none = [], maybe = [], odd = [], bare = [], partial = [], stranded = [], unlabelled = [], unlabelledSubtitles = [], discs = [], unused = [], others = [];
        List<Entry> aside = [];

        // An unlabelled track in a title from elsewhere may be in that language.
        var own = language is not null && wanted.Audio.Any(t => t.Is(language));
        var foreign = language is not null && !own;
        foreach (var copies in titles)
        {
            // Nothing is known about a file that could not be read.
            if (copies.SelectMany(Versions).All(v => v.VideoType == VideoType.VideoFile && _streams[v.Id].Count == 0))
            {
                continue;
            }

            others.AddRange(copies.Where(v => Versions(v).Any(f => First(f, own) is not null)));
            Track audio = Look(copies, MediaStreamType.Audio), subtitles = Look(copies, MediaStreamType.Subtitle);

            // The label is missing on many files, so an unlabelled track only counts when the title is from elsewhere.
            if (audio == Track.None)
            {
                // A title made in the wanted language and labelled as anything else has more often a wrong label than a dub.
                (own ? odd : none).AddRange(copies);
            }
            else if (audio == Track.Unlabelled && foreign)
            {
                maybe.AddRange(copies);
            }
            else if (audio == Track.Unlabelled)
            {
                unlabelled.AddRange(copies);
            }

            var notUnderstood = (audio == Track.None && !own) || (audio == Track.Unlabelled && foreign);
            if (subtitles is Track.None or Track.Partial && copies.SelectMany(v => Unread(v).Select(e => (Video: v, Entry: e))).ToList() is { Count: > 0 } beside)
            {
                unused.AddRange(beside.Select(b => b.Video).Distinct());
                aside.AddRange(beside.Select(b => b.Entry));
                continue;
            }

            switch (subtitles)
            {
                case Track.None:
                    (notUnderstood ? stranded : bare).AddRange(copies);
                    break;
                case Track.Partial:
                    (notUnderstood ? partial : bare).AddRange(copies);
                    break;
                case Track.Unlabelled:
                    unlabelledSubtitles.AddRange(copies);
                    break;
                case Track.Unknown:
                    discs.AddRange(copies);
                    break;
            }
        }

        void Say(List<Video> l, string kind, string key, bool unsure = false, List<Entry>? files = null)
        {
            if (l.Count > 0)
            {
                // The heading already says when there is no label at all.
                var what = key is "discs" or "unused" ? string.Empty : key == "first" ? $"Plays {Some(l.SelectMany(Versions).Select(v => First(v, own)).OfType<string>().Distinct().ToList(), 3)} first" : Languages(l, kind == Kind.Audio || key == "audio" ? MediaStreamType.Audio : MediaStreamType.Subtitle);
                found(kind, key, kind == Kind.Unchecked && what.EndsWith(": not labelled", StringComparison.Ordinal) ? string.Empty : what, l, unsure, files);
            }
        }

        Say(none, Kind.Audio, "none");
        Say(odd, Kind.Audio, "label", true);
        Say(maybe, Kind.Audio, "maybe", true);
        Say(others, Kind.Other, "first");
        Say(unused, Kind.Subtitles, "unused", false, aside);
        Say(stranded, Kind.Subtitles, "stranded");
        Say(partial, Kind.Subtitles, "partial", true);
        Say(bare, Kind.Subtitles, "none");
        Say(unlabelled, Kind.Unchecked, "audio");
        Say(unlabelledSubtitles, Kind.Unchecked, "subtitles");
        Say(discs, Kind.Unchecked, "discs");
    }

    // What a file starts with where that is a dub of what is there in its own language, or someone who talks about it. Jellyfin
    // plays the default track, whatever language an account prefers, unless the account says otherwise.
    private string? First(Video v, bool own)
    {
        var tracks = _streams[v.Id].Where(s => s.Type == MediaStreamType.Audio).ToList();
        var first = tracks.Where(s => s.IsDefault).ToList();
        bool IsWanted(MediaStream s) => wanted.Audio.Any(t => t.Has(s));
        bool IsOdd(MediaStream s) => IsCommentary(s) || (own && !IsUnlabelled(s) && !IsWanted(s));
        return first.Count > 0 && first.All(IsOdd) && tracks.Any(s => !IsCommentary(s) && (!own || IsWanted(s))) ? Named(first[0]) : null;
    }

    private string Named(MediaStream track)
        => IsCommentary(track) ? "commentary" : IsUnlabelled(track) ? "not labelled" : languages.FindLanguageInfo(track.Language) is { } known ? Tongue.Plain(known.DisplayName) : track.Language;

    // Subtitle files for a video that Jellyfin does not read. It only takes those right beside the video whose name starts with
    // the video's own. Each comes with the name that would make it work.
    private List<Entry> Unread(Video v)
    {
        var home = Path.GetDirectoryName(v.Path) ?? string.Empty;
        if (v.VideoType != VideoType.VideoFile || !_subtitles.TryGetValue(home, out var files))
        {
            return [];
        }

        _videos ??= _films.Cast<Video>().Concat(_shows.SelectMany(s => s.Episodes)).ToLookup(o => Path.GetDirectoryName(o.Path) ?? string.Empty, Disk.Paths);
        var name = Path.GetFileNameWithoutExtension(v.Path);
        var alone = _videos[home].Count() == 1;
        bool IsNamed(string part) => part.StartsWith(name, StringComparison.OrdinalIgnoreCase);
        var found = new List<Entry>();
        var names = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        foreach (var file in files.Order(StringComparer.Ordinal))
        {
            var parts = Path.GetRelativePath(home, file).Split('/', '\\');
            var own = Path.GetFileNameWithoutExtension(file);
            var rest = IsNamed(own) ? own[name.Length..] : own;
            var isRead = parts.Length == 1 && IsNamed(own) && (rest.Length == 0 || rest[0] == '.');
            if (isRead || !(alone || parts.Any(IsNamed) || (v is Episode e && Number(e) is { } n && parts.Any(p => CodeInFile(p) == n))) || IsPartial(new MediaStream { Title = rest }))
            {
                continue;
            }

            // The language comes last in the name, such as "2_English.srt" and "Film.en.srt".
            var said = Words(rest).TakeLast(2).Select(w => languages.FindLanguageInfo(w)).OfType<CultureDto>().SelectMany(c => c.ThreeLetterISOLanguageNames).ToList();
            if ((said.Count == 0 ? wanted.Subtitles[0] : wanted.Subtitles.FirstOrDefault(t => said.Any(t.Is))) is not { } tongue)
            {
                continue;
            }

            // Often there is one with all the text and one for the hard of hearing.
            var better = $"{name}.{tongue.Code}";
            var nth = names[better] = names.GetValueOrDefault(better) + 1;
            better += (nth > 1 ? $".{nth}" : string.Empty) + Path.GetExtension(file);
            found.Add(new Entry($"{Path.GetFileName(file)}. {(parts.Length == 1 ? "Rename it to" : "Move it beside the video as")} {better}{(said.Count == 0 ? $" if it is in {tongue.Name}" : string.Empty)}", paths.Outside(file), Under(v)));
        }

        return found;
    }

    private static string? Under(Video v) => v is Episode e ? SeasonName(e.ParentIndexNumber ?? 1) : null;

    // What the files do have, such as "Audio: Japanese, French".
    private string Languages(IEnumerable<Video> l, MediaStreamType type)
    {
        var tracks = l.SelectMany(Versions).SelectMany(i => _streams[i.Id]).Where(s => s.Type == type).ToList();
        var names = tracks.GroupBy(Named).OrderByDescending(g => g.Count()).Select(g => g.Key).ToList();
        return type == MediaStreamType.Audio ? $"Audio: {Some(names, 4)}" : names.Count == 0 ? "No subtitles" : $"Subtitles: {Some(names, 4)}";
    }

    private void AddNotes()
    {
        if (guide.Down)
        {
            _report.Notes.Add("TMDb could not be reached.");
        }
        else if (guide.Failed.Length > 0)
        {
            _report.Notes.Add($"Some lookups failed on {string.Join(" and ", guide.Failed)}.");
        }

        foreach (var source in guide.Refused)
        {
            _report.Notes.Add($"{source} did not accept its key.");
        }

        // While TMDb is down nothing is found, which says nothing about the titles.
        if (guide.Down)
        {
            return;
        }

        // Titles without a match are listed as that already.
        foreach (var show in _shows.Where(s => sources.Shows.Length > 0 && s.Guide is null && HasMatch(s.Main)))
        {
            Add(Kind.Unchecked, show, "shows", 1, new Finding());
        }

        foreach (var film in _films.Where(f => HasMatch(f) && sources.Films.Contains(SourceChoice.Tmdb) && !_filmGuide.ContainsKey(f.Id)))
        {
            Add(Kind.Unchecked, film, "films", [film]);
        }
    }

    /* ---------------------------------------------------------------- helpers */
    // The files of a series can be read again by themselves, and those of a film only with the rest of the library.
    private void Add(Finding f)
    {
        f.Place = Guid.TryParse(f.ItemId, out var id) && _shows.Any(s => s.Parts.Any(p => p.Id == id)) ? id
            : Guid.TryParse(_libraries.Values.FirstOrDefault(l => l.Name == f.Library || f.Library.StartsWith(l.Name + ", ", StringComparison.Ordinal))?.ItemId, out var whole) ? whole : null;
        _report.Findings.Add(f);
    }

    private void Add(string kind, Show show, string key, int count, Finding f)
        => Add(kind, key, show.Main, count, show.Parts.Select(p => p.Path), f);

    private void Add(string kind, Show show, string key, List<Episode> episodes) => Add(kind, show, key, episodes.Count, Of(show, episodes));

    private void Add(string kind, BaseItem item, string key, IEnumerable<BaseItem> files, Finding? f = null)
    {
        var l = files.ToList();
        var title = item is Episode e ? (BaseItem?)e.Series ?? e : item;
        f ??= new Finding();
        f.Entries = Files(l);
        Add(kind, key, title, Math.Max(1, l.Count), [FolderOf(title)], f);
    }

    private void Add(string kind, string key, BaseItem title, int count, IEnumerable<string> folders, Finding f)
    {
        f.Key = $"{kind}-{key}-{title.Id:N}";
        f.Kind = kind;
        f.Group = f.Group.Length > 0 ? f.Group : key;
        f.Title = title.Name;
        f.ItemId = title.Id.ToString("N");
        f.Named ??= Named(title);
        f.Items = f.Items.Length > 0 ? f.Items : kind == Kind.Artwork || (kind == Kind.Details && key != "number") ? [title.Id] : [];
        if (kind == Kind.Details && f.Items.Length > 0 && f.Items.All(_locked.Contains))
        {
            (f.Items, f.Detail) = ([], "Locked in Jellyfin. Unlock it with Edit details before anything can be fetched");
        }

        f.Library = LibraryOf(title.Path);
        f.Count = count;
        f.Folders = folders.Select(paths.Outside).ToArray();
        Add(f);
    }

    private static Guid[] Ids(IEnumerable<BaseItem> l) => l.Select(i => i.Id).ToArray();

    // A film's own folder can have the year that the file lacks.
    private Called? Named(BaseItem title)
    {
        var name = title is Video { VideoType: VideoType.VideoFile or VideoType.Iso } ? Path.GetFileNameWithoutExtension(title.Path) : Path.GetFileName(title.Path);
        var (called, year) = Read(name);
        year ??= title is Movie && Read(Path.GetFileName(Path.GetDirectoryName(title.Path)) ?? string.Empty) is var home && Squash(home.Title) == Squash(called) ? home.Year : null;
        return title is Movie or Series ? new Called(title is Movie ? "Movie" : "Series", called, year) : null;
    }

    // Some episodes of a show, by season.
    private Finding Of(Show show, IEnumerable<Episode> episodes)
    {
        var l = episodes.ToList();
        var parts = SeasonsOf(show, l);
        var loose = l.Count(e => Number(e) is null);
        if (loose > 0 && parts.Count > 0)
        {
            parts.Add(new Part("No number", Plural(loose, "file")));
        }

        return new Finding { Parts = parts, Total = show.Episodes.Count, Entries = l.Select(e => (File: e, Season: Number(e)?.Season)).OrderBy(x => x.Season is null).ThenBy(x => x.Season).ThenBy(x => x.File.Path, StringComparer.Ordinal).Select(x => new Entry(Path.GetFileName(x.File.Path), paths.Outside(x.File.Path), x.Season is { } n ? SeasonName(n) : "No number")).ToList() };
    }

    private List<Part> SeasonsOf(Show show, IEnumerable<Episode> episodes)
    {
        IEnumerable<(int, int)> Of(IEnumerable<Episode> l) => l.Select(Number).OfType<(int, int)>();
        return Seasons(Of(episodes), Of(show.Episodes));
    }

    private List<Entry> Files(IEnumerable<BaseItem> l) => l.OrderBy(i => i.Path, StringComparer.Ordinal).Select(i => new Entry(Path.GetFileName(i.Path), paths.Outside(i.Path))).ToList();

    private static Link Search(string name) => new("Search TMDb", "https://www.themoviedb.org/search?query=" + Uri.EscapeDataString(name));

    // The page of what Jellyfin took this for, and a search for what the file says.
    private static List<Link> Matched(BaseItem item, string? name = null)
    {
        var search = Search(CleanName(name ?? (item is Series ? Path.GetFileName(item.Path) : Path.GetFileNameWithoutExtension(item.Path))));
        return Id(item, "Tmdb") is { } id ? [new Link("Current match", $"https://www.themoviedb.org/{(item is Series ? "tv" : "movie")}/{Uri.EscapeDataString(id)}"), search] : [search];
    }

    private static string? Id(BaseItem item, string name) => item.ProviderIds.TryGetValue(name, out var id) && !string.IsNullOrWhiteSpace(id) ? id : null;

    // Any source of details will do, and plugins add more of them. The collection a film is in is no match for the film.
    private static bool HasMatch(BaseItem item) => item.ProviderIds.Any(i => i.Key != "TmdbCollection" && !string.IsNullOrWhiteSpace(i.Value));

    // Someone chose this match, whatever the file is called.
    private bool IsPicked(BaseItem item) => wanted.Picked?.GetValueOrDefault(item.Id)?.Any(p => item.ProviderIds.GetValueOrDefault(p.Key) == p.Value) == true;

    // One library's folder can be inside another's. Null for what is in none of those that are checked.
    private string? Root(string? path) => path is not null && _libraries.Keys.Concat(_outside).Where(r => Disk.Within(path, r)).MaxBy(r => r.Length) is { } root && _libraries.ContainsKey(root) ? root : null;

    private string LibraryOf(string path) => Root(path) is { } r ? _libraries[r].Name : string.Empty;

    private string FolderOf(BaseItem item) => item is Series ? item.Path : FolderOf(item.Path);

    // A film loose in the library's own folder is best shown by its file.
    private string FolderOf(string path) => Directory.Exists(path) ? path : Path.GetDirectoryName(path) is { } d && !_libraries.ContainsKey(d) ? d : path;
}
