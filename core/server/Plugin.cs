using Jellyfin.Plugin.Lounge.Curator;
using MediaBrowser.Common.Configuration;
using MediaBrowser.Common.Plugins;
using MediaBrowser.Model.Plugins;
using MediaBrowser.Model.Serialization;

namespace Jellyfin.Plugin.Lounge;

public class PluginConfiguration : BasePluginConfiguration
{
    /// <summary>Gets or sets the ids of the accounts that see Lounge. Empty means nobody.</summary>
    public Guid[] UserIds { get; set; } = [];

    /// <summary>Gets or sets a value indicating whether ordinary browsers keep the standard interface.</summary>
    public bool DesktopAppOnly { get; set; }

    /// <summary>Gets or sets a value indicating whether phones and tablets see Lounge too.</summary>
    public bool Phones { get; set; } = true;

    /// <summary>Gets or sets a value indicating whether the Android app plays in its web page, where Lounge's controls show.</summary>
    public bool WebPlayer { get; set; } = true;

    /// <summary>Gets or sets the theme for accounts that have not chosen one, by the name of its folder.</summary>
    public string Theme { get; set; } = Themes.First;

    /// <summary>Gets or sets which folder on the computer is behind each folder in the container, one "/media=D:\Media" per line. Usually found without this.</summary>
    public string HostPaths { get; set; } = string.Empty;

    /// <summary>Gets or sets where Curator looks up series, first choice first. A "-" in front keeps a source in its place without using it.</summary>
    public string ShowSources { get; set; } = "TMDb,TVmaze,AniList,Kitsu,MyAnimeList,AniDB,TheTVDB,OMDb,Trakt";

    /// <summary>Gets or sets where Curator looks up films.</summary>
    public string FilmSources { get; set; } = "TMDb,Wikidata,AniList";

    /// <summary>Gets or sets a value indicating whether the later sources also add what the first does not list.</summary>
    public bool CompareAllSources { get; set; }

    /// <summary>Gets or sets the languages Curator looks for in the sound, such as "en,ja". Any of them will do. Empty means the server's own.</summary>
    public string AudioLanguages { get; set; } = string.Empty;

    /// <summary>Gets or sets the languages Curator looks for in the subtitles.</summary>
    public string SubtitleLanguages { get; set; } = string.Empty;

    /// <summary>Gets or sets the size below which Curator calls a video small, such as 720.</summary>
    public int LowResolution { get; set; } = 720;

    /// <summary>Gets or sets the ids of the libraries that Curator does not check.</summary>
    public string[] UncheckedLibraries { get; set; } = [];

    /// <summary>Gets or sets the administrator's keys for the sources that need one.</summary>
    public SourceKey[] SourceKeys { get; set; } = [];

    /// <summary>Gets or sets the Pexels key, which adds videos to the picture of the day.</summary>
    public string PexelsKey { get; set; } = string.Empty;
}

public class Plugin : BasePlugin<PluginConfiguration>, IHasWebPages
{
    public Plugin(IApplicationPaths paths, IXmlSerializer serializer)
        : base(paths, serializer)
    {
        Instance = this;
    }

    public static Plugin? Instance { get; private set; }

    public override string Name => "Lounge";

    public override string Description => "A rich, easy-to-use interface for Jellyfin on computers, phones and tablets, with themes.";

    public override Guid Id => Guid.Parse("13288c0c-e04d-4fd3-b412-9c322320db18");

    public IEnumerable<PluginPageInfo> GetPages()
    {
        yield return new PluginPageInfo { Name = Name, EmbeddedResourcePath = "settings.html" };
    }
}
