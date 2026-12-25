using System.Runtime.InteropServices;
using System.Text.Json;
using Jellyfin.Data.Enums;
using Jellyfin.Database.Implementations.Entities;
using MediaBrowser.Common.Configuration;
using MediaBrowser.Controller.Dto;
using MediaBrowser.Controller.Entities;
using MediaBrowser.Controller.Entities.Movies;
using MediaBrowser.Controller.Entities.TV;
using MediaBrowser.Controller.Library;
using MediaBrowser.Model.Entities;
using MediaBrowser.Model.Globalization;
using Microsoft.Extensions.Logging;

namespace Jellyfin.Plugin.Lounge.Channels;

/// <summary>What the schedule file holds.</summary>
public sealed class Schedule
{
    /// <summary>Gets or sets how far the administrator's clock is ahead of UTC, in minutes. A server in a container often has no time zone.</summary>
    public int? Offset { get; set; }

    /// <summary>Gets or sets the channels there are, in the order of the guide.</summary>
    public List<Shown> Channels { get; set; } = [];

    public Dictionary<string, Plan> Plans { get; set; } = [];
}

/// <summary>What Play needs to join a channel.</summary>
/// <param name="Ids">What is on now, and what follows it.</param>
/// <param name="At">How far in it is, in Jellyfin's ticks.</param>
/// <param name="Tracks">The audio and subtitles for each of them.</param>
public sealed record Joining(IReadOnlyList<Guid> Ids, long At, IReadOnlyList<Picked> Tracks);

/// <summary>Makes the channels from the library, and keeps their schedule in a file, so that everyone sees the same one also after a restart.</summary>
public sealed class ChannelsService : IDisposable
{
    private const long Hour = 3_600_000;

    // The page shows a day ahead.
    private const long Shown = 24 * Hour;
    private const long Ahead = 16 * 24 * Hour;

    // What is over is kept for a while, for someone who looks back.
    private const long Behind = 3 * Hour;

    // Less than this is a clip. More is most often a whole disc in one file.
    private static readonly long _shortest = TimeSpan.FromMinutes(2).Ticks;
    private static readonly long _longest = TimeSpan.FromHours(5).Ticks;

    private readonly ILibraryManager _library;
    private readonly IMediaSourceManager _media;
    private readonly ILocalizationManager _languages;
    private readonly ILogger<ChannelsService> _logger;
    private readonly string _file;
    private readonly SemaphoreSlim _busy = new(1);
    private Schedule? _schedule;

    public ChannelsService(ILibraryManager library, IMediaSourceManager media, ILocalizationManager languages, IApplicationPaths paths, ILogger<ChannelsService> logger)
    {
        _library = library;
        _media = media;
        _languages = languages;
        _logger = logger;
        _file = Path.Combine(paths.DataPath, "lounge-channels", "schedule.json");
    }

    private static long Now => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();

    public void Dispose() => _busy.Dispose();

    /// <summary>What is on for this account, from now to a day ahead. What it may not see is there without a name, as the time still passes.</summary>
    /// <param name="user">The account.</param>
    /// <param name="offset">How far its clock is ahead of UTC, in minutes.</param>
    /// <param name="stop">Ends the wait.</param>
    public async Task<object> Guide(User user, int offset, CancellationToken stop)
    {
        var schedule = await Current(offset, user.Permissions.Any(p => p is { Kind: Database.Implementations.Enums.PermissionKind.IsAdministrator, Value: true }), stop).ConfigureAwait(false);
        var now = Now;
        var seen = new Dictionary<Guid, BaseItem?>();
        var channels = new List<object>();
        foreach (var channel in schedule.Channels)
        {
            var slots = schedule.Plans[channel.Key].Slots.Where(s => s.End > now - Hour && s.Start < now + Shown).ToList();
            var programs = slots.Select(s => Program(s, Seen(s.Item, user, seen))).ToList();

            // Mostly blanks is no use to anyone, and says what the account is kept from.
            if (slots.Count == 0 || slots.Count(s => seen[s.Item] is null) * 2 > slots.Count)
            {
                continue;
            }

            channels.Add(new { channel.Key, channel.Number, channel.Name, channel.About, Programs = programs });
        }

        return new { Now = now, Scanning = _library.IsScanRunning, Channels = channels };
    }

    /// <summary>What to play to join a channel now, or null when this account cannot watch what is on.</summary>
    public async Task<Joining?> Join(string key, User user, CancellationToken stop)
    {
        var schedule = await Current(null, false, stop).ConfigureAwait(false);
        if (!schedule.Plans.TryGetValue(key, out var plan))
        {
            return null;
        }

        // With a few seconds left, the player would only just start before it has to go on.
        var now = Now;
        var left = plan.Slots.SkipWhile(s => s.End < now + 15_000).ToList();
        var seen = new Dictionary<Guid, BaseItem?>();
        var ids = left.Take(16).TakeWhile(s => Seen(s.Item, user, seen) is not null).Select(s => s.Item).ToList();
        if (ids.Count == 0)
        {
            return null;
        }

        // What the account chose in Jellyfin's settings. Some of those choices are not a language.
        var language = user.AudioLanguagePreference is { Length: > 0 } chosen && Language(chosen) is not null ? chosen : Channels.Tracks.Usual;
        var tracks = ids.Select(id => Channels.Tracks.Choose(_media.GetMediaStreams(id), language, Same)).ToList();
        return new Joining(ids, Math.Max(0, now - left[0].Start) * TimeSpan.TicksPerMillisecond, tracks);
    }

    // Such as eng for both en and en-US.
    private string? Language(string code) => (_languages.FindLanguageInfo(code) ?? _languages.FindLanguageInfo(code.Split('-', '_')[0]))?.ThreeLetterISOLanguageName;

    private bool Same(string one, string other) => string.Equals(one, other, StringComparison.OrdinalIgnoreCase) || (Language(one) is { } a && a == Language(other));

    /// <summary>Whether the guide shows it.</summary>
    public bool Airs(Guid item)
    {
        var now = Now;
        return _schedule?.Plans.Values.Any(p => p.Slots.Any(s => s.Item == item && s.End > now - Hour && s.Start < now + Shown)) == true;
    }

    private static object Program(Slot slot, BaseItem? item) => item switch
    {
        null => new { slot.Start, slot.End },
        Episode e => new { slot.Start, slot.End, slot.Item, slot.Title, slot.Block, e.Name, Series = e.SeriesName, Season = e.ParentIndexNumber, Number = e.IndexNumber, Year = e.ProductionYear, Rating = e.OfficialRating },
        _ => new { slot.Start, slot.End, slot.Item, slot.Title, slot.Block, item.Name, Year = item.ProductionYear, Rating = item.OfficialRating }
    };

    private BaseItem? Seen(Guid id, User user, Dictionary<Guid, BaseItem?> seen)
    {
        if (!seen.TryGetValue(id, out var item))
        {
            item = _library.GetItemById(id);
            seen[id] = item = item is not null && item.IsVisibleStandalone(user) ? item : null;
        }

        return item;
    }

    /// <summary>Plans two weeks ahead, and two days more, so that a day on which this cannot run is not noticed.</summary>
    public async Task Fill(CancellationToken stop)
    {
        await _busy.WaitAsync(stop).ConfigureAwait(false);
        try
        {
            _schedule ??= Read();
            if (_library.IsScanRunning)
            {
                _logger.LogInformation("The library is being scanned, so Lounge plans the TV channels the next time.");
            }
            else if (_schedule.Offset is null && TimeZoneInfo.Local.BaseUtcOffset == TimeSpan.Zero)
            {
                // Evenings would be at the wrong time for two weeks.
                _logger.LogInformation("Lounge plans the TV channels once someone has opened them, as this server does not know its time zone.");
            }
            else
            {
                await Extend(stop).ConfigureAwait(false);
            }
        }
        finally
        {
            _busy.Release();
        }
    }

    // The schedule with at least a day ahead in it. That is only made here when the daily task has not done so.
    private async Task<Schedule> Current(int? offset, bool administrator, CancellationToken stop)
    {
        // Nobody has to wait for the task while there is enough.
        if (_schedule is { } ready && !Short(ready, Now))
        {
            ready.Offset = administrator ? offset : ready.Offset ?? offset;
            return ready;
        }

        await _busy.WaitAsync(stop).ConfigureAwait(false);
        try
        {
            _schedule ??= Read();
            _schedule.Offset = administrator ? offset : _schedule.Offset ?? offset;

            // A library that is being scanned can look empty.
            if (!_library.IsScanRunning && Short(_schedule, Now))
            {
                await Extend(stop).ConfigureAwait(false);
            }

            return _schedule;
        }
        finally
        {
            _busy.Release();
        }
    }

    private async Task Extend(CancellationToken stop)
    {
        // Those who read the last one meanwhile are not disturbed.
        var old = _schedule!;
        _schedule = await Task.Run(() => Extend(old, Now), stop).ConfigureAwait(false);
        Write(_schedule);
    }

    private bool Short(Schedule schedule, long now) =>
        schedule.Channels.Count == 0 || schedule.Plans.Values.Any(p => p.Slots.Count == 0 || p.Slots[^1].End < now + Shown || p.Slots.Any(s => s.End > now && s.Start < now + Shown && _library.GetItemById(s.Item) is null));

    private Schedule Extend(Schedule old, long now)
    {
        var titles = Titles();
        var all = titles.SelectMany(t => t.Parts).Select(p => p.Id).ToHashSet();
        var next = new Schedule { Offset = old.Offset };
        var offset = (old.Offset ?? (int)TimeZoneInfo.Local.GetUtcOffset(DateTimeOffset.FromUnixTimeMilliseconds(now)).TotalMinutes) * 60_000L;
        var plans = new List<(Channel Channel, List<Title> Titles, Plan Plan)>();
        var themed = Lineup.For(titles, DateTimeOffset.FromUnixTimeMilliseconds(now + offset));
        foreach (var (channel, fitting) in themed.Concat(Dynamic.For(titles, themed, old.Channels, DateTimeOffset.FromUnixTimeMilliseconds(now + offset).Year)))
        {
            var was = old.Plans.GetValueOrDefault(channel.Key) ?? new Plan();
            var plan = new Plan
            {
                Slots = was.Slots.Where(s => s.End > now - Behind).ToList(),
                Reached = new(was.Reached),
                Aired = was.Aired.Where(a => a.Value > now - (30 * 24 * Hour)).ToDictionary(a => a.Key, a => a.Value)
            };
            Planner.Mend(channel, fitting, plan, now, offset, all.Contains);
            next.Plans[channel.Key] = plan;
            next.Channels.Add(new Shown(channel.Key, channel.Number, channel.Name, channel.About));
            plans.Add((channel, fitting, plan));
        }

        next.Channels.Sort((a, b) => a.Number.CompareTo(b.Number));

        // When each title is on, on any channel. One that shows a single series has it on all day, and would keep it off the others.
        var on = new Dictionary<Guid, List<Slot>>();
        void Note(IEnumerable<Slot> slots)
        {
            foreach (var slot in slots)
            {
                (CollectionsMarshal.GetValueRefOrAddDefault(on, slot.Title, out _) ??= []).Add(slot);
            }
        }

        plans.Where(p => !p.Channel.Marathon).ToList().ForEach(p => Note(p.Plan.Slots));
        foreach (var (channel, fitting, plan) in plans)
        {
            // What this channel had is over by the time that anything new starts on it.
            var had = plan.Slots.Count;
            Planner.Extend(channel, fitting, plan, now, now + Ahead, offset, (id, at) => on.TryGetValue(id, out var slots) && slots.Exists(s => s.Start <= at && s.End > at), Random.Shared);
            Note(channel.Marathon ? [] : plan.Slots.Skip(had));
        }

        _logger.LogInformation("Lounge planned {Themed} themed TV channels and {Dynamic} made for this library of {Titles} titles, in {Time} ms: {Names}", themed.Count, plans.Count - themed.Count, titles.Count, Now - now, string.Join(", ", next.Channels.Select(c => c.Number + " " + c.Name)));

        // What the channels have to do without, and genres that no channel but one of their own is made for.
        var unknown = titles.SelectMany(t => t.Facts.Genres.Where(g => !Kinds.Knows(g))).GroupBy(g => g, StringComparer.OrdinalIgnoreCase).OrderByDescending(g => g.Count()).Take(10).Select(g => g.Key + " " + g.Count());
        _logger.LogInformation("Of these, {Genres} have no genre, {Tags} no tags, {Ratings} no parental rating and {Places} no country. Genres that belong to no kind: {Unknown}", titles.Count(t => t.Facts.Genres.Count == 0), titles.Count(t => t.Facts.Tags.Count == 0), titles.Count(t => t.Rating.Length == 0), titles.Count(t => t.Facts.Places.Count == 0), string.Join(", ", unknown.DefaultIfEmpty("none")));
        return next;
    }

    /// <summary>Every film and series that can be on a channel.</summary>
    private List<Title> Titles()
    {
        IReadOnlyList<BaseItem> Every(BaseItemKind kind) => _library.GetItemList(new InternalItemsQuery { IncludeItemTypes = [kind], Recursive = true, IsVirtualItem = false, DtoOptions = new DtoOptions(false) });

        var episodes = Every(BaseItemKind.Episode).OfType<Episode>().Where(e => Airs(e) && e.ParentIndexNumber is not 0).ToLookup(e => e.SeriesId);
        var sets = Every(BaseItemKind.BoxSet).OfType<BoxSet>().SelectMany(b => b.LinkedChildren.Where(c => c.ItemId is not null), (b, c) => (Id: c.ItemId!.Value, b.Name)).ToLookup(x => x.Id, x => x.Name);
        var titles = Every(BaseItemKind.Movie).OfType<Movie>().Where(Airs).Select(f => Make(f, true, [new Part(f.Id, Length(f), 0)], sets[f.Id])).ToList();
        foreach (var series in Every(BaseItemKind.Series))
        {
            var parts = episodes[series.Id].OrderBy(e => e.ParentIndexNumber ?? int.MaxValue).ThenBy(e => e.IndexNumber ?? int.MaxValue).ThenBy(e => e.Name, StringComparer.Ordinal).Select(e => new Part(e.Id, Length(e), e.ParentIndexNumber ?? 0)).ToList();
            if (parts.Count > 0)
            {
                titles.Add(Make(series, false, parts, sets[series.Id]));
            }
        }

        return titles;
    }

    private static long Length(BaseItem item) => item.RunTimeTicks!.Value / TimeSpan.TicksPerMillisecond;

    // Discs and other versions of the same film are left out: a disc cannot be joined halfway.
    private static bool Airs(Video video) => video.RunTimeTicks is { } ticks && ticks >= _shortest && ticks <= _longest && video is { IsVirtualItem: false, IsPlaceHolder: false, VideoType: VideoType.VideoFile, PrimaryVersionId: null };

    private Title Make(BaseItem item, bool film, List<Part> parts, IEnumerable<string> sets)
    {
        // Only films have channels for who is in them. In a series that would be the series again.
        var people = film ? _library.GetPeople(item) : [];
        return new(item.Id, film, Kinds.Of(item.Genres, item.Tags, item.ProductionLocations), item.ProductionYear ?? 0, item.OfficialRating ?? string.Empty, parts)
        {
            Facts = new Facts
            {
                Name = item.Name ?? string.Empty,
                Tags = item.Tags,
                Genres = item.Genres,
                Studios = item.Studios,
                Stars = people.Where(p => p.Type == PersonKind.Actor).Take(4).Select(p => p.Name).ToList(),
                Directors = people.Where(p => p.Type == PersonKind.Director).Select(p => p.Name).ToList(),
                Sets = (item is Movie { CollectionName: { Length: > 0 } name } ? sets.Append(name) : sets).ToList(),
                Places = item.ProductionLocations,
                Age = item.InheritedParentalRatingValue,
                Score = item.CommunityRating ?? 0
            }
        };
    }

    private Schedule Read()
    {
        try
        {
            if (File.Exists(_file) && JsonSerializer.Deserialize<Schedule>(File.ReadAllText(_file)) is { } kept)
            {
                return kept;
            }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException)
        {
            _logger.LogWarning(e, "Lounge could not read the schedule of the TV channels, and makes a new one.");
        }

        return new Schedule();
    }

    private void Write(Schedule schedule)
    {
        try
        {
            // Written beside the old file first, so that a power cut never leaves half a file.
            Directory.CreateDirectory(Path.GetDirectoryName(_file)!);
            File.WriteAllText(_file + ".new", JsonSerializer.Serialize(schedule));
            File.Move(_file + ".new", _file, true);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            _logger.LogWarning(e, "Lounge could not save the schedule of the TV channels. It will be another one after a restart.");
        }
    }
}
