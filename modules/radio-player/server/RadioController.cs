using System.Text.Json;
using Jellyfin.Data;
using Jellyfin.Database.Implementations.Entities;
using Jellyfin.Database.Implementations.Enums;
using MediaBrowser.Controller.Library;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging;

namespace Jellyfin.Plugin.Lounge.RadioPlayer;

/// <summary>The stations from the account's own music, and those near a town. Passes on those that an app cannot play by itself.</summary>
[ApiController]
[Route("Lounge/Radio")]
[Authorize]
public class RadioController(RadioService radio, MusicService music, Relay relay, IUserManager users, ILogger<RadioController> logger) : ControllerBase
{
    /// <summary>Towns with this name.</summary>
    [HttpGet("Places")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status502BadGateway)]
    public async Task<ActionResult<object>> Places([FromQuery] string? name, CancellationToken stop)
        => name?.Trim() is { Length: >= 2 and <= 80 } words ? await Try(() => radio.Places(words, stop), stop).ConfigureAwait(false) : BadRequest();

    /// <summary>The stations of a town that <see cref="Places"/> found, and those near it.</summary>
    [HttpGet("Stations")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status502BadGateway)]
    public async Task<ActionResult<object>> Stations([FromQuery] string? name, [FromQuery] string? region, [FromQuery] string? code, [FromQuery] double lat, [FromQuery] double lon, CancellationToken stop)
    {
        if (name?.Trim() is not { Length: >= 1 and <= 80 } town || code is not { Length: 2 } || !(Math.Abs(lat) <= 90 && Math.Abs(lon) <= 180))
        {
            return BadRequest();
        }

        return await Try(() => radio.Stations(new Place(town, region, null, code.ToUpperInvariant(), lat, lon), stop), stop).ConfigureAwait(false);
    }

    /// <summary>Stations with this in their name, in any country.</summary>
    [HttpGet("Search")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status502BadGateway)]
    public async Task<ActionResult<object>> Search([FromQuery] string? name, CancellationToken stop)
        => name?.Trim() is { Length: >= 2 and <= 80 } words ? await Try(() => radio.Search(words, stop), stop).ConfigureAwait(false) : BadRequest();

    /// <summary>The stations that are made from the library, and the account's playlists with music.</summary>
    [HttpGet("Library")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<ActionResult<object>> Library()
        => Me is { } me && me.HasPermission(PermissionKind.EnableMediaPlayback) ? Ok(await music.Stations(me).ConfigureAwait(false)) : Forbid();

    /// <summary>What is on one of those now, or after the last song that the page knows of.</summary>
    [HttpGet("Library/Songs")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<object>> Songs([FromQuery] string? key, [FromQuery] long? after)
    {
        Response.Headers.CacheControl = "no-store";
        if (Me is not { } me || !me.HasPermission(PermissionKind.EnableMediaPlayback))
        {
            return Forbid();
        }

        return await music.Songs(me, key ?? string.Empty, after).ConfigureAwait(false) is { } songs ? Ok(songs) : NotFound();
    }

    /// <summary>Tells the directory that a station is played. Nothing depends on whether that works.</summary>
    [HttpPost("{id:guid}/Played")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<ActionResult> Played(Guid id, CancellationToken stop)
    {
        try
        {
            await radio.Played(id, stop).ConfigureAwait(false);
        }
        catch (Exception e) when (Expected(e))
        {
            logger.LogDebug(e, "Radio Browser could not be told that a station is played.");
        }

        return NoContent();
    }

    /// <summary>A station, passed on by this server for as long as it is listened to.</summary>
    [HttpGet("{id:guid}/Listen")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status502BadGateway)]
    [ProducesResponseType(StatusCodes.Status503ServiceUnavailable)]
    public async Task<ActionResult> Listen(Guid id, [FromQuery] bool mp3, CancellationToken stop)
    {
        if (Me is not { } me || !me.HasPermission(PermissionKind.EnableMediaPlayback) || !me.HasPermission(PermissionKind.EnableAudioPlaybackTranscoding))
        {
            return Forbid();
        }

        string? url;
        try
        {
            url = await radio.Address(id, stop).ConfigureAwait(false);
        }
        catch (Exception e) when (Expected(e))
        {
            return StatusCode(StatusCodes.Status502BadGateway);
        }

        if (url is null)
        {
            return NotFound();
        }

        if (relay.Start(url, mp3) is not { } run)
        {
            return StatusCode(StatusCodes.Status503ServiceUnavailable);
        }

        try
        {
            // Nothing is answered before there is something to hear, so that a station that is off the air is an error.
            var sound = run.StandardOutput.BaseStream;
            var first = new byte[4096];
            var length = await sound.ReadAsync(first, stop).ConfigureAwait(false);
            if (length == 0)
            {
                return StatusCode(StatusCodes.Status502BadGateway);
            }

            Response.ContentType = mp3 ? "audio/mpeg" : "audio/webm";
            Response.Headers.CacheControl = "no-store";
            HttpContext.Features.Get<IHttpResponseBodyFeature>()?.DisableBuffering();
            await Response.Body.WriteAsync(first.AsMemory(0, length), stop).ConfigureAwait(false);
            await sound.CopyToAsync(Response.Body, 4096, stop).ConfigureAwait(false);
        }
        catch (Exception e) when (e is OperationCanceledException or IOException)
        {
            // It was stopped.
        }
        finally
        {
            relay.Stop(run);
        }

        return new EmptyResult();
    }

    private User? Me => Guid.TryParse(User.FindFirst("Jellyfin-UserId")?.Value, out var id) ? users.GetUserById(id) : null;

    private static bool Expected(Exception e) => e is HttpRequestException or KeyRefusedException or JsonException or OperationCanceledException;

    private async Task<ActionResult<object>> Try<T>(Func<Task<List<T>>> ask, CancellationToken stop)
    {
        try
        {
            return await ask().ConfigureAwait(false);
        }
        catch (Exception e) when (Expected(e) && !stop.IsCancellationRequested)
        {
            logger.LogWarning(e, "Lounge could not look up radio stations.");
            return StatusCode(StatusCodes.Status502BadGateway);
        }
    }
}
