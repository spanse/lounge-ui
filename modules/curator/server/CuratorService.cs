using System.Text.Json;
using MediaBrowser.Common.Configuration;
using MediaBrowser.Controller.Library;
using MediaBrowser.Model.Globalization;
using Microsoft.Extensions.Logging;

namespace Jellyfin.Plugin.Lounge.Curator;

/// <summary>Runs the checks in the background, keeps the last result, and remembers what has been hidden.</summary>
public sealed class CuratorService : IDisposable
{
    private static readonly TimeSpan _old = TimeSpan.FromHours(24);

    private readonly ILibraryManager _library;
    private readonly IMediaSourceManager _media;
    private readonly ILocalizationManager _languages;
    private readonly ILogger<CuratorService> _logger;
    private readonly Guide _guide;
    private readonly string _folder;
    private readonly CancellationTokenSource _stop = new();
    private readonly object _lock = new();
    private HashSet<string> _hidden;
    private Report? _report;
    private Report? _last;
    private bool _running;
    private bool _changed;
    private bool _rechosen;
    private string? _error;
    private (string Step, int Done, int Total) _progress = (string.Empty, 0, 0);

    public CuratorService(ILibraryManager library, IMediaSourceManager media, ILocalizationManager languages, IApplicationPaths appPaths, IServiceProvider services, ILoggerFactory logs)
    {
        _library = library;
        _media = media;
        _languages = languages;
        _logger = logs.CreateLogger<CuratorService>();
        _folder = Path.Combine(appPaths.DataPath, "lounge-curator");
        _guide = new Guide(services, logs.CreateLogger<Guide>(), _folder);
        _last = Read<Report>("report.json");
        _report = _last is not null && _last.Version == Report.Current ? _last : null;
        _hidden = Read<HashSet<string>>("hidden.json") ?? [];
        library.ItemAdded += OnChange;
        library.ItemUpdated += OnChange;
        library.ItemRemoved += OnChange;
    }

    public bool Running => _running;

    /// <summary>What the page shows. The files behind each finding are asked for one finding at a time.</summary>
    public object State()
    {
        lock (_lock)
        {
            return new
            {
                Running = _running, Scanning = _library.IsScanRunning, _progress.Step, _progress.Done, _progress.Total, Error = _error, Changed = _changed, At = _report?.At, Notes = _report?.Notes ?? [],
                Findings = _report?.Findings.Select(f => new { f.Key, f.Kind, f.Group, f.Title, f.Detail, f.Parts, f.Total, f.Have, f.ItemId, f.Library, f.Count, f.Unsure, f.Folders, Entries = f.Entries.Count, f.Source, f.Links, f.Since, Hidden = _hidden.Contains(f.Key) }) ?? [],
                Sources = Sources()
            };
        }
    }

    public IReadOnlyList<Entry>? Entries(string key) => _report?.Findings.FirstOrDefault(f => f.Key == key)?.Entries;

    /// <summary>Starts a check if there is none yet, the last one is old, or the library has changed since.</summary>
    public void StartIfStale()
    {
        // Halfway through a library scan everything looks missing. The scan starts a check itself when it is done.
        if (_library.IsScanRunning)
        {
            return;
        }

        bool due;
        lock (_lock)
        {
            due = _report is null || _changed || DateTime.UtcNow - _report.At > _old;
        }

        if (due)
        {
            Start(false);
        }
    }

    public void Start(bool fresh)
    {
        lock (_lock)
        {
            if (_running || _stop.IsCancellationRequested)
            {
                return;
            }

            _running = true;
            _changed = false;
            _error = null;
            _progress = ("Starting", 0, 0);
        }

        _ = Task.Run(() => Run(fresh));
    }

    /// <summary>Saves which sources to use and in what order, and checks again with them.</summary>
    public void Choose(string shows, string films, bool all)
    {
        var settings = Plugin.Instance!.Configuration;
        settings.ShowSources = SourceChoice.Clean(shows, SourceChoice.ForShows);
        settings.FilmSources = SourceChoice.Clean(films, SourceChoice.ForFilms);
        settings.CompareAllSources = all;
        _rechosen = true;
        Plugin.Instance.SaveConfiguration();
        Start(false);
    }

    /// <summary>
    /// Keeps the key for a source, or removes it if it is empty. A key the source does not accept is not kept.
    /// Null means the source could not be reached, so the key is kept without knowing.
    /// </summary>
    public async Task<bool?> SetKey(SourceKey key, CancellationToken stop)
    {
        var known = SourceChoice.ForShows.Any(s => s.Name == key.Name && s.Asks is not null);
        key.First = key.First.Trim();
        key.Second = key.Second.Trim();
        var works = !known ? false : key.First.Length == 0 ? true : await _guide.Try(key.Name, key, stop).ConfigureAwait(false);
        if (works != false)
        {
            var settings = Plugin.Instance!.Configuration;
            settings.SourceKeys = settings.SourceKeys.Where(k => k.Name != key.Name).Concat(key.First.Length > 0 ? [key] : []).ToArray();
            Plugin.Instance.SaveConfiguration();
        }

        return works;
    }

    // The keys themselves are never sent to the page, only whether there is one.
    private static object Sources()
    {
        var settings = Plugin.Instance!.Configuration;
        object List(string chosen, Source[] known) => SourceChoice.Order(chosen, known).Select(x => new { x.Source.Name, x.Source.Site, x.Source.Covers, x.On, x.Source.Asks, x.Source.KeySite, HasKey = SourceChoice.KeyOf(settings, x.Source.Name) is not null });
        return new { Shows = List(settings.ShowSources, SourceChoice.ForShows), Films = List(settings.FilmSources, SourceChoice.ForFilms), All = settings.CompareAllSources };
    }

    public void Hide(string key, bool hidden)
    {
        lock (_lock)
        {
            if (hidden ? _hidden.Add(key) : _hidden.Remove(key))
            {
                Write("hidden.json", _hidden);
            }
        }
    }

    public void Dispose()
    {
        _library.ItemAdded -= OnChange;
        _library.ItemUpdated -= OnChange;
        _library.ItemRemoved -= OnChange;
        _stop.Cancel();
        _stop.Dispose();
    }

    private void OnChange(object? sender, ItemChangeEventArgs e) => _changed = true;

    private async Task Run(bool fresh)
    {
        var clock = System.Diagnostics.Stopwatch.StartNew();
        try
        {
            _guide.Freshness = fresh ? TimeSpan.FromHours(1) : null;
            var checks = new Checks(_library, _media, _languages, _guide, new HostPaths(Plugin.Instance!.Configuration.HostPaths), new SourceChoice(Plugin.Instance.Configuration), (step, done, total) => _progress = (step, done, total), _stop.Token);
            var report = await checks.Run().ConfigureAwait(false);
            if (_last is not null)
            {
                // Other rules or sources find other things. That does not make them new in the library.
                var known = _last.Version != Report.Current || _rechosen;
                var before = _last.Findings.DistinctBy(f => f.Key).ToDictionary(f => f.Key, f => f.Since);
                foreach (var f in report.Findings)
                {
                    f.Since = before.TryGetValue(f.Key, out var since) ? since : known ? null : report.At;
                }
            }

            _rechosen = false;
            lock (_lock)
            {
                _report = _last = report;
                Write("report.json", report);
            }

            _logger.LogInformation("Curator checked the library in {Seconds:0} seconds and has {Count} findings", clock.Elapsed.TotalSeconds, report.Findings.Count);
        }
        catch (OperationCanceledException)
        {
            // The server is shutting down.
        }
        catch (Exception e)
        {
            // A failed check must never disturb the server. The last result stays.
            _logger.LogError(e, "Curator could not finish checking the library");
            _error = "Check failed. See the server log.";
        }
        finally
        {
            try
            {
                _guide.Save();
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
                _logger.LogWarning("Curator could not keep what it looked up: {Message}", e.Message);
            }

            _running = false;
        }
    }

    private T? Read<T>(string name)
        where T : class
    {
        var file = Path.Combine(_folder, name);
        try
        {
            return File.Exists(file) ? JsonSerializer.Deserialize<T>(File.ReadAllText(file)) : null;
        }
        catch (Exception e) when (e is IOException or JsonException or UnauthorizedAccessException)
        {
            _logger.LogWarning("Curator could not read {File}: {Message}", file, e.Message);
            return null;
        }
    }

    private void Write<T>(string name, T value)
    {
        Directory.CreateDirectory(_folder);
        var file = Path.Combine(_folder, name);
        File.WriteAllText(file + ".new", JsonSerializer.Serialize(value));
        File.Move(file + ".new", file, true);
    }
}

/// <summary>Checks again after every library scan, without holding the scan up.</summary>
public class AfterScan(CuratorService curator) : ILibraryPostScanTask
{
    public Task Run(IProgress<double> progress, CancellationToken cancellationToken)
    {
        curator.Start(false);
        progress.Report(100);
        return Task.CompletedTask;
    }
}
