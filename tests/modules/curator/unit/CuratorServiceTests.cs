using System.Text.Json;
using Jellyfin.Plugin.Lounge;
using Jellyfin.Plugin.Lounge.Curator;
using MediaBrowser.Common.Configuration;
using MediaBrowser.Controller.Configuration;
using MediaBrowser.Controller.Entities;
using MediaBrowser.Controller.Entities.Audio;
using MediaBrowser.Controller.Library;
using MediaBrowser.Controller.Providers;
using MediaBrowser.Model.Configuration;
using MediaBrowser.Model.Entities;
using MediaBrowser.Model.IO;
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
        (_settings.AudioLanguages, _settings.SubtitleLanguages, _settings.LowResolution, _settings.SourceKeys) = (string.Empty, string.Empty, 720, []);
        _settings.UncheckedLibraries = [];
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

    private CuratorService Start() => new(
        _library.Manager, _library.Media, Library.Languages, Fake.Of<IServerConfigurationManager>(new() { ["get_Configuration"] = _ => new ServerConfiguration { PreferredMetadataLanguage = "en" } }),
        Fake.Of<IUserManager>(new() { ["GetUsers"] = _ => Array.Empty<Jellyfin.Database.Implementations.Entities.User>() }), Providers, Fake.Of<IFileSystem>([]), Paths, _library.Services, NullLoggerFactory.Instance);

    // Says what it was asked to refresh, and then does what is in OnRefresh.
    private readonly List<(BaseItem Item, bool Whole, MetadataRefreshOptions Options)> _refreshed = [];

    private Action<BaseItem> OnRefresh { get; set; } = _ => { };

    private IProviderManager Providers => Fake.Of<IProviderManager>(new()
    {
        ["RefreshSingleItem"] = a =>
        {
            _refreshed.Add(((BaseItem)a[0]!, false, (MetadataRefreshOptions)a[1]!));
            OnRefresh((BaseItem)a[0]!);
            return Task.FromResult(ItemUpdateType.MetadataDownload);
        },
        ["RefreshFullItem"] = a =>
        {
            _refreshed.Add(((BaseItem)a[0]!, true, (MetadataRefreshOptions)a[1]!));
            OnRefresh((BaseItem)a[0]!);
            return Task.CompletedTask;
        }
    });

    private static JsonElement State(CuratorService curator, Guid? me = null, string? seen = null) => JsonSerializer.SerializeToElement(curator.State(me, seen));

    private static async Task<List<JsonElement>> Check(CuratorService curator, bool isStarted = false)
    {
        if (!isStarted)
        {
            curator.Start(false);
        }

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
    public async Task Remembers_a_match_that_was_chosen_by_hand()
    {
        var film = _library.Film("Cobalt", 2021, "Films/Copper Canyon (2021)/Copper Canyon (2021).mkv");
        film.ProviderIds["TmdbCollection"] = "5";
        using (var curator = Start())
        {
            Assert.Equal("name", Text(Assert.Single(await Check(curator)), "Group"));
            curator.Pick(film.Id);
            Assert.Empty(await Check(curator));
        }

        // Another film of the same collection is another match.
        using var again = Start();
        Assert.Empty(await Check(again));
        film.ProviderIds["Tmdb"] = _library.Film("Moss").ProviderIds["Tmdb"];
        Assert.Contains(await Check(again), f => Text(f, "Title") == "Cobalt" && Text(f, "Group") is "name" or "differ");
    }

    [Fact]
    public async Task Has_the_details_of_a_whole_list_looked_up_and_checks_again()
    {
        foreach (var name in new[] { "Cobalt", "Moss", "Umber" })
        {
            _library.Film(name).Overview = null;
        }

        using var curator = Start();
        var umber = (await Check(curator)).Single(f => Text(f, "Title") == "Umber");
        Assert.True(umber.GetProperty("Fetches").GetBoolean());
        // What was hidden by itself is left alone.
        curator.Hide(Text(umber, "Key")!, true);
        OnRefresh = i => i.Overview = "Found.";
        Assert.True(curator.Fetch("group:details-about"));
        Assert.Equal("Umber", Text(Assert.Single(await Check(curator, true)), "Title"));
        Assert.Equal(["Cobalt", "Moss"], _refreshed.Select(r => r.Item.Name));
        Assert.All(_refreshed, r => Assert.Equal((false, MetadataRefreshMode.FullRefresh, false), (r.Whole, r.Options.MetadataRefreshMode, r.Options.ReplaceAllMetadata)));
    }

    [Fact]
    public async Task Remembers_what_was_looked_up_in_vain()
    {
        _library.Film("Cobalt").Overview = null;
        string key;
        using (var curator = Start())
        {
            var f = Assert.Single(await Check(curator));
            Assert.Null(Text(f, "Tried"));
            curator.Fetch(key = Text(f, "Key")!);
            Assert.NotNull(Text(Assert.Single(await Check(curator, true)), "Tried"));
        }

        using var again = Start();
        Assert.NotNull(Text(Assert.Single(await Check(again)), "Tried"));

        // Not where there is more to look up since.
        var show = _library.Show("Slate", 2);
        _library.Fill(show);
        _library.Episodes(show).First().Overview = null;
        key = Text((await Check(again)).Single(f => Text(f, "Title") == "Slate"), "Key")!;
        again.Fetch(key);
        await Check(again, true);
        _library.Episodes(show).Last().Overview = null;
        Assert.Null(Text((await Check(again)).Single(f => Text(f, "Title") == "Slate"), "Tried"));
    }

    [Fact]
    public async Task Goes_on_when_one_title_cannot_be_refreshed()
    {
        _library.Film("Cobalt").ImageInfos = [];
        _library.Film("Moss").ImageInfos = [];
        using var curator = Start();
        await Check(curator);
        OnRefresh = i => i.ImageInfos = i.Name == "Cobalt" ? throw new HttpRequestException("Down") : _library.Films.First().ImageInfos.Append(new ItemImageInfo { Type = ImageType.Primary, Path = "a.jpg", Width = 2, Height = 3 }).ToArray();
        curator.Fetch("group:artwork-none");
        Assert.Equal("Cobalt", Text(Assert.Single(await Check(curator, true)), "Title"));
    }

    [Fact]
    public async Task Replaces_only_a_file_name_shown_as_the_title_and_a_frame_shown_as_the_poster()
    {
        var show = _library.Show("Slate", 2);
        _library.Fill(show);
        var named = _library.Episodes(show).First();
        named.Name = Path.GetFileNameWithoutExtension(named.Path);
        var film = _library.Film("Cobalt");
        film.ImageInfos = [new ItemImageInfo { Type = ImageType.Primary, Path = "frame.jpg", Width = 300, Height = 200 }];
        using var curator = Start();
        foreach (var f in await Check(curator))
        {
            curator.Fetch(Text(f, "Key")!);
        }

        await Check(curator, true);
        var (poster, title) = (_refreshed.Single(r => r.Item == film).Options, _refreshed.Single(r => r.Item == named).Options);
        Assert.Equal([ImageType.Primary], poster.ReplaceImages);
        Assert.Empty(title.ReplaceImages);
        Assert.True(title.ReplaceAllMetadata);
        Assert.False(poster.ReplaceAllMetadata || poster.ReplaceAllImages || title.ReplaceAllImages);
    }

    [Fact]
    public async Task Has_the_files_of_a_series_read_again_or_else_the_library()
    {
        var show = _library.Show("Slate", 6);
        _library.Fill(show, (1, 2));
        _library.Film("Cobalt").ProviderIds.Clear();
        using var curator = Start();
        var found = await Check(curator);
        Assert.Equal(["library", "files"], found.Select(f => Text(f, "Scans")));
        Assert.All(found, f => Assert.True(curator.Scan(Text(f, "Key")!)));
        await Check(curator, true);
        Assert.Equal([_library.FilmFolder, show], _refreshed.Select(r => r.Item));
        Assert.All(_refreshed, r => Assert.Equal((true, MetadataRefreshMode.Default), (r.Whole, r.Options.MetadataRefreshMode)));
        Assert.False(curator.Scan("nothing"));
        Assert.False(curator.Fetch(Text(found[0], "Key")!));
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
        curator.Choose(new() { Shows = mine, Films = _settings.FilmSources });
        Assert.Null(Text(Assert.Single(await Check(curator, true)), "Since"));
    }

    [Fact]
    public async Task Does_not_call_it_new_when_it_comes_back()
    {
        _library.Film("Cobalt", 2021).ImageInfos = [];
        var moss = _library.Film("Moss", 2022);
        using var curator = Start();
        await Check(curator);
        moss.ImageInfos = [];
        var since = Text((await Check(curator)).Single(f => Text(f, "Title") == "Moss"), "Since");
        Assert.NotNull(since);

        // Such as when a source could not be reached for a while.
        var (poster, bare) = (_library.Film("Amber").ImageInfos, moss.ImageInfos);
        moss.ImageInfos = poster;
        Assert.Single(await Check(curator));
        moss.ImageInfos = bare;
        Assert.Equal(since, Text((await Check(curator)).Single(f => Text(f, "Title") == "Moss"), "Since"));
    }

    [Fact]
    public async Task Tells_each_administrator_what_is_new_since_they_looked()
    {
        var (one, two) = (Guid.NewGuid(), Guid.NewGuid());
        _library.Film("Cobalt", 2021).ImageInfos = [];
        using (var curator = Start())
        {
            await Check(curator);
            State(curator, one);
            State(curator, two);
            _library.Film("Moss", 2022).ImageInfos = [];
            await Check(curator);
            Assert.Equal((1, 1), (curator.New(one), curator.New(two)));
            State(curator, one);
            Assert.Equal((0, 1), (curator.New(one), curator.New(two)));
        }

        // Also after a restart.
        using var again = Start();
        Assert.Equal((0, 1), (again.New(one), again.New(two)));
        again.Hide("group:artwork-none", true);
        Assert.Equal(0, again.New(two));
    }

    [Fact]
    public async Task Hides_a_whole_list_and_what_a_later_check_adds_to_it()
    {
        _library.Film("Cobalt", 2021).ImageInfos = [];
        using var curator = Start();
        await Check(curator);
        curator.Hide("group:artwork-none", true);
        var state = State(curator);
        Assert.Equal(["artwork-none"], state.GetProperty("HiddenGroups").EnumerateArray().Select(g => g.GetString()));
        // Not each one, so that they are as they were when the list is shown again.
        Assert.False(Assert.Single(state.GetProperty("Findings").EnumerateArray()).GetProperty("Hidden").GetBoolean());
        curator.Hide("group:artwork-none", false);
        Assert.Empty(State(curator).GetProperty("HiddenGroups").EnumerateArray());
    }

    [Fact]
    public async Task Keeps_hidden_what_was_hidden_under_an_earlier_key()
    {
        var first = _library.Film("Cobalt", 2021);
        _library.Film("Cobalt", 2021, "Films/Cobalt (2021)/Cobalt (2021) 720p.mkv").ProviderIds["Tmdb"] = first.ProviderIds["Tmdb"];
        using var curator = Start();
        curator.Hide($"duplicates-{first.Id:N}", true);
        Assert.True((await Check(curator)).Single(f => Text(f, "Kind") == "duplicates").GetProperty("Hidden").GetBoolean());
    }

    [Fact]
    public async Task Sends_the_findings_only_when_the_page_does_not_have_them()
    {
        var film = _library.Film("Cobalt", 2021);
        film.ImageInfos = [];
        using var curator = Start();
        await Check(curator);
        var edition = Text(State(curator), "Edition")!;
        Assert.Equal(JsonValueKind.Null, State(curator, null, edition).GetProperty("Findings").ValueKind);
        await Check(curator);
        Assert.Single(State(curator, null, edition).GetProperty("Findings").EnumerateArray());
        edition = Text(State(curator), "Edition")!;
        curator.Hide($"artwork--{film.Id:N}", true);
        Assert.Single(State(curator, null, edition).GetProperty("Findings").EnumerateArray());
    }

    /* when to check */
    [Fact]
    public async Task Checks_once_more_when_it_is_asked_to_during_a_check()
    {
        _library.Film("Amber");
        using var curator = Start();
        var read = 0;
        _library.OnRead = () =>
        {
            // What changed may have been read already.
            if (++read == 1)
            {
                _library.Film("Cobalt", 2021).ImageInfos = [];
                curator.Start(true);
            }
        };
        Assert.Equal("Cobalt", Text(Assert.Single(await Check(curator)), "Title"));
        Assert.Equal(3, read);
    }

    [Fact]
    public async Task Does_not_show_what_it_read_while_the_library_was_being_scanned()
    {
        _library.Film("Cobalt", 2021).ImageInfos = [];
        using var curator = Start();
        await Check(curator);
        var before = Text(State(curator), "At");
        _library.OnRead = () => _library.IsScanning = true;
        await Check(curator);
        Assert.Equal((before, true), (Text(State(curator), "At"), State(curator).GetProperty("Changed").GetBoolean()));

        // The scan starts one itself when it is done.
        curator.StartIfStale();
        Assert.False(curator.Running);
    }

    [Fact]
    public async Task Checks_again_only_for_what_it_looks_at()
    {
        var film = _library.Film("Amber");
        using var curator = Start();
        await Check(curator);
        _library.Change(new Audio());
        curator.StartIfStale();
        Assert.False(curator.Running);
        _library.Change(film);
        Assert.True(State(curator).GetProperty("Changed").GetBoolean());
        curator.StartIfStale();
        Assert.True(curator.Running);
        await Check(curator, true);
    }

    [Fact]
    public async Task Keeps_the_last_result_when_a_check_fails()
    {
        _library.Film("Cobalt", 2021).ImageInfos = [];
        using var curator = Start();
        await Check(curator);
        _library.OnRead = () => throw new InvalidOperationException();
        curator.Start(false);
        while (curator.Running)
        {
            await Task.Delay(20);
        }

        Assert.NotNull(Text(State(curator), "Error"));
        Assert.Single(State(curator).GetProperty("Findings").EnumerateArray());
        _library.OnRead = null;
        curator.StartIfStale();
        Assert.Single(await Check(curator, true));
    }

    [Fact]
    public async Task Replaces_the_result_of_another_version_and_keeps_since_when_each_is_there()
    {
        _library.Film("Cobalt", 2021).ImageInfos = [];
        using (var curator = Start())
        {
            await Check(curator);
            _library.Film("Moss", 2022).ImageInfos = [];
            await Check(curator);
        }

        var file = Path.Combine(_data, "lounge-curator", "report.json");
        File.WriteAllText(file, File.ReadAllText(file).Replace(Report.Current, "1.0", StringComparison.Ordinal));
        using var again = Start();
        Assert.Empty(State(again).GetProperty("Findings").EnumerateArray());
        _library.Film("Pine", 2023).ImageInfos = [];
        var found = await Check(again);
        Assert.NotNull(Text(found.Single(f => Text(f, "Title") == "Moss"), "Since"));
        // The rules may be what is new.
        Assert.Null(Text(found.Single(f => Text(f, "Title") == "Pine"), "Since"));
    }

    /* what to look for */
    [Fact]
    public async Task Looks_for_the_chosen_languages()
    {
        _library.Streams(_library.Film("Cobalt", 2021))[1].Language = "jpn";
        using var curator = Start();
        Assert.Equal("audio", Text(Assert.Single(await Check(curator)), "Kind"));
        curator.Choose(new() { Shows = _settings.ShowSources, Films = _settings.FilmSources, Audio = "en, ja,nonsense", Lines = 1080 });
        Assert.Empty(await Check(curator, true));
        Assert.Equal(("en,ja", string.Empty, 1080), (_settings.AudioLanguages, _settings.SubtitleLanguages, _settings.LowResolution));
        var state = State(curator);
        Assert.Equal(["English", "Japanese"], state.GetProperty("Audio").EnumerateArray().Select(l => l.GetString()));
        Assert.Equal(["ja"], state.GetProperty("Settings").GetProperty("Audio").EnumerateArray().Skip(1).Select(l => Text(l, "Code")));
        // The server's own, as none is chosen.
        Assert.Equal(["en"], state.GetProperty("Settings").GetProperty("Subtitles").EnumerateArray().Select(l => Text(l, "Code")));
    }

    [Fact]
    public async Task Checks_only_the_chosen_libraries()
    {
        _library.Film("Cobalt").ImageInfos = [];
        var show = _library.Show("Slate", 2);
        _library.Fill(show);
        show.ImageInfos = [];
        using var curator = Start();
        Assert.Equal(2, (await Check(curator)).Count);
        Assert.Equal([("Films", true), ("Shows", true)], curator.Libraries().Select(l => (l.Name, l.On)));
        var films = curator.Libraries()[0].Id;
        curator.Choose(new() { Shows = _settings.ShowSources, Films = _settings.FilmSources, Unchecked = [films, "nonsense"] });
        Assert.Equal("Slate", Text(Assert.Single(await Check(curator, true)), "Title"));
        Assert.Equal([films], _settings.UncheckedLibraries);
        Assert.Equal([false, true], curator.Libraries().Select(l => l.On));
    }

    [Fact]
    public async Task Lists_the_languages_in_the_library_before_the_others()
    {
        _library.Streams(_library.Film("Cobalt", 2021))[1].Language = "nob";
        using var curator = Start();
        await Check(curator);
        var l = curator.Languages().ToList();
        Assert.Equal([new Spoken("no", "Norwegian", 1, 0), new Spoken("en", "English", 0, 1)], l.Take(2));
        Assert.Contains(new Spoken("fr", "French", 0, 0), l);
        Assert.Equal(l.Count, l.Select(s => s.Code).Distinct().Count());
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
        var trakt = state.GetProperty("Settings").GetProperty("Shows").EnumerateArray().Single(s => Text(s, "Name") == "Trakt");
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
