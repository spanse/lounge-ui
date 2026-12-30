using Jellyfin.Plugin.Lounge;
using Jellyfin.Plugin.Lounge.Curator;
using MediaBrowser.Controller.Entities;
using MediaBrowser.Controller.Entities.Movies;
using MediaBrowser.Controller.Entities.TV;
using MediaBrowser.Controller.Library;
using MediaBrowser.Model.Configuration;
using MediaBrowser.Model.Entities;
using MediaBrowser.Model.Globalization;
using MediaBrowser.Model.IO;
using Microsoft.Extensions.Logging.Abstractions;

namespace Lounge.UnitTests.Curator;

/// <summary>
/// A library with real folders on the disk and made-up titles, and the sources that know them. Whatever is added is in
/// order: matched, described, rated, in English and with a poster. A test then breaks one thing.
/// </summary>
public sealed class Library : IDisposable
{
    private readonly string _root = Directory.CreateTempSubdirectory("lounge-tests-").FullName;
    private readonly Dictionary<Guid, List<MediaStream>> _streams = [];
    private readonly List<BaseItem> _items = [];

    // Files that Jellyfin shows under a title: other versions of it, and the parts it goes on in.
    private readonly Dictionary<Guid, List<Video>> _versions = [];
    private readonly Dictionary<string, Video> _parts = [];
    private int _ids;

    public Library()
    {
        // An empty folder counts as one that cannot be read.
        Touch("Films/note.txt");
        Touch("Shows/note.txt");
    }

    public FakeTmdb Tmdb { get; } = new();

    public FakeInternet Internet { get; } = new();

    /// <summary>Gets the library of the series, to change its options.</summary>
    public VirtualFolderInfo ShowLibrary { get; } = new() { Name = "Shows", ItemId = Guid.NewGuid().ToString("N"), CollectionType = CollectionTypeOptions.tvshows, LibraryOptions = new LibraryOptions() };

    /// <summary>Gets the library of the films, as an item.</summary>
    public CollectionFolder FilmFolder { get; } = new() { Id = Guid.NewGuid(), Name = "Films" };

    /// <summary>Gets libraries beside those for films and series. Their folders have to be there.</summary>
    public List<VirtualFolderInfo> MoreLibraries { get; } = [];

    /// <summary>Gets or sets a value indicating whether an account has an age limit.</summary>
    public bool HasAgeLimit { get; set; }

    public bool IsScanning { get; set; }

    /// <summary>Gets the ids of the titles whose match was chosen by hand.</summary>
    public Dictionary<Guid, Dictionary<string, string>> Picked { get; } = [];

    /// <summary>Gets or sets what happens when the tracks of a title are read.</summary>
    public Action? OnRead { get; set; }

    /// <summary>What Jellyfin does when something in the library has changed.</summary>
    public void Change(BaseItem item) => _changed?.Invoke(this, new ItemChangeEventArgs { Item = item });

    private EventHandler<ItemChangeEventArgs>? _changed;

    public PluginConfiguration Settings { get; } = new() { ShowSources = Only(SourceChoice.ForShows, SourceChoice.Tmdb), FilmSources = Only(SourceChoice.ForFilms, SourceChoice.Tmdb) };

    /// <summary>Gets the days to count from, as what is missing depends on today.</summary>
    public static DateTime Today => DateTime.UtcNow.Date;

    /// <summary>The settings for using only these sources, in this order.</summary>
    public static string Only(Source[] known, params string[] names) => string.Join(',', names.Concat(known.Where(k => !names.Contains(k.Name)).Select(k => "-" + k.Name)));

    public string Full(string path) => Path.Combine(_root, path);

    public string Touch(string path, long bytes = 1000)
    {
        var full = Full(path);
        Directory.CreateDirectory(Path.GetDirectoryName(full)!);
        using (var file = File.Create(full))
        {
            // Each file holds something else.
            file.Write(System.Text.Encoding.UTF8.GetBytes(path));
            file.SetLength(bytes);
        }

        File.SetLastWriteTimeUtc(full, DateTime.UtcNow.AddDays(-1));
        Directory.SetLastWriteTimeUtc(Path.GetDirectoryName(full)!, DateTime.UtcNow.AddDays(-1));
        return full;
    }

    public List<MediaStream> Streams(BaseItem item) => _streams[item.Id];

    public Movie Film(string name, int year = 2020, string? file = null, int minutes = 100)
    {
        var film = Add(new Movie { Name = name, ProductionYear = year }, Touch(file ?? $"Films/{name} ({year})/{name} ({year}).mkv"));
        film.RunTimeTicks = TimeSpan.FromMinutes(minutes).Ticks;
        Tmdb.Films[Id(film)] = new() { Title = name, ReleaseDate = new DateTime(year, 5, 1, 0, 0, 0, DateTimeKind.Utc), OriginalLanguage = "en", Runtime = minutes };
        return film;
    }

    /// <summary>Another file of a film or episode, which Jellyfin shows as a version of it.</summary>
    public T Version<T>(T title, string file)
        where T : Video, new()
    {
        var other = Add(new T { Name = title.Name, RunTimeTicks = title.RunTimeTicks }, Touch(file));
        _items.Remove(other);
        other.SetPrimaryVersionId(title.Id);
        (_versions.TryGetValue(title.Id, out var l) ? l : _versions[title.Id] = []).Add(other);
        return other;
    }

    /// <summary>The next part of a film that is in several files.</summary>
    public void Part(Movie film, string file, int minutes)
    {
        var path = Touch(file);
        _parts[path] = new Video { Id = Guid.NewGuid(), Path = path, RunTimeTicks = TimeSpan.FromMinutes(minutes).Ticks };
        film.AdditionalParts = [.. film.AdditionalParts, path];
    }

    /// <summary>A series, with as many episodes on TMDb in each season as given. The first aired in 2015, a week apart.</summary>
    public Series Show(string name, params int[] seasons)
    {
        Directory.CreateDirectory(Full($"Shows/{name} (2015)"));
        var show = Add(new Series { Name = name, ProductionYear = 2015 }, Full($"Shows/{name} (2015)"));
        Tmdb.Shows[Id(show)] = new() { Name = name, OriginalLanguage = "en", Status = "Ended", Seasons = seasons.Select((n, s) => new FakeTmdb.Season { SeasonNumber = s + 1, Episodes = Enumerable.Range(1, n).Select(e => FakeTmdb.Of(e, Title(s + 1, e), new DateTime(2015 + s, 1, 1, 0, 0, 0, DateTimeKind.Utc).AddDays(7 * e))).ToList() }).ToList() };
        return show;
    }

    /// <summary>One episode of a series. The name of the file can be another than what Jellyfin made of it.</summary>
    public Episode Episode(Series show, int season, int? number, string? file = null, string? name = null, string? folder = null)
    {
        var home = folder ?? $"Season {season}";
        var set = _items.OfType<Season>().FirstOrDefault(s => s.SeriesId == show.Id && s.Path == Path.Combine(show.Path, home));
        if (set is null)
        {
            Directory.CreateDirectory(Path.Combine(show.Path, home));
            set = Add(new Season { Name = $"Season {season}", IndexNumber = season, SeriesId = show.Id }, Path.Combine(show.Path, home));
        }

        file ??= $"{show.Name} S{season:00}E{number:00}.mkv";
        return Add(
            new Episode { Name = name ?? (number is { } n ? Title(season, n) : Path.GetFileNameWithoutExtension(file)), SeriesId = show.Id, SeasonId = set.Id, ParentIndexNumber = season, IndexNumber = number, RunTimeTicks = TimeSpan.FromMinutes(40).Ticks },
            Touch(Path.GetRelativePath(_root, Path.Combine(show.Path, home, file))));
    }

    /// <summary>Every episode of a series, except the ones named.</summary>
    public void Fill(Series show, params (int Season, int Number)[] except)
    {
        foreach (var s in Tmdb.Shows[Id(show)].Seasons)
        {
            foreach (var e in s.Episodes.Where(e => e.AirDate < Today && !except.Contains((s.SeasonNumber, e.EpisodeNumber))))
            {
                Episode(show, s.SeasonNumber, e.EpisodeNumber);
            }
        }
    }

    public IEnumerable<Movie> Films => _items.OfType<Movie>();

    public IEnumerable<Series> Series => _items.OfType<Series>();

    public IEnumerable<Season> Seasons(Series show) => _items.OfType<Season>().Where(s => s.SeriesId == show.Id);

    public IEnumerable<Episode> Episodes(Series show) => _items.OfType<Episode>().Where(e => e.SeriesId == show.Id);

    public static int Id(BaseItem item) => int.Parse(item.ProviderIds["Tmdb"], System.Globalization.CultureInfo.InvariantCulture);

    /// <summary>The title of an episode. Those near each other are nothing alike.</summary>
    public static string Title(int season, int number)
    {
        string[] words = ["Harbour", "Copper", "Meadow", "Lantern", "Quicksand", "Violet", "Thunder", "Biscuit", "Glacier", "Pepper", "Willow", "Anchor"];
        var n = (season * 10) + number;
        return $"{words[n % 12]} {(char)('A' + (n / 12))}";
    }

    private T Add<T>(T item, string path)
        where T : BaseItem
    {
        item.Id = Guid.NewGuid();
        item.Path = path;
        item.Overview = "About it.";
        (item.Genres, item.OfficialRating) = (["Drama"], "PG");
        item.ProviderIds = new() { ["Tmdb"] = (++_ids).ToString(System.Globalization.CultureInfo.InvariantCulture) };
        item.ImageInfos = [new ItemImageInfo { Type = ImageType.Primary, Path = "poster.jpg", Width = 200, Height = 300 }, new ItemImageInfo { Type = ImageType.Backdrop, Path = "backdrop.jpg", Width = 1920, Height = 1080 }];
        _streams[item.Id] = [new() { Type = MediaStreamType.Video, Width = 1920, Height = 1080 }, new() { Type = MediaStreamType.Audio, Language = "eng" }, new() { Type = MediaStreamType.Subtitle, Language = "eng" }];
        _items.Add(item);
        return item;
    }

    public ILibraryManager Manager => Fake.Of<ILibraryManager>(new()
    {
        ["GetVirtualFolders"] = _ =>
        {
            ShowLibrary.Locations = [Full("Shows")];
            return new List<VirtualFolderInfo> { new() { Name = "Films", ItemId = FilmFolder.Id.ToString("N"), CollectionType = CollectionTypeOptions.movies, Locations = [Full("Films")] }, ShowLibrary }.Concat(MoreLibraries).ToList();
        },
        ["GetItemList"] = a => _items.Where(i => ((InternalItemsQuery)a[0]!).IncludeItemTypes.Contains(i.GetBaseItemKind())).ToList(),
        ["GetItemIdsWithAlternateVersions"] = a => ((IReadOnlyList<Guid>)a[0]!).Where(_versions.ContainsKey).ToHashSet(),
        ["GetLocalAlternateVersionIds"] = a => _versions[((Video)a[0]!).Id].Select(v => v.Id),
        ["GetLinkedAlternateVersions"] = _ => Array.Empty<Video>(),
        ["GetItemById"] = a => _versions.Values.SelectMany(l => l).Concat(_parts.Values).Concat<BaseItem>(_items).Append(FilmFolder).FirstOrDefault(v => v.Id == (Guid)a[0]!),
        ["GetNewItemId"] = a => _parts.GetValueOrDefault((string)a[0]!)?.Id ?? Guid.Empty,

        // Hidden things and folders with a file for it, as Jellyfin does.
        ["IgnoreFile"] = a => a[0] is FileSystemMetadata f && (f.Name.StartsWith('.') || (f.IsDirectory && File.Exists(Path.Combine(f.FullName, ".ignore")))),
        ["get_IsScanRunning"] = _ => IsScanning,
        ["add_ItemAdded"] = _ => null, ["add_ItemRemoved"] = _ => null,
        ["add_ItemUpdated"] = a =>
        {
            _changed += (EventHandler<ItemChangeEventArgs>)a[0]!;
            return null;
        },
        ["remove_ItemAdded"] = _ => null, ["remove_ItemUpdated"] = _ => null, ["remove_ItemRemoved"] = _ => null
    });

    public IMediaSourceManager Media => Fake.Of<IMediaSourceManager>(new()
    {
        ["GetMediaStreams"] = a =>
        {
            OnRead?.Invoke();
            return _streams[(Guid)a[0]!];
        }
    });

    private static readonly CultureDto[] _languages =
    [
        new("English", "English", "en", ["eng"]), new("French", "French", "fr", ["fra", "fre"]), new("German", "German", "de", ["deu", "ger"]), new("Japanese", "Japanese", "ja", ["jpn"]),
        new("Chinese", "Chinese", "zh", ["zho", "chi"]), new("Norwegian", "Norwegian", "no", ["nor"]), new("Norwegian (Bokmal)", "Norwegian (Bokmal)", "nb", ["nob"]), new("pt-br", "Portuguese (Brazil)", "pt-br", ["por"]),
        new("Greek, Modern (1453-)", "Greek, Modern (1453-)", "el", ["ell", "gre"]), new("Spanish; Castilian", "Spanish; Castilian", "es", ["spa"])
    ];

    /// <summary>Gets the languages, found by name or code as Jellyfin does.</summary>
    public static ILocalizationManager Languages => Fake.Of<ILocalizationManager>(new()
    {
        ["GetCultures"] = _ => _languages,
        ["FindLanguageInfo"] = a => _languages.FirstOrDefault(l => l.ThreeLetterISOLanguageNames.Append(l.TwoLetterISOLanguageName).Append(l.DisplayName).Append(l.Name).Contains((string)a[0]!, StringComparer.OrdinalIgnoreCase))
    });

    public IServiceProvider Services => Tmdb.With(Internet);

    public Task<Report> Check() => Start().Run();

    public Checks Start()
    {
        var guide = new Guide(Services, NullLogger<Guide>.Instance, Full("kept"));
        var wanted = new Wanted(Tongue.All(Settings.AudioLanguages, "en", Languages), Tongue.All(Settings.SubtitleLanguages, "en", Languages), Settings.LowResolution, HasAgeLimit, "en-US", Picked, Settings.UncheckedLibraries);
        return new Checks(Manager, Media, Languages, guide, new HostPaths(null, []), new SourceChoice(Settings), wanted, NullLogger.Instance, (_, _, _) => { }, CancellationToken.None);
    }

    public void Dispose() => Directory.Delete(_root, true);
}
