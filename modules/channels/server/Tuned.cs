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
    private readonly ConcurrentDictionary<(Guid User, string Device, Guid Id), Viewing> _left = new();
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
        var all = items.Select(i => i is Video v ? v.GetAllVersions().Append(v).DistinctBy(o => o.Id).ToList<BaseItem>() : [i]).ToList();
        End(user.Id, device);
        _viewings[(user.Id, device)] = new Viewing(
            all.SelectMany(i => i).DistinctBy(i => i.Id).ToDictionary(i => i.Id, i => Copy(_data.GetUserData(user, i))),
            all.FirstOrDefault()?.Select(i => i.Id) ?? []) { Until = DateTimeOffset.UtcNow + _start };
    }

    /// <summary>What this device plays next is not this channel. That it stopped can still be on its way here.</summary>
    public void End(Guid user, string device)
    {
        var now = DateTimeOffset.UtcNow;
        foreach (var (who, _) in _left.Where(v => v.Value.Until < now))
        {
            _left.TryRemove(who, out _);
        }

        if (_viewings.TryRemove((user, device), out var viewing) && viewing.Until > now)
        {
            viewing.Until = now + _between;
            _left[(user, device, Guid.NewGuid())] = viewing;
        }
    }

    private static UserItemData? Copy(UserItemData? of) => of is null ? null : new UserItemData
    {
        Key = of.Key, Rating = of.Rating, PlaybackPositionTicks = of.PlaybackPositionTicks, PlayCount = of.PlayCount, IsFavorite = of.IsFavorite, LastPlayedDate = of.LastPlayedDate,
        Played = of.Played, AudioStreamIndex = of.AudioStreamIndex, SubtitleStreamIndex = of.SubtitleStreamIndex, Likes = of.Likes
    };

    private void OnSaved(object? sender, UserDataSaveEventArgs e)
    {
        if (_own.Value || (_viewings.IsEmpty && _left.IsEmpty) || HasLeft(e))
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
            if (ends ? !viewing.Ends(e.Item.Id, now) : !viewing.JustEnded(e.Item.Id, now) && !_sessions.Sessions.Any(s => s.DeviceId == who.Device && s.UserId == who.User && s.NowPlayingItem?.Id is { } id && viewing.Before.ContainsKey(id)))
            {
                continue;
            }

            // While paused, Jellyfin still hears from the player every few seconds. A phone that sleeps can be silent for longer.
            if (!ends)
            {
                viewing.Plays(e.Item.Id);
            }

            viewing.Until = now + (ends ? _between : TimeSpan.FromHours(12));
            PutBack(e, viewing);
            return;
        }
    }

    // Whether this is the last that is heard of a channel that was left.
    private bool HasLeft(UserDataSaveEventArgs e)
    {
        foreach (var (who, viewing) in _left.Where(v => v.Key.User == e.UserId && v.Value.Before.ContainsKey(e.Item.Id)))
        {
            // Once the same film starts again, it is no longer about the channel.
            if (viewing.Until < DateTimeOffset.UtcNow || e.SaveReason == UserDataSaveReason.PlaybackStart)
            {
                _left.TryRemove(who, out _);
            }
            else if (e.SaveReason == UserDataSaveReason.PlaybackFinished
                ? viewing.Ends(e.Item.Id, DateTimeOffset.UtcNow)
                : e.SaveReason == UserDataSaveReason.PlaybackProgress && viewing.Heard(e.Item.Id) && !_sessions.Sessions.Any(s => s.DeviceId != who.Device && s.UserId == who.User && s.NowPlayingItem?.Id == e.Item.Id))
            {
                if (e.SaveReason == UserDataSaveReason.PlaybackProgress)
                {
                    viewing.Plays(e.Item.Id);
                }

                PutBack(e, viewing);
                return true;
            }
            else if (e.SaveReason is not (UserDataSaveReason.PlaybackProgress or UserDataSaveReason.PlaybackFinished))
            {
                viewing.Before[e.Item.Id] = Copy(e.UserData);
            }
        }

        return false;
    }

    private void PutBack(UserDataSaveEventArgs e, Viewing viewing)
    {
        if (viewing.Before[e.Item.Id] is not { } before || _users.GetUserById(e.UserId) is not { } user)
        {
            return;
        }

        _own.Value = true;
        try
        {
            _data.SaveUserData(user, e.Item, Copy(before)!, UserDataSaveReason.UpdateUserData, CancellationToken.None);
        }
        finally
        {
            _own.Value = false;
        }
    }

    // The player sends that it started, how far it is and that it stopped each by itself, so they can come in any order.
    private sealed class Viewing(Dictionary<Guid, UserItemData?> before, IEnumerable<Guid> first)
    {
        // What it starts with, in all its versions.
        private readonly HashSet<Guid> _first = [.. first];

        // What of it plays, as far as is known here: false once it stopped. The next program can start before the last one says that it stopped.
        private readonly ConcurrentDictionary<Guid, bool> _heard = new();

        private DateTimeOffset _ended;

        public ConcurrentDictionary<Guid, UserItemData?> Before { get; } = new(before);

        public DateTimeOffset Until { get; set; }

        public void Plays(Guid item) => _heard[item] = true;

        /// <summary>Whether this played on the channel, or stopped there.</summary>
        public bool Heard(Guid item) => _heard.ContainsKey(item);

        public bool JustEnded(Guid item, DateTimeOffset now) => Heard(item) && now - _ended < TimeSpan.FromSeconds(1);

        /// <summary>Whether this is the end of what played, and not of the same film somewhere else.</summary>
        public bool Ends(Guid item, DateTimeOffset now)
        {
            // One that is left at once can stop before it is known to have started.
            if (_heard.TryUpdate(item, false, true) || (_heard.IsEmpty && _first.Contains(item)))
            {
                _heard[item] = false;
                _ended = now;
                return true;
            }

            // Its other versions are saved right after it.
            return now - _ended < TimeSpan.FromSeconds(1);
        }
    }
}
