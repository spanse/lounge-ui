using System.Diagnostics;
using Jellyfin.Plugin.Lounge.Channels;
using Xunit;

namespace Lounge.UnitTests.Channels;

/// <summary>Which channels a library gets, from a handful of films to thousands.</summary>
public class DynamicTests
{
    private const long Minute = 60_000;
    private static readonly DateTimeOffset _june = new(2026, 6, 5, 0, 0, 0, TimeSpan.Zero);
    private static readonly string[] _genres = ["Comedy", "Drama", "Action", "Science Fiction", "Crime", "Horror", "Romance", "Animation", "Family", "War", "Western", "History", "Music", "Documentary"];
    private static readonly string[] _tags = ["zombie", "superhero", "time travel", "spy", "space", "high school", "revenge", "robot", "heist", "dragon", "christmas", "road trip", "small town", "gangster", "vampire", "boxing"];

    private static Title Film(string name, int year = 2000, string[]? genres = null, params string[] tags) =>
        new(Guid.NewGuid(), true, Kinds.Of(genres ?? ["Drama"], [], []), year, "PG-13", [new Part(Guid.NewGuid(), 110 * Minute, 0)]) { Facts = new Facts { Name = name, Tags = tags } };

    private static Title Series(string name, int episodes, params string[] genres) =>
        new(Guid.NewGuid(), false, Kinds.Of(genres, [], []), 2005, "TV-14", [.. Enumerable.Range(0, episodes).Select(n => new Part(Guid.NewGuid(), 40 * Minute, 1 + (n / 10)))]) { Facts = new Facts { Name = name } };

    // A made-up library, with a bit of everything.
    private static List<Title> Library(int films, int series, int seed = 5)
    {
        var random = new Random(seed);
        string Any(string[] from) => from[random.Next(from.Length)];
        var all = new List<Title>();
        for (var i = 0; i < films; i++)
        {
            all.Add(Film($"F{i}ilm Name{i}", 1950 + (int)(75 * Math.Sqrt(random.NextDouble())), [Any(_genres), Any(_genres)], Any(_tags), Any(_tags)) with
            {
                Facts = new Facts
                {
                    Name = $"F{i}ilm Name{i}",
                    Tags = [Any(_tags), Any(_tags)],
                    Stars = [$"Star {random.Next(films / 8)}", $"Star {random.Next(films / 8)}"],
                    Directors = [$"Director {random.Next(films / 5)}"],
                    Studios = [$"Studio {random.Next(30)}"],
                    Sets = random.Next(4) == 0 ? [$"World {random.Next(films / 20)} Collection"] : [],
                    Places = [random.Next(6) == 0 ? "France" : "United States of America"],
                    Score = 5 + (4 * random.NextDouble())
                }
            });
        }

        for (var i = 0; i < series; i++)
        {
            all.Add(Series($"S{i}how Name{i}", random.Next(6, 120), Any(_genres), Any(_genres)));
        }

        return all;
    }

    private static (List<(Channel Channel, List<Title> Titles)> Themed, List<(Channel Channel, List<Title> Titles)> Made) For(List<Title> library, IReadOnlyList<Shown>? before = null)
    {
        var themed = Lineup.For(library, _june);
        return (themed, Dynamic.For(library, themed, before ?? []));
    }

    private static List<Shown> Kept(List<(Channel Channel, List<Title> Titles)> made) => [.. made.Select(m => new Shown(m.Channel.Key, m.Channel.Number, m.Channel.Name, m.Channel.About))];

    [Fact]
    public void There_are_30_that_were_thought_out() => Assert.Equal(30, Lineup.All.Count);

    [Fact]
    public void A_small_library_gets_few_and_a_large_one_a_hundred()
    {
        var tiny = For(Library(6, 1));
        var small = For(Library(40, 6));
        var medium = For(Library(180, 40));
        var large = For(Library(2500, 300));
        Assert.True(tiny.Themed.Count + tiny.Made.Count <= 8);
        Assert.InRange(small.Made.Count, 3, 20);
        Assert.InRange(medium.Made.Count, 30, Dynamic.Most);
        Assert.Equal(Dynamic.Most, large.Made.Count);
        Assert.InRange(large.Themed.Count, 24, 30);
    }

    [Fact]
    public void No_two_are_the_same()
    {
        var (themed, made) = For(Library(400, 60));
        var all = themed.Concat(made).ToList();
        Assert.Equal(all.Count, all.Select(c => c.Channel.Key).Distinct().Count());
        Assert.Equal(all.Count, all.Select(c => c.Channel.Number).Distinct().Count());
        Assert.Equal(all.Count, all.Select(c => c.Channel.Name).Distinct(StringComparer.OrdinalIgnoreCase).Count());
        var mixed = made.Where(m => !m.Channel.Marathon).ToList();
        Assert.All(mixed, m => Assert.All(mixed.Where(o => o != m), o => Assert.True(Lineup.Overlap(m.Titles, o.Titles) <= 0.7)));
    }

    [Fact]
    public void They_stay_and_keep_their_numbers_when_the_library_grows()
    {
        var library = Library(180, 40);
        var before = For(library).Made;
        List<Title> grown = [.. library, .. Enumerable.Range(0, 12).Select(n => Film($"New{n} Thing{n}", 2024, ["Comedy", "Romance"], "time travel"))];
        var after = For(grown, Kept(before)).Made;
        Assert.Subset(after.Select(a => (a.Channel.Key, a.Channel.Number)).ToHashSet(), before.Select(b => (b.Channel.Key, b.Channel.Number)).ToHashSet());
    }

    [Fact]
    public void What_belongs_together_is_found_by_collections_and_by_names()
    {
        List<Title> library = [
            .. Library(60, 10),
            Series("Star Trek: Picard", 30, "Drama"), Series("Star Trek: Deep Space Nine", 170, "Drama"), Film("Star Trek Beyond"),
            Film("Spider-Man: Homecoming"), Film("Spider-Man: Far From Home"), Film("Spider-Man: Into the Spider-Verse"), Film("Spider-Man: No Way Home"), Series("The Spectacular Spider-Man", 26, "Animation"),
            .. Enumerable.Range(0, 6).Select(n => Film($"Agent {(char)('A' + n)}{n}") is var f ? f with { Facts = f.Facts with { Sets = ["James Bond Collection"] } } : f),
            Film("Mission: Impossible"), Film("Mission: Impossible II"), Film("Mission: Impossible III"), Film("Mission: Impossible - Fallout"), Film("Mission: Impossible – Rogue Nation"),
            Film("The Man"), Film("The Mask"), Film("The Majestic"), Film("The Machinist"), Film("The Maid")];
        var made = For(library).Made;
        Assert.Equal(3, made.Single(m => m.Channel.Name == "Star Trek").Titles.Count);
        Assert.Equal(5, made.Single(m => m.Channel.Name == "Spider-Man").Titles.Count);
        Assert.Equal(6, made.Single(m => m.Channel.Name == "James Bond").Titles.Count);
        Assert.Equal(5, made.Single(m => m.Channel.Name == "Mission: Impossible").Titles.Count);
        Assert.DoesNotContain(made, m => m.Channel.Name == "Mission");
        Assert.DoesNotContain(made, m => m.Channel.Name.StartsWith("The Ma", StringComparison.Ordinal));
    }

    [Fact]
    public void An_actor_who_is_only_in_one_set_has_no_channel_of_their_own()
    {
        Title Of(string name, string star, bool set) => Film(name) is var f ? f with { Facts = f.Facts with { Stars = [star], Sets = set ? ["Spy Collection"] : [] } } : f;
        List<Title> library = [.. Library(80, 0), .. Enumerable.Range(0, 9).Select(n => Of($"One{n} Two{n}", "Set Only", true)), .. Enumerable.Range(0, 30).Select(n => Of($"Three{n} Four{n}", "All Over", false))];
        var made = For(library).Made;
        Assert.Contains("All Over", made.Select(m => m.Channel.Name));
        Assert.DoesNotContain("Set Only", made.Select(m => m.Channel.Name));
    }

    [Fact]
    public void Holidays_are_only_on_in_their_season()
    {
        List<Title> library = [.. Enumerable.Range(0, 8).Select(n => Film($"Snow{n} Day{n}", 2000, ["Family"], "christmas"))];
        Assert.DoesNotContain(Lineup.For(library, _june), c => c.Channel.Key == "holidays");
        Assert.Contains(Lineup.For(library, _june.AddMonths(6)), c => c.Channel.Key == "holidays");
    }

    [Theory]
    [InlineData("spies", true, "secret agent")]
    [InlineData("spies", false, "crispy")]
    [InlineData("space", true, "outer space")]
    [InlineData("heroes", true, "superhero")]
    [InlineData("creatures", true, "zombie apocalypse")]
    public void Themes_look_for_whole_words(string channel, bool fits, string tag) => Assert.Equal(fits, Lineup.All.Single(c => c.Key == channel).Fits(Film("Name", 2000, null, tag)));

    [Fact]
    public void A_hundred_channels_are_planned_quickly()
    {
        var library = Library(2500, 300);
        var (themed, made) = For(library);
        var clock = Stopwatch.StartNew();
        foreach (var (channel, titles) in themed.Concat(made))
        {
            Planner.Extend(channel, titles, new Plan(), 0, 16 * 24 * 60 * Minute, 0, (_, _) => false, new Random(1));
        }

        Assert.True(clock.Elapsed < TimeSpan.FromSeconds(20), clock.Elapsed.ToString());
    }
}
