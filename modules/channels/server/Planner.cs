namespace Jellyfin.Plugin.Lounge.Channels;

/// <summary>One program on a channel. Times are in milliseconds since 1970.</summary>
public sealed record Slot(long Start, long End, Guid Item, Guid Title, string? Block);

/// <summary>What is on one channel, and what it needs to remember to go on from there.</summary>
public sealed class Plan
{
    public List<Slot> Slots { get; set; } = [];

    /// <summary>Gets or sets the last episode of each series that was given a place, so that the next one follows it.</summary>
    public Dictionary<Guid, Guid> Reached { get; set; } = [];

    /// <summary>Gets or sets when each title was last on.</summary>
    public Dictionary<Guid, long> Aired { get; set; } = [];
}

/// <summary>Fills a channel, one program after the other and without gaps. What already has a place keeps it.</summary>
public static class Planner
{
    private const long Minute = 60_000;
    private const long Hour = 60 * Minute;
    private const long Day = 24 * Hour;

    /// <summary>Adds programs until the channel has enough.</summary>
    /// <param name="channel">The channel.</param>
    /// <param name="titles">What it can show.</param>
    /// <param name="plan">What is on it so far.</param>
    /// <param name="now">The time now.</param>
    /// <param name="until">How far to go.</param>
    /// <param name="offset">How far the clocks at home are ahead of UTC, in milliseconds.</param>
    /// <param name="elsewhere">Whether another channel shows a title at that moment.</param>
    /// <param name="random">Where the choices come from.</param>
    public static void Extend(Channel channel, IReadOnlyList<Title> titles, Plan plan, long now, long until, long offset, Func<Guid, long, bool> elsewhere, Random random)
    {
        if (titles.Count == 0)
        {
            return;
        }

        // A new channel is already in the middle of something. The guide starts at the last half hour, so it goes back further than that.
        var at = plan.Slots.Count > 0 && plan.Slots[^1].End > now - Hour ? plan.Slots[^1].End : now - (random.Next(35, 60) * Minute);
        var known = titles.ToDictionary(t => t.Id);
        while (at < until)
        {
            var home = DateTimeOffset.FromUnixTimeMilliseconds(at + offset);
            var mood = channel.At(home.DayOfWeek, home.Hour);
            Title title;
            string? block;
            if (channel.Marathon)
            {
                var last = plan.Slots.Count > 0 ? plan.Slots[^1] : null;
                title = last is not null && DayOf(last.Start + offset) == DayOf(at + offset) && known.TryGetValue(last.Title, out var same) ? same : Choose(titles, plan, at, mood, elsewhere, random).Title;
                block = mood.Name;
            }
            else
            {
                (title, block) = Choose(titles, plan, at, mood, elsewhere, random);
            }

            var begun = at;
            foreach (var part in Next(title, plan, channel.Marathon, random))
            {
                plan.Slots.Add(new Slot(at, at + part.Milliseconds, part.Id, title.Id, block));
                plan.Reached[title.Id] = part.Id;
                at += part.Milliseconds;
            }

            plan.Aired[title.Id] = begun;
        }
    }

    /// <summary>
    /// Puts something else in the place of what is no longer in the library. A series goes on with its next episode, which is also the same one
    /// again when its file was only replaced. Otherwise it is what comes closest in length. What follows keeps its order, and moves by the difference.
    /// </summary>
    public static void Mend(Channel channel, IReadOnlyList<Title> titles, Plan plan, long now, long offset, Func<Guid, bool> there)
    {
        if (titles.Count == 0 || plan.Slots.All(s => s.End <= now || there(s.Item)))
        {
            return;
        }

        var known = titles.ToDictionary(t => t.Id);
        var last = new Dictionary<Guid, Guid>();
        var moved = 0L;
        for (var i = 0; i < plan.Slots.Count; i++)
        {
            var slot = plan.Slots[i];
            if (slot.End > now)
            {
                slot = slot with { Start = slot.Start + moved, End = slot.End + moved };
                if (!there(slot.Item))
                {
                    var (title, part) = Instead(slot);
                    moved += part.Milliseconds - (slot.End - slot.Start);
                    slot = new Slot(slot.Start, slot.Start + part.Milliseconds, part.Id, title.Id, title.Id == slot.Title ? slot.Block : null);
                }

                plan.Slots[i] = slot;
            }

            last[slot.Title] = slot.Item;
        }

        foreach (var (title, item) in last.Where(l => there(l.Value)))
        {
            plan.Reached[title] = item;
        }

        (Title Title, Part Part) Instead(Slot slot)
        {
            var length = slot.End - slot.Start;
            if (known.TryGetValue(slot.Title, out var same))
            {
                var at = last.TryGetValue(same.Id, out var before) ? same.Parts.ToList().FindIndex(p => p.Id == before) : -1;
                return (same, at >= 0 ? same.Parts[(at + 1) % same.Parts.Count] : same.Parts.MinBy(p => Math.Abs(p.Milliseconds - length))!);
            }

            var home = DateTimeOffset.FromUnixTimeMilliseconds(slot.Start + offset);
            var mild = titles.Where(t => !t.Adult).ToList();
            return (channel.At(home.DayOfWeek, home.Hour).Mild && mild.Count > 0 ? mild : titles).SelectMany(t => t.Parts, (t, p) => (Title: t, Part: p)).MinBy(x => Math.Abs(x.Part.Milliseconds - length));
        }
    }

    // A day on television starts at six in the morning.
    private static long DayOf(long home) => (home - (6 * Hour)) / Day;

    private static (Title Title, string? Block) Choose(IReadOnlyList<Title> titles, Plan plan, long at, Mood mood, Func<Guid, long, bool> elsewhere, Random random)
    {
        // Nothing comes back soon, unless there is too little to choose from.
        var half = titles.Sum(t => t.Milliseconds) / 2;
        bool Rested(Title t) => !plan.Aired.TryGetValue(t.Id, out var last) || at - last > Math.Min(t.Film ? 7 * Day : 20 * Hour, half);
        bool Fits(Title t) => mood.Fits is null || mood.Fits(t);
        bool Mild(Title t) => !mood.Mild || !t.Adult;

        var fresh = titles.Where(Rested).ToList();
        var fitting = fresh.Where(t => Fits(t) && Mild(t)).ToList();
        var best = fitting.Where(t => !elsewhere(t.Id, at)).ToList();
        if (best.Count > 0 || fitting.Count > 0)
        {
            return (Draw(best.Count > 0 ? best : fitting, mood, random), mood.Name);
        }

        // The theme has run out. What is for adults stays out for as long as there is anything else.
        var any = fresh.Where(Mild).ToList();
        if (any.Count > 0)
        {
            return (Draw(any, mood, random), null);
        }

        var mild = titles.Where(Mild).ToList();
        return ((mild.Count > 0 ? mild : titles).MinBy(t => plan.Aired.GetValueOrDefault(t.Id))!, null);
    }

    private static Title Draw(List<Title> from, Mood mood, Random random)
    {
        var film = random.NextDouble() < mood.Films;
        var kind = from.Where(t => t.Film == film).ToList();
        var some = kind.Count > 0 ? kind : from;
        return some[random.Next(some.Count)];
    }

    // The film, or about an hour of episodes: the ones after those that were on last. A series starts with one of its seasons.
    private static IEnumerable<Part> Next(Title title, Plan plan, bool one, Random random)
    {
        if (title.Film)
        {
            return title.Parts;
        }

        var parts = title.Parts;
        var from = 0;
        if (plan.Reached.TryGetValue(title.Id, out var last))
        {
            for (var i = 0; i < parts.Count; i++)
            {
                if (parts[i].Id == last)
                {
                    from = (i + 1) % parts.Count;
                    break;
                }
            }
        }
        else if (!one)
        {
            var seasons = parts.Select(p => p.Season).Distinct().ToList();
            var season = seasons[random.Next(seasons.Count)];
            from = parts.TakeWhile(p => p.Season != season).Count();
        }

        var block = new List<Part> { parts[from] };
        for (var length = parts[from].Milliseconds; !one && block.Count < Math.Min(4, parts.Count) && length + parts[(from + block.Count) % parts.Count].Milliseconds <= 65 * Minute;)
        {
            var next = parts[(from + block.Count) % parts.Count];
            block.Add(next);
            length += next.Milliseconds;
        }

        return block;
    }
}
