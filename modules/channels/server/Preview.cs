using System.Diagnostics;
using System.Globalization;
using Jellyfin.Data.Enums;
using MediaBrowser.Common.Configuration;
using MediaBrowser.Controller.Configuration;
using MediaBrowser.Controller.Entities;
using MediaBrowser.Controller.Library;
using MediaBrowser.Controller.MediaEncoding;
using MediaBrowser.Model.Entities;
using MediaBrowser.Model.MediaInfo;
using Microsoft.Extensions.Logging;

namespace Jellyfin.Plugin.Lounge.Channels;

/// <summary>
/// The small moving picture beside the chosen program. It is made while it is watched and never kept: silent, small, no faster than it plays,
/// and for a few minutes at most, so that a guide that is left open does not keep the server busy. VP8 is what every browser can play, also the
/// one in Jellyfin Media Player.
/// </summary>
public sealed class Preview(IMediaEncoder encoder, IMediaSourceManager media, IServerConfigurationManager settings, ILogger<Preview> logger)
{
    private const int Most = 2;
    private int _running;

    /// <summary>Starts one, or returns null when this film cannot be shown like this or enough of them are running.</summary>
    /// <param name="item">The film or episode.</param>
    /// <param name="at">Where to start.</param>
    public Process? Start(BaseItem item, TimeSpan at)
    {
        var picture = media.GetMediaStreams(item.Id).FirstOrDefault(s => s.Type == MediaStreamType.Video);

        // This kind of Dolby Vision has no colours that ffmpeg understands.
        if (item.PathProtocol != MediaProtocol.File || !File.Exists(item.Path) || picture is null || picture.VideoRangeType == VideoRangeType.DOVI)
        {
            return null;
        }

        if (Interlocked.Increment(ref _running) > Most)
        {
            Interlocked.Decrement(ref _running);
            return null;
        }

        var start = new ProcessStartInfo(encoder.EncoderPath) { RedirectStandardOutput = true, UseShellExecute = false, CreateNoWindow = true };
        var fast = settings.GetEncodingOptions().HardwareAccelerationType != HardwareAccelerationType.none;
        foreach (var a in Arguments(item.Path, at, picture.VideoRange == VideoRange.HDR, fast))
        {
            start.ArgumentList.Add(a);
        }

        try
        {
            var run = Process.Start(start) ?? throw new InvalidOperationException("ffmpeg did not start.");
            try
            {
                run.PriorityClass = ProcessPriorityClass.BelowNormal;
            }
            catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception)
            {
                // It has already finished, or may not be slowed down here.
            }

            return run;
        }
        catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception)
        {
            Interlocked.Decrement(ref _running);
            logger.LogWarning(e, "Lounge could not start a preview.");
            return null;
        }
    }

    /// <summary>Ends one that <see cref="Start"/> returned.</summary>
    public void Stop(Process run)
    {
        try
        {
            run.Kill();
        }
        catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception)
        {
            // It has already finished.
        }

        run.Dispose();
        Interlocked.Decrement(ref _running);
    }

    /// <summary>
    /// What ffmpeg is told. The sound is silence that takes up room: browsers wait for the next 32 kB before they show anything, and a dark scene
    /// would take many seconds to fill that.
    /// </summary>
    public static IReadOnlyList<string> Arguments(string path, TimeSpan at, bool hdr, bool fast) =>
    [
        "-hide_banner", "-loglevel", "quiet", "-nostdin",
        .. (string[])(fast ? ["-hwaccel", "auto"] : []),
        "-readrate", "1", "-readrate_initial_burst", "4",
        "-ss", at.TotalSeconds.ToString("0.###", CultureInfo.InvariantCulture),
        "-protocol_whitelist", "file", "-i", "file:" + path,
        "-f", "lavfi", "-readrate", "1", "-readrate_initial_burst", "4", "-i", "anullsrc=r=48000:cl=stereo",
        "-t", "180", "-map", "0:v:0", "-map", "1:a:0", "-shortest", "-map_metadata", "-1", "-map_chapters", "-1",
        "-vf", "scale=640:-2:flags=fast_bilinear" + (hdr ? ",tonemapx=tonemap=bt2390:format=yuv420p" : ",format=yuv420p"),
        "-c:v", "libvpx", "-deadline", "realtime", "-cpu-used", "8", "-b:v", "1000k", "-g", "48", "-threads", "2",
        "-c:a", "libopus", "-vbr", "off", "-b:a", "256k",
        "-f", "webm", "-live", "1", "-cluster_time_limit", "400", "-flush_packets", "1", "pipe:1"
    ];
}
