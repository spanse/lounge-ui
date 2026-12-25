using System.Globalization;
using Jellyfin.Data.Enums;
using MediaBrowser.Controller.Dto;
using MediaBrowser.Controller.Entities;
using MediaBrowser.Controller.Entities.Movies;
using MediaBrowser.Controller.Entities.TV;
using MediaBrowser.Controller.Library;
using MediaBrowser.Model.Entities;
using MediaBrowser.Model.Globalization;
using static Jellyfin.Plugin.Lounge.Curator.Rules;

namespace Jellyfin.Plugin.Lounge.Curator;

/// <summary>Reads the library once and runs every rule over it. It changes nothing.</summary>
public class Checks(ILibraryManager library, IMediaSourceManager media, ILocalizationManager languages, Guide guide, HostPaths paths, SourceChoice sources, Action<string, int, int> progress, CancellationToken stop)
{
    private static readonly string[] _ids = ["Tmdb", "Imdb", "Tvdb", "AniDB", "AniList", "TvMaze"];

    private readonly Report _report = new() { At = DateTime.UtcNow, Version = Report.Current };
    private readonly Dictionary<string, string> _libraries = new(StringComparer.Ordinal);
    private readonly Dictionary<Guid, IReadOnlyList<MediaStream>> _streams = [];
    private readonly List<Show> _shows = [];
    private List<Movie> _films = [];
    private Dictionary<Guid, GuideFilm> _filmGuide = [];
    // How many numbers of a show are claimed by files that hold different episodes.
    private readonly Dictionary<Show, int> _misread = [];
    private readonly HashSet<Guid> _mismatched = [];
    // Matched to a show from another year.
    private readonly HashSet<Guid> _otherYear = [];

    // Downloads that are still coming in, by path.
    private HashSet<string> _arriving = [];

    // The share of a show's episodes whose title differs from the file name.
    private readonly Dictionary<Show, double> _retitled = [];

    // The listed episodes each file holds, by the title in its name.
    private readonly Dictionary<Show, Dictionary<Guid, List<GuideEpisode>>> _byTitle = [];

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

    public async Task<Report> Run()
    {
        progress("Reading the library", 0, 0);
        ReadLibrary();
        var disk = ReadDisk();
        _arriving = disk.Unfinished.Select(f => f.Path).ToHashSet(StringComparer.Ordinal);
        await LookUp().ConfigureAwait(false);

        progress("Comparing", 0, 0);
        CheckDisk(disk);
        foreach (var show in _shows)
        {
            stop.ThrowIfCancellationRequested();
            // Compared with another show, everything would seem to be missing.
            if (!CheckYears(show))
            {
                await CheckListings(show).ConfigureAwait(false);
            }

            CheckShowDetails(show);
            CheckQuality(show);
        }

        await CheckFilmSets().ConfigureAwait(false);
        foreach (var film in _films)
        {
            CheckFilm(film);
        }

        CheckFilmCopies();
        CheckTracks();
        AddNotes();
        _report.Findings = _report.Findings.OrderBy(f => f.Title, StringComparer.OrdinalIgnoreCase).ToList();
        return _report;
    }

    /* --------------------------------------------------------------- reading */
    private void ReadLibrary()
    {
        foreach (var f in library.GetVirtualFolders())
        {
            if (f.CollectionType is null or CollectionTypeOptions.movies or CollectionTypeOptions.tvshows or CollectionTypeOptions.mixed)
            {
                foreach (var l in f.Locations)
                {
                    _libraries[l.TrimEnd('/', '\\')] = f.Name;
                }
            }
        }

        // Seasons without a folder of their own have no path.
        List<T> All<T>(BaseItemKind kind)
            where T : BaseItem
            => Every<T>(kind).Where(i => Root(i.Path) is not null).ToList();

        List<T> Every<T>(BaseItemKind kind)
            where T : BaseItem
            => library.GetItemList(new InternalItemsQuery { IncludeItemTypes = [kind], Recursive = true, IsVirtualItem = false, GroupByPresentationUniqueKey = false, DtoOptions = new DtoOptions(true) }).OfType<T>().DistinctBy(i => i.Id).ToList();

        _films = All<Movie>(BaseItemKind.Movie);
        var episodes = All<Episode>(BaseItemKind.Episode).ToLookup(e => e.SeriesId);
        var seasons = Every<Season>(BaseItemKind.Season).ToLookup(s => s.SeriesId);
        foreach (var g in All<Series>(BaseItemKind.Series).GroupBy(s => Id(s, "Tmdb") is { } t ? "tmdb" + t : Id(s, "Tvdb") is { } v ? "tvdb" + v : s.Id.ToString("N")))
        {
            var parts = g.OrderByDescending(s => episodes[s.Id].Count()).ToList();
            _shows.Add(new Show { Main = parts[0], Parts = parts, Episodes = parts.SelectMany(s => episodes[s.Id]).ToList(), Seasons = parts.SelectMany(s => seasons[s.Id]).ToList() });
        }

        var all = _films.Cast<Video>().Concat(_shows.SelectMany(s => s.Episodes)).ToList();
        for (var i = 0; i < all.Count; i++)
        {
            if (i % 50 == 0)
            {
                stop.ThrowIfCancellationRequested();
                progress("Reading audio and subtitle tracks", i, all.Count);
            }

            _streams[all[i].Id] = media.GetMediaStreams(all[i].Id);
        }
    }

    private Disk ReadDisk()
    {
        var known = new HashSet<string>(StringComparer.Ordinal);
        foreach (var v in _films.Cast<Video>().Concat(_shows.SelectMany(s => s.Episodes)))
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

        var disk = new Disk();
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
        guide.Begin();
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
                return await TmdbId(show.Main, false).ConfigureAwait(false) is { } id ? await guide.Show(id, stop).ConfigureAwait(false) : null;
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
            _byTitle[show] = HeldByTitle(show);

            // Some list no specials, so those come from the next one that does.
            var fits = CheckEpisodes(show, main, !sources.All);
            specials |= fits && show.Guide!.Specials;
        }

        show.Guide = main;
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
        var byTitle = _byTitle.GetValueOrDefault(show) ?? [];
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
        if (have.Count == 0 && held.Count == 0 && real.Count(e => e.IndexNumber is null) > 2)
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
        if (missing.Count > 0 && _misread.GetValueOrDefault(show) > Math.Max(5, have.Count * 0.05))
        {
            // Any gap found now would come from the numbers, not from the files.
            Add(Kind.Unchecked, show, "misread", 1, new Finding { Detail = $"{Plural(_misread[show], "episode number")} used by more than one episode", Source = listing.Source, Links = links });
        }
        else if (missing.Count > 0 && !onlySpecials)
        {
            var differs = gaps.Unknown > Math.Max(3, numbered * 0.1);
            var parts = Seasons(missing.Select(gaps.Own), aired.Where(e => e.Season > 0 && (gaps.Note is null || e.Aired is not null)).Select(gaps.Own));
            var group = main is not null ? "extra" : regular == missing.Count + packed ? "all" : parts.Any(p => p.Whole) ? "seasons" : differs ? "numbers" : "some";
            Add(Kind.Episodes, show, main is null ? string.Empty : listing.Source, missing.Count, new Finding
            {
                Source = listing.Source, Links = links, Group = group, Unsure = differs && !parts.Any(p => p.Whole), Parts = parts, Total = regular, Have = regular - gone.Count, Entries = Listed(missing, gaps.Own, listing),
                Detail = string.Join(". ", new[] { gaps.Note?.Replace("TMDb", listing.Source, StringComparison.Ordinal), differs ? $"{Plural(gaps.Unknown, "file")} with numbers {listing.Source} does not list" : null, packed > 0 ? $"{packed:N0} more in archives that are not extracted" : null }.OfType<string>())
            });
        }

        // Specials are numbered loosely, so a name match also counts as having it.
        var names = show.Episodes.Where(e => e.ParentIndexNumber is null or 0 || e.IndexNumber is null).SelectMany(e => new[] { e.Name, Path.GetFileNameWithoutExtension(e.Path) }).Select(Squash).Where(n => n.Length > 0).ToList();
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

    // Small pictures look soft on a large screen. Wide films have fewer lines, so both sides count.
    private bool IsSmall(BaseItem v) => _streams[v.Id].FirstOrDefault(s => s.Type == MediaStreamType.Video) is { Width: > 0 and < 1200, Height: > 0 and < 700 };

    private string Sizes(IEnumerable<BaseItem> l) => Some(l.Select(v => _streams[v.Id].First(s => s.Type == MediaStreamType.Video)).GroupBy(s => $"{s.Width} x {s.Height}").OrderByDescending(g => g.Count()).Select(g => g.Key).ToList(), 3);

    private void CheckQuality(Show show)
    {
        var small = show.Episodes.Where(e => !IsCredits(e.Path, e.RunTimeTicks) && IsSmall(e)).ToList();
        if (small.Count > 0)
        {
            var f = Of(show, small);
            f.Detail = Sizes(small);
            Add(Kind.Quality, show, "small", small.Count, f);
        }
    }

    // Names that also count from the first season, such as "S02E01 - 021", say exactly which episode a file is.
    private static Gaps? Straight(List<Episode> real, List<GuideEpisode> aired, HashSet<(int, int)> crowded)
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

    private static (int Season, int Episode)? Number(Episode e) => NumberOf(e.Path, e.ParentIndexNumber, e.IndexNumber);

    private static IEnumerable<(int Season, int Episode)> Numbers(Episode e)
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
        var mine = _films.Select(f => (Film: f, Tmdb: int.TryParse(Id(f, "Tmdb"), CultureInfo.InvariantCulture, out var id) ? id : (int?)null)).ToList();
        var have = mine.Where(f => f.Tmdb is not null).Select(f => f.Tmdb!.Value).ToHashSet();

        // Films whose series an earlier source had, and every film those sources listed.
        var done = new HashSet<Guid>();
        var listed = new HashSet<int>();
        foreach (var source in sources.Films)
        {
            var sets = new List<(string Key, GuideSet Set, List<Movie> Films)>();
            if (source == SourceChoice.Tmdb)
            {
                foreach (var g in _films.Where(f => _filmGuide.GetValueOrDefault(f.Id)?.SetId is not null).GroupBy(f => _filmGuide[f.Id].SetId!.Value))
                {
                    if (await guide.Set(g.Key, stop).ConfigureAwait(false) is { } set)
                    {
                        sets.Add((g.Key.ToString(CultureInfo.InvariantCulture), set, g.ToList()));
                    }
                }
            }
            else
            {
                foreach (var set in source == SourceChoice.Wikidata ? await guide.Wikidata(have, stop).ConfigureAwait(false) : await guide.AnimeFilms(have, stop).ConfigureAwait(false))
                {
                    var ids = set.Parts.Select(p => p.Id).ToHashSet();
                    var name = set.Url![(set.Url!.LastIndexOf('/') + 1)..];
                    sets.Add((source == SourceChoice.Wikidata ? name : source + name, set, mine.Where(f => f.Tmdb is { } id && ids.Contains(id)).Select(f => f.Film).ToList()));
                }
            }

            // The smallest first, as a film can be in a series and in the franchise around it. Each film is told of once.
            var told = new HashSet<int>();
            foreach (var (key, set, films) in sets.OrderBy(s => s.Set.Parts.Count))
            {
                if (films.Count == 0 || (!sources.All && films.All(f => done.Contains(f.Id))))
                {
                    continue;
                }

                CheckFilmSet(key, set, films, have, p => !listed.Contains(p.Id) && told.Add(p.Id));
            }

            done.UnionWith(sets.Where(s => s.Set.Parts.Count > 1).SelectMany(s => s.Films).Select(f => f.Id));
            listed.UnionWith(sets.SelectMany(s => s.Set.Parts).Select(p => p.Id));
        }
    }

    private void CheckFilmSet(string key, GuideSet set, List<Movie> films, HashSet<int> have, Func<GuidePart, bool> isNew)
    {
        // The film may be on disk under a wrong match.
        bool OnDisk(GuidePart p) => _films.Any(f => CleanName(Path.GetFileNameWithoutExtension(f.Path)) is var n && Squash(n).TrimEnd('s') == Squash(p.Title).TrimEnd('s') && Years(Path.GetFileName(f.Path)) is var y && (y.Length == 0 || y.Contains(p.Released!.Value.Year)));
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
        var tops = _shows.SelectMany(s => s.Parts.Select(p => (p.Path, Show: s))).DistinctBy(x => x.Path).ToDictionary(x => x.Path, x => x.Show);
        foreach (var g in disk.Packed.GroupBy(p => p.Top.Length > 0 ? p.Top : p.Root))
        {
            var show = tops.GetValueOrDefault(g.Key);
            var here = show?.Episodes.Select(e => (e.ParentIndexNumber ?? 1, e.IndexNumber ?? -1)).ToHashSet() ?? [];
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
                    Add(new Finding { Key = $"{kind}-{key}-{g.Key}", Kind = kind, Group = key, Title = show?.Name ?? Path.GetFileName(g.Key), ItemId = show?.Main.Id.ToString("N"), Library = LibraryOf(g.Key), Count = l.Count, Detail = Disk.Bytes(l.Sum(x => x.Bytes)), Folders = [paths.Outside(g.Key)], Entries = l.Select(x => new Entry(x.Name, paths.Outside(x.Path))).ToList() });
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
                Add(new Finding { Key = $"{kind}-{key}-{g.Key}", Kind = kind, Group = key, Title = show?.Name ?? Path.GetFileName(g.Key), ItemId = show?.Main.Id.ToString("N"), Library = LibraryOf(g.Key), Count = g.Count(), Detail = Disk.Bytes(g.Sum(f => f.Bytes)), Folders = [paths.Outside(g.Key)], Entries = g.OrderBy(f => f.Path, StringComparer.Ordinal).Select(f => new Entry(Path.GetFileName(f.Path), paths.Outside(f.Path))).ToList() });
            }
        }

        Loose(Kind.Unseen, "files", disk.Unlisted);
        Loose(Kind.Duplicates, "discs", disk.NestedDiscs);
        Loose(Kind.Other, "parts", disk.Unfinished);

        // Entries whose file has gone. Only for folders that could be read, or a disconnected drive would list everything.
        var gone = _films.Cast<Video>().Concat(_shows.SelectMany(s => s.Episodes)).Where(v => disk.Roots.Contains(Root(v.Path)!) && !disk.Files.Contains(v.Path) && !File.Exists(v.Path) && !Directory.Exists(v.Path)).ToList();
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
        if (!HasMatch(main) || main.ProductionYear is not { } shown || Years(Path.GetFileName(main.Path)).Length > 0)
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
        var files = Titled(ShownInFiles(show) ?? CleanName(Path.GetFileName(main.Path)), year);
        Add(Kind.Match, main, "name", show.Episodes, new Finding { Unsure = titles.Count < 3 || listed.Count < 3, Parts = [new Part("Shown as", Titled(main.Name, shown)), new Part("File name", files)], Links = Matched(main, files) });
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
            && (s.IndexNumber is null ? e.IndexNumber is not null : e.ParentIndexNumber is > 0 and var n && n != s.IndexNumber)).ToList();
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
        foreach (var s in show.Parts)
        {
            if (!HasMatch(s))
            {
                var folder = Path.GetFileName(s.Path);
                var name = ShownInFiles(show) ?? CleanName(folder);
                Add(Kind.Match, s, "none", show.Episodes, new Finding { Parts = Squash(name) == Squash(CleanName(folder)) ? [new Part("Folder", folder)] : [new Part("Folder", folder), new Part("File name", name)], Links = [Search(name)] });
                // A match brings the poster too.
                continue;
            }

            if (!_otherYear.Contains(s.Id) && FilmMismatch(s.Name, s.OriginalTitle, s.ProductionYear, Path.GetFileName(s.Path), null) is { } other)
            {
                // Shows are often stored under another name, so this is only a hint.
                Add(Kind.Match, s, "name", [], new Finding { Unsure = true, Parts = [new Part("Shown as", Titled(s.Name, s.ProductionYear)), new Part("Folder", other.Name)], Links = Matched(s) });
            }

            if (Artwork(s) is { } art)
            {
                Add(Kind.Artwork, s, string.Empty, [], new Finding { Group = art });
            }
        }

        var blank = show.Episodes.Where(e => string.IsNullOrWhiteSpace(e.Overview) && !IsCredits(e.Path, e.RunTimeTicks)).ToList();
        if (blank.Count > 0 && HasMatch(show.Main) && !_otherYear.Contains(show.Main.Id))
        {
            Add(Kind.Details, show, "about", blank);
        }

        var unnamed = show.Episodes.Where(e => e.IndexNumber is not null && IsFileName(e.Name, e.Path)).ToList();
        if (unnamed.Count > 0 && HasMatch(show.Main))
        {
            Add(Kind.Details, show, "filename", unnamed);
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

        var loose = show.Episodes.Where(e => e.IndexNumber is null).Except(credits).Except(discs).ToList();
        if (loose.Count > 0)
        {
            Add(Kind.Details, show, "number", loose);
        }

        var moved = show.Seasons.Where(s => s.Path is not null && s.IndexNumber is { } n && SeasonInFolder(Path.GetFileName(s.Path)) is { } f && f != n).ToList();
        // The files say the same, in more detail.
        if (moved.Count > 0 && !_report.Findings.Any(f => f.Group == "misread" && f.ItemId == show.Main.Id.ToString("N")))
        {
            Add(Kind.Match, show, "seasons", moved.Count, new Finding { Parts = moved.Select(s => (s, Folder: SeasonInFolder(Path.GetFileName(s.Path))!.Value)).OrderBy(x => x.Folder).Select(x => new Part(SeasonName(x.Folder), $"shown as {x.s.IndexNumber}")).ToList(), Entries = moved.Select(s => new Entry(Path.GetFileName(s.Path), paths.Outside(s.Path))).ToList() });
        }

        var bare = show.Seasons.Except(moved).Except(CheckSeasons(show)).Where(s => !s.HasImage(ImageType.Primary) && show.Episodes.Any(e => e.SeasonId == s.Id)).ToList();
        if (bare.Count > 0)
        {
            Add(Kind.Artwork, show, "seasons", bare.Count, new Finding { Parts = bare.OrderBy(s => s.IndexNumber).Select(s => s.Name).Distinct().Select(n => new Part(n)).ToList(), Entries = bare.Select(s => new Entry(s.Name, s.Path is null ? null : paths.Outside(s.Path))).ToList() });
        }
    }

    private static List<(string Key, GuideEpisode Episode)> Keys(Show show) => (show.Guide?.Episodes ?? []).Select(e => (Key: TitleKey(e.Name), Episode: e)).Where(e => e.Key.Length > 2).ToList();

    private static Dictionary<Guid, List<GuideEpisode>> HeldByTitle(Show show)
    {
        var titles = Keys(show);
        return show.Episodes.Select(e => (e.Id, Held: ByTitle(e.Path, titles))).Where(x => x.Held.Count > 0).ToDictionary(x => x.Id, x => x.Held);
    }

    // Compares each episode's title with the one in its file name, and finds files that claim the same number.
    private void CheckEpisodeTitles(Show show)
    {
        var titled = show.Episodes.Select(e => (Episode: e, InFile: TitleInFile(e.Path))).Where(x => x.InFile is not null).ToList();
        var known = titled.Where(x => !string.IsNullOrEmpty(x.Episode.Overview)).ToList();
        var wrong = known.Where(x => Alike(x.InFile, x.Episode.Name) < 0.5).ToList();
        var titles = Keys(show);
        var found = _byTitle[show] = HeldByTitle(show);
        if (known.Count >= 10)
        {
            _retitled[show] = (double)wrong.Count / known.Count;
        }

        // Text after the number that never fits is not a title. Some names have the guest there instead.
        if (found.Count == 0 && known.Count >= 10 && wrong.Count > known.Count * 0.9)
        {
            wrong.Clear();
        }

        // When the title in the file name belongs to another episode, the details shown are certainly the wrong ones.
        // Otherwise it may only be another translation.
        foreach (var g in wrong.GroupBy(x => found.TryGetValue(x.Episode.Id, out var l) && TitleKey(x.Episode.Name) is var shown && titles.Any(o => o.Key == shown && !l.Contains(o.Episode))))
        {
            Add(Kind.Match, show, g.Key ? "shift" : "titles", g.Count(), new Finding
            {
                Unsure = !g.Key, Total = known.Count, Parts = SeasonsOf(show, g.Select(x => x.Episode)),
                Entries = g.OrderBy(x => Number(x.Episode)).Select(x => new Entry(
                    $"{x.Episode.IndexNumber}. Shown as {x.Episode.Name}. File name: {x.InFile}{(g.Key ? $" ({string.Join(", ", found[x.Episode.Id].Select(o => $"S{o.Season:00}E{o.Number:00}"))} on {show.Guide!.Source})" : string.Empty)}", paths.Outside(x.Episode.Path), SeasonName(x.Episode.ParentIndexNumber ?? 1))).ToList()
            });
        }

        var clash = new List<Episode>();
        var copies = new List<Episode>();
        foreach (var g in ByNumber(show).Where(g => g.Select(e => e.Path).Distinct().Count() > 1))
        {
            if (AreCopies(g))
            {
                copies.AddRange(g);
            }
            else if (!AreHalves(g))
            {
                clash.AddRange(g);
            }
        }

        // Files whose own name or folder gives another number.
        var other = show.Episodes.Where(e => e.IndexNumber is not null && !IsCredits(e.Path, e.RunTimeTicks)).Select(e => (Episode: e, Own: Number(e)!.Value)).Where(x => x.Own != (x.Episode.ParentIndexNumber ?? 1, x.Episode.IndexNumber!.Value)).OrderBy(x => x.Own).ToList();
        if (other.Count > 0)
        {
            var parts = new List<Part>();
            foreach (var g in other.GroupBy(x => (x.Own.Season, Shown: x.Episode.ParentIndexNumber ?? 1)))
            {
                parts.AddRange(g.Key.Season != g.Key.Shown ? [new Part(SeasonName(g.Key.Season), $"shown as {SeasonName(g.Key.Shown).ToLowerInvariant()}, {Plural(g.Count(), "file")}")]
                    : g.Select(x => new Part($"S{x.Own.Season:00}E{x.Own.Episode:00}", $"shown as E{x.Episode.IndexNumber:00}")));
            }

            Add(Kind.Match, show, "misread", other.Count, new Finding { Total = show.Episodes.Count, Parts = parts, Entries = other.Select(x => new Entry(Path.GetFileName(x.Episode.Path), paths.Outside(x.Episode.Path), SeasonName(x.Own.Season))).ToList() });
        }

        if (clash.Count > 0)
        {
            _misread[show] = clash.Select(e => Number(e)).Distinct().Count();
            Add(Kind.Match, show, "clash", clash);
        }

        if (copies.Count > 0)
        {
            var numbers = copies.Select(e => Number(e)).Distinct().Count();
            // Copies of much of a show are more often a numbering problem.
            var doubtful = numbers > 5 && numbers > show.Episodes.Count * 0.15;
            var twice = Of(show, copies);
            twice.Unsure = doubtful;
            twice.Total = 0;
            twice.Detail = $"{Disk.Bytes(copies.Sum(e => e.Size ?? 0))} in {Plural(copies.Count, "file")}";
            Add(Kind.Duplicates, show, "episodes", numbers, twice);
        }
    }

    private static IEnumerable<IGrouping<(int, int), Episode>> ByNumber(Show show)
        => show.Episodes.Where(e => e.IndexNumber is not null && !IsCredits(e.Path, e.RunTimeTicks)).GroupBy(e => Number(e)!.Value);

    // Four or more files with one number were most likely misread, not copies.
    private static bool AreCopies(IEnumerable<Episode> l) => l.ToList() is var all && all.Count < 4 && all.All(a => all.All(b => a == b || SameEpisode(a.Path, b.Path)));

    private static bool AreHalves(IEnumerable<Episode> l) => l.Select(e => HalfInFile(e.Path)).ToList() is var halves && halves.All(h => h is not null) && halves.Distinct().Count() == halves.Count && l.Select(e => CodeInFile(Path.GetFileName(e.Path))).Distinct().Count() == 1;

    private void CheckFilm(Movie film)
    {
        var listing = _filmGuide.GetValueOrDefault(film.Id);
        var file = Path.GetFileName(film.Path);
        if (!HasMatch(film))
        {
            var bare = film.VideoType is VideoType.VideoFile or VideoType.Iso ? Path.GetFileNameWithoutExtension(file) : file;
            var better = Titled(bare);
            Add(Kind.Match, film, "none", [film], new Finding { Parts = Years(bare).Length == 0 || better == bare ? [new Part("File", file)] : [new Part("File", file), new Part("Rename to", better)], Links = [Search(CleanName(bare))] });
        }
        else
        {
            // A folder with several films in it says nothing about this one.
            var parent = Path.GetDirectoryName(film.Path);
            var folder = _films.Count(f => Path.GetDirectoryName(f.Path) == parent) == 1 && !_libraries.ContainsKey(parent ?? string.Empty) ? Path.GetFileName(parent) : null;
            var why = FilmMismatch(film.Name, film.OriginalTitle, film.ProductionYear, film.VideoType is VideoType.VideoFile or VideoType.Iso ? Path.GetFileNameWithoutExtension(file) : file, folder);
            var other = why is not null ? new Part("File name", why.Name)
                : listing?.Year is { } year && film.ProductionYear is { } shown && Math.Abs(year - shown) > 1 ? new Part("TMDb match", Titled(listing.Title, year))
                : null;
            if (other is not null)
            {
                _mismatched.Add(film.Id);
                Add(Kind.Match, film, "name", [film], new Finding { Unsure = why is not { ByYear: true }, Parts = [new Part("Shown as", Titled(film.Name, film.ProductionYear)), other], Links = Matched(film) });
            }

            if (string.IsNullOrWhiteSpace(film.Overview))
            {
                Add(Kind.Details, film, "about", [film]);
            }
        }

        if (Path.GetDirectoryName(film.Path) is { } home && !_libraries.ContainsKey(home) && film.VideoType == VideoType.VideoFile)
        {
            // In the same folder as the other film, or in one of its own inside that.
            foreach (var place in new[] { home, Path.GetDirectoryName(home) }.OfType<string>().Where(p => !_libraries.ContainsKey(p)))
            {
                var name = CleanName(Path.GetFileName(place));
                if (Alike(film.Name, name) < 0.45 && _films.Any(f => f != film && Path.GetDirectoryName(f.Path) == place && Squash(f.Name) == Squash(name)))
                {
                    Add(Kind.Other, film, "place", [film], new Finding { Parts = [new Part("Folder", Path.GetFileName(place))] });
                    break;
                }
            }
        }

        // A match brings the poster too.
        if (HasMatch(film) && Artwork(film) is { } art)
        {
            Add(Kind.Artwork, film, string.Empty, [film], new Finding { Group = art });
        }

        if (IsSmall(film))
        {
            Add(Kind.Quality, film, "small", [film], new Finding { Detail = Sizes([film]) });
        }

        if (_arriving.Contains(film.Path))
        {
            // Listed as an unfinished download. Its length and tracks are not known yet.
        }
        else if (_streams[film.Id].All(s => s.Type != MediaStreamType.Video))
        {
            Add(Kind.Other, film, "unreadable", [film]);
        }
        else if (listing?.Minutes is > 30 and var minutes && film.RunTimeTicks is { } ticks)
        {
            var real = TimeSpan.FromTicks(ticks).TotalMinutes;
            // With no year in the name the match is a guess, so a smaller difference counts.
            var guess = film.VideoType == VideoType.VideoFile && Years(film.Path).Length == 0 && (real < minutes * 0.85 || real > minutes * 1.25);
            if (guess || real < minutes * 0.6 || real > minutes * 1.6)
            {
                // Then the match is the likelier mistake.
                Add(guess ? Kind.Match : Kind.Other, film, "length", [film], new Finding { Parts = [new Part("File", $"{real:0} min"), new Part(Titled(film.Name, film.ProductionYear), $"{minutes} min")], Unsure = guess, Links = Matched(film) });
            }
        }
    }

    // A poster that is wider than it is tall is nearly always a frame from the video.
    private static string? Artwork(BaseItem item)
    {
        var image = item.GetImageInfo(ImageType.Primary, 0);
        return image is null ? "none" : image.Width > image.Height && image.Height > 0 ? "frame" : null;
    }

    /* ------------------------------------------------------------- duplicates */
    private void CheckFilmCopies()
    {
        foreach (var g in _films.GroupBy(f => Id(f, "Tmdb") ?? Id(f, "Imdb") ?? Squash(f.Name) + f.ProductionYear))
        {
            var files = g.Select(f => (f.Path, f.Size, Film: f)).Concat(g.SelectMany(f => (f.LocalAlternateVersions ?? []).Select(p => (Path: p, Size: (long?)null, Film: f)))).DistinctBy(f => f.Path).ToList();
            if (files.Count < 2)
            {
                continue;
            }

            long Bytes((string Path, long? Size, Movie Film) f)
            {
                if (f.Size is > 0 and var known)
                {
                    return known;
                }

                try
                {
                    return new FileInfo(f.Path) is { Exists: true } i ? i.Length : 0;
                }
                catch (IOException)
                {
                    return 0;
                }
            }

            // Two files with one match but unlike names are more likely a wrong match than two copies.
            var differ = files.Any(f => FilmMismatch(files[0].Film.Name, files[0].Film.OriginalTitle, files[0].Film.ProductionYear, Path.GetFileNameWithoutExtension(f.Path), null) is not null);
            var sizes = files.Select(f => (f, Bytes: Bytes(f), Height: _streams.GetValueOrDefault(f.Film.Id)?.FirstOrDefault(s => s.Type == MediaStreamType.Video)?.Height)).OrderByDescending(f => f.Bytes).ToList();
            var film = g.First();
            Add(new Finding
            {
                Key = $"{Kind.Duplicates}-{film.Id:N}", Kind = Kind.Duplicates, Group = differ ? "differ" : "films", Title = film.Name, ItemId = film.Id.ToString("N"), Library = LibraryOf(film.Path), Count = files.Count, Unsure = differ,
                Parts = differ ? sizes.Select(s => new Part("File name", Titled(Path.GetFileNameWithoutExtension(s.f.Path)))).ToList()
                    : sizes.Select(s => s.f.Film.Path == s.f.Path && s.Height is { } h ? new Part($"{h}p", Disk.Bytes(s.Bytes)) : new Part(Disk.Bytes(s.Bytes))).ToList(),
                Folders = files.Select(f => FolderOf(f.Path)).Distinct().Select(paths.Outside).ToArray(), Entries = sizes.Select(s => new Entry($"{Path.GetFileName(s.f.Path)} ({Disk.Bytes(s.Bytes)})", paths.Outside(s.f.Path))).ToList()
            });
        }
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

    // A second file of the same title in English counts for the first.
    private Track Look(IEnumerable<BaseItem> copies, MediaStreamType type)
    {
        var videos = copies.OfType<Video>().ToList();
        var streams = videos.SelectMany(v => _streams[v.Id]).ToList();
        var tracks = streams.Where(s => s.Type == type).ToList();
        if (type == MediaStreamType.Audio && tracks.Count == 0)
        {
            return Track.Unknown;
        }

        if (tracks.Any(s => IsEnglish(s) && !(type == MediaStreamType.Subtitle && IsPartial(s))))
        {
            return Track.Fine;
        }

        // Some releases label the full English track with the language of the audio, beside an English one for signs.
        if (type == MediaStreamType.Subtitle && tracks.Any(IsEnglish) && tracks.Any(s => !IsEnglish(s) && (s.Title ?? string.Empty).Contains("full", StringComparison.OrdinalIgnoreCase)))
        {
            return Track.Unlabelled;
        }

        // Jellyfin cannot list what is inside a disc or disc image.
        if (type == MediaStreamType.Subtitle && videos.Any(v => v.VideoType != VideoType.VideoFile))
        {
            return Track.Unknown;
        }

        return tracks.Any(IsUnlabelled) ? Track.Unlabelled : tracks.Any(IsEnglish) ? Track.Partial : Track.None;
    }

    private void CheckTracks()
    {
        foreach (var show in _shows)
        {
            var groups = show.Episodes.Where(e => !IsCredits(e.Path, e.RunTimeTicks)).GroupBy(Number).SelectMany(g => g.Key is not null && AreCopies(g) ? [g.Cast<BaseItem>().ToList()] : g.Select(e => new List<BaseItem> { e })).ToList();
            Tracks(groups, _mismatched.Contains(show.Main.Id) ? null : show.Guide?.Language, (kind, key, what, bad, unsure) =>
            {
                var found = Of(show, bad.Cast<Episode>());
                found.Unsure = unsure;
                found.Detail = what;
                Add(kind, show, key, bad.Count, found);
            });
        }

        foreach (var g in _films.GroupBy(f => Id(f, "Tmdb") ?? f.Id.ToString("N")))
        {
            Tracks([g.Cast<BaseItem>().ToList()], _mismatched.Contains(g.First().Id) ? null : _filmGuide.GetValueOrDefault(g.First().Id)?.Language, (kind, key, what, bad, unsure) => Add(kind, bad[0], key, bad, new Finding { Unsure = unsure, Detail = what }));
        }
    }

    private void Tracks(List<List<BaseItem>> titles, string? language, Action<string, string, string, List<BaseItem>, bool> found)
    {
        List<BaseItem> none = [], maybe = [], odd = [], bare = [], partial = [], stranded = [], unlabelled = [], unlabelledSubtitles = [], discs = [];
        foreach (var copies in titles)
        {
            Track audio = Look(copies, MediaStreamType.Audio), subtitles = Look(copies, MediaStreamType.Subtitle);
            var foreign = language is not null and not "en";
            // The label is missing on many English files, so an unlabelled track only counts when the title is from elsewhere.
            if (audio == Track.None)
            {
                // An English title labelled as anything else is more often a wrong label than a dub.
                (language == "en" ? odd : none).AddRange(copies);
            }
            else if (audio == Track.Unlabelled && foreign)
            {
                maybe.AddRange(copies);
            }
            else if (audio == Track.Unlabelled)
            {
                unlabelled.AddRange(copies);
            }

            var noEnglish = (audio == Track.None && language != "en") || (audio == Track.Unlabelled && foreign);
            switch (subtitles)
            {
                case Track.None:
                    (noEnglish ? stranded : bare).AddRange(copies);
                    break;
                case Track.Partial:
                    (noEnglish ? partial : bare).AddRange(copies);
                    break;
                case Track.Unlabelled:
                    unlabelledSubtitles.AddRange(copies);
                    break;
                case Track.Unknown:
                    discs.AddRange(copies);
                    break;
            }
        }

        void Say(List<BaseItem> l, string kind, string key, bool unsure = false)
        {
            if (l.Count > 0)
            {
                // The heading already says when there is no label at all.
                var what = key == "discs" ? string.Empty : Languages(l, kind == Kind.Audio || key == "audio" ? MediaStreamType.Audio : MediaStreamType.Subtitle);
                found(kind, key, kind == Kind.Unchecked && what.EndsWith(": not labelled", StringComparison.Ordinal) ? string.Empty : what, l, unsure);
            }
        }

        Say(none, Kind.Audio, "none");
        Say(odd, Kind.Audio, "label", true);
        Say(maybe, Kind.Audio, "maybe", true);
        Say(stranded, Kind.Subtitles, "stranded");
        Say(partial, Kind.Subtitles, "partial", true);
        Say(bare, Kind.Subtitles, "none");
        Say(unlabelled, Kind.Unchecked, "audio");
        Say(unlabelledSubtitles, Kind.Unchecked, "subtitles");
        Say(discs, Kind.Unchecked, "discs");
    }

    // What the files do have, such as "Audio: Japanese, French".
    private string Languages(IEnumerable<BaseItem> l, MediaStreamType type)
    {
        var tracks = l.SelectMany(i => _streams[i.Id]).Where(s => s.Type == type).ToList();
        var names = tracks.GroupBy(s => IsUnlabelled(s) ? "not labelled" : languages.FindLanguageInfo(s.Language)?.DisplayName.Split(';', ',')[0] ?? s.Language).OrderByDescending(g => g.Count()).Select(g => g.Key).ToList();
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
    private void Add(Finding f) => _report.Findings.Add(f);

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
        f.Library = LibraryOf(title.Path);
        f.Count = count;
        f.Folders = folders.Select(paths.Outside).ToArray();
        Add(f);
    }

    // Some episodes of a show, by season.
    private Finding Of(Show show, IEnumerable<Episode> episodes)
    {
        var l = episodes.ToList();
        var parts = SeasonsOf(show, l);
        var loose = l.Count(e => e.IndexNumber is null);
        if (loose > 0 && parts.Count > 0)
        {
            parts.Add(new Part("No number", Plural(loose, "file")));
        }

        return new Finding { Parts = parts, Total = show.Episodes.Count, Entries = l.OrderBy(e => e.ParentIndexNumber ?? 1).ThenBy(e => e.Path, StringComparer.Ordinal).Select(e => new Entry(Path.GetFileName(e.Path), paths.Outside(e.Path), e.IndexNumber is null ? "No number" : SeasonName(e.ParentIndexNumber ?? 1))).ToList() };
    }

    private static List<Part> SeasonsOf(Show show, IEnumerable<Episode> episodes)
    {
        static IEnumerable<(int, int)> Of(IEnumerable<Episode> l) => l.Select(Number).OfType<(int, int)>();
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

    private static bool HasMatch(BaseItem item) => _ids.Any(n => Id(item, n) is not null);

    private string? Root(string? path) => path is null ? null : _libraries.Keys.FirstOrDefault(r => path.StartsWith(r, StringComparison.Ordinal) && (path.Length == r.Length || path[r.Length] is '/' or '\\'));

    private string LibraryOf(string path) => Root(path) is { } r ? _libraries[r] : string.Empty;

    private string FolderOf(BaseItem item) => item is Series ? item.Path : FolderOf(item.Path);

    // A film loose in the library's own folder is best shown by its file.
    private string FolderOf(string path) => Directory.Exists(path) ? path : Path.GetDirectoryName(path) is { } d && !_libraries.ContainsKey(d) ? d : path;
}
