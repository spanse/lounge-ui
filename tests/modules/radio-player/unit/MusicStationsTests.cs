using Jellyfin.Plugin.Lounge.RadioPlayer;
using Xunit;

namespace Lounge.UnitTests.RadioPlayer;

/// <summary>Which stations a music library gets, and what is on them when.</summary>
public sealed class MusicStationsTests
{
    private static readonly DateTime _summer = new(2026, 7, 1, 0, 0, 0, DateTimeKind.Utc);

    private static List<Song> Songs(int count, string genre, int year = 0, int artists = 8, string album = "", DateTime added = default)
        => [.. Enumerable.Range(0, count).Select(i => new Song(new Guid(i + 1, (short)genre.Aggregate(7, (sum, c) => ((sum * 31) + c) % 30000), (short)year, new byte[8]), genre + i, genre + " artist " + (i % artists), album, genre.Length > 0 ? [genre] : [], year, 200_000 + (i * 100), added))];

    private static List<string> Names(IReadOnlyList<Song> songs, DateTime? now = null) => [.. MusicStations.For(songs, now ?? _summer).Select(s => s.Name)];

    [Fact]
    public void A_library_gets_kinds_decades_and_genres_of_its_own()
        => Assert.Equal(["Lounge Mix", "Rock", "Jazz & Blues", "The 80s", "The 2010s", "80s Rock", "Schranz"], Names([.. Songs(60, "Hard Rock", 1985), .. Songs(40, "Punk Rock", 2012), .. Songs(50, "Cool Jazz", 1987), .. Songs(30, "Schranz")]).Where(n => n is not ("Hard Rock" or "Punk Rock" or "Cool Jazz")));

    [Theory]
    [InlineData(0, 0)]
    [InlineData(2, 0)]
    [InlineData(12, 1)]
    public void A_small_library_gets_little(int songs, int stations) => Assert.Equal(stations, Names(Songs(songs, "Rock", 1990)).Count);

    [Fact]
    public void One_artist_is_never_a_station_and_has_no_more_than_a_third_of_one()
    {
        Assert.Equal(["Lounge Mix"], Names(Songs(100, "Rock", 1990, 1)));
        var rock = MusicStations.For([.. Songs(100, "Rock", 1990, 1), .. Songs(30, "Punk", 1990), .. Songs(200, "Jazz")], _summer).Single(s => s.Name == "Rock");
        Assert.Equal(15, rock.Songs.Count(s => s.Artist == "Rock artist 0"));

        // Two with a lot, and several with a little: what is left out of the second also counts for the first.
        List<Song> own = [.. Songs(100, "Hard Rock", artists: 1), .. Songs(90, "Punk Rock", artists: 1), .. Songs(30, "Indie Rock", artists: 6)];
        var uneven = MusicStations.For(own, _summer).Single(s => s.Name == "Rock").Songs;
        Assert.All(uneven.GroupBy(s => s.Artist), a => Assert.InRange(a.Count() * 3, 1, uneven.Count));
    }

    [Theory]
    [InlineData("Hip-Hop", "Hip-Hop")]
    [InlineData("hip hop", "Hip-Hop")]
    [InlineData("R&B", "Soul, Funk & R&B")]
    [InlineData("Klassik", "Classical")]
    [InlineData("Música Clásica", "Classical")]
    [InlineData("Classic Rock", "Rock")]
    [InlineData("Dubstep", "Electronic")]
    [InlineData("Dancehall", "Reggae & Ska")]
    [InlineData("Drum & Bass", "Electronic")]
    public void Genres_are_understood(string genre, string station)
    {
        var names = Names([.. Songs(40, genre), .. Songs(60, "Other")]);
        Assert.Contains(station, names);
        Assert.Single(names, n => n is not "Lounge Mix" and not "Other");
    }

    [Fact]
    public void Holiday_music_is_only_heard_in_its_season_and_books_never()
    {
        List<Song> all = [.. Songs(30, "Christmas"), .. Songs(30, "Pop", album: "A Christmas Album"), .. Songs(30, "Audiobook"), .. Songs(30, "Rock"), .. Songs(30, "Children's Music")];
        Assert.Equal(["Lounge Mix", "For Children"], Names(all));
        Assert.Equal(["Lounge Mix", "Holidays", "For Children"], Names(all, new DateTime(2026, 12, 24, 0, 0, 0, DateTimeKind.Utc)));
        Assert.All(MusicStations.For(all, _summer)[0].Songs, s => Assert.StartsWith("Rock", s.Name, StringComparison.Ordinal));
        Assert.Contains("Jazz & Blues", Names([.. Songs(30, "Jazz", album: "The Billie Holiday Story"), .. Songs(60, "Rock")]));
    }

    [Fact]
    public void New_songs_get_a_station_unless_everything_is_new()
    {
        Assert.Contains("New Arrivals", Names([.. Songs(100, "Rock"), .. Songs(30, "Jazz", added: _summer.AddDays(-5))]));
        Assert.DoesNotContain("New Arrivals", Names(Songs(100, "Rock", added: _summer)));
    }

    [Fact]
    public void A_very_large_library_gets_no_more_than_fit()
    {
        var all = Enumerable.Range(0, 60).SelectMany(i => Songs(200, (i % 2 == 0 ? "Rock " : "Style ") + i, 1950 + i)).ToList();
        Assert.InRange(MusicStations.For(all, _summer).Count, 12, MusicStations.Most);
    }

    [Fact]
    public void Songs_follow_each_other_without_gaps_and_are_the_same_for_everyone()
    {
        const long Now = 1_780_000_000_000;
        var station = MusicStations.For(Songs(60, "Rock", 1990), _summer)[0];
        var on = station.From(Now).Take(300).ToList();
        Assert.True(on[0].Start <= Now && on[0].End > Now);
        Assert.All(on.Zip(on.Skip(1)), p => Assert.Equal(p.First.End, p.Second.Start));
        // In any order, as another start of the server would read them.
        var again = MusicStations.For([.. Songs(60, "Rock", 1990).AsEnumerable().Reverse()], _summer)[0].From(on[10].Start + 5).Take(50);
        Assert.Equal(on.Skip(10).Take(50).Select(a => (a.Song.Id, a.Start)), again.Select(a => (a.Song.Id, a.Start)));
    }

    [Fact]
    public void Nothing_comes_back_soon_and_an_artist_is_not_heard_twice_in_a_row()
    {
        var on = MusicStations.For(Songs(60, "Rock", 1990), _summer)[0].From(0).Take(1000).Select(a => a.Song).ToList();
        for (var i = 0; i < on.Count - 30; i++)
        {
            Assert.DoesNotContain(on[i], on.Skip(i + 1).Take(29));
        }

        Assert.InRange(on.Zip(on.Skip(1)).Count(p => p.First.Artist == p.Second.Artist), 0, 30);
    }

    [Fact]
    public void A_playlist_is_a_station_too()
    {
        var id = Guid.NewGuid();
        Assert.Equal(("list-" + id.ToString("N"), "Mine"), (MusicStations.Of(id, "Mine", Songs(3, "Rock"))!.Key, "Mine"));
        Assert.Null(MusicStations.Of(id, "Mine", Songs(2, "Rock")));
    }
}
