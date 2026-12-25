using Jellyfin.Plugin.Lounge.Channels;
using Xunit;

namespace Lounge.UnitTests.Channels;

/// <summary>What airs when, with made-up titles. The choices are always the same ones, as they come from a fixed start.</summary>
public class PlannerTests
{
    private const long Minute = 60_000;
    private const long Hour = 60 * Minute;

    // A Monday, at midnight.
    private static readonly long _monday = new DateTimeOffset(2026, 1, 5, 0, 0, 0, TimeSpan.Zero).ToUnixTimeMilliseconds();

    private static Title Film(int minutes = 100, string rating = "PG-13", int year = 2000, params string[] genres) => new(Guid.NewGuid(), true, Kinds.Of(genres, [], []), year, rating, [new Part(Guid.NewGuid(), minutes * Minute, 0)]);

    private static Title Show(int episodes, int minutes = 25, params string[] genres) => new(Guid.NewGuid(), false, Kinds.Of(genres, [], []), 2000, "TV-14", [.. Enumerable.Range(0, episodes).Select(n => new Part(Guid.NewGuid(), minutes * Minute, 1 + (n / 10)))]);

    private static Channel Of(string key) => Lineup.All.Single(c => c.Key == key);

    private static Plan Fill(string key, List<Title> titles, long hours = 48, Plan? plan = null, long? now = null, Func<Guid, long, bool>? elsewhere = null)
    {
        plan ??= new Plan();
        var from = now ?? _monday;
        Planner.Extend(Of(key), titles, plan, from, from + (hours * Hour), 0, elsewhere ?? ((_, _) => false), new Random(7));
        return plan;
    }

    private static List<Title> Mixed() =>
    [
        .. Enumerable.Range(0, 60).Select(n => Film(100, "PG-13", 2000, n % 3 == 0 ? "Comedy" : n % 3 == 1 ? "Drama" : "Horror")),
        .. Enumerable.Range(0, 30).Select(n => Show(20, 25, n % 2 == 0 ? "Comedy" : "Drama"))
    ];

    [Fact]
    public void Leaves_no_gaps_and_is_already_in_the_middle_of_something()
    {
        var slots = Fill("mix", Mixed()).Slots;
        // Before the last half hour, which is where the guide starts.
        Assert.True(slots[0].Start <= _monday - (30 * Minute) && slots[^1].End >= _monday + (48 * Hour));
        Assert.All(slots.Zip(slots.Skip(1)), p => Assert.Equal(p.First.End, p.Second.Start));
        Assert.All(slots, s => Assert.True(s.End > s.Start));
    }

    [Fact]
    public void Keeps_what_has_a_place_and_goes_on_after_it()
    {
        var titles = Mixed();
        var plan = Fill("mix", titles, 24);
        var before = plan.Slots.ToList();
        Fill("mix", titles, 48, plan, _monday + (5 * Hour));
        Assert.Equal(before, plan.Slots.Take(before.Count));
        Assert.True(plan.Slots.Count > before.Count);
        Assert.Equal(before[^1].End, plan.Slots[before.Count].Start);
    }

    [Fact]
    public void Starts_again_after_the_server_was_off_for_days()
    {
        var titles = Mixed();
        var plan = Fill("mix", titles, 24);
        plan.Slots.Clear();
        var later = _monday + (300 * Hour);
        Fill("mix", titles, 24, plan, later);
        Assert.True(plan.Slots[0].Start < later && plan.Slots[0].End > later - (60 * Minute));
    }

    [Fact]
    public void Fills_only_what_is_missing_and_moves_the_rest_a_little()
    {
        var titles = Mixed();
        var plan = Fill("mix", titles, 72);
        var before = plan.Slots.ToList();
        var film = before.FindIndex(s => s.Start > _monday + (10 * Hour) && titles.Any(t => t.Film && t.Id == s.Title));
        var gone = before[film];
        List<Title> left = [.. titles.Where(t => t.Id != gone.Title)];
        var ids = left.SelectMany(t => t.Parts).Select(p => p.Id).ToHashSet();
        Planner.Mend(Of("mix"), left, plan, _monday, 0, ids.Contains);
        Assert.Equal(before.Count, plan.Slots.Count);
        Assert.Equal(before.Take(film), plan.Slots.Take(film));
        Assert.All(plan.Slots, s => Assert.Contains(s.Item, ids));
        Assert.All(plan.Slots.Zip(plan.Slots.Skip(1)), p => Assert.Equal(p.First.End, p.Second.Start));
        // Every film here is as long as the other.
        Assert.Equal(before.Skip(film + 1).Take(3), plan.Slots.Skip(film + 1).Take(3));
    }

    [Fact]
    public void Shows_the_same_episode_when_its_file_was_replaced()
    {
        List<Title> titles = [.. Enumerable.Range(0, 3).Select(_ => Show(20))];
        var plan = Fill("marathon", titles, 24);
        var at = plan.Slots.FindIndex(s => s.Start > _monday + (8 * Hour));
        var gone = plan.Slots[at];
        var other = new Part(Guid.NewGuid(), 27 * Minute, 1);
        List<Title> now = [.. titles.Select(t => t with { Parts = [.. t.Parts.Select(p => p.Id == gone.Item ? other : p)] })];
        var ids = now.SelectMany(t => t.Parts).Select(p => p.Id).ToHashSet();
        Planner.Mend(Of("marathon"), now, plan, _monday, 0, ids.Contains);
        Assert.Equal(other.Id, plan.Slots[at].Item);
        Assert.Equal(gone.Start + (27 * Minute), plan.Slots[at + 1].Start);
    }

    [Fact]
    public void Shows_the_theme_of_the_evening()
    {
        // What began just before it can go on for a while.
        var evening = Fill("mix", Mixed(), 24).Slots.Where(s => s.Start >= _monday + (19 * Hour) && s.Start < _monday + (23 * Hour)).ToList();
        Assert.NotEmpty(evening);
        Assert.All(evening, s => Assert.Equal("Comedy Night", s.Block));
    }

    [Fact]
    public void Does_not_claim_a_theme_that_the_library_has_nothing_for()
    {
        List<Title> dramas = [.. Enumerable.Range(0, 60).Select(_ => Film(100, "PG-13", 2000, "Drama"))];
        Assert.DoesNotContain(Fill("films", dramas, 24).Slots, s => s.Block is "Comedy Night" or "Late Night" or "Easy Morning");
    }

    [Fact]
    public void Keeps_films_for_adults_out_of_the_day()
    {
        List<Title> titles = [.. Enumerable.Range(0, 60).Select(n => Film(100, n % 2 == 0 ? "R" : "PG", 2000, "Comedy"))];
        var adult = titles.Where(t => t.Adult).Select(t => t.Id).ToHashSet();
        var slots = Fill("comedy", titles).Slots;
        Assert.DoesNotContain(slots, s => adult.Contains(s.Title) && DateTimeOffset.FromUnixTimeMilliseconds(s.Start).Hour is >= 6 and < 18);
        Assert.Contains(slots, s => adult.Contains(s.Title));
    }

    [Fact]
    public void Follows_the_clocks_at_home()
    {
        var plan = new Plan();
        Planner.Extend(Of("mix"), Mixed(), plan, _monday, _monday + (30 * Hour), -6 * Hour, (_, _) => false, new Random(7));
        // It is 18:00 there when it is midnight in UTC, and still Sunday.
        Assert.Equal("Sunday Cinema", plan.Slots.First(s => s.Start >= _monday + (2 * Hour)).Block);
    }

    [Fact]
    public void Shows_episodes_in_order_also_from_one_time_to_the_next()
    {
        var titles = Mixed();
        var slots = Fill("mix", titles, 400).Slots;
        foreach (var show in titles.Where(t => !t.Film))
        {
            var order = show.Parts.Select(p => p.Id).ToList();
            var aired = slots.Where(s => s.Title == show.Id).Select(s => order.IndexOf(s.Item)).ToList();
            Assert.All(aired.Zip(aired.Skip(1)), p => Assert.Equal((p.First + 1) % order.Count, p.Second));
        }
    }

    [Fact]
    public void Shows_one_series_a_day_on_Marathon()
    {
        List<Title> titles = [.. Enumerable.Range(0, 6).Select(_ => Show(20))];
        var days = Fill("marathon", titles, 96).Slots.GroupBy(s => (s.Start - (6 * Hour)) / (24 * Hour)).ToList();
        Assert.All(days, d => Assert.Single(d.Select(s => s.Title).Distinct()));
        Assert.All(days.Zip(days.Skip(1)), p => Assert.NotEqual(p.First.First().Title, p.Second.First().Title));
        Assert.Equal(titles.Single(t => t.Id == days[1].First().Title).Parts[0].Id, days[1].First().Item);
    }

    [Fact]
    public void Repeats_nothing_soon_and_avoids_what_is_on_elsewhere()
    {
        var titles = Mixed().Where(t => t.Film).ToList();
        var there = titles[0].Id;
        var slots = Fill("films", titles, 40, elsewhere: (id, _) => id == there).Slots;
        Assert.Equal(slots.Count, slots.Select(s => s.Title).Distinct().Count());
        Assert.DoesNotContain(slots, s => s.Title == there);
    }

    [Fact]
    public void Goes_on_with_very_few_titles()
    {
        List<Title> titles = [Film(100, "R"), Film(100, "R"), Film(100, "R")];
        var slots = Fill("films", titles).Slots;
        Assert.All(slots.Zip(slots.Skip(1)), p => Assert.NotEqual(p.First.Title, p.Second.Title));
        Assert.Empty(Fill("films", []).Slots);
    }

    [Theory]
    [InlineData("comedy", true, "Comedy")]
    [InlineData("comedy", false, "Comedy", "Anime")]
    [InlineData("anime", true, "Comedy", "Anime")]
    [InlineData("scifi", true, "Sci-Fi & Fantasy")]
    [InlineData("scifi", true, "Science Fiction")]
    [InlineData("action", true, "War & Politics")]
    [InlineData("crime", true, "Thriller")]
    [InlineData("documentary", true, "Documentary")]
    [InlineData("drama", false, "Documentary", "Drama")]
    [InlineData("cartoons", true, "Animation")]
    [InlineData("cartoons", false, "Animation", "Anime")]
    [InlineData("reality", true, "Talk")]
    public void Puts_titles_on_the_right_channel(string channel, bool fits, params string[] genres) => Assert.Equal(fits, Of(channel).Fits(Film(genres: genres)));

    [Theory]
    [InlineData("G", true)]
    [InlineData("TV-Y7", true)]
    [InlineData("CA-PG", true)]
    [InlineData("GB-U", true)]
    [InlineData("PG-13", false)]
    [InlineData("TV-MA", false)]
    [InlineData("", false)]
    public void Shows_only_what_is_rated_for_children_on_Family(string rating, bool fits) => Assert.Equal(fits, Of("family").Fits(Film(100, rating, 2000, "Family")));

    [Theory]
    [InlineData("R", true)]
    [InlineData("NC-17", true)]
    [InlineData("TV-MA", true)]
    [InlineData("DE-18", true)]
    [InlineData("PG-13", false)]
    [InlineData("TV-14", false)]
    public void Knows_what_is_rated_for_adults(string rating, bool adult) => Assert.Equal(adult, Ratings.Adult(rating));

    // An A is for all ages in Spain, and for adults in India. Jellyfin knows which one it is.
    [Theory]
    [InlineData("A", 0, true, false)]
    [InlineData("A", 18, false, true)]
    [InlineData("FSK-16", 16, false, true)]
    [InlineData("MA15+", 15, false, true)]
    [InlineData("GB-15", 15, false, false)]
    [InlineData("Livre", 0, true, false)]
    public void Goes_by_the_age_that_Jellyfin_knows(string rating, int age, bool young, bool adult)
    {
        var film = Film(100, rating, 2000, "Family");
        film = film with { Facts = film.Facts with { Age = age } };
        Assert.Equal((young, adult), (film.Young, film.Adult));
    }

    [Fact]
    public void Takes_Japanese_animation_for_anime()
    {
        Assert.Contains(Kinds.Anime, Kinds.Of(["Animation"], [], ["Japan"]));
        Assert.Contains(Kinds.Anime, Kinds.Of(["Animation"], ["anime"], []));
        Assert.DoesNotContain(Kinds.Anime, Kinds.Of(["Drama"], [], ["Japan"]));
    }

    [Fact]
    public void Gives_every_channel_a_name_and_a_number_of_its_own()
    {
        Assert.Equal(Lineup.All.Count, Lineup.All.Select(c => c.Key).Distinct().Count());
        Assert.Equal(Lineup.All.Select(c => c.Number).Distinct().Order(), Lineup.All.Select(c => c.Number));
    }
}
