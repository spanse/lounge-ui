using MediaBrowser.Controller.Entities;
using MediaBrowser.Controller.Entities.Movies;
using MediaBrowser.Controller.Entities.TV;
using MediaBrowser.Model.Entities;
using static Jellyfin.Plugin.Lounge.Curator.Rules;

namespace Jellyfin.Plugin.Lounge.Curator;

/// <content>What is wrong with the files themselves: small, cut off, silent, or hard to play.</content>
public partial class Checks
{
    // Below this in both directions a video is small. Wide films have fewer lines, and old ones fewer columns.
    private static readonly Dictionary<int, (int Width, int Height)> _small = new() { [480] = (640, 460), [720] = (1200, 700), [1080] = (1800, 1000) };

    // Formats that browsers and most devices no longer play, by the names Jellyfin has for them.
    private static readonly Dictionary<string, string> _old = new(StringComparer.OrdinalIgnoreCase)
    {
        ["mpeg4"] = "MPEG-4 (DivX, Xvid)", ["msmpeg4v1"] = "MPEG-4 (DivX 3)", ["msmpeg4v2"] = "MPEG-4 (DivX 3)", ["msmpeg4v3"] = "MPEG-4 (DivX 3)", ["mpeg1video"] = "MPEG-1", ["mpeg2video"] = "MPEG-2",
        ["vc1"] = "VC-1", ["wmv1"] = "Windows Media", ["wmv2"] = "Windows Media", ["wmv3"] = "Windows Media", ["h261"] = "H.261", ["h263"] = "H.263", ["flv1"] = "Flash", ["vp6"] = "Flash", ["vp6f"] = "Flash",
        ["rv10"] = "RealVideo", ["rv20"] = "RealVideo", ["rv30"] = "RealVideo", ["rv40"] = "RealVideo", ["theora"] = "Theora", ["svq1"] = "Sorenson", ["svq3"] = "Sorenson", ["cinepak"] = "Cinepak", ["mjpeg"] = "Motion JPEG", ["dvvideo"] = "DV"
    };

    private MediaStream? Picture(Video v) => _streams.GetValueOrDefault(v.Id)?.FirstOrDefault(s => s.Type == MediaStreamType.Video);

    private bool IsSmall(Video v)
    {
        var (width, height) = _small.GetValueOrDefault(wanted.Lines, _small[720]);
        return Versions(v).All(f => Picture(f) is { Width: > 0, Height: > 0 } p && p.Width < width && p.Height < height);
    }

    private string Sizes(IEnumerable<Video> l) => Most(l.Select(v => $"{Picture(v)!.Width} x {Picture(v)!.Height}"));

    // The most frequent first.
    private static string Most(IEnumerable<string> l) => Some(l.GroupBy(x => x).OrderByDescending(g => g.Count()).Select(g => g.Key).ToList(), 3);

    // What is inside a disc, or behind a link to a stream, is not known.
    private static bool IsFile(Video v) => v.VideoType == VideoType.VideoFile && !v.IsShortcut && !v.IsPlaceHolder;

    // A file that is still coming in is listed as that, and its tracks and length are not known yet.
    private string? Fault(Video v)
        => !IsFile(v) || _arriving.Contains(v.Path) ? null
            : Picture(v) is null ? "unreadable"
            : _streams[v.Id].All(s => s.Type != MediaStreamType.Audio) ? "silent"
            : null;

    // What most devices cannot play as it is, so that the server has to convert it every time. One version that they can play is enough.
    private (string Group, string What)? Hard(Video v)
    {
        var all = Versions(v).Select(f => IsFile(f) && Picture(f) is { } p ? Hard(p) : null).ToList();
        return all.Contains(null) ? null : all[0];
    }

    private static (string Group, string What)? Hard(MediaStream p)
        => p.VideoRangeType == Jellyfin.Data.Enums.VideoRangeType.DOVI ? ("dolby", string.Empty)
            : p.Codec == "h264" && p.BitDepth > 8 ? ("tenbit", string.Empty)
            : _old.TryGetValue(p.Codec ?? string.Empty, out var name) ? ("old", name)
            : p.IsInterlaced ? ("interlaced", p.Height is > 0 ? $"{p.Height}i" : string.Empty)
            : null;

    private void CheckShowFiles(Show show)
    {
        var files = show.Episodes.Where(e => !IsCredits(e.Path, e.RunTimeTicks)).ToList();
        void Say(string kind, string key, IEnumerable<Episode> l, Func<List<Episode>, string>? what = null)
        {
            if (l.ToList() is { Count: > 0 } some)
            {
                var f = Of(show, some);
                f.Detail = what?.Invoke(some) ?? string.Empty;
                Add(kind, show, key, some.Count, f);
            }
        }

        Say(Kind.Quality, "small", files.Where(IsSmall), Sizes);
        foreach (var fault in new[] { "unreadable", "silent" })
        {
            Say(Kind.Other, fault, files.Where(f => Fault(f) == fault));
        }

        foreach (var g in files.Select(f => (File: f, Hard: Hard(f))).Where(x => x.Hard is not null).GroupBy(x => x.Hard!.Value.Group))
        {
            Say(Kind.Playing, g.Key, g.Select(x => x.File), _ => Most(g.Select(x => x.Hard!.Value.What)));
        }

        Say(Kind.Other, "short", CutOff(show, files));
    }

    // Under half as long as it should be, and as the others in its season are.
    private IEnumerable<Episode> CutOff(Show show, List<Episode> files)
    {
        var minutes = (show.Guide?.Episodes ?? []).Where(e => e.Minutes is > 0).DistinctBy(e => (e.Season, e.Number)).ToDictionary(e => (e.Season, e.Number), e => e.Minutes!.Value);
        foreach (var season in files.Where(e => e.RunTimeTicks is > 0 && Number(e) is { Season: > 0 }).GroupBy(e => Number(e)!.Value.Season).Where(g => g.Count() > 2))
        {
            var usual = Middle(season.Select(e => e.RunTimeTicks!.Value));
            foreach (var e in season.Where(e => HalfInFile(e.Path) is null && e.RunTimeTicks < usual * 0.45 && minutes.TryGetValue(Number(e)!.Value, out var m) && e.RunTimeTicks < m * TimeSpan.TicksPerMinute * 0.45))
            {
                yield return e;
            }
        }
    }

    private void CheckFilmFile(Movie film)
    {
        if (IsSmall(film))
        {
            Add(Kind.Quality, film, "small", [film], new Finding { Detail = Sizes([film]) });
        }

        if (IsFilmed(Path.GetFileNameWithoutExtension(film.Path)) || (Path.GetDirectoryName(film.Path) is { } home && !_libraries.ContainsKey(home) && IsFilmed(Path.GetFileName(home))))
        {
            Add(Kind.Quality, film, "cam", [film]);
        }

        if (Fault(film) is { } fault)
        {
            Add(Kind.Other, film, fault, [film]);
        }

        if (Hard(film) is { } hard)
        {
            Add(Kind.Playing, film, hard.Group, [film], new Finding { Detail = hard.What });
        }

        if (!_arriving.Contains(film.Path) && Picture(film) is not null && !_mismatched.Contains(film.Id) && _filmGuide.GetValueOrDefault(film.Id)?.Minutes is > 30 and var minutes && Length(film) is { } ticks)
        {
            var real = TimeSpan.FromTicks(ticks).TotalMinutes;
            // With no year in the name the match is a guess, so a smaller difference counts.
            var guess = !IsPicked(film) && film.VideoType == VideoType.VideoFile && Years(film.Path).Length == 0 && (real < minutes * 0.85 || real > minutes * 1.25);
            if (guess || real < minutes * 0.6 || real > minutes * 1.6)
            {
                // Then the match is the likelier mistake.
                Add(guess ? Kind.Match : Kind.Other, film, "length", [film], new Finding { Parts = [new Part("File", $"{real:0} min"), new Part(Titled(film.Name, film.ProductionYear), $"{minutes} min")], Unsure = guess, Links = Matched(film) });
            }
        }
    }

    // A film can be in several files. Jellyfin only shows the length of the first.
    private long? Length(Video film)
    {
        var parts = (film.AdditionalParts ?? []).Select(p => library.GetItemById<Video>(library.GetNewItemId(p, typeof(Video)))?.RunTimeTicks).Append(film.RunTimeTicks).ToList();
        return parts.All(t => t is > 0) ? parts.Sum() : null;
    }
}
