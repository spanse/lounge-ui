using Jellyfin.Database.Implementations.Entities;
using MediaBrowser.Controller.Entities;
using MediaBrowser.Controller.Library;
using MediaBrowser.Model.Entities;

namespace Jellyfin.Plugin.Lounge.Channels;

/// <summary>
/// Keeps what is seen on a channel out of what has been watched. Joining a film at its end would otherwise mark it as watched, and
/// leaving one would put it under Continue watching. Whenever Jellyfin saves how far a channel has come, what was there before is put back.
/// </summary>
public sealed class Tuned : IDisposable
{
    private readonly IUserDataManager _data;
    private readonly IUserManager _users;
    private readonly ILibraryManager _library;
    private readonly Viewings<UserItemData> _viewings = new();
    private readonly AsyncLocal<bool> _own = new();

    public Tuned(IUserDataManager data, IUserManager users, ILibraryManager library)
    {
        _data = data;
        _users = users;
        _library = library;
        data.UserDataSaved += OnSaved;
    }

    public void Dispose() => _data.UserDataSaved -= OnSaved;

    /// <summary>From now on, what this device plays of these is a channel.</summary>
    public void Begin(User user, string device, IEnumerable<BaseItem> items)
    {
        // Jellyfin can keep the other versions of a film up to date with the one that plays.
        var all = items.SelectMany<BaseItem, BaseItem>(i => i is Video v ? v.GetAllVersions().Append(v) : [i]).DistinctBy(i => i.Id);
        _viewings.Begin(user.Id, device, all.ToDictionary(i => i.Id, i => Copy(_data.GetUserData(user, i))), DateTimeOffset.UtcNow);
    }

    /// <summary>What this device plays next is not this channel. That it stopped can still be on its way here.</summary>
    public void End(Guid user, string device) => _viewings.End(user, device, DateTimeOffset.UtcNow);

    private static UserItemData Copy(UserItemData? of) => of is null ? new UserItemData { Key = string.Empty } : new UserItemData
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

        var news = e.SaveReason switch
        {
            UserDataSaveReason.PlaybackStart => News.Starts,
            UserDataSaveReason.PlaybackFinished => News.Ends,
            _ => News.GoesOn
        };
        var report = Reports.Current;
        // Without a player, it was done on purpose, such as marking it as a favourite. A player that vanished is ended by the server itself.
        var before = report is null && news != News.Ends ? null : _viewings.Before(e.UserId, report?.Device, e.Item.Id, news, report?.Came ?? DateTimeOffset.UtcNow);
        if (before is null)
        {
            // It counts, so it also has to stay when the same film stops on a channel elsewhere.
            _viewings.Changed(e.UserId, e.Item.Id, Copy(e.UserData));
        }
        else if (_users.GetUserById(e.UserId) is { } user)
        {
            _own.Value = true;
            try
            {
                _data.SaveUserData(user, e.Item, Copy(before), UserDataSaveReason.UpdateUserData, CancellationToken.None);

                // While the library is scanned, Jellyfin can have read the film anew just now. Each of the two remembers what was watched by itself.
                if (_library.GetItemById(e.Item.Id) is { } now && !ReferenceEquals(now, e.Item))
                {
                    _data.SaveUserData(user, now, Copy(before), UserDataSaveReason.UpdateUserData, CancellationToken.None);
                }
            }
            finally
            {
                _own.Value = false;
            }
        }
    }
}
