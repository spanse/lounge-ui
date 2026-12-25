using System.Globalization;
using System.Security.Cryptography;
using System.Text;

namespace Jellyfin.Plugin.Lounge.Channels;

/// <summary>A channel of the guide as it is kept with the schedule. One that was made for a library keeps its number.</summary>
public sealed record Shown(string Key, int Number, string Name, string About);

/// <summary>
/// Makes channels out of what a library happens to have a lot of: a long series, films that belong together, an actor, a subject, a decade.
/// A small library gets few of them, as each one needs enough of its own.
/// </summary>
public static class Dynamic
{
    /// <summary>The most there are.</summary>
    public const int Most = 70;

    private const long Hour = 3_600_000;

    // How much of one may be on another. More than that is the same channel under another name.
    private const double Alike = 0.7;

    /// <summary>What channels can be made of. Each has its own hundred in the guide, and a share of the places.</summary>
    /// <param name="Name">The start of the key.</param>
    /// <param name="From">Its first number.</param>
    /// <param name="Share">How many there are, unless others leave places over.</param>
    /// <param name="Titles">The fewest titles for one.</param>
    /// <param name="Hours">The fewest hours for one.</param>
    private sealed record Sort(string Name, int From, int Share, int Titles, int Hours);

    private sealed record Idea(Sort Sort, string Key, string Name, string About, List<Title> Titles, double Worth);

    private static readonly Sort _series = new("series", 100, 24, 1, 10);
    private static readonly Sort _sets = new("set", 200, 12, 3, 8);
    private static readonly Sort _stars = new("star", 300, 10, 5, 8);
    private static readonly Sort _directors = new("director", 350, 5, 5, 8);
    private static readonly Sort _topics = new("topic", 400, 12, 6, 10);
    private static readonly Sort _blends = new("blend", 500, 10, 8, 14);
    private static readonly Sort _eras = new("era", 600, 12, 8, 14);
    private static readonly Sort _studios = new("studio", 700, 8, 8, 14);
    private static readonly Sort _places = new("place", 800, 5, 6, 12);

    private static readonly (string Name, string About, string[] Words)[] _subjects =
    [
        ("Time Travel", "Yesterday, tomorrow and back again", ["time travel", "time machine", "time loop"]),
        ("Dystopia", "The future did not go well", ["dystopia", "post-apocalyptic", "cyberpunk", "totalitarian"]),
        ("Zombies", "They are slow, but there are many", ["zombie", "undead"]),
        ("Vampires", "Best watched after sunset", ["vampire", "dracula"]),
        ("Robots & AI", "Machines with ideas of their own", ["robot", "artificial intelligence", "android", "cyborg"]),
        ("Magic & Dragons", "Wizards, quests and very old swords", ["magic", "dragon", "wizard", "witch", "sword and sorcery", "elf", "elves"]),
        ("Martial Arts", "Settled by hand", ["martial arts", "kung fu", "samurai", "ninja", "karate"]),
        ("On the Road", "It is about the journey", ["road trip", "road movie", "car chase", "truck"]),
        ("High School", "Lockers, crushes and detention", ["high school", "school", "teen movie", "coming of age"]),
        ("Serial Killers", "Lock the door first", ["serial killer", "psychopath", "slasher"]),
        ("On the High Seas", "Pirates, ships and submarines", ["pirate", "submarine", "shipwreck", "sailor", "naval"]),
        ("Courtroom", "All rise", ["courtroom", "lawyer", "trial", "attorney"]),
        ("Behind Bars", "Getting in was the easy part", ["prison", "jail", "convict"]),
        ("Gangsters", "Family business", ["gangster", "mafia", "mobster", "organized crime", "yakuza"]),
        ("Revenge", "It was personal", ["revenge", "vengeance", "vigilante", "assassin", "hitman"]),
        ("Holding Out", "Alone against all of nature", ["survival", "wilderness", "stranded", "deserted island", "disaster"]),
        ("Buddies", "Two who should not get along, and do", ["buddy", "friendship", "bromance"]),
        ("Based on a True Story", "More or less how it went", ["based on true story", "based on a true story", "biography", "historical figure"]),
        ("From the Page", "They read the book first", ["based on novel", "based on young adult novel", "based on play", "based on short story"]),
        ("From the Comics", "Panel by panel", ["based on comic", "based on graphic novel", "based on manga"]),
        ("Press Start", "Video games that left the console", ["based on video game", "video game"]),
        ("Haunted", "Something is in the house", ["haunted", "ghost", "possession", "exorcism", "demon"]),
        ("Creatures Great & Small", "Dogs, horses and other good company", ["dog", "horse", "talking animal", "cat", "penguin", "anthropomorphism"]),
        ("Game Day", "Underdogs, rivals and the final whistle", ["sport", "boxing", "football", "baseball", "basketball", "hockey", "soccer", "racing", "olympic"]),
        ("Hospital", "The doctor will see you now", ["hospital", "doctor", "surgeon", "medical"]),
        ("In the Kitchen", "Not on an empty stomach", ["cooking", "chef", "restaurant", "food"]),
        ("Weddings", "Something always goes wrong", ["wedding", "bride", "marriage"]),
        ("New York", "The city is in all of them", ["new york"]),
        ("London", "Mind the gap", ["london"]),
        ("Small Towns", "Everybody knows everybody", ["small town", "village"]),
        ("Parodies", "They are not taking this seriously", ["parody", "spoof", "satire", "mockumentary"])
    ];

    private static readonly (string Name, string About, string One, string Other)[] _pairs =
    [
        ("Romantic Comedy", "They hate each other at first", Kinds.Romance, Kinds.Comedy),
        ("Action Comedy", "Punches and punchlines", Kinds.Action, Kinds.Comedy),
        ("Sci-Fi Horror", "It came from somewhere else", Kinds.SciFi, Kinds.Horror),
        ("Sci-Fi Action", "Big ideas, bigger explosions", Kinds.SciFi, Kinds.Action),
        ("Crime Drama", "Nobody comes out of it clean", Kinds.Crime, Kinds.Drama),
        ("Action Thrillers", "The clock is ticking", Kinds.Action, Kinds.Crime),
        ("Dark Comedy", "You should not be laughing", Kinds.Crime, Kinds.Comedy),
        ("Horror Comedy", "Scream, then laugh", Kinds.Horror, Kinds.Comedy),
        ("Romantic Drama", "Bring tissues", Kinds.Romance, Kinds.Drama),
        ("Dramedy", "A little of both", Kinds.Drama, Kinds.Comedy),
        ("Animated Adventures", "Drawn, and drawn into something", Kinds.Animation, Kinds.Action),
        ("Animated Comedy", "Drawn that way", Kinds.Animation, Kinds.Comedy),
        ("Psychological Horror", "It may all be in their head", Kinds.Horror, Kinds.Crime),
        ("Family Adventures", "For everyone on the sofa", Kinds.Family, Kinds.Action),
        ("Historical Drama", "Costumes and consequences", Kinds.History, Kinds.Drama)
    ];

    private static readonly (string Name, string Kind)[] _genres =
    [
        ("Comedy", Kinds.Comedy), ("Drama", Kinds.Drama), ("Action", Kinds.Action), ("Sci-Fi", Kinds.SciFi), ("Thrillers", Kinds.Crime),
        ("Horror", Kinds.Horror), ("Romance", Kinds.Romance), ("Animation", Kinds.Animation), ("Family", Kinds.Family)
    ];

    // Words that many names start with, without belonging together.
    private static readonly HashSet<string> _small = new(StringComparer.OrdinalIgnoreCase) { "the", "a", "an", "of", "and", "&", "in", "on", "to", "is", "my", "i", "at", "for", "with", "from", "it", "you", "your", "we", "or", "vs", "vs.", "de", "la", "le", "les", "der", "die", "das", "el", "un", "une" };

    /// <summary>The channels for a library. Those that it had before stay for as long as there is enough for them.</summary>
    /// <param name="library">Every title.</param>
    /// <param name="themed">The channels that are there already.</param>
    /// <param name="before">The channels of the last time.</param>
    public static List<(Channel Channel, List<Title> Titles)> For(IReadOnlyList<Title> library, IReadOnlyList<(Channel Channel, List<Title> Titles)> themed, IReadOnlyList<Shown> before)
    {
        var known = before.ToDictionary(b => b.Key, StringComparer.Ordinal);
        var ideas = Ideas(library).Where(i => Enough(i, known.ContainsKey(i.Key) ? 0.7 : 1)).ToList();
        var names = themed.Select(t => t.Channel.Name).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var others = themed.Where(t => !t.Channel.Always).Select(t => t.Titles).ToList();
        var chosen = new List<Idea>();
        var often = new Dictionary<Guid, int>();

        // Each of them needs something to show while the others are on too.
        var room = library.Count / 4;

        foreach (var idea in ideas.Where(i => known.ContainsKey(i.Key)))
        {
            Take(idea, 2.5, 0.9);
        }

        // One of each sort in turn, the best first. What is left over goes to the sorts that have more.
        foreach (var share in (double[])[1, 2.5])
        {
            var waiting = ideas.Where(i => !chosen.Contains(i)).GroupBy(i => i.Sort).OrderBy(g => g.Key.From).Select(g => new Queue<Idea>(g.OrderByDescending(i => i.Worth).ThenBy(i => i.Key, StringComparer.Ordinal))).ToList();
            while (chosen.Count < Most && waiting.Exists(w => w.Count > 0))
            {
                foreach (var queue in waiting)
                {
                    while (queue.TryDequeue(out var next) && !Take(next, share, Alike))
                    {
                    }
                }
            }
        }

        return Number(chosen, known);

        bool Take(Idea idea, double share, double alike)
        {
            var alone = idea.Sort == _series;
            var stays = known.ContainsKey(idea.Key);
            if (chosen.Count >= Most || chosen.Count(c => c.Sort == idea.Sort) >= idea.Sort.Share * share || names.Contains(idea.Name))
            {
                return false;
            }

            if (!alone && (chosen.Count(c => c.Sort != _series) >= room
                || others.Exists(o => Lineup.Overlap(o, idea.Titles) > alike)
                || chosen.Exists(c => Lineup.Overlap(c.Titles, idea.Titles) > alike || (!stays && c.Sort == _sets && Inside(idea.Titles, c.Titles) >= 0.8))
                || (!stays && idea.Titles.Count(t => often.GetValueOrDefault(t.Id) >= 4) * 2 > idea.Titles.Count)))
            {
                return false;
            }

            names.Add(idea.Name);
            chosen.Add(idea);
            foreach (var title in idea.Titles.Where(_ => !alone))
            {
                often[title.Id] = often.GetValueOrDefault(title.Id) + 1;
            }

            return true;
        }
    }

    private static double Inside(List<Title> some, List<Title> others)
    {
        var ids = others.Select(t => t.Id).ToHashSet();
        return some.Count(t => ids.Contains(t.Id)) / (double)some.Count;
    }

    private static bool Enough(Idea idea, double part) => idea.Titles.Count >= idea.Sort.Titles * part && idea.Titles.Sum(t => t.Milliseconds) >= idea.Sort.Hours * part * Hour;

    // By name at first. Whatever comes later gets the next number that is free, so that nobody has to look for a channel again.
    private static List<(Channel Channel, List<Title> Titles)> Number(List<Idea> chosen, Dictionary<string, Shown> known)
    {
        var taken = chosen.Where(c => known.ContainsKey(c.Key)).Select(c => known[c.Key].Number).ToHashSet();
        var made = new List<(Channel Channel, List<Title> Titles)>();
        foreach (var idea in chosen.OrderBy(c => c.Sort.From).ThenBy(c => c.Name, StringComparer.OrdinalIgnoreCase))
        {
            var number = idea.Sort.From;
            if (known.TryGetValue(idea.Key, out var was))
            {
                number = was.Number;
            }
            else
            {
                while (!taken.Add(number))
                {
                    number++;
                }
            }

            var one = idea.Sort == _series;
            made.Add((new Channel(idea.Key, number, idea.Name, idea.About, _ => true, one ? (_, _) => new Mood(null, 0, null, false) : Lineup.Usual, one), idea.Titles));
        }

        return made;
    }

    private static IEnumerable<Idea> Ideas(IReadOnlyList<Title> library)
    {
        var films = library.Where(t => t.Film).ToList();
        foreach (var series in library.Where(t => !t.Film && t.Parts.Count >= 13 && t.Facts.Name.Length > 0))
        {
            // Long ones that people like come first.
            yield return new Idea(_series, "series-" + series.Id.ToString("N"), series.Facts.Name, $"Nothing but {series.Facts.Name}, in order", [series], Math.Log(series.Milliseconds / (double)Hour) * (series.Facts.Score > 0 ? series.Facts.Score : 6));
        }

        foreach (var (name, titles) in Sets(library))
        {
            yield return Make(_sets, name, $"Everything from {name}", titles);
        }

        foreach (var (name, titles) in By(films, t => t.Facts.Stars))
        {
            yield return Make(_stars, name, $"Films with {name}", titles);
        }

        foreach (var (name, titles) in By(films, t => t.Facts.Directors))
        {
            yield return Make(_directors, name + " Presents", $"Films by {name}", titles);
        }

        foreach (var (name, about, words) in _subjects)
        {
            yield return Make(_topics, name, about, library.Where(t => !t.Is(Kinds.Documentary)).Where(Lineup.About(words)).ToList());
        }

        foreach (var (name, about, one, other) in _pairs)
        {
            yield return Make(_blends, name, about, library.Where(t => t.Is(one) && t.Is(other) && !t.Is(Kinds.Anime, Kinds.Documentary)).ToList());
        }

        foreach (var decade in library.Where(t => t.Year >= 1920).GroupBy(t => t.Year / 10 * 10))
        {
            var name = decade.Key < 2000 ? $"{decade.Key % 100}s" : $"{decade.Key}s";
            yield return Make(_eras, "The " + name, $"Films and series from {decade.Key} to {decade.Key + 9}", [.. decade]);
            foreach (var (genre, kind) in _genres)
            {
                yield return Make(_eras, $"{name} {genre}", $"{genre} from {decade.Key} to {decade.Key + 9}", decade.Where(t => t.Is(kind) && !t.Is(Kinds.Anime, Kinds.Documentary)).ToList());
            }
        }

        // One that made a large part of the library says little about what is on.
        foreach (var (name, titles) in By(library, t => t.Facts.Studios).Where(s => s.Titles.Count * 4 <= library.Count))
        {
            yield return Make(_studios, name, $"Made or first shown by {name}", titles);
        }

        foreach (var (name, titles) in By(library.Where(t => !t.Is(Kinds.Anime)), t => t.Facts.Places.Where(p => p.Length > 3 && !Lineup.English(p)).ToList()))
        {
            yield return Make(_places, "From " + name, $"Films and series from {name}", titles);
        }
    }

    private static Idea Make(Sort sort, string name, string about, List<Title> titles) =>
        new(sort, sort.Name + "-" + Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(name.ToLowerInvariant())))[..12], name, about, titles, titles.Count + (titles.Select(t => t.Facts.Score).DefaultIfEmpty().Average() / 10));

    private static IEnumerable<(string Name, List<Title> Titles)> By(IEnumerable<Title> titles, Func<Title, IReadOnlyList<string>> what) =>
        titles.SelectMany(t => what(t).Where(n => !string.IsNullOrWhiteSpace(n)).Distinct(StringComparer.OrdinalIgnoreCase), (t, n) => (Title: t, Name: n))
            .GroupBy(x => x.Name.Trim(), StringComparer.OrdinalIgnoreCase)
            .Select(g => (g.First().Name.Trim(), g.Select(x => x.Title).ToList()));

    // What belongs together: by the collections, and by names that begin the same, as series are in no collection.
    private static IEnumerable<(string Name, List<Title> Titles)> Sets(IReadOnlyList<Title> library)
    {
        var sets = new Dictionary<string, List<Title>>(StringComparer.OrdinalIgnoreCase);
        void Add(string name, IEnumerable<Title> titles)
        {
            sets.TryAdd(name, []);
            sets[name] = sets[name].Union(titles).ToList();
        }

        foreach (var (name, titles) in By(library, t => t.Facts.Sets.Select(Plain).ToList()))
        {
            Add(name, titles);
        }

        foreach (var (start, some) in By(library, t => Starts(t.Facts.Name).ToList()).Where(g => g.Titles.Count >= 3))
        {
            // With two words or more, it can also be in the middle, as in The Spectacular Spider-Man.
            var clear = start.Contains(' ', StringComparison.Ordinal) || start.Contains('-', StringComparison.Ordinal);
            Add(Whole(start, some), clear ? library.Where(t => Holds(t.Facts.Name, start)) : some);
        }

        return sets.Select(s => (s.Key, s.Value));
    }

    // Mission: Impossible, and not Mission, when all of them go on the same after the colon.
    private static string Whole(string start, List<Title> titles)
    {
        if (!titles.All(t => t.Facts.Name.StartsWith(start + ":", StringComparison.OrdinalIgnoreCase)))
        {
            return start;
        }

        var names = titles.Select(t => t.Facts.Name.Split(' ', StringSplitOptions.RemoveEmptyEntries)).ToList();
        var same = names[0].TakeWhile((word, i) => names.All(n => i < n.Length && string.Equals(n[i], word, StringComparison.OrdinalIgnoreCase)));
        return string.Join(' ', same).Trim(' ', '-', ':', ',');
    }

    private static bool Holds(string name, string words)
    {
        var at = name.IndexOf(words, StringComparison.OrdinalIgnoreCase);
        return at >= 0 && (at == 0 || !char.IsLetterOrDigit(name[at - 1])) && (at + words.Length == name.Length || !char.IsLetterOrDigit(name[at + words.Length]));
    }

    private static string Plain(string set)
    {
        var name = set;
        foreach (var end in (string[])[" Collection", " Filmreihe", " Series", " Saga"])
        {
            name = name.EndsWith(end, StringComparison.OrdinalIgnoreCase) ? name[..^end.Length] : name;
        }

        return name.StartsWith("The ", StringComparison.OrdinalIgnoreCase) && name.Length == 4 ? set : name.Trim(' ', '-', ':');
    }

    // Star Trek for Star Trek: Picard and Star Trek Beyond.
    private static IEnumerable<string> Starts(string name)
    {
        var colon = name.IndexOf(':', StringComparison.Ordinal);
        if (colon >= 4)
        {
            yield return name[..colon].Trim();
        }

        var words = name.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        if (words.Length >= 2 && !_small.Contains(words[0]) && !_small.Contains(words[1]) && !words[1].All(c => char.IsDigit(c) || char.IsPunctuation(c)) && words[0].Length + words[1].Length >= 7)
        {
            yield return (words[0] + " " + words[1]).TrimEnd(':', ',', '.', '!', '-').ToString(CultureInfo.InvariantCulture);
        }

        // Numbered films: Dumb, Rocky and Rocky II.
        if (words.Length >= 1 && words[0].Length >= 4 && !_small.Contains(words[0]) && (words.Length == 1 || words[1].All(c => char.IsDigit(c) || c is 'I' or 'V' or 'X')))
        {
            yield return words[0].TrimEnd(':');
        }
    }
}
