using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using MediaBrowser.Common.Configuration;
using Microsoft.Extensions.Logging;

namespace Jellyfin.Plugin.Lounge;

/// <summary>What one account has chosen in Lounge.</summary>
/// <param name="Stamp">Goes up with every change, so a page can tell whether it has the latest.</param>
/// <param name="Settings">The choices, or null when there are none yet.</param>
public sealed record Choices(int Stamp, JsonObject? Settings);

/// <summary>Keeps each account's theme and options in a small file, so that they follow the account and an administrator can change them.</summary>
public class People(IApplicationPaths paths, ILogger<People> logger)
{
    /// <summary>The most that is kept for one account, in characters.</summary>
    public const int Most = 65536;

    // The page's own names for them, see core/page/app/15-memory.js. A phone has its own view and clutter.
    private static readonly HashSet<string> _known = new(StringComparer.Ordinal)
    {
        "theme", "looks", "subjects", "back", "sound", "motion", "posters", "clips", "speech", "view", "clutter", "phone-view", "phone-clutter"
    };

    private readonly Lock _busy = new();
    private readonly string _folder = Path.Combine(paths.DataPath, "lounge-settings");

    /// <summary>Reads what an account has chosen.</summary>
    public Choices Read(Guid id)
    {
        lock (_busy)
        {
            return Open(id);
        }
    }

    /// <summary>Changes only what is given, and leaves the rest. Returns null when it is more than can be kept.</summary>
    public Choices? Change(Guid id, JsonObject given)
    {
        lock (_busy)
        {
            var (stamp, settings) = Open(id);
            settings ??= [];
            foreach (var (key, value) in given.Where(p => _known.Contains(p.Key)))
            {
                settings[key] = value?.DeepClone();
            }

            var text = new JsonObject { ["stamp"] = stamp + 1, ["settings"] = settings.DeepClone() }.ToJsonString();
            if (text.Length > Most)
            {
                return null;
            }

            // Written beside the old file first, so that a power cut never leaves half a file.
            Directory.CreateDirectory(_folder);
            var file = Name(id);
            File.WriteAllText(file + ".new", text, Encoding.UTF8);
            File.Move(file + ".new", file, true);
            return new Choices(stamp + 1, settings);
        }
    }

    private string Name(Guid id) => Path.Combine(_folder, id.ToString("N", CultureInfo.InvariantCulture) + ".json");

    private Choices Open(Guid id)
    {
        try
        {
            if (File.Exists(Name(id)) && JsonNode.Parse(File.ReadAllText(Name(id))) is JsonObject all && all["settings"] is JsonObject settings)
            {
                return new Choices(all["stamp"]?.GetValue<int>() ?? 0, settings);
            }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException or InvalidOperationException or FormatException)
        {
            logger.LogWarning(e, "Lounge could not read the settings of the account {Id}.", id);
        }

        return new Choices(0, null);
    }
}
