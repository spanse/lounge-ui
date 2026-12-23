namespace Jellyfin.Plugin.Lounge.Curator;

/// <summary>The groups findings are shown in. The page holds their names and explanations.</summary>
public static class Kind
{
    public const string Episodes = "episodes";
    public const string Specials = "specials";
    public const string Films = "films";
    public const string Unseen = "unseen";
    public const string Match = "match";
    public const string Details = "details";
    public const string Artwork = "artwork";
    public const string Audio = "audio";
    public const string Subtitles = "subtitles";
    public const string Duplicates = "duplicates";
    public const string Quality = "quality";
    public const string Upcoming = "upcoming";
    public const string Other = "other";
    public const string Unchecked = "unchecked";
}

/// <summary>One file, episode or film that belongs to a finding, under a heading such as its season.</summary>
public record Entry(string Name, string? Path = null, string? Under = null, string? Url = null);

/// <summary>A page on the internet about a finding, named after its site.</summary>
public record Link(string Name, string Url);

/// <summary>One fact shown on the finding itself, such as a season and its missing episodes. Whole means all of it is affected.</summary>
public record Part(string Label, string Text = "", bool Whole = false, DateTime? Date = null);

/// <summary>One thing worth looking at, usually about one title.</summary>
public class Finding
{
    /// <summary>Gets or sets a name that stays the same between checks, so a hidden finding stays hidden.</summary>
    public string Key { get; set; } = string.Empty;

    public string Kind { get; set; } = string.Empty;

    /// <summary>Gets or sets the problem within the kind. The page holds the heading and advice for each.</summary>
    public string Group { get; set; } = string.Empty;

    public string Title { get; set; } = string.Empty;

    /// <summary>Gets or sets a short extra fact, if there is one.</summary>
    public string Detail { get; set; } = string.Empty;

    public List<Part> Parts { get; set; } = [];

    /// <summary>Gets or sets the source this was compared with, if it was.</summary>
    public string? Source { get; set; }

    public List<Link> Links { get; set; } = [];

    /// <summary>Gets or sets when a check first found this. Null for what was there at the first check.</summary>
    public DateTime? Since { get; set; }

    /// <summary>Gets or sets the film or series in Jellyfin, if there is one.</summary>
    public string? ItemId { get; set; }

    public string Library { get; set; } = string.Empty;

    public int Count { get; set; }

    /// <summary>Gets or sets how many there are in all, or 0 if that says nothing.</summary>
    public int Total { get; set; }

    /// <summary>Gets or sets how many of them are in the library, for missing things.</summary>
    public int Have { get; set; }

    /// <summary>Gets or sets a value indicating whether the rule can be wrong here, so it needs a look by hand.</summary>
    public bool Unsure { get; set; }

    public string[] Folders { get; set; } = [];

    public List<Entry> Entries { get; set; } = [];
}

public class Report
{
    /// <summary>Gets the version of the rules. A result from another version is replaced.</summary>
    public static string Current { get; } = typeof(Report).Assembly.GetName().Version!.ToString();

    public string? Version { get; set; }

    public DateTime At { get; set; }

    public List<Finding> Findings { get; set; } = [];

    /// <summary>Gets or sets what went wrong with the sources.</summary>
    public List<string> Notes { get; set; } = [];
}
