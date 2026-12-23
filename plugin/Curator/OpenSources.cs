using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using static Jellyfin.Plugin.Lounge.Curator.Web;

namespace Jellyfin.Plugin.Lounge.Curator;

/// <summary>Reads the general sources that need no account.</summary>
public sealed partial class OpenSources(Web web)
{
    // A studio's whole output is also entered as a film series there.
    [GeneratedRegex(@"\b(feature films?|studios?|filmography|renaissance)\b", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex Studio();

    /// <summary>Finds a series by its ids, or failing that by its exact name and year.</summary>
    public async Task<GuideShow?> TvMaze(string? tvdb, string? imdb, string name, int? year, CancellationToken stop)
    {
        const string Api = "https://api.tvmaze.com";
        JsonElement? show = null;
        if (tvdb is not null)
        {
            show = await web.Get($"{Api}/lookup/shows?thetvdb={Uri.EscapeDataString(tvdb)}", stop).ConfigureAwait(false);
        }

        if (show is null && imdb is not null)
        {
            show = await web.Get($"{Api}/lookup/shows?imdb={Uri.EscapeDataString(imdb)}", stop).ConfigureAwait(false);
        }

        if (show is null && await web.Get($"{Api}/search/shows?q={Uri.EscapeDataString(name)}", stop).ConfigureAwait(false) is { } found)
        {
            show = found.EnumerateArray().Select(r => (JsonElement?)r.GetProperty("show")).FirstOrDefault(s => Rules.Squash(Text(s!.Value, "name")) == Rules.Squash(name) && (year is null || Date(s.Value, "premiered")?.Year is not { } y || Math.Abs(y - year.Value) <= 1));
        }

        if (show is not { } it || await web.Get($"{Api}/shows/{it.GetProperty("id").GetInt32()}/episodes?specials=1", stop).ConfigureAwait(false) is not { } list)
        {
            return null;
        }

        var episodes = new List<GuideEpisode>();
        var specials = 0;
        foreach (var e in list.EnumerateArray())
        {
            // Specials have a season but no number. They are counted in the order they aired.
            var number = Whole(e, "number");
            episodes.Add(new GuideEpisode(number is null ? 0 : e.GetProperty("season").GetInt32(), number ?? ++specials, Text(e, "name") ?? string.Empty, Date(e, "airdate"), Whole(e, "runtime"), Text(e, "url")));
        }

        // Its languages are written out. Only whether it is English matters here.
        var language = Text(it, "language") switch { null => null, "English" => "en", "Japanese" => "ja", _ => "other" };
        return new GuideShow(Text(it, "name") ?? name, language, Text(it, "status") == "Ended", episodes, SourceChoice.TvMaze, Text(it, "url"));
    }

    /// <summary>The series each film is part of, with every film in them. Films are given and returned by their TMDb id.</summary>
    public async Task<List<GuideSet>> Wikidata(IReadOnlyList<int> films, CancellationToken stop)
    {
        // Read in the order written: left to itself the service starts from every film series there is, and gives up after a minute.
        var query = $$"""
            SELECT ?series ?seriesLabel ?part ?partLabel ?tmdb (MIN(?date) AS ?first) WHERE {
              { SELECT DISTINCT ?series WHERE { hint:Query hint:optimizer "None". VALUES ?mine { {{string.Join(' ', films.Select(f => $"\"{f.ToString(CultureInfo.InvariantCulture)}\""))}} } ?film wdt:P4947 ?mine. ?film wdt:P179 ?series. FILTER EXISTS { ?series wdt:P31/wdt:P279* wd:Q24856. } } }
              ?part wdt:P179 ?series; wdt:P4947 ?tmdb.
              OPTIONAL { ?part wdt:P577 ?date. }
              SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul". }
            } GROUP BY ?series ?seriesLabel ?part ?partLabel ?tmdb
            """;
        var answer = await web.Get("https://query.wikidata.org/sparql", stop, () => new FormUrlEncodedContent(new Dictionary<string, string> { ["query"] = query, ["format"] = "json" })).ConfigureAwait(false);
        var rows = answer!.Value.GetProperty("results").GetProperty("bindings").EnumerateArray().Select(r =>
        {
            string? Value(string name) => r.TryGetProperty(name, out var v) ? v.GetProperty("value").GetString() : null;
            return (Series: Value("series")!, Name: Value("seriesLabel") ?? string.Empty, Page: Value("part")!, Title: Value("partLabel") ?? string.Empty, Id: Value("tmdb"), First: Value("first"));
        }).ToList();
        return rows.GroupBy(r => (r.Series, r.Name)).Where(g => !Studio().IsMatch(g.Key.Name)).Select(g => new GuideSet(
            g.Key.Name,
            g.Where(r => int.TryParse(r.Id, CultureInfo.InvariantCulture, out _)).DistinctBy(r => r.Page).Select(r => new GuidePart(int.Parse(r.Id!, CultureInfo.InvariantCulture), r.Title, DateTime.TryParse(r.First, CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal, out var d) ? d : null, Secure(r.Page))).ToList(),
            SourceChoice.Wikidata,
            Secure(g.Key.Series))).ToList();
    }

    // Wikidata names things by http addresses whose pages are at https://www.wikidata.org/wiki/.
    private static string Secure(string entity) => "https://www.wikidata.org/wiki/" + entity[(entity.LastIndexOf('/') + 1)..];
}
