using System.Collections.Concurrent;
using System.Globalization;
using System.Net;
using System.Net.Sockets;

namespace Jellyfin.Plugin.Lounge.RadioPlayer;

/// <summary>Remembers for an hour what the directories said, and knows the address of each station that was found.</summary>
public sealed class RadioService(IHttpClientFactory http)
{
    private const int Most = 200;
    private static readonly TimeSpan _fresh = TimeSpan.FromHours(1);

    private readonly RadioDirectory _directory = new(new Web(http));
    private readonly ConcurrentDictionary<string, (DateTime Until, object Found)> _known = new(StringComparer.OrdinalIgnoreCase);
    private readonly ConcurrentDictionary<Guid, Feed> _feeds = new();

    public Task<List<Place>> Places(string words, CancellationToken stop) => Remember("place " + words, () => _directory.Places(words, stop));

    public Task<List<Station>> Stations(Place place, CancellationToken stop)
        => Remember(string.Create(CultureInfo.InvariantCulture, $"near {place.Name} {place.Code} {place.Lat:0.##} {place.Lon:0.##}"), () => Known(_directory.Stations(place, stop)));

    /// <summary>
    /// The address of a station, if it is one that this server may read. Pages only ever send an id, never an address. Where it leads from there
    /// is checked by <see cref="Gate"/>.
    /// </summary>
    public async Task<string?> Address(Guid id, CancellationToken stop)
    {
        var feed = _feeds.GetValueOrDefault(id) ?? await _directory.Find(id, stop).ConfigureAwait(false);
        if (feed is null)
        {
            return null;
        }

        _feeds[id] = feed;
        return (await Gate.Find(new Uri(feed.Url).DnsSafeHost, Public, stop).ConfigureAwait(false)).Length > 0 ? feed.Url : null;
    }

    public Task Played(Guid id, CancellationToken stop) => _directory.Played(id, stop);

    /// <summary>Anyone can add to the directory, so an entry must not lead into the network that the server is in.</summary>
    public static bool Public(IPAddress address)
    {
        if (address.IsIPv4MappedToIPv6)
        {
            address = address.MapToIPv4();
        }

        if (IPAddress.IsLoopback(address))
        {
            return false;
        }

        if (address.AddressFamily == AddressFamily.InterNetworkV6)
        {
            // Some networks reach the older addresses through newer ones that have them inside.
            return address.GetAddressBytes() switch
            {
                [0, 0x64, 0xff, 0x9b, 0, 0, 0, 0, 0, 0, 0, 0, .. var old] => Public(new IPAddress(old)),
                [0, 0x64, 0xff, 0x9b, ..] => false,
                [0x20, 0x02, var a, var b, var c, var d, ..] => Public(new IPAddress([a, b, c, d])),
                [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ..] => false,
                _ => !(address.IsIPv6LinkLocal || address.IsIPv6SiteLocal || address.IsIPv6UniqueLocal || address.IsIPv6Multicast || address.Equals(IPAddress.IPv6Any))
            };
        }

        return address.GetAddressBytes() is not ([0 or 10 or 127 or >= 224, ..] or [100, >= 64 and <= 127, ..] or [169, 254, ..] or [172, >= 16 and <= 31, ..] or [192, 168, ..] or [192, 0, 0, _] or [198, 18 or 19, ..]);
    }

    // Remembers the addresses.
    private async Task<List<Station>> Known(Task<List<Station>> search)
    {
        var found = await search.ConfigureAwait(false);
        if (_feeds.Count > 20000)
        {
            _feeds.Clear();
        }

        foreach (var feed in found.SelectMany(s => s.Feeds))
        {
            _feeds[feed.Id] = feed;
        }

        return found;
    }

    private async Task<List<T>> Remember<T>(string key, Func<Task<List<T>>> ask)
    {
        if (_known.TryGetValue(key, out var was) && was.Until > DateTime.UtcNow)
        {
            return (List<T>)was.Found;
        }

        var found = await ask().ConfigureAwait(false);
        if (_known.Count >= Most)
        {
            _known.Clear();
        }

        _known[key] = (DateTime.UtcNow + _fresh, found);
        return found;
    }
}
