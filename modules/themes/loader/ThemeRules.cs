using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Jellyfin.Plugin.Lounge;

/// <summary>
/// Checks a theme.json against theme.schema.json, the one list of what a theme can contain. It reads the parts of JSON Schema
/// that the file uses. The description of each value is what the message says it must be.
/// </summary>
public static class ThemeRules
{
    // The accent of a theme that gives none, as GREY in 02-theme.js.
    private const string Usual = "#8fb4e8";

    private static readonly JsonObject _rules = Load();

    /// <summary>Whether a theme asks to be left as it is: nothing in it is checked, and it can have a stylesheet of its own.</summary>
    public static bool Free(JsonObject theme) =>
        theme["type"]?.GetValueKind() is JsonValueKind.String && theme["type"]!.GetValue<string>() == "non-standard";

    /// <summary>Lists everything in a standard theme that Lounge would ignore or replace with its default, in plain words.</summary>
    public static IReadOnlyList<string> Check(JsonObject theme)
    {
        var problems = new List<string>();
        Walk(theme, _rules, string.Empty, problems);
        Inks(theme, problems);
        if (theme.ContainsKey("style"))
        {
            problems.Add("style: is only used when the type is \"non-standard\".");
        }

        return problems;
    }

    private static JsonObject Load()
    {
        using var file = typeof(ThemeRules).Assembly.GetManifestResourceStream("theme.schema.json")!;
        return JsonNode.Parse(file)!.AsObject();
    }

    private static void Walk(JsonNode? node, JsonObject rule, string where, List<string> problems)
    {
        while (rule["$ref"] is { } name)
        {
            rule = _rules["definitions"]![name.GetValue<string>().Split('/')[^1]]!.AsObject();
        }

        if (rule["enum"] is JsonArray values)
        {
            if (!values.Any(v => JsonNode.DeepEquals(v, node)))
            {
                problems.Add($"{where}: must be {(values.Count > 1 ? "one of " : string.Empty)}{string.Join(", ", values)}.");
            }

            return;
        }

        if (rule["anyOf"] is JsonArray ways ? !ways.Any(way => Fits(node, way!.AsObject())) : !Plain(node, rule))
        {
            problems.Add($"{where}: must be {rule["description"]?.GetValue<string>() ?? "something else"}.");
            return;
        }

        if (rule["anyOf"] is not null)
        {
            return;
        }

        if (node is JsonArray list && rule["items"] is JsonObject each)
        {
            for (var i = 0; i < list.Count; i++)
            {
                Walk(list[i], each, $"{where}, number {(i + 1).ToString(CultureInfo.InvariantCulture)}", problems);
            }
        }
        else if (node is JsonObject group)
        {
            Members(group, rule, where, problems);
        }
    }

    private static void Members(JsonObject group, JsonObject rule, string where, List<string> problems)
    {
        string At(string key) => where.Length == 0 ? key : where + "." + key;
        foreach (var key in rule["required"]?.AsArray().Select(k => k!.GetValue<string>()).Where(k => !group.ContainsKey(k)) ?? [])
        {
            problems.Add($"{At(key)}: is missing.");
        }

        var known = rule["properties"] as JsonObject;
        var names = rule["propertyNames"]?["enum"] as JsonArray;
        foreach (var (key, value) in group)
        {
            if (known?[key] is JsonObject own)
            {
                Walk(value, own, At(key), problems);
            }
            else if (rule["additionalProperties"] is JsonObject any && names?.Any(n => n!.GetValue<string>() == key) != false)
            {
                Walk(value, any, At(key), problems);
            }
            else
            {
                problems.Add($"{At(key)}: is not something a theme can set.");
            }
        }
    }

    private static bool Fits(JsonNode? node, JsonObject rule)
    {
        var problems = new List<string>();
        Walk(node, rule, string.Empty, problems);
        return problems.Count == 0;
    }

    // The type of one value, and its limits.
    private static bool Plain(JsonNode? node, JsonObject rule)
    {
        double Limit(string key, double or) => rule[key]?.GetValue<double>() ?? or;
        return rule["type"]?.GetValue<string>() switch
        {
            "object" => node is JsonObject,
            "array" => node is JsonArray a && a.Count >= Limit("minItems", 0) && a.Count <= Limit("maxItems", double.MaxValue),
            "boolean" => node?.GetValueKind() is JsonValueKind.True or JsonValueKind.False,
            "number" => node?.GetValueKind() is JsonValueKind.Number && node.GetValue<double>() is var n
                        && n >= Limit("minimum", double.MinValue) && n <= Limit("maximum", double.MaxValue),
            "string" => node?.GetValueKind() is JsonValueKind.String
                        && (rule["pattern"] is not { } p || Regex.IsMatch(node.GetValue<string>(), p.GetValue<string>(), RegexOptions.None, TimeSpan.FromSeconds(1)))
                        && (rule["maxLight"] is null || Light(node.GetValue<string>()) <= Limit("maxLight", 1))
                        && (rule["minLight"] is null || Light(node.GetValue<string>()) >= Limit("minLight", 0)),
            _ => true
        };
    }

    // Text on the coloured buttons has to be easy to read. A group without an accent uses the one it would get from the theme.
    private static void Inks(JsonObject theme, List<string> problems)
    {
        var parts = theme["categories"] as JsonObject;
        var first = Ink(theme, Usual, "colours", problems);
        var shared = parts?["shared"] as JsonObject;
        first = Ink(shared, first, "categories.shared.colours", problems);
        foreach (var (name, part) in parts ?? [])
        {
            var own = name == "shared" ? first : Ink(part as JsonObject, first, $"categories.{name}.colours", problems);
            Ink((part as JsonObject)?["background"] as JsonObject, own, $"categories.{name}.background.colours", problems);
        }
    }

    // Checks one group of colours, and returns its accent.
    private static string Ink(JsonObject? holder, string inherited, string where, List<string> problems)
    {
        var group = holder?["colours"] as JsonObject;
        var least = _rules["definitions"]!["vivid"]!["minLight"]!.GetValue<double>();
        var accent = Colour(group?["accent"]) is { } given && Light(given) >= least ? given : inherited;
        if (Colour(group?["ink"]) is { } ink)
        {
            var (a, b) = (Light(accent), Light(ink));
            if ((Math.Max(a, b) + 0.05) / (Math.Min(a, b) + 0.05) < 4.5)
            {
                problems.Add($"{where}.ink: is hard to read on the accent. Leave it out, or make one of them lighter or darker.");
            }
        }

        return accent;
    }

    private static string? Colour(JsonNode? node) =>
        node?.GetValueKind() is JsonValueKind.String && Regex.IsMatch(node.GetValue<string>(), "^#[0-9a-fA-F]{6}$") ? node.GetValue<string>() : null;

    // How light a colour looks, from 0 to 1. The same sum as bright() in 02-theme.js.
    private static double Light(string colour)
    {
        double Part(int at) => Math.Pow(int.Parse(colour.AsSpan(at, 2), NumberStyles.HexNumber, CultureInfo.InvariantCulture) / 255.0, 2.2);
        return (0.21 * Part(1)) + (0.72 * Part(3)) + (0.07 * Part(5));
    }
}
