using System.Text.Json.Nodes;
using MediaBrowser.Common.Api;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace Jellyfin.Plugin.Lounge;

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

    // An account that does not see Lounge has nothing to set.
    private bool May(Guid id) =>
        Plugin.Instance!.Configuration.UserIds.Contains(id)
        && ((Guid.TryParse(User.FindFirst("Jellyfin-UserId")?.Value, out var me) && me == id) || User.IsInRole("Administrator"));
}
