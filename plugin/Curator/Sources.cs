namespace Jellyfin.Plugin.Lounge.Curator;

/// <summary>
/// A place on the internet that lists which episodes or films exist. The page shows Covers under its name. Asks names what
/// it needs before it can be used, and KeySite is where to get that.
/// </summary>
public record Source(string Name, string Site, string Covers, string[]? Asks = null, string? KeySite = null);

/// <summary>What was entered for a source that needs it, in the order the source asks for.</summary>
public class SourceKey
{
    public string Name { get; set; } = string.Empty;

    public string First { get; set; } = string.Empty;

    public string Second { get; set; } = string.Empty;
}

/// <summary>Which sources to use, in order of priority. A name with "-" in front is kept in its place but not used.</summary>
public class SourceChoice(PluginConfiguration settings)
{
    public const string Tmdb = "TMDb";
    public const string TvMaze = "TVmaze";
    public const string Wikidata = "Wikidata";
    public const string AniList = "AniList";
    public const string MyAnimeList = "MyAnimeList";
    public const string Kitsu = "Kitsu";
    public const string AniDb = "AniDB";
    public const string Tvdb = "TheTVDB";
    public const string Omdb = "OMDb";
    public const string Trakt = "Trakt";

    public static readonly Source[] ForShows =
    [
        new(Tmdb, "https://www.themoviedb.org", "Episodes and specials"),
        new(TvMaze, "https://www.tvmaze.com", "Episodes and specials"),
        new(AniList, "https://anilist.co", "Anime. Episode numbers, no titles"),
        new(Kitsu, "https://kitsu.app", "Anime. Episodes"),
        new(MyAnimeList, "https://myanimelist.net", "Anime. Episodes"),
        new(AniDb, "https://anidb.net", "Anime. Episodes", ["Client name", "Client version"], "https://wiki.anidb.net/HTTP_API_Definition"),
        new(Tvdb, "https://thetvdb.com", "Episodes and specials", ["API key", "PIN, if you have one"], "https://thetvdb.com/api-information"),
        new(Omdb, "https://www.omdbapi.com", "Episodes, from IMDb", ["API key"], "https://www.omdbapi.com/apikey.aspx"),
        new(Trakt, "https://trakt.tv", "Episodes and specials", ["Client ID"], "https://trakt.tv/oauth/applications")
    ];

    public static readonly Source[] ForFilms =
    [
        new(Tmdb, "https://www.themoviedb.org", "Films in the same collection"),
        new(Wikidata, "https://www.wikidata.org", "Films in the same series or franchise"),
        new(AniList, "https://anilist.co", "Anime films of the same series")
    ];

    public string[] Shows => Used(settings.ShowSources, ForShows);

    public string[] Films => Used(settings.FilmSources, ForFilms);

    /// <summary>Gets a value indicating whether the later sources add to the first one, instead of only standing in for it.</summary>
    public bool All => settings.CompareAllSources;

    public SourceKey? Key(string source) => KeyOf(settings, source);

    public static SourceKey? KeyOf(PluginConfiguration settings, string source) => settings.SourceKeys.FirstOrDefault(k => k.Name == source && k.First.Length > 0);

    /// <summary>Every known source in the chosen order, and whether it is used.</summary>
    public static IEnumerable<(Source Source, bool On)> Order(string? chosen, Source[] known)
    {
        var l = (chosen ?? string.Empty).Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries).Select(n => (Name: n.TrimStart('-'), On: n[0] != '-')).DistinctBy(x => x.Name).ToList();
        return l.Select(x => (Source: known.FirstOrDefault(k => k.Name == x.Name)!, x.On)).Where(x => x.Source is not null).Concat(known.Where(k => l.All(x => x.Name != k.Name)).Select(k => (k, true)));
    }

    /// <summary>The same choice written the way it is kept, without names that are not known.</summary>
    public static string Clean(string? chosen, Source[] known) => string.Join(',', Order(chosen, known).Select(x => (x.On ? string.Empty : "-") + x.Source.Name));

    // One that needs a key waits for it.
    private string[] Used(string? chosen, Source[] known) => Order(chosen, known).Where(x => x.On && (x.Source.Asks is null || Key(x.Source.Name) is not null)).Select(x => x.Source.Name).ToArray();
}
