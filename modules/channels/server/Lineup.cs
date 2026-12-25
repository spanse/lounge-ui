namespace Jellyfin.Plugin.Lounge.Channels;

/// <summary>Something that can be watched from start to end: a film, or one episode.</summary>
public sealed record Part(Guid Id, long Milliseconds, int Season);

/// <summary>A film or a series, with what decides where and when it airs.</summary>
/// <param name="Id">The id of the film or the series.</param>
/// <param name="Film">Whether it is a film.</param>
/// <param name="Kinds">What it is about, see <see cref="Kinds"/>.</param>
/// <param name="Year">The year it came out, or 0 when that is not known.</param>
/// <param name="Rating">Its parental rating, such as PG-13, or nothing.</param>
/// <param name="Parts">The film itself, or every episode in order.</param>
public sealed record Title(Guid Id, bool Film, IReadOnlySet<string> Kinds, int Year, string Rating, IReadOnlyList<Part> Parts)
{
    public long Milliseconds { get; } = Parts.Sum(p => p.Milliseconds);

    public bool Is(params string[] kinds) => kinds.Any(Kinds.Contains);

    /// <summary>Gets a value indicating whether it is rated as fit for children. Without a rating nobody can tell.</summary>
    public bool Young { get; } = Ratings.Young(Rating);

    /// <summary>Gets a value indicating whether it is rated for adults.</summary>
    public bool Adult { get; } = Ratings.Adult(Rating);
}

/// <summary>What a part of the day is for.</summary>
/// <param name="Name">What the guide calls it, or null when it is nothing special.</param>
/// <param name="Films">How often a film is chosen where there are series too, from 0 to 1.</param>
/// <param name="Fits">What belongs in it, or null for everything.</param>
/// <param name="Mild">Whether what is rated for adults is left out.</param>
public sealed record Mood(string? Name, double Films, Func<Title, bool>? Fits, bool Mild);

/// <summary>One channel of the guide.</summary>
/// <param name="Key">Its name in the saved schedule.</param>
/// <param name="Number">Its number in the guide.</param>
/// <param name="Name">What the guide calls it.</param>
/// <param name="About">What is on it, in a few words.</param>
/// <param name="Fits">Which titles it can show.</param>
/// <param name="At">What it is like at an hour of a day of the week.</param>
/// <param name="Marathon">Whether it shows one series for a whole day.</param>
public sealed record Channel(string Key, int Number, string Name, string About, Func<Title, bool> Fits, Func<DayOfWeek, int, Mood> At, bool Marathon = false);

/// <summary>The channels there can be. One is only shown when the library has enough for it.</summary>
public static class Lineup
{
    /// <summary>The fewest titles a channel needs.</summary>
    public const int Fewest = 3;

    /// <summary>The least a channel needs to show, so that it does not repeat itself all day.</summary>
    public static readonly long Shortest = (long)TimeSpan.FromHours(8).TotalMilliseconds;

    private static readonly Mood[] _nights =
    [
        new("Sunday Cinema", 0.85, t => t.Is(Kinds.Drama, Kinds.Romance, Kinds.Family), false),
        new("Comedy Night", 0.85, t => t.Is(Kinds.Comedy), false),
        new("Mystery Night", 0.85, t => t.Is(Kinds.Crime), false),
        new("Sci-Fi Night", 0.85, t => t.Is(Kinds.SciFi), false),
        new("Drama Night", 0.85, t => t.Is(Kinds.Drama), false),
        new("Action Night", 0.85, t => t.Is(Kinds.Action), false),
        new("Family Night", 0.85, t => t.Is(Kinds.Family, Kinds.Animation) && t.Young, true)
    ];

    public static IReadOnlyList<Channel> All { get; } =
    [
        new("mix", 2, "Lounge Mix", "A bit of everything, with a theme every evening", _ => true, Varied),
        new("films", 3, "Movie Channel", "Films all day, with a theme every evening", t => t.Film, Varied),
        new("marathon", 4, "Marathon", "One series a day, in order", t => !t.Film && t.Parts.Count >= 8, Always, true),
        Of("comedy", 10, "Comedy", "Comedies, short and long", Kinds.Comedy),
        Of("drama", 11, "Drama", "Drama series and films", Kinds.Drama),
        Of("action", 12, "Action & Adventure", "Action, adventure, war and westerns", Kinds.Action),
        Of("scifi", 13, "Sci-Fi & Fantasy", "Other worlds and other times", Kinds.SciFi),
        Of("crime", 14, "Crime & Mystery", "Detectives, thrillers and heists", Kinds.Crime),
        Of("horror", 15, "Horror", "Not for the faint of heart", Kinds.Horror),
        Of("romance", 16, "Romance", "Love stories", Kinds.Romance),
        new("cartoons", 20, "Cartoons", "Animated series and films", t => t.Is(Kinds.Animation) && !t.Is(Kinds.Anime), Usual),
        new("anime", 21, "Anime", "Animation from Japan", t => t.Is(Kinds.Anime), Usual),
        new("family", 22, "Family", "For all ages, by their ratings", t => t.Young && t.Is(Kinds.Family, Kinds.Animation), Usual),
        new("documentary", 23, "Documentary", "True stories, nature and science", t => t.Is(Kinds.Documentary), Usual),
        new("reality", 24, "Reality & Shows", "Reality, talk and game shows", t => t.Is(Kinds.Reality), Usual),
        new("classics", 30, "Classics", "Everything from before 1980", t => t.Year is > 0 and < 1980, Usual),
        Decade("80s", 31, 1980),
        Decade("90s", 32, 1990),
        Decade("00s", 33, 2000)
    ];

    // Documentaries and anime have channels of their own, and would fill the others.
    private static Channel Of(string key, int number, string name, string about, string kind) =>
        new(key, number, name, about, t => t.Is(kind) && !t.Is(Kinds.Anime, Kinds.Documentary), Usual);

    private static Channel Decade(string key, int number, int from) =>
        new(key, number, $"The {key}", $"Films and series from {from} to {from + 9}", t => t.Year >= from && t.Year < from + 10, Usual);

    private static Mood Always(DayOfWeek day, int hour) => new("Marathon", 0, null, false);

    private static Mood Usual(DayOfWeek day, int hour) => new(null, hour is >= 18 and < 23 ? 0.7 : 0.3, null, hour is >= 6 and < 18);

    private static Mood Varied(DayOfWeek day, int hour) => hour switch
    {
        < 6 or 23 => new("Late Night", 0.5, t => t.Is(Kinds.Horror, Kinds.Crime, Kinds.SciFi), false),
        < 12 when day is DayOfWeek.Saturday or DayOfWeek.Sunday => new("Weekend Cartoons", 0.15, t => t.Is(Kinds.Animation, Kinds.Family), true),
        < 12 => new("Easy Morning", 0.1, t => t.Is(Kinds.Comedy, Kinds.Family, Kinds.Animation), true),
        < 18 => new(null, 0.3, null, true),
        _ => _nights[(int)day]
    };
}

/// <summary>What a title is about, worked out from its genres, which differ from one source to the next.</summary>
public static class Kinds
{
    public const string Comedy = "comedy";
    public const string Drama = "drama";
    public const string Action = "action";
    public const string SciFi = "scifi";
    public const string Crime = "crime";
    public const string Horror = "horror";
    public const string Romance = "romance";
    public const string Animation = "animation";
    public const string Anime = "anime";
    public const string Family = "family";
    public const string Documentary = "documentary";
    public const string Reality = "reality";

    private static readonly (string Part, string Kind)[] _words =
    [
        ("comedy", Comedy), ("drama", Drama), ("action", Action), ("adventure", Action), ("war", Action), ("western", Action),
        ("sci-fi", SciFi), ("science fiction", SciFi), ("fantasy", SciFi), ("crime", Crime), ("mystery", Crime), ("thriller", Crime),
        ("horror", Horror), ("romance", Romance), ("animation", Animation), ("cartoon", Animation), ("anime", Anime),
        ("family", Family), ("kids", Family), ("children", Family), ("documentary", Documentary),
        ("reality", Reality), ("talk", Reality), ("game show", Reality)
    ];

    public static IReadOnlySet<string> Of(IEnumerable<string> genres, IEnumerable<string> tags, IEnumerable<string> places)
    {
        var all = genres.ToList();
        var kinds = _words.Where(w => all.Any(g => g.Contains(w.Part, StringComparison.OrdinalIgnoreCase))).Select(w => w.Kind).ToHashSet(StringComparer.Ordinal);
        if (tags.Contains("anime", StringComparer.OrdinalIgnoreCase) || (kinds.Contains(Animation) && places.Any(p => p is "Japan" or "JP")))
        {
            kinds.Add(Anime);
        }

        return kinds;
    }
}

/// <summary>Which parental ratings are for children, and which for adults.</summary>
public static class Ratings
{
    private static readonly HashSet<string> _young = new(StringComparer.OrdinalIgnoreCase) { "G", "PG", "U", "TV-Y", "TV-Y7", "TV-Y7-FV", "TV-G", "TV-PG", "0", "6", "AL", "C", "C8" };

    private static readonly HashSet<string> _adult = new(StringComparer.OrdinalIgnoreCase) { "R", "NC-17", "TV-MA", "X", "XXX", "16", "18", "18A", "18+", "R18", "R18+", "MA15+", "MA 15+", "AO", "A" };

    public static bool Young(string rating) => _young.Contains(Bare(rating));

    public static bool Adult(string rating) => _adult.Contains(Bare(rating));

    // Jellyfin puts the country in front of a rating from outside the United States, such as "GB-15".
    private static string Bare(string rating) =>
        rating.Length > 3 && rating[2] == '-' && char.IsAsciiLetterUpper(rating[0]) && char.IsAsciiLetterUpper(rating[1]) && !rating.StartsWith("TV-", StringComparison.OrdinalIgnoreCase) && !rating.StartsWith("NC-", StringComparison.OrdinalIgnoreCase)
            ? rating[3..]
            : rating;
}
