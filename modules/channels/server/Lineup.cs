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

    // What the letters say, where Jellyfin does not know an age for them.
    private readonly bool _young = Ratings.Young(Rating);
    private readonly bool _adult = Ratings.Adult(Rating);

    /// <summary>Gets a value indicating whether it is rated as fit for children. Without a rating nobody can tell.</summary>
    public bool Young => Facts.Age is { } age ? age <= 10 : _young;

    /// <summary>Gets a value indicating whether it is rated for adults.</summary>
    public bool Adult => Facts.Age is { } age ? age >= 16 || (age == 15 && _adult) : _adult;

    /// <summary>Gets how long one part of it usually is.</summary>
    public long Usual => Milliseconds / Math.Max(1, Parts.Count);

    /// <summary>Gets what else is known of it.</summary>
    public Facts Facts { get; init; } = new();
}

/// <summary>What a part of the day is for.</summary>
/// <param name="Name">What the guide calls it, or null when it is nothing special.</param>
/// <param name="Films">How often a film is chosen where there are series too, from 0 to 1.</param>
/// <param name="Fits">What belongs in it, or null for everything.</param>
/// <param name="Mild">Whether what is rated for adults is left out.</param>
public sealed record Mood(string? Name, double Films, Func<Title, bool>? Fits, bool Mild);

/// <summary>What else is known of a title. It decides which channels are made for a library.</summary>
public sealed record Facts
{
    public string Name { get; init; } = string.Empty;

    public IReadOnlyList<string> Tags { get; init; } = [];

    /// <summary>Gets its genres as they are in Jellyfin.</summary>
    public IReadOnlyList<string> Genres { get; init; } = [];

    public IReadOnlyList<string> Studios { get; init; } = [];

    /// <summary>Gets who is named first in the cast.</summary>
    public IReadOnlyList<string> Stars { get; init; } = [];

    public IReadOnlyList<string> Directors { get; init; } = [];

    /// <summary>Gets the collections it is in.</summary>
    public IReadOnlyList<string> Sets { get; init; } = [];

    public IReadOnlyList<string> Places { get; init; } = [];

    /// <summary>Gets the age that its rating is for. Jellyfin knows the ratings of most countries, and reads the same letters differently in each.</summary>
    public int? Age { get; init; }

    /// <summary>Gets how good people think it is, up to 10, or 0 when that is not known.</summary>
    public double Score { get; init; }

    /// <summary>Gets its name and tags, to look for words in. Each one has a space before it.</summary>
    public string Words => _words ??= string.Concat(Tags.Prepend(Name).Select(t => " " + t.ToLowerInvariant().Replace('(', ' ') + " |"));

    private string? _words;
}

/// <summary>One channel of the guide.</summary>
/// <param name="Key">Its name in the saved schedule.</param>
/// <param name="Number">Its number in the guide.</param>
/// <param name="Name">What the guide calls it.</param>
/// <param name="About">What is on it, in a few words.</param>
/// <param name="Fits">Which titles it can show.</param>
/// <param name="At">What it is like at an hour of a day of the week.</param>
/// <param name="Marathon">Whether it shows one series for a whole day.</param>
public sealed record Channel(string Key, int Number, string Name, string About, Func<Title, bool> Fits, Func<DayOfWeek, int, Mood> At, bool Marathon = false)
{
    /// <summary>Gets the fewest titles it needs.</summary>
    public int Titles { get; init; } = Lineup.Fewest;

    /// <summary>Gets the fewest hours it needs, so that it does not repeat itself all day.</summary>
    public int Hours { get; init; } = 8;

    /// <summary>Gets the part of the year it is on, or null for all of it.</summary>
    public Func<DateTimeOffset, bool>? Season { get; init; }

    /// <summary>Gets a value indicating whether it is there even when another channel shows the same.</summary>
    public bool Always { get; init; }

    /// <summary>What it can show of a library, or null when that is too little.</summary>
    public List<Title>? Of(IReadOnlyList<Title> library)
    {
        var some = library.Where(Fits).ToList();
        return some.Count >= Titles && some.Sum(t => t.Milliseconds) >= Hours * 3_600_000L ? some : null;
    }
}

/// <summary>The channels that were thought out beforehand. One is only shown when the library has what it needs. <see cref="Dynamic"/> makes the others.</summary>
public static class Lineup
{
    /// <summary>The fewest titles a channel needs, unless it says otherwise.</summary>
    public const int Fewest = 3;

    // From here on, two channels with the same titles are one too many.
    private const double Alike = 0.9;

    private static readonly string[] _creatures = ["zombie", "vampire", "werewolf", "monster", "dinosaur", "creature", "kaiju", "undead", "giant animal", "shark"];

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
        new("mix", 2, "Lounge Mix", "A bit of everything, with a theme every evening", _ => true, Varied) { Always = true },
        new("films", 3, "Movie Channel", "Films all day, with a theme every evening", t => t.Film, Varied) { Always = true },
        new("marathon", 4, "Marathon", "One series a day, in order", t => !t.Film && t.Parts.Count >= 8, (_, _) => new("Marathon", 0, null, false), true) { Always = true },
        new("acclaimed", 5, "Acclaimed", "Only what is rated 7.8 or higher", t => t.Facts.Score >= 7.8, Day(Named("Rediscovered", 0.3, t => t.Year is > 0 and < 2000), Named("Award Season", 0.6, t => t.Is(Kinds.Drama)), Named("Tonight's Masterpiece", 0.95, t => t.Film), Named("Cult Corner", 0.8, t => t.Is(Kinds.SciFi, Kinds.Horror, Kinds.Crime)))) { Titles = 10, Hours = 20 },
        new("fresh", 6, "Fresh", "What came out this year or last year", t => t.Year >= DateTime.UtcNow.Year - 1, Day(Named("New Episodes", 0, Series), Plain(0.4), Named("Premiere", 0.95, t => t.Film), Named("Late Premiere", 0.7, t => !t.Young))) { Titles = 6, Hours = 12 },

        Kind("comedy", 10, "Comedy", "Comedies, short and long", Kinds.Comedy, Day(Named("Breakfast Laughs", 0, Series), Plain(0.3), Named("Comedy Double Bill", 0.95, t => t.Film), Named("After Hours", 0.5, t => t.Adult), (DayOfWeek.Friday, Named("Friday Funnies", 0.5)), (DayOfWeek.Saturday, Named("Date Night", 0.9, t => t.Is(Kinds.Romance))))),
        new("sitcoms", 11, "Sitcoms", "Half an hour of laughs, again and again", t => !t.Film && t.Is(Kinds.Comedy) && !t.Is(Kinds.Animation, Kinds.Anime, Kinds.Reality, Kinds.Documentary) && t.Usual <= 35 * 60_000, Day(Named("Reruns", 0, t => t.Year is > 0 and < 2005), Plain(0), Named("Prime Time Comedy", 0), Named("Late Reruns", 0, t => t.Year is > 0 and < 2005))) { Hours = 20 },
        Kind("drama", 12, "Drama", "Drama series and films", Kinds.Drama, Day(Named("Daytime Drama", 0, Series), Named("Afternoon Story", 0.6), Named("Prestige Drama", 0.3, t => t.Facts.Score >= 7.5), Named("Dark Drama", 0.4, t => t.Is(Kinds.Crime)), (DayOfWeek.Sunday, Named("The Sunday Film", 1, t => t.Film)))),
        Kind("action", 13, "Action & Adventure", "Action, adventure, war and westerns", Kinds.Action, Day(Named("Adventure Hour", 0.1, t => t.Young), Named("Afternoon Adventure", 0.5), Named("Blockbuster", 1, t => t.Film), Named("Midnight Action", 0.7, t => t.Adult), (DayOfWeek.Friday, Named("Explosive Friday", 1, t => t.Film)))),
        Kind("scifi", 14, "Sci-Fi & Fantasy", "Other worlds and other times", Kinds.SciFi, Day(Named("Morning Worlds", 0, Series), Plain(0.3), Named("Other Worlds", 0.8), Named("Strange Hours", 0.5, t => t.Is(Kinds.Horror, Kinds.Crime)), (DayOfWeek.Thursday, Named("Sci-Fi Showcase", 1, t => t.Film)))),
        Kind("crime", 15, "Crime & Mystery", "Detectives, thrillers and heists", Kinds.Crime, Day(Named("Morning Mysteries", 0, Series), Named("Case Files", 0.2), Named("Whodunit", 0.6, About("detective", "murder mystery", "whodunit", "investigation")), Named("Noir Hours", 0.7, t => t.Adult), (DayOfWeek.Friday, Named("Thriller Friday", 1, t => t.Film)))),
        Kind("horror", 16, "Horror", "Not for the faint of heart", Kinds.Horror, Day(Named("Old Scares", 0.8, t => t.Year is > 0 and < 1990), Plain(0.6), Named("Fright Night", 0.9), Named("The Witching Hour", 0.8, t => t.Adult), (DayOfWeek.Saturday, Named("Creature Feature", 1, About(_creatures))))),
        Kind("romance", 17, "Romance", "Love stories", Kinds.Romance, Day(Named("Morning Hearts", 0.2), Named("Afternoon Romance", 0.6), Named("Date Night", 0.95, t => t.Film), Named("Late Love", 0.6), (DayOfWeek.Friday, Named("Romantic Comedies", 1, t => t.Is(Kinds.Comedy))))),

        new("cartoons", 20, "Cartoons", "Animated series and films", t => t.Is(Kinds.Animation) && !t.Is(Kinds.Anime), Day(Named("Wake-Up Toons", 0, t => t.Young), Named("After-School Toons", 0, Series), Named("Animated Movie Night", 0.95, t => t.Film), Named("Grown-Up Toons", 0.2, t => t.Adult || t.Rating is "TV-14"), (DayOfWeek.Saturday, Named("Saturday Animated Special", 1, t => t.Film)))),
        new("anime", 21, "Anime", "Animation from Japan", t => t.Is(Kinds.Anime), Day(Named("Morning Adventure", 0, t => t.Is(Kinds.Action)), Named("After-School Anime", 0, Series), Named("Anime Prime", 0.1), Named("Midnight Anime", 0.1, t => t.Is(Kinds.Horror, Kinds.Crime, Kinds.SciFi)), (DayOfWeek.Saturday, Named("Anime Film Night", 1, t => t.Film)))),
        new("family", 22, "Family", "For all ages, by their ratings", t => t.Young && t.Is(Kinds.Family, Kinds.Animation), Day(Named("Early Birds", 0, Series), Named("After School", 0.2), Named("Family Movie Night", 1, t => t.Film), Plain(0.3))),
        new("documentary", 23, "Documentary", "True stories, nature and science", t => t.Is(Kinds.Documentary), Day(Named("Nature Morning", 0.2, About("nature", "animal", "wildlife", "ocean", "planet")), Named("How It Works", 0.2, About("science", "technology", "engineering", "experiment", "myth")), Named("True Stories", 0.8), Named("Dark Files", 0.5, t => t.Is(Kinds.Crime)))),
        new("reality", 24, "Reality & Shows", "Reality, talk and game shows", t => t.Is(Kinds.Reality), Day(Named("Morning Show", 0), Named("Game Time", 0, About("game show", "competition", "improv")), Named("Show Night", 0), Named("Late Show", 0))) { Titles = 2, Hours = 20 },
        new("music", 25, "Music & Musicals", "Concerts, bands and singing", t => t.Is(Kinds.Music), Day(Named("Morning Melodies", 0.5, t => t.Young), Plain(0.6), Named("Opening Night", 0.95, t => t.Film), Named("Encore", 0.8))) { Titles = 5, Hours = 9 },

        new("heroes", 30, "Superheroes", "Capes, masks and secret identities", About("superhero", "super hero", "super power", "marvel", "dc comics", "batman", "spider-man", "superman", "x-men", "avengers"), Day(Named("Origin Stories", 0, Series), Named("Sidekick Hours", 0.2, t => t.Young), Named("Hero Night", 1, t => t.Film), Named("Antiheroes", 0.7, t => t.Adult))) { Titles = 5, Hours = 12 },
        new("spies", 31, "Spies & Heists", "Secret agents, double crosses and one last job", About("spy", "spies", "secret agent", "espionage", "undercover", "cia", "mi6", "heist", "007"), Day(Named("Cold War Morning", 0.9, t => t.Year is > 0 and < 1992), Named("Undercover", 0.5), Named("Mission Tonight", 1, t => t.Film), Named("One Last Job", 0.9, About("heist", "robbery", "thief")))) { Titles = 5, Hours = 12 },
        new("space", 32, "Deep Space", "Starships, strange planets and those who live there", t => About("space", "outer space", "alien", "astronaut", "star trek", "star wars", "starship", "galaxy", "planet")(t) && !t.Is(Kinds.Documentary), Day(Named("Launch Window", 0, Series), Named("Away Mission", 0.2), Named("Star Cinema", 1, t => t.Film), Named("In Space No One Can Hear You", 0.9, t => t.Is(Kinds.Horror) || t.Adult))) { Titles = 5, Hours = 14 },
        new("creatures", 33, "Creature Feature", "Zombies, vampires, dinosaurs and other bad company", t => About(_creatures)(t) && !t.Is(Kinds.Documentary), Day(Named("Friendly Monsters", 0.4, t => t.Young), Plain(0.6), Named("Monster Movie", 1, t => t.Film), Named("Night of the Undead", 0.9, About("zombie", "undead", "vampire")))) { Titles = 6, Hours = 12 },
        new("war", 34, "War & History", "What happened, or could have", t => t.Is(Kinds.War, Kinds.History) && !t.Is(Kinds.Anime), Day(Named("History Lesson", 0.2, t => t.Is(Kinds.Documentary, Kinds.History)), Named("Frontlines", 0.6, t => t.Is(Kinds.War)), Named("Epic Night", 1, t => t.Film), Named("Behind Enemy Lines", 0.8, t => t.Is(Kinds.War)))) { Titles = 5, Hours = 12 },
        new("westerns", 35, "Westerns", "Saddle up", t => t.Is(Kinds.Western), Day(Named("Sunrise Trail", 0, Series), Named("High Noon", 0.6), Named("Saloon Cinema", 1, t => t.Film), Named("Campfire Tales", 0.3))) { Titles = 4, Hours = 12 },
        new("world", 36, "World Cinema", "Films and series from everywhere else", t => t.Facts.Places.Count > 0 && !t.Facts.Places.Any(English) && !t.Is(Kinds.Anime), Day(Named("Morning Abroad", 0, Series), Plain(0.6), Named("Festival Night", 1, t => t.Film), Named("Late Screening", 0.9))) { Titles = 6, Hours = 12 },
        new("holidays", 37, "Holidays", "From the end of November until New Year", About("christmas", "santa", "holiday season", "grinch", "new year's eve"), Day(Named("Cocoa & Cartoons", 0.5, t => t.Is(Kinds.Animation)), Named("Wrapping Time", 0.7), Named("Holiday Movie Night", 1, t => t.Film), Named("Silent Night", 0.8))) { Titles = 4, Hours = 6, Season = d => d.Month == 12 || (d.Month == 11 && d.Day >= 20) || d is { Month: 1, Day: 1 } },

        new("classics", 40, "Classics", "Everything from before 1980", t => t.Year is > 0 and < 1980, Day(Named("Golden Oldies", 0.2, t => t.Year < 1965), Named("Matinee", 0.8, t => t.Film), Named("Classic Cinema", 1, t => t.Film), Named("Late, Late Show", 0.9))),
        new("80s", 41, "The 80s", "Films and series from 1980 to 1989", t => t.Year is >= 1980 and < 1990, Day(Named("Rerun Theater", 0, Series), Named("After the Arcade", 0.5), Named("VHS Night", 1, t => t.Film), Named("Late Rental", 0.9, t => t.Is(Kinds.Horror, Kinds.Action, Kinds.SciFi)))),
        new("90s", 42, "The 90s", "Films and series from 1990 to 1999", t => t.Year is >= 1990 and < 2000, Day(Named("Cereal & Reruns", 0, Series), Named("Dial-Up Afternoon", 0.5), Named("Video Store Night", 1, t => t.Film), Named("Graveyard Shift", 0.8, t => t.Is(Kinds.Crime, Kinds.Horror, Kinds.SciFi))))
    ];

    /// <summary>The channels of these that a library has enough for.</summary>
    public static List<(Channel Channel, List<Title> Titles)> For(IReadOnlyList<Title> library, DateTimeOffset home)
    {
        var chosen = new List<(Channel Channel, List<Title> Titles)>();
        foreach (var channel in All.Where(c => c.Season is null || c.Season(home)))
        {
            if (channel.Of(library) is { } some && (channel.Always || !chosen.Any(c => !c.Channel.Always && Overlap(c.Titles, some) >= Alike)))
            {
                chosen.Add((channel, some));
            }
        }

        return chosen;
    }

    /// <summary>How much of two channels is the same, from 0 to 1.</summary>
    public static double Overlap(IReadOnlyCollection<Title> one, IReadOnlyCollection<Title> other)
    {
        var ids = one.Select(t => t.Id).ToHashSet();
        var both = other.Count(t => ids.Contains(t.Id));
        return both / (double)Math.Max(1, one.Count + other.Count - both);
    }

    /// <summary>Whether a title has one of these at the start of a word in its name or its tags.</summary>
    public static Func<Title, bool> About(params string[] words)
    {
        var all = words.Select(w => " " + w).ToArray();
        return t => all.Any(w => t.Facts.Words.Contains(w, StringComparison.Ordinal));
    }

    /// <summary>A day without a theme: series by day, and films in the evening.</summary>
    public static Mood Usual(DayOfWeek day, int hour) => new(null, hour is >= 18 and < 23 ? 0.7 : 0.3, null, hour is >= 6 and < 18);

    public static bool English(string place) => place is "US" or "GB" or "CA" or "AU" or "NZ" or "IE" or "United States of America" or "United States" or "USA" or "United Kingdom" or "UK" or "Canada" or "Australia" or "New Zealand" or "Ireland";

    // Documentaries and anime have channels of their own, and would fill the others.
    private static Channel Kind(string key, int number, string name, string about, string kind, Func<DayOfWeek, int, Mood> at) =>
        new(key, number, name, about, t => t.Is(kind) && !t.Is(Kinds.Anime, Kinds.Documentary), at);

    private static bool Series(Title title) => !title.Film;

    private static Mood Named(string name, double films, Func<Title, bool>? fits = null) => new(name, films, fits, false);

    private static Mood Plain(double films) => new(null, films, null, false);

    // A day on television: from 6, 12, 18 and 23. Some evenings of the week can be different. By day, what is for adults is left out.
    private static Func<DayOfWeek, int, Mood> Day(Mood morning, Mood afternoon, Mood evening, Mood night, params (DayOfWeek Day, Mood Evening)[] special) => (day, hour) => hour switch
    {
        < 6 or 23 => night,
        < 12 => morning with { Mild = true },
        < 18 => afternoon with { Mild = true },
        _ => special.Where(s => s.Day == day).Select(s => s.Evening).FirstOrDefault() ?? evening
    };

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
    public const string War = "war";
    public const string Western = "western";
    public const string History = "history";
    public const string Music = "music";

    private static readonly (string Part, string Kind)[] _words =
    [
        ("comedy", Comedy), ("drama", Drama), ("action", Action), ("adventure", Action), ("war", Action), ("western", Action),
        ("sci-fi", SciFi), ("science fiction", SciFi), ("fantasy", SciFi), ("crime", Crime), ("mystery", Crime), ("thriller", Crime),
        ("horror", Horror), ("romance", Romance), ("animation", Animation), ("cartoon", Animation), ("anime", Anime),
        ("family", Family), ("kids", Family), ("children", Family), ("documentary", Documentary),
        ("reality", Reality), ("talk", Reality), ("game show", Reality),
        ("war", War), ("western", Western), ("history", History), ("biography", History), ("music", Music),

        // German, French, Spanish, Italian, Dutch and Portuguese, where they are not the same.
        ("komödie", Comedy), ("comédie", Comedy), ("comedia", Comedy), ("commedia", Comedy), ("komedie", Comedy), ("comédia", Comedy),
        ("drame", Drama), ("dramma", Drama),
        ("acción", Action), ("azione", Action), ("actie", Action), ("ação", Action), ("abenteuer", Action), ("aventur", Action), ("avventura", Action), ("avontuur", Action),
        ("krieg", Action), ("guerr", Action), ("oorlog", Action), ("krieg", War), ("guerr", War), ("oorlog", War),
        ("science-fiction", SciFi), ("ciencia ficción", SciFi), ("fantascienza", SciFi), ("ficção científica", SciFi), ("fantasía", SciFi), ("fantasia", SciFi), ("fantastique", SciFi),
        ("krimi", Crime), ("crimen", Crime), ("misdaad", Crime), ("policier", Crime), ("mystère", Crime), ("misterio", Crime), ("mistero", Crime), ("mistério", Crime), ("suspens", Crime),
        ("horreur", Horror), ("terror", Horror), ("orrore", Horror),
        ("liebesfilm", Romance), ("romanti", Romance), ("romántic", Romance),
        ("animación", Animation), ("animazione", Animation), ("animatie", Animation), ("animação", Animation), ("zeichentrick", Animation),
        ("famili", Family), ("famille", Family), ("famigli", Family), ("família", Family), ("kinder", Family),
        ("dokumentar", Documentary), ("documental", Documentary), ("documentaire", Documentary), ("documentario", Documentary), ("documentário", Documentary),
        ("historie", History), ("histoire", History), ("historia", History), ("storia", History), ("história", History), ("geschiedenis", History),
        ("musik", Music), ("musique", Music), ("música", Music), ("musica", Music), ("muziek", Music)
    ];

    /// <summary>Whether a genre says something about the kind.</summary>
    public static bool Knows(string genre) => _words.Any(w => genre.Contains(w.Part, StringComparison.OrdinalIgnoreCase));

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
