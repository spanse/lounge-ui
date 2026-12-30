using System.Reflection;
using System.Reflection.Emit;

namespace Lounge.UnitTests.Curator;

/// <summary>
/// Stands in for the TMDb client inside Jellyfin. The plugin reaches that one by the names of its methods, so these have the
/// same names and parameters as in Jellyfin 12.
/// </summary>
public class FakeTmdb
{
    public Dictionary<int, Series> Shows { get; } = [];

    public Dictionary<int, Movie> Films { get; } = [];

    public Dictionary<int, Collection> Sets { get; } = [];

    /// <summary>Gets the other orders of the episodes of a series, such as that of the discs.</summary>
    public Dictionary<(int Show, string Name), Order> Orders { get; } = [];

    /// <summary>Gets the TMDb ids behind ids from elsewhere.</summary>
    public Dictionary<string, int> Others { get; } = [];

    /// <summary>Gets or sets a value indicating whether TMDb cannot be reached.</summary>
    public bool Down { get; set; }

    /// <summary>Gets or sets how many of the next calls lose their connection.</summary>
    public int Hiccups { get; set; }

    public int Calls { get; private set; }

    static FakeTmdb()
    {
        // The plugin asks for the client by the name of its type, in an assembly that only a real server has.
        var assembly = AssemblyBuilder.DefineDynamicAssembly(new AssemblyName("MediaBrowser.Providers"), AssemblyBuilderAccess.Run);
        assembly.DefineDynamicModule("Tmdb").DefineType("MediaBrowser.Providers.Plugins.Tmdb.TmdbClientManager", TypeAttributes.Public).CreateType();
        AppDomain.CurrentDomain.AssemblyResolve += (_, e) => new AssemblyName(e.Name).Name == "MediaBrowser.Providers" ? assembly : null;
    }

    public enum Source
    {
        Imdb,
        TvDb
    }

    public static Episode Of(int number, string name, DateTime? aired, int? minutes = 40) => new() { EpisodeNumber = number, Name = name, AirDate = aired, Runtime = minutes };

    public IServiceProvider With(FakeInternet internet) => Fake.Of<IServiceProvider>(new() { ["GetService"] = a => (Type)a[0]! == typeof(IHttpClientFactory) ? internet : this });

    public Task<Series?> GetSeriesAsync(int tmdbId, string? language, string? imageLanguages, string? countryCode, CancellationToken cancellationToken) => Answer(Shows.GetValueOrDefault(tmdbId));

    public Task<Season?> GetSeasonAsync(int tvShowId, int seasonNumber, string? language, string? imageLanguages, string? countryCode, CancellationToken cancellationToken)
        => Answer(Shows[tvShowId].Seasons.FirstOrDefault(s => s.SeasonNumber == seasonNumber));

    // Jellyfin keeps this one to itself.
    private Task<Order?> GetSeriesGroupAsync(int tvShowId, string displayOrder, string? language, string? imageLanguages, string? countryCode, CancellationToken cancellationToken) => Answer(Orders.GetValueOrDefault((tvShowId, displayOrder)));

    public Task<Movie?> GetMovieAsync(int tmdbId, string? language, string? imageLanguages, string? countryCode, CancellationToken cancellationToken) => Answer(Films.GetValueOrDefault(tmdbId));

    public Task<Collection?> GetCollectionAsync(int tmdbId, string? language, string? imageLanguages, string? countryCode, CancellationToken cancellationToken) => Answer(Sets.GetValueOrDefault(tmdbId));

    public Task<Found?> FindByExternalIdAsync(string externalId, Source source, string language, string? countryCode, CancellationToken cancellationToken)
    {
        List<Item> found = Others.TryGetValue(externalId, out var id) ? [new() { Id = id }] : [];
        return Answer(new Found { MovieResults = found, TvResults = found });
    }

    private Task<T?> Answer<T>(T? answer)
        where T : class
    {
        Calls++;
        return Down ? throw new HttpRequestException("No route to host") : Hiccups-- > 0 ? Task.FromException<T?>(new TaskCanceledException()) : Task.FromResult(answer);
    }

    public class Series
    {
        public string? Name { get; set; }

        public string? Status { get; set; }

        public string? OriginalLanguage { get; set; }

        public List<Season> Seasons { get; set; } = [];
    }

    public class Season
    {
        public int SeasonNumber { get; set; }

        public List<Episode> Episodes { get; set; } = [];
    }

    public class Episode
    {
        public int EpisodeNumber { get; set; }

        public string? Name { get; set; }

        public DateTime? AirDate { get; set; }

        public int? Runtime { get; set; }
    }

    public class Order
    {
        public List<Group> Groups { get; set; } = [];
    }

    public class Group
    {
        public int Order { get; set; }

        public List<Place> Episodes { get; set; } = [];
    }

    public class Place
    {
        public int SeasonNumber { get; set; }

        public int EpisodeNumber { get; set; }

        public int Order { get; set; }
    }

    public class Movie
    {
        public string? Title { get; set; }

        public DateTime? ReleaseDate { get; set; }

        public string? OriginalLanguage { get; set; }

        public int? Runtime { get; set; }

        public Item? BelongsToCollection { get; set; }
    }

    public class Item
    {
        public int Id { get; set; }

        public string? Title { get; set; }

        public DateTime? ReleaseDate { get; set; }
    }

    public class Collection
    {
        public string? Name { get; set; }

        public List<Item> Parts { get; set; } = [];
    }

    public class Found
    {
        public List<Item> MovieResults { get; set; } = [];

        public List<Item> TvResults { get; set; } = [];
    }
}
