using System.Collections.Concurrent;
using System.Globalization;
using System.Reflection;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace Jellyfin.Plugin.Lounge.Curator;

public record GuideEpisode(int Season, int Number, string Name, DateTime? Aired, int? Minutes = null, string? Url = null);

public record GuideShow(string Name, string? Language, bool Ended, List<GuideEpisode> Episodes, string Source = SourceChoice.Tmdb, string? Url = null, bool Specials = true)
{
    /// <summary>The episode's own page.</summary>
    public string? Page(GuideEpisode e) => e.Url ?? (Url is null ? null : FormattableString.Invariant($"{Url}/season/{e.Season}/episode/{e.Number}"));
}

public record GuideFilm(string Title, int? Year, string? Language, int? Minutes, int? SetId, DateTime? Released = null);

public record GuidePart(int Id, string Title, DateTime? Released, string? Url = null)
{
    public string Page => Url ?? Guide.FilmPage(Id);
}

public record GuideSet(string Name, List<GuidePart> Parts, string Source = SourceChoice.Tmdb, string? Url = null);

/// <summary>
/// Looks up which episodes and films exist. TMDb is asked through the TMDb client Jellyfin already uses for its own metadata, so there is no
/// key or account to set up. That client is not part of Jellyfin's plugin interface, so it is reached by name, and if a
/// future version changes it only these checks stop. Answers are kept on disk.
/// </summary>
public sealed class Guide(IServiceProvider services, ILogger<Guide> logger, string folder)
{
    private readonly Web _web = new(services.GetRequiredService<IHttpClientFactory>());
    private readonly HashSet<string> _failed = [];
    private readonly HashSet<string> _refused = [];

    private const string TypeName = "MediaBrowser.Providers.Plugins.Tmdb.TmdbClientManager, MediaBrowser.Providers";
    private const string OrderCall = "GetSeriesGroupAsync";

    private static readonly TimeSpan _pause = TimeSpan.FromSeconds(1);

    private readonly SemaphoreSlim _turn = new(4);
    private readonly ConcurrentDictionary<string, Saved> _saved = Load(Path.Combine(folder, "guide.json"));

    // What this check asked for, by key. The rest is dropped once it is old, as its title has gone.
    private readonly ConcurrentDictionary<string, bool> _asked = new();
    private object? _client;
    private CancellationToken _stop;
    private readonly ConcurrentDictionary<string, int> _misses = new();
    private Task<List<AnimeEntry>>? _anime;
    private KeySources? _keyed;
    private int _failures;

    /// <summary>Gets a value indicating whether lookups were given up on in this run.</summary>
    public bool Down => _failures >= 5;

    /// <summary>Gets the sources that could not be asked everything.</summary>
    public string[] Failed
    {
        get
        {
            lock (_failed)
            {
                return [.. _failed.Order()];
            }
        }
    }

    /// <summary>Gets the sources that did not accept their key.</summary>
    public string[] Refused
    {
        get
        {
            lock (_failed)
            {
                return [.. _refused.Order()];
            }
        }
    }

    public static string FilmPage(int id) => FormattableString.Invariant($"https://www.themoviedb.org/movie/{id}");

    /// <summary>Gets or sets a value indicating whether a check was asked for by hand, so that kept answers have to be recent.</summary>
    public bool Fresh { get; set; }

    public void Begin(CancellationToken stop)
    {
        _stop = stop;
        _asked.Clear();
        _failures = 0;
        _failed.Clear();
        _refused.Clear();
        _anime = null;
        _misses.Clear();
        var type = Type.GetType(TypeName);
        _client = type is null ? null : services.GetService(type);
        if (_client is null)
        {
            logger.LogWarning("Curator could not find Jellyfin's TMDb client, so missing episodes and films are not checked");
            _failures = 5;
            _failed.Add(SourceChoice.Tmdb);
        }
    }

    /// <summary>Keeps the answers. After a whole check, those that no title needs any more are dropped.</summary>
    public void Save(bool whole)
    {
        // The list of anime ids is large, and only its answers are needed again.
        _anime = null;
        foreach (var (key, _) in whole ? _saved.Where(s => !_asked.ContainsKey(s.Key) && DateTime.UtcNow - s.Value.At > TimeSpan.FromDays(30)).ToList() : [])
        {
            _saved.TryRemove(key, out _);
        }

        Directory.CreateDirectory(folder);
        var file = Path.Combine(folder, "guide.json");
        File.WriteAllText(file + ".new", JsonSerializer.Serialize(_saved));
        File.Move(file + ".new", file, true);
    }

    public async Task<int?> Find(string source, string id, bool film, CancellationToken stop)
    {
        var found = await Ask<int[]>($"find-{source}-{id}-{film}", _ => 30, async () =>
        {
            var r = await Call("FindByExternalIdAsync", stop, id, source).ConfigureAwait(false);
            var ids = new List<int>();
            if (r is not null)
            {
                foreach (var x in film ? r.MovieResults : r.TvResults)
                {
                    ids.Add((int)x.Id);
                }
            }

            return ids.ToArray();
        }).ConfigureAwait(false);
        return found is { Length: > 0 } ? found[0] : null;
    }

    /// <summary>A series, numbered in the order that Jellyfin was told to use for it, such as "dvd". Null is the order it aired in.</summary>
    public async Task<GuideShow?> Show(int id, string? order, CancellationToken stop)
    {
        if (await Tv(id, stop).ConfigureAwait(false) is not { } show)
        {
            return null;
        }

        show = show with { Source = SourceChoice.Tmdb, Url = FormattableString.Invariant($"https://www.themoviedb.org/tv/{id}") };
        return string.IsNullOrEmpty(order) || await Order(id, order, show.Ended, stop).ConfigureAwait(false) is not { Count: > 0 } moved ? show : Reordered(show, moved);
    }

    // The pages stay those of the order it aired in.
    private static GuideShow Reordered(GuideShow show, List<Place> moved)
    {
        var by = moved.DistinctBy(p => (p.AiredSeason, p.AiredNumber)).ToDictionary(p => (p.AiredSeason, p.AiredNumber));
        return show with { Episodes = show.Episodes.Select(e => by.TryGetValue((e.Season, e.Number), out var p) ? e with { Season = p.Season, Number = p.Number, Url = show.Page(e) } : e.Season == 0 ? e : null).OfType<GuideEpisode>().DistinctBy(e => (e.Season, e.Number)).ToList() };
    }

    // An order that TMDb does not have for a series is left out, as Jellyfin does.
    private Task<List<Place>?> Order(int id, string order, bool ended, CancellationToken stop) => Ask<List<Place>>($"order-{id}-{order}", _ => ended ? 30 : 2, async () =>
    {
        var l = new List<Place>();
        var group = Method(OrderCall) is null ? null : await Call(OrderCall, stop, id, order).ConfigureAwait(false);
        if (group?.Groups is not null)
        {
            foreach (var g in group.Groups)
            {
                foreach (var e in g.Episodes)
                {
                    l.Add(new Place((int)e.SeasonNumber, (int)e.EpisodeNumber, (int)g.Order, (int)e.Order + 1));
                }
            }
        }

        return l;
    });

    public Task<GuideShow?> TvMaze(string? tvdb, string? imdb, string name, int? year, CancellationToken stop)
        => Ask<GuideShow>($"tvmaze-{tvdb}-{imdb}-{(tvdb is null ? name + year : string.Empty)}", s => s is { Ended: true } ? 30 : 2, () => new OpenSources(_web).TvMaze(tvdb, imdb, name, year, stop), SourceChoice.TvMaze);

    /// <summary>The film series on Wikidata that these films are part of.</summary>
    public async Task<List<GuideSet>> Wikidata(IReadOnlySet<int> films, CancellationToken stop)
    {
        // In lots by their ids, so that one more film changes only the lot it is in.
        var lots = 1;
        while (films.Count > lots * 100)
        {
            lots *= 2;
        }

        var all = new List<GuideSet>();
        foreach (var some in films.GroupBy(f => f % lots).OrderBy(g => g.Key).Select(g => g.Order().ToArray()))
        {
            all.AddRange(await Ask<List<GuideSet>>("wikidata-" + string.Join('-', some), _ => 7, async () => await new OpenSources(_web).Wikidata(some, stop).ConfigureAwait(false), SourceChoice.Wikidata).ConfigureAwait(false) ?? []);
        }

        return all.GroupBy(s => s.Url).Select(g => g.First()).ToList();
    }

    /// <summary>An anime as one of the anime sites has it. Null if it is not anime, or the site does not have it.</summary>
    public Task<AnimeShow?> Anime(string source, SourceKey? key, int? tmdb, string? tvdb, CancellationToken stop)
        => Ask<AnimeShow>($"{source.ToLowerInvariant()}-{tmdb}-{tvdb}", s => s is null or { ByTmdb.Ended: true } ? 30 : 2, async () =>
        {
            var list = await AnimeIds(stop).ConfigureAwait(false);
            var mine = AnimeSources.Runs(list.Where(e => tmdb is not null && e.TmdbShow == tmdb));
            if (mine.Count == 0 && int.TryParse(tvdb, CultureInfo.InvariantCulture, out var id))
            {
                mine = AnimeSources.Runs(list.Where(e => e.TvdbShow == id));
            }

            return mine.Count == 0 ? null : await new AnimeSources(_web).Show(source, mine, key, stop).ConfigureAwait(false);
        }, source);

    /// <summary>The anime series these films are part of, with every film in them.</summary>
    public async Task<List<GuideSet>> AnimeFilms(IReadOnlySet<int> films, CancellationToken stop)
    {
        // Which films are anime is kept apart, so that other films do not make it ask again.
        var anime = await Ask<int[]>("anime-films", _ => 7, async () => (await AnimeIds(stop).ConfigureAwait(false)).Select(e => e.Film).OfType<int>().Distinct().Order().ToArray(), SourceChoice.AniList).ConfigureAwait(false) ?? [];
        var mine = anime.Where(films.Contains).ToHashSet();
        return mine.Count == 0 ? [] : await Ask<List<GuideSet>>("anilist-films-" + string.Join('-', mine.Order()), _ => 7, async () => await new AnimeSources(_web).Films(await AnimeIds(stop).ConfigureAwait(false), mine, stop).ConfigureAwait(false), SourceChoice.AniList).ConfigureAwait(false) ?? [];
    }

    /// <summary>A show from one of the sources that need a key.</summary>
    public Task<GuideShow?> Keyed(string source, SourceKey key, string? tvdb, string? imdb, CancellationToken stop)
    {
        _keyed ??= new KeySources(_web);
        return Ask<GuideShow>($"{source.ToLowerInvariant()}-{tvdb}-{imdb}", s => s is { Ended: true } ? 30 : 2, () => source switch
        {
            SourceChoice.Tvdb => _keyed.Tvdb(key, tvdb, imdb, stop),
            SourceChoice.Omdb => _keyed.Omdb(key, imdb, stop),
            _ => _keyed.Trakt(key, tvdb, imdb, stop)
        }, source);
    }

    /// <summary>Whether a source accepts a key. Null if it could not be reached.</summary>
    public async Task<bool?> Try(string source, SourceKey key, CancellationToken stop)
    {
        try
        {
            await (source == SourceChoice.AniDb ? new AnimeSources(_web).AniDb(1, key, stop) : (_keyed ??= new KeySources(_web)).Try(source, key, stop)).ConfigureAwait(false);
            return true;
        }
        catch (KeyRefusedException)
        {
            return false;
        }
        catch (Exception e) when (!Stopped(e, stop))
        {
            logger.LogWarning("Curator could not reach {Source}: {Message}", source, e.Message);
            return null;
        }
    }

    // Read once for each check, and only if an answer is not kept.
    private async Task<List<AnimeEntry>> AnimeIds(CancellationToken stop)
    {
        Task<List<AnimeEntry>> reading;
        lock (_failed)
        {
            reading = _anime ??= new AnimeSources(_web).List(stop);
        }

        return await reading.ConfigureAwait(false);
    }

    private Task<GuideShow?> Tv(int id, CancellationToken stop) => Ask<GuideShow>($"series-{id}", s => s is { Ended: true } ? 30 : 2, async () =>
    {
        var show = await Call("GetSeriesAsync", stop, id).ConfigureAwait(false);
        if (show is null)
        {
            return null;
        }

        var episodes = new List<GuideEpisode>();
        foreach (var s in show.Seasons)
        {
            int number = s.SeasonNumber;
            var season = await Call("GetSeasonAsync", stop, id, number).ConfigureAwait(false);
            if (season?.Episodes is null)
            {
                continue;
            }

            foreach (var e in season.Episodes)
            {
                episodes.Add(new GuideEpisode(number, (int)e.EpisodeNumber, (string?)e.Name ?? string.Empty, (DateTime?)e.AirDate, (int?)e.Runtime));
            }
        }

        var status = (string?)show.Status;
        return new GuideShow((string?)show.Name ?? string.Empty, (string?)show.OriginalLanguage, status is "Ended" or "Canceled", episodes);
    });

    public Task<GuideFilm?> Film(int id, CancellationToken stop) => Ask<GuideFilm>($"film-{id}", _ => 14, async () =>
    {
        var film = await Call("GetMovieAsync", stop, id).ConfigureAwait(false);
        if (film is null)
        {
            return null;
        }

        var released = (DateTime?)film.ReleaseDate;
        return new GuideFilm((string?)film.Title ?? string.Empty, released?.Year, (string?)film.OriginalLanguage, (int?)film.Runtime, film.BelongsToCollection is null ? null : (int?)film.BelongsToCollection.Id, released);
    });

    public async Task<GuideSet?> Set(int id, CancellationToken stop)
        => await Collection(id, stop).ConfigureAwait(false) is { } set ? set with { Source = SourceChoice.Tmdb, Url = FormattableString.Invariant($"https://www.themoviedb.org/collection/{id}") } : null;

    private Task<GuideSet?> Collection(int id, CancellationToken stop) => Ask<GuideSet>($"set-{id}", _ => 7, async () =>
    {
        var set = await Call("GetCollectionAsync", stop, id).ConfigureAwait(false);
        if (set is null)
        {
            return null;
        }

        var parts = new List<GuidePart>();
        foreach (var p in set.Parts)
        {
            parts.Add(new GuidePart((int)p.Id, (string?)p.Title ?? string.Empty, (DateTime?)p.ReleaseDate));
        }

        return new GuideSet((string?)set.Name ?? string.Empty, parts);
    });

    private static ConcurrentDictionary<string, Saved> Load(string file)
    {
        try
        {
            return File.Exists(file) ? JsonSerializer.Deserialize<ConcurrentDictionary<string, Saved>>(File.ReadAllText(file)) ?? new() : new();
        }
        catch (Exception e) when (e is IOException or JsonException or UnauthorizedAccessException)
        {
            // Only a copy of what TMDb said, so start again.
            return new();
        }
    }

    // Answers from what was kept if it is recent, otherwise asks. When TMDb cannot be reached an old answer is better than none.
    private async Task<T?> Ask<T>(string key, Func<T?, int> days, Func<Task<T?>> ask, string source = SourceChoice.Tmdb)
        where T : class
    {
        T? old = null;
        _asked[key] = true;
        if (_saved.TryGetValue(key, out var kept) && Read(kept, out old))
        {
            var limit = TimeSpan.FromDays(days(old));

            // By hand, what can change any day is asked again. The rest is not, as a large library has thousands of films, and
            // AniDB bans clients that ask for the same thing twice in a day.
            var fresh = limit > TimeSpan.FromDays(2) || source == SourceChoice.AniDb ? TimeSpan.FromDays(1) : TimeSpan.FromHours(1);
            if (DateTime.UtcNow - kept.At < (Fresh ? fresh : limit))
            {
                return old;
            }
        }

        if (source == SourceChoice.Tmdb ? Down : _misses.GetValueOrDefault(source) >= 3)
        {
            return old;
        }

        try
        {
            var answer = await ask().ConfigureAwait(false);
            _saved[key] = new Saved(DateTime.UtcNow, answer is null ? null : JsonSerializer.SerializeToElement(answer));
            if (source == SourceChoice.Tmdb)
            {
                Interlocked.Exchange(ref _failures, 0);
            }

            return answer;
        }
        catch (Exception e) when (!Stopped(e, _stop))
        {
            if (source == SourceChoice.Tmdb)
            {
                Interlocked.Increment(ref _failures);
            }
            else
            {
                _misses.AddOrUpdate(source, 1, (_, n) => n + 1);
            }

            lock (_failed)
            {
                // Asking again with the same key would only be refused again.
                if (e is KeyRefusedException && source != SourceChoice.Tmdb)
                {
                    _refused.Add(source);
                    _misses[source] = 3;
                }
                else
                {
                    _failed.Add(source);
                }
            }

            logger.LogWarning("Curator could not look up {Key}: {Message}", key, e.InnerException?.Message ?? e.Message);
            return old;
        }
    }

    // A site that takes too long also ends in a cancelled call, which is not the end of the check.
    private static bool Stopped(Exception e, CancellationToken stop) => e is OperationCanceledException && stop.IsCancellationRequested;

    // An answer from an earlier version may have another form.
    private static bool Read<T>(Saved kept, out T? answer)
        where T : class
    {
        try
        {
            answer = kept.Answer?.Deserialize<T>();
            return true;
        }
        catch (JsonException)
        {
            answer = null;
            return false;
        }
    }

    // A connection can fail once for no reason, so it gets a second try.
    private async Task<dynamic?> Call(string name, CancellationToken stop, params object[] values)
    {
        try
        {
            return await CallOnce(name, stop, values).ConfigureAwait(false);
        }
        catch (Exception e) when (!Down && !Stopped(e, stop) && e is HttpRequestException or OperationCanceledException or IOException)
        {
            await Task.Delay(_pause, stop).ConfigureAwait(false);
            return await CallOnce(name, stop, values).ConfigureAwait(false);
        }
    }

    private MethodInfo? Method(string name) => _client?.GetType().GetMethod(name, BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic);

    // Fills the client's parameters by type, so an extra optional one in another release does no harm.
    private async Task<dynamic?> CallOnce(string name, CancellationToken stop, params object[] values)
    {
        await _turn.WaitAsync(stop).ConfigureAwait(false);
        try
        {
            var method = Method(name) ?? throw new MissingMethodException(name);
            var left = new Queue<object>(values);
            var args = method.GetParameters().Select(p =>
                p.ParameterType == typeof(CancellationToken) ? stop
                : p.ParameterType.IsEnum ? Enum.Parse(p.ParameterType, (string)left.Dequeue(), true)
                : p.Name == "language" ? "en"
                : left.Count > 0 && left.Peek().GetType() == p.ParameterType ? left.Dequeue()
                : p.ParameterType == typeof(string) && p.Name == "countryCode" ? "US"
                : (object?)null).ToArray();
            var task = (Task)method.Invoke(_client, args)!;
            await task.ConfigureAwait(false);
            return ((dynamic)task).Result;
        }
        finally
        {
            _turn.Release();
        }
    }

    public record Saved(DateTime At, JsonElement? Answer);

    /// <summary>Where an episode goes in another order.</summary>
    public record Place(int AiredSeason, int AiredNumber, int Season, int Number);
}
