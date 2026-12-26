using System.Diagnostics;
using System.Net.Sockets;
using MediaBrowser.Controller.MediaEncoding;
using Microsoft.Extensions.Logging;

namespace Jellyfin.Plugin.Lounge.RadioPlayer;

/// <summary>
/// Passes a station on through this server, for apps that cannot play it directly: those that lack its format, and pages on https, which may not
/// play from http. Jellyfin's ffmpeg turns it into something that every browser plays.
/// </summary>
public sealed class Relay(IMediaEncoder encoder, ILogger<Relay> logger) : IDisposable
{
    private const int Most = 10;
    private readonly Gate _gate = new(RadioService.Public);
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

        try
        {
            var start = new ProcessStartInfo(encoder.EncoderPath) { RedirectStandardOutput = true, UseShellExecute = false, CreateNoWindow = true };
            var gate = _gate.Open();
            foreach (var a in Arguments(url, mp3, gate))
            {
                start.ArgumentList.Add(a);
            }

            // Whatever ffmpeg opens after the first address, such as the parts of a list, takes the way out from here.
            foreach (var name in (string[])["http_proxy", "https_proxy", "HTTP_PROXY", "HTTPS_PROXY", "all_proxy", "ALL_PROXY"])
            {
                start.Environment[name] = gate;
            }

            start.Environment.Remove("no_proxy");
            start.Environment.Remove("NO_PROXY");
            return Process.Start(start) ?? throw new InvalidOperationException("ffmpeg did not start.");
        }
        catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception or SocketException)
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

    public void Dispose() => _gate.Dispose();

    /// <summary>What ffmpeg is told. It may only read from the internet, whatever a station's list of files says, and only sound.</summary>
    /// <param name="url">The address of the station.</param>
    /// <param name="mp3">Whether to make MP3.</param>
    /// <param name="gate">The address of the <see cref="Gate"/>.</param>
    public static IReadOnlyList<string> Arguments(string url, bool mp3, string gate) =>
    [
        "-hide_banner", "-loglevel", "quiet", "-nostdin",
        "-protocol_whitelist", "http,https,httpproxy,tcp,tls,crypto",
        "-format_whitelist", "aac,ac3,asf,eac3,flac,hls,loas,matroska,mov,mp3,mpegts,ogg,wav", "-http_proxy", gate,
        "-user_agent", "Lounge/1.0", "-rw_timeout", "15000000",
        "-i", url,
        "-map", "0:a:0", "-map_metadata", "-1", "-ac", "2", "-ar", "48000",
        .. (string[])(mp3
            ? ["-c:a", "libmp3lame", "-b:a", "160k", "-f", "mp3"]
            : ["-c:a", "libopus", "-b:a", "128k", "-f", "webm", "-live", "1", "-cluster_time_limit", "500"]),
        "-flush_packets", "1", "pipe:1"
    ];
}
