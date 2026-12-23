using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using MediaBrowser.Common.Configuration;
using Microsoft.Extensions.Logging;

namespace Jellyfin.Plugin.Lounge;

/// <summary>One theme as the settings list it.</summary>
/// <param name="Id">The name of its folder.</param>
/// <param name="Official">Whether it came with Lounge. Only its folder decides this, never the theme itself.</param>
/// <param name="Version">Changes whenever any of its files does, so browsers never keep an old copy.</param>
/// <param name="Theme">Its theme.json, or null when that cannot be read.</param>
/// <param name="Problems">What is wrong with it, in plain words for the theme's author.</param>
public sealed record ThemeInfo(string Id, bool Official, string Version, JsonObject? Theme, IReadOnlyList<string> Problems);

/// <summary>
/// Finds the themes. Each is a folder with a theme.json and the files that it names. Some come with the plugin, and the
/// lounge-themes folder in Jellyfin's data folder holds the server's own. Folders are read each time, so no restart is needed.
/// </summary>
public class Themes
{
    public const string First = "aquarium";
    private const string Main = "theme.json";
    private const string Starter = "_starter";
    private const int Deepest = 4;

    private static readonly Dictionary<string, string> _types = new(StringComparer.OrdinalIgnoreCase)
    {
        [".svg"] = "image/svg+xml", [".png"] = "image/png", [".jpg"] = "image/jpeg", [".jpeg"] = "image/jpeg",
        [".webp"] = "image/webp", [".gif"] = "image/gif", [".avif"] = "image/avif",
        [".webm"] = "video/webm", [".mp4"] = "video/mp4",
        [".ogg"] = "audio/ogg", [".mp3"] = "audio/mpeg", [".wav"] = "audio/wav",
        [".woff2"] = "font/woff2", [".woff"] = "font/woff", [".ttf"] = "font/ttf", [".otf"] = "font/otf",
        [".css"] = "text/css"
    };

    private static readonly JsonDocumentOptions _relaxed = new() { CommentHandling = JsonCommentHandling.Skip, AllowTrailingCommas = true };

    private readonly ILogger<Themes> _logger;
    // Installed with the plugin, and replaced whenever it is updated.
    private static readonly string _installed = Path.Combine(Path.GetDirectoryName(typeof(Themes).Assembly.Location)!, "themes");
    private static readonly string _official = Path.Combine(_installed, "official");

    public Themes(IApplicationPaths paths, ILogger<Themes> logger)
    {
        _logger = logger;
        Folder = Path.Combine(paths.DataPath, "lounge-themes");
    }

    /// <summary>Gets the folder for the server's own themes.</summary>
    public string Folder { get; }

    /// <summary>Lists every theme: the official ones first, then the server's own.</summary>
    public IReadOnlyList<ThemeInfo> All()
    {
        MakeFolder();
        return Names(_official).Concat(Names(Folder)).Distinct(StringComparer.Ordinal).Select(Read).OfType<ThemeInfo>().ToList();
    }

    /// <summary>Reads one theme, or returns null when there is none of that name. A server's own theme replaces an official one of the same name, and is then not official.</summary>
    public ThemeInfo? Read(string id)
    {
        var folder = Find(id);
        if (folder is null)
        {
            return null;
        }

        var official = Path.GetDirectoryName(folder) == _official;
        var problems = new List<string>();
        try
        {
            var text = File.ReadAllText(Path.Combine(folder, Main));
            if (JsonNode.Parse(text, documentOptions: _relaxed) is not JsonObject theme)
            {
                return new ThemeInfo(id, official, Stamp(folder), null, ["theme.json must start with { and end with }."]);
            }

            if (!ThemeRules.Free(theme))
            {
                problems.AddRange(ThemeRules.Check(theme));
                Check(folder, theme, string.Empty, problems);
            }

            return new ThemeInfo(id, official, Stamp(folder), theme, problems);
        }
        catch (JsonException e)
        {
            return new ThemeInfo(id, official, "0", null, [$"theme.json has a mistake on line {(e.LineNumber ?? 0) + 1}. Look for a missing comma, quote or bracket there or just above."]);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException)
        {
            _logger.LogWarning(e, "Lounge could not read the theme {Id}.", id);
            return new ThemeInfo(id, official, "0", null, ["theme.json could not be read."]);
        }
    }

    /// <summary>Finds a file of a theme, and what kind it is. Nothing outside the theme's folder is ever sent.</summary>
    public (string Path, string Type)? Asset(string id, string name)
    {
        var folder = Find(id);
        return folder is not null && Inside(folder, name) is { } path && _types.TryGetValue(Path.GetExtension(path), out var type) ? (path, type) : null;
    }

    // Creates the folder with a starter theme in it. Names that begin with _ are not listed.
    private void MakeFolder()
    {
        if (Directory.Exists(Folder))
        {
            return;
        }

        try
        {
            var starter = Directory.CreateDirectory(Path.Combine(Folder, Starter)).FullName;
            foreach (var file in new DirectoryInfo(Path.Combine(_installed, "starter")).EnumerateFiles())
            {
                file.CopyTo(Path.Combine(starter, file.Name));
            }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            _logger.LogWarning(e, "Lounge could not make the folder for themes.");
        }
    }

    private static IEnumerable<string> Names(string root) =>
        Directory.Exists(root)
            ? new DirectoryInfo(root).EnumerateDirectories()
                .Where(d => d.Name[0] is not '.' and not '_' && File.Exists(Path.Combine(d.FullName, Main)))
                .Select(d => d.Name).Order(StringComparer.OrdinalIgnoreCase)
            : [];

    // The name is looked for in the list of folders, and never made into a path before it is found there.
    private string? Find(string id) =>
        new[] { Folder, _official }.Where(root => Names(root).Contains(id, StringComparer.Ordinal)).Select(root => Path.Combine(root, id)).FirstOrDefault();

    private static string? Inside(string folder, string name)
    {
        if (name.Length == 0 || name.Contains('\\', StringComparison.Ordinal) || name.Contains('\0', StringComparison.Ordinal))
        {
            return null;
        }

        var root = Path.GetFullPath(folder) + Path.DirectorySeparatorChar;
        var path = Path.GetFullPath(Path.Combine(root, name));
        var file = new FileInfo(path);
        return path.StartsWith(root, StringComparison.Ordinal) && file.Exists && file.LinkTarget is null ? path : null;
    }

    // Every text that ends like a file name must be a file in the folder.
    private static void Check(string folder, JsonNode? node, string where, List<string> problems)
    {
        switch (node)
        {
            case JsonObject o:
                foreach (var (key, value) in o)
                {
                    Check(folder, value, where.Length == 0 ? key : where + "." + key, problems);
                }

                break;
            case JsonArray a:
                foreach (var value in a)
                {
                    Check(folder, value, where, problems);
                }

                break;
            case JsonValue v when v.TryGetValue<string>(out var text) && !text.Contains("://", StringComparison.Ordinal)
                                  && _types.ContainsKey(Path.GetExtension(text)) && Inside(folder, text) is null:
                problems.Add($"{where}: there is no file {text}. Capital letters count.");
                break;
        }
    }

    private static string Stamp(string folder)
    {
        var all = new StringBuilder();
        var options = new EnumerationOptions { RecurseSubdirectories = true, MaxRecursionDepth = Deepest };
        foreach (var file in new DirectoryInfo(folder).EnumerateFiles("*", options).OrderBy(f => f.FullName, StringComparer.Ordinal))
        {
            all.Append(file.FullName).Append(file.Length).Append(file.LastWriteTimeUtc.Ticks);
        }

        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(all.ToString())))[..12];
    }
}
