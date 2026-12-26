using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

namespace Jellyfin.Plugin.Lounge.RadioPlayer;

/// <summary>A song of the library.</summary>
/// <param name="Year">When it came out, or 0.</param>
/// <param name="Added">When it came into the library.</param>
public sealed record Song(Guid Id, string Name, string Artist, string Album, IReadOnlyList<string> Genres, int Year, long Milliseconds, DateTime Added);

/// <summary>A song with its place in time. Times are in milliseconds since 1970.</summary>
public sealed record Airing(Song Song, long Start, long End);

/// <summary>
/// A station that plays songs of the library without end. What is on is worked out from the time alone, so everyone who hears the same songs hears
/// them at the same moment, also after a restart, and nothing has to be kept.
/// </summary>
/// <param name="Key">What the page calls it.</param>
/// <param name="Name">Its name.</param>
/// <param name="About">A line about it.</param>
/// <param name="Dial">A short word for it, such as 80s, or null.</param>
/// <param name="Songs">What it plays.</param>
public sealed record MusicStation(string Key, string Name, string About, string? Dial, IReadOnlyList<Song> Songs)
{
    private readonly long _length = Songs.Sum(s => s.Milliseconds);

    // The last order that was worked out, as the same one is asked for over and over.
    private Tuple<long, List<Song>>? _last;

    /// <summary>What is on at a time, and what follows it.</summary>
    public IEnumerable<Airing> From(long time)
    {
        for (var round = time / _length; ; round++)
        {
            var at = round * _length;
            foreach (var song in Order(round))
            {
                var end = at + song.Milliseconds;
                if (end > time)
                {
                    yield return new Airing(song, at, end);
                }

                at = end;
            }
        }
    }

    // Every round has every song once. The first half of a round is always the same half of the songs, so nothing comes back right away.
    private List<Song> Order(long round)
    {
        if (_last is { } last && last.Item1 == round)
        {
            return last.Item2;
        }

        var halves = Shuffled(Songs.OrderBy(s => s.Id), string.Empty);
        var middle = (halves.Count + 1) / 2;
        List<Song> order = [.. Spread(halves[..middle], round + " a"), .. Spread(halves[middle..], round + " b")];
        _last = Tuple.Create(round, order);
        return order;
    }

    // The songs of an artist are spread out evenly, each a little beside its place.
    private List<Song> Spread(List<Song> songs, string round)
    {
        var random = Chance(round);
        var spread = songs.GroupBy(s => s.Artist, StringComparer.OrdinalIgnoreCase).SelectMany(g =>
        {
            var own = g.ToArray();
            random.Shuffle(own);
            var first = random.NextDouble();
            return own.Select((song, i) => (Song: song, At: (i + (first * 0.8) + (random.NextDouble() * 0.2)) / own.Length));
        }).OrderBy(s => s.At).Select(s => s.Song).ToList();
        for (var i = 1; i < spread.Count - 1; i++)
        {
            if (Same(spread[i], spread[i - 1]) && !Same(spread[i + 1], spread[i - 1]))
            {
                (spread[i], spread[i + 1]) = (spread[i + 1], spread[i]);
            }
        }

        return spread;
    }

    private static bool Same(Song a, Song b) => string.Equals(a.Artist, b.Artist, StringComparison.OrdinalIgnoreCase);

    private List<Song> Shuffled(IEnumerable<Song> songs, string round)
    {
        var all = songs.ToArray();
        Chance(round).Shuffle(all);
        return [.. all];
    }

    // The same for the same station and round, on every start.
    private Random Chance(string round) => new(BitConverter.ToInt32(SHA256.HashData(Encoding.UTF8.GetBytes(Key + " " + round))));
}

/// <summary>Makes stations out of what a music library has a lot of: kinds of music, decades, and genres of its own. An artist is never a station.</summary>
public static class MusicStations
{
    /// <summary>The most there are, without playlists.</summary>
    public const int Most = 24;

    // The fewest for a station.
    private const int Fewest = 20, Artists = 4;
    private const long Shortest = 3_600_000;

    // How much of a station may be on another one. More than that is the same station under another name.
    private const double Alike = 0.8;

    // Each with the starts of words that its genres have, or a whole word when there is a space after it. English, German, French, Spanish, Italian, Dutch and Portuguese.
    private static readonly (string Key, string Name, string[] Words)[] _kinds =
    [
        ("rock", "Rock", ["rock", "grunge", "punk", "britpop", "shoegaze"]),
        ("pop", "Pop", ["pop", "synthpop", "electropop", "britpop", "schlager", "chanson", "variété"]),
        ("hiphop", "Hip-Hop", ["hip hop", "hiphop", "rap", "trap", "grime"]),
        ("electronic", "Electronic", ["electro", "elektro", "eletr", "elettro", "techno", "house", "trance", "edm", "dubstep", "drum bass", "drum n bass", "drum and bass", "dance ", "synthwave", "downtempo"]),
        ("soul", "Soul, Funk & R&B", ["soul", "funk", "r b", "rnb", "rhythm and blues", "motown", "disco", "gospel"]),
        ("jazz", "Jazz & Blues", ["jazz", "blues", "swing", "bebop", "big band", "bossa"]),
        ("classical", "Classical", ["classical", "klassi", "classique", "clásica", "clásico", "classica", "clássica", "baroque", "barock", "opera", "oper ", "orchestra", "symphon", "chamber"]),
        ("country", "Country & Folk", ["country", "folk", "bluegrass", "americana", "singer songwriter", "celtic"]),
        ("metal", "Metal", ["metal", "metalcore", "thrash"]),
        ("latin", "Latin", ["latin", "salsa", "reggaeton", "bachata", "cumbia", "tango", "samba", "sertanejo", "ranchera", "merengue"]),
        ("reggae", "Reggae & Ska", ["reggae", "ska ", "dub ", "dancehall", "rocksteady"]),
        ("calm", "Calm", ["ambient", "chill", "lounge", "new age", "easy listening", "meditat", "acoustic", "lo fi", "lofi", "downtempo"]),
        ("screen", "Film & Stage", ["soundtrack", "score ", "musical", "film", "ost ", "original cast", "bande originale", "colonna sonora"]),
        ("world", "World", ["world", "afrobeat", "afro", "weltmusik", "flamenco", "fado", "klezmer", "highlife"])
    ];

    private static readonly string[] _holiday = ["christmas", "xmas", "weihnacht", "noël", "navidad", "natale ", "kerst"];
    private static readonly string[] _young = ["children", "kids", "kinder", "nursery", "enfant", "infantil", "bambini"];
    private static readonly string[] _spoken = ["audiobook", "audio book", "podcast", "spoken", "speech", "hörbuch", "hörspiel", "comedy", "sound effect"];

    /// <summary>The stations of a library, in the order in which they are listed.</summary>
    /// <param name="library">Every song that can be played.</param>
    /// <param name="now">The time now.</param>
    public static List<MusicStation> For(IReadOnlyList<Song> library, DateTime now)
    {
        var music = library.Where(s => !Has(s.Genres, _spoken)).ToList();
        // By the name of the album too: such songs are often called pop.
        var holiday = music.Where(s => Has([.. s.Genres, s.Album], _holiday) || Has(s.Genres, ["holiday"])).ToList();
        var young = music.Except(holiday).Where(s => Has(s.Genres, _young)).ToList();
        var usual = music.Except(holiday).Except(young).ToList();

        var chosen = new List<MusicStation>();
        if (usual.Count >= 3)
        {
            chosen.Add(new("mix", "Lounge Mix", "A bit of everything you have", null, usual));
        }

        if (now is { Month: 12 } or { Month: 11, Day: >= 20 })
        {
            Take([Make("holiday", "Holidays", null, holiday)], 1);
        }

        var recent = usual.Where(s => s.Added > now.AddDays(-60)).ToList();
        Take(recent.Count * 2 < usual.Count ? [Make("new", "New Arrivals", null, recent)] : [], 1);

        var kinds = _kinds.Select(k => (k.Key, k.Name, Songs: usual.Where(s => Has(s.Genres, k.Words)).ToList())).ToList();
        var eras = usual.Where(s => s.Year is >= 1920 and < 2100).GroupBy(s => s.Year / 10 * 10).ToList();
        Take(kinds.Select(k => Make("kind-" + k.Key, k.Name, null, k.Songs)), 10);
        Take(eras.Select(e => Make("era-" + e.Key, "The " + Decade(e.Key), Decade(e.Key), [.. e])), 7);
        Take(kinds.SelectMany(k => eras.Select(e => Make($"blend-{e.Key}-{k.Key}", Decade(e.Key) + " " + k.Name, Decade(e.Key), k.Songs.Where(s => s.Year / 10 * 10 == e.Key).ToList()))), 5);
        // The names that this library gives them.
        Take(usual.SelectMany(s => s.Genres.DistinctBy(Bare), (s, g) => (Song: s, Genre: g)).GroupBy(x => Bare(x.Genre), StringComparer.Ordinal).Where(g => g.Key.Length > 0)
            .Select(g => Make("genre-" + g.Key.Replace(' ', '-'), g.GroupBy(x => x.Genre, StringComparer.Ordinal).OrderByDescending(n => n.Count()).ThenBy(n => n.Key, StringComparer.Ordinal).First().Key, null, g.Select(x => x.Song).ToList())), 7);
        Take([Make("young", "For Children", null, young)], 1);
        return [.. chosen.OrderBy(s => Rank(s.Key))];

        // The largest first, and none that is nearly the same as one before it.
        void Take(IEnumerable<MusicStation> ideas, int most)
        {
            foreach (var idea in ideas.Where(Enough).OrderByDescending(i => i.Songs.Count).ThenBy(i => i.Key, StringComparer.Ordinal))
            {
                if (most > 0 && chosen.Count < Most && !chosen.Exists(c => string.Equals(c.Name, idea.Name, StringComparison.OrdinalIgnoreCase) || Same(c.Songs, idea.Songs)))
                {
                    chosen.Add(idea);
                    most--;
                }
            }
        }
    }

    /// <summary>A station that plays a playlist, or null when there is too little in it.</summary>
    public static MusicStation? Of(Guid id, string name, IReadOnlyList<Song> songs) => songs.Count < 3 ? null : new("list-" + id.ToString("N"), name, Names(songs), null, songs);

    private static MusicStation Make(string key, string name, string? dial, List<Song> songs)
    {
        var some = Varied(songs);
        return new(key, name, Names(some), dial, some);
    }

    // No artist has more than a third of a station.
    private static List<Song> Varied(List<Song> songs)
    {
        var some = songs.DistinctBy(s => s.Id).ToList();
        while (true)
        {
            // Leaving some out makes the station smaller, so an artist who was within a third can then have too many.
            var own = some.GroupBy(s => s.Artist, StringComparer.OrdinalIgnoreCase).MaxBy(g => g.Count())?.ToList() ?? [];
            var most = Math.Max(2, (some.Count - own.Count) / 2);
            if (own.Count <= most)
            {
                return some;
            }

            var extra = own.OrderBy(s => s.Id).Skip(most).Select(s => s.Id).ToHashSet();
            some.RemoveAll(s => extra.Contains(s.Id));
        }
    }

    private static bool Enough(MusicStation station) => station.Songs.Count >= Fewest && station.Songs.Sum(s => s.Milliseconds) >= Shortest
        && station.Songs.Select(s => s.Artist).Distinct(StringComparer.OrdinalIgnoreCase).Take(Artists).Count() == Artists;

    private static bool Same(IReadOnlyList<Song> a, IReadOnlyList<Song> b)
    {
        var (few, many) = a.Count < b.Count ? (a, b) : (b, a);
        // One that is a small part of another is something of its own.
        return few.Count >= many.Count * Alike && few.Select(s => s.Id).Intersect(many.Select(s => s.Id)).Count() >= many.Count * Alike;
    }

    // Who is on it most often.
    private static string Names(IReadOnlyList<Song> songs) => string.Join(", ", songs.Where(s => s.Artist.Length > 0).GroupBy(s => s.Artist, StringComparer.OrdinalIgnoreCase).OrderByDescending(g => g.Count()).ThenBy(g => g.Key, StringComparer.OrdinalIgnoreCase).Take(3).Select(g => g.Key));

    private static string Decade(int year) => year is >= 1920 and < 2000 ? (year - 1900) + "s" : year + "s";

    private static int Rank(string key) => key switch { "mix" => 0, "holiday" => 1, "new" => 2, "young" => 7, _ => Array.IndexOf(["kind", "era", "blend", "genre"], key.Split('-')[0]) + 3 };

    private static bool Has(IEnumerable<string> texts, string[] words) => texts.Any(t => (" " + Bare(t) + " ") is var bare && words.Any(w => bare.Contains(" " + w, StringComparison.Ordinal)));

    // Hip-Hop, Hip Hop and hip hop are the same.
    private static string Bare(string text) => Regex.Replace(text.ToLowerInvariant(), @"[^\w]+", " ").Trim();
}
