using System.Collections.Concurrent;
using System.Globalization;
using System.IO.Compression;
using System.Net;
using System.Text;
using System.Text.Json;
using System.Xml.Linq;

namespace Jellyfin.Plugin.Lounge.Curator;

/// <summary>The source answered, but does not accept the key or client name it was given.</summary>
public sealed class KeyRefusedException(string message) : Exception(message);

/// <summary>Reads the sources over the internet, one call at a time for each, as slowly as each asks for.</summary>
public sealed class Web(IHttpClientFactory http)
{
    /// <summary>Wikimedia refuses programs that do not say where they come from.</summary>
    public const string Client = "Lounge/1.0 (https://github.com/spanse/lounge-ui)";

    // Milliseconds from one call to the next. AniList allows 30 a minute, Jikan 60, and AniDB bans clients that hurry.
    private static readonly Dictionary<string, int> _pace = new()
    {
        ["graphql.anilist.co"] = 2100, ["api.jikan.moe"] = 1100, ["api.anidb.net"] = 4000, ["api.tvmaze.com"] = 550, ["query.wikidata.org"] = 550, ["kitsu.io"] = 400, ["api.trakt.tv"] = 350
    };

    private readonly ConcurrentDictionary<string, Turn> _turns = new();

    public static string? Text(JsonElement e, string name) => e.ValueKind == JsonValueKind.Object && e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

    public static int? Whole(JsonElement e, string name) => e.ValueKind == JsonValueKind.Object && e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetInt32(out var n) ? n : null;

    /// <summary>The day in a text that starts with one, such as "2004-10-05" or "2004-10-05T00:00:00+00:00".</summary>
    public static DateTime? Date(JsonElement e, string name) => Date(Text(e, name));

    public static DateTime? Date(string? text) => text is { Length: >= 10 } && DateTime.TryParseExact(text[..10], "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal, out var d) ? d : null;

    public static IEnumerable<JsonElement> List(JsonElement e, string name) => e.ValueKind == JsonValueKind.Object && e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Array ? v.EnumerateArray() : [];

    public static HttpContent Json(object value) => new StringContent(JsonSerializer.Serialize(value), Encoding.UTF8, "application/json");

    /// <summary>Null means the source does not have it. Anything else that goes wrong is an error, so it is asked again next time.</summary>
    public async Task<JsonElement?> Get(string url, CancellationToken stop, Func<HttpContent>? body = null, params (string Name, string Value)[] headers)
    {
        if (await Read(url, stop, body, headers).ConfigureAwait(false) is not { } data)
        {
            return null;
        }

        using var parsed = JsonDocument.Parse(data);
        return parsed.RootElement.Clone();
    }

    public async Task<XElement?> GetXml(string url, CancellationToken stop)
        => await Read(url, stop, null).ConfigureAwait(false) is { } data ? XDocument.Load(new MemoryStream(data)).Root : null;

    private async Task<byte[]?> Read(string url, CancellationToken stop, Func<HttpContent>? body, params (string Name, string Value)[] headers)
    {
        var host = new Uri(url).Host;
        var turn = _turns.GetOrAdd(host, _ => new Turn());
        await turn.Gate.WaitAsync(stop).ConfigureAwait(false);
        try
        {
            for (var tries = 0; ; tries++)
            {
                var wait = turn.Next - DateTime.UtcNow;
                if (wait > TimeSpan.Zero)
                {
                    await Task.Delay(wait, stop).ConfigureAwait(false);
                }

                using var client = http.CreateClient();
                client.Timeout = TimeSpan.FromSeconds(60);
                using var ask = new HttpRequestMessage(body is null ? HttpMethod.Get : HttpMethod.Post, url);
                ask.Headers.UserAgent.ParseAdd(host == "commons.wikimedia.org" ? Client : "Lounge/1.0");
                ask.Headers.Accept.ParseAdd("application/json, application/xml;q=0.9, */*;q=0.8");
                foreach (var (name, value) in headers)
                {
                    ask.Headers.TryAddWithoutValidation(name, value);
                }

                ask.Content = body?.Invoke();
                HttpResponseMessage reply;
                try
                {
                    reply = await client.SendAsync(ask, stop).ConfigureAwait(false);
                }
                finally
                {
                    turn.Next = DateTime.UtcNow.AddMilliseconds(_pace.GetValueOrDefault(host, 250));
                }

                using (reply)
                {
                    if (reply.StatusCode == HttpStatusCode.NotFound)
                    {
                        return null;
                    }

                    if (reply.StatusCode is HttpStatusCode.TooManyRequests or HttpStatusCode.ServiceUnavailable or HttpStatusCode.GatewayTimeout or HttpStatusCode.BadGateway && tries < 3)
                    {
                        var seconds = Math.Clamp(reply.Headers.RetryAfter?.Delta?.TotalSeconds ?? 10, 1, 65);
                        turn.Next = DateTime.UtcNow.AddSeconds(seconds);
                        continue;
                    }

                    if (reply.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden)
                    {
                        // OMDb answers the same way once a key has had its 1,000 calls for the day.
                        if ((await reply.Content.ReadAsStringAsync(stop).ConfigureAwait(false)).Contains("limit reached", StringComparison.OrdinalIgnoreCase))
                        {
                            throw new HttpRequestException($"{host}: daily limit reached");
                        }

                        throw new KeyRefusedException($"{host} answered {(int)reply.StatusCode}");
                    }

                    reply.EnsureSuccessStatusCode();
                    var data = await reply.Content.ReadAsByteArrayAsync(stop).ConfigureAwait(false);

                    // AniDB always answers compressed, whether or not that was asked for.
                    if (data is [0x1f, 0x8b, ..])
                    {
                        using var packed = new GZipStream(new MemoryStream(data), CompressionMode.Decompress);
                        using var plain = new MemoryStream();
                        await packed.CopyToAsync(plain, stop).ConfigureAwait(false);
                        data = plain.ToArray();
                    }

                    return data;
                }
            }
        }
        finally
        {
            turn.Gate.Release();
        }
    }

    private sealed class Turn
    {
        public SemaphoreSlim Gate { get; } = new(1);

        public DateTime Next { get; set; }
    }
}
