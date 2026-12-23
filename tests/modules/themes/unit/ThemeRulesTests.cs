using System.Text.Json;
using System.Text.Json.Nodes;
using Jellyfin.Plugin.Lounge;
using Xunit;

namespace Lounge.UnitTests.Themes;

/// <summary>What the server says about a theme.json.</summary>
public class ThemeRulesTests
{
    private const string Least = """{ "name": "A", "settings": { "background": "theme", "sounds": "Normal" } }""";

    /// <summary>cases.json is shared with loader.test.mjs, so that the server and the page always agree on what is refused.</summary>
    public static TheoryData<string> Cases()
    {
        var data = new TheoryData<string>();
        foreach (var one in Read().Select(c => c!["name"]!.GetValue<string>()))
        {
            data.Add(one);
        }

        return data;
    }

    [Theory]
    [MemberData(nameof(Cases))]
    public void Lists_what_the_page_would_not_use(string name)
    {
        var one = Read().First(c => c!["name"]!.GetValue<string>() == name)!;
        var path = one["path"]!.GetValue<string>();
        var problems = ThemeRules.Check(With(path, one["value"]?.DeepClone(), one["with"] as JsonObject));
        if (one["refused"]!.GetValue<bool>())
        {
            // A mistake in a list also says which one it is: "pointer.at, number 2: must be…".
            Assert.Equal(one["at"]?.GetValue<string>() ?? path, Assert.Single(problems).Split(':', ',')[0]);
        }
        else
        {
            Assert.Empty(problems);
        }
    }

    [Fact]
    public void Accepts_the_smallest_theme() => Assert.Empty(ThemeRules.Check(Parse(Least)));

    [Fact]
    public void Names_everything_that_is_missing() =>
        Assert.Equal(["name: is missing.", "settings: is missing."], ThemeRules.Check([]));

    [Theory]
    [InlineData("colors")]
    [InlineData("posters.shapes")]
    [InlineData("categories.movies")]
    [InlineData("icons.playy")]
    public void Lists_a_name_that_does_not_exist(string path) =>
        Assert.Equal([$"{path}: is not something a theme can set."], ThemeRules.Check(With(path, "a.svg")));

    [Fact]
    public void Says_what_a_value_must_be() =>
        Assert.Equal(["corners: must be one of round, soft, square."], ThemeRules.Check(With("corners", "pointy")));

    [Fact]
    public void Lists_every_problem_at_once()
    {
        var theme = With("corners", "pointy");
        theme["panels"] = new JsonObject { ["opacity"] = 7.0 };
        theme["extra"] = true;
        Assert.Equal(3, ThemeRules.Check(theme).Count);
    }

    [Theory]
    [InlineData("""{ "shared": { "colours": { "accent": "#ffffff" } }, "films": { "colours": { "ink": "#909090" } } }""", "categories.films.colours.ink")]
    [InlineData("""{ "films": { "colours": { "accent": "#ffffff" }, "background": { "colours": { "ink": "#909090" } } } }""", "categories.films.background.colours.ink")]
    public void Compares_text_with_the_accent_a_category_inherits(string categories, string where) =>
        Assert.StartsWith(where + ":", Assert.Single(ThemeRules.Check(With("categories", JsonNode.Parse(categories)))), StringComparison.Ordinal);

    [Theory]
    [InlineData("\"standard\"", false)]
    [InlineData("\"non-standard\"", true)]
    [InlineData("\"Non-Standard\"", false)]
    [InlineData("\"official\"", false)]
    [InlineData("true", false)]
    [InlineData("null", false)]
    public void Only_the_exact_word_turns_the_checks_off(string type, bool free) =>
        Assert.Equal(free, ThemeRules.Free(With("type", JsonNode.Parse(type))));

    [Fact]
    public void A_theme_without_a_type_is_standard() => Assert.False(ThemeRules.Free(Parse(Least)));

    [Fact]
    public void A_misspelled_type_is_listed() =>
        Assert.Equal(["type: must be one of standard, non-standard."], ThemeRules.Check(With("type", "nonstandard")));

    private static JsonArray Read() => JsonNode.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "cases.json")))!.AsArray();

    private static JsonObject Parse(string text) => JsonNode.Parse(text)!.AsObject();

    private static JsonObject With(string path, JsonNode? value, JsonObject? more = null)
    {
        var theme = Parse(Least);
        foreach (var (key, given) in more ?? [])
        {
            theme[key] = given?.DeepClone();
        }

        var keys = path.Split('.');
        var at = theme;
        foreach (var key in keys[..^1])
        {
            at[key] ??= new JsonObject();
            at = at[key]!.AsObject();
        }

        at[keys[^1]] = value;
        return theme;
    }
}
