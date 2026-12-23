using System.Globalization;
using System.Text.Json;
using static Jellyfin.Plugin.Lounge.Curator.Web;

namespace Jellyfin.Plugin.Lounge.Curator;

/// <summary>Reads the general sources that need a key.</summary>
public sealed class KeySources(Web web)
{
    private const string TvdbApi = "https://api4.thetvdb.com/v4";
    private const string TraktApi = "https://api.trakt.tv";

    private (string For, string Token)? _pass;

    public async Task<GuideShow?> Tvdb(SourceKey key, string? tvdb, string? imdb, CancellationToken stop)
    {
        var pass = ("Authorization", "Bearer " + await SignIn(key, stop).ConfigureAwait(false));
        if (tvdb is null && imdb is not null && await web.Get($"{TvdbApi}/search/remoteid/{Uri.EscapeDataString(imdb)}", stop, null, pass).ConfigureAwait(false) is { } found)
        {
            tvdb = List(found, "data").Select(r => r.TryGetProperty("series", out var s) ? Whole(s, "id") : null).FirstOrDefault(i => i is not null)?.ToString(CultureInfo.InvariantCulture);
        }

        if (tvdb is null || await web.Get($"{TvdbApi}/series/{Uri.EscapeDataString(tvdb)}/extended?short=true", stop, null, pass).ConfigureAwait(false) is not { } about)
        {
            return null;
        }

        var show = about.GetProperty("data");
        var url = "https://thetvdb.com/series/" + (Text(show, "slug") ?? tvdb);
        var episodes = new List<GuideEpisode>();
        string? english = null;
        for (var page = 0; page < 40; page++)
        {
            if (await web.Get($"{TvdbApi}/series/{Uri.EscapeDataString(tvdb)}/episodes/default/eng?page={page}", stop, null, pass).ConfigureAwait(false) is not { } part)
            {
                break;
            }

            var data = part.GetProperty("data");
            english ??= Text(data, "name") ?? (data.TryGetProperty("series", out var inner) ? Text(inner, "name") : null);
            var l = List(data, "episodes").ToList();
            episodes.AddRange(l.Where(e => Whole(e, "seasonNumber") is not null && Whole(e, "number") is not null).Select(e => new GuideEpisode(Whole(e, "seasonNumber")!.Value, Whole(e, "number")!.Value, Text(e, "name") ?? string.Empty, Date(e, "aired"), Whole(e, "runtime"), e.TryGetProperty("id", out var id) ? $"{url}/episodes/{id}" : null)));
            if (l.Count == 0 || !part.TryGetProperty("links", out var links) || Text(links, "next") is null)
            {
                break;
            }
        }

        var ended = show.TryGetProperty("status", out var status) && Text(status, "name") == "Ended";
        var language = Text(show, "originalLanguage") switch { null => null, "eng" => "en", "jpn" => "ja", _ => "other" };
        return new GuideShow(english ?? Text(show, "name") ?? string.Empty, language, ended, episodes, SourceChoice.Tvdb, url);
    }

    public async Task<GuideShow?> Omdb(SourceKey key, string? imdb, CancellationToken stop)
    {
        if (imdb is null)
        {
            return null;
        }

        var episodes = new List<GuideEpisode>();
        var (name, seasons) = (string.Empty, 1);
        for (var season = 1; season <= Math.Min(seasons, 100); season++)
        {
            var part = await OmdbAsk(key, $"i={Uri.EscapeDataString(imdb)}&Season={season}", stop).ConfigureAwait(false);
            if (part is null)
            {
                continue;
            }

            name = Text(part.Value, "Title") ?? name;
            seasons = int.TryParse(Text(part.Value, "totalSeasons"), CultureInfo.InvariantCulture, out var n) ? n : seasons;
            foreach (var e in List(part.Value, "Episodes"))
            {
                if (int.TryParse(Text(e, "Episode"), CultureInfo.InvariantCulture, out var number) && number > 0)
                {
                    episodes.Add(new GuideEpisode(season, number, Text(e, "Title") ?? string.Empty, Date(e, "Released"), null, "https://www.imdb.com/title/" + Text(e, "imdbID")));
                }
            }
        }

        // It does not say whether a show has ended, or list specials.
        return episodes.Count == 0 ? null : new GuideShow(name, null, false, episodes, SourceChoice.Omdb, $"https://www.imdb.com/title/{imdb}", false);
    }

    public async Task<GuideShow?> Trakt(SourceKey key, string? tvdb, string? imdb, CancellationToken stop)
    {
        (string, string)[] pass = [("trakt-api-key", key.First), ("trakt-api-version", "2")];
        var id = imdb;
        if (id is null && tvdb is not null && await web.Get($"{TraktApi}/search/tvdb/{Uri.EscapeDataString(tvdb)}?type=show", stop, null, pass).ConfigureAwait(false) is { ValueKind: JsonValueKind.Array } found)
        {
            id = found.EnumerateArray().Select(r => Text(r.GetProperty("show").GetProperty("ids"), "slug")).FirstOrDefault();
        }

        if (id is null || await web.Get($"{TraktApi}/shows/{Uri.EscapeDataString(id)}?extended=full", stop, null, pass).ConfigureAwait(false) is not { } show
            || await web.Get($"{TraktApi}/shows/{Uri.EscapeDataString(id)}/seasons?extended=full,episodes", stop, null, pass).ConfigureAwait(false) is not { } seasons)
        {
            return null;
        }

        var url = "https://trakt.tv/shows/" + (Text(show.GetProperty("ids"), "slug") ?? id);
        var episodes = seasons.EnumerateArray().SelectMany(s => List(s, "episodes")).Where(e => Whole(e, "season") is not null && Whole(e, "number") is not null)
            .Select(e => new GuideEpisode(Whole(e, "season")!.Value, Whole(e, "number")!.Value, Text(e, "title") ?? string.Empty, Date(e, "first_aired"), Whole(e, "runtime"), $"{url}/seasons/{Whole(e, "season")}/episodes/{Whole(e, "number")}")).ToList();
        return new GuideShow(Text(show, "title") ?? string.Empty, Text(show, "language"), Text(show, "status") is "ended" or "canceled", episodes, SourceChoice.Trakt, url);
    }

    /// <summary>Asks for one thing that is sure to exist, to see whether the key works.</summary>
    public async Task Try(string source, SourceKey key, CancellationToken stop)
    {
        switch (source)
        {
            case SourceChoice.Tvdb:
                _pass = null;
                await SignIn(key, stop).ConfigureAwait(false);
                break;
            case SourceChoice.Omdb:
                await OmdbAsk(key, "i=tt0944947", stop).ConfigureAwait(false);
                break;
            case SourceChoice.Trakt:
                await web.Get($"{TraktApi}/shows/breaking-bad", stop, null, ("trakt-api-key", key.First), ("trakt-api-version", "2")).ConfigureAwait(false);
                break;
        }
    }

    private async Task<JsonElement?> OmdbAsk(SourceKey key, string what, CancellationToken stop)
        => await web.Get($"https://www.omdbapi.com/?apikey={Uri.EscapeDataString(key.First)}&{what}", stop).ConfigureAwait(false) is { } a && Text(a, "Response") == "True" ? a : null;

    // The pass lasts a month. It is kept until the server restarts or the key changes.
    private async Task<string> SignIn(SourceKey key, CancellationToken stop)
    {
        var mine = key.First + "\n" + key.Second;
        if (_pass is { } pass && pass.For == mine)
        {
            return pass.Token;
        }

        var body = new Dictionary<string, string> { ["apikey"] = key.First };
        if (key.Second.Length > 0)
        {
            body["pin"] = key.Second;
        }

        var answer = await web.Get($"{TvdbApi}/login", stop, () => Json(body)).ConfigureAwait(false);
        var token = answer is { } a && a.TryGetProperty("data", out var data) ? Text(data, "token") : null;
        _pass = (mine, token ?? throw new KeyRefusedException("TheTVDB gave no token"));
        return token;
    }
}
