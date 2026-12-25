using MediaBrowser.Model.Tasks;

namespace Jellyfin.Plugin.Lounge.Channels;

/// <summary>Keeps two weeks of programs on the TV channels. It is with Jellyfin's other scheduled tasks, where it can be moved or run by hand.</summary>
public sealed class PlanTask(ChannelsService channels) : IScheduledTask
{
    public string Name => "Plan the TV Channels";

    public string Key => "LoungePlanChannels";

    public string Description => "Keeps the next two weeks of the program guide in Lounge filled, with two days to spare.";

    public string Category => "Lounge";

    public async Task ExecuteAsync(IProgress<double> progress, CancellationToken cancellationToken)
    {
        await channels.Fill(cancellationToken).ConfigureAwait(false);
        progress.Report(100);
    }

    // Once a day. The one at startup is for a server that is off at night, and for right after an update.
    public IEnumerable<TaskTriggerInfo> GetDefaultTriggers() =>
    [
        new() { Type = TaskTriggerInfoType.DailyTrigger, TimeOfDayTicks = TimeSpan.FromHours(4).Ticks },
        new() { Type = TaskTriggerInfoType.StartupTrigger }
    ];
}
