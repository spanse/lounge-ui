using Jellyfin.Plugin.Lounge.Channels;
using MediaBrowser.Model.Entities;
using Xunit;

namespace Lounge.UnitTests.Channels;

/// <summary>Which audio and subtitles a program starts with.</summary>
public class TracksTests
{
    // Each track: a or s for its kind, its language, and what else is known of it.
    private static Picked Of(string language, params string[] tracks) => Tracks.Choose(
        [.. tracks.Select((t, i) =>
        {
            var p = t.Split(' ', 3);
            var more = p.Length > 2 ? p[2] : string.Empty;
            return new MediaStream
            {
                Index = i + 1,
                Type = p[0] == "a" ? MediaStreamType.Audio : MediaStreamType.Subtitle,
                Language = p[1] == "?" ? null : p[1],
                Title = more,
                Codec = more.Contains("pictures", StringComparison.Ordinal) ? "pgssub" : "subrip",
                IsDefault = more.Contains("default", StringComparison.Ordinal),
                IsForced = more.Contains("forced", StringComparison.Ordinal)
            };
        })],
        language,
        (a, b) => a[..2] == b[..2]);

    [Theory]
    [InlineData(2, -1, "a jpn default", "a eng", "s eng")]
    [InlineData(1, 3, "a jpn default", "a kor", "s eng")]
    [InlineData(1, -1, "a jpn default", "s fre")]
    [InlineData(1, -1, "a eng", "s eng default")]
    [InlineData(1, -1, "a en-US", "s eng")]
    [InlineData(2, -1, "a eng Commentary default", "a eng")]
    [InlineData(1, 4, "a jpn", "s eng Signs & Songs default", "s eng forced", "s eng Dialogue")]
    [InlineData(1, 3, "a jpn", "s eng pictures", "s eng")]
    [InlineData(1, 2, "a jpn", "s eng forced")]
    [InlineData(1, -1, "a ?", "s eng")]
    [InlineData(1, -1, "a und", "s eng")]
    public void Speaks_English_or_has_subtitles_in_it(int audio, int subtitles, params string[] tracks) => Assert.Equal(new Picked(audio, subtitles), Of("eng", tracks));

    [Theory]
    [InlineData(2, -1, "a eng default", "a fre", "s fre")]
    [InlineData(2, 3, "a jpn default", "a eng", "s fre", "s eng")]
    [InlineData(2, -1, "a jpn default", "a eng", "s eng")]
    public void Falls_back_to_English_audio_for_other_languages(int audio, int subtitles, params string[] tracks) => Assert.Equal(new Picked(audio, subtitles), Of("fre", tracks));

    [Fact]
    public void Has_nothing_to_choose_for_a_film_without_sound() => Assert.Equal(new Picked(null, -1), Of("eng", "s eng"));
}
