using System.Text.Json.Nodes;
using MediaBrowser.Common.Api;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace Jellyfin.Plugin.Lounge;

/// <summary>What a device says about itself.</summary>
/// <param name="Accelerated">Whether it has hardware-accelerated WebGL 2.</param>
/// <param name="Renderer">What renders WebGL there.</param>
public sealed record Acceleration(bool Accelerated, string? Renderer);

/// <summary>Each account's theme and options. Everyone can read and change their own, and administrators everyone's.</summary>
[ApiController]
[Route("Lounge/Settings")]
[Authorize]
public class PeopleController(People people) : ControllerBase
{
    /// <summary>Lists the accounts that see Lounge.</summary>
    [HttpGet]
    [Authorize(Policy = Policies.RequiresElevation)]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public ActionResult<object> List()
    {
        Response.Headers.CacheControl = "no-store";
        return new { Plugin.Instance!.Configuration.UserIds };
    }

    [HttpGet("{id}")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public ActionResult<Choices> Get(Guid id)
    {
        Response.Headers.CacheControl = "no-store";
        return May(id) ? people.Read(id) : Forbid();
    }

    [HttpPost("{id}")]
    [RequestSizeLimit(People.Most * 4)]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status413PayloadTooLarge)]
    public ActionResult<Choices> Change(Guid id, [FromBody] JsonObject given)
    {
        if (!May(id))
        {
            return Forbid();
        }

        return people.Change(id, given) is { } now ? now : StatusCode(StatusCodes.Status413PayloadTooLarge);
    }

    /// <summary>Remembers the device that the request comes from as the account's last, and whether it has hardware acceleration.</summary>
    [HttpPost("Device")]
    [RequestSizeLimit(4096)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public ActionResult Connected([FromBody] Acceleration given)
    {
        if (Me is not { } me || !May(me))
        {
            return Forbid();
        }

        people.Connected(me, new Device(given.Accelerated, Short(given.Renderer), Short(Claim("Jellyfin-Device")), Short(Claim("Jellyfin-Client")), DateTime.UtcNow));
        return NoContent();
    }

    private Guid? Me => Guid.TryParse(Claim("Jellyfin-UserId"), out var me) ? me : null;

    private static string Short(string? text) => text is null ? string.Empty : text[..Math.Min(text.Length, 200)];

    private string? Claim(string name) => User.FindFirst(name)?.Value;

    // An account that does not see Lounge has nothing to set.
    private bool May(Guid id) =>
        Plugin.Instance!.Configuration.UserIds.Contains(id) && (Me == id || User.IsInRole("Administrator"));
}
