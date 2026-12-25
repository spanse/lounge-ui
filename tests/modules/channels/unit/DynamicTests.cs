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
        return (themed, Dynamic.For(library, themed, before ?? [], _june.Year));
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
        Assert.InRange(large.Made.Count, 50, Dynamic.Most);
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

    private static Title With(Title title, Func<Facts, Facts> what) => title with { Facts = what(title.Facts) };

    [Fact]
    public void None_is_about_one_series_one_row_of_films_or_one_actor()
    {
        List<Title> library = [
            .. Library(120, 10),
            Series("Endless", 900, "Drama"),
            .. Enumerable.Range(0, 20).Select(n => With(Film($"Agent {(char)('A' + n)}{n}", 1965 + n, ["Action"], "london"), f => f with { Sets = ["James Bond Collection"], Stars = ["Sean Connery"] })),
            .. Enumerable.Range(0, 20).Select(n => With(Film($"Dusty {(char)('A' + n)}{n}", 1965, ["Western"], "outlaw"), f => f with { Stars = ["Clint Eastwood"], Directors = ["Sergio Leone"] }))];
        var made = For(library).Made;
        Assert.NotEmpty(made);
        Assert.DoesNotContain(made, m => m.Channel.Name.Contains("Bond", StringComparison.Ordinal) || m.Channel.Name.Contains("Eastwood", StringComparison.Ordinal) || m.Channel.Name.Contains("Endless", StringComparison.Ordinal));
        Assert.All(made, m => Assert.True(m.Titles.Count >= 4));
        Assert.All(made, m => Assert.InRange(m.Titles.Count(t => t.Facts.Sets.Contains("James Bond Collection")), 0, Math.Max(2, m.Titles.Count * 0.34)));
        Assert.All(made, m => Assert.InRange(m.Titles.Count(t => t.Facts.Stars.Contains("Clint Eastwood")), 0, Math.Max(2, m.Titles.Count / 2.0)));
    }

    [Theory]
    [InlineData(true, "Jim Carrey", "Robin Williams", "Bill Murray")]
    [InlineData(false, "Jim Carrey", "Robin Williams")]
    [InlineData(false, "Jim Carrey")]
    public void Actors_are_only_there_as_a_group(bool there, params string[] who)
    {
        List<Title> library = [.. Library(80, 0), .. Enumerable.Range(0, 12).Select(n => With(Film($"Joke{n} Number{n}", 1995), f => f with { Stars = [who[n % who.Length]] }))];
        Assert.Equal(there, For(library).Made.Exists(m => m.Channel.Name == "Comedy Legends"));
    }

    [Fact]
    public void Films_that_America_had_a_part_in_are_not_from_elsewhere()
    {
        List<Title> library = [
            .. Library(80, 0),
            .. Enumerable.Range(0, 8).Select(n => With(Film($"Rue{n} Nord{n}"), f => f with { Places = [n % 2 == 0 ? "France" : "Germany"] })),
            .. Enumerable.Range(0, 20).Select(n => With(Film($"Kaze{n} Umi{n}"), f => f with { Places = ["Japan"] })),
            .. Enumerable.Range(0, 8).Select(n => With(Film($"Big{n} Studio{n}"), f => f with { Places = ["Germany", "United States of America"] }))];
        var europe = For(library).Made.Single(m => m.Channel.Name == "European Tour").Titles;
        Assert.DoesNotContain(europe, t => t.Facts.Places.Count > 1);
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
