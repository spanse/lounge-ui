namespace Jellyfin.Plugin.Lounge.Channels;

/// <summary>What a player says about what it plays.</summary>
public enum News
{
    Starts,
    GoesOn,
    Ends
}

/// <summary>
/// Knows which devices are on a channel, and what was known of each program before that. A player sends that something started, how far
/// it is and that it stopped each by itself, so they can come in any order, and a busy server can be done with one of them only after
/// the channel was left. So what counts is when each of them came in, not when it is saved.
/// </summary>
public sealed class Viewings<T>
    where T : class
{
    // How long a channel can take to start, and to go from one program to the next. After that, whatever plays is something else.
    private static readonly TimeSpan _start = TimeSpan.FromMinutes(3);
    private static readonly TimeSpan _between = TimeSpan.FromSeconds(20);

    // While paused, Jellyfin still hears from the player every few seconds. A phone that sleeps can be silent for longer.
    private static readonly TimeSpan _silent = TimeSpan.FromHours(12);

    // Jellyfin ends what it has not heard of for five minutes, and by then the channel is long over.
    private static readonly TimeSpan _vanished = TimeSpan.FromMinutes(10);

    // The latest first.
    private readonly List<Viewing> _all = [];
    private readonly Lock _lock = new();

    public bool IsEmpty
    {
        get
        {
            lock (_lock)
            {
                return _all.Count == 0;
            }
        }
    }

    /// <summary>This device joins a channel, which has these programs.</summary>
    public void Begin(Guid user, string device, Dictionary<Guid, T> before, DateTimeOffset now)
    {
        lock (_lock)
        {
            Leave(user, device, now);
            _all.Insert(0, new Viewing(user, device, before, now) { Until = now + _start });
        }
    }

    /// <summary>This device leaves its channel, if it is on one.</summary>
    public void End(Guid user, string device, DateTimeOffset now)
    {
        lock (_lock)
        {
            Leave(user, device, now);
        }
    }

    /// <summary>What is known of this was changed by something else than a channel, and that has to stay.</summary>
    public void Changed(Guid user, Guid item, T to)
    {
        lock (_lock)
        {
            foreach (var viewing in _all.Where(v => v.User == user && v.Before.ContainsKey(item)))
            {
                viewing.Before[item] = to;
            }
        }
    }

    /// <summary>What was known of this before the channel that these news are about, or null when they are not about a channel.</summary>
    /// <param name="device">Null when the server itself found that a player is gone.</param>
    /// <param name="came">When the news came in.</param>
    public T? Before(Guid user, string? device, Guid item, News news, DateTimeOffset came)
    {
        lock (_lock)
        {
            _all.RemoveAll(v => v.Until + _vanished < came);
            var here = _all.Where(v => v.User == user && (device is null || (v.Device == device && v.Until >= came)) && v.Before.ContainsKey(item)).ToList();
            if (here.Find(v => v.Joined <= came && !(v.Left <= came)) is { } on)
            {
                if (on.Left is null && device is not null)
                {
                    on.Until = came + (news == News.Ends ? _between : _silent);
                }

                return on.Before[item];
            }

            if (news == News.Starts)
            {
                // It was chosen from the library, so from now on it is no longer about the channel.
                here.ForEach(v => v.Before.Remove(item));
                return null;
            }

            // The last that is heard of a channel that was left.
            return here.Find(v => v.Left <= came)?.Before[item];
        }
    }

    private void Leave(Guid user, string device, DateTimeOffset now)
    {
        _all.RemoveAll(v => v.Until + _vanished < now);
        foreach (var viewing in _all.Where(v => v.User == user && v.Device == device && v.Left is null && v.Until >= now))
        {
            viewing.Left = now;
            viewing.Until = now + _between;
        }
    }

    private sealed class Viewing(Guid user, string device, Dictionary<Guid, T> before, DateTimeOffset joined)
    {
        public Guid User { get; } = user;

        public string Device { get; } = device;

        public Dictionary<Guid, T> Before { get; } = before;

        public DateTimeOffset Joined { get; } = joined;

        public DateTimeOffset? Left { get; set; }

        public DateTimeOffset Until { get; set; }
    }
}
