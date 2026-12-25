using System.Net;
using System.Text.Json;
using Jellyfin.Plugin.Lounge.RadioPlayer;
using Xunit;

namespace Lounge.UnitTests.RadioPlayer;

/// <summary>What the server may pass on, and what ffmpeg is told.</summary>
public sealed class RelayTests
{
    private const string Way = "http://127.0.0.1:1";

    [Theory]
    [InlineData("8.8.8.8", true)]
    [InlineData("172.32.0.1", true)]
    [InlineData("100.128.0.1", true)]
    [InlineData("2606:4700::1111", true)]
    [InlineData("127.0.0.1", false)]
    [InlineData("0.0.0.0", false)]
    [InlineData("10.1.2.3", false)]
    [InlineData("172.17.0.1", false)]
    [InlineData("192.168.1.10", false)]
    [InlineData("169.254.169.254", false)]
    [InlineData("100.64.0.1", false)]
    [InlineData("224.0.0.1", false)]
    [InlineData("::1", false)]
    [InlineData("::", false)]
    [InlineData("fe80::1", false)]
    [InlineData("fd00::1", false)]
    [InlineData("::ffff:192.168.1.10", false)]
    [InlineData("64:ff9b::808:808", true)]
    [InlineData("64:ff9b::c0a8:10a", false)]
    [InlineData("2002:7f00:1::1", false)]
    public void Only_the_internet_is_public(string address, bool open) => Assert.Equal(open, RadioService.Public(IPAddress.Parse(address)));

    [Fact]
    public async Task A_station_in_the_servers_own_network_is_not_passed_on()
    {
        var id = Guid.NewGuid();
        var internet = new FakeInternet().On("byuuid/" + id, JsonSerializer.Serialize(new[] { new { stationuuid = id, name = "Router", url = "http://192.168.1.1/admin" } }));
        Assert.Null(await new RadioService(internet).Address(id, CancellationToken.None));
        Assert.Null(await new RadioService(internet).Address(Guid.NewGuid(), CancellationToken.None));
    }

    [Fact]
    public void Ffmpeg_reads_no_files()
    {
        List<string> all = [.. Relay.Arguments("https://radio.example/live", false, Way)];
        var allowed = all[all.IndexOf("-protocol_whitelist") + 1].Split(',');
        Assert.DoesNotContain("file", allowed);
        Assert.DoesNotContain("pipe", allowed);
        Assert.True(all.IndexOf("-protocol_whitelist") < all.IndexOf("-i"));
        Assert.DoesNotContain("concat", all[all.IndexOf("-format_whitelist") + 1].Split(','));
        Assert.Equal(Way, all[all.IndexOf("-http_proxy") + 1]);
    }

    [Theory]
    [InlineData(true, "mp3")]
    [InlineData(false, "webm")]
    public void Ffmpeg_makes_what_the_browser_can_play(bool mp3, string format)
    {
        List<string> all = [.. Relay.Arguments("https://radio.example/live", mp3, Way)];
        Assert.Equal(format, all[all.IndexOf("-f") + 1]);
        Assert.Equal("pipe:1", all[^1]);
    }
}
