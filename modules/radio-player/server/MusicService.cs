using System.Collections.Concurrent;
using Jellyfin.Data.Enums;
using Jellyfin.Database.Implementations.Entities;
using MediaBrowser.Controller.Dto;
using MediaBrowser.Controller.Entities;
using MediaBrowser.Controller.Entities.Audio;
using MediaBrowser.Controller.Library;
using MediaBrowser.Controller.Playlists;
using MediaBrowser.Model.Entities;
using Microsoft.Extensions.Logging;

namespace Jellyfin.Plugin.Lounge.RadioPlayer;

/// <summary>The stations that each account gets from the music it may hear. They are made anew when somebody asks and the last ones are a while old.</summary>
public sealed class MusicService(ILibraryManager library, ILogger<MusicService> logger)
{
    // How many songs the page is told of at once.
    private const int Next = 10;

    // Jingles are shorter. Longer ones are most often a whole concert or album in one file.
    private static readonly long _shortest = TimeSpan.FromSeconds(30).Ticks;
    private static readonly long _longest = TimeSpan.FromMinutes(20).Ticks;
    private static readonly TimeSpan _fresh = TimeSpan.FromMinutes(15);

    private readonly ConcurrentDictionary<Guid, (DateTime Made, Task<List<MusicStation>> Stations)> _known = new();

    // The guide of the page shows an hour and a half, and is asked for again every half hour.
    private const long Behind = 600_000, Ahead = 7_200_000;

    /// <summary>The stations, each with what is on for the next two hours.</summary>
    public async Task<object> Stations(User user)
    {
        var now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        return new
        {
            Now = now,
            Stations = (await Of(user).ConfigureAwait(false)).Select(s => new { s.Key, s.Name, s.About, s.Dial, Songs = s.Songs.Count, On = On(user, s.From(now - Behind).TakeWhile(a => a.Start < now + Ahead)) }).ToList()
        };
    }

    /// <summary>What is on a station at a time and after it, or null when there is no such station.</summary>
    /// <param name="user">The account.</param>
    /// <param name="key">The station.</param>
    /// <param name="after">The end of the last song that the page knows of, or null for what is on now.</param>
    public async Task<object?> Songs(User user, string key, long? after)
    {
        if ((await Of(user).ConfigureAwait(false)).Find(s => s.Key == key) is not { } station)
        {
            return null;
        }

        var now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        // What is nearly over would end before it is heard. Skipping leads ahead of the time, but no further than a day.
        var from = after is { } end && end > now - 3_600_000 && end < now + 86_400_000 ? end : now + 5000;
        return new { Now = now, Songs = On(user, station.From(from).Take(Next * 3)).Take(Next) };
    }

    private IEnumerable<object> On(User user, IEnumerable<Airing> airings)
        => airings.Select(a => (Airing: a, Item: library.GetItemById(a.Song.Id) as Audio)).Where(a => a.Item is not null && a.Item.IsVisibleStandalone(user))
            .Select(a => new { a.Airing.Song.Id, a.Airing.Song.Name, a.Airing.Song.Artist, a.Airing.Song.Album, a.Airing.Start, a.Airing.End, Picture = Picture(a.Item!) });

    private static Guid? Picture(Audio song) => song.HasImage(ImageType.Primary) ? song.Id : song.AlbumEntity is { } album && album.HasImage(ImageType.Primary) ? album.Id : null;

    private Task<List<MusicStation>> Of(User user)
    {
        if (_known.TryGetValue(user.Id, out var last) && !last.Stations.IsFaulted)
        {
            // Nobody waits for new ones while there are some. A library that is being scanned can look empty.
            if (last.Made < DateTime.UtcNow - _fresh && last.Stations.IsCompleted && !library.IsScanRunning && _known.TryUpdate(user.Id, (DateTime.UtcNow, last.Stations), last))
            {
                _ = Renew();
            }

            return last.Stations;
        }

        // Two that ask at the same time get the same.
        var made = new TaskCompletionSource<List<MusicStation>>(TaskCreationOptions.RunContinuationsAsynchronously);
        var mine = (DateTime.UtcNow, made.Task);
        if (last.Stations is null ? !_known.TryAdd(user.Id, mine) : !_known.TryUpdate(user.Id, mine, last))
        {
            return Of(user);
        }

        _ = Task.Run(() =>
        {
            try
            {
                made.SetResult(Make(user));
            }
            catch (Exception e)
            {
                made.SetException(e);
            }
        });
        return made.Task;

        async Task Renew()
        {
            try
            {
                var stations = await Task.Run(() => Make(user)).ConfigureAwait(false);
                _known[user.Id] = (DateTime.UtcNow, Task.FromResult(stations));
            }
            catch (Exception e)
            {
                logger.LogWarning(e, "Lounge could not make new radio stations from the library, and keeps the last ones.");
            }
        }
    }

    private List<MusicStation> Make(User user)
    {
        // With the account, Jellyfin leaves out what it may not hear.
        IReadOnlyList<BaseItem> Every(BaseItemKind kind) => library.GetItemList(new InternalItemsQuery(user) { IncludeItemTypes = [kind], Recursive = true, IsVirtualItem = false, DtoOptions = new DtoOptions(false) });

        var songs = Every(BaseItemKind.Audio).OfType<Audio>().Where(a => a.RunTimeTicks is { } ticks && ticks >= _shortest && ticks <= _longest)
            .Select(a => new Song(a.Id, a.Name ?? string.Empty, a.Artists.FirstOrDefault() ?? a.AlbumArtists.FirstOrDefault() ?? string.Empty, a.Album ?? string.Empty, a.Genres, a.ProductionYear ?? 0, a.RunTimeTicks!.Value / TimeSpan.TicksPerMillisecond, a.DateCreated)).ToList();
        var known = songs.ToDictionary(s => s.Id);
        var lists = Every(BaseItemKind.Playlist).OfType<Playlist>().Where(p => p.IsVisible(user)).OrderBy(p => p.Name, StringComparer.CurrentCultureIgnoreCase)
            .Select(p => MusicStations.Of(p.Id, p.Name, [.. p.LinkedChildren.Where(c => c.ItemId is not null).Select(c => known.GetValueOrDefault(c.ItemId!.Value)).OfType<Song>().DistinctBy(s => s.Id)]))
            .OfType<MusicStation>();
        return [.. MusicStations.For(songs, DateTime.UtcNow), .. lists];
    }
}
