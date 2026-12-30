using MediaBrowser.Common.Api;
using MediaBrowser.Controller.Library;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace Jellyfin.Plugin.Lounge.Curator;

/// <summary>For administrators only, as it shows where files are.</summary>
[ApiController]
[Route("Lounge/Curator")]
[Authorize(Policy = Policies.RequiresElevation)]
public class CuratorController(CuratorService curator) : ControllerBase
{
    private Guid? Me => Guid.TryParse(User.FindFirst("Jellyfin-UserId")?.Value, out var id) ? id : null;

    /// <summary>The page names the edition of the findings it has, so that they are only sent again when they have changed.</summary>
    [HttpGet]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public ActionResult<object> Get([FromQuery] bool open, [FromQuery] string? seen)
    {
        if (open)
        {
            curator.StartIfStale();
        }

        Response.Headers.CacheControl = "no-store";
        return curator.State(Me, seen);
    }

    /// <summary>For the number on the button that opens Curator.</summary>
    [HttpGet("New")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public ActionResult<object> New()
    {
        Response.Headers.CacheControl = "no-store";
        return new { Count = curator.New(Me) };
    }

    [HttpGet("Entries")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public ActionResult<IReadOnlyList<Entry>> Entries([FromQuery] string key)
        => curator.Entries(key) is { } entries ? Ok(entries) : NotFound();

    [HttpPost("Check")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public ActionResult Check([FromServices] ILibraryManager library)
    {
        if (library.IsScanRunning)
        {
            return Conflict();
        }

        curator.Start(true);
        return NoContent();
    }

    /// <summary>Has Jellyfin look up what is missing in a finding, or in a whole list.</summary>
    [HttpPost("Fetch")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public ActionResult Fetch([FromQuery] string key) => curator.Fetch(key) ? NoContent() : NotFound();

    /// <summary>Has Jellyfin read the files of a finding again, after they were changed.</summary>
    [HttpPost("Scan")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public ActionResult Scan([FromQuery] string key) => curator.Scan(key) ? NoContent() : NotFound();

    /// <summary>Told after a match was chosen by hand, which Jellyfin itself does not keep.</summary>
    [HttpPost("Picked")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public ActionResult Picked([FromQuery] Guid id)
    {
        curator.Pick(id);
        return NoContent();
    }

    /// <summary>What the options can choose from.</summary>
    [HttpGet("Choices")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public ActionResult<object> Choices() => new { Languages = curator.Languages(), Libraries = curator.Libraries() };

    [HttpPost("Settings")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public ActionResult Settings([FromBody] Choice choice)
    {
        curator.Choose(choice);
        return NoContent();
    }

    /// <summary>Saves the key for a source once the source accepts it. An empty one removes it.</summary>
    [HttpPost("Key")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public async Task<ActionResult<object>> Key([FromBody] SourceKey key, CancellationToken stop)
        => Ok(new { Works = await curator.SetKey(key, stop).ConfigureAwait(false) });

    [HttpPost("Hidden")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public ActionResult Hidden([FromQuery] string key, [FromQuery] bool hidden)
    {
        curator.Hide(key, hidden);
        return NoContent();
    }
}
