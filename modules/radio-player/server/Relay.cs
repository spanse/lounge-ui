using System.Diagnostics;
using MediaBrowser.Controller.MediaEncoding;
using Microsoft.Extensions.Logging;

namespace Jellyfin.Plugin.Lounge.RadioPlayer;

/// <summary>
/// Passes a station on through this server, for apps that cannot play it directly: those that lack its format, and pages on https, which may not
/// play from http. Jellyfin's ffmpeg turns it into something that every browser plays.
/// </summary>
public sealed class Relay(IMediaEncoder encoder, ILogger<Relay> logger)
{
    private const int Most = 10;
    private int _running;

    /// <summary>Starts one, or returns null when enough of them are running.</summary>
    /// <param name="url">The address of the station.</param>
    /// <param name="mp3">Whether to make MP3, for browsers that cannot play Opus.</param>
    public Process? Start(string url, bool mp3)
    {
        if (Interlocked.Increment(ref _running) > Most)
        {
            Interlocked.Decrement(ref _running);
            return null;
        }

        var start = new ProcessStartInfo(encoder.EncoderPath) { RedirectStandardOutput = true, UseShellExecute = false, CreateNoWindow = true };
        foreach (var a in Arguments(url, mp3))
        {
            start.ArgumentList.Add(a);
        }

        try
        {
            return Process.Start(start) ?? throw new InvalidOperationException("ffmpeg did not start.");
        }
        catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception)
        {
            Interlocked.Decrement(ref _running);
            logger.LogWarning(e, "Lounge could not pass on a radio station.");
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

    /// <summary>What ffmpeg is told. It may only read from the internet, whatever a station's list of files says.</summary>
    public static IReadOnlyList<string> Arguments(string url, bool mp3) =>
    [
        "-hide_banner", "-loglevel", "quiet", "-nostdin",
        "-protocol_whitelist", "http,https,httpproxy,tcp,tls,crypto",
        "-user_agent", "Lounge/1.0", "-rw_timeout", "15000000",
        "-i", url,
        "-map", "0:a:0", "-map_metadata", "-1", "-ac", "2", "-ar", "48000",
        .. (string[])(mp3
            ? ["-c:a", "libmp3lame", "-b:a", "160k", "-f", "mp3"]
            : ["-c:a", "libopus", "-b:a", "128k", "-f", "webm", "-live", "1", "-cluster_time_limit", "500"]),
        "-flush_packets", "1", "pipe:1"
    ];
}
