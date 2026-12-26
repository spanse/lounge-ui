using System.Net;
using System.Net.Sockets;
using System.Text;

namespace Jellyfin.Plugin.Lounge.RadioPlayer;

/// <summary>
/// The only way out for ffmpeg: a small proxy that only this server can reach. A station can send ffmpeg on to another address, or give it a list
/// of them, so where each connection leads is looked up and checked here, and the address that was checked is the one that is used.
/// </summary>
/// <param name="allowed">Which addresses it may lead to.</param>
public sealed class Gate(Func<IPAddress, bool> allowed) : IDisposable
{
    private const int Longest = 64 * 1024; // of what is sent ahead of a request or an answer
    private static readonly TimeSpan _patience = TimeSpan.FromSeconds(15);

    private readonly Lock _lock = new();
    private readonly CancellationTokenSource _closed = new();
    private TcpListener? _door;

    /// <summary>All addresses of a host, or none when one of them is not allowed or there is no such host.</summary>
    public static async Task<IPAddress[]> Find(string host, Func<IPAddress, bool> allowed, CancellationToken stop)
    {
        try
        {
            var all = await Dns.GetHostAddressesAsync(host, stop).ConfigureAwait(false);
            return all.All(allowed) ? all : [];
        }
        catch (Exception e) when (e is SocketException or ArgumentException)
        {
            return [];
        }
    }

    /// <summary>Opens it when it is first needed, and returns its address.</summary>
    public string Open()
    {
        lock (_lock)
        {
            ObjectDisposedException.ThrowIf(_closed.IsCancellationRequested, this);
            if (_door is null)
            {
                var door = new TcpListener(IPAddress.Loopback, 0);
                door.Start();
                _door = door;
                _ = Listen(door);
            }

            return "http://" + _door.LocalEndpoint;
        }
    }

    public void Dispose()
    {
        lock (_lock)
        {
            if (!_closed.IsCancellationRequested)
            {
                _closed.Cancel();
                _door?.Dispose();
                _closed.Dispose();
            }
        }
    }

    private async Task Listen(TcpListener door)
    {
        var closed = _closed.Token;
        while (!closed.IsCancellationRequested)
        {
            try
            {
                _ = Serve(await door.AcceptTcpClientAsync(closed).ConfigureAwait(false), closed);
            }
            catch (SocketException)
            {
                // Whoever knocked has already left.
            }
            catch (Exception e) when (e is OperationCanceledException or ObjectDisposedException)
            {
                return;
            }
        }
    }

    private async Task Serve(TcpClient client, CancellationToken closed)
    {
        using var inside = client;
        using var outside = new Socket(SocketType.Stream, ProtocolType.Tcp);
        using var done = CancellationTokenSource.CreateLinkedTokenSource(closed);
        try
        {
            var near = inside.GetStream();
            done.CancelAfter(_patience);
            var (asked, _) = await Head(near, done.Token).ConfigureAwait(false);
            var words = asked[0].Split(' ');
            var tunnel = words[0] == "CONNECT";
            if (words.Length != 3 || !(tunnel || words[0] == "GET") || !Uri.TryCreate(tunnel ? "https://" + words[1] : words[1], UriKind.Absolute, out var to) || !(tunnel || to.Scheme == Uri.UriSchemeHttp))
            {
                await Say(near, ["HTTP/1.1 400 Bad Request", "Connection: close"], done.Token).ConfigureAwait(false);
                return;
            }

            var addresses = await Find(to.DnsSafeHost, allowed, done.Token).ConfigureAwait(false);
            if (addresses.Length == 0)
            {
                await Say(near, ["HTTP/1.1 403 Forbidden", "Connection: close"], done.Token).ConfigureAwait(false);
                return;
            }

            await outside.ConnectAsync(addresses, to.Port, done.Token).ConfigureAwait(false);
            using var far = new NetworkStream(outside);
            if (tunnel)
            {
                await Say(near, ["HTTP/1.1 200 Connection established"], done.Token).ConfigureAwait(false);
            }
            else
            {
                // One request for each connection, as the next one could be for somewhere else.
                await Say(far, [words[0] + " " + to.PathAndQuery + " " + words[2], .. Once(asked)], done.Token).ConfigureAwait(false);
                var (answer, rest) = await Head(far, done.Token).ConfigureAwait(false);
                await Say(near, [answer[0], .. Once(answer)], done.Token).ConfigureAwait(false);
                await near.WriteAsync(rest, done.Token).ConfigureAwait(false);
            }

            done.CancelAfter(Timeout.InfiniteTimeSpan);
            Task[] ways = [far.CopyToAsync(near, done.Token), near.CopyToAsync(tunnel ? far : Stream.Null, done.Token)];
            await Task.WhenAny(ways).ConfigureAwait(false);
            await done.CancelAsync().ConfigureAwait(false);
            await Task.WhenAll(ways).ConfigureAwait(false);
        }
        catch (Exception e) when (e is IOException or SocketException or OperationCanceledException or ObjectDisposedException or InvalidDataException)
        {
            // Ffmpeg sees that the connection has ended.
        }
    }

    // The lines ahead of a request or an answer, and what was already read of what follows them.
    private static async Task<(string[] Lines, ReadOnlyMemory<byte> After)> Head(NetworkStream from, CancellationToken stop)
    {
        var all = new byte[Longest];
        for (var length = 0; length < Longest;)
        {
            var more = await from.ReadAsync(all.AsMemory(length), stop).ConfigureAwait(false);
            if (more == 0)
            {
                break;
            }

            var before = Math.Max(0, length - 3);
            length += more;
            var end = all.AsSpan(before, length - before).IndexOf("\r\n\r\n"u8);
            if (end >= 0)
            {
                end += before;
                return (Encoding.Latin1.GetString(all, 0, end).Split("\r\n"), all.AsMemory(end + 4, length - end - 4));
            }
        }

        throw new InvalidDataException("That is not HTTP.");
    }

    private static IEnumerable<string> Once(string[] lines) => lines.Skip(1)
        .Where(l => !(l.StartsWith("Connection:", StringComparison.OrdinalIgnoreCase) || l.StartsWith("Keep-Alive:", StringComparison.OrdinalIgnoreCase) || l.StartsWith("Proxy-", StringComparison.OrdinalIgnoreCase)))
        .Append("Connection: close");

    private static async Task Say(NetworkStream to, IEnumerable<string> lines, CancellationToken stop)
        => await to.WriteAsync(Encoding.Latin1.GetBytes(string.Join("\r\n", lines) + "\r\n\r\n"), stop).ConfigureAwait(false);
}
