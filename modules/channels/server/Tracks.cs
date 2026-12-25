using Jellyfin.Plugin.Lounge.Curator;
using MediaBrowser.Model.Entities;

namespace Jellyfin.Plugin.Lounge.Channels;

/// <summary>What a program starts with, as Jellyfin numbers the tracks of a file.</summary>
/// <param name="Audio">The audio, or null when the file has none.</param>
/// <param name="Subtitles">The subtitles, or -1 for none.</param>
public sealed record Picked(int? Audio, int Subtitles);

/// <summary>Chooses audio and subtitles, as nobody does that on a channel: the language of the account, and subtitles only when it is not spoken.</summary>
public static class Tracks
{
    public const string Usual = "eng";

    private static readonly string[] _talk = ["comment", "descri", "narrat", "isolated"];

    /// <summary>Chooses from the tracks of one file.</summary>
    /// <param name="streams">The tracks.</param>
    /// <param name="language">The language of the account.</param>
    /// <param name="same">Whether two codes are the same language, as there are several codes for one.</param>
    public static Picked Choose(IReadOnlyList<MediaStream> streams, string language, Func<string, string, bool> same)
    {
        bool Speaks(MediaStream s, string wanted) => !Rules.IsUnlabelled(s) && same(s.Language!, wanted);

        var audio = streams.Where(s => s.Type == MediaStreamType.Audio)
            .OrderBy(s => Speaks(s, language) ? 0 : Speaks(s, Usual) ? 1 : 2)
            .ThenBy(s => Says(s, _talk))
            .ThenByDescending(s => s.IsDefault)
            .FirstOrDefault();

        // Without a label nobody knows whether they are needed.
        if (audio is null || Rules.IsUnlabelled(audio) || Speaks(audio, language))
        {
            return new Picked(audio?.Index, -1);
        }

        // Those with everything that is said come first. Pictures of text have to be drawn into the film by the server.
        var subtitles = streams.Where(s => s.Type == MediaStreamType.Subtitle && Speaks(s, language))
            .OrderBy(s => Rules.IsPartial(s) || Says(s, _talk))
            .ThenBy(s => !s.IsTextSubtitleStream)
            .ThenBy(s => s.IsHearingImpaired)
            .ThenByDescending(s => s.IsDefault)
            .FirstOrDefault();
        return new Picked(audio.Index, subtitles?.Index ?? -1);
    }

    private static bool Says(MediaStream s, string[] words) => s.Title is { } title && words.Any(w => title.Contains(w, StringComparison.OrdinalIgnoreCase));
}
