using System.Net;
using System.Text.Json;
using Jellyfin.Plugin.Lounge;
using Jellyfin.Plugin.Lounge.Daily;
using MediaBrowser.Common.Configuration;
using MediaBrowser.Controller.MediaEncoding;
using MediaBrowser.Model.Serialization;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace Lounge.UnitTests.Daily;

/// <summary>Choosing one for each day, keeping it, and what happens when a source does not answer. ffmpeg is a small script here; the container tests use the real one.</summary>
[Collection("settings")]
public sealed class DailyServiceTests : IDisposable
{
    private const string Commons = "https://commons.wikimedia.org/", Pexels = "https://api.pexels.com/";

    private readonly FakeInternet _internet = new();
    private readonly string _data = Directory.CreateTempSubdirectory("lounge-tests-").FullName;
    private readonly PluginConfiguration _settings = new();
    private readonly string _ffmpeg;

    public DailyServiceTests()
    {
        _ = new Plugin(Paths, Fake.Of<IXmlSerializer>(new() { ["SerializeToFile"] = _ => null, ["DeserializeFromFile"] = _ => _settings }));
        _ffmpeg = Path.Combine(_data, "ffmpeg.sh");
        Ffmpeg("for to; do :; done; echo \"$@\" >> \"$0.log\"; echo made > \"$to\"");
        _internet.On(Commons, Pictures(1, 2, 3)).On("https://files/", "a file");
    }

    private IApplicationPaths Paths => Fake.Of<IApplicationPaths>(new()
    {
        ["get_DataPath"] = _ => _data, ["get_PluginsPath"] = _ => _data, ["get_PluginConfigurationsPath"] = _ => _data
    });

    private string Folder => Path.Combine(_data, "lounge-daily");

    public void Dispose() => Directory.Delete(_data, true);

    private void Ffmpeg(string script)
    {
        File.WriteAllText(_ffmpeg, "#!/bin/sh\n" + script + "\n");
        if (OperatingSystem.IsWindows())
        {
            throw new PlatformNotSupportedException("These tests need a shell. Without the .NET SDK on this computer, run.sh uses Docker.");
        }

        File.SetUnixFileMode(_ffmpeg, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
    }

    private static string Pictures(params int[] ids) => JsonSerializer.Serialize(new
    {
        query = new
        {
            pages = ids.Select(id => new { pageid = id, title = $"File:Picture {id}.jpg", imageinfo = new[] { new { width = 4000, height = 2600, mime = "image/jpeg", url = $"https://files/{id}", descriptionurl = "https://page", extmetadata = new { LicenseShortName = new { value = "CC0" } } } } })
        }
    });

    private DailyService Start() => new(_internet, Fake.Of<IMediaEncoder>(new() { ["get_EncoderPath"] = _ => _ffmpeg }), Paths, NullLogger<DailyService>.Instance);

    private static JsonElement Now(DailyService daily, string? themes, int skip = 0) => JsonSerializer.SerializeToElement(daily.Today(themes, skip));

    /// <summary>Asks as the page does, until there is an answer.</summary>
    private static async Task<JsonElement> Wait(DailyService daily, string? themes, int skip = 0)
    {
        for (var i = 0; i < 400; i++)
        {
            var now = Now(daily, themes, skip);
            if (now.GetProperty("Ready").GetBoolean() || now.GetProperty("Error").ValueKind == JsonValueKind.String)
            {
                return now;
            }

            await Task.Delay(25);
        }

        throw new TimeoutException("There was no picture.");
    }

    private static string Of(JsonElement now, string name) => now.GetProperty("Item").GetProperty(name).GetString()!;

    private int Searches(string site) => _internet.Asked.Count(a => a.Url.StartsWith(site, StringComparison.Ordinal));

    [Fact]
    public async Task Fetches_once_and_then_answers_at_once()
    {
        using var daily = Start();
        var first = Now(daily, "jellyfish");
        Assert.False(first.GetProperty("Ready").GetBoolean());
        Assert.Equal(JsonValueKind.Null, first.GetProperty("Item").ValueKind);
        var ready = await Wait(daily, "jellyfish");
        Assert.StartsWith("Picture ", Of(ready, "Title"), StringComparison.Ordinal);
        Assert.Equal(DateTime.Now.ToString("yyyy-MM-dd"), ready.GetProperty("Day").GetString());
        var asked = _internet.Asked.Count;
        Assert.Equal(Of(ready, "File"), Of(Now(daily, "jellyfish"), "File"));
        Assert.Equal(asked, _internet.Asked.Count);
    }

    [Fact]
    public async Task Keeps_it_over_a_restart()
    {
        string file;
        using (var daily = Start())
        {
            file = Of(await Wait(daily, "jellyfish"), "File");
        }

        using var again = Start();
        var now = Now(again, "jellyfish");
        Assert.True(now.GetProperty("Ready").GetBoolean());
        Assert.Equal(file, Of(now, "File"));
        Assert.Equal(Path.Combine(Folder, file), again.Find(file));
    }

    [Fact]
    public async Task Shows_another_without_repeating_and_searches_once()
    {
        using var daily = Start();
        var shown = new List<string>();
        for (var skip = 0; skip < 3; skip++)
        {
            shown.Add(Of(await Wait(daily, "jellyfish", skip), "Title"));
        }

        Assert.Equal(3, shown.Distinct().Count());
        Assert.Equal(1, Searches(Commons));
        // Once all were shown, they start again.
        Assert.Contains(Of(await Wait(daily, "jellyfish", 3), "Title"), shown);
        // The first is still the same.
        Assert.Equal(shown[0], Of(Now(daily, "jellyfish"), "Title"));
    }

    [Fact]
    public async Task Shows_the_last_one_while_the_next_is_fetched()
    {
        using var daily = Start();
        var first = Of(await Wait(daily, "jellyfish"), "Title");
        var next = Now(daily, "jellyfish", 1);
        Assert.False(next.GetProperty("Ready").GetBoolean());
        Assert.Equal(first, Of(next, "Title"));
        await Wait(daily, "jellyfish", 1);
    }

    [Fact]
    public async Task Takes_only_the_chosen_subjects()
    {
        using var daily = Start();
        for (var skip = 0; skip < 4; skip++)
        {
            await Wait(daily, "wild,coast", skip);
        }

        var words = DailySources.Themes.Where(t => t.Key is "wild" or "coast").SelectMany(t => t.Commons).Select(w => Uri.EscapeDataString("Category:Featured pictures of " + w)).ToList();
        Assert.All(_internet.Asked.Where(a => a.Url.StartsWith(Commons, StringComparison.Ordinal)), a => Assert.Contains(words, w => a.Url.EndsWith(w, StringComparison.Ordinal)));
        // Both take turns.
        Assert.True(Searches(Commons) >= 2);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("nonsense")]
    public async Task Takes_every_subject_if_none_is_chosen(string? themes)
    {
        using var daily = Start();
        _internet.On("https://images-api.nasa.gov/", "{}");
        var now = await Wait(daily, themes);
        Assert.True(now.GetProperty("Ready").GetBoolean());
        Assert.Equal(DailySources.Themes.Select(t => t.Key), now.GetProperty("Themes").EnumerateArray().Select(t => t.GetProperty("Key").GetString()));
        // The same as choosing all of them, so it is not fetched twice.
        Assert.True(Now(daily, string.Join(',', DailySources.Themes.Reverse().Select(t => t.Key))).GetProperty("Ready").GetBoolean());
    }

    [Fact]
    public async Task Says_when_a_source_does_not_answer_and_waits_before_it_asks_again()
    {
        _internet.On(Commons, "no", HttpStatusCode.InternalServerError);
        using var daily = Start();
        var now = await Wait(daily, "jellyfish");
        Assert.Equal("Wikimedia Commons could not be reached.", now.GetProperty("Error").GetString());
        var asked = _internet.Asked.Count;
        Assert.Equal("Wikimedia Commons could not be reached.", Now(daily, "jellyfish").GetProperty("Error").GetString());
        await Task.Delay(100);
        Assert.Equal(asked, _internet.Asked.Count);
    }

    [Fact]
    public async Task Says_when_nothing_was_found()
    {
        _internet.On(Commons, "{}");
        using var daily = Start();
        Assert.Equal("Nothing was found.", (await Wait(daily, "jellyfish")).GetProperty("Error").GetString());
    }

    [Fact]
    public async Task Goes_on_to_another_source_when_one_does_not_answer()
    {
        _internet.On("https://images-api.nasa.gov/", "no", HttpStatusCode.InternalServerError);
        using var daily = Start();
        // Two in a row, so that NASA has its turn first in one of them.
        for (var skip = 0; skip < 2; skip++)
        {
            Assert.Equal("Wikimedia Commons", Of(await Wait(daily, "space", skip), "Source"));
        }
    }

    [Fact]
    public async Task Leaves_nothing_behind_when_ffmpeg_fails()
    {
        Ffmpeg("echo broken >&2; exit 1");
        using var daily = Start();
        Assert.Equal(JsonValueKind.String, (await Wait(daily, "jellyfish")).GetProperty("Error").ValueKind);
        Assert.All(Directory.EnumerateFiles(Folder), f => Assert.EndsWith(".json", f, StringComparison.Ordinal));
    }

    [Fact]
    public async Task Uses_Pexels_only_with_a_key_and_makes_its_videos_smaller()
    {
        _internet.On(Pexels, """{ "videos": [{ "id": 9, "duration": 30, "url": "https://www.pexels.com/video/a-calm-sea-9/", "user": { "name": "Ada" }, "video_files": [{ "link": "https://files/9", "file_type": "video/mp4", "width": 1920, "height": 1080 }] }] }""");
        using var daily = Start();
        Assert.False((await Wait(daily, "jellyfish")).GetProperty("HasKey").GetBoolean());
        Assert.Equal(0, Searches(Pexels));

        _settings.PexelsKey = " a key ";
        // Pexels and Commons take turns, so one of two comes from each.
        var both = new[] { await Wait(daily, "jellyfish", 1), await Wait(daily, "jellyfish", 2) };
        Assert.All(both, b => Assert.True(b.GetProperty("HasKey").GetBoolean()));
        var film = Assert.Single(both, b => Of(b, "Source") == "Pexels");
        Assert.True(film.GetProperty("Item").GetProperty("Video").GetBoolean());
        Assert.EndsWith(".webm", Of(film, "File"), StringComparison.Ordinal);
        Assert.EndsWith(".jpg", Of(film, "Still"), StringComparison.Ordinal);
        Assert.Equal("a key", _internet.Asked.First(a => a.Url.StartsWith(Pexels, StringComparison.Ordinal)).Request.Headers.GetValues("Authorization").Single());
        // 20 seconds of it, of which the last 1.5 fade into the first.
        Assert.Contains("end=20,", await File.ReadAllTextAsync(_ffmpeg + ".log"), StringComparison.Ordinal);
        Assert.Contains("offset=17", await File.ReadAllTextAsync(_ffmpeg + ".log"), StringComparison.Ordinal);
        Assert.DoesNotContain("a key", JsonSerializer.Serialize(both), StringComparison.Ordinal);
    }

    [Fact]
    public async Task Says_when_the_key_is_not_accepted_until_there_is_another()
    {
        _internet.On(Pexels, "{}", HttpStatusCode.Unauthorized);
        _settings.PexelsKey = "wrong";
        using var daily = Start();
        // A picture comes from elsewhere meanwhile.
        var both = new[] { await Wait(daily, "jellyfish"), await Wait(daily, "jellyfish", 1) };
        Assert.All(both, b => Assert.Equal("Wikimedia Commons", Of(b, "Source")));
        Assert.True(Now(daily, "jellyfish").GetProperty("KeyRefused").GetBoolean());
        _settings.PexelsKey = "another";
        Assert.False(Now(daily, "jellyfish").GetProperty("KeyRefused").GetBoolean());
        _settings.PexelsKey = string.Empty;
        Assert.False(Now(daily, "jellyfish").GetProperty("KeyRefused").GetBoolean());
    }

    [Fact]
    public async Task Sends_only_its_own_pictures()
    {
        using var daily = Start();
        var now = await Wait(daily, "jellyfish");
        Assert.NotNull(daily.Find(Of(now, "File")));
        Assert.NotNull(daily.Find(Of(now, "Still")));
        foreach (var name in (string[])["ready.json", "seen.json", "../ffmpeg.sh", "..", "", "no.jpg", Of(now, "File").ToUpperInvariant()])
        {
            Assert.Null(daily.Find(name));
        }
    }

    [Fact]
    public async Task Fetches_it_again_if_its_file_is_gone()
    {
        using var daily = Start();
        File.Delete(daily.Find(Of(await Wait(daily, "jellyfish"), "File"))!);
        Assert.False(Now(daily, "jellyfish").GetProperty("Ready").GetBoolean());
        Assert.NotNull(daily.Find(Of(await Wait(daily, "jellyfish"), "File")));
    }

    [Fact]
    public async Task Keeps_the_last_24_and_removes_the_files_of_older_ones()
    {
        _internet.On(Commons, Pictures([.. Enumerable.Range(1, 40)]));
        using var daily = Start();
        for (var skip = 0; skip < 27; skip++)
        {
            await Wait(daily, "jellyfish", skip);
        }

        Assert.Equal(24, Directory.EnumerateFiles(Folder, "*.jpg").Count());
        Assert.Empty(Directory.EnumerateFiles(Folder, "*.part"));
        Assert.True(Now(daily, "jellyfish", 26).GetProperty("Ready").GetBoolean());
    }

    [Fact]
    public async Task Starts_again_from_files_it_cannot_read()
    {
        Directory.CreateDirectory(Folder);
        await File.WriteAllTextAsync(Path.Combine(Folder, "ready.json"), "{ not json");
        await File.WriteAllTextAsync(Path.Combine(Folder, "seen.json"), "[1");
        using var daily = Start();
        Assert.True((await Wait(daily, "jellyfish")).GetProperty("Ready").GetBoolean());
    }
}
