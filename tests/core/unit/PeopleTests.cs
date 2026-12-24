using System.Text.Json.Nodes;
using Jellyfin.Plugin.Lounge;
using MediaBrowser.Common.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace Lounge.UnitTests.Core;

/// <summary>What is kept for each account.</summary>
public sealed class PeopleTests : IDisposable
{
    private static readonly Guid _ada = Guid.Parse("11111111-1111-1111-1111-111111111111"), _ben = Guid.Parse("22222222-2222-2222-2222-222222222222");

    private readonly string _data = Directory.CreateTempSubdirectory("lounge-tests-").FullName;

    private string Folder => Path.Combine(_data, "lounge-settings");

    private string Ada => Path.Combine(Folder, _ada.ToString("N") + ".json");

    public void Dispose() => Directory.Delete(_data, true);

    private People Start() => new(Fake.Of<IApplicationPaths>(new() { ["get_DataPath"] = _ => _data }), NullLogger<People>.Instance);

    private static JsonObject Json(string text) => JsonNode.Parse(text)!.AsObject();

    [Fact]
    public void Has_nothing_for_a_new_account()
    {
        Assert.Equal(new Choices(0, null), Start().Read(_ada));
        Assert.False(Directory.Exists(Folder));
    }

    [Fact]
    public void Changes_only_what_is_given_and_keeps_it_over_a_restart()
    {
        var people = Start();
        people.Change(_ada, Json("""{ "theme": "default", "clutter": 1 }"""));
        var now = people.Change(_ada, Json("""{ "clutter": 3, "looks": { "default": { "view": "Grid" } } }"""))!;
        Assert.Equal(2, now.Stamp);
        var kept = Start().Read(_ada);
        Assert.Equal(2, kept.Stamp);
        Assert.Equal("""{"theme":"default","clutter":3,"looks":{"default":{"view":"Grid"}}}""", kept.Settings!.ToJsonString());
        Assert.Null(people.Read(_ben).Settings);
    }

    [Fact]
    public void Remembers_the_last_device_beside_the_choices()
    {
        var people = Start();
        var now = new DateTime(2026, 12, 24, 12, 0, 0, DateTimeKind.Utc);
        var desktop = new Device(true, "ANGLE (AMD, AMD Radeon RX 9070 XT)", "Desktop", "Jellyfin Web", now);
        people.Connected(_ada, desktop);
        Assert.Equal(new Choices(0, null, desktop), Start().Read(_ada));
        Assert.Equal(desktop, people.Change(_ada, Json("""{ "view": "Grid" }"""))!.Device);
        var laptop = desktop with { Accelerated = false, Renderer = string.Empty, Name = "Laptop", Seen = now.AddMinutes(1) };
        people.Connected(_ada, laptop);
        var kept = Start().Read(_ada);
        Assert.Equal(laptop, kept.Device);
        Assert.Equal(1, kept.Stamp);
        Assert.Equal("""{"view":"Grid"}""", kept.Settings!.ToJsonString());
        Assert.Null(people.Read(_ben).Device);
    }

    [Fact]
    public void Writes_the_same_device_at_most_once_an_hour()
    {
        var people = Start();
        var first = new Device(true, "GPU", "Desktop", "Jellyfin Web", new DateTime(2026, 12, 24, 12, 0, 0, DateTimeKind.Utc));
        people.Connected(_ada, first);
        people.Connected(_ada, first with { Seen = first.Seen.AddMinutes(59) });
        Assert.Equal(first, people.Read(_ada).Device);
        people.Connected(_ada, first with { Seen = first.Seen.AddMinutes(61) });
        Assert.Equal(first.Seen.AddMinutes(61), people.Read(_ada).Device!.Seen);
    }

    [Fact]
    public void Leaves_out_names_it_does_not_know()
    {
        Assert.Equal("""{"view":"List"}""", Start().Change(_ada, Json("""{ "view": "List", "Theme": "x", "password": "x", "stamp": 9 }"""))!.Settings!.ToJsonString());
    }

    [Fact]
    public void Refuses_more_than_it_can_keep_and_still_has_the_rest()
    {
        var people = Start();
        people.Change(_ada, Json("""{ "view": "List" }"""));
        Assert.Null(people.Change(_ada, new JsonObject { ["looks"] = new string('x', People.Most) }));
        Assert.Equal(1, people.Read(_ada).Stamp);
        Assert.Equal("""{"view":"List"}""", people.Read(_ada).Settings!.ToJsonString());
    }

    [Theory]
    [InlineData("")]
    [InlineData("{ half a fi")]
    [InlineData("[]")]
    [InlineData("""{ "stamp": 4 }""")]
    [InlineData("""{ "stamp": "four", "settings": {} }""")]
    public void Starts_again_from_a_file_it_cannot_read(string text)
    {
        Directory.CreateDirectory(Folder);
        File.WriteAllText(Ada, text);
        var people = Start();
        Assert.Null(people.Read(_ada).Settings);
        Assert.Equal(1, people.Change(_ada, Json("""{ "view": "List" }"""))!.Stamp);
        Assert.Equal([Ada], Directory.GetFiles(Folder));
    }

    [Fact]
    public void Keeps_every_change_when_several_come_at_once()
    {
        var people = Start();
        Parallel.For(0, 40, n => people.Change(_ada, new JsonObject { ["clutter"] = n % 5 }));
        Assert.Equal(40, people.Read(_ada).Stamp);
    }
}
