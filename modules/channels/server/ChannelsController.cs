using Jellyfin.Data;
using Jellyfin.Database.Implementations.Entities;
using Jellyfin.Database.Implementations.Enums;
using MediaBrowser.Controller.Entities;
using MediaBrowser.Controller.Library;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Mvc;

namespace Jellyfin.Plugin.Lounge.Channels;

/// <summary>The program guide, and joining a channel. Everyone sees the same schedule, without the titles that are kept from them.</summary>
[ApiController]
[Route("Lounge/Channels")]
[Authorize]
public class ChannelsController(ChannelsService channels, Tuned tuned, Preview preview, IUserManager users, ILibraryManager library) : ControllerBase
{
    /// <summary>Gets what is on. The offset is how far the clock of the page is ahead of UTC, in minutes.</summary>
    [HttpGet]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<ActionResult<object>> Get([FromQuery] int offset, CancellationToken stop)
    {
        Response.Headers.CacheControl = "no-store";
        return Me is { } me ? Ok(await channels.Guide(me, Math.Clamp(offset, -840, 840), stop).ConfigureAwait(false)) : Forbid();
    }

    /// <summary>Says what to play to join a channel now, and keeps it out of what this account has watched.</summary>
    [HttpPost("{key}/Join")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<Joining>> Join(string key, CancellationToken stop)
    {
        if (Me is not { } me || Device is not { } device)
        {
            return Forbid();
        }

        if (await channels.Join(key, me, stop).ConfigureAwait(false) is not { } joining)
        {
            return NotFound();
        }

        tuned.Begin(me, device, joining.Ids.Distinct().Select(id => library.GetItemById(id)).OfType<BaseItem>());
        return joining;
    }

    /// <summary>What this device plays next is chosen from the library, so it counts as watched again.</summary>
    [HttpPost("Leave")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public ActionResult Leave()
    {
        if (Me is { } me && Device is { } device)
        {
            tuned.End(me.Id, device);
        }

        return NoContent();
    }

    /// <summary>A silent picture of a program that is in the guide, from a point in it, in Jellyfin's ticks.</summary>
    [HttpGet("Preview/{item:guid}")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status503ServiceUnavailable)]
    public async Task<ActionResult> Watch(Guid item, [FromQuery] long at, CancellationToken stop)
    {
        if (Me is not { } me || !me.HasPermission(PermissionKind.EnableMediaPlayback) || !me.HasPermission(PermissionKind.EnableVideoPlaybackTranscoding))
        {
            return Forbid();
        }

        if (!channels.Airs(item) || library.GetItemById(item) is not Video video || !video.IsVisibleStandalone(me))
        {
            return NotFound();
        }

        var from = TimeSpan.FromTicks(Math.Clamp(at, 0, Math.Max(0, video.RunTimeTicks ?? 0)));
        if (preview.Start(video, from) is not { } run)
        {
            return StatusCode(StatusCodes.Status503ServiceUnavailable);
        }

        try
        {
            Response.ContentType = "video/webm";
            Response.Headers.CacheControl = "no-store";
            HttpContext.Features.Get<IHttpResponseBodyFeature>()?.DisableBuffering();
            await run.StandardOutput.BaseStream.CopyToAsync(Response.Body, 16384, stop).ConfigureAwait(false);
        }
        catch (Exception e) when (e is OperationCanceledException or IOException)
        {
            // Something else was chosen.
        }
        finally
        {
            preview.Stop(run);
        }

        return new EmptyResult();
    }

    private User? Me => Guid.TryParse(User.FindFirst("Jellyfin-UserId")?.Value, out var id) ? users.GetUserById(id) : null;

    private string? Device => User.FindFirst("Jellyfin-DeviceId")?.Value;
}
