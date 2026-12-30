using System.Collections.Concurrent;
using System.Globalization;
using System.Text.RegularExpressions;
using Emby.Naming.Common;
using Emby.Naming.Video;

namespace Jellyfin.Plugin.Lounge.Curator;

/// <summary>
/// What the media folders hold that Jellyfin's own list does not tell. It only ever lists folders, and looks at a few places
/// in a file. Whether Jellyfin was told to ignore a path is for Jellyfin itself to say.
/// </summary>
public partial class Disk(IReadOnlyCollection<string> roots, Func<string, bool, bool> isIgnored)
{
    /// <summary>Two paths that differ only in capitals are the same folder on Windows and macOS.</summary>
    public static readonly StringComparer Paths = OperatingSystem.IsWindows() || OperatingSystem.IsMacOS() ? StringComparer.OrdinalIgnoreCase : StringComparer.Ordinal;

    // Jellyfin's own rules for what is a video and what is an extra.
    private static readonly NamingOptions _naming = new();

    // Jellyfin takes these for videos too, but they are as often something else.
    private static readonly HashSet<string> _video = _naming.VideoFileExtensions.Except([".001", ".bin", ".img", ".nrg", ".ifo", ".asx", ".rec", ".ty", ".dv"]).ToHashSet(StringComparer.OrdinalIgnoreCase);
    private static readonly HashSet<string> _subtitles = _naming.SubtitleFileExtensions.ToHashSet(StringComparer.OrdinalIgnoreCase);
    private static readonly HashSet<string> _unfinished = new(StringComparer.OrdinalIgnoreCase) { ".parts", ".part", ".partial", ".!qb", ".!ut", ".bc!", ".crdownload", ".aria2" };

    [GeneratedRegex(@"\.(rar|r\d{2,3}|7z|zip|001)$", RegexOptions.IgnoreCase)]
    private static partial Regex Volume();

    [GeneratedRegex(@"\.part0*([2-9]|[1-9]\d+)\.rar$|\.r\d{2,3}$", RegexOptions.IgnoreCase)]
    private static partial Regex LaterVolume();

    [GeneratedRegex(@"(^|[ ._-])sample([ ._-]|$)", RegexOptions.IgnoreCase)]
    private static partial Regex Sample();

    // Where downloads put subtitles, which Jellyfin never reads.
    [GeneratedRegex(@"^(?:vob)?sub(?:title)?s?$", RegexOptions.IgnoreCase)]
    private static partial Regex SubtitleFolder();

    // Files that were found to be complete, with their size and date, so that none is read twice.
    private static readonly ConcurrentDictionary<(string Path, long Bytes, DateTime Written), bool> _whole = new();

    private readonly HashSet<string> _links = new(Paths);

    // Videos, discs, archives and downloads seen so far.
    private int _media;

    /// <summary>Gets a value for every file seen, by full path.</summary>
    public HashSet<string> Files { get; } = new(Paths);

    public List<(string Root, string Top, string Path, long Bytes)> Unlisted { get; } = [];

    /// <summary>Gets one entry for each folder that holds archives: the first volumes, and the size of them all.</summary>
    public List<(string Root, string Top, string Folder, string[] Names, long Bytes, bool HasVideo)> Packed { get; } = [];

    public List<(string Root, string Top, string Path, long Bytes)> NestedDiscs { get; } = [];

    public List<(string Root, string Top, string Path, long Bytes)> Unfinished { get; } = [];

    /// <summary>Gets the folders right below a library's own that hold no video at all, and nothing else of any size.</summary>
    public List<(string Root, string Top, string Path, long Bytes)> Empty { get; } = [];

    /// <summary>Gets the subtitle files beside the videos of each folder, and in a folder for subtitles inside it.</summary>
    public Dictionary<string, List<string>> Subtitles { get; } = new(Paths);

    /// <summary>Gets the libraries' folders that could be read and are not empty.</summary>
    public List<string> Roots { get; } = [];

    public List<string> Unreadable { get; } = [];

    /// <summary>Whether a path is this folder or inside it.</summary>
    public static bool Within(string path, string folder)
        => path.StartsWith(folder, Paths == StringComparer.Ordinal ? StringComparison.Ordinal : StringComparison.OrdinalIgnoreCase) && (path.Length == folder.Length || path[folder.Length] is '/' or '\\' || folder[^1] is '/' or '\\');

    public void Read(string root, HashSet<string> known, CancellationToken stop)
    {
        var before = Files.Count;
        Walk(new DirectoryInfo(root), root, string.Empty, known, false, stop);
        if (Files.Count > before)
        {
            Roots.Add(root);
        }
        else
        {
            Unreadable.Add(root);
        }
    }

    private void Walk(DirectoryInfo folder, string root, string top, HashSet<string> known, bool inDisc, CancellationToken stop)
    {
        stop.ThrowIfCancellationRequested();
        FileSystemInfo[] all;
        try
        {
            all = folder.GetFileSystemInfos();
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            Unreadable.Add(folder.FullName);
            return;
        }

        var files = all.OfType<FileInfo>().ToArray();
        var archives = files.Where(f => Volume().IsMatch(f.Name)).ToArray();
        var volumes = archives.Where(f => !LaterVolume().IsMatch(f.Name)).ToArray();
        var isKnownDisc = known.Contains(folder.FullName);
        var hasVideo = false;
        foreach (var f in files)
        {
            Files.Add(f.FullName);
            if (_unfinished.Contains(f.Extension))
            {
                _media++;
                Unfinished.Add((root, top, f.FullName, Size(f)));
            }
            else if (_subtitles.Contains(f.Extension))
            {
                Subtitle(folder.FullName, f.FullName);
            }
            else if (_video.Contains(f.Extension))
            {
                _media++;
                hasVideo |= known.Contains(f.FullName);
                if (HasHoles(f))
                {
                    Unfinished.Add((root, top, f.FullName, Size(f)));
                }
                else if (!known.Contains(f.FullName) && !isKnownDisc && !IsExtra(f) && IsSettled(f) && !isIgnored(f.FullName, false))
                {
                    Unlisted.Add((root, top, f.FullName, Size(f)));
                }
            }
        }

        // Small archives hold subtitles or artwork.
        var bytes = archives.Sum(Size);
        if (volumes.Length > 0 && (bytes > 50_000_000 || archives.Length > 5))
        {
            _media++;
            Packed.Add((root, top, folder.FullName, volumes.Select(v => v.Name).ToArray(), bytes, hasVideo));
        }

        foreach (var d in all.OfType<DirectoryInfo>())
        {
            var isDisc = d.Name.Equals("BDMV", StringComparison.OrdinalIgnoreCase) || d.Name.Equals("VIDEO_TS", StringComparison.OrdinalIgnoreCase);
            if (isDisc)
            {
                _media++;
                if (!isKnownDisc)
                {
                    (inDisc ? NestedDiscs : Unlisted).Add((root, top, folder.FullName, Total(d)));
                }

                Files.Add(folder.FullName);
            }
            else if (SubtitleFolder().IsMatch(d.Name))
            {
                foreach (var f in Inside(d).Where(f => _subtitles.Contains(f.Extension)))
                {
                    Subtitle(folder.FullName, f.FullName);
                }
            }
            else if (IsTitle(d, top.Length == 0) && (d.LinkTarget is null || LeadsElsewhere(d)))
            {
                var before = _media;
                Files.Add(d.FullName);
                Walk(d, root, top.Length > 0 ? top : d.FullName, known, inDisc || isKnownDisc, stop);
                if (top.Length == 0 && _media == before && IsSettled(d) && !Unreadable.Any(u => Within(u, d.FullName)) && Total(d) is < 20_000_000 and var size)
                {
                    Empty.Add((root, d.FullName, d.FullName, size));
                }
            }
        }
    }

    private void Subtitle(string folder, string path) => (Subtitles.TryGetValue(folder, out var l) ? l : Subtitles[folder] = []).Add(path);

    // Right below a library's own folder, "Shorts" or "Other" can be a folder of films, and Jellyfin takes it for one.
    private bool IsTitle(DirectoryInfo d, bool first)
        => (first || !_naming.AllExtrasTypesFolderNames.ContainsKey(d.Name)) && !d.Name.Equals("CERTIFICATE", StringComparison.OrdinalIgnoreCase) && !roots.Contains(d.FullName, Paths) && !isIgnored(d.FullName, true);

    // By its name alone, as folders of extras are not read.
    private static bool IsExtra(FileInfo f)
        => ExtraRuleResolver.GetExtraInfo(f.FullName, _naming, f.DirectoryName).ExtraType is not null || (Sample().IsMatch(Path.GetFileNameWithoutExtension(f.Name)) && Size(f) < 500_000_000);

    // What changed in the last hour may still be on its way in.
    private static bool IsSettled(FileSystemInfo f) => DateTime.UtcNow - f.LastWriteTimeUtc > TimeSpan.FromHours(1);

    // A linked folder is read where it leads, unless that is read anyway.
    private bool LeadsElsewhere(DirectoryInfo link)
    {
        try
        {
            return link.ResolveLinkTarget(true) is { Exists: true } real && !roots.Any(r => Within(real.FullName, r) || Within(r, real.FullName)) && !Within(link.FullName, real.FullName) && _links.Add(real.FullName);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return false;
        }
    }

    /// <summary>
    /// Whether two files are the same one twice. They have one size, so a few places in each settle it. Reading all of a film
    /// would take minutes.
    /// </summary>
    public static bool AreSame(string a, string b)
    {
        const int Places = 16, Bytes = 4096;
        try
        {
            using FileStream x = Open(a), y = Open(b);
            if (x.Length != y.Length || x.Length == 0)
            {
                return false;
            }

            byte[] here = new byte[Bytes], there = new byte[Bytes];
            for (var i = 0; i < Places; i++)
            {
                x.Position = y.Position = Math.Max(0, x.Length - Bytes) * i / (Places - 1);
                var n = x.ReadAtLeast(here, Bytes, false);
                if (y.ReadAtLeast(there, Bytes, false) != n || !here.AsSpan(0, n).SequenceEqual(there.AsSpan(0, n)))
                {
                    return false;
                }
            }

            return true;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return false;
        }
    }

    private static FileStream Open(string path) => new(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, 1);

    /// <summary>
    /// Whether a video is still being downloaded. Many programs give a file its full size and its own name at the start, and
    /// fill it in no fixed order, so what has not arrived is empty. Only large files from the last days are looked at, in a few places.
    /// </summary>
    private static bool HasHoles(FileInfo f)
    {
        const int Places = 32, Small = 4096, Large = 65536;
        try
        {
            // Discs have empty stretches of their own.
            if (f.Length < 50_000_000 || f.Extension.Equals(".iso", StringComparison.OrdinalIgnoreCase) || DateTime.UtcNow - f.LastWriteTimeUtc > TimeSpan.FromDays(3))
            {
                return false;
            }

            var key = (f.FullName, f.Length, f.LastWriteTimeUtc);
            if (_whole.ContainsKey(key))
            {
                return false;
            }

            using var file = Open(f.FullName);
            var bytes = new byte[Large];
            bool Empty(long at, int count)
            {
                file.Position = at;
                return file.ReadAtLeast(bytes.AsSpan(0, count), count, false) == count && !bytes.AsSpan(0, count).ContainsAnyExcept((byte)0);
            }

            for (var i = 0; i < Places; i++)
            {
                var at = (f.Length - Large) * i / (Places - 1);
                if (Empty(at, Small) && Empty(at, Large))
                {
                    return true;
                }
            }

            _whole[key] = true;
            return false;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return false;
        }
    }

    /// <summary>The size of a file, or of the one a link leads to. 0 if that cannot be told.</summary>
    public static long Size(FileInfo f)
    {
        try
        {
            return f.LinkTarget is null ? f.Length : f.ResolveLinkTarget(true) is FileInfo { Exists: true } real ? real.Length : 0;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return 0;
        }
    }

    /// <summary>The size of a file, or of everything in a folder.</summary>
    public static long SizeOf(string path) => Directory.Exists(path) ? Total(new DirectoryInfo(path)) : File.Exists(path) ? Size(new FileInfo(path)) : 0;

    private static IEnumerable<FileInfo> Inside(DirectoryInfo d)
    {
        try
        {
            return d.GetFiles("*", SearchOption.AllDirectories);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return [];
        }
    }

    private static long Total(DirectoryInfo d) => Inside(d).Sum(Size);

    public static string Bytes(long n) => n >= 1_000_000_000_000 ? string.Create(CultureInfo.InvariantCulture, $"{n / 1e12:0.##} TB") : n >= 1_000_000_000 ? string.Create(CultureInfo.InvariantCulture, $"{n / 1e9:0.#} GB") : string.Create(CultureInfo.InvariantCulture, $"{n / 1e6:0} MB");
}
