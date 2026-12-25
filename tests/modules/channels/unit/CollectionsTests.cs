using System.Diagnostics;
using Jellyfin.Plugin.Lounge.Channels;
using Xunit;
using Xunit.Abstractions;

namespace Lounge.UnitTests.Channels;

/// <summary>The channels of collections that have little in common: only anime, only for children, only old films, in another language, or with nothing known of them.</summary>
public class CollectionsTests(ITestOutputHelper output)
{
    private const long Minute = 60_000;
    private static readonly DateTimeOffset _june = new(2026, 6, 5, 0, 0, 0, TimeSpan.Zero);

    /// <summary>What a collection is like. Each title takes some of every list by chance.</summary>
    private sealed record Style(int Films, int Shows, int From, int Until)
    {
        public string[] Genres { get; init; } = [];

        public string[] Tags { get; init; } = [];

        public string[] Places { get; init; } = [];

        public string[] Ratings { get; init; } = [string.Empty];

        public string[] Studios { get; init; } = [];

        public int Episodes { get; init; } = 24;

        public int Length { get; init; } = 45;

        public bool People { get; init; } = true;
    }

    private static readonly string[] _usual = ["Action", "Adventure", "Comedy", "Drama", "Crime", "Thriller", "Horror", "Science Fiction", "Fantasy", "Romance", "Family", "Animation", "Mystery", "War", "Western", "History", "Music"];

    private static readonly string[] _keywords =
    [
        "aftercreditsstinger", "duringcreditsstinger", "based on novel or book", "based on true story", "based on comic", "based on video game", "superhero", "secret agent", "spy", "heist", "prison", "revenge", "murder",
        "detective", "police", "serial killer", "time travel", "dystopia", "alien", "space", "robot", "artificial intelligence (a.i.)", "zombie", "vampire", "ghost", "demon", "witch", "magic", "dragon", "sword fight", "friendship",
        "high school", "coming of age", "father son relationship", "sibling relationship", "wedding", "love triangle", "new york city", "london, england", "los angeles, california", "paris, france", "tokyo, japan", "small town",
        "road trip", "car chase", "airplane", "train", "submarine", "island", "beach", "desert", "jungle", "snow", "dog", "sports", "boxing", "musician", "journalist", "lawyer", "doctor", "soldier", "terrorist", "kidnapping", "conspiracy",
        "amnesia", "dream", "orphan", "treasure hunt", "mythology", "fairy tale", "remake", "sequel", "woman director", "christmas", "restaurant", "experiment", "virus", "gangster", "hitman", "bounty hunter"
    ];

    private static Style Find(string name) => name switch
    {
        "everything" => new(700, 120, 1960, 2026) { Genres = _usual, Tags = _keywords, Places = ["United States of America", "United States of America", "United Kingdom", "France", "Japan", "Canada"], Ratings = ["PG", "PG-13", "R", "G"], Studios = ["Universal Pictures", "HBO", "NBC", "BBC One", "A24", "Pixar"] },
        "anime" => new(25, 90, 1990, 2026) { Genres = ["Animation", "Animation", "Action & Adventure", "Sci-Fi & Fantasy", "Comedy", "Drama", "Mystery"], Tags = ["anime", "shounen", "isekai", "magic", "high school", "demon", "sword fight", "based on manga", "martial arts", "robot", "samurai", "friendship"], Places = ["Japan"], Ratings = ["TV-14", "TV-MA"], Length = 24, People = false },
        "children" => new(90, 35, 1950, 2026) { Genres = ["Animation", "Family", "Comedy", "Adventure", "Fantasy", "Kids"], Tags = ["talking animal", "princess", "dog", "magic", "friendship", "toy", "aftercreditsstinger", "musical", "christmas", "school"], Places = ["United States of America"], Ratings = ["G", "PG", "TV-Y7"], Studios = ["Walt Disney Pictures", "Pixar", "Nickelodeon"], Length = 22 },
        "old films" => new(180, 0, 1930, 1970) { Genres = ["Drama", "Crime", "Romance", "Western", "War", "Comedy", "Mystery"], Tags = ["black and white", "film noir", "gangster", "based on novel or book", "detective", "love triangle", "new york city", "soldier", "outlaw"], Places = ["United States of America"], Ratings = ["NR"] },
        "in German" => new(140, 30, 1960, 2026) { Genres = ["Komödie", "Drama", "Krimi", "Abenteuer", "Familie", "Liebesfilm", "Heimatfilm", "Dokumentarfilm", "Historie"], Places = ["Germany", "Austria", "France"], Ratings = ["DE-12", "DE-16"] },
        "from India" => new(160, 10, 1970, 2026) { Genres = ["Drama", "Romance", "Action", "Comedy", "Music", "Thriller"], Tags = ["bollywood", "wedding", "revenge", "love triangle", "police", "gangster", "family relationships", "cricket"], Places = ["India"], Ratings = ["UA"], Length = 40 },
        "documentaries" => new(60, 25, 1995, 2026) { Genres = ["Documentary", "Documentary", "History", "Music", "Stand-Up", "Concert"], Tags = ["nature", "world war ii", "biography", "crime", "science", "ocean"], Places = ["United Kingdom", "United States of America"], Ratings = ["TV-PG"] },
        "only series" => new(0, 60, 1965, 2026) { Genres = _usual, Tags = _keywords, Places = ["United States of America", "United Kingdom"], Ratings = ["TV-14", "TV-MA", "TV-PG"], Studios = ["NBC", "HBO", "BBC One", "CBS"], Episodes = 80, People = false },
        "nothing known" => new(100, 20, 0, 0) { People = false },
        "a few" => new(12, 2, 1985, 2020) { Genres = _usual, Tags = _keywords, Places = ["United States of America"], Ratings = ["PG-13"] },
        "very many" => new(9000, 1000, 1930, 2026) { Genres = _usual, Tags = _keywords, Places = ["United States of America", "France", "Japan", "India", "United Kingdom"], Ratings = ["PG", "R", "TV-14"], Studios = ["Universal Pictures", "HBO", "NBC", "BBC One", "A24", "Pixar"] },
        _ => throw new ArgumentOutOfRangeException(nameof(name))
    };

    private static List<Title> Make(Style style)
    {
        var random = new Random(11);
        string[] Some(string[] from, int most) => from.Length == 0 ? [] : [.. Enumerable.Range(0, 1 + random.Next(most)).Select(_ => from[random.Next(from.Length)]).Distinct()];
        return [.. Enumerable.Range(0, style.Films + style.Shows).Select(i =>
        {
            var film = i < style.Films;
            var genres = Some(style.Genres, 3);
            var tags = Some(style.Tags, 6);
            var places = Some(style.Places, 1);
            var parts = film ? [new Part(Guid.NewGuid(), (80 + random.Next(70)) * Minute, 0)] : Enumerable.Range(0, 6 + random.Next(style.Episodes * 2)).Select(n => new Part(Guid.NewGuid(), style.Length * Minute, 1 + (n / 12))).ToList();
            return new Title(Guid.NewGuid(), film, Kinds.Of(genres, tags, places), style.Until == 0 ? 0 : random.Next(style.From, style.Until + 1), style.Ratings[random.Next(style.Ratings.Length)], parts)
            {
                Facts = new Facts
                {
                    Name = $"N{i}ame Of{i}",
                    Genres = genres,
                    Tags = tags,
                    Places = places,
                    Studios = Some(style.Studios, 1),
                    Stars = style.People && film ? Some([.. Enumerable.Range(0, Math.Max(6, style.Films / 5)).Select(n => "Actor " + n)], 4) : [],
                    Directors = style.People && film ? [$"Director {random.Next(Math.Max(6, style.Films / 6))}"] : [],
                    Sets = film && random.Next(6) == 0 ? [$"Row {random.Next(1 + (style.Films / 25))} Collection"] : [],
                    Score = style.Until == 0 ? 0 : 4.5 + (4 * random.NextDouble())
                }
            };
        })];
    }

    [Theory]
    [InlineData("everything", 25, 60)]
    [InlineData("anime", 5, 12)]
    [InlineData("children", 7, 15)]
    [InlineData("old films", 7, 18)]
    [InlineData("in German", 9, 15)]
    [InlineData("from India", 9, 18)]
    [InlineData("documentaries", 5, 3)]
    [InlineData("only series", 12, 12)]
    [InlineData("nothing known", 2, 0)]
    [InlineData("a few", 2, 0)]
    [InlineData("very many", 25, 60)]
    public void Every_collection_gets_channels_that_can_fill_a_day(string name, int themed, int made)
    {
        var library = Make(Find(name));
        var clock = Stopwatch.StartNew();
        var beforehand = Lineup.For(library, _june);
        var others = Dynamic.For(library, beforehand, [], _june.Year);
        var took = clock.Elapsed;
        output.WriteLine($"{name}: {library.Count} titles, {beforehand.Count} themed, {others.Count} dynamic, {took.TotalMilliseconds:0} ms");
        output.WriteLine("  " + string.Join(", ", beforehand.Select(c => c.Channel.Name)));
        output.WriteLine("  " + string.Join(", ", others.Select(c => $"{c.Channel.Number} {c.Channel.Name} {c.Titles.Count}")));
        Assert.True(beforehand.Count >= themed, $"{beforehand.Count} themed");
        Assert.InRange(others.Count, made, Dynamic.Most);
        Assert.True(took < TimeSpan.FromSeconds(8), took.ToString());

        var all = beforehand.Concat(others).ToList();
        Assert.Equal(all.Count, all.Select(c => c.Channel.Name).Distinct(StringComparer.OrdinalIgnoreCase).Count());
        Assert.Equal(all.Count, all.Select(c => c.Channel.Number).Distinct().Count());
        foreach (var (channel, titles) in all)
        {
            var plan = new Plan();
            Planner.Extend(channel, titles, plan, 0, 24 * 60 * Minute, 0, (_, _) => false, new Random(3));
            Assert.True(plan.Slots.Count > 0 && plan.Slots[^1].End >= 24 * 60 * Minute, channel.Name);
            Assert.All(plan.Slots.Zip(plan.Slots.Skip(1)), two => Assert.Equal(two.First.End, two.Second.Start));
        }
    }

    // These lists are what somebody changes now and then.
    [Fact]
    public void The_lists_of_ideas_can_be_used()
    {
        var names = Lineup.All.Select(c => c.Name).Concat(Groups.Subjects.Select(s => s.Name)).Concat(Groups.Pairs.Select(p => p.Name)).Concat(Groups.Shows.Select(s => s.Name))
            .Concat(Groups.Moods.Select(m => m.Name)).Concat(Groups.People.Select(p => p.Name)).Concat(Groups.Makers.Select(m => m.Name)).Concat(Groups.Regions.Select(r => r.Name)).ToList();
        Assert.Empty(names.GroupBy(n => n, StringComparer.OrdinalIgnoreCase).Where(g => g.Count() > 1).Select(g => g.Key));
        Assert.Equal(Lineup.All.Count, Lineup.All.Select(c => c.Key).Distinct().Count());

        // Tags are looked through in small letters, and each has a space before it already.
        Assert.All(Groups.Subjects.SelectMany(s => s.Words), w => Assert.True(w.Length > 2 && w == w.ToLowerInvariant() && w == w.TrimStart(), w));
        Assert.All(Groups.Subjects, s => Assert.Equal(s.Words.Length, s.Words.Distinct().Count()));
        Assert.All(Groups.People, p => Assert.True(p.Who.Count >= 6 && p.Who.All(w => w == w.Trim()), p.Name));
        Assert.All(Groups.Makers, m => Assert.Equal(m.Who.Length, m.Who.Distinct(StringComparer.OrdinalIgnoreCase).Count()));
    }

    [Fact]
    public void A_genre_that_nobody_thought_of_still_gets_a_channel()
    {
        var library = Make(Find("in German"));
        Assert.Contains(Dynamic.For(library, Lineup.For(library, _june), [], _june.Year), c => c.Channel.Name == "Heimatfilm");
    }

    [Theory]
    [InlineData("Komödie", Kinds.Comedy)]
    [InlineData("Comédie", Kinds.Comedy)]
    [InlineData("Ciencia ficción", Kinds.SciFi)]
    [InlineData("Fantascienza", Kinds.SciFi)]
    [InlineData("Krimi", Kinds.Crime)]
    [InlineData("Terror", Kinds.Horror)]
    [InlineData("Romantiek", Kinds.Romance)]
    [InlineData("Animação", Kinds.Animation)]
    [InlineData("Documentaire", Kinds.Documentary)]
    [InlineData("Familie", Kinds.Family)]
    [InlineData("Guerra", Kinds.War)]
    [InlineData("Musique", Kinds.Music)]
    public void Genres_are_known_in_other_languages(string genre, string kind) => Assert.Contains(kind, Kinds.Of([genre], [], []));

    [Theory]
    [InlineData(2026, "2020s TV", 2023, true)]
    [InlineData(2031, "New Shows", 2029, true)]
    [InlineData(2031, "New Shows", 2023, false)]
    [InlineData(2036, "2030s TV", 2034, true)]
    public void What_is_new_moves_along_with_the_calendar(int year, string channel, int from, bool there)
    {
        var library = Make(Find("everything"));
        library.AddRange(Make(new Style(0, 12, from, from) { Genres = ["Drama"], Tags = ["courtroom"] }));
        var made = Dynamic.For([.. library.Where(t => t.Film || t.Year <= year)], [], [], year);
        Assert.Equal(there, made.Exists(c => c.Channel.Name == channel && c.Titles.Exists(t => t.Year == from)));
    }
}
