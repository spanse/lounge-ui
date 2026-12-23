using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace Jellyfin.Plugin.Lounge;

/// <summary>Lists the themes and sends their files.</summary>
[ApiController]
[Route("Lounge/Themes")]
public class ThemesController(Themes themes) : ControllerBase
{
    [HttpGet]
    [Authorize]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public ActionResult<object> List()
    {
        Response.Headers.CacheControl = "no-store";
        return new { themes.Folder, Themes = themes.All() };
    }

    [HttpGet("{id}")]
    [Authorize]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public ActionResult<ThemeInfo> One(string id)
    {
        Response.Headers.CacheControl = "no-store";
        return themes.Read(id) is { } theme ? theme : NotFound();
    }

    /// <summary>Sends a picture, video, sound, font or stylesheet of a theme. The page asks for these without saying who is signed in.</summary>
    [HttpGet("{id}/{**name}")]
    [AllowAnonymous]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public ActionResult Asset(string id, string name)
    {
        if (themes.Asset(id, name) is not { } file)
        {
            return NotFound();
        }

        Response.Headers.CacheControl = "public, max-age=31536000, immutable";
        Response.Headers.XContentTypeOptions = "nosniff";
        // A drawing opened on its own must not be able to run anything.
        Response.Headers.ContentSecurityPolicy = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox";
        return PhysicalFile(file.Path, file.Type, enableRangeProcessing: true);
    }
}
