using System.Collections.Concurrent;
using Jellyfin.Database.Implementations.Entities;
using MediaBrowser.Controller.Entities;
using MediaBrowser.Controller.Library;
using MediaBrowser.Controller.Session;
using MediaBrowser.Model.Entities;

namespace Jellyfin.Plugin.Lounge.Channels;

/// <summary>
/// Keeps what is seen on a channel out of what has been watched. Joining a film at its end would otherwise mark it as watched, and
/// leaving one would put it under Continue watching. Whenever Jellyfin saves how far a channel has come, what was there before is put back.
/// </summary>
public sealed class Tuned : IDisposable
{
    // How long a channel can take to start, and to go from one program to the next. After that, whatever plays is something else.
    private static readonly TimeSpan _start = TimeSpan.FromMinutes(3);
    private static readonly TimeSpan _between = TimeSpan.FromSeconds(20);

    private readonly IUserDataManager _data;
    private readonly IUserManager _users;
    private readonly ISessionManager _sessions;
    private readonly ConcurrentDictionary<(Guid User, string Device), Viewing> _viewings = new();
    private readonly AsyncLocal<bool> _own = new();

    public Tuned(IUserDataManager data, IUserManager users, ISessionManager sessions)
    {
        _data = data;
        _users = users;
        _sessions = sessions;
        data.UserDataSaved += OnSaved;
    }

    public void Dispose() => _data.UserDataSaved -= OnSaved;

    /// <summary>From now on, what this device plays of these is a channel.</summary>
    public void Begin(User user, string device, IEnumerable<BaseItem> items)
    {
        // Jellyfin can keep the other versions of a film up to date with the one that plays.
        var all = items.SelectMany<BaseItem, BaseItem>(i => i is Video v ? v.GetAllVersions().Append(v) : [i]).DistinctBy(i => i.Id);
        _viewings[(user.Id, device)] = new Viewing(all.ToDictionary(i => i.Id, i => Copy(_data.GetUserData(user, i)))) { Until = DateTimeOffset.UtcNow + _start };
    }

    /// <summary>What this device plays next is not a channel.</summary>
    public void End(Guid user, string device) => _viewings.TryRemove((user, device), out _);

    private static UserItemData? Copy(UserItemData? of) => of is null ? null : new UserItemData
    {
        Key = of.Key, Rating = of.Rating, PlaybackPositionTicks = of.PlaybackPositionTicks, PlayCount = of.PlayCount, IsFavorite = of.IsFavorite, LastPlayedDate = of.LastPlayedDate,
        Played = of.Played, AudioStreamIndex = of.AudioStreamIndex, SubtitleStreamIndex = of.SubtitleStreamIndex, Likes = of.Likes
    };

    private void OnSaved(object? sender, UserDataSaveEventArgs e)
    {
        if (_own.Value || _viewings.IsEmpty)
        {
            return;
        }

        foreach (var (who, viewing) in _viewings.Where(v => v.Key.User == e.UserId && v.Value.Before.ContainsKey(e.Item.Id)))
        {
            if (e.SaveReason is not (UserDataSaveReason.PlaybackStart or UserDataSaveReason.PlaybackProgress or UserDataSaveReason.PlaybackFinished))
            {
                // Something that was done on purpose, such as marking it as a favourite. That stays.
                viewing.Before[e.Item.Id] = Copy(e.UserData);
                continue;
            }

            var now = DateTimeOffset.UtcNow;
            if (viewing.Until < now)
            {
                _viewings.TryRemove(who, out _);
                continue;
            }

            // When something ends, the session no longer says what it was.
            var ends = e.SaveReason == UserDataSaveReason.PlaybackFinished;
            if (!ends && !_sessions.Sessions.Any(s => s.DeviceId == who.Device && s.UserId == who.User && s.NowPlayingItem?.Id is { } id && viewing.Before.ContainsKey(id)))
            {
                continue;
            }

            // While paused, Jellyfin still hears from the player every few seconds. A phone that sleeps can be silent for longer.
            viewing.Until = now + (ends ? _between : TimeSpan.FromHours(12));
            if (viewing.Before[e.Item.Id] is { } before && _users.GetUserById(e.UserId) is { } user)
            {
                PutBack(user, e.Item, Copy(before)!);
            }

            return;
        }
    }

    private void PutBack(User user, BaseItem item, UserItemData before)
    {
        _own.Value = true;
        try
        {
            _data.SaveUserData(user, item, before, UserDataSaveReason.UpdateUserData, CancellationToken.None);
        }
        finally
        {
            _own.Value = false;
        }
    }

    private sealed class Viewing(Dictionary<Guid, UserItemData?> before)
    {
        public ConcurrentDictionary<Guid, UserItemData?> Before { get; } = new(before);

        public DateTimeOffset Until { get; set; }
    }
}
