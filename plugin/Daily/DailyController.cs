using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace Jellyfin.Plugin.Lounge.Daily;

[ApiController]
[Route("Lounge/Daily")]
public class DailyController(DailyService daily) : ControllerBase
{
    [HttpGet]
    [Authorize]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public ActionResult<object> Get([FromQuery] string? themes, [FromQuery] int skip)
    {
        Response.Headers.CacheControl = "no-store";
        return daily.Today(themes, skip);
    }

    /// <summary>Open to all, as pictures and videos on a page cannot send a sign-in. Everything here is already public elsewhere.</summary>
    [HttpGet("{name}")]
    [AllowAnonymous]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public ActionResult Show(string name)
    {
        if (daily.Find(name) is not { } file)
        {
            return NotFound();
        }

        Response.Headers.CacheControl = "public, max-age=31536000, immutable";
        return PhysicalFile(file, name.EndsWith(".webm", StringComparison.Ordinal) ? "video/webm" : "image/jpeg", enableRangeProcessing: true);
    }
}
