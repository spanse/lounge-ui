using System.Text.Json;
using MediaBrowser.Common.Configuration;
using MediaBrowser.Controller.Configuration;
using MediaBrowser.Controller.Entities;
using MediaBrowser.Controller.Entities.TV;
using MediaBrowser.Controller.Library;
using MediaBrowser.Controller.Providers;
using MediaBrowser.Model.Entities;
using MediaBrowser.Model.Globalization;
using MediaBrowser.Model.IO;
using Microsoft.Extensions.Logging;

namespace Jellyfin.Plugin.Lounge.Curator;

/// <summary>What the page can choose: the sources in order, the languages to look for, and the size below which a video is small.</summary>
public class Choice
{
    /// <summary>Gets or sets every source for series by name, first choice first, with "-" in front of the ones not to use.</summary>
    public string Shows { get; set; } = string.Empty;

    public string Films { get; set; } = string.Empty;

    public bool All { get; set; }

    /// <summary>Gets or sets the codes of the languages, such as "en,ja". Empty means the server's own.</summary>
    public string Audio { get; set; } = string.Empty;

    public string Subtitles { get; set; } = string.Empty;

    public int Lines { get; set; } = 720;

    /// <summary>Gets or sets the ids of the libraries to leave out. Null leaves that as it is.</summary>
    public string[]? Unchecked { get; set; }
}

/// <summary>A library, and whether it is checked.</summary>
public record Shelf(string Id, string Name, bool On);

/// <summary>
/// Runs the checks in the background, keeps the last result, and remembers what has been hidden, seen and matched by hand. On
/// request it has Jellyfin look up or read again what a finding is about.
/// </summary>
public sealed class CuratorService : IDisposable
{
    private static readonly TimeSpan _old = TimeSpan.FromHours(24);

    private readonly ILibraryManager _library;
    private readonly IMediaSourceManager _media;
    private readonly ILocalizationManager _languages;
    private readonly IServerConfigurationManager _server;
    private readonly IUserManager _users;
    private readonly IProviderManager _providers;
    private readonly IFileSystem _files;
    private readonly ILogger<CuratorService> _logger;
    private readonly Guide _guide;
    private readonly string _folder;
    private readonly object _lock = new();
    private readonly HashSet<string> _hidden;
    private readonly CancellationTokenSource _end = new();

    // What Jellyfin was asked to look up again, with the list it is from, or to read the files of, without one.
    private readonly List<(Guid Id, string? Group)> _work = [];
    private int _worked;

    // When each title was last fetched for.
    private readonly Dictionary<Guid, DateTime> _tried = [];

    // When each administrator last looked.
    private readonly Dictionary<Guid, DateTime> _looked;

    // The ids each title had right after its match was chosen by hand.
    private readonly Dictionary<Guid, Dictionary<string, string>> _picked;
    private CancellationTokenSource _check = new();
    private Report? _report;
    private Report? _last;
    private string _edition = Edition();
    private bool _running;
    private bool _ended;

    // Asked for while another check runs, and whether by hand.
    private bool? _next;
    private bool _changed;
    private bool _rechosen;
    private string? _error;
    private (string Step, int Done, int Total) _progress = (string.Empty, 0, 0);

    public CuratorService(ILibraryManager library, IMediaSourceManager media, ILocalizationManager languages, IServerConfigurationManager server, IUserManager users, IProviderManager providers, IFileSystem files, IApplicationPaths appPaths, IServiceProvider services, ILoggerFactory logs)
    {
        _library = library;
        _media = media;
        _languages = languages;
        _server = server;
        _users = users;
        (_providers, _files) = (providers, files);
        _logger = logs.CreateLogger<CuratorService>();
        _folder = Path.Combine(appPaths.DataPath, "lounge-curator");
        _guide = new Guide(services, logs.CreateLogger<Guide>(), _folder);
        _last = Read<Report>("report.json");
        _report = _last is not null && _last.Version == Report.Current ? _last : null;
        _hidden = Read<HashSet<string>>("hidden.json") ?? [];
        _looked = Read<Dictionary<Guid, DateTime>>("looked.json") ?? [];
        _picked = Read<Dictionary<Guid, Dictionary<string, string>>>("picked.json") ?? [];
        library.ItemAdded += OnChange;
        library.ItemUpdated += OnChange;
        library.ItemRemoved += OnChange;
    }

    /// <summary>Gets a value indicating whether a check is running, or something was asked for that one follows.</summary>
    public bool Running => _running || _work.Count > 0;

    /// <summary>
    /// What the page shows. The files behind each finding are asked for one finding at a time, and the findings themselves are
    /// left out if the page already has this edition of them.
    /// </summary>
    public object State(Guid? me = null, string? seen = null)
    {
        lock (_lock)
        {
            var known = seen == _edition;
            if (!known && me is { } id)
            {
                _looked[id] = DateTime.UtcNow;
                Keep("looked.json", _looked);
            }

            var (step, done, total) = _work.Count == 0 ? _progress : (_work[Math.Min(_worked, _work.Count - 1)].Group is null ? "Reading files" : "Fetching details", _worked, _work.Count);
            return new
            {
                Running, Scanning = _library.IsScanRunning, Step = step, Done = done, Total = total, Error = _error, Changed = _changed, At = _report?.At, Edition = _edition,
                Notes = _report?.Notes.ToList() ?? [], Audio = _report?.Audio ?? [], Subtitles = _report?.Subtitles ?? [], Lines = _report?.Lines,
                Findings = known ? null : _report?.Findings.Select(f => new { f.Key, f.Kind, f.Group, f.Title, f.Detail, f.Parts, f.Total, f.Have, f.ItemId, f.Named, Fetches = f.Items.Length > 0, Scans = f.Place is null ? null : f.Place == Id(f) ? "files" : "library", f.Library, f.Count, f.Spare, f.Unsure, f.Folders, Entries = f.Entries.Count, f.Source, f.Links, f.Since, f.Tried, Hidden = _hidden.Contains(f.Key) }).ToList() ?? [],
                HiddenGroups = _hidden.Where(k => k.StartsWith(Group, StringComparison.Ordinal)).Select(k => k[Group.Length..]).ToList(),
                Settings = Settings()
            };
        }
    }

    /// <summary>How many titles have something that is new since this administrator last looked.</summary>
    public int New(Guid? me)
    {
        lock (_lock)
        {
            var last = me is { } id ? _looked.GetValueOrDefault(id) : default;
            return _report?.Findings.Where(f => f.Since > last && !IsHidden(f)).Select(f => f.ItemId ?? f.Title).Distinct().Count() ?? 0;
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
            due = !_running && _work.Count == 0 && (_report is null || _changed || DateTime.UtcNow - _report.At > _old);
        }

        if (due)
        {
            Start(false);
        }
    }

    /// <summary>Starts a check. One that is running already has read what may have changed since, so it stops and another follows.</summary>
    public void Start(bool fresh)
    {
        lock (_lock)
        {
            if (_ended)
            {
                return;
            }

            if (_running)
            {
                _next = fresh || _next == true;
                _ = _check.CancelAsync();
                return;
            }

            Begin();
        }

        _ = Task.Run(() => Run(fresh));
    }

    /// <summary>Saves what to look for and where, and checks again with it.</summary>
    public void Choose(Choice choice)
    {
        string Known(string codes) => string.Join(',', codes.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries).Where(c => _languages.FindLanguageInfo(c) is not null).Distinct());
        var settings = Plugin.Instance!.Configuration;
        settings.ShowSources = SourceChoice.Clean(choice.Shows, SourceChoice.ForShows);
        settings.FilmSources = SourceChoice.Clean(choice.Films, SourceChoice.ForFilms);
        settings.CompareAllSources = choice.All;
        settings.AudioLanguages = Known(choice.Audio);
        settings.SubtitleLanguages = Known(choice.Subtitles);
        settings.LowResolution = choice.Lines is 480 or 1080 ? choice.Lines : 720;
        settings.UncheckedLibraries = choice.Unchecked is { } some ? Libraries().Select(l => l.Id).Intersect(some).ToArray() : settings.UncheckedLibraries;
        _rechosen = true;
        Plugin.Instance.SaveConfiguration();
        CheckSoon();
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

    /// <summary>Every language that can be looked for: those in the library first, and then the others by name.</summary>
    public IEnumerable<Spoken> Languages()
        => (_report?.Languages ?? []).Concat(_languages.GetCultures().Select(c => c.TwoLetterISOLanguageName).Where(c => c.Length == 2).Distinct().Select(c => Tongue.Of(c, _languages)).Select(t => new Spoken(t.Code, t.Name, 0, 0)).OrderBy(s => s.Name, StringComparer.Ordinal)).DistinctBy(s => s.Code);

    /// <summary>Every library that can be checked.</summary>
    public IReadOnlyList<Shelf> Libraries() => Checks.Checkable(_library).Select(f => new Shelf(f.ItemId, f.Name, !Plugin.Instance!.Configuration.UncheckedLibraries.Contains(f.ItemId))).ToList();

    private Tongue[] Tongues(string chosen) => Tongue.All(chosen, _server.Configuration.PreferredMetadataLanguage, _languages);

    // The keys themselves are never sent to the page, only whether there is one.
    private object Settings()
    {
        var settings = Plugin.Instance!.Configuration;
        object List(string chosen, Source[] known) => SourceChoice.Order(chosen, known).Select(x => new { x.Source.Name, x.Source.Site, x.Source.Covers, x.On, x.Source.Asks, x.Source.KeySite, HasKey = SourceChoice.KeyOf(settings, x.Source.Name) is not null }).ToList();
        object Chosen(string codes) => Tongues(codes).Select(t => new { t.Code, t.Name }).ToList();
        return new
        {
            Shows = List(settings.ShowSources, SourceChoice.ForShows), Films = List(settings.FilmSources, SourceChoice.ForFilms), All = settings.CompareAllSources,
            Audio = Chosen(settings.AudioLanguages), Subtitles = Chosen(settings.SubtitleLanguages), Lines = settings.LowResolution
        };
    }

    /// <summary>Hides one finding by its key, or a whole list by "group:" with its kind and group. Both last until they are shown again.</summary>
    public void Hide(string key, bool hidden)
    {
        lock (_lock)
        {
            if (hidden ? _hidden.Add(key) : _hidden.Remove(key))
            {
                _edition = Edition();
                Write("hidden.json", _hidden);
            }
        }
    }

    /// <summary>Remembers that a title's match was chosen by hand. Another name on its file then says nothing, until it gets another match.</summary>
    public void Pick(Guid id)
    {
        if (_library.GetItemById(id) is { } item)
        {
            lock (_lock)
            {
                _picked[id] = item.ProviderIds.Where(p => p.Key != "TmdbCollection").ToDictionary();
                Keep("picked.json", _picked);
            }
        }
    }

    /// <summary>
    /// Has Jellyfin look up what is missing in one finding, or in a whole list by "group:" with its kind and group, and then
    /// checks again. What is there already stays, but for a file name in place of a title and a video frame in place of a poster.
    /// </summary>
    /// <returns>Whether there is anything to look up.</returns>
    public bool Fetch(string key) => Do(l => l.SelectMany(f => f.Items.Select(id => (id, (string?)f.Group))), key);

    /// <summary>Has Jellyfin read the files of a finding's series again, or else those of its whole library, and then checks again.</summary>
    /// <returns>Whether it is known where the files are.</returns>
    public bool Scan(string key) => Do(l => l.Select(f => f.Place).OfType<Guid>().Select(id => (id, (string?)null)), key);

    public void Dispose()
    {
        _library.ItemAdded -= OnChange;
        _library.ItemUpdated -= OnChange;
        _library.ItemRemoved -= OnChange;
        lock (_lock)
        {
            _ended = true;
            _ = _check.CancelAsync();
            _ = _end.CancelAsync();
        }
    }

    private const string Group = "group:";

    private static string Edition() => Guid.NewGuid().ToString("N");

    private static string ListOf(Finding f) => $"{Group}{f.Kind}-{f.Group}";

    private static Guid? Id(Finding f) => Guid.TryParse(f.ItemId, out var id) ? id : null;

    private bool IsHidden(Finding f) => _hidden.Contains(f.Key) || _hidden.Contains(ListOf(f));

    private bool Do(Func<IEnumerable<Finding>, IEnumerable<(Guid Id, string? Group)>> what, string key)
    {
        lock (_lock)
        {
            var work = what((_report?.Findings ?? []).Where(f => f.Key == key || (ListOf(f) == key && !_hidden.Contains(f.Key)))).Distinct().ToList();
            if (_ended || work.Count == 0)
            {
                return false;
            }

            var idle = _work.Count == 0;
            _work.AddRange(work.Except(_work.Skip(_worked)).ToList());
            if (idle)
            {
                _ = Task.Run(Work);
            }

            return true;
        }
    }

    // One after the other, as each asks other servers for something.
    private async Task Work()
    {
        for (var next = Due(); next is { } due; next = Due())
        {
            try
            {
                if (_library.GetItemById(due.Id) is { } item)
                {
                    await Refresh(item, due.Group).ConfigureAwait(false);
                    if (due.Group is not null)
                    {
                        lock (_lock)
                        {
                            _tried[due.Id] = DateTime.UtcNow;
                        }
                    }
                }
            }
            catch (Exception e)
            {
                _logger.LogWarning("Curator could not have Jellyfin refresh {Item}: {Message}", due.Id, e.Message);
            }

            Interlocked.Increment(ref _worked);
        }

        CheckSoon();
    }

    private (Guid Id, string? Group)? Due()
    {
        lock (_lock)
        {
            if (!_ended && _worked < _work.Count)
            {
                return _work[_worked];
            }

            _work.Clear();
            _worked = 0;
            return null;
        }
    }

    private Task Refresh(BaseItem item, string? group)
    {
        var mode = group is null ? MetadataRefreshMode.Default : MetadataRefreshMode.FullRefresh;
        var options = new MetadataRefreshOptions(new DirectoryService(_files))
        {
            MetadataRefreshMode = mode, ImageRefreshMode = mode, ForceSave = group is not null, IsAutomated = false, ReplaceAllMetadata = group is "filename" or "placeholder", ReplaceImages = group == "frame" ? [ImageType.Primary] : []
        };
        return group is null ? _providers.RefreshFullItem(item, options, _end.Token) : _providers.RefreshSingleItem(item, options, _end.Token);
    }

    // A library scan starts a check itself when it is done.
    private void CheckSoon()
    {
        if (_library.IsScanRunning)
        {
            _changed = true;
        }
        else
        {
            Start(false);
        }
    }

    // Television programs, music and people change all day, and are not looked at.
    private void OnChange(object? sender, ItemChangeEventArgs e) => _changed |= e.Item is Video or Series or Season;

    // Called with the lock held.
    private void Begin()
    {
        _running = true;
        _changed = false;
        _error = null;
        _progress = ("Starting", 0, 0);
        _check = new CancellationTokenSource();
    }

    private async Task Run(bool first)
    {
        for (bool? fresh = first; fresh is { } byHand; fresh = Next())
        {
            await Check(byHand).ConfigureAwait(false);
        }
    }

    // The check that was asked for in the meantime, or null if there is none.
    private bool? Next()
    {
        lock (_lock)
        {
            var next = _ended ? null : _next;
            _next = null;
            _running = false;
            if (next is not null)
            {
                Begin();
            }

            return next;
        }
    }

    private async Task Check(bool fresh)
    {
        var clock = System.Diagnostics.Stopwatch.StartNew();
        var stop = _check.Token;
        var whole = false;
        try
        {
            var settings = Plugin.Instance!.Configuration;
            _guide.Fresh = fresh;
            Dictionary<Guid, Dictionary<string, string>> picked;
            lock (_lock)
            {
                picked = new(_picked);
            }

            var wanted = new Wanted(Tongues(settings.AudioLanguages), Tongues(settings.SubtitleLanguages), settings.LowResolution, _users.GetUsers().Any(u => u.MaxParentalRatingScore is not null), _server.Configuration.PreferredMetadataLanguage, picked, settings.UncheckedLibraries);
            var checks = new Checks(_library, _media, _languages, _guide, new HostPaths(settings.HostPaths), new SourceChoice(settings), wanted, _logger, (step, done, total) => _progress = (step, done, total), stop);
            var report = await checks.Run().ConfigureAwait(false);
            whole = true;
            if (Publish(report, checks.Halfway))
            {
                Keep("report.json", report);
                _logger.LogInformation("Curator checked the library in {Seconds:0} seconds and has {Count} findings", clock.Elapsed.TotalSeconds, report.Findings.Count);
            }
        }
        catch (OperationCanceledException) when (stop.IsCancellationRequested)
        {
            // The server is shutting down, or another check follows.
        }
        catch (Exception e)
        {
            // A failed check must never disturb the server. The last result stays, and the next time the page is opened it is tried again.
            _logger.LogError(e, "Curator could not finish checking the library");
            _error = "Check failed. See the server log.";
            _changed = true;
        }
        finally
        {
            try
            {
                _guide.Save(whole);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
                _logger.LogWarning("Curator could not keep what it looked up: {Message}", e.Message);
            }
        }
    }

    // Shows a new result, unless it is out of date already: another check was asked for, or a library scan began while the
    // library was being read, and then much looks missing that is not.
    private bool Publish(Report report, bool halfway)
    {
        lock (_lock)
        {
            if (_next is not null || halfway)
            {
                _changed = true;
                return false;
            }

            if (_last is not null)
            {
                Compare(report, _last);
            }

            if (report.Findings.Count(f => f.Formerly.Any(_hidden.Contains) && _hidden.Add(f.Key)) > 0)
            {
                Keep("hidden.json", _hidden);
            }

            _rechosen = false;
            _report = _last = report;
            _edition = Edition();
            return true;
        }
    }

    // Says since when each finding is there, and if it stayed after a fetch. What was found before is not new when it comes
    // back, and other rules, sources or languages find other things, which does not make those new in the library.
    private void Compare(Report report, Report last)
    {
        var known = last.Version != Report.Current || _rechosen;
        var past = last.Findings.DistinctBy(f => f.Key).ToDictionary(f => f.Key);
        var before = past.ToDictionary(p => p.Key, p => p.Value.Since);
        var now = new HashSet<string>();
        foreach (var f in report.Findings)
        {
            var old = f.Formerly.Prepend(f.Key).ToList();
            now.UnionWith(old);
            f.Since = old.FirstOrDefault(before.ContainsKey) is { } key ? before[key] : old.FirstOrDefault(last.Past.ContainsKey) is { } gone ? last.Past[gone].Since : known ? null : report.At;
            f.Tried = f.Items.Length == 0 ? null : f.Items.All(_tried.ContainsKey) ? f.Items.Max(i => _tried[i]) : past.TryGetValue(f.Key, out var same) && !f.Items.Except(same.Items).Any() ? same.Tried : null;
        }

        report.Past = last.Past.Where(p => report.At - p.Value.At < TimeSpan.FromDays(90))
            .Concat(before.Where(b => !last.Past.ContainsKey(b.Key)).Select(b => KeyValuePair.Create(b.Key, new Gone(b.Value, report.At))))
            .Where(p => !now.Contains(p.Key)).ToDictionary();
    }

    // For what is only good to have next time.
    private void Keep<T>(string name, T value)
    {
        try
        {
            Write(name, value);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            _logger.LogWarning("Curator could not write {File}: {Message}", Path.Combine(_folder, name), e.Message);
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
