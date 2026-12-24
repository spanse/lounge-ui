using System.Text;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;

namespace Jellyfin.Plugin.Lounge;

/// <summary>
/// Adds the Lounge script tag to the web page as it is sent. Jellyfin's own files are never changed,
/// and any page this can't handle is sent exactly as it was.
/// </summary>
public class PageInjector(ILogger<PageInjector> logger) : IStartupFilter
{
    public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next)
        => app =>
        {
            app.Use(Handle);
            next(app);
        };

    private static bool IsWebPage(HttpRequest request)
    {
        var path = request.Path.Value ?? string.Empty;
        return HttpMethods.IsGet(request.Method)
            && (path.EndsWith("/web/", StringComparison.OrdinalIgnoreCase)
                || path.EndsWith("/web/index.html", StringComparison.OrdinalIgnoreCase));
    }

    private async Task Handle(HttpContext context, Func<Task> next)
    {
        if (!IsWebPage(context.Request))
        {
            await next().ConfigureAwait(false);
            return;
        }

        // Request the full, uncompressed page and never a "not modified" answer, so the tag can always be added.
        foreach (var header in new[] { "Accept-Encoding", "Range", "If-Range", "If-None-Match", "If-Modified-Since" })
        {
            context.Request.Headers.Remove(header);
        }

        var response = context.Response;
        var body = response.Body;
        using var buffer = new MemoryStream();
        response.Body = buffer;
        try
        {
            await next().ConfigureAwait(false);
        }
        finally
        {
            response.Body = body;
        }

        var bytes = buffer.ToArray();
        if (response.StatusCode == StatusCodes.Status200OK
            && response.ContentType?.StartsWith("text/html", StringComparison.OrdinalIgnoreCase) == true)
        {
            var html = Encoding.UTF8.GetString(bytes);
            var end = html.LastIndexOf("</body>", StringComparison.OrdinalIgnoreCase);
            if (end >= 0)
            {
                // Relative, so it also works when Jellyfin runs under a base URL.
                var tag = $"<script defer src=\"../Lounge/files/start.js?v={PageFiles.Version}\"></script>";
                bytes = Encoding.UTF8.GetBytes(html.Insert(end, tag));
                response.ContentLength = bytes.Length;
                response.Headers.Remove("ETag");
                response.Headers.Remove("Last-Modified");
                response.Headers.Remove("Accept-Ranges");
                response.Headers.CacheControl = "no-cache";
            }
            else
            {
                logger.LogWarning("Lounge could not find the end of the web page, so it was left unchanged");
            }
        }

        await body.WriteAsync(bytes, context.RequestAborted).ConfigureAwait(false);
    }
}
