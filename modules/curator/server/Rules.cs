using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using MediaBrowser.Model.Entities;

namespace Jellyfin.Plugin.Lounge.Curator;

/// <summary>The fixed rules that compare names, numbers and languages. Nothing here reads the library or the network.</summary>
public static partial class Rules
{
    private static readonly HashSet<string> _unlabelled = new(StringComparer.OrdinalIgnoreCase) { string.Empty, "und", "unk", "mis", "mul", "qaa" };

    // Words after the episode number that say which version a file is.
    private static readonly HashSet<string> _notTitles = new(StringComparer.Ordinal) { "english", "japanese", "dubbed", "subbed", "englishdub", "englishsub", "englishdubbed", "englishsubbed", "uncut", "uncensored", "final", "part1", "part2" };

    [GeneratedRegex(@"[\p{L}\p{N}]+")]
    private static partial Regex Word();

    // Where the name ends and the release details begin.
    [GeneratedRegex(@"[\[\(\{]|(?<![\p{L}\p{N}])(\d{3,4}[pi]|4k|uhd|web|webrip|web-?dl|blu-?ray|bd-?rip|br-?rip|dvd-?rip|hdtv|remux|x26[45]|h\.?26[45]|hevc|avc|10-?bit|amzn|nf|dsnp|hmax|proper|repack|rerip|internal|limited|read-?nfo|syncfix|nfofix|extended|unrated|multi|dual)(?![\p{L}\p{N}])", RegexOptions.IgnoreCase)]
    private static partial Regex Release();

    [GeneratedRegex(@"(?<!\d)(19[1-9]\d|20[0-4]\d)(?!\d|[pi]\b)")]
    private static partial Regex Year();

    // A collection sorted by year, such as "1970 - The Aristocats".
    [GeneratedRegex(@"^(19[1-9]\d|20[0-4]\d) *- *(?=[\p{L}\p{N}])")]
    private static partial Regex LeadingYear();

    [GeneratedRegex(@"(?<![\p{L}\p{N}])s(\d{1,2})[ ._-]*e(\d{1,4})", RegexOptions.IgnoreCase)]
    private static partial Regex Code();

    [GeneratedRegex(@"(?<![\p{L}\p{N}])s\d{1,2}[ ._-]*e\d{1,4}(?:[ ._-]*e\d{1,4}|-\d{1,4})*[ ._-]+(.+)$", RegexOptions.IgnoreCase)]
    private static partial Regex AfterCode();

    [GeneratedRegex(@"(?<![\p{L}\p{N}])s\d{1,2}[ ._-]*e\d{1,4} - (\d{2,4}) - ", RegexOptions.IgnoreCase)]
    private static partial Regex Absolute();

    [GeneratedRegex(@"(?<![\p{L}\p{N}])s\d{1,2}[ ._-]*e\d{1,4}[ ._]*[&+-]?[ ._]*e(\d{1,4})", RegexOptions.IgnoreCase)]
    private static partial Regex Pair();

    // Not "S01-S07", which is a whole show.
    [GeneratedRegex(@"(?<![\p{L}\p{N}])(?<!s\d{1,2}[ ._-]{1,3})(?:season[ ._-]*|s)(\d{1,2})(?![\p{L}\p{N}])(?![ ._-]*s?\d{1,2}(?!\d))", RegexOptions.IgnoreCase)]
    private static partial Regex Folder();

    // What can stand before the title: "[English] ", or the number counted from the first season.
    [GeneratedRegex(@"^(?:\[[^\]]*\] *|\d{2,4} - )")]
    private static partial Regex Tag();

    [GeneratedRegex(@"(?:^| - )(\d{1,4})(?:v\d)? - (.+)$")]
    private static partial Regex AfterNumber();

    [GeneratedRegex(@"(?<![\p{L}])(NCOP|NCED|creditless|textless)", RegexOptions.IgnoreCase)]
    private static partial Regex Credits();

    [GeneratedRegex(@"(?<![\p{L}])(OP|ED|opening|ending)[ ._-]*\d*[a-z]?(?![\p{L}\p{N}])", RegexOptions.IgnoreCase)]
    private static partial Regex Theme();

    [GeneratedRegex(@"(?<![\p{L}])(?:part|pt)[ ._-]*(\d{1,2}|i{1,3}|iv|v)(?![\p{L}\p{N}])", RegexOptions.IgnoreCase)]
    private static partial Regex Half();

    [GeneratedRegex(@"\b(signs?|sings|songs?|forced)\b", RegexOptions.IgnoreCase)]
    private static partial Regex Partial();

    [GeneratedRegex(@"\b(english|eng)\b", RegexOptions.IgnoreCase)]
    private static partial Regex SaysEnglish();

    /* ------------------------------------------------------------- languages */
    public static bool IsEnglish(MediaStream s)
        => s.Language is { } l && (l.Equals("eng", StringComparison.OrdinalIgnoreCase) || l.Equals("en", StringComparison.OrdinalIgnoreCase) || l.StartsWith("en-", StringComparison.OrdinalIgnoreCase))
            || (IsUnlabelled(s) && SaysEnglish().IsMatch(s.Title ?? string.Empty));

    public static bool IsUnlabelled(MediaStream s) => _unlabelled.Contains(s.Language?.Trim() ?? string.Empty);

    /// <summary>Subtitles that cover only on-screen text and songs do not let anyone follow the dialogue. Many files flag
    /// their only full track as both forced and default, so forced alone says little.</summary>
    public static bool IsPartial(MediaStream s) => Partial().IsMatch(s.Title ?? string.Empty) || (s.IsForced && !s.IsDefault && !(s.Title ?? string.Empty).Contains("full", StringComparison.OrdinalIgnoreCase));

    /* ----------------------------------------------------------------- names */
    /// <summary>Letters and digits only, without accents, so "Fire Fox" and "Firefox" are the same.</summary>
    public static string Squash(string? text) => string.Concat(Words(text));

    public static List<string> Words(string? text)
    {
        if (string.IsNullOrEmpty(text))
        {
            return [];
        }

        var plain = new StringBuilder(text.Length);
        foreach (var c in text.Replace("&", " and ", StringComparison.Ordinal).Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark && c is not ('\'' or '’'))
            {
                plain.Append(char.ToLowerInvariant(c));
            }
        }

        return Word().Matches(plain.ToString()).Select(m => m.Value).ToList();
    }

    /// <summary>The part of a file or folder name that is the title: everything before the year or the release details.</summary>
    public static string CleanName(string name)
    {
        var spaced = YearFirst(name)?.Title ?? name.Replace('.', ' ').Replace('_', ' ');
        var end = spaced.Length;
        foreach (var m in new[] { Release().Match(spaced), Year().Match(spaced) })
        {
            // A name can start with a number that looks like a year, such as 1917.
            if (m.Success && m.Index > 0 && m.Index < end)
            {
                end = m.Index;
            }
        }

        return spaced[..end].Trim(' ', '-');
    }

    /// <summary>The year a name starts with and what follows it, as in "1970 - The Aristocats". Not for "1917 - 1080p" or "1917 - Extras (2019)".</summary>
    public static (int Year, string Title)? YearFirst(string name)
    {
        var spaced = name.Replace('.', ' ').Replace('_', ' ');
        if (LeadingYear().Match(spaced) is not { Success: true } m || Years(name).Length > 1)
        {
            return null;
        }

        var rest = spaced[m.Length..];
        return Release().Match(rest) is { Success: true, Index: 0 } ? null : (int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture), rest);
    }

    public static int[] Years(string name) => Year().Matches(name).Select(m => int.Parse(m.Value, CultureInfo.InvariantCulture)).ToArray();

    /// <summary>How alike two titles are, from 0 to 1, by the pairs of letters they share.</summary>
    public static double Alike(string? a, string? b)
    {
        string x = Squash(a), y = Squash(b);
        if (x.Length == 0 || y.Length == 0)
        {
            return 0;
        }

        if (x.Contains(y, StringComparison.Ordinal) || y.Contains(x, StringComparison.Ordinal))
        {
            return 1;
        }

        return Shared(x, y);
    }

    private static double Shared(string x, string y)
    {
        if (x.Length < 2 || y.Length < 2)
        {
            return 0;
        }

        var pairs = new Dictionary<(char, char), int>();
        for (var i = 1; i < x.Length; i++)
        {
            var p = (x[i - 1], x[i]);
            pairs[p] = pairs.GetValueOrDefault(p) + 1;
        }

        var same = 0;
        for (var i = 1; i < y.Length; i++)
        {
            var p = (y[i - 1], y[i]);
            if (pairs.GetValueOrDefault(p) > 0)
            {
                pairs[p]--;
                same++;
            }
        }

        return 2.0 * same / (x.Length + y.Length - 2);
    }

    /// <summary>The episode title written in a file name, or null if there is none.</summary>
    public static string? TitleInFile(string file)
    {
        var name = Path.GetFileNameWithoutExtension(file);
        var m = AfterCode().Match(name);
        var rest = m.Success ? m.Groups[1].Value : AfterNumber().Match(name) is { Success: true } n ? n.Groups[2].Value : null;
        if (rest is null)
        {
            return null;
        }

        var spaced = Tag().Replace(rest, string.Empty).Replace('.', ' ').Replace('_', ' ');
        var tag = Release().Match(spaced);
        var title = (tag.Success ? spaced[..tag.Index] : spaced).Trim(' ', '-');
        return Squash(title).Length >= 4 && title.Any(char.IsLetter) && !_notTitles.Contains(Squash(title)) ? title : null;
    }

    /// <summary>
    /// The episode title in a name that has only a number after the show, such as "Show.01.The.Title.1080p". Without the
    /// show's name in front, a number could be anything.
    /// </summary>
    public static string? TitleAfterShow(string file, string show)
    {
        var words = Words(CleanName(Path.GetFileNameWithoutExtension(file)));
        var name = Words(show);
        return words.Count > name.Count + 1 && name.Count > 0 && words.Take(name.Count).SequenceEqual(name) && words[name.Count] is { Length: < 4 } n && n.All(char.IsDigit)
            ? string.Join(' ', words.Skip(name.Count + 1)) : null;
    }

    /// <summary>The show a file says it is from: what stands before its episode code. Null if there is no code, or nothing before it.</summary>
    public static string? ShowInFile(string file)
    {
        var name = Path.GetFileName(file);
        return Code().Match(name) is { Success: true, Index: > 0 } m && CleanName(name[..m.Index]) is { Length: > 2 } show ? show : null;
    }

    /// <summary>The years in the name of a show's file or folder. A year after the episode code belongs to the episode's title.</summary>
    public static int[] ShowYears(string name, string show)
        => Years(Code().Match(name) is { Success: true } m ? name[..m.Index] : name).Where(y => !Words(show).Contains(y.ToString(CultureInfo.InvariantCulture))).ToArray();

    /// <summary>Whether a title is only the file's name, or the name of another release of it.</summary>
    public static bool IsFileName(string? title, string file)
        => !string.IsNullOrEmpty(title) && (CodeInFile(title) is not null || (Release().IsMatch(title) && Squash(title) == Squash(Path.GetFileNameWithoutExtension(file))));

    /// <summary>The number counted from the first season, in a name like "Show - S02E01 - 021 - Title".</summary>
    public static int? AbsoluteInFile(string file) => Absolute().Match(Path.GetFileNameWithoutExtension(file)) is { Success: true } m ? int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture) : null;

    /// <summary>The last episode in a name like "s01e01&amp;e02".</summary>
    public static int? LastInFile(string file) => Pair().Match(Path.GetFileNameWithoutExtension(file)) is { Success: true } m ? int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture) : null;

    /// <summary>The episode number in a name like "Show - 12 - Title".</summary>
    public static int? NumberInFile(string file) => AfterNumber().Match(Path.GetFileNameWithoutExtension(file)) is { Success: true } m ? int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture) : null;

    /// <summary>
    /// The season and episode a file has by its own name and folder, or by Jellyfin where they say nothing. Jellyfin can take
    /// "Part 2" in a title for the number, or put every season's folder in season 1.
    /// </summary>
    public static (int Season, int Episode)? NumberOf(string path, int? season, int? episode)
    {
        if (CodeInFile(Path.GetFileName(path)) is { } code)
        {
            return code;
        }

        if (episode is null)
        {
            return null;
        }

        var own = SeasonInFolder(Path.GetFileName(Path.GetDirectoryName(path)) ?? string.Empty) ?? season ?? 1;
        // "301 - Title" is season 3, episode 1.
        var number = NumberInFile(path);
        return (own, number is null || number == (own * 100) + episode ? episode.Value : number.Value);
    }

    /// <summary>
    /// Finds the listed episodes a file holds by the title in its name, which stays right when the numbers do not agree. One
    /// file can hold several, such as "Help Wanted + Reef Blower".
    /// </summary>
    public static List<GuideEpisode> ByTitle(string file, IReadOnlyList<(string Key, GuideEpisode Episode)> listed)
    {
        if (TitleInFile(file) is not { } title)
        {
            return [];
        }

        var found = new List<GuideEpisode>();
        foreach (var key in title.Split(" + ").Select(TitleKey).Where(k => k.Length > 2))
        {
            var same = listed.Where(l => l.Key == key).ToList();
            if (same.Count == 0 && key.Length > 7)
            {
                same = listed.Where(l => Math.Abs(l.Key.Length - key.Length) < 4 && Digits(l.Key) == Digits(key) && Shared(l.Key, key) >= 0.85).ToList();
            }

            // A title used twice says nothing.
            if (same.Count == 1)
            {
                found.Add(same[0].Episode);
            }
        }

        return found;
    }

    /// <summary>A title without the word "part", as "The Heist, Part 1" and "The Heist (1)" are the same.</summary>
    public static string TitleKey(string? title) => string.Concat(Words(title).Where(w => w is not ("part" or "pt")));

    private static string Digits(string s) => string.Concat(s.Where(char.IsDigit));

    public static int? SeasonInFolder(string name) => Folder().Match(name) is { Success: true } m ? int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture) : null;

    public static (int Season, int Episode)? CodeInFile(string name)
    {
        var m = Code().Match(name);
        return m.Success ? (int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture), int.Parse(m.Groups[2].Value, CultureInfo.InvariantCulture)) : null;
    }

    /// <summary>Opening and ending clips. "OP 2" could be part of a title, so that only counts for something very short.</summary>
    public static bool IsCredits(string file, long? ticks)
        => Path.GetFileNameWithoutExtension(file) is var name && (Credits().IsMatch(name) || (ticks is > 0 && ticks < TimeSpan.TicksPerMinute * 4 && Theme().IsMatch(name)));

    /// <summary>The half a file says it is, such as 2 for "pt2".</summary>
    public static string? HalfInFile(string file) => Half().Match(Path.GetFileNameWithoutExtension(file)) is { Success: true } m ? m.Groups[1].Value.ToUpperInvariant() : null;

    /// <summary>Whether two files with one episode number hold the same episode, judged by their names.</summary>
    public static bool SameEpisode(string a, string b)
    {
        if (HalfInFile(a) != HalfInFile(b))
        {
            return false;
        }

        if (CodeInFile(Path.GetFileName(a)) is { } x && CodeInFile(Path.GetFileName(b)) is { } y && x != y)
        {
            return false;
        }

        if (TitleInFile(a) is { } s && TitleInFile(b) is { } t)
        {
            return Alike(s, t) >= 0.5;
        }

        // Nothing but a number to go by. The same number in two folders is as likely to be two seasons as two copies.
        return CodeInFile(Path.GetFileName(a)) is not null || (Path.GetDirectoryName(a) == Path.GetDirectoryName(b) && Squash(CleanName(Path.GetFileNameWithoutExtension(a))) == Squash(CleanName(Path.GetFileNameWithoutExtension(b))));
    }

    /// <summary>The file or folder name that disagrees with a match, and whether its year is what differs.</summary>
    public record Mismatch(string Name, bool ByYear);

    /// <summary>Judges a match by the year and words in its own file and folder names. Null if it looks right.</summary>
    public static Mismatch? FilmMismatch(string title, string? original, int? year, string file, string? folder)
    {
        // A folder named after a year or a decade says nothing about the film.
        if (folder is not null && LeadingYearOnly(folder))
        {
            folder = null;
        }

        // The file name decides. The folder only helps out, as it can hold several films.
        foreach (var name in new[] { file, folder })
        {
            var years = name is null ? [] : YearFirst(name) is { } first ? [first.Year] : Years(name).Where(y => !Words(title).Contains(y.ToString(CultureInfo.InvariantCulture))).ToArray();
            if (years.Length == 0 || year is null)
            {
                continue;
            }

            if (!years.Any(y => Math.Abs(y - year.Value) <= 1))
            {
                return new Mismatch(Titled(name!), true);
            }

            break;
        }

        var names = new[] { file, folder }.OfType<string>().Where(n => Squash(CleanName(n)).Length > 2).ToArray();
        if (names.Length == 0)
        {
            return null;
        }

        if (names.Select(CleanName).All(n => Alike(n, title) < 0.45 && Alike(n, original) < 0.45 && !IsShortFor(n, title)))
        {
            return new Mismatch(Titled(names[0]), false);
        }

        // A short name buried inside a much longer title, such as a wrestling video that mentions the film's name.
        var clean = CleanName(names[0]);
        List<string> have = Words(clean), shown = Words(title);
        return have.Count > 1 && shown.Count >= have.Count + 4 && !Squash(title).StartsWith(Squash(clean), StringComparison.Ordinal) ? new Mismatch(Titled(names[0]), false) : null;
    }

    private static bool LeadingYearOnly(string name) => Year().Match(name) is { Success: true, Index: 0 } m && name[m.Length..].Trim('s', ' ').Length == 0;

    /// <summary>A file name as a title and year, without the release details.</summary>
    public static string Titled(string name)
    {
        var clean = CleanName(name);
        var years = Years(name);
        return years.Length == 0 || clean.Contains(years[^1].ToString(CultureInfo.InvariantCulture), StringComparison.Ordinal) ? clean : Titled(clean, years[^1]);
    }

    public static string Titled(string title, int? year) => year is null ? title : $"{title} ({year})";

    // "John Wick 3" and "LOTR" are common short forms of a title, not signs of another film.
    private static bool IsShortFor(string name, string title)
    {
        var words = Words(title);
        var mine = Words(name).Where(w => !w.All(char.IsDigit)).ToList();
        return mine.Count > 0 && (mine.All(words.Contains) || string.Concat(words.Select(w => w[0])).Contains(string.Concat(mine), StringComparison.Ordinal));
    }

    /* --------------------------------------------------------------- numbers */
    /// <summary>What is missing, by the listing's numbers. Own turns those into the numbers the files use.</summary>
    public record Gaps(List<GuideEpisode> Missing, int Unknown, bool Counted, Func<GuideEpisode, (int Season, int Episode)> Own, string? Note = null);

    /// <summary>
    /// Compares the numbers a show has with the ones that have aired. Some libraries number straight through instead of by
    /// season, by season where the listing does not, by year, or from an earlier run of the show, so each reading is tried and
    /// used only where it clearly fits better.
    /// </summary>
    public static Gaps Compare(IReadOnlyCollection<(int Season, int Episode)> have, IReadOnlyList<GuideEpisode> aired)
    {
        static (int, int) Same(GuideEpisode e) => (e.Season, e.Number);
        var regular = aired.Where(e => e.Season > 0).OrderBy(e => e.Season).ThenBy(e => e.Number).ToList();
        var mine = have.Where(e => e.Season > 0).ToHashSet();
        var listed = regular.Select(e => (e.Season, e.Number)).ToHashSet();
        var unknown = mine.Count(e => !listed.Contains(e));

        // Years as seasons, as some guides number long-running shows. The order within the year is the closest there is.
        if (mine.Count(e => e.Season >= 1900) > mine.Count / 2)
        {
            var own = regular.Where(e => e.Aired is not null).GroupBy(e => e.Aired!.Value.Year).SelectMany(g => g.OrderBy(e => e.Aired).ThenBy(e => e.Season).ThenBy(e => e.Number).Select((e, i) => (e, Own: (g.Key, i + 1)))).ToDictionary(x => x.e, x => x.Own);
            var codes = own.Values.ToHashSet();
            return new Gaps(own.Where(x => !mine.Contains(x.Value)).Select(x => x.Key).ToList(), mine.Count(e => !codes.Contains(e)), true, e => own[e], "Seasons are years. TMDb numbers them from 1");
        }

        // A few unknown numbers are only extras. Another way of numbering leaves many.
        if (unknown > Math.Max(Math.Min(3, mine.Count * 0.2), mine.Count * 0.1))
        {
            // Only when no number repeats across seasons, which would mean they do restart.
            var straight = mine.Select(e => e.Episode).ToHashSet();
            if (straight.Count == mine.Count)
            {
                var over = straight.Count(n => n < 1 || n > regular.Count);
                if (over < unknown)
                {
                    return new Gaps(regular.Where((_, i) => !straight.Contains(i + 1)).ToList(), over, true, Same);
                }
            }

            // Or the files carry on from an earlier run that is listed separately, so their season 9 is this listing's season 1.
            var most = regular.Count == 0 ? 0 : regular[^1].Season;
            for (var k = 1; k < mine.Max(e => e.Season); k++)
            {
                var later = mine.Where(e => e.Season > k).Select(e => (Season: e.Season - k, e.Episode)).ToHashSet();
                var known = later.Count(listed.Contains);
                if (known >= 40 && later.Count - known <= later.Count * 0.03 && known >= regular.Count * 0.7 && later.Max(e => e.Season) <= most)
                {
                    var by = k;
                    return new Gaps(regular.Where(e => !later.Contains((e.Season, e.Number))).ToList(), later.Count - known, true, e => (e.Season + by, e.Number), $"Season {by + 1} here is season 1 on TMDb");
                }
            }

            // Or the listing runs on where these files start again at 1 each season, with no season left out.
            var seasons = mine.GroupBy(e => e.Season).OrderBy(g => g.Key).Select(g => (g.Key, Last: g.Max(e => e.Episode))).ToList();
            if (seasons[^1].Key == seasons.Count)
            {
                var before = seasons.ToDictionary(s => s.Key, s => seasons.Where(x => x.Key < s.Key).Sum(x => x.Last));
                var joined = mine.Select(e => before[e.Season] + e.Episode).ToHashSet();
                var over = joined.Count(n => n < 1 || n > regular.Count);
                if (over < unknown)
                {
                    return new Gaps(regular.Where((_, i) => !joined.Contains(i + 1)).ToList(), over, true, Same);
                }
            }
        }

        return new Gaps(regular.Where(e => !mine.Contains((e.Season, e.Number))).ToList(), unknown, false, Same);
    }

    /// <summary>
    /// One part for each season, such as "Season 1: Episodes 2-4, 9". Neighbouring seasons that are affected as a whole
    /// share one, such as "Seasons 3-5: All 30 episodes".
    /// </summary>
    public static List<Part> Seasons(IEnumerable<(int Season, int Episode)> affected, IEnumerable<(int Season, int Episode)> all)
    {
        var sizes = all.Distinct().GroupBy(e => e.Season).ToDictionary(g => g.Key, g => g.Count());
        var seasons = affected.Distinct().GroupBy(e => e.Season).OrderBy(g => g.Key).Select(g => (Season: g.Key, Episodes: g.Select(e => e.Episode).ToList(), Whole: g.Count() >= sizes.GetValueOrDefault(g.Key))).ToList();
        var parts = new List<Part>();
        for (var i = 0; i < seasons.Count; i++)
        {
            var (from, episodes, whole) = seasons[i];
            if (!whole || from == 0)
            {
                parts.Add(new Part(SeasonName(from), whole && episodes.Count > 1 ? $"All {episodes.Count:N0}" : (episodes.Count == 1 ? "Episode " : "Episodes ") + Runs(episodes), whole));
                continue;
            }

            var (last, count) = (from, episodes.Count);
            while (i + 1 < seasons.Count && seasons[i + 1].Whole && seasons[i + 1].Season == last + 1)
            {
                last = seasons[++i].Season;
                count += seasons[i].Episodes.Count;
            }

            parts.Add(new Part(last == from ? SeasonName(from) : $"Seasons {from}–{last}", count == 1 ? "1 episode" : $"All {count:N0} episodes", true));
        }

        return parts;
    }

    public static string SeasonName(int season) => season == 0 ? "Specials" : $"Season {season}";

    /// <summary>Such as "2–4, 9, 12".</summary>
    public static string Runs(IEnumerable<int> numbers)
    {
        var parts = new List<string>();
        var list = numbers.Distinct().Order().ToList();
        for (var i = 0; i < list.Count; i++)
        {
            var from = list[i];
            while (i + 1 < list.Count && list[i + 1] == list[i] + 1)
            {
                i++;
            }

            parts.Add(from == list[i] ? $"{from}" : $"{from}–{list[i]}");
        }

        return string.Join(", ", parts);
    }

    /// <summary>The first few, and how many were left out.</summary>
    public static string Some(IReadOnlyCollection<string> l, int most) => string.Join(", ", l.Take(most)) + (l.Count > most ? $" and {l.Count - most:N0} more" : string.Empty);

    public static string Plural(int n, string word, string? many = null) => $"{n:N0} {(n == 1 ? word : many ?? word + "s")}";
}
