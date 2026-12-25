using System.Globalization;
using System.Security.Cryptography;
using System.Text;

namespace Jellyfin.Plugin.Lounge.Channels;

/// <summary>A channel of the guide as it is kept with the schedule. One that was made for a library keeps its number.</summary>
public sealed record Shown(string Key, int Number, string Name, string About);

/// <summary>
/// Makes channels out of what a library happens to have a lot of: a subject, a mood, a decade, a kind of show, see <see cref="Groups"/>.
/// One series, a row of films that belong together, or one actor is never a channel, and only a part of one.
/// A small library gets few of them, as each one needs enough of its own.
/// </summary>
public static class Dynamic
{
    /// <summary>The most there are.</summary>
    public const int Most = 70;

    private const long Hour = 3_600_000;

    // How much of one may be on another. More than that is the same channel under another name.
    private const double Alike = 0.7;

    // What nearly everything is says little.
    private const double Nearly = 0.7;

    // How much of a channel may be films that belong together, or films with the same actor.
    private const double SameRow = 0.34;
    private const double SameStar = 0.5;

    /// <summary>What channels can be made of. Each has its own hundred in the guide, and a share of the places.</summary>
    /// <param name="Name">The start of the key.</param>
    /// <param name="From">Its first number.</param>
    /// <param name="Share">How many there are, unless others leave places over.</param>
    /// <param name="Titles">The fewest titles for one.</param>
    /// <param name="Hours">The fewest hours for one.</param>
    private sealed record Sort(string Name, int From, int Share, int Titles, int Hours);

    private sealed record Idea(Sort Sort, string Key, string Name, string About, List<Title> Titles, double Worth);

    private static readonly Sort _shows = new("show", 100, 12, 4, 20);
    private static readonly Sort _moods = new("mood", 200, 8, 8, 14);
    private static readonly Sort _casts = new("cast", 300, 8, 6, 10);
    private static readonly Sort _topics = new("topic", 400, 26, 6, 10);
    private static readonly Sort _blends = new("blend", 500, 12, 8, 14);
    private static readonly Sort _eras = new("era", 600, 12, 8, 14);
    private static readonly Sort _makers = new("maker", 700, 6, 6, 14);
    private static readonly Sort _regions = new("region", 800, 6, 5, 10);
    private static readonly Sort _others = new("genre", 900, 10, 6, 10);

    // Words that many names start with, without belonging together.
    private static readonly HashSet<string> _small = new(StringComparer.OrdinalIgnoreCase) { "the", "a", "an", "of", "and", "&", "in", "on", "to", "is", "my", "i", "at", "for", "with", "from", "it", "you", "your", "we", "or", "vs", "vs.", "de", "la", "le", "les", "der", "die", "das", "el", "un", "une" };

    /// <summary>The channels for a library. Those that it had before stay for as long as there is enough for them.</summary>
    /// <param name="library">Every title.</param>
    /// <param name="themed">The channels that are there already.</param>
    /// <param name="before">The channels of the last time.</param>
    /// <param name="year">The year that it is now.</param>
    public static List<(Channel Channel, List<Title> Titles)> For(IReadOnlyList<Title> library, IReadOnlyList<(Channel Channel, List<Title> Titles)> themed, IReadOnlyList<Shown> before, int year)
    {
        var family = Families(library);
        var known = before.ToDictionary(b => b.Key, StringComparer.Ordinal);
        var ideas = Ideas(library, year).Select(i => i with { Titles = Varied(i.Titles, family) }).Where(i => Enough(i, known.ContainsKey(i.Key) ? 0.7 : 1)).ToList();
        var names = themed.Select(t => t.Channel.Name).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var others = themed.Where(t => !t.Channel.Always).Select(t => t.Titles).ToList();
        var chosen = new List<Idea>();
        var often = new Dictionary<Guid, int>();

        // Each of them needs something to show while the others are on too.
        var room = library.Count / 4;

        foreach (var idea in ideas.Where(i => known.ContainsKey(i.Key)))
        {
            Take(idea, 1.5, 0.9);
        }

        // One of each sort in turn, the best first. What is left over goes to the sorts that have more.
        foreach (var share in (double[])[1, 1.5])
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
            var stays = known.ContainsKey(idea.Key);
            if (chosen.Count >= Most || chosen.Count(c => c.Sort == idea.Sort) >= idea.Sort.Share * share || names.Contains(idea.Name))
            {
                return false;
            }

            if (chosen.Count >= room
                || (!stays && idea.Titles.Count > library.Count * Nearly)
                || others.Exists(o => Same(o, idea.Titles, alike))
                || chosen.Exists(c => Same(c.Titles, idea.Titles, alike))
                || (!stays && idea.Titles.Count(t => often.GetValueOrDefault(t.Id) >= 5) * 2 > idea.Titles.Count))
            {
                return false;
            }

            names.Add(idea.Name);
            chosen.Add(idea);
            foreach (var title in idea.Titles)
            {
                often[title.Id] = often.GetValueOrDefault(title.Id) + 1;
            }

            return true;
        }
    }

    // Leaves out what is too much of the same: the films of one row beyond a third of the channel, and those of one actor beyond half.
    private static List<Title> Varied(List<Title> titles, Dictionary<Guid, List<string>> family)
    {
        var some = titles.OrderByDescending(t => t.Facts.Score).ThenBy(t => t.Id).ToList();
        while (Trim(t => family.GetValueOrDefault(t.Id) ?? [], SameRow) || Trim(t => t.Facts.Stars, SameStar))
        {
        }

        return some;

        // Takes the least liked of whatever there is the most of, until it is no longer too much. Two are never too many.
        bool Trim(Func<Title, IReadOnlyList<string>> what, double part)
        {
            var most = By(some, what).OrderByDescending(g => g.Titles.Count).ThenBy(g => g.Name, StringComparer.Ordinal).Select(g => g.Titles).FirstOrDefault() ?? [];
            if (most.Count <= Math.Max(2, some.Count * part))
            {
                return false;
            }

            var spare = Math.Min(most.Count - 2, (int)Math.Ceiling((most.Count - (some.Count * part)) / (1 - part)));
            some = some.Except(most.TakeLast(Math.Max(1, spare))).ToList();
            return true;
        }
    }

    // Which films and series belong together: by the collections, and by names that begin the same, as series are in no collection.
    private static Dictionary<Guid, List<string>> Families(IReadOnlyList<Title> library) =>
        By(library, t => [.. t.Facts.Sets.Select(Plain), .. Starts(t.Facts.Name)])
            .Where(g => g.Titles.Count > 1)
            .SelectMany(g => g.Titles, (g, t) => (t.Id, g.Name))
            .GroupBy(x => x.Id)
            .ToDictionary(g => g.Key, g => g.Select(x => x.Name).ToList());

    // Lists that differ much in length cannot be the same, which is quick to see.
    private static bool Same(List<Title> one, List<Title> other, double alike) =>
        Math.Min(one.Count, other.Count) > alike * Math.Max(one.Count, other.Count) && Lineup.Overlap(one, other) > alike;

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

            made.Add((new Channel(idea.Key, number, idea.Name, idea.About, _ => true, Lineup.Usual), idea.Titles));
        }

        return made;
    }

    private static IEnumerable<Idea> Ideas(IReadOnlyList<Title> library, int year)
    {
        var films = library.Where(t => t.Film).ToList();
        var series = library.Where(t => !t.Film && t.Parts.Count >= 4 && !t.Is(Kinds.Documentary)).ToList();
        foreach (var (name, about, fits) in Groups.Shows)
        {
            yield return Make(_shows, name, about, series.Where(t => fits(t, year)).ToList());
        }

        foreach (var decade in series.Where(t => t.Year >= 1950).GroupBy(t => t.Year / 10 * 10))
        {
            yield return Make(_shows, Decade(decade.Key) + " TV", $"Series that began between {decade.Key} and {decade.Key + 9}", [.. decade]);
        }

        foreach (var (name, about, fits) in Groups.Moods)
        {
            yield return Make(_moods, name, about, films.Where(fits).ToList());
        }

        var rows = films.SelectMany(t => t.Facts.Sets.Select(Plain).Distinct(), (t, row) => (Title: t, Row: row)).GroupBy(x => x.Row, x => x.Title, StringComparer.OrdinalIgnoreCase).Where(g => g.Count() > 1).ToList();
        yield return Make(_moods, "Where It All Began", "The first film of everything that got a sequel", rows.Select(g => g.MinBy(t => t.Year)!).Distinct().ToList());
        yield return Make(_moods, "Sequel Season", "Nobody stops after one", rows.SelectMany(g => g.OrderBy(t => t.Year).Skip(1)).Distinct().ToList());

        foreach (var (name, about, direct, who) in Groups.People)
        {
            // One or two of them are not a group.
            IEnumerable<string> Of(Title t) => (direct ? t.Facts.Directors : t.Facts.Stars).Where(who.Contains);
            var some = films.Where(t => Of(t).Any() && (!name.StartsWith("80s", StringComparison.Ordinal) || t.Year is >= 1976 and < 1998)).ToList();
            var there = some.SelectMany(Of).GroupBy(n => n).ToList();
            if (there.Count >= 3 && there.Max(g => g.Count()) <= some.Count * 0.6)
            {
                yield return Make(_casts, name, about, some);
            }
        }

        // Whoever a library has a lot of, also when no list knows them.
        yield return Make(_casts, "Familiar Faces", "The actors that turn up again and again here", Often(films, t => t.Facts.Stars));
        yield return Make(_casts, "The Usual Directors", "Whoever made the most of what is here", Often(films, t => t.Facts.Directors));

        foreach (var (name, about, words) in Groups.Subjects)
        {
            yield return Make(_topics, name, about, library.Where(t => !t.Is(Kinds.Documentary)).Where(Lineup.About(words)).ToList());
        }

        foreach (var (name, about, one, other) in Groups.Pairs)
        {
            yield return Make(_blends, name, about, library.Where(t => t.Is(one) && t.Is(other) && !t.Is(Kinds.Anime, Kinds.Documentary)).ToList());
        }

        foreach (var decade in library.Where(t => t.Year >= 1920).GroupBy(t => t.Year / 10 * 10))
        {
            var name = Decade(decade.Key);
            yield return Make(_eras, "The " + name, $"Films and series from {decade.Key} to {decade.Key + 9}", [.. decade]);
            foreach (var (genre, kind) in Groups.Genres)
            {
                yield return Make(_eras, $"{name} {genre}", $"{genre} from {decade.Key} to {decade.Key + 9}", decade.Where(t => t.Is(kind) && !t.Is(Kinds.Anime, Kinds.Documentary)).ToList());
            }
        }

        foreach (var (name, about, film, who) in Groups.Makers)
        {
            yield return Make(_makers, name, about, library.Where(t => t.Film == film && !t.Is(Kinds.Anime) && t.Facts.Studios.Any(s => who.Any(w => (s + " ").StartsWith(w + " ", StringComparison.OrdinalIgnoreCase)))).ToList());
        }

        // Many American films are partly made elsewhere. Those do not count, and neither does what Europe made together with Britain.
        foreach (var (name, about, places) in Groups.Regions)
        {
            var english = places.Any(Lineup.English);
            yield return Make(_regions, name, about, library.Where(t => !t.Is(Kinds.Anime) && t.Facts.Places.Any(places.Contains) && !t.Facts.Places.Any(p => english ? !places.Contains(p) && Lineup.English(p) : Lineup.English(p))).ToList());
        }

        // Genres that Lounge does not know, such as those that someone thought of. They keep their own names.
        foreach (var (name, titles) in By(library, t => t.Facts.Genres.Where(g => !Kinds.Knows(g)).ToList()))
        {
            yield return Make(_others, name, $"Everything under {name}", titles);
        }
    }

    private static string Decade(int first) => first < 2000 ? $"{first % 100}s" : $"{first}s";

    // The films of up to ten people who made the most of them, as long as that is not half of all. With fewer than three it is not a group.
    private static List<Title> Often(List<Title> films, Func<Title, IReadOnlyList<string>> who)
    {
        var most = By(films, who).Where(g => g.Titles.Count >= 3).OrderByDescending(g => g.Titles.Count).ThenBy(g => g.Name, StringComparer.Ordinal).Take(10).ToList();
        for (var n = most.Count; n >= 3; n--)
        {
            var some = most.Take(n).SelectMany(g => g.Titles).Distinct().ToList();
            if (some.Count * 2 <= films.Count)
            {
                return some;
            }
        }

        return [];
    }

    private static Idea Make(Sort sort, string name, string about, List<Title> titles) =>
        new(sort, sort.Name + "-" + Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(name.ToLowerInvariant())))[..12], name, about, titles, titles.Count + (titles.Select(t => t.Facts.Score).DefaultIfEmpty().Average() / 10));

    private static IEnumerable<(string Name, List<Title> Titles)> By(IEnumerable<Title> titles, Func<Title, IReadOnlyList<string>> what) =>
        titles.SelectMany(t => what(t).Where(n => !string.IsNullOrWhiteSpace(n)).Distinct(StringComparer.OrdinalIgnoreCase), (t, n) => (Title: t, Name: n))
            .GroupBy(x => x.Name.Trim(), StringComparer.OrdinalIgnoreCase)
            .Select(g => (g.First().Name.Trim(), g.Select(x => x.Title).ToList()));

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
