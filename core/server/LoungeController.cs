using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace Jellyfin.Plugin.Lounge;

/// <summary>Sends the interface to the page, and says who should see it.</summary>
[ApiController]
[Route("Lounge")]
public class LoungeController(People people) : ControllerBase
{
    /// <summary>Tells the signed-in account whether it should see Lounge.</summary>
    [HttpGet("Me")]
    [Authorize]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public ActionResult<object> Me()
    {
        var config = Plugin.Instance!.Configuration;
        var known = Guid.TryParse(User.FindFirst("Jellyfin-UserId")?.Value, out var id);
        Response.Headers.CacheControl = "no-store";
        var enabled = known && config.UserIds.Contains(id);
        return new
        {
            Enabled = enabled,
            config.DesktopAppOnly,
            config.Phones,
            config.WebPlayer,
            Theme = string.IsNullOrWhiteSpace(config.Theme) ? Themes.First : config.Theme,
            Mine = enabled ? people.Read(id) : null
        };
    }

    /// <summary>Sends one of the interface's files. They hold nothing private, and the page asks for them before anyone signs in.</summary>
    [HttpGet("files/{name}")]
    [AllowAnonymous]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public ActionResult Files(string name)
    {
        var file = PageFiles.Find(name);
        if (file is null)
        {
            return NotFound();
        }

        Response.Headers.CacheControl = "public, max-age=31536000, immutable";
        var type = Path.GetExtension(name) switch
        {
            ".js" => "text/javascript",
            ".css" => "text/css",
            ".woff2" => "font/woff2",
            _ => "text/plain"
        };
        // Fonts are compressed already.
        if (type.StartsWith("text/", StringComparison.Ordinal))
        {
            Response.Headers.Vary = "Accept-Encoding";
            var taken = Request.GetTypedHeaders().AcceptEncoding;
            if (PageFiles.Ways.FirstOrDefault(w => taken.Any(t => t.Value == w && t.Quality != 0)) is { } way)
            {
                Response.Headers.ContentEncoding = way;
                file = PageFiles.Pack(name, way);
            }
        }

        return File(file, type);
    }
}
