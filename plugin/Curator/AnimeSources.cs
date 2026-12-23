using System.Globalization;
using System.Text.Json;
using System.Xml.Linq;
using static Jellyfin.Plugin.Lounge.Curator.Web;

namespace Jellyfin.Plugin.Lounge.Curator;

/// <summary>
/// One entry on the anime sites, which list each run of a show on its own, and where it goes in the show as TMDb and TheTVDB
/// have it: from which season, and after how many of that season's episodes. No season means it is numbered straight through.
/// </summary>
public record AnimeEntry(string Type, int? AniDb, int? AniList, int? Kitsu, int? Mal, int? Film, int? TmdbShow, int? TvdbShow, int? TmdbSeason, int TmdbAfter, int? TvdbSeason, int TvdbAfter);

/// <summary>An anime with its episodes numbered both ways, as the files may follow either.</summary>
public record AnimeShow(GuideShow ByTmdb, GuideShow ByTvdb);

/// <summary>
/// Reads the anime sites. Their ids come from a public list at https://github.com/Fribb/anime-lists, the same kind of list
/// Jellyfin's own anime plugins rely on.
/// </summary>
public sealed class AnimeSources(Web web)
{
    private const string Ids = "https://raw.githubusercontent.com/Fribb/anime-lists/master/anime-list-mini.json";

    // One run of a show: how many episodes it has or will have, and what is known about each.
    private sealed record Run(string Name, string Url, int? Count, DateTime? Start, DateTime? End, bool Ended, int? Minutes, List<GuideEpisode> Episodes, string? Language = "ja");

    /// <summary>Everything on the list that belongs to a series or film on TMDb or TheTVDB.</summary>
    public async Task<List<AnimeEntry>> List(CancellationToken stop)
    {
        var all = await web.Get(Ids, stop).ConfigureAwait(false) ?? throw new HttpRequestException("The list of anime ids is gone");
        var l = new List<AnimeEntry>();
        foreach (var e in all.EnumerateArray())
        {
            JsonElement Inner(string name) => e.TryGetProperty(name, out var v) ? v : default;
            var (tmdb, season, after) = (Inner("themoviedb_id"), Inner("season"), Inner("episode_offset"));
            var film = Web.List(tmdb, "movie").Select(m => m.TryGetInt32(out var id) ? id : (int?)null).FirstOrDefault() ?? Whole(tmdb, "movie");
            var (show, tvdb) = (Whole(tmdb, "tv"), Whole(e, "tvdb_id"));
            if (film is not null || show is not null || tvdb is not null)
            {
                l.Add(new AnimeEntry(Text(e, "type") ?? string.Empty, Whole(e, "anidb_id"), Whole(e, "anilist_id"), Whole(e, "kitsu_id"), Whole(e, "mal_id"), film, show, tvdb, Whole(season, "tmdb"), Whole(after, "tmdb") ?? 0, Whole(season, "tvdb"), Whole(after, "tvdb") ?? 0));
            }
        }

        return l;
    }

    /// <summary>The runs of a show that are regular episodes. Specials are numbered differently everywhere, so they are left out.</summary>
    public static List<AnimeEntry> Runs(IEnumerable<AnimeEntry> all) => all.Where(e => e.Type is "TV" or "ONA" or "OVA" && e.TmdbSeason != 0 && e.TvdbSeason != 0 && (e.Type == "TV" || (e.TmdbSeason ?? e.TvdbSeason) is not null)).ToList();

    public async Task<AnimeShow?> Show(string source, List<AnimeEntry> entries, SourceKey? key, CancellationToken stop)
    {
        var runs = source switch
        {
            SourceChoice.AniList => await AniList(entries, stop).ConfigureAwait(false),
            SourceChoice.Kitsu => await Kitsu(entries, stop).ConfigureAwait(false),
            SourceChoice.MyAnimeList => await MyAnimeList(entries, stop).ConfigureAwait(false),
            _ => await AniDb(entries, key!, stop).ConfigureAwait(false)
        };
        if (runs.Count == 0 || runs.Any(r => Fallen(r.Run)))
        {
            return null;
        }

        var first = runs.MinBy(r => r.Run.Start ?? DateTime.MaxValue).Run;
        GuideShow Numbered(Func<AnimeEntry, (int? Season, int After)> at) => new(
            first.Name,
            first.Language,
            runs.All(r => r.Run.Ended),
            runs.SelectMany(r => Filled(r.Run).Select(e => e with { Season = at(r.Entry).Season ?? 1, Number = e.Number + at(r.Entry).After })).DistinctBy(e => (e.Season, e.Number)).ToList(),
            source,
            first.Url,
            false);
        return new AnimeShow(Numbered(e => (e.TmdbSeason, e.TmdbAfter)), Numbered(e => (e.TvdbSeason, e.TvdbAfter)));
    }

    /// <summary>For each of these films that is anime, every film of the same series.</summary>
    public async Task<List<GuideSet>> Films(List<AnimeEntry> all, IReadOnlySet<int> have, CancellationToken stop)
    {
        var series = all.Where(e => e is { Film: not null, TvdbShow: not null, AniList: not null, Type: "MOVIE" }).GroupBy(e => e.TvdbShow!.Value).Where(g => g.Count() > 1 && g.Any(e => have.Contains(e.Film!.Value))).ToList();
        var sets = new List<GuideSet>();
        foreach (var g in series)
        {
            var films = g.DistinctBy(e => e.Film).ToDictionary(e => e.AniList!.Value, e => e.Film!.Value);
            var show = all.Where(e => e.TvdbShow == g.Key && e.Type == "TV" && e.AniList is not null).OrderBy(e => e.TvdbSeason ?? 1).ThenBy(e => e.TvdbAfter).FirstOrDefault()?.AniList;
            var media = await Media(films.Keys.Concat(show is { } s ? [s] : []), stop).ConfigureAwait(false);
            var parts = media.Where(m => films.ContainsKey(m.Id)).Select(m => new GuidePart(films[m.Id], m.Run.Name, m.Run.Start, m.Run.Url)).ToList();
            var named = media.FirstOrDefault(m => m.Id == show).Run ?? media.OrderBy(m => m.Run.Start).FirstOrDefault().Run;
            if (parts.Count > 1 && named is not null)
            {
                sets.Add(new GuideSet(named.Name, parts, SourceChoice.AniList, named.Url));
            }
        }

        return sets;
    }

    private async Task<List<(AnimeEntry Entry, Run Run)>> AniList(List<AnimeEntry> entries, CancellationToken stop)
    {
        var media = (await Media(entries.Select(e => e.AniList).OfType<int>(), stop).ConfigureAwait(false)).ToDictionary(m => m.Id, m => m.Run);
        return entries.Where(e => e.AniList is { } id && media.ContainsKey(id)).Select(e => (e, media[e.AniList!.Value])).ToList();
    }

    private async Task<List<(int Id, Run Run)>> Media(IEnumerable<int> ids, CancellationToken stop)
    {
        const string Query = "query($ids:[Int]){Page(perPage:50){media(id_in:$ids,type:ANIME){id title{romaji english} episodes status duration countryOfOrigin siteUrl startDate{year month day} endDate{year month day} nextAiringEpisode{episode} airingSchedule(notYetAired:true,perPage:25){nodes{episode airingAt}}}}}";
        var found = new List<(int, Run)>();
        foreach (var some in ids.Distinct().Order().Chunk(50))
        {
            var answer = await web.Get("https://graphql.anilist.co", stop, () => Json(new { query = Query, variables = new { ids = some } })).ConfigureAwait(false);
            foreach (var m in answer is { } a ? Web.List(a.GetProperty("data").GetProperty("Page"), "media") : [])
            {
                var status = Text(m, "status");
                var (start, end) = (Day(m.GetProperty("startDate")), Day(m.GetProperty("endDate")));
                var soon = Web.List(m.GetProperty("airingSchedule"), "nodes").Select(n => new GuideEpisode(1, Whole(n, "episode")!.Value, string.Empty, DateTimeOffset.FromUnixTimeSeconds(n.GetProperty("airingAt").GetInt64()).UtcDateTime.Date)).ToList();
                var next = Whole(m.GetProperty("nextAiringEpisode"), "episode");

                // Those before the next one are out. Their days are not listed, so they are worked out from the first one.
                var known = Enumerable.Range(1, Math.Max(0, (next ?? 1) - 1)).Select(n => new GuideEpisode(1, n, string.Empty, Weekly(start, n))).Concat(soon).ToList();
                var titles = m.GetProperty("title");
                found.Add((Whole(m, "id")!.Value, new Run(Text(titles, "english") ?? Text(titles, "romaji") ?? string.Empty, Text(m, "siteUrl")!, Whole(m, "episodes"), start, end, status is "FINISHED" or "CANCELLED", Whole(m, "duration"), known, Text(m, "countryOfOrigin") switch { "JP" => "ja", "CN" or "TW" => "zh", "KR" => "ko", _ => null })));
            }
        }

        return found;

        // Some are only known by year or month.
        static DateTime? Day(JsonElement d) => Whole(d, "year") is { } y && Whole(d, "month") is { } m && Whole(d, "day") is { } n ? new DateTime(y, m, n, 0, 0, 0, DateTimeKind.Utc) : null;
    }

    private async Task<List<(AnimeEntry Entry, Run Run)>> Kitsu(List<AnimeEntry> entries, CancellationToken stop)
    {
        const string Fields = "{slug titles{canonical localized(locales:[\"en\"])} episodeCount episodeLength startDate endDate status episodes(first:2000){nodes{number titles{localized(locales:[\"en_us\",\"en\",\"en_jp\"])} releasedAt length}}}";
        var found = new List<(AnimeEntry, Run)>();
        foreach (var some in entries.Where(e => e.Kitsu is not null).Chunk(10))
        {
            var query = "{" + string.Join(' ', some.Select(e => string.Create(CultureInfo.InvariantCulture, $"a{e.Kitsu}:findAnimeById(id:{e.Kitsu})") + Fields)) + "}";
            var answer = await web.Get("https://kitsu.io/api/graphql", stop, () => Json(new { query })).ConfigureAwait(false);
            if (answer is not { } a || !a.TryGetProperty("data", out var data) || data.ValueKind != JsonValueKind.Object)
            {
                throw new HttpRequestException("Kitsu gave an answer without data");
            }

            foreach (var entry in some)
            {
                if (!data.TryGetProperty(string.Create(CultureInfo.InvariantCulture, $"a{entry.Kitsu}"), out var about) || about.ValueKind != JsonValueKind.Object)
                {
                    continue;
                }

                // Lengths are in seconds.
                var page = "https://kitsu.app/anime/" + Text(about, "slug");
                var episodes = Web.List(about.GetProperty("episodes"), "nodes").Where(e => Whole(e, "number") is > 0)
                    .Select(e => new GuideEpisode(1, Whole(e, "number")!.Value, Named(Title(e)), Date(e, "releasedAt"), Whole(e, "length") / 60, $"{page}/episodes/{Whole(e, "number")}")).ToList();
                var name = Title(about) ?? Text(about.GetProperty("titles"), "canonical") ?? string.Empty;
                found.Add((entry, new Run(name, page, Whole(about, "episodeCount"), Date(about, "startDate"), Date(about, "endDate"), Text(about, "status") == "FINISHED", Whole(about, "episodeLength") / 60, episodes)));
            }
        }

        return found;

        static string? Title(JsonElement e) => e.TryGetProperty("titles", out var t) && t.TryGetProperty("localized", out var l) ? Text(l, "en-us") ?? Text(l, "en") ?? Text(l, "en-jp") : null;
    }

    // MyAnimeList itself wants an account, so this asks Jikan, which reads its public pages.
    private async Task<List<(AnimeEntry Entry, Run Run)>> MyAnimeList(List<AnimeEntry> entries, CancellationToken stop)
    {
        const string Api = "https://api.jikan.moe/v4/anime";
        var found = new List<(AnimeEntry, Run)>();
        foreach (var entry in entries.Where(e => e.Mal is not null))
        {
            if (await web.Get($"{Api}/{entry.Mal}", stop).ConfigureAwait(false) is not { } answer)
            {
                continue;
            }

            var about = answer.GetProperty("data");
            var page = Text(about, "url")!;
            var episodes = new List<GuideEpisode>();
            for (var n = 1; n < 40; n++)
            {
                if (await web.Get($"{Api}/{entry.Mal}/episodes?page={n}", stop).ConfigureAwait(false) is not { } part)
                {
                    break;
                }

                // Here an episode's id is its number.
                episodes.AddRange(Web.List(part, "data").Where(e => Whole(e, "mal_id") is > 0).Select(e => new GuideEpisode(1, Whole(e, "mal_id")!.Value, Named(Text(e, "title")), Date(e, "aired"), null, Text(e, "url") ?? $"{page}/episode/{Whole(e, "mal_id")}")));
                if (!part.TryGetProperty("pagination", out var more) || !more.TryGetProperty("has_next_page", out var on) || on.ValueKind != JsonValueKind.True)
                {
                    break;
                }
            }

            var aired = about.GetProperty("aired");
            found.Add((entry, new Run(Text(about, "title_english") ?? Text(about, "title") ?? string.Empty, page, Whole(about, "episodes"), Date(aired, "from"), Date(aired, "to"), Text(about, "status") == "Finished Airing", null, episodes)));
        }

        return found;
    }

    private async Task<List<(AnimeEntry Entry, Run Run)>> AniDb(List<AnimeEntry> entries, SourceKey key, CancellationToken stop)
    {
        var found = new List<(AnimeEntry, Run)>();
        foreach (var entry in entries.Where(e => e.AniDb is not null))
        {
            var about = await AniDb(entry.AniDb!.Value, key, stop).ConfigureAwait(false);
            if (about is null)
            {
                continue;
            }

            var titles = about.Element("titles")?.Elements("title").ToList() ?? [];
            var episodes = new List<GuideEpisode>();
            foreach (var e in about.Element("episodes")?.Elements("episode") ?? [])
            {
                // Type 1 is a regular episode. The others are specials, credits, trailers and parodies.
                if (e.Element("epno") is { } no && (string?)no.Attribute("type") == "1" && int.TryParse(no.Value, CultureInfo.InvariantCulture, out var n))
                {
                    var name = e.Elements("title").FirstOrDefault(t => (string?)t.Attribute(XNamespace.Xml + "lang") == "en")?.Value;
                    episodes.Add(new GuideEpisode(1, n, Named(name), Date(e.Element("airdate")?.Value), int.TryParse(e.Element("length")?.Value, CultureInfo.InvariantCulture, out var m) ? m : null, "https://anidb.net/episode/" + (string?)e.Attribute("id")));
                }
            }

            string? Title(string type, string? lang) => titles.FirstOrDefault(t => (string?)t.Attribute("type") == type && (lang is null || (string?)t.Attribute(XNamespace.Xml + "lang") == lang))?.Value;
            var (start, end) = (Date(about.Element("startdate")?.Value), Date(about.Element("enddate")?.Value));
            var count = int.TryParse(about.Element("episodecount")?.Value, CultureInfo.InvariantCulture, out var c) && c > 0 ? c : (int?)null;
            found.Add((entry, new Run(Title("official", "en") ?? Title("main", null) ?? string.Empty, $"https://anidb.net/anime/{entry.AniDb}", count, start, end, end < DateTime.UtcNow.Date, null, episodes)));
        }

        return found;
    }

    /// <summary>One anime on AniDB, which only answers programs that are registered there.</summary>
    public async Task<XElement?> AniDb(int id, SourceKey key, CancellationToken stop)
    {
        var version = key.Second.Length > 0 ? key.Second : "1";
        var answer = await web.GetXml($"http://api.anidb.net:9001/httpapi?request=anime&client={Uri.EscapeDataString(key.First)}&clientver={Uri.EscapeDataString(version)}&protover=1&aid={id}", stop).ConfigureAwait(false);
        if (answer?.Name.LocalName != "error")
        {
            return answer;
        }

        return answer.Value.Contains("not found", StringComparison.OrdinalIgnoreCase) ? null
            : answer.Value.Contains("client", StringComparison.OrdinalIgnoreCase) ? throw new KeyRefusedException("AniDB: " + answer.Value)
            : throw new HttpRequestException("AniDB: " + answer.Value);
    }

    // "Episode 12" says no more than its number does.
    private static string Named(string? name) => name is null || (name.StartsWith("Episode ", StringComparison.OrdinalIgnoreCase) && name[8..].All(char.IsDigit)) ? string.Empty : name.Trim();

    private static DateTime? Weekly(DateTime? start, int n) => start is { } s ? Before(s.AddDays(7 * (n - 1))) : null;

    // Known to be out, so never later than yesterday.
    private static DateTime Before(DateTime d) => d < DateTime.UtcNow.Date ? d : DateTime.UtcNow.Date.AddDays(-1);

    // A running show the site stopped keeping up with would hide everything after that.
    private static bool Fallen(Run run)
        => !run.Ended && run.Episodes.Where(e => e.Aired is not null).MaxBy(e => e.Number) is { } last && last.Aired < DateTime.UtcNow.Date.AddDays(-180) && run.Episodes.Any(e => e.Number > last.Number);

    // Every episode of a run, with the ones the site has no page for, and days for those that must have aired.
    private static IEnumerable<GuideEpisode> Filled(Run run)
    {
        var known = run.Episodes.DistinctBy(e => e.Number).ToDictionary(e => e.Number);
        var count = run.Count ?? known.Keys.DefaultIfEmpty(0).Max();
        var latest = known.Values.Where(e => e.Aired < DateTime.UtcNow.Date).Select(e => e.Number).DefaultIfEmpty(0).Max();
        for (var n = 1; n <= count; n++)
        {
            var e = known.GetValueOrDefault(n) ?? new GuideEpisode(1, n, string.Empty, null);
            var aired = e.Aired;
            if (aired is null && run.Ended)
            {
                aired = run.Start is { } from && run.End is { } to && count > 1 ? Before(from.AddDays((to - from).TotalDays * (n - 1) / (count - 1)).Date) : Weekly(run.Start, n);
            }
            else if (aired is null && n < latest)
            {
                aired = Weekly(run.Start, n);
            }

            yield return e with { Aired = aired, Minutes = e.Minutes ?? run.Minutes, Url = e.Url ?? run.Url };
        }
    }
}
