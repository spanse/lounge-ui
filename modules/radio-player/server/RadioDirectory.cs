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

    private const int Few = 5, Town = 25, MostPlaces = 8, MostLanguages = 6;

    // The first name leads to any of the servers, and the others are for when that one does not answer.
    private static readonly string[] _servers = ["all.api.radio-browser.info", "de1.api.radio-browser.info", "fi1.api.radio-browser.info"];

    // Where the directory's entries name the regions as Open-Meteo does, and many towns share a name.
    private static readonly HashSet<string> _regions = ["US", "CA", "AU"];

    // Stations call their town what its people call it, and Open-Meteo answers in English: Rome is Roma there. These are the languages to ask for,
    // with the countries that speak them. A country that is missing is only searched with the English names and by distance.
    private static readonly (string Language, string Countries)[] _languages =
    [
        ("ar", "AE BH DZ EG IQ JO KW LB LY MA OM PS QA SA SD SY TN YE"), ("bg", "BG"), ("cs", "CZ"), ("da", "DK"), ("de", "AT CH DE LI LU"),
        ("el", "CY GR"), ("es", "AR BO CL CO CR CU DO EC ES GT HN MX NI PA PE PR PY SV UY VE"), ("et", "EE"), ("fa", "IR"), ("fi", "FI"),
        ("fr", "BE CA CH FR LU MC"), ("he", "IL"), ("hr", "HR"), ("hu", "HU"), ("is", "IS"), ("it", "CH IT SM"), ("ja", "JP"), ("ko", "KR"),
        ("lt", "LT"), ("lv", "LV"), ("nl", "BE NL"), ("no", "NO"), ("pl", "PL"), ("pt", "AO BR MZ PT"), ("ro", "MD RO"), ("ru", "BY KZ RU"),
        ("sk", "SK"), ("sl", "SI"), ("sr", "RS"), ("sv", "FI SE"), ("th", "TH"), ("tr", "TR"), ("uk", "UA"), ("vi", "VN"), ("zh", "CN HK TW")
    ];

    // The short names of regions that people write after a town, where they are not simply its first letters.
    private static readonly Dictionary<string, string> _short = new(StringComparer.Ordinal)
    {
        ["US"] = " AL=Alabama; AK=Alaska; AZ=Arizona; AR=Arkansas; CA=California; CO=Colorado; CT=Connecticut; DE=Delaware; "
                + "DC=District of Columbia; FL=Florida; GA=Georgia; HI=Hawaii; ID=Idaho; IL=Illinois; IN=Indiana; IA=Iowa; KS=Kansas; "
                + "KY=Kentucky; LA=Louisiana; ME=Maine; MD=Maryland; MA=Massachusetts; MI=Michigan; MN=Minnesota; MS=Mississippi; MO=Missouri; "
                + "MT=Montana; NE=Nebraska; NV=Nevada; NH=New Hampshire; NJ=New Jersey; NM=New Mexico; NY=New York; NC=North Carolina; "
                + "ND=North Dakota; OH=Ohio; OK=Oklahoma; OR=Oregon; PA=Pennsylvania; RI=Rhode Island; SC=South Carolina; SD=South Dakota; "
                + "TN=Tennessee; TX=Texas; UT=Utah; VT=Vermont; VA=Virginia; WA=Washington; WV=West Virginia; WI=Wisconsin; WY=Wyoming; ",
        ["CA"] = " AB=Alberta; BC=British Columbia; MB=Manitoba; NB=New Brunswick; NL=Newfoundland and Labrador; NS=Nova Scotia; "
                + "NT=Northwest Territories; NU=Nunavut; ON=Ontario; PE=Prince Edward Island; PEI=Prince Edward Island; QC=Quebec; "
                + "SK=Saskatchewan; YT=Yukon; ",
        ["AU"] = " ACT=Australian Capital Territory; NSW=New South Wales; NT=Northern Territory; QLD=Queensland; SA=South Australia; "
                + "TAS=Tasmania; VIC=Victoria; WA=Western Australia; "
    };

    /// <summary>Towns by name, or by name and where they are: "Springfield, Illinois", "Springfield, IL" or "Rome, Italy".</summary>
    public async Task<List<Place>> Places(string words, CancellationToken stop)
    {
        var parts = words.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length == 0)
        {
            return [];
        }

        var towns = await Towns(parts[0], "en", stop).ConfigureAwait(false);
        if (parts.Length > 1)
        {
            var there = await In(towns, parts[0], parts[1..], stop).ConfigureAwait(false);
            // With a region that nobody knows, every town of that name is better than none.
            return Few(there.Count > 0 ? there : towns);
        }

        // Without the comma: "Springfield Illinois". Many towns have several words, so this is only tried when there is none with that name.
        var spaced = Spaces().Split(parts[0]);
        for (var i = spaced.Length - 1; towns.Count == 0 && i >= Math.Max(1, spaced.Length - 3); i--)
        {
            var name = string.Join(' ', spaced[..i]);
            towns = await In(await Towns(name, "en", stop).ConfigureAwait(false), name, [string.Join(' ', spaced[i..])], stop).ConfigureAwait(false);
        }

        return Few(towns);

        static List<Place> Few(IEnumerable<Found> towns) => [.. towns.Select(t => t.Place).DistinctBy(p => (p.Name, p.Region, p.Code)).Take(MostPlaces)];
    }

    // The towns that are in all of these: a region or a country, in English or in the language of the people there.
    private async Task<List<Found>> In(List<Found> towns, string name, string[] where, CancellationToken stop)
    {
        var there = towns.FindAll(t => where.All(w => IsIn(t.Place, w)));
        if (there.Count > 0)
        {
            return there;
        }

        var codes = towns.Select(t => t.Place.Code).ToHashSet();
        var local = await Task.WhenAll(_languages.Where(l => l.Countries.Split(' ').Any(codes.Contains)).Take(MostLanguages).Select(l => Towns(name, l.Language, stop))).ConfigureAwait(false);
        var ids = local.SelectMany(l => l).Where(t => where.All(w => IsIn(t.Place, w))).Select(t => t.Id).ToHashSet();
        return towns.FindAll(t => ids.Contains(t.Id));
    }

    private static bool IsIn(Place place, string where)
    {
        var words = Plain(where).Replace(".", string.Empty, StringComparison.Ordinal).Trim();
        var (region, country) = (Plain(place.Region ?? string.Empty), Plain(place.Country ?? string.Empty));
        bool Is(string name) => (words.Length > 2 && name.StartsWith(words, StringComparison.OrdinalIgnoreCase)) || name.Equals(words, StringComparison.OrdinalIgnoreCase);
        var code = words.ToUpperInvariant();
        return Is(region) || Is(country) || Is(region + " " + country) || code == place.Code
            || (code is "USA" && place.Code == "US") || (code is "UK" && place.Code == "GB")
            || (_short.TryGetValue(place.Code, out var names) && names.Contains($" {code}={region};", StringComparison.OrdinalIgnoreCase))
            // Such as NSW, or NRW for North Rhine-Westphalia.
            || (code.Length > 2 && code == string.Concat(region.Split([' ', '-'], StringSplitOptions.RemoveEmptyEntries).Select(w => char.ToUpperInvariant(w[0]))));
    }

    private async Task<List<Found>> Towns(string name, string language, CancellationToken stop)
    {
        var found = await Lookup(name, language, stop).ConfigureAwait(false);
        return [.. (found is { } f ? Web.List(f, "results") : [])
            // PPL and what starts with it are places where people live. The others are mountains, parks and airports.
            .Where(p => Web.Text(p, "feature_code") is { } kind && kind.StartsWith("PPL", StringComparison.Ordinal))
            .Select(p => Web.Text(p, "name") is { } name && Web.Text(p, "country_code") is { } code && Number(p, "latitude") is { } lat && Number(p, "longitude") is { } lon
                ? new Found(Number(p, "id") ?? 0, new Place(name, Web.Text(p, "admin1"), Web.Text(p, "country"), code, lat, lon))
                : null)
            .OfType<Found>()];
    }

    public async Task<List<Station>> Stations(Place place, CancellationToken stop)
    {
        var names = await Names(place, stop).ConfigureAwait(false);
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
        foreach (var name in names)
        {
            await Add($"countrycode={Uri.EscapeDataString(place.Code)}&name={Uri.EscapeDataString(name)}").ConfigureAwait(false);
        }

        await Add(Around(place, Near)).ConfigureAwait(false);
        var stations = Sort(entries.Values, place, names);
        if (stations.Count < Few)
        {
            await Add(Around(place, Far)).ConfigureAwait(false);
            stations = Sort(entries.Values, place, names);
        }

        return stations;
    }

    /// <summary>The address of a station that is not remembered any more.</summary>
    public async Task<Feed?> Find(Guid id, CancellationToken stop)
        => await Ask("stations/byuuid/" + id, stop).ConfigureAwait(false) is { ValueKind: JsonValueKind.Array } all ? all.EnumerateArray().Select(Read).FirstOrDefault()?.Feed : null;

    /// <summary>The directory asks to be told when a station is played. That is how it knows which ones are popular, and it is all that is sent.</summary>
    public Task Played(Guid id, CancellationToken stop) => Ask("url/" + id, stop);

    private Task<JsonElement?> Lookup(string words, string language, CancellationToken stop)
        => web.Get($"https://geocoding-api.open-meteo.com/v1/search?count=100&language={language}&format=json&name=" + Uri.EscapeDataString(words), stop);

    // What the town is called, in English and by its people, each with and without accents.
    private async Task<string[]> Names(Place place, CancellationToken stop)
    {
        async Task<string?> In(string language)
        {
            using var patience = CancellationTokenSource.CreateLinkedTokenSource(stop);
            patience.CancelAfter(TimeSpan.FromSeconds(5));
            try
            {
                var found = await Lookup(place.Name, language, patience.Token).ConfigureAwait(false);
                return (found is { } f ? Web.List(f, "results") : [])
                    .Where(p => Number(p, "latitude") is { } lat && Number(p, "longitude") is { } lon && Distance(lat, lon, place.Lat, place.Lon) < 1)
                    .Select(p => Web.Text(p, "name")).FirstOrDefault();
            }
            catch (Exception e) when (!stop.IsCancellationRequested && e is (HttpRequestException or JsonException or KeyRefusedException or OperationCanceledException))
            {
                return null; // The English name has to do.
            }
        }

        var local = await Task.WhenAll(_languages.Where(l => l.Countries.Split(' ').Contains(place.Code)).Select(l => In(l.Language))).ConfigureAwait(false);
        return [.. local.Prepend(place.Name).OfType<string>().Where(n => n.Length > 0).SelectMany(n => new[] { n, Plain(n) }).Distinct(StringComparer.OrdinalIgnoreCase)];
    }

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
    private static List<Station> Sort(IEnumerable<Entry> entries, Place place, string[] names)
    {
        var groups = new List<Group>();
        foreach (var e in entries)
        {
            if (Where(e, place, names) is not { } away)
            {
                continue;
            }

            var group = Named(e, place, names, away > Town ? away : null);
            var same = groups.FirstOrDefault(g => g.Key == group.Key || (g.Call is not null && g.Call == group.Call && g.Dial == group.Dial));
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

        return [.. groups.OrderBy(g => g.Away ?? 0).Select(g => g.Station)];
    }

    // How far away a station is in kilometres, or null when it is somewhere else.
    private static int? Where(Entry e, Place place, string[] names)
    {
        if (e.Lat is { } lat && e.Lon is { } lon && (lat != 0 || lon != 0))
        {
            var km = Distance(lat, lon, place.Lat, place.Lon);
            return km <= Far ? (int)Math.Round(km) : null;
        }

        var named = Regex.IsMatch(Plain(e.Name), $@"(?<!\bNew ){Word(names)}", RegexOptions.IgnoreCase);
        // "ON" is as good as "Ontario", but another region's name means another town of the same name.
        var elsewhere = _regions.Contains(place.Code) && e.State.Length > 3 && place.Region is not null
            && !Plain(e.State).Contains(Plain(place.Region), StringComparison.OrdinalIgnoreCase) && !Plain(e.State).Contains(Plain(place.Name), StringComparison.OrdinalIgnoreCase);
        return named && !elsewhere ? 0 : null;
    }

    // Any of the names as a word of its own. Chinese and Japanese put no spaces between words.
    private static string Word(string[] names) => "(?:" + string.Join('|', names.Select(n => n[0] >= '\u2E80' ? Regex.Escape(n) : $@"(?<!\w){Regex.Escape(n)}(?!\w)")) + ")";

    // Many entries look like this: WXYZ 96.3 "THE WAVE" Springfield, IL -MP3. What people call the station is in the quotes.
    private static Group Named(Entry e, Place place, string[] names, int? away)
    {
        var dial = Fm().Match(e.Name) is { Success: true } fm ? fm.Value.Replace(',', '.') : Am().Matches(e.Name).Select(m => m.Value).FirstOrDefault(v => OnAm(int.Parse(v, CultureInfo.InvariantCulture), place));
        var town = "(?:" + string.Join('|', names.Select(Regex.Escape)) + ")";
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
            name = place.Region is null ? name : Regex.Replace(name, $@",\s*{Regex.Escape(place.Region)}$", string.Empty, RegexOptions.IgnoreCase);
            name = Regex.Replace(name, $@"\s*[-–,|]\s*{town}$", string.Empty, RegexOptions.IgnoreCase);
            // "Classic Rock Springfield" is still a name without the town, and "Radio Springfield" is not.
            name = Regex.Replace(name, $@"^(\S+\s+\S.*?)\s+{town}$", "$1", RegexOptions.IgnoreCase);
            name = Spaces().Replace(name, " ").Trim(' ', '-', '–', ',', '|');
        }

        if (name.Length == 0)
        {
            name = e.Name;
        }

        var key = Regex.Replace(Plain(name), $@"{Word(names)}|(?<!\w)(FM|AM)(?!\w)|[^\w]", string.Empty, RegexOptions.IgnoreCase).ToUpperInvariant();
        // Without a frequency it could be an ordinary word, such as WAVE, or one of several stations that share it.
        var call = dial is not null && e.Country is ("CA" or "MX" or "US") && Call().Match(e.Name) is { Success: true } c ? c.Value : null;
        return new Group(key.Length == 0 ? name : key, call, name, e) { About = string.IsNullOrEmpty(about) ? null : about, Dial = dial, Away = away };
    }

    // The Americas have a station every 10 kHz, and the rest of the world every 9.
    private static bool OnAm(int khz, Place place) => place.Lon < -30 ? khz is >= 530 and <= 1700 && khz % 10 == 0 : khz is >= 531 and <= 1602 && khz % 9 == 0;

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

    [GeneratedRegex(@"(?<![\d.,])(7[6-9]|[89]\d|10[0-8])[.,]\d(?!\d)")]
    private static partial Regex Fm();

    [GeneratedRegex(@"(?<![\d.,])([5-9]\d\d|1[0-7]\d\d)(?![\d.,]|\s*k(?!Hz))", RegexOptions.IgnoreCase)]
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

    [GeneratedRegex(@",\s*\p{Lu}{2,3}$")]
    private static partial Regex Province();

    // A call sign of Canada, Mexico or the United States. Entries there often have it, and then differ in the rest of the name.
    [GeneratedRegex(@"\b(C[F-KYZ][A-Z]{2}|[KW][A-Z]{3}|X[EH][A-Z]{1,5})\b(?!.*\bHD ?[2-9])")]
    private static partial Regex Call();

    // Id: the same in every language.
    private sealed record Found(double Id, Place Place);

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

        public Station Station => new(Name, About, Dial, Away, [.. Entries.OrderBy(e => e.Feed.Hls).ThenByDescending(e => e.Bitrate).Select(e => e.Feed)]);
    }
}
