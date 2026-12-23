using System.Globalization;
using System.Text.RegularExpressions;

namespace Jellyfin.Plugin.Lounge.Curator;

/// <summary>What the media folders hold that Jellyfin's own list does not tell. It only ever lists folders.</summary>
public partial class Disk
{
    private static readonly HashSet<string> _video = new(StringComparer.OrdinalIgnoreCase) { ".mkv", ".mp4", ".m4v", ".avi", ".mov", ".wmv", ".ts", ".m2ts", ".mpg", ".mpeg", ".iso", ".webm", ".flv", ".ogm", ".divx", ".vob", ".rmvb", ".3gp" };

    // Folders Jellyfin treats as extras, which it does not list as titles.
    private static readonly HashSet<string> _extras = new(StringComparer.OrdinalIgnoreCase) { "extras", "extra", "featurettes", "behind the scenes", "deleted scenes", "interviews", "scenes", "shorts", "trailers", "trailer", "samples", "sample", "clips", "other", "backdrops", "theme-music", "specials features", "subs", "subtitles" };

    [GeneratedRegex(@"\.(rar|r\d{2,3}|7z|zip|001)$", RegexOptions.IgnoreCase)]
    private static partial Regex Volume();

    [GeneratedRegex(@"\.part0*([2-9]|[1-9]\d+)\.rar$|\.r\d{2,3}$", RegexOptions.IgnoreCase)]
    private static partial Regex LaterVolume();

    [GeneratedRegex(@"(^|[ ._-])(sample|trailer|teaser|featurette|behindthescenes|deleted|deletedscene|interview|scene|short|other|extra|clip)\d*$", RegexOptions.IgnoreCase)]
    private static partial Regex ExtraName();

    [GeneratedRegex(@"(^|[ ._-])sample([ ._-]|$)", RegexOptions.IgnoreCase)]
    private static partial Regex Sample();

    /// <summary>Gets a value for every file seen, by full path.</summary>
    public HashSet<string> Files { get; } = new(StringComparer.Ordinal);

    public List<(string Root, string Top, string Path, long Bytes)> Unlisted { get; } = [];

    /// <summary>Gets one entry for each folder that holds archives: the first volumes, and the size of them all.</summary>
    public List<(string Root, string Top, string Folder, string[] Names, long Bytes, bool HasVideo)> Packed { get; } = [];

    public List<(string Root, string Top, string Path, long Bytes)> NestedDiscs { get; } = [];

    public List<(string Root, string Top, string Path, long Bytes)> Unfinished { get; } = [];

    /// <summary>Gets the libraries' folders that could be read and are not empty.</summary>
    public List<string> Roots { get; } = [];

    public List<string> Unreadable { get; } = [];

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
        if (files.Any(f => f.Name == ".ignore"))
        {
            return;
        }

        var archives = files.Where(f => Volume().IsMatch(f.Name)).ToArray();
        var volumes = archives.Where(f => !LaterVolume().IsMatch(f.Name)).ToArray();
        var hasVideo = false;
        foreach (var f in files)
        {
            Files.Add(f.FullName);
            var name = Path.GetFileNameWithoutExtension(f.Name);
            if (f.Extension.Equals(".parts", StringComparison.OrdinalIgnoreCase) || f.Extension is ".!qB" or ".part" or ".crdownload")
            {
                Unfinished.Add((root, top, f.FullName, Size(f)));
            }
            else if (_video.Contains(f.Extension))
            {
                hasVideo |= known.Contains(f.FullName);
                // A file from the last hour may still be on its way in.
                if (!known.Contains(f.FullName) && !ExtraName().IsMatch(name) && !(Sample().IsMatch(name) && Size(f) < 500_000_000) && DateTime.UtcNow - f.LastWriteTimeUtc > TimeSpan.FromHours(1))
                {
                    Unlisted.Add((root, top, f.FullName, Size(f)));
                }
            }
        }

        // Small archives hold subtitles or artwork.
        var bytes = archives.Sum(Size);
        if (volumes.Length > 0 && (bytes > 50_000_000 || archives.Length > 5))
        {
            Packed.Add((root, top, folder.FullName, volumes.Select(v => v.Name).ToArray(), bytes, hasVideo));
        }

        foreach (var d in all.OfType<DirectoryInfo>())
        {
            var isDisc = d.Name.Equals("BDMV", StringComparison.OrdinalIgnoreCase) || d.Name.Equals("VIDEO_TS", StringComparison.OrdinalIgnoreCase);
            if (isDisc)
            {
                if (!known.Contains(folder.FullName))
                {
                    var size = Total(d);
                    (inDisc ? NestedDiscs : Unlisted).Add((root, top, folder.FullName, size));
                }

                Files.Add(folder.FullName);
            }
            else if (!_extras.Contains(d.Name) && !d.Name.StartsWith('.') && !d.Name.Equals("CERTIFICATE", StringComparison.OrdinalIgnoreCase) && d.LinkTarget is null)
            {
                Files.Add(d.FullName);
                Walk(d, root, top.Length > 0 ? top : d.FullName, known, inDisc || known.Contains(folder.FullName), stop);
            }
        }
    }

    private static long Size(FileInfo f)
    {
        try
        {
            return f.Length;
        }
        catch (IOException)
        {
            return 0;
        }
    }

    private static long Total(DirectoryInfo d)
    {
        try
        {
            return d.EnumerateFiles("*", SearchOption.AllDirectories).Sum(Size);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return 0;
        }
    }

    public static string Bytes(long n) => n >= 1_000_000_000 ? string.Create(CultureInfo.InvariantCulture, $"{n / 1e9:0.#} GB") : string.Create(CultureInfo.InvariantCulture, $"{n / 1e6:0} MB");
}
