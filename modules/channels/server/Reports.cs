using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;

namespace Jellyfin.Plugin.Lounge.Channels;

/// <summary>
/// Remembers, while the server handles what a player says about what it plays, which device that is and when it came in. Jellyfin does not
/// say so when it saves how far something is.
/// </summary>
public sealed class Reports : IStartupFilter
{
    private static readonly AsyncLocal<Report?> _current = new();

    public static Report? Current => _current.Value;

    public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
    {
        app.Use(Handle);
        next(app);
    };

    // Such as /Sessions/Playing/Progress, and /PlayingItems/ and an id in older apps.
    private static Task Handle(HttpContext context, Func<Task> next)
    {
        var path = context.Request.Path.Value ?? string.Empty;
        if (!HttpMethods.IsGet(context.Request.Method)
            && (path.Contains("/Sessions/Playing", StringComparison.OrdinalIgnoreCase) || path.Contains("/PlayingItems/", StringComparison.OrdinalIgnoreCase)))
        {
            _current.Value = new Report(context, DateTimeOffset.UtcNow);
        }

        return next();
    }

    public sealed class Report(HttpContext context, DateTimeOffset came)
    {
        public DateTimeOffset Came { get; } = came;

        /// <summary>Known once the server has looked at who sent it.</summary>
        public string? Device => context.User.FindFirst("Jellyfin-DeviceId")?.Value;
    }
}
