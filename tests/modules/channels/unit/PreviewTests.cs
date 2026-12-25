using Jellyfin.Plugin.Lounge.Channels;
using Xunit;

namespace Lounge.UnitTests.Channels;

/// <summary>What ffmpeg is told for the preview.</summary>
public class PreviewTests
{
    private static List<string> For(bool hdr = false, bool fast = false) => [.. Preview.Arguments("/films/-odd name.mkv", TimeSpan.FromSeconds(90.5), hdr, fast)];

    [Fact]
    public void ItGoesToThePointBeforeItReads()
    {
        var all = For();
        Assert.Equal("90.5", all[all.IndexOf("-ss") + 1]);
        Assert.True(all.IndexOf("-ss") < all.IndexOf("-i"));
        Assert.Equal("file:/films/-odd name.mkv", all[all.IndexOf("-i") + 1]);
    }

    [Fact]
    public void ItIsSilentAndEnds()
    {
        var all = For();
        Assert.DoesNotContain(all, a => a.StartsWith("0:a", StringComparison.Ordinal));
        Assert.Equal("180", all[all.IndexOf("-t") + 1]);
        Assert.Equal("1", all[all.IndexOf("-readrate") + 1]);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void ColoursAndTheGraphicsCardAreOnlyUsedWhereTheyHelp(bool on)
    {
        Assert.Equal(on, For(hdr: on).Exists(a => a.Contains("tonemapx", StringComparison.Ordinal)));
        Assert.Equal(on, For(fast: on).Contains("-hwaccel"));
    }
}
