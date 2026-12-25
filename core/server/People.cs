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
/// <param name="Device">The last device that opened Lounge for this account, or null when none has said so yet.</param>
public sealed record Choices(int Stamp, JsonObject? Settings, Device? Device = null);

/// <summary>A device that opened Lounge.</summary>
/// <param name="Accelerated">Whether it has hardware-accelerated WebGL 2, which moving backgrounds need.</param>
/// <param name="Renderer">What renders WebGL there, such as the name of the GPU, in the browser's words.</param>
/// <param name="Name">The name of the device, as Jellyfin has it.</param>
/// <param name="Client">The app on it.</param>
/// <param name="Seen">When it last opened Lounge, give or take an hour.</param>
public sealed record Device(bool Accelerated, string Renderer, string Name, string Client, DateTime Seen);

/// <summary>Keeps each account's theme and options in a small file, so that they follow the account and an administrator can change them.</summary>
public class People(IApplicationPaths paths, ILogger<People> logger)
{
    /// <summary>The most that is kept for one account, in characters.</summary>
    public const int Most = 65536;

    // The page's own names for them, see core/page/app/15-memory.js. A phone has its own view and clutter.
    private static readonly HashSet<string> _known = new(StringComparer.Ordinal)
    {
        "theme", "looks", "subjects", "back", "sound", "motion", "posters", "clips", "speech", "view", "clutter", "phone-view", "phone-clutter", "single", "wait", "ultra", "town", "stations", "tuned"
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
            var (stamp, settings, device) = Open(id);
            settings ??= [];
            foreach (var (key, value) in given.Where(p => _known.Contains(p.Key)))
            {
                settings[key] = value?.DeepClone();
            }

            var now = new Choices(stamp + 1, settings, device);
            return Save(id, now) ? now : null;
        }
    }

    /// <summary>Remembers the last device that opened Lounge for an account. The stamp stays, as no choice has changed.</summary>
    public void Connected(Guid id, Device device)
    {
        lock (_busy)
        {
            var now = Open(id);
            // The same device opens Lounge many times a day, for example after every film. That is not worth writing to the disk.
            if (now.Device is { } last && last with { Seen = device.Seen } == device && device.Seen - last.Seen < TimeSpan.FromHours(1))
            {
                return;
            }

            Save(id, now with { Device = device });
        }
    }

    private bool Save(Guid id, Choices all)
    {
        var text = new JsonObject
        {
            ["stamp"] = all.Stamp,
            ["settings"] = all.Settings?.DeepClone(),
            ["device"] = JsonSerializer.SerializeToNode(all.Device)
        }.ToJsonString();
        if (text.Length > Most)
        {
            return false;
        }

        // Written beside the old file first, so that a power cut never leaves half a file.
        Directory.CreateDirectory(_folder);
        var file = Name(id);
        File.WriteAllText(file + ".new", text, Encoding.UTF8);
        File.Move(file + ".new", file, true);
        return true;
    }

    private string Name(Guid id) => Path.Combine(_folder, id.ToString("N", CultureInfo.InvariantCulture) + ".json");

    private Choices Open(Guid id)
    {
        try
        {
            if (File.Exists(Name(id)) && JsonNode.Parse(File.ReadAllText(Name(id))) is JsonObject all && all.ContainsKey("settings"))
            {
                return new Choices(all["stamp"]?.GetValue<int>() ?? 0, all["settings"] as JsonObject, all["device"].Deserialize<Device>());
            }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException or InvalidOperationException or FormatException)
        {
            logger.LogWarning(e, "Lounge could not read the settings of the account {Id}.", id);
        }

        return new Choices(0, null);
    }
}
