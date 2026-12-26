using System.Net;
using System.Net.Sockets;
using System.Text;
using Jellyfin.Plugin.Lounge.RadioPlayer;
using Xunit;

namespace Lounge.UnitTests.RadioPlayer;

/// <summary>The way out for ffmpeg: where it leads, and that it leads nowhere else.</summary>
public sealed class GateTests : IDisposable
{
    private readonly TcpListener _station = new(IPAddress.Loopback, 0);
    private readonly List<string> _heard = [];
    private readonly int _port;

    public GateTests()
    {
        _station.Start();
        _port = ((IPEndPoint)_station.LocalEndpoint).Port;
    }

    public void Dispose() => _station.Dispose();

    [Theory]
    [InlineData("GET http://127.0.0.1:{0}/admin HTTP/1.1")]
    [InlineData("GET http://localhost:{0}/admin HTTP/1.1")]
    [InlineData("GET http://[::ffff:127.0.0.1]:{0}/admin HTTP/1.1")]
    [InlineData("CONNECT 127.0.0.1:{0} HTTP/1.1")]
    [InlineData("CONNECT localhost:{0} HTTP/1.1")]
    public async Task Does_not_lead_into_the_servers_own_network(string line)
    {
        using var gate = new Gate(RadioService.Public);
        Assert.StartsWith("HTTP/1.1 403", await Ask(gate, string.Format(null, line, _port)), StringComparison.Ordinal);
        Assert.False(_station.Pending());
    }

    [Theory]
    [InlineData("POST http://127.0.0.1:{0}/ HTTP/1.1")]
    [InlineData("GET /files HTTP/1.1")]
    [InlineData("GET file:///etc/passwd HTTP/1.1")]
    [InlineData("hello")]
    public async Task Takes_nothing_but_what_a_station_needs(string line)
    {
        using var gate = new Gate(_ => true);
        Assert.StartsWith("HTTP/1.1 400", await Ask(gate, string.Format(null, line, _port)), StringComparison.Ordinal);
    }

    // Old stations answer with ICY in place of HTTP.
    [Theory]
    [InlineData("HTTP/1.1 200 OK")]
    [InlineData("ICY 200 OK")]
    public async Task Passes_a_station_on_and_one_request_for_each_connection(string status)
    {
        using var gate = new Gate(_ => true);
        var answers = Answer(status + "\r\nConnection: keep-alive\r\nicy-name: One\r\n\r\nsound");
        var got = await Ask(gate, $"GET http://127.0.0.1:{_port}/live?x=1 HTTP/1.1\r\nHost: station\r\nConnection: keep-alive");
        await answers;
        Assert.Equal(status + "\r\nicy-name: One\r\nConnection: close\r\n\r\nsound", got);
        Assert.Equal("GET /live?x=1 HTTP/1.1\r\nHost: station\r\nConnection: close\r\n\r\n", Assert.Single(_heard));
    }

    [Fact]
    public async Task Passes_on_what_is_encrypted_as_it_is()
    {
        using var gate = new Gate(_ => true);
        var answers = Answer("secret");
        var got = await Ask(gate, $"CONNECT 127.0.0.1:{_port} HTTP/1.1", "hello\r\n\r\n");
        await answers;
        Assert.Equal("HTTP/1.1 200 Connection established\r\n\r\nsecret", got);
        Assert.Equal("hello\r\n\r\n", Assert.Single(_heard));
    }

    [Fact]
    public async Task Is_shut_with_the_server()
    {
        var gate = new Gate(_ => true);
        var way = gate.Open();
        Assert.Equal(way, gate.Open());
        gate.Dispose();
        gate.Dispose();
        Assert.Throws<ObjectDisposedException>(gate.Open);
        using var client = new TcpClient();
        await Assert.ThrowsAnyAsync<SocketException>(() => client.ConnectAsync(IPAddress.Loopback, new Uri(way).Port));
    }

    // Sends what is given, the second part once the first was answered, and reads until the end.
    private static async Task<string> Ask(Gate gate, string head, string? then = null)
    {
        using var client = new TcpClient();
        using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(20));
        await client.ConnectAsync(IPAddress.Loopback, new Uri(gate.Open()).Port, limit.Token);
        var stream = client.GetStream();
        await stream.WriteAsync(Encoding.Latin1.GetBytes(head + "\r\n\r\n"), limit.Token);
        var all = string.Empty;
        if (then is not null)
        {
            all = await Read(stream, limit.Token);
            await stream.WriteAsync(Encoding.Latin1.GetBytes(then), limit.Token);
        }

        using var rest = new StreamReader(stream, Encoding.Latin1);
        return all + await rest.ReadToEndAsync(limit.Token);
    }

    // The station: hears one request, answers it and hangs up.
    private async Task Answer(string text)
    {
        using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(20));
        using var client = await _station.AcceptTcpClientAsync(limit.Token);
        var stream = client.GetStream();
        _heard.Add(await Read(stream, limit.Token));
        await stream.WriteAsync(Encoding.Latin1.GetBytes(text), limit.Token);
    }

    private static async Task<string> Read(NetworkStream stream, CancellationToken stop)
    {
        var text = new StringBuilder();
        var some = new byte[1024];
        while (!text.ToString().EndsWith("\r\n\r\n", StringComparison.Ordinal))
        {
            var length = await stream.ReadAsync(some, stop);
            if (length == 0)
            {
                break;
            }

            text.Append(Encoding.Latin1.GetString(some, 0, length));
        }

        return text.ToString();
    }
}
