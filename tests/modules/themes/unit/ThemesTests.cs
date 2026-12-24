using System.Reflection;
using Jellyfin.Plugin.Lounge;
using MediaBrowser.Common.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;
using Finder = Jellyfin.Plugin.Lounge.Themes;

namespace Lounge.UnitTests.Themes;

/// <summary>Finding themes on the disk and sending their files. Each test has a data folder of its own.</summary>
public sealed class ThemesTests : IDisposable
{
    private const string Least = """{ "name": "A", "settings": { "background": "theme", "sounds": "Normal" } }""";
    private readonly string _data = Directory.CreateTempSubdirectory("lounge-tests-").FullName;
    private readonly Finder _themes;

    public ThemesTests() => _themes = new Finder(Paths.In(_data), NullLogger<Finder>.Instance);

    public void Dispose() => Directory.Delete(_data, true);

    [Fact]
    public void Installs_the_official_themes_without_a_problem()
    {
        var all = _themes.All();
        Assert.Equal(["accessible", "aquarium", "deep-space", "default"], all.Select(t => t.Id));
        Assert.All(all, t => Assert.Empty(t.Problems));
        Assert.All(all, t => Assert.True(t.Official));
        Assert.All(all, t => Assert.Equal("standard", t.Theme!["type"]!.GetValue<string>()));
        Assert.Contains(Finder.First, all.Select(t => t.Id));
    }

    [Fact]
    public void Makes_the_folder_with_a_starter_that_has_no_problem()
    {
        _themes.All();
        var starter = Path.Combine(_themes.Folder, "_starter", "theme.json");
        Assert.True(File.Exists(starter));
        Add("from-starter", File.ReadAllText(starter));
        Assert.Empty(_themes.Read("from-starter")!.Problems);
    }

    [Fact]
    public void Never_writes_in_a_folder_that_is_already_there()
    {
        Directory.CreateDirectory(_themes.Folder);
        _themes.All();
        Assert.Empty(Directory.EnumerateFileSystemEntries(_themes.Folder));
    }

    [Theory]
    [InlineData("_mine")]
    [InlineData(".mine")]
    public void Does_not_list_hidden_folders(string id)
    {
        Add(id, Least);
        Assert.DoesNotContain(id, _themes.All().Select(t => t.Id));
        Assert.Null(_themes.Read(id));
    }

    [Fact]
    public void Does_not_list_a_folder_without_a_theme()
    {
        Directory.CreateDirectory(Path.Combine(_themes.Folder, "empty"));
        Assert.DoesNotContain("empty", _themes.All().Select(t => t.Id));
    }

    [Fact]
    public void A_servers_own_theme_replaces_one_of_the_same_name()
    {
        Add("default", Least);
        var one = Assert.Single(_themes.All(), t => t.Id == "default");
        Assert.False(one.Official);
        Assert.Equal("A", one.Theme!["name"]!.GetValue<string>());
    }

    [Theory]
    [InlineData("""{ "type": "official", "name": "A", "settings": { "background": "theme", "sounds": "Normal" } }""")]
    [InlineData("""{ "Official": true, "name": "A", "settings": { "background": "theme", "sounds": "Normal" } }""")]
    public void A_theme_cannot_call_itself_official(string theme)
    {
        Add("mine", theme);
        var mine = _themes.Read("mine")!;
        Assert.False(mine.Official);
        Assert.Single(mine.Problems);
    }

    [Fact]
    public void A_folder_named_official_changes_nothing()
    {
        Add("official", Least);
        Assert.False(_themes.Read("official")!.Official);
    }

    [Fact]
    public void Says_on_which_line_the_mistake_is()
    {
        Add("broken", "{\n  \"name\": \"A\"\n  \"about\": \"B\"\n}");
        var broken = _themes.Read("broken")!;
        Assert.Null(broken.Theme);
        Assert.Contains("line 3", Assert.Single(broken.Problems), StringComparison.Ordinal);
    }

    [Fact]
    public void A_broken_theme_does_not_hide_the_others()
    {
        Add("broken", "nonsense");
        Assert.Equal(5, _themes.All().Count);
    }

    [Fact]
    public void Allows_notes_and_a_comma_after_the_last_value()
    {
        Add("notes", "{ // a note\n \"name\": \"A\", \"settings\": { \"background\": \"theme\", \"sounds\": \"Normal\", }, }");
        Assert.Empty(_themes.Read("notes")!.Problems);
    }

    [Fact]
    public void Refuses_a_list_in_place_of_a_theme()
    {
        Add("list", "[]");
        Assert.Null(_themes.Read("list")!.Theme);
    }

    [Fact]
    public void Lists_a_missing_file_and_one_with_other_capitals()
    {
        Add("files", Least.Replace("\"name\"", "\"preview\": \"A.png\", \"posters\": { \"frame\": \"b.png\" }, \"name\"", StringComparison.Ordinal), "a.png");
        var problems = _themes.Read("files")!.Problems;
        Assert.Equal(2, problems.Count);
        Assert.Contains("preview: there is no file A.png", problems[0], StringComparison.Ordinal);
        Assert.Contains("posters.frame: there is no file b.png", problems[1], StringComparison.Ordinal);
    }

    [Fact]
    public void Does_not_check_a_non_standard_theme()
    {
        Add("free", """{ "type": "non-standard", "style": "gone.css", "corners": "pointy", "made-up": 1 }""");
        Assert.Empty(_themes.Read("free")!.Problems);
    }

    [Fact]
    public void Still_says_when_a_non_standard_theme_cannot_be_read()
    {
        Add("free", """{ "type": "non-standard", """);
        Assert.Single(_themes.Read("free")!.Problems);
    }

    [Fact]
    public void The_version_changes_when_a_file_does()
    {
        Add("a", Least, "icons/a.svg");
        var before = _themes.Read("a")!.Version;
        Assert.Equal(before, _themes.Read("a")!.Version);
        File.WriteAllText(Path.Combine(_themes.Folder, "a", "icons", "a.svg"), "changed");
        Assert.NotEqual(before, _themes.Read("a")!.Version);
    }

    [Theory]
    [InlineData("a.svg", "image/svg+xml")]
    [InlineData("in/a.WEBM", "video/webm")]
    [InlineData("a.css", "text/css")]
    public void Sends_the_files_of_a_theme(string name, string type)
    {
        Add("a", Least, name);
        Assert.Equal(type, _themes.Asset("a", name)!.Value.Type);
    }

    [Theory]
    [InlineData("../secret.svg")]
    [InlineData("in/../../secret.svg")]
    [InlineData("..\\secret.svg")]
    [InlineData("/etc/passwd")]
    [InlineData("a.svg\0")]
    [InlineData("")]
    [InlineData("theme.json")]
    [InlineData("a.html")]
    [InlineData("a.js")]
    [InlineData("link.svg")]
    public void Sends_nothing_else(string name)
    {
        Add("a", Least, "a.svg", "a.html", "a.js");
        var secret = Path.Combine(_themes.Folder, "secret.svg");
        File.WriteAllText(secret, "secret");
        File.CreateSymbolicLink(Path.Combine(_themes.Folder, "a", "link.svg"), secret);
        Assert.Null(_themes.Asset("a", name));
    }

    [Theory]
    [InlineData("..")]
    [InlineData("../lounge-themes/a")]
    [InlineData("A")]
    public void Finds_a_theme_only_by_its_exact_name(string id)
    {
        Add("a", Least, "a.svg");
        Assert.Null(_themes.Read(id));
        Assert.Null(_themes.Asset(id, "a.svg"));
    }

    private void Add(string id, string theme, params string[] files)
    {
        var folder = Directory.CreateDirectory(Path.Combine(_themes.Folder, id)).FullName;
        File.WriteAllText(Path.Combine(folder, "theme.json"), theme);
        foreach (var path in files.Select(f => Path.Combine(folder, f)))
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            File.WriteAllText(path, "a");
        }
    }

    // Jellyfin's list of folders, of which themes only need one.
    public class Paths : DispatchProxy
    {
        private string _folder = string.Empty;

        public static IApplicationPaths In(string folder)
        {
            var paths = Create<IApplicationPaths, Paths>();
            ((Paths)(object)paths)._folder = folder;
            return paths;
        }

        protected override object? Invoke(MethodInfo? targetMethod, object?[]? args) =>
            targetMethod!.Name == "get_DataPath" ? _folder : throw new NotSupportedException(targetMethod.Name);
    }
}
