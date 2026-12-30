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
    private static readonly HashSet<string> _notTitles = new(StringComparer.Ordinal) { "final", "part1", "part2" };

    // The same behind a title, where only these languages are common in the names of releases.
    private static readonly HashSet<string> _versions = new(StringComparer.Ordinal)
    {
        "eng", "english", "jpn", "japanese", "german", "deutsch", "french", "vf", "vff", "vostfr", "truefrench", "italian", "ita", "spanish", "castellano", "latino", "portuguese", "dutch", "flemish", "nordic", "swedish", "norwegian", "danish", "finnish", "polish",
        "czech", "hungarian", "russian", "turkish", "korean", "chinese", "hindi", "dub", "dubbed", "sub", "subs", "subbed", "englishdub", "englishsub", "englishdubbed", "englishsubbed", "dl", "ml", "dual", "multi", "audio", "uncut", "uncensored", "unrated", "extended", "proper", "internal"
    };

    // A number behind the word "part".
    private static readonly string[][] _counts = [["1", "one", "i"], ["2", "two", "ii"], ["3", "three", "iii"], ["4", "four", "iv"], ["5", "five", "v"]];

    // Not part of any word or number.
    private const string Before = @"(?<![\p{L}\p{N}])", After = @"(?![\p{L}\p{N}])";

    // "S01E02", "1x02" and "Season 1 Episode 2".
    private const string Numbered = Before + @"(?:s(?<s>\d{1,4})[ ._-]*ep?[ ._-]?(?<e>\d{1,4})|(?<s>\d{1,2})x(?<e>\d{2,3})(?!\d)|season[ ._-]*(?<s>\d{1,2})[ ._,-]*ep(?:isode)?[ ._-]*(?<e>\d{1,4}))";

    // The words Jellyfin takes for a season.
    private const string SeasonWord = "season|series|staffel|saison|temporada|stagione|seizoen|sæson|säsong|sesong|seasong|sezon|sezona|sezóna|sezonul|série|séria|serie|seria|kausi|сезон|시즌|シーズン";

    [GeneratedRegex(@"[\p{L}\p{N}]+")]
    private static partial Regex Word();

    // Where the name ends and the release details begin. Words such as "web" and "limited" can also be in a title, so they
    // only count right before one that cannot.
    [GeneratedRegex(@"[\[\(\{]|" + Before + @"(?:(?:web|nf|cam|ts|tc|scr|screener|proper|internal|limited|extended|unrated|uncut|multi|dual)[ -]+)*(?<tag>\d{3,4}[pi]|4k|uhd|web-?rip|web[ -]?dl|blu[ -]?ray|bd-?rip|br-?rip|dvd-?rip|hd-?rip|hdtv|remux|xvid|divx|x26[45]|h[ .]?26[45]|hevc|avc|av1|10-?bit|amzn|dsnp|hmax|atvp|pcok|repack|rerip|read-?nfo|syncfix|nfofix|" + Filmed + ")" + After, RegexOptions.IgnoreCase)]
    private static partial Regex Release();

    // Filmed in a cinema, or a copy for the press. Certain in any place, and only among the release details.
    private const string Filmed = @"hd-?cam(?:-?rip)?|cam-?rip|hd-?ts(?:-?rip)?|ts-?rip|telesync|hd-?tc(?:-?rip)?|telecine|dvd-?scr(?:eener)?|web-?scr(?:eener)?|hd-?scr(?:eener)?|pre-?dvd(?:-?rip)?";

    [GeneratedRegex(Before + "(?:" + Filmed + "|cam|ts|tc|scr|screener|workprint)" + After, RegexOptions.IgnoreCase)]
    private static partial Regex Cinema();

    // What such a copy is never called as well.
    [GeneratedRegex(Before + @"(?:hdtv|dvb|remux|blu-?ray|bd-?rip|br-?rip|dvd-?rip|web-?rip|web-?dl)" + After, RegexOptions.IgnoreCase)]
    private static partial Regex Proper();

    // Who made a release, in front of the title.
    [GeneratedRegex(@"^(?:\[[^\]]*\] *)+")]
    private static partial Regex Group();

    private const string AnyYear = @"(?:19[1-9]\d|20[0-4]\d)(?!\d|[pi]\b)";

    [GeneratedRegex(@"(?<!\d)" + AnyYear)]
    private static partial Regex Year();

    // The year a title came out. One right in front of another belongs to the title, as in "Harbour 2049 (2017)".
    [GeneratedRegex(@"(?<!\d)" + AnyYear + @"(?!(?: - |[ ,]*[\(\[]?)" + AnyYear + ")")]
    private static partial Regex LastYear();

    // A collection sorted by year, such as "1970 - The Aristocats" and "(1970) The Aristocats".
    [GeneratedRegex(@"^(?:(?<y>" + AnyYear + @") *-|\((?<y>" + AnyYear + @")\)) *(?=[\p{L}\p{N}])")]
    private static partial Regex LeadingYear();

    // An address in front of the title.
    [GeneratedRegex(@"^www\.[\w-]+\.[a-z]{2,6}[ ._-]+(?=[\p{L}\p{N}])", RegexOptions.IgnoreCase)]
    private static partial Regex Site();

    // Which edition a film is, behind its title.
    [GeneratedRegex(@"(?<=[\p{L}\p{N}])(?: -)? (?:(?:extended|unrated|uncut|remastered|imax)(?: (?:cut|edition|version))?|(?:theatrical|director'?s|collector'?s|special|ultimate|anniversary) (?:cut|edition|version))$", RegexOptions.IgnoreCase)]
    private static partial Regex Edition();

    [GeneratedRegex(Numbered, RegexOptions.IgnoreCase)]
    private static partial Regex Code();

    [GeneratedRegex(Numbered + @"(?:[ ._-]*(?:s\d{1,4}[ ._-]*)?ep?\d{1,4}|(?:-\d{1,2})?x\d{2,3}|-\d{1,4})*[ ._-]+(?<rest>.+)$", RegexOptions.IgnoreCase)]
    private static partial Regex AfterCode();

    [GeneratedRegex(Numbered + @" - (?<n>\d{2,4}) - ", RegexOptions.IgnoreCase)]
    private static partial Regex Absolute();

    [GeneratedRegex(Numbered + @"(?:[ ._]*[&+-]?[ ._]*(?:s\d{1,4}[ ._-]*)?ep?|(?:-\d{1,2})?x)(?<n>\d{1,4})", RegexOptions.IgnoreCase)]
    private static partial Regex Pair();

    // Not "S01-S07", which is a whole show. A number in front of the word is only taken at the start, as in "2. Staffel".
    [GeneratedRegex(Before + @"(?<!s\d{1,2}[ ._-]{1,3})(?:(?:" + SeasonWord + @")[ ._-]*|s)(?<s>\d{1,2})" + After + @"(?![ ._-]*s?\d{1,2}(?!\d))|^(?<s>\d{1,2})(?:st|nd|rd|th|ª|\.)?[ ._-]*(?:" + SeasonWord + @")(?!\p{L}| *\d)", RegexOptions.IgnoreCase)]
    private static partial Regex Folder();

    // Programs that air every day are named after the day.
    [GeneratedRegex(@"(?<!\d)(?:(?<y>19\d\d|20\d\d)[ ._-](?<m>\d\d)[ ._-](?<d>\d\d)|(?<d>\d\d)[ ._-](?<m>\d\d)[ ._-](?<y>19\d\d|20\d\d))(?!\d)")]
    private static partial Regex Day();

    // What can stand before the title: "[English] ", or the number counted from the first season.
    [GeneratedRegex(@"^(?:\[[^\]]*\] *|\d{2,4} - )")]
    private static partial Regex Tag();

    [GeneratedRegex(@"(?:^| - )(\d{1,4})(?:v\d)?(?: - |\. +)(.+)$")]
    private static partial Regex AfterNumber();

    // How a video was made, when, and which anniversary it is for: numbers that are never an episode's.
    [GeneratedRegex(Before + @"(?:\d{3,4}[pi]|\d{1,2}k|\d{2,3} ?fps|(?:8|10|12)-?bit|[xh][ .]?26[456]|19[1-9]\d|20[0-4]\d|\d+(?:st|nd|rd|th)(?:[ ._-]+(?:" + SeasonWord + "))?)" + After, RegexOptions.IgnoreCase)]
    private static partial Regex Unrelated();

    // The season in front of a number, as in "Season 2 - 05" and "S2 05".
    [GeneratedRegex(Before + "(?:(?:" + SeasonWord + @")[ ._-]*|s)(?<s>\d{1,2})(?=[ ._-]+\d{1,4}" + After + ")", RegexOptions.IgnoreCase)]
    private static partial Regex SeasonFirst();

    // Every number in a name. It is the episode's own where it stands alone, as in "05 - Title", "05. Title" and, if no other
    // comes before it, "Show - 05 [1080p]". So it is behind its word, as in "E05" and "Episode 5".
    [GeneratedRegex(@"(?:^| - )(?:(?<own>(?<n>\d{1,4}))(?:v\d)?(?= - |\. +\S)|(?<last>(?<n>\d{1,4}))(?:v\d)?(?= *(?:[\[\(]|$)))|" + Before + @"(?:e|ep[ ._-]?|episode[ ._-]*)(?<own>(?<n>\d{1,4}))(?:v\d)?" + After + @"|(?<!\d)(?<n>\d{1,4})(?!\d)", RegexOptions.IgnoreCase)]
    private static partial Regex AnyNumber();

    [GeneratedRegex(@"(?<!\d)\d{1,9}(?!\d)")]
    private static partial Regex Run();

    [GeneratedRegex(@"(?<![\p{L}])(NCOP|NCED|creditless|textless)", RegexOptions.IgnoreCase)]
    private static partial Regex Credits();

    [GeneratedRegex(@"(?<![\p{L}])(OP|ED|opening|ending)[ ._-]*\d*[a-z]?(?![\p{L}\p{N}])", RegexOptions.IgnoreCase)]
    private static partial Regex Theme();

    [GeneratedRegex(@"(?<![\p{L}])(?:part|pt)[ ._-]*(\d{1,2}|i{1,3}|iv|v)(?![\p{L}\p{N}])", RegexOptions.IgnoreCase)]
    private static partial Regex Half();

    [GeneratedRegex(@"\b(signs?|sings|songs?|forced|forcés?|forzad[oa]s?|forzati|erzwungen)\b", RegexOptions.IgnoreCase)]
    private static partial Regex Partial();

    [GeneratedRegex(@"comment(?:ary|aries|aire)|kommenta+r|comentario|commento|комментари|コメンタリー", RegexOptions.IgnoreCase)]
    private static partial Regex Commentary();

    // What an episode is called until its title is known.
    [GeneratedRegex(@"^(?:tb[acd]|to be (?:announced|determined|confirmed)|episode #?\d+(?:\.\d+)?)$", RegexOptions.IgnoreCase)]
    private static partial Regex Placeholder();

    /* ------------------------------------------------------------- languages */
    public static bool IsUnlabelled(MediaStream s) => _unlabelled.Contains(s.Language?.Trim() ?? string.Empty);

    /// <summary>Subtitles that cover only on-screen text and songs do not let anyone follow the dialogue. Many files flag
    /// their only full track as both forced and default, so forced alone says little.</summary>
    public static bool IsPartial(MediaStream s) => Partial().IsMatch(s.Title ?? string.Empty) || (s.IsForced && !s.IsDefault && !(s.Title ?? string.Empty).Contains("full", StringComparison.OrdinalIgnoreCase));

    /// <summary>Someone who talks about a film does not make it understood.</summary>
    public static bool IsCommentary(MediaStream s) => Commentary().IsMatch(s.Title ?? string.Empty);

    /* ----------------------------------------------------------------- names */
    /// <summary>Letters and digits only, without accents, so "Fire Fox" and "Firefox" are the same.</summary>
    public static string Squash(string? text) => string.Concat(Words(text));

    public static List<string> Words(string? text) => string.IsNullOrEmpty(text) ? [] : Word().Matches(Plain(text)).Select(m => m.Value).ToList();

    // In small letters, without accents and apostrophes.
    private static string Plain(string text)
    {
        var plain = new StringBuilder(text.Length);
        foreach (var c in text.Replace("&", " and ", StringComparison.Ordinal).Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark && c is not ('\'' or '’'))
            {
                plain.Append(char.ToLowerInvariant(c));
            }
        }

        return plain.ToString();
    }

    /// <summary>The part of a file or folder name that is the title: everything before the year or the release details.</summary>
    public static string CleanName(string name)
    {
        var spaced = YearFirst(name)?.Title ?? Spaced(name);
        static string Cut(string s)
        {
            var (end, isTag) = TitleEnd(s);
            var title = string.Join(' ', s[..end].Split(' ', StringSplitOptions.RemoveEmptyEntries)).Trim(' ', '-', ',');
            return end == s.Length ? title : Edition().Replace(isTag && WithoutVersion(title) is { Length: > 0 } bare ? bare : title, string.Empty);
        }

        return Cut(Group().Replace(spaced, string.Empty)) is var title && title.Any(char.IsLetter) ? title : Cut(spaced);
    }

    private static string Spaced(string name) => Site().Replace(name, string.Empty).Replace('.', ' ').Replace('_', ' ');

    // Where the title ends, and if that is at a word such as "1080p", not at a year or a bracket. Never at the start, as a
    // title can be a number that looks like a year, such as 1917, or a word such as "Uncut".
    private static (int Index, bool IsTag) TitleEnd(string s)
        => Release().Matches(s).Select(m => (Index: m.Index > 0 ? m.Index : m.Groups["tag"].Index, IsTag: m.Groups["tag"].Success))
            .Concat(LastYear().Matches(s).Select(m => (m.Index, IsTag: false))).Where(e => e.Index > 0).Append((Index: s.Length, IsTag: false)).MinBy(e => e.Index);

    // Right before the release details, languages and the like are not part of a title.
    private static string WithoutVersion(string title)
    {
        while (title.Length > 0 && title.LastIndexOfAny([' ', '-']) is var last && _versions.Contains(title[(last + 1)..].ToLowerInvariant()))
        {
            title = title[..Math.Max(0, last)].Trim(' ', '-');
        }

        return title;
    }

    /// <summary>Whether a film was filmed in a cinema or is a copy for the press, by the release details in its name.</summary>
    public static bool IsFilmed(string name)
        => Spaced(name) is var spaced && spaced[TitleEnd(spaced).Index..] is var details && Cinema().IsMatch(details) && !Proper().IsMatch(details);

    /// <summary>The year a name starts with and what follows it, as in "1970 - The Aristocats". Not for "1917 - 1080p" or "1917 - Extras (2019)".</summary>
    public static (int Year, string Title)? YearFirst(string name)
    {
        var spaced = Spaced(name);
        if (LeadingYear().Match(spaced) is not { Success: true } m || Years(name).Length > 1)
        {
            return null;
        }

        var rest = spaced[m.Length..];
        return Release().Match(rest) is { Success: true, Index: 0 } ? null : (Whole(m, "y"), rest);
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
        var rest = m.Success ? m.Groups["rest"].Value : AfterNumber().Match(name) is { Success: true } n ? n.Groups[2].Value : null;
        if (rest is null)
        {
            return null;
        }

        var spaced = Spaced(Tag().Replace(rest, string.Empty));
        var tag = Release().Match(spaced);
        var title = (tag.Success ? spaced[..tag.Index] : spaced).Trim(' ', '-');

        var bare = WithoutVersion(title);
        title = tag.Success || bare.Length == 0 ? bare : title;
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

    /// <summary>Whether a title only stands in for one that was not known yet, such as "Episode 5" and "TBA".</summary>
    public static bool IsPlaceholder(string? title) => Placeholder().IsMatch(title ?? string.Empty);

    /// <summary>The number counted from the first season, in a name like "Show - S02E01 - 021 - Title".</summary>
    public static int? AbsoluteInFile(string file) => Absolute().Match(Path.GetFileNameWithoutExtension(file)) is { Success: true } m ? Whole(m, "n") : null;

    /// <summary>The last episode in a name like "s01e01&amp;e02".</summary>
    public static int? LastInFile(string file) => Pair().Match(Path.GetFileNameWithoutExtension(file)) is { Success: true } m ? Whole(m, "n") : null;

    private static int Whole(Match m, string name) => int.Parse(m.Groups[name].Value, CultureInfo.InvariantCulture);

    /// <summary>
    /// The season and episode a file has by its own name and folder, or by Jellyfin where they say nothing. Jellyfin can take
    /// "Part 2" in a title for the number, "Show 1080p" for episode 1080, "Special.2012" for season 20, episode 12, or put
    /// every season's folder in season 1. Null if nothing in the name is a number.
    /// </summary>
    public static (int Season, int Episode)? NumberOf(string path, int? season, int? episode)
    {
        if (CodeInFile(Path.GetFileName(path)) is { } code)
        {
            return code;
        }

        if (episode is not { } shown)
        {
            return null;
        }

        var folder = SeasonInFolder(Path.GetFileName(Path.GetDirectoryName(path)) ?? string.Empty);
        var own = folder ?? season ?? 1;
        // "301 - Title" is season 3, episode 1.
        bool IsJoined(int n) => n == ((season ?? own) * 100) + shown;
        bool IsShown(int n) => n == shown || n == (own * 100) + shown || IsJoined(n);

        var name = Group().Replace(Plain(Path.GetFileNameWithoutExtension(path)).Replace('_', ' '), string.Empty);
        var after = AfterShow(name, path);
        var bare = SeasonFirst().Replace(Unrelated().Replace(after, " "), m => Whole(m, "s") == own ? " " : m.Value).TrimStart(' ', '.', '-');
        var found = AnyNumber().Matches(bare).Select((m, i) => (N: Whole(m, "n"), IsSure: m.Groups["own"].Success || (i == 0 && m.Groups["last"].Success), IsFirst: m.Index == 0)).ToList();
        if (found.Count == 0 && after.Length < name.Length)
        {
            // "24 - Title" can also be the last episode of "24".
            found = AnyNumber().Matches(name).Where(m => m.Groups["own"].Success).Select(m => (N: Whole(m, "n"), IsSure: true, IsFirst: true)).ToList();
        }

        var sure = found.Where(f => f.IsSure).ToList();
        if ((sure.Count > 0 ? sure : found).Any(f => IsShown(f.N)))
        {
            return (own, shown);
        }

        // The number is not one that the name gives, so it was read from something else in there, or not from the name at all.
        var all = Run().Matches(name).Select(m => int.Parse(m.Value, CultureInfo.InvariantCulture)).ToList();
        own = folder ?? (all.Any(IsJoined) ? 1 : own);
        return sure.Count > 0 ? (own, sure[0].N)
            : !all.Any(n => IsShown(n) || (n > 999 && n / 10 == shown)) ? (own, shown)
            : found.Count > 0 && found[0].IsFirst ? (own, found[0].N) : null;
    }

    // What follows the show's name, which can have a number of its own, such as "The 100".
    private static string AfterShow(string name, string path)
    {
        var words = Word().Matches(name);
        var home = Path.GetDirectoryName(path);
        foreach (var folder in new[] { home, Path.GetDirectoryName(home) })
        {
            var show = Words(CleanName(Path.GetFileName(folder) ?? string.Empty));
            if (show.Count > 0 && show.Count < words.Count && show.SequenceEqual(words.Take(show.Count).Select(w => w.Value)))
            {
                return name[(words[show.Count - 1].Index + words[show.Count - 1].Length)..];
            }
        }

        return name;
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

        List<GuideEpisode> Find(string text)
        {
            var key = TitleKey(text);
            var same = key.Length > 2 ? listed.Where(l => l.Key == key).ToList() : [];
            if (same.Count == 0 && key.Length > 7)
            {
                same = listed.Where(l => Math.Abs(l.Key.Length - key.Length) < 4 && Digits(l.Key) == Digits(key) && Shared(l.Key, key) >= 0.85).ToList();
            }

            // A title used twice says nothing.
            return same.Count == 1 ? [same[0].Episode] : [];
        }

        if (Find(title) is { Count: > 0 } whole)
        {
            return whole;
        }

        // Commas and "&" are also in titles, so those only count when every part is one. A dash can follow the name of a longer story.
        foreach (var (between, every) in new[] { (" + ", false), (" & ", true), (", ", true), (" - ", false) })
        {
            var parts = title.Split(between).Select(Find).ToList();
            if (parts.Count > 1 && (every ? parts.All(p => p.Count > 0) : parts.Any(p => p.Count > 0)))
            {
                return parts.SelectMany(p => p).Distinct().ToList();
            }
        }

        return [];
    }

    /// <summary>A title without the word "part", as "The Heist, Part Two", "The Heist, Part II" and "The Heist (2)" are the same.</summary>
    public static string TitleKey(string? title)
    {
        var words = Words(title);
        return string.Concat(words.Select((w, i) => w is "part" or "pt" ? string.Empty : i > 0 && words[i - 1] is "part" or "pt" && _counts.FirstOrDefault(c => c.Contains(w)) is { } n ? n[0] : w));
    }

    private static string Digits(string s) => string.Concat(s.Where(char.IsDigit));

    public static int? SeasonInFolder(string name) => Folder().Match(name) is { Success: true } m ? Whole(m, "s") : null;

    public static (int Season, int Episode)? CodeInFile(string name) => Code().Match(name) is { Success: true } m ? (Whole(m, "s"), Whole(m, "e")) : null;

    /// <summary>Whether a name says that a file is an episode, and not only by something like "1x02", which can be a title.</summary>
    public static bool IsEpisode(string name) => Code().Match(name) is { Success: true } m && char.IsLetter(m.Value[0]);

    /// <summary>The day in a name such as "Show 2024-03-05", or null if there is none.</summary>
    public static DateTime? DayInFile(string name)
        => Day().Match(name) is { Success: true } m && Whole(m, "m") is >= 1 and <= 12 and var month && Whole(m, "d") is var day && day >= 1 && day <= DateTime.DaysInMonth(Whole(m, "y"), month)
            ? new DateTime(Whole(m, "y"), month, day, 0, 0, 0, DateTimeKind.Utc) : null;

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

    /// <summary>
    /// Judges a match by the year and words in its own file and folder names. Null if it looks right. The title can be in
    /// another language than the file, so the original one and the listed English one count too.
    /// </summary>
    public static Mismatch? FilmMismatch(string title, string? original, int? year, string file, string? folder, string? listed = null)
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

        // Letters of another alphabet cannot be compared.
        var titles = new[] { title, original, listed }.OfType<string>().Where(t => names.Any(n => IsForeign(CleanName(n)) == IsForeign(t))).ToArray();
        if (titles.Length == 0)
        {
            return null;
        }

        if (names.Select(CleanName).All(n => titles.All(t => Alike(n, t) < 0.45 && !IsShortFor(n, t))))
        {
            return new Mismatch(Titled(names[0]), false);
        }

        // A short name buried inside a much longer title, such as a wrestling video that mentions the film's name.
        var clean = CleanName(names[0]);
        var have = Words(clean).Count;
        return have > 1 && Words(title).Count >= have + 4 && !titles.Any(t => Squash(t).StartsWith(Squash(clean), StringComparison.Ordinal)) ? new Mismatch(Titled(names[0]), false) : null;
    }

    private static bool IsForeign(string text) => Squash(text) is var s && s.Any(char.IsLetter) && !s.Any(c => c is >= 'a' and <= 'z');

    private static bool LeadingYearOnly(string name) => Year().Match(name) is { Success: true, Index: 0 } m && name[m.Length..].Trim('s', ' ').Length == 0;

    /// <summary>A file name as a title and year, without the release details.</summary>
    public static string Titled(string name) => Read(name) is var (title, year) ? Titled(title, year) : name;

    public static (string Title, int? Year) Read(string name)
    {
        // The title can have a year of its own, as in "2012 (2009)", or be one, as in "1984 (1984)".
        var clean = CleanName(name);
        var years = Years(name).ToList();
        foreach (var y in Years(clean))
        {
            years.Remove(y);
        }

        return (clean, years.Count > 0 ? years[^1] : null);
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
