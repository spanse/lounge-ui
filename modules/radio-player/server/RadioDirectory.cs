using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace Jellyfin.Plugin.Lounge.RadioPlayer;

/// <summary>A town, as someone can choose it.</summary>
/// <param name="Code">Its country, in two letters.</param>
public sealed record Place(string Name, string? Region, string? Country, string Code, double Lat, double Lon);

/// <summary>One address at which a station can be heard.</summary>
/// <param name="Hls">Whether it is a list of short files, which many browsers cannot play by themselves.</param>
public sealed record Feed(Guid Id, string Url, bool Hls);

/// <summary>A station, with every address that is known of it, the best first.</summary>
/// <param name="About">What else its entry says, such as the call sign.</param>
/// <param name="Dial">Its frequency, or null.</param>
/// <param name="Away">How far away it is, in kilometres, or null when it is in the town itself.</param>
public sealed record Station(string Name, string? About, string? Dial, int? Away, IReadOnlyList<Feed> Feeds);

/// <summary>
/// Finds towns with Open-Meteo and stations with Radio Browser, a public directory that anyone can add to. So the same station can be in it several
/// times, the names hold all kinds of things, and many entries do not say where they are.
/// </summary>
public sealed partial class RadioDirectory(Web web)
{
    /// <summary>How far away a station can be and still be nearby, in kilometres, and the same where there are few.</summary>
    public const int Near = 100, Far = 300;

    private const int Few = 5, Town = 25;

    // The first name leads to any of the servers, and the others are for when that one does not answer.
    private static readonly string[] _servers = ["all.api.radio-browser.info", "de1.api.radio-browser.info", "fi1.api.radio-browser.info"];

    // Where the directory's entries name the regions as Open-Meteo does, and many towns share a name.
    private static readonly HashSet<string> _regions = ["US", "CA", "AU"];

    public async Task<List<Place>> Places(string words, CancellationToken stop)
    {
        var found = await web.Get("https://geocoding-api.open-meteo.com/v1/search?count=20&language=en&format=json&name=" + Uri.EscapeDataString(words), stop).ConfigureAwait(false);
        return [.. (found is { } f ? Web.List(f, "results") : [])
            // PPL and what starts with it are places where people live. The others are mountains, parks and airports.
            .Where(p => Web.Text(p, "feature_code") is { } kind && kind.StartsWith("PPL", StringComparison.Ordinal))
            .Select(p => Web.Text(p, "name") is { } name && Web.Text(p, "country_code") is { } code && Number(p, "latitude") is { } lat && Number(p, "longitude") is { } lon
                ? new Place(name, Web.Text(p, "admin1"), Web.Text(p, "country"), code, lat, lon)
                : null)
            .OfType<Place>().DistinctBy(p => (p.Name, p.Region, p.Code)).Take(8)];
    }

    public async Task<List<Station>> Stations(Place place, CancellationToken stop)
    {
        var entries = new Dictionary<Guid, Entry>();
        async Task Add(string query)
        {
            var found = await Ask("stations/search?hidebroken=true&limit=200&order=clickcount&reverse=true&" + query, stop).ConfigureAwait(false);
            foreach (var e in found is { ValueKind: JsonValueKind.Array } all ? all.EnumerateArray().Select(Read).OfType<Entry>() : [])
            {
                entries.TryAdd(e.Feed.Id, e);
            }
        }

        // By name too, because many entries do not say where the station is.
        foreach (var name in new[] { place.Name, Plain(place.Name) }.Distinct(StringComparer.OrdinalIgnoreCase))
        {
            await Add($"countrycode={Uri.EscapeDataString(place.Code)}&name={Uri.EscapeDataString(name)}").ConfigureAwait(false);
        }

        await Add(Around(place, Near)).ConfigureAwait(false);
        var stations = Sort(entries.Values, place);
        if (stations.Count < Few)
        {
            await Add(Around(place, Far)).ConfigureAwait(false);
            stations = Sort(entries.Values, place);
        }

        return stations;
    }

    /// <summary>The address of a station that is not remembered any more.</summary>
    public async Task<Feed?> Find(Guid id, CancellationToken stop)
        => await Ask("stations/byuuid/" + id, stop).ConfigureAwait(false) is { ValueKind: JsonValueKind.Array } all ? all.EnumerateArray().Select(Read).FirstOrDefault()?.Feed : null;

    /// <summary>The directory asks to be told when a station is played. That is how it knows which ones are popular, and it is all that is sent.</summary>
    public Task Played(Guid id, CancellationToken stop) => Ask("url/" + id, stop);

    private async Task<JsonElement?> Ask(string path, CancellationToken stop)
    {
        for (var i = 0; ; i++)
        {
            using var patience = CancellationTokenSource.CreateLinkedTokenSource(stop);
            patience.CancelAfter(TimeSpan.FromSeconds(12));
            try
            {
                return await web.Get($"https://{_servers[i]}/json/{path}", patience.Token).ConfigureAwait(false);
            }
            catch (Exception e) when (i < _servers.Length - 1 && !stop.IsCancellationRequested && e is (HttpRequestException or JsonException or KeyRefusedException or OperationCanceledException))
            {
                // The next one is asked.
            }
        }
    }

    private static string Around(Place place, int km) => string.Create(CultureInfo.InvariantCulture, $"geo_lat={place.Lat:0.####}&geo_long={place.Lon:0.####}&geo_distance={km * 1000}");

    private static Entry? Read(JsonElement e)
    {
        var address = Web.Text(e, "url_resolved") is { Length: > 0 } resolved ? resolved : Web.Text(e, "url");
        if (!Guid.TryParse(Web.Text(e, "stationuuid"), out var id) || Web.Text(e, "name") is not { } name || string.IsNullOrWhiteSpace(name)
            || !Uri.TryCreate(address, UriKind.Absolute, out var url) || (url.Scheme != Uri.UriSchemeHttp && url.Scheme != Uri.UriSchemeHttps))
        {
            return null;
        }

        var hls = Web.Whole(e, "hls") == 1 || url.AbsolutePath.EndsWith(".m3u8", StringComparison.OrdinalIgnoreCase);
        return new Entry(new Feed(id, url.AbsoluteUri, hls), Spaces().Replace(name, " ").Trim(), Web.Text(e, "state")?.Trim() ?? string.Empty, Web.Text(e, "countrycode") ?? string.Empty, Number(e, "geo_lat"), Number(e, "geo_long"), Web.Whole(e, "bitrate") ?? 0);
    }

    // The town's own stations first, by how often they are played, and then the others by how far away they are.
    private static List<Station> Sort(IEnumerable<Entry> entries, Place place)
    {
        var groups = new List<Group>();
        foreach (var e in entries)
        {
            if (Where(e, place) is not { } away)
            {
                continue;
            }

            var group = Named(e, place, away > Town ? away : null);
            var same = groups.FirstOrDefault(g => g.Key == group.Key || (g.Call is not null && g.Call == group.Call && (g.Dial is null || group.Dial is null || g.Dial == group.Dial)));
            if (same is null)
            {
                groups.Add(group);
                continue;
            }

            same.Entries.Add(e);
            same.About ??= group.About;
            same.Dial ??= group.Dial;
            same.Away = same.Away is null || group.Away is null ? null : Math.Min(same.Away.Value, group.Away.Value);
        }

        return [.. groups.OrderBy(g => g.Away ?? 0).Select(g => new Station(g.Name, g.About, g.Dial, g.Away, [.. g.Entries.OrderBy(e => e.Feed.Hls).ThenByDescending(e => e.Bitrate).Select(e => e.Feed)]))];
    }

    // How far away a station is in kilometres, or null when it is somewhere else.
    private static int? Where(Entry e, Place place)
    {
        if (e.Lat is { } lat && e.Lon is { } lon && (lat != 0 || lon != 0))
        {
            var km = Distance(lat, lon, place.Lat, place.Lon);
            return km <= Far ? (int)Math.Round(km) : null;
        }

        var name = Regex.Escape(Plain(place.Name));
        var named = Regex.IsMatch(Plain(e.Name), $@"(?<!\w)(?<!\bNew ){name}(?!\w)", RegexOptions.IgnoreCase);
        // "ON" is as good as "Ontario", but another region's name means another town of the same name.
        var elsewhere = _regions.Contains(place.Code) && e.State.Length > 3 && place.Region is not null
            && !Plain(e.State).Contains(Plain(place.Region), StringComparison.OrdinalIgnoreCase) && !Plain(e.State).Contains(Plain(place.Name), StringComparison.OrdinalIgnoreCase);
        return named && !elsewhere ? 0 : null;
    }

    // Many entries look like this: CFWD 96.3 "CRUZ FM" Saskatoon, SK -MP3. What people call the station is in the quotes.
    private static Group Named(Entry e, Place place, int? away)
    {
        var dial = Fm().Match(e.Name) is { Success: true } fm ? fm.Value.Replace(',', '.') : Am().Match(e.Name) is { Success: true } am ? am.Value : null;
        string name;
        string? about = null;
        if (Quoted().Match(e.Name) is { Success: true } quoted)
        {
            name = Loud().Replace(quoted.Groups[1].Value.Trim(), w => w.Value[..1] + w.Value[1..].ToLowerInvariant());
            about = e.Name[..quoted.Index].Trim(' ', '-', ',');
            if (dial is not null && !name.Any(char.IsDigit))
            {
                name = dial + " " + name;
            }
        }
        else
        {
            name = Brackets().Replace(e.Name, " ");
            name = Ending().Replace(name.Trim(), string.Empty);
            name = Province().Replace(name, string.Empty);
            name = Regex.Replace(name, $@"\s*[-–,|]\s*{Regex.Escape(place.Name)}$", string.Empty, RegexOptions.IgnoreCase);
            // "CBC Radio One Saskatoon" is still a name without the town, and "Radio Saskatoon" is not.
            name = Regex.Replace(name, $@"^(\S+\s+\S.*?)\s+{Regex.Escape(place.Name)}$", "$1", RegexOptions.IgnoreCase);
            name = Spaces().Replace(name, " ").Trim(' ', '-', '–', ',', '|');
        }

        if (name.Length == 0)
        {
            name = e.Name;
        }

        var key = Regex.Replace(Plain(name), $@"(?<!\w)({Regex.Escape(Plain(place.Name))}|FM|AM)(?!\w)|[^\w]", string.Empty, RegexOptions.IgnoreCase).ToUpperInvariant();
        var call = e.Country == "CA" && Call().Match(e.Name) is { Success: true } c ? c.Value : null;
        return new Group(key.Length == 0 ? name : key, call, name, e) { About = string.IsNullOrEmpty(about) ? null : about, Dial = dial, Away = away };
    }

    private static double Distance(double lat, double lon, double toLat, double toLon)
    {
        static double Rad(double degrees) => degrees * Math.PI / 180;
        var a = Math.Pow(Math.Sin(Rad(toLat - lat) / 2), 2) + (Math.Cos(Rad(lat)) * Math.Cos(Rad(toLat)) * Math.Pow(Math.Sin(Rad(toLon - lon) / 2), 2));
        return 12742 * Math.Asin(Math.Min(1, Math.Sqrt(a)));
    }

    /// <summary>Without accents: Montréal is often written Montreal.</summary>
    private static string Plain(string text) => string.Concat(text.Normalize(NormalizationForm.FormD).Where(c => CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark)).Normalize(NormalizationForm.FormC);

    private static double? Number(JsonElement e, string name) => e.ValueKind == JsonValueKind.Object && e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Number ? v.GetDouble() : null;

    [GeneratedRegex(@"\s+")]
    private static partial Regex Spaces();

    [GeneratedRegex(@"(?<![\d.,])(8[7-9]|9\d|10[0-8])[.,]\d(?!\d)")]
    private static partial Regex Fm();

    [GeneratedRegex(@"(?<![\d.,])(5[3-9]0|[6-9]\d0|1[0-6]\d0)(?![\d.,]|\s*k)")]
    private static partial Regex Am();

    [GeneratedRegex("[\"“”]([^\"“”]+)[\"“”]")]
    private static partial Regex Quoted();

    // Words in capitals that are too long for an abbreviation.
    [GeneratedRegex(@"\b\p{Lu}{4,}\b")]
    private static partial Regex Loud();

    [GeneratedRegex(@"\([^)]*\)|\[[^\]]*\]")]
    private static partial Regex Brackets();

    [GeneratedRegex(@"(\s*[-–|,]?\s*\b(MP3|AAC\+?|HE-AAC|OGG|OPUS|HLS|\d+\s*kbps|\d+k)(?!\w))+$", RegexOptions.IgnoreCase)]
    private static partial Regex Ending();

    [GeneratedRegex(@",\s*\p{Lu}{2}$")]
    private static partial Regex Province();

    // A Canadian call sign.
    [GeneratedRegex(@"\bC[F-KYZ][A-Z]{2}\b")]
    private static partial Regex Call();

    private sealed record Entry(Feed Feed, string Name, string State, string Country, double? Lat, double? Lon, int Bitrate);

    private sealed class Group(string key, string? call, string name, Entry first)
    {
        public string Key => key;

        public string? Call => call;

        public string Name => name;

        public string? About { get; set; }

        public string? Dial { get; set; }

        public int? Away { get; set; }

        public List<Entry> Entries { get; } = [first];
    }
}
