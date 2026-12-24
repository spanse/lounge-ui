using System.Diagnostics;
using System.Globalization;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using MediaBrowser.Common.Configuration;
using MediaBrowser.Controller.MediaEncoding;
using Microsoft.Extensions.Logging;

namespace Jellyfin.Plugin.Lounge.Daily;

/// <summary>A shot that is on this server and ready to show. At is when it was made ready.</summary>
public sealed record Ready(string File, string Still, bool Video, string Title, string By, string Licence, string? LicenceUrl, string Page, string Source, DateTime At = default);

/// <summary>Picks one picture or video for each day and keeps a copy, so the page never waits for another site.</summary>
public sealed class DailyService : IDisposable
{
    private const int Kept = 24;

    private readonly IHttpClientFactory _http;
    private readonly IMediaEncoder _encoder;
    private readonly ILogger<DailyService> _logger;
    private readonly DailySources _sources;
    private readonly string _folder;
    private readonly CancellationTokenSource _stop = new();
    private readonly CancellationToken _ending;
    private readonly object _lock = new();
    private readonly Dictionary<string, Ready> _ready;
    private readonly Dictionary<string, (string Text, DateTime At, string With)> _failed = [];
    private readonly HashSet<string> _seen;
    private string? _making;
    private string? _refused; // the key that Pexels did not accept, so another one is not blamed for it

    public DailyService(IHttpClientFactory http, IMediaEncoder encoder, IApplicationPaths paths, ILogger<DailyService> logger)
    {
        _http = http;
        _encoder = encoder;
        _logger = logger;
        _ending = _stop.Token;
        _sources = new DailySources(new Web(http));
        _folder = Path.Combine(paths.DataPath, "lounge-daily");
        _ready = Read<Dictionary<string, Ready>>("ready.json") ?? [];
        _seen = Read<HashSet<string>>("seen.json") ?? [];
    }

    /// <summary>What to show today for these themes. If it is not here yet, this starts fetching it and gives the latest one meanwhile.</summary>
    public object Today(string? themes, int skip)
    {
        var chosen = DailySources.Themes.Where(t => (themes ?? string.Empty).Split(',').Contains(t.Key)).ToList();
        if (chosen.Count == 0)
        {
            chosen = [.. DailySources.Themes];
        }

        skip = Math.Clamp(skip, 0, 50);
        var day = DateTime.Now.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        var key = $"{day}|{string.Join(',', chosen.Select(t => t.Key))}|{skip}";
        lock (_lock)
        {
            var item = _ready.GetValueOrDefault(key);
            if (item is not null && !File.Exists(Path.Combine(_folder, item.File)))
            {
                _ready.Remove(key);
                item = null;
            }

            var failed = _failed.TryGetValue(key, out var f) && DateTime.UtcNow - f.At < TimeSpan.FromMinutes(10) && f.With == Key() ? f.Text : null;
            if (item is null && failed is null && _making is null)
            {
                _making = key;
                _ = Task.Run(() => Make(key, chosen, skip, DateTime.Now.Date), CancellationToken.None);
            }

            return new
            {
                Day = day, Ready = item is not null, Item = item ?? _ready.Values.Where(r => File.Exists(Path.Combine(_folder, r.File))).MaxBy(r => r.At), Error = failed, KeyRefused = Key().Length > 0 && _refused == Key(),
                HasKey = Key().Length > 0, Themes = DailySources.Themes.Select(t => new { t.Key, t.Name })
            };
        }
    }

    public string? Find(string name)
    {
        lock (_lock)
        {
            return _ready.Values.Any(r => r.File == name || r.Still == name) && File.Exists(Path.Combine(_folder, name)) ? Path.Combine(_folder, name) : null;
        }
    }

    public void Dispose()
    {
        _stop.Cancel();
        _stop.Dispose();
    }

    private static string Key() => Plugin.Instance!.Configuration.PexelsKey.Trim();

    private static string Hash(string text) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(text)))[..16].ToLowerInvariant();

    private async Task Make(string key, List<Theme> themes, int skip, DateTime today)
    {
        string? error = null;
        try
        {
            Directory.CreateDirectory(_folder);

            // Themes and sources take turns from one day to the next, so a week shows all of them.
            var turn = (int)(today - new DateTime(2026, 1, 1)).TotalDays + skip;
            var ways = Enumerable.Range(0, themes.Count).Select(n => themes[(turn + n) % themes.Count])
                .SelectMany(t => { var s = DailySources.For(t, Key().Length > 0).ToList(); return s.Select((_, n) => (Theme: t, Source: s[((turn / themes.Count) + n) % s.Count])); });
            var tries = 0;
            foreach (var (theme, source) in ways)
            {
                try
                {
                    var words = DailySources.Words(theme, source);
                    var found = await Search(source, words[turn / Math.Max(1, themes.Count) % words.Length]).ConfigureAwait(false);
                    var fresh = found.Where(s => !_seen.Contains(s.Id)).ToList();
                    if ((fresh.Count > 0 ? fresh : found) is not { Count: > 0 } list)
                    {
                        continue;
                    }

                    var shot = list[(int)(Convert.ToUInt32(Hash(key)[..8], 16) % list.Count)];
                    var ready = await Fetch(shot).ConfigureAwait(false);
                    lock (_lock)
                    {
                        _ready[key] = ready;
                        _seen.Add(shot.Id);
                        Tidy();
                    }

                    error = null;
                    return;
                }
                catch (Exception e) when (!_ending.IsCancellationRequested)
                {
                    _logger.LogWarning(e, "Lounge could not get a picture of the day from {Source}", source);
                    error = source + " could not be reached.";
                    if (e is KeyRefusedException && source == DailySources.Pexels)
                    {
                        _refused = Key();
                        error = "Pexels did not accept the key.";
                    }

                    if (++tries >= 4)
                    {
                        break;
                    }
                }
            }

            error ??= "Nothing was found.";
        }
        catch (Exception e) when (_ending.IsCancellationRequested)
        {
            // The server is shutting down. It is fetched again the next time someone looks.
            _logger.LogDebug(e, "Lounge stopped making the picture of the day");
        }
        catch (Exception e)
        {
            _logger.LogError(e, "Lounge could not make the picture of the day");
            error = "Something went wrong. The server log has details.";
        }
        finally
        {
            lock (_lock)
            {
                if (error is not null)
                {
                    foreach (var old in _failed.Where(f => DateTime.UtcNow - f.Value.At > TimeSpan.FromMinutes(10)).Select(f => f.Key).ToList())
                    {
                        _failed.Remove(old);
                    }

                    _failed[key] = (error, DateTime.UtcNow, Key());
                }

                _making = null;
            }
        }
    }

    // The same search gives the same answer for days, so it is only asked once a week.
    private async Task<List<Shot>> Search(string source, string words)
    {
        var name = "search-" + Hash(source + words) + ".json";
        var file = Path.Combine(_folder, name);
        if (File.Exists(file) && DateTime.UtcNow - File.GetLastWriteTimeUtc(file) < TimeSpan.FromDays(source == DailySources.Pexels ? 1 : 7) && Read<List<Shot>>(name) is { Count: > 0 } kept)
        {
            return kept;
        }

        var found = await _sources.Find(source, words, Key(), _ending).ConfigureAwait(false);
        if (source == DailySources.Pexels)
        {
            _refused = null;
        }

        if (found.Count > 0)
        {
            await File.WriteAllTextAsync(file, JsonSerializer.Serialize(found), _ending).ConfigureAwait(false);
        }

        return found;
    }

    private async Task<Ready> Fetch(Shot shot)
    {
        var id = Hash(shot.Id);
        var part = Path.Combine(_folder, id + ".part");
        try
        {
            await Download(shot, part).ConfigureAwait(false);
            var still = id + ".jpg";
            if (!shot.Video)
            {
                await Encode(part, still, ["-vf", "scale='min(2560,iw)':-2", "-frames:v", "1", "-q:v", "3"]).ConfigureAwait(false);
                return Made(still, still);
            }

            // The end fades into the beginning, so the loop has no visible jump. VP9 plays in every version of the app.
            const double Fade = 1.5;
            var film = id + ".webm";
            var length = Math.Min(20, shot.Seconds - 0.6);
            string At(double v) => v.ToString("0.###", CultureInfo.InvariantCulture);
            var shape = $"[0:v]fps=30,scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,format=yuv420p,setsar=1,settb=1/30,split[a][b];[a]trim=start={At(Fade)}:end={At(length)},setpts=PTS-STARTPTS,fps=30[m];[b]trim=end={At(Fade)},setpts=PTS-STARTPTS,fps=30[h];[m][h]xfade=transition=fade:duration={At(Fade)}:offset={At(length - (2 * Fade))}[v]";
            await Encode(part, film, ["-filter_complex", shape, "-map", "[v]", "-an", "-map_metadata", "-1", "-c:v", "libvpx-vp9", "-pix_fmt", "yuv420p", "-b:v", "4M", "-maxrate", "7M", "-bufsize", "10M", "-g", "120", "-row-mt", "1", "-tile-columns", "2", "-threads", "4", "-deadline", "realtime", "-cpu-used", "5"]).ConfigureAwait(false);
            await Encode(Path.Combine(_folder, film), still, ["-vf", "scale=640:-2", "-frames:v", "1", "-q:v", "4"]).ConfigureAwait(false);
            return Made(film, still);
        }
        finally
        {
            File.Delete(part);
        }

        Ready Made(string file, string still) => new(file, still, shot.Video, shot.Title, shot.By, shot.Licence, shot.LicenceUrl, shot.Page, shot.Source, DateTime.UtcNow);
    }

    private async Task Download(Shot shot, string to)
    {
        const long Most = 200L * 1024 * 1024;
        using var client = _http.CreateClient();
        client.Timeout = TimeSpan.FromMinutes(5);
        for (var tries = 0; ; tries++)
        {
            using var ask = new HttpRequestMessage(HttpMethod.Get, shot.Url);
            ask.Headers.UserAgent.ParseAdd(Web.Client);
            using var reply = await client.SendAsync(ask, HttpCompletionOption.ResponseHeadersRead, _ending).ConfigureAwait(false);
            if (reply.StatusCode == HttpStatusCode.TooManyRequests && tries < 3)
            {
                await Task.Delay(TimeSpan.FromSeconds(Math.Clamp(reply.Headers.RetryAfter?.Delta?.TotalSeconds ?? 20, 1, 60) + 1), _ending).ConfigureAwait(false);
                continue;
            }

            reply.EnsureSuccessStatusCode();
            if (reply.Content.Headers.ContentLength > Most)
            {
                throw new HttpRequestException("The file is too large.");
            }

            using var file = File.Create(to);
            await reply.Content.CopyToAsync(file, _ending).ConfigureAwait(false);
            return;
        }
    }

    private async Task Encode(string from, string to, string[] how)
    {
        var made = Path.Combine(_folder, "new-" + to);
        var start = new ProcessStartInfo(_encoder.EncoderPath) { RedirectStandardError = true, UseShellExecute = false, CreateNoWindow = true };
        foreach (var a in (string[])["-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-protocol_whitelist", "file", "-i", from, .. how, made])
        {
            start.ArgumentList.Add(a);
        }

        using var limit = CancellationTokenSource.CreateLinkedTokenSource(_ending);
        limit.CancelAfter(TimeSpan.FromMinutes(15));
        using var run = Process.Start(start) ?? throw new InvalidOperationException("ffmpeg did not start.");
        try
        {
            run.PriorityClass = ProcessPriorityClass.BelowNormal;
        }
        catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception)
        {
            // It has already finished, or may not be slowed down here.
        }

        try
        {
            var said = await run.StandardError.ReadToEndAsync(limit.Token).ConfigureAwait(false);
            await run.WaitForExitAsync(limit.Token).ConfigureAwait(false);
            if (run.ExitCode != 0)
            {
                throw new InvalidOperationException("ffmpeg: " + said[..Math.Min(500, said.Length)]);
            }
        }
        catch (OperationCanceledException)
        {
            run.Kill(true);
            throw;
        }

        File.Move(made, Path.Combine(_folder, to), true);
    }

    // Called with the lock held.
    private void Tidy()
    {
        foreach (var old in _ready.OrderBy(r => r.Value.At).Take(Math.Max(0, _ready.Count - Kept)).Select(r => r.Key).ToList())
        {
            _ready.Remove(old);
        }

        var wanted = _ready.Values.SelectMany(r => new[] { r.File, r.Still }).ToHashSet();
        foreach (var file in Directory.EnumerateFiles(_folder).Where(f => Path.GetExtension(f) is ".jpg" or ".webm" && !wanted.Contains(Path.GetFileName(f))))
        {
            File.Delete(file);
        }

        if (_seen.Count > 600)
        {
            _seen.Clear();
        }

        File.WriteAllText(Path.Combine(_folder, "ready.json"), JsonSerializer.Serialize(_ready));
        File.WriteAllText(Path.Combine(_folder, "seen.json"), JsonSerializer.Serialize(_seen));
    }

    private T? Read<T>(string name)
        where T : class
    {
        try
        {
            var file = Path.Combine(_folder, name);
            return File.Exists(file) ? JsonSerializer.Deserialize<T>(File.ReadAllText(file)) : null;
        }
        catch (Exception e) when (e is JsonException or IOException)
        {
            _logger.LogWarning(e, "Lounge starts {Name} again", name);
            return null;
        }
    }
}
