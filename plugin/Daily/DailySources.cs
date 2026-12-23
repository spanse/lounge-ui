using System.Globalization;
using System.Net;
using System.Text.Json;
using System.Text.RegularExpressions;
using Jellyfin.Plugin.Lounge.Curator;

namespace Jellyfin.Plugin.Lounge.Daily;

/// <summary>A picture or video that may be shown, and who to credit for it.</summary>
public sealed record Shot(string Id, bool Video, string Title, string By, string Licence, string? LicenceUrl, string Page, string Source, string Url, double Seconds);

/// <summary>A subject, and what to ask each source for: words for Pexels and NASA, a subject's name for Wikimedia Commons. A source with no words for a theme is not asked about it.</summary>
public sealed record Theme(string Key, string Name, string[] Pexels, string[] Commons, string[] Nasa);

/// <summary>Finds pictures and videos that their owners allow to be used like this.</summary>
public sealed partial class DailySources(Web web)
{
    public const string Pexels = "Pexels";
    public const string Commons = "Wikimedia Commons";
    public const string Nasa = "NASA";

    public static IReadOnlyList<Theme> Themes { get; } =
    [
        new("jellyfish", "Jellyfish", ["jellyfish", "jellyfish aquarium", "moon jellyfish", "sea nettle jellyfish"], ["Cnidaria"], []),
        new("aquarium", "Aquariums and reefs", ["aquarium fish", "coral reef", "clownfish anemone", "sea turtle underwater", "fish school underwater"], ["Amphiprion", "Actiniaria", "Actinopterygii", "Cephalopoda", "Chelonia mydas", "Chondrichthyes", "Echinodermata"], []),
        new("coast", "Oceans and coasts", ["ocean waves aerial", "rocky coast", "beach sunset", "lighthouse sea"], ["Hawaii", "Madeira", "Cornwall", "Lysekil Municipality", "French Polynesia", "Lanzarote"], []),
        new("land", "Landscapes", ["mountain landscape", "waterfall forest", "autumn forest", "northern lights", "misty valley"], ["Iceland by User:Poco a poco", "New Zealand by User:Podzemnik", "Yellowstone National Park", "Yosemite National Park", "Grand Canyon National Park", "Hautes-Pyrénées", "Alaska", "British Columbia", "Greenland", "Antelope Canyon"], []),
        new("wild", "Wildlife", ["wildlife", "birds in flight", "fox forest", "elephant herd"], ["Panthera leo", "Loxodonta africana", "Cervidae", "Cetacea", "Fratercula arctica", "Alcedinidae", "Felidae"], []),
        new("space", "Space", [], ["Orion Nebula", "galaxies", "Carina Nebula"], ["nebula", "spiral galaxy", "Hubble star cluster", "aurora from space station", "Jupiter clouds", "Saturn rings"]),
        new("city", "Cities", ["city skyline night", "city aerial evening", "old town street"], ["New York City", "Hong Kong", "Chicago", "Tokyo"], []),
        new("earth", "Earth from above", ["aerial river delta", "aerial nature"], ["Earth from space"], ["phytoplankton bloom", "river delta from space", "Earth observation space station"])
    ];

    public static IEnumerable<string> For(Theme theme, bool pexels)
    {
        if (pexels && theme.Pexels.Length > 0)
        {
            yield return Pexels;
        }

        if (theme.Commons.Length > 0)
        {
            yield return Commons;
        }

        if (theme.Nasa.Length > 0)
        {
            yield return Nasa;
        }
    }

    public static string[] Words(Theme theme, string source) => source switch { Pexels => theme.Pexels, Commons => theme.Commons, _ => theme.Nasa };

    public Task<List<Shot>> Find(string source, string words, string key, CancellationToken stop) => source switch
    {
        Pexels => FromPexels(words, key, stop),
        Commons => FromCommons(words, stop),
        _ => FromNasa(words, stop)
    };

    private async Task<List<Shot>> FromPexels(string words, string key, CancellationToken stop)
    {
        var found = await web.Get("https://api.pexels.com/v1/videos/search?orientation=landscape&size=medium&per_page=60&query=" + Uri.EscapeDataString(words), stop, null, ("Authorization", key)).ConfigureAwait(false);
        var shots = new List<Shot>();
        foreach (var v in found is { } f ? Web.List(f, "videos") : [])
        {
            var seconds = Web.Whole(v, "duration") ?? 0;
            var file = Web.List(v, "video_files")
                .Select(x => (Link: Web.Text(x, "link"), Type: Web.Text(x, "file_type"), W: Web.Whole(x, "width") ?? 0, H: Web.Whole(x, "height") ?? 0))
                .Where(x => x is { Link: not null, Type: "video/mp4" } && x.W >= 1280 && x.W > x.H)
                .OrderBy(x => x.W > 1920 ? 1 : 0).ThenBy(x => Math.Abs(1920 - x.W)).FirstOrDefault();
            if (file.Link is null || seconds is < 6 or > 90 || Web.Whole(v, "id") is not { } id || Web.Text(v, "url") is not { } page)
            {
                continue;
            }

            var by = v.TryGetProperty("user", out var user) ? Web.Text(user, "name") : null;
            shots.Add(new Shot("pexels-" + id, true, Named(page), by ?? "Pexels", "Pexels License", "https://www.pexels.com/license/", page, Pexels, file.Link, seconds));
        }

        return shots;
    }

    // words: one of the site's own subjects. Only pictures that the editors of Wikimedia Commons have chosen as featured, under a licence that allows any use with credit.
    private async Task<List<Shot>> FromCommons(string words, CancellationToken stop)
    {
        var category = Uri.EscapeDataString("Category:Featured pictures of " + words);
        var found = await web.Get("https://commons.wikimedia.org/w/api.php?action=query&format=json&formatversion=2&generator=categorymembers&gcmtype=file&gcmlimit=50&gcmsort=timestamp&gcmdir=older&prop=imageinfo&iiprop=url%7Csize%7Cmime%7Cextmetadata&iiurlwidth=1920&iiextmetadatafilter=LicenseShortName%7CLicenseUrl%7CArtist%7CObjectName%7CRestrictions&gcmtitle=" + category, stop).ConfigureAwait(false);
        if (found is { } reply && reply.TryGetProperty("error", out var error))
        {
            throw new HttpRequestException("commons.wikimedia.org: " + Web.Text(error, "info"));
        }

        var shots = new List<Shot>();
        foreach (var p in found is { } f && f.TryGetProperty("query", out var q) ? Web.List(q, "pages") : [])
        {
            if (Web.List(p, "imageinfo").FirstOrDefault() is not { ValueKind: JsonValueKind.Object } i || !i.TryGetProperty("extmetadata", out var about))
            {
                continue;
            }

            string? Of(string name) => about.ValueKind == JsonValueKind.Object && about.TryGetProperty(name, out var v) && v.TryGetProperty("value", out var t) && t.ValueKind == JsonValueKind.String ? Plain(t.GetString()!) : null;
            var licence = Of("LicenseShortName") ?? string.Empty;
            var (w, h) = (Web.Whole(i, "width") ?? 0, Web.Whole(i, "height") ?? 1);
            if (!Open().IsMatch(licence) || !string.IsNullOrEmpty(Of("Restrictions")) || w < 2200 || w < h * 1.3 || w > h * 3 || Web.Text(i, "url") is not { } url || Web.Text(i, "descriptionurl") is not { } page || Web.Text(i, "mime") is not ("image/jpeg" or "image/png"))
            {
                continue;
            }

            var title = Path.GetFileNameWithoutExtension((Web.Text(p, "title") ?? string.Empty).Replace("File:", string.Empty, StringComparison.Ordinal));
            shots.Add(new Shot("commons-" + (Web.Whole(p, "pageid") ?? 0), false, title, Of("Artist") ?? "See the source page", licence, Of("LicenseUrl"), page.Split('?')[0], Commons, Web.Text(i, "thumburl") ?? url, 0));
        }

        return shots;
    }

    // NASA's own pictures are free to use. The few in its library that belong to someone else say so in the text, and are left out.
    private async Task<List<Shot>> FromNasa(string words, CancellationToken stop)
    {
        var found = await web.Get("https://images-api.nasa.gov/search?media_type=image&page_size=100&q=" + Uri.EscapeDataString(words), stop).ConfigureAwait(false);
        var shots = new List<Shot>();
        foreach (var x in found is { } f && f.TryGetProperty("collection", out var c) ? Web.List(c, "items") : [])
        {
            if (Web.List(x, "data").FirstOrDefault() is not { ValueKind: JsonValueKind.Object } d || Web.Text(d, "nasa_id") is not { } id || Web.Text(d, "title") is not { } title || !SafeId().IsMatch(id))
            {
                continue;
            }

            var file = Web.List(x, "links")
                .Select(l => (Link: Web.Text(l, "href"), W: Web.Whole(l, "width") ?? 0, H: Web.Whole(l, "height") ?? 1))
                .Where(l => l.Link is not null && l.W is >= 1900 and <= 4600 && l.W >= l.H * 1.3 && l.W <= l.H * 3 && l.Link.EndsWith(".jpg", StringComparison.OrdinalIgnoreCase))
                .OrderBy(l => l.W).FirstOrDefault();
            var by = Web.Text(d, "photographer") ?? Web.Text(d, "secondary_creator");
            if (file.Link is null || Shared().IsMatch(by ?? string.Empty) || Owned().IsMatch(Web.Text(d, "description") ?? string.Empty) || Drawn().IsMatch(title + " " + Web.Text(d, "description")))
            {
                continue;
            }

            shots.Add(new Shot("nasa-" + id, false, title, string.IsNullOrWhiteSpace(by) ? "NASA" : by, "Public domain", "https://www.nasa.gov/nasa-brand-center/images-and-media/", "https://images.nasa.gov/details/" + Uri.EscapeDataString(id), Nasa, file.Link.Replace("http://", "https://", StringComparison.Ordinal), 0));
        }

        return shots;
    }

    private static string Plain(string html) => Spaces().Replace(WebUtility.HtmlDecode(Tags().Replace(html, " ")), " ").Trim();

    // "https://www.pexels.com/video/jellyfish-swimming-in-water-1234/" is a video of "Jellyfish swimming in water".
    private static string Named(string page)
    {
        var words = string.Join(' ', page.TrimEnd('/').Split('/')[^1].Split('-').Where(w => !w.All(char.IsDigit)));
        return words.Length == 0 ? "Video" : char.ToUpper(words[0], CultureInfo.InvariantCulture) + words[1..];
    }

    [GeneratedRegex("^(CC0|Public domain|PD\\b|CC BY(-SA)? \\d)", RegexOptions.IgnoreCase)]
    private static partial Regex Open();

    [GeneratedRegex("[Cc]opyright|©|\\bES[AO]\\b|\\bJAXA\\b|European Space Agency")]
    private static partial Regex Owned();

    // Made with someone else, who may have their own terms.
    [GeneratedRegex("ESO|ESA|DSS|JAXA|CSA|AURA|Univ|Inst|Obs|Consortium|©")]
    private static partial Regex Shared();

    [GeneratedRegex("artist|illustration|concept|montage|graphic|diagram|simulat|animation|poster", RegexOptions.IgnoreCase)]
    private static partial Regex Drawn();

    [GeneratedRegex("^[A-Za-z0-9_.-]+$")]
    private static partial Regex SafeId();

    [GeneratedRegex("<[^>]*>")]
    private static partial Regex Tags();

    [GeneratedRegex("\\s+")]
    private static partial Regex Spaces();
}
