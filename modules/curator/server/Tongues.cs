using System.Globalization;
using MediaBrowser.Model.Entities;
using MediaBrowser.Model.Globalization;

namespace Jellyfin.Plugin.Lounge.Curator;

/// <summary>A language: its short code, its name, every code a track can have for it, and the words that mean it in a track's title.</summary>
public record Tongue(string Code, string Name, string[] Codes, string[] Words)
{
    // Alike enough to count as one, and labelled as any of these. The first is the code that it goes by.
    private static readonly string[][] _same =
        [["no", "nor", "nb", "nob", "nn", "nno"], ["zh", "zho", "chi", "cn", "cmn", "yue", "mandarin", "cantonese"], ["pt", "por", "pob"], ["tl", "tgl", "fil", "filipino"]];

    public static Tongue Of(string code, ILocalizationManager languages)
    {
        var family = _same.FirstOrDefault(s => s.Contains(code.Split('-')[0], StringComparer.OrdinalIgnoreCase));
        var known = languages.FindLanguageInfo(family?[0] ?? code);
        var codes = (family ?? []).Concat(known is null ? [] : known.ThreeLetterISOLanguageNames.Prepend(known.TwoLetterISOLanguageName)).Append(code).Where(c => c.Length > 0).Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
        var name = known is null ? code : Plain(known.DisplayName);

        // Only names of one word, as each word of a longer one can mean something else.
        var words = codes.Where(c => c.Length == 2).Select(Own).Concat(codes.Where(c => c.Length > 2)).Append(name).Select(w => Rules.Words(w)).Where(w => w.Count == 1).Select(w => w[0]).Distinct().ToArray();
        return new Tongue(codes[0], name, codes, words);
    }

    /// <summary>The chosen languages, or the one the server's own details are in.</summary>
    public static Tongue[] All(string? chosen, string? own, ILocalizationManager languages)
    {
        var codes = (chosen ?? string.Empty).Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        return (codes.Length > 0 ? codes : [string.IsNullOrWhiteSpace(own) ? "en" : own.Split('-')[0]]).Select(c => Of(c, languages)).DistinctBy(t => t.Code).ToArray();
    }

    /// <summary>A name without what follows it, such as "Greek" for "Greek, Modern (1453-)".</summary>
    public static string Plain(string name) => name.Split(';', ',', '(')[0].Trim();

    /// <summary>Whether this is a language as a source names it: by a code, or in English.</summary>
    public bool Is(string language) => Codes.Contains(language, StringComparer.OrdinalIgnoreCase) || Name.Equals(language, StringComparison.OrdinalIgnoreCase);

    /// <summary>Whether a track is in this language, by its label, or by its title if it has none.</summary>
    public bool Has(MediaStream track)
    {
        if (!Rules.IsUnlabelled(track))
        {
            // "pt-BR" is Portuguese.
            return Is(track.Language.Split('-', '_')[0].Trim());
        }

        // Some scripts have no spaces between words.
        var title = Rules.Words(track.Title);
        return Words.Any(w => title.Any(t => t == w || (w[0] > 'z' && t.Contains(w, StringComparison.Ordinal))));
    }

    // What its speakers call it, such as "français".
    private static string? Own(string code)
    {
        try
        {
            return CultureInfo.GetCultureInfo(code).NativeName;
        }
        catch (CultureNotFoundException)
        {
            return null;
        }
    }
}
