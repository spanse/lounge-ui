using System.Text.RegularExpressions;

namespace Jellyfin.Plugin.Lounge.Curator;

/// <summary>
/// Turns a path inside a container into the one File Explorer knows. Docker Desktop says which Windows folder is behind each
/// mount. Where it does not, the plugin's settings can.
/// </summary>
public partial class HostPaths
{
    private readonly List<(string Inside, string Outside)> _mounts;

    public HostPaths(string? settings)
        : this(settings, File.Exists("/proc/self/mountinfo") ? File.ReadAllLines("/proc/self/mountinfo") : [])
    {
    }

    public HostPaths(string? settings, string[] mounts)
    {
        _mounts = (settings ?? string.Empty).Split('\n', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries)
            .Select(l => l.Split('=', 2, StringSplitOptions.TrimEntries)).Where(p => p.Length == 2 && p[0].Length > 0 && p[1].Length > 0)
            .Select(p => (p[0].TrimEnd('/'), p[1].TrimEnd('\\', '/')))
            .Concat(mounts.Select(Windows).OfType<(string, string)>().OrderByDescending(m => m.Item1.Length)).ToList();
    }

    [GeneratedRegex(@"\\(\d{3})")]
    private static partial Regex Octal();

    [GeneratedRegex(@"^[A-Za-z]:\\?$")]
    private static partial Regex Drive();

    [GeneratedRegex(@"^/(?:run/desktop/mnt/host|host_mnt|mnt/host)/([a-z])(?:/(.*))?$")]
    private static partial Regex DesktopPath();

    public string Outside(string path)
    {
        foreach (var (inside, outside) in _mounts)
        {
            if (path.StartsWith(inside, StringComparison.Ordinal) && (path.Length == inside.Length || path[inside.Length] == '/'))
            {
                var rest = path[inside.Length..];
                return outside + (outside.Contains('\\', StringComparison.Ordinal) || Drive().IsMatch(outside) ? rest.Replace('/', '\\') : rest);
            }
        }

        return path;
    }

    // Fields: id, parent, device, folder within the source, mount point, options, ..., "-", type, source, options.
    private static (string Inside, string Outside)? Windows(string line)
    {
        var parts = line.Split(' ');
        var dash = Array.IndexOf(parts, "-");
        if (dash < 6 || parts.Length < dash + 3)
        {
            return null;
        }

        string Plain(string s) => Octal().Replace(s, m => ((char)Convert.ToInt32(m.Groups[1].Value, 8)).ToString());
        string within = Plain(parts[3]), inside = Plain(parts[4]).TrimEnd('/'), source = Plain(parts[dash + 2]);
        if (Drive().IsMatch(source))
        {
            return (inside, source[..2].ToUpperInvariant() + within.TrimEnd('/').Replace('/', '\\'));
        }

        var m = new[] { within, source }.Select(p => DesktopPath().Match(p)).FirstOrDefault(p => p.Success);
        return m is null ? null : (inside, m.Groups[1].Value.ToUpperInvariant() + ":" + (m.Groups[2].Length > 0 ? "\\" + m.Groups[2].Value.Replace('/', '\\') : string.Empty));
    }
}
