using Jellyfin.Plugin.Lounge.Channels;
using Xunit;

namespace Lounge.UnitTests.Channels;

/// <summary>What is heard from a player is about a channel, or about something from the library.</summary>
public class ViewingsTests
{
    private static readonly Guid _me = Guid.NewGuid(), _film = Guid.NewGuid(), _other = Guid.NewGuid();
    private static readonly DateTimeOffset _start = new(2026, 6, 15, 20, 0, 0, TimeSpan.Zero);
    private readonly Viewings<string> _viewings = new();

    private static DateTimeOffset At(double seconds) => _start.AddSeconds(seconds);

    private void Join(double at, string device = "tv") => _viewings.Begin(_me, device, new() { [_film] = "before", [_other] = "other" }, At(at));

    private string? Hear(News news, double at, string? device = "tv", Guid? item = null) => _viewings.Before(_me, device, item ?? _film, news, At(at));

    [Fact]
    public void AChannelIsForgottenInWhicheverOrderItIsHeard()
    {
        foreach (var order in new[] { new[] { News.Starts, News.GoesOn, News.Ends }, [News.Ends, News.Starts, News.GoesOn], [News.GoesOn, News.Ends, News.Starts] })
        {
            Join(0);
            Assert.All(order, news => Assert.Equal("before", Hear(news, 1)));
        }
    }

    [Fact]
    public void ABusyServerCanBeDoneWithItOnlyAfterTheChannelWasLeft()
    {
        Join(0);
        _viewings.End(_me, "tv", At(10));

        // These came in before.
        Assert.Equal("before", Hear(News.GoesOn, 5));
        Assert.Equal("before", Hear(News.Starts, 4));
        // And this after, as the player closes by itself.
        Assert.Equal("before", Hear(News.Ends, 11));
    }

    [Fact]
    public void WhatIsChosenFromTheLibraryCounts()
    {
        Join(0);
        Assert.Equal("before", Hear(News.Starts, 1));
        _viewings.End(_me, "tv", At(10));
        Assert.Null(Hear(News.Starts, 11));
        Assert.Null(Hear(News.GoesOn, 12));
        Assert.Null(Hear(News.Ends, 13));
        // The program that was on can still say that it stopped.
        Assert.Equal("other", Hear(News.Ends, 13, item: _other));
    }

    [Fact]
    public void TheSameFilmOnAnotherDeviceCounts()
    {
        Join(0, "phone");
        Assert.Equal("before", Hear(News.Starts, 1, "phone"));
        Assert.Null(Hear(News.Starts, 2));
        Assert.Null(Hear(News.Ends, 3));
        Assert.Equal("before", Hear(News.Ends, 4, "phone"));
        Assert.Null(_viewings.Before(Guid.NewGuid(), "phone", _film, News.GoesOn, At(5)));
    }

    [Fact]
    public void FromOneChannelToAnother()
    {
        Join(0);
        Join(10);
        Assert.Equal("before", Hear(News.Ends, 9));
        Assert.Equal("before", Hear(News.Starts, 11));
        Assert.Equal("before", Hear(News.Ends, 12));
    }

    [Fact]
    public void WhatIsChangedOnPurposeStays()
    {
        Join(0);
        _viewings.Changed(_me, _film, "favourite");
        Assert.Equal("favourite", Hear(News.Ends, 5));
    }

    [Fact]
    public void AChannelThatIsNoLongerHeardOfIsOver()
    {
        Join(0);
        Assert.Null(Hear(News.Starts, 200));
        Assert.Null(Hear(News.GoesOn, 900));
        Assert.True(_viewings.IsEmpty);

        // The next program begins soon after the last. A phone that sleeps is silent for longer.
        Join(1000);
        Assert.Equal("before", Hear(News.Starts, 1001));
        Assert.Equal("before", Hear(News.Ends, 9000));
        Assert.Equal("other", Hear(News.Starts, 9010, item: _other));
        Assert.Equal("other", Hear(News.Ends, 9100, item: _other));
        Assert.Null(Hear(News.Starts, 9130));
    }

    [Fact]
    public void ThePlayerThatVanishedIsFoundWithoutItsDevice()
    {
        Join(0);
        Assert.Equal("before", Hear(News.GoesOn, 1));
        Assert.Equal("before", Hear(News.Ends, 400, null));

        // Also when the last that was heard of it came just after the channel was left.
        _viewings.End(_me, "tv", At(401));
        Assert.Equal("before", Hear(News.Ends, 710, null));
        Assert.Null(Hear(News.GoesOn, 710));
    }
}
