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
    [HttpGet]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public ActionResult<object> Get([FromQuery] bool open)
    {
        if (open)
        {
            curator.StartIfStale();
        }

        Response.Headers.CacheControl = "no-store";
        return curator.State();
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

    /// <summary>Each list holds every source by name, first choice first, with "-" in front of the ones not to use.</summary>
    [HttpPost("Sources")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public ActionResult Sources([FromQuery] string shows, [FromQuery] string films, [FromQuery] bool all, [FromServices] ILibraryManager library)
    {
        if (library.IsScanRunning || curator.Running)
        {
            return Conflict();
        }

        curator.Choose(shows, films, all);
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
