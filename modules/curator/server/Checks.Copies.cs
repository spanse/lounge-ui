using MediaBrowser.Controller.Entities;
using MediaBrowser.Controller.Entities.Movies;
using MediaBrowser.Controller.Entities.TV;
using static Jellyfin.Plugin.Lounge.Curator.Rules;

namespace Jellyfin.Plugin.Lounge.Curator;

/// <content>What is there more than once: whole files, films, episodes and series.</content>
public partial class Checks
{
    private static long Bytes(Video v) => v.Size is > 0 and var known ? known : Disk.SizeOf(v.Path);

    // What keeping only the largest file would free.
    private static long Spare(IEnumerable<long> sizes) => sizes.DefaultIfEmpty(0).ToList() is var l ? l.Sum() - l.Max() : 0;

    // Files that hold the same thing. Only those of one size and length are opened.
    private static List<List<Video>> Same(IEnumerable<Video> files)
    {
        var found = new List<List<Video>>();
        foreach (var g in files.Where(f => IsFile(f) && f.RunTimeTicks is > 0).DistinctBy(f => f.Path, Disk.Paths).GroupBy(f => (f.RunTimeTicks, Bytes: Bytes(f))).Where(g => g.Key.Bytes > 0 && g.Count() > 1))
        {
            var left = g.ToList();
            while (left.Count > 1)
            {
                var same = left.Where((f, i) => i == 0 || Disk.AreSame(left[0].Path, f.Path)).ToList();
                if (same.Count > 1)
                {
                    found.Add(same);
                }

                left = left.Except(same).ToList();
            }
        }

        return found;
    }

    private static string Freed(long bytes) => bytes > 0 ? $"Keeping one frees {Disk.Bytes(bytes)}" : string.Empty;

    // Two titles that are one film have the same match, or else the same name and year.
    private static string Identity(Movie f) => Id(f, "Tmdb") is { } t ? "tmdb" + t : Id(f, "Imdb") ?? (Squash(f.Name) is { Length: > 0 } name ? name + f.ProductionYear : f.Id.ToString("N"));

    private async Task CheckFilmCopies()
    {
        var films = _films.Where(f => !IsEpisode(Path.GetFileNameWithoutExtension(f.Path))).ToList();
        var titles = films.SelectMany(f => Versions(f).Select(v => (v.Id, Film: f))).DistinctBy(x => x.Id).ToDictionary(x => x.Id, x => x.Film);
        var same = Same(films.SelectMany(Versions));
        foreach (var twins in same.Where(t => t.Select(v => Identity(titles[v.Id])).Distinct().Count() > 1))
        {
            var l = twins.Select(v => (File: v, Film: titles[v.Id])).OrderBy(x => x.Film.Name, StringComparer.Ordinal).ToList();
            var f = Copies(l[0].Film, "same", $"same-{string.Join('-', l.Select(x => Identity(x.Film)).Distinct().Order(StringComparer.Ordinal))}", l);
            f.Parts = l.Select(x => new Part(Titled(x.Film.Name, x.Film.ProductionYear), Path.GetFileName(x.File.Path))).ToList();
            Add(f);
        }

        foreach (var g in films.GroupBy(Identity))
        {
            await Try(g.First(), () =>
            {
                var files = g.SelectMany(f => Versions(f).Select(v => (File: v, Film: f))).DistinctBy(x => x.File.Path, Disk.Paths).OrderByDescending(x => Bytes(x.File)).ThenBy(x => x.File.Path, StringComparer.Ordinal).ToList();
                if (files.Count < 2)
                {
                    return;
                }

                // Two files with one match but unlike names are more likely a wrong match than two copies.
                var film = files[0].Film;
                var differ = files.Any(x => !IsPicked(x.Film) && FilmMismatch(film.Name, film.OriginalTitle, film.ProductionYear, Path.GetFileNameWithoutExtension(x.File.Path), null, _filmGuide.GetValueOrDefault(film.Id)?.Title) is not null);
                var group = differ ? "differ"
                    : same.Any(t => t.Count(v => files.Any(x => x.File.Id == v.Id)) > 1) ? "same"
                    : g.GroupBy(f => LibraryOf(f.Path)).Any(l => l.Count() > 1) ? "films"
                    : g.Count() > 1 ? "libraries" : "versions";
                var f = Copies(film, group, g.Key, files);
                f.Formerly = g.Select(x => $"{Kind.Duplicates}-{x.Id:N}").ToArray();
                f.Unsure = differ;
                f.Parts = files.Select(x => differ ? new Part("File name", Titled(Path.GetFileNameWithoutExtension(x.File.Path))) : About(x.File)).ToList();
                if (differ)
                {
                    (f.Spare, f.Detail) = (0, string.Empty);
                }

                Add(f);
            }).ConfigureAwait(false);
        }
    }

    // Such as "1080p" and "8.2 GB, 124 min".
    private Part About(Video v)
    {
        var length = v.RunTimeTicks is > 0 and var ticks ? $", {TimeSpan.FromTicks(ticks).TotalMinutes:0} min" : string.Empty;
        return new Part(Picture(v)?.Height is > 0 and var lines ? $"{lines}p" : "File", Disk.Bytes(Bytes(v)) + length);
    }

    private Finding Copies(Movie film, string group, string key, List<(Video File, Movie Film)> files)
    {
        var spare = Spare(files.Select(x => Bytes(x.File)));
        return new Finding
        {
            Key = $"{Kind.Duplicates}-{key}", Kind = Kind.Duplicates, Group = group, Title = film.Name, ItemId = film.Id.ToString("N"), Named = Named(film), Library = string.Join(", ", files.Select(x => LibraryOf(x.Film.Path)).Distinct()), Count = files.Count, Spare = spare, Detail = Freed(spare),
            Folders = files.Select(x => FolderOf(x.File.Path)).Distinct(Disk.Paths).Select(paths.Outside).ToArray(), Entries = files.Select(x => new Entry($"{Path.GetFileName(x.File.Path)} ({Disk.Bytes(Bytes(x.File))})", paths.Outside(x.File.Path))).ToList()
        };
    }

    private void CheckShowCopies(Show show)
    {
        var files = show.Episodes.Where(e => !IsCredits(e.Path, e.RunTimeTicks)).ToList();
        var titles = files.SelectMany(e => Versions(e).Select(v => (v.Id, Episode: e))).DistinctBy(x => x.Id).ToDictionary(x => x.Id, x => x.Episode);
        var same = Same(files.SelectMany(Versions));
        void Say(string group, int count, List<Episode> episodes, long spare, List<Entry>? entries = null, bool unsure = false)
        {
            if (count > 0)
            {
                var f = Of(show, episodes);
                (f.Unsure, f.Total, f.Spare, f.Detail, f.Entries) = (unsure, 0, spare, Freed(spare), entries ?? f.Entries);
                Add(Kind.Duplicates, show, group, count, f);
            }
        }

        string Code(Episode e) => Number(e) is { } n ? $"S{n.Season:00}E{n.Episode:00}" : "No number";
        Say("same", same.Sum(t => t.Count), same.SelectMany(t => t.Select(v => titles[v.Id])).Distinct().ToList(), same.Sum(t => Spare(t.Select(Bytes))), same.SelectMany(t => t.Select(v => new Entry($"{Path.GetFileName(v.Path)} ({Disk.Bytes(Bytes(v))})", paths.Outside(v.Path), string.Join(" and ", t.Select(x => Code(titles[x.Id])).Distinct().Order(StringComparer.Ordinal)) + ", the same file"))).ToList());

        // Those that hold the same thing are listed above.
        var copies = ByNumber(show).Where(g => g.DistinctBy(e => e.Path).Count() > 1 && AreCopies(g) && !same.Any(t => g.All(e => t.Contains(e)))).ToList();

        // Copies of much of a show are more often a numbering problem.
        Say("episodes", copies.Count, copies.SelectMany(g => g).ToList(), copies.Sum(g => Spare(g.Select(e => Bytes(e)))), null, copies.Count > 5 && copies.Count > show.Episodes.Count * 0.15);

        var several = files.Where(e => Versions(e).Count() > 1 && !same.Any(t => t.Contains(e))).ToList();
        Say("versions", several.Sum(e => Versions(e).Count()), several, several.Sum(e => Spare(Versions(e).Select(Bytes))), several.OrderBy(Number).SelectMany(e => Versions(e).Select(v => new Entry($"{Path.GetFileName(v.Path)} ({Disk.Bytes(Bytes(v))})", paths.Outside(v.Path), SeasonName(e.ParentIndexNumber ?? 1)))).ToList());

        // Jellyfin shows the series once for each folder, unless its library is told to put them together.
        var apart = show.Parts.GroupBy(p => LibraryOf(p.Path)).Where(g => g.Count() > 1 && _libraries[Root(g.First().Path)!].LibraryOptions?.EnableAutomaticSeriesGrouping != true).SelectMany(g => g).ToList();
        if (apart.Count > 0)
        {
            Add(Kind.Duplicates, show, "folders", apart.Count, new Finding { Parts = apart.Select(p => new Part(Path.GetFileName(p.Path), Plural(show.Episodes.Count(e => e.SeriesId == p.Id), "episode"))).ToList(), Entries = apart.Select(p => new Entry(Path.GetFileName(p.Path), paths.Outside(p.Path))).ToList() });
        }
    }
}
