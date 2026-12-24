using System.Text.Json;
using Jellyfin.Plugin.Lounge;
using Jellyfin.Plugin.Lounge.Curator;
using MediaBrowser.Common.Configuration;
using MediaBrowser.Model.Serialization;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace Lounge.UnitTests.Curator;

/// <summary>Running the checks, keeping the result and what was hidden, and the sources with their keys.</summary>
[Collection("settings")]
public sealed class CuratorServiceTests : IDisposable
{
    private readonly Library _library = new();
    private readonly string _data = Directory.CreateTempSubdirectory("lounge-tests-").FullName;
    private readonly PluginConfiguration _settings;

    public CuratorServiceTests()
    {
        var xml = Fake.Of<IXmlSerializer>(new() { ["SerializeToFile"] = _ => null, ["DeserializeFromFile"] = _ => _library.Settings });
        _ = new Plugin(Paths, xml);
        _settings = Plugin.Instance!.Configuration;
        (_settings.ShowSources, _settings.FilmSources) = (_library.Settings.ShowSources, _library.Settings.FilmSources);
    }

    private IApplicationPaths Paths => Fake.Of<IApplicationPaths>(new()
    {
        ["get_DataPath"] = _ => _data, ["get_PluginsPath"] = _ => _data, ["get_PluginConfigurationsPath"] = _ => _data
    });

    public void Dispose()
    {
        _library.Dispose();
        Directory.Delete(_data, true);
    }

    private CuratorService Start() => new(_library.Manager, _library.Media, Library.Languages, Paths, _library.Services, NullLoggerFactory.Instance);

    private static JsonElement State(CuratorService curator) => JsonSerializer.SerializeToElement(curator.State());

    private static async Task<List<JsonElement>> Check(CuratorService curator)
    {
        curator.Start(false);
        for (var i = 0; curator.Running; i++)
        {
            Assert.True(i < 200, "The check takes too long.");
            await Task.Delay(50);
        }

        var state = State(curator);
        Assert.Equal(JsonValueKind.Null, state.GetProperty("Error").ValueKind);
        return [.. state.GetProperty("Findings").EnumerateArray()];
    }

    private static string? Text(JsonElement f, string name) => f.GetProperty(name).ValueKind == JsonValueKind.Null ? null : f.GetProperty(name).ToString();

    [Fact]
    public async Task Keeps_the_result_and_what_was_hidden_over_a_restart()
    {
        _library.Film("Cobalt", 2021).ImageInfos = [];
        string key;
        using (var curator = Start())
        {
            Assert.Equal(JsonValueKind.Null, State(curator).GetProperty("At").ValueKind);
            key = Text(Assert.Single(await Check(curator)), "Key")!;
            curator.Hide(key, true);
        }

        using var again = Start();
        var kept = Assert.Single(State(again).GetProperty("Findings").EnumerateArray());
        Assert.True(kept.GetProperty("Hidden").GetBoolean());
        // Also after another check.
        Assert.True(Assert.Single(await Check(again)).GetProperty("Hidden").GetBoolean());
        again.Hide(key, false);
        Assert.False(Assert.Single(State(again).GetProperty("Findings").EnumerateArray()).GetProperty("Hidden").GetBoolean());
    }

    [Fact]
    public async Task Marks_only_what_a_later_check_finds_as_new()
    {
        _library.Film("Cobalt", 2021).ImageInfos = [];
        using var curator = Start();
        Assert.Null(Text(Assert.Single(await Check(curator)), "Since"));
        _library.Film("Moss", 2022).ImageInfos = [];
        var found = await Check(curator);
        Assert.Null(Text(found.Single(f => Text(f, "Title") == "Cobalt"), "Since"));
        Assert.NotNull(Text(found.Single(f => Text(f, "Title") == "Moss"), "Since"));
    }

    [Fact]
    public async Task Does_not_call_it_new_when_only_the_sources_were_changed()
    {
        var show = _library.Show("Slate", 6);
        _library.Fill(show, (1, 2));
        var mine = _settings.ShowSources;
        _settings.ShowSources = Library.Only(SourceChoice.ForShows);
        using var curator = Start();
        Assert.Empty(await Check(curator));
        curator.Choose(mine, _settings.FilmSources, false);
        await Task.Delay(50);
        Assert.Null(Text(Assert.Single(await Check(curator)), "Since"));
    }

    [Fact]
    public async Task Sends_the_files_only_when_asked()
    {
        _library.Film("Cobalt", 2021).ImageInfos = [];
        using var curator = Start();
        var f = Assert.Single(await Check(curator));
        Assert.Equal(1, f.GetProperty("Entries").GetInt32());
        Assert.Equal("Cobalt (2021).mkv", Assert.Single(curator.Entries(Text(f, "Key")!)!).Name);
        Assert.Null(curator.Entries("nothing"));
    }

    [Fact]
    public async Task Never_sends_a_key_back()
    {
        _library.Internet.On("api.trakt.tv", "{}");
        using var curator = Start();
        Assert.True(await curator.SetKey(new() { Name = "Trakt", First = " secret-one " }, default));
        Assert.Equal("secret-one", Assert.Single(_settings.SourceKeys).First);
        var state = State(curator);
        Assert.DoesNotContain("secret-one", state.GetRawText(), StringComparison.Ordinal);
        var trakt = state.GetProperty("Sources").GetProperty("Shows").EnumerateArray().Single(s => Text(s, "Name") == "Trakt");
        Assert.True(trakt.GetProperty("HasKey").GetBoolean());

        Assert.True(await curator.SetKey(new() { Name = "Trakt" }, default));
        Assert.Empty(_settings.SourceKeys);
    }

    [Theory]
    [InlineData("Trakt")]
    [InlineData("Nonsense")]
    public async Task Does_not_keep_a_key_that_is_refused(string source)
    {
        _library.Internet.On("api.trakt.tv", "{}", System.Net.HttpStatusCode.Forbidden);
        using var curator = Start();
        Assert.False(await curator.SetKey(new() { Name = source, First = "wrong" }, default));
        Assert.Empty(_settings.SourceKeys);
    }

    [Fact]
    public void Starts_again_when_what_was_kept_cannot_be_read()
    {
        Directory.CreateDirectory(Path.Combine(_data, "lounge-curator"));
        foreach (var name in new[] { "report.json", "hidden.json" })
        {
            File.WriteAllText(Path.Combine(_data, "lounge-curator", name), "{ broken");
        }

        using var curator = Start();
        Assert.Empty(State(curator).GetProperty("Findings").EnumerateArray());
    }
}
