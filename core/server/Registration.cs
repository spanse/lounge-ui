using Jellyfin.Plugin.Lounge.Channels;
using Jellyfin.Plugin.Lounge.Curator;
using Jellyfin.Plugin.Lounge.Daily;
using Jellyfin.Plugin.Lounge.RadioPlayer;
using MediaBrowser.Controller;
using MediaBrowser.Controller.Plugins;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;

namespace Jellyfin.Plugin.Lounge;

public class Registration : IPluginServiceRegistrator
{
    public void RegisterServices(IServiceCollection serviceCollection, IServerApplicationHost applicationHost)
    {
        serviceCollection.AddSingleton<IStartupFilter, PageInjector>();
        serviceCollection.AddSingleton<Themes>();
        serviceCollection.AddSingleton<People>();
        serviceCollection.AddSingleton<CuratorService>();
        serviceCollection.AddSingleton<DailyService>();
        serviceCollection.AddSingleton<ChannelsService>();
        serviceCollection.AddSingleton<Tuned>();
        serviceCollection.AddSingleton<IStartupFilter, Reports>();
        serviceCollection.AddSingleton<Preview>();
        serviceCollection.AddSingleton<RadioService>();
        serviceCollection.AddSingleton<MusicService>();
        serviceCollection.AddSingleton<Relay>();
    }
}
