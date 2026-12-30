using Jellyfin.Plugin.Lounge.Curator;
using Xunit;

namespace Lounge.UnitTests.Curator;

/// <summary>Reading the media folders, and naming them as the computer outside a container does.</summary>
public sealed class DiskTests : IDisposable
{
    private readonly string _root = Directory.CreateTempSubdirectory("lounge-tests-").FullName;

    public void Dispose() => Directory.Delete(_root, true);

    private string File(string name, long bytes = 10, double hours = 2)
    {
        var path = Path.Combine(_root, name);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        using (var file = System.IO.File.Create(path))
        {
            // Takes no space on the disk.
            file.SetLength(bytes);
        }

        System.IO.File.SetLastWriteTimeUtc(path, DateTime.UtcNow.AddHours(-hours));
        return path;
    }

    private Disk Read(params string[] known)
    {
        var disk = Empty();
        disk.Read(_root, [.. known], CancellationToken.None);
        return disk;
    }

    // Hidden things and folders with a file for it are left out, as Jellyfin itself decides.
    private Disk Empty(params string[] roots) => new([_root, .. roots], (path, folder) => Path.GetFileName(path).StartsWith('.') || (folder && System.IO.File.Exists(Path.Combine(path, ".ignore"))));

    private string[] Unlisted(params string[] known) => Read(known).Unlisted.Select(f => Path.GetRelativePath(_root, f.Path)).Order().ToArray();

    [Fact]
    public void Lists_a_video_that_the_library_does_not_have()
    {
        var known = File("Amber/Amber.mkv");
        File("Cobalt/Cobalt.mkv", 2_500_000_000, 24 * 7);
        File("Cobalt/Cobalt.nfo");
        var found = Assert.Single(Read(known).Unlisted);
        Assert.Equal((Path.Combine(_root, "Cobalt"), Path.Combine(_root, "Cobalt/Cobalt.mkv")), (found.Top, found.Path));
        Assert.Equal(("2.5 GB", "1.25 TB"), (Disk.Bytes(found.Bytes), Disk.Bytes(1_250_000_000_000)));
    }

    [Theory]
    [InlineData("Amber/Amber-trailer.mkv")]
    [InlineData("Amber/sample.mkv")]
    [InlineData("Amber/Extras/Making of.mkv")]
    [InlineData("Amber/.hidden/Other.mkv")]
    public void Leaves_out_extras(string name)
    {
        File(name);
        Assert.Empty(Unlisted());
    }

    [Fact]
    public void Leaves_out_a_file_that_may_still_be_arriving()
    {
        File("Amber/Amber.mkv", hours: 0.2);
        Assert.Empty(Unlisted());
    }

    [Fact]
    public void Leaves_out_a_folder_that_Jellyfin_is_told_to_ignore()
    {
        File("Amber/Amber.mkv");
        File("Amber/.ignore");
        Assert.Empty(Unlisted());
    }

    [Theory]
    [InlineData("Shorts/Amber.mkv")]
    [InlineData("Other/Amber/Amber.mkv")]
    public void Reads_a_folder_of_titles_that_is_named_like_extras(string name)
    {
        // Right below the library's own folder Jellyfin does not take these for extras.
        File(name);
        Assert.Equal([name], Unlisted());
    }

    /* folders inside others and behind links */
    [Fact]
    public void Reads_a_library_inside_the_folder_of_another_once()
    {
        File("Amber.mkv");
        File("Classics/Cobalt.mkv");
        var inside = Path.Combine(_root, "Classics");
        var disk = Empty(inside);
        disk.Read(_root, [], CancellationToken.None);
        disk.Read(inside, [], CancellationToken.None);
        Assert.Equal([_root, inside], disk.Unlisted.Select(f => f.Root));
    }

    [Fact]
    public void Follows_a_link_to_another_place_once()
    {
        var elsewhere = Directory.CreateTempSubdirectory("lounge-tests-").FullName;
        try
        {
            File("Amber/Amber.nfo");
            Directory.CreateDirectory(Path.Combine(elsewhere, "Cobalt"));
            var film = Path.Combine(elsewhere, "Cobalt", "Cobalt.mkv");
            System.IO.File.WriteAllBytes(film, [1]);
            System.IO.File.SetLastWriteTimeUtc(film, DateTime.UtcNow.AddHours(-2));
            Directory.CreateSymbolicLink(Path.Combine(_root, "Linked"), elsewhere);
            Directory.CreateSymbolicLink(Path.Combine(_root, "Linked again"), elsewhere);
            // One that leads back to where it is would never end.
            Directory.CreateSymbolicLink(Path.Combine(_root, "Amber", "Around"), _root);
            Assert.Equal("Cobalt.mkv", Path.GetFileName(Assert.Single(Unlisted())));
        }
        finally
        {
            Directory.Delete(elsewhere, true);
        }
    }

    [Theory]
    [InlineData("/media/films/a.mkv", "/media/films", true)]
    [InlineData("/media/films", "/media/films", true)]
    [InlineData("/media/films-old/a.mkv", "/media/films", false)]
    [InlineData(@"D:\Films\a.mkv", @"D:\", true)]
    [InlineData("/a.mkv", "/", true)]
    public void Knows_what_is_inside_a_folder(string path, string folder, bool inside) => Assert.Equal(inside, Disk.Within(path, folder));

    /* folders without a video */
    [Fact]
    public void Lists_a_title_without_any_video()
    {
        File("Amber/Amber.mkv");
        File("Cobalt/Cobalt.nfo");
        File("Moss/Season 1/Moss.S01E01.mkv.part");
        File("Pine/pine.rar", 60_000_000);
        File("Slate/BDMV/index.bdmv");
        File("Violet/Violet.jpg");
        foreach (var d in Directory.GetDirectories(_root))
        {
            Directory.SetLastWriteTimeUtc(d, DateTime.UtcNow.AddHours(-2));
        }

        // The video may be on its way.
        Directory.SetLastWriteTimeUtc(Path.Combine(_root, "Violet"), DateTime.UtcNow);
        Assert.Equal([Path.Combine(_root, "Cobalt")], Read().Empty.Select(f => f.Path));
    }

    [Fact]
    public void Keeps_subtitle_files_with_the_videos_they_are_for()
    {
        File("Amber/Amber.mkv");
        File("Amber/Amber.en.srt");
        File("Amber/Subs/Amber/2_English.srt");
        File("Amber/Subs/Amber/2_English.txt");
        var found = Read().Subtitles;
        Assert.Equal([Path.Combine(_root, "Amber")], found.Keys);
        Assert.Equal(["2_English.srt", "Amber.en.srt"], found.Values.Single().Select(f => Path.GetFileName(f)!).Order());
    }

    [Fact]
    public void Knows_the_same_file_by_what_is_in_it()
    {
        var (a, b) = (File("a.mkv", 5_000_000), File("b.mkv", 5_000_000));
        var bytes = new byte[5_000_000];
        new Random(1).NextBytes(bytes);
        System.IO.File.WriteAllBytes(a, bytes);
        System.IO.File.WriteAllBytes(b, bytes);
        Assert.True(Disk.AreSame(a, b));
        // One that has another end, as two episodes of one size have.
        bytes[^1]++;
        System.IO.File.WriteAllBytes(b, bytes);
        Assert.False(Disk.AreSame(a, b));
        Assert.False(Disk.AreSame(a, Path.Combine(_root, "gone.mkv")));
    }

    [Theory]
    [InlineData("amber.part1.rar", "amber.part2.rar")]
    [InlineData("amber.part01.rar", "amber.part02.rar")]
    [InlineData("amber.part001.rar", "amber.part010.rar")]
    [InlineData("amber.rar", "amber.r00")]
    public void Lists_archives_once_by_their_first_volume(string first, string later)
    {
        File("Amber/" + first, 40_000_000);
        File("Amber/" + later, 40_000_000);
        File("Cobalt/subtitles.zip", 1000);
        var found = Assert.Single(Read().Packed);
        Assert.Equal([first], found.Names);
        Assert.Equal(80_000_000, found.Bytes);
        Assert.False(found.HasVideo);
    }

    [Fact]
    public void Lists_unfinished_downloads()
    {
        File("Amber/Amber.mkv.part");
        File("Cobalt/Cobalt.mkv.!qB");
        Assert.Equal(2, Read().Unfinished.Count);
    }

    // A download that has its full size and own name from the start, with a part of it still empty.
    [Theory]
    [InlineData(0.0, false)]
    [InlineData(0.2, true)]
    [InlineData(0.9, true)]
    public void Finds_a_video_with_parts_that_have_not_arrived(double empty, bool unfinished)
    {
        var path = File("Amber/Amber.mkv", 60_000_000);
        var bytes = new byte[60_000_000];
        new Random(1).NextBytes(bytes);
        bytes.AsSpan(10_000_000, (int)(empty * 50_000_000)).Clear();
        System.IO.File.WriteAllBytes(path, bytes);
        System.IO.File.SetLastWriteTimeUtc(path, DateTime.UtcNow.AddHours(-2));
        var disk = Read();
        Assert.Equal(unfinished ? 1 : 0, disk.Unfinished.Count);
        Assert.Equal(unfinished ? 0 : 1, disk.Unlisted.Count);
    }

    [Fact]
    public void Takes_a_disc_as_one_thing()
    {
        File("Amber/BDMV/STREAM/00001.m2ts", 1_000_000);
        Assert.Equal(["Amber"], Unlisted());
        Assert.Empty(Unlisted(Path.Combine(_root, "Amber")));
    }

    [Fact]
    public void Finds_a_disc_inside_another()
    {
        File("Amber/BDMV/index.bdmv");
        File("Amber/Bonus/VIDEO_TS/a.vob");
        Assert.Single(Read(Path.Combine(_root, "Amber")).NestedDiscs);
    }

    [Fact]
    public void Says_which_folders_could_not_be_read()
    {
        Assert.Equal([_root], Read().Unreadable);
        var disk = Empty();
        disk.Read(Path.Combine(_root, "gone"), [], CancellationToken.None);
        Assert.Contains(Path.Combine(_root, "gone"), disk.Unreadable);
        Assert.Empty(disk.Roots);
    }

    /* paths outside the container */
    [Theory]
    [InlineData("36 25 0:32 /Films /media/films rw,relatime - 9p D:\\134 rw", "/media/films/A/a.mkv", @"D:\Films\A\a.mkv")]
    [InlineData("36 25 0:32 /run/desktop/mnt/host/d/My\\040Films /media/films rw - ext4 /dev/sda rw", "/media/films/a.mkv", @"D:\My Films\a.mkv")]
    [InlineData("36 25 0:32 /volume1/films /media/films rw - ext4 /dev/sda rw", "/media/films/a.mkv", "/media/films/a.mkv")]
    [InlineData("nonsense", "/media/films/a.mkv", "/media/films/a.mkv")]
    public void Finds_the_Windows_folder_behind_a_mount(string mount, string inside, string outside) => Assert.Equal(outside, new HostPaths(null, [mount]).Outside(inside));

    [Theory]
    [InlineData("/media/films=E:\\Video", "/media/films/A/a.mkv", @"E:\Video\A\a.mkv")]
    [InlineData("/media/films = /volume1/films/", "/media/films/A/a.mkv", "/volume1/films/A/a.mkv")]
    [InlineData("/media/films=E:\\Video", "/media/films-old/a.mkv", "/media/films-old/a.mkv")]
    [InlineData("nonsense\n=\n/x=", "/media/films/a.mkv", "/media/films/a.mkv")]
    public void Follows_the_folders_in_the_settings(string settings, string inside, string outside) => Assert.Equal(outside, new HostPaths(settings, []).Outside(inside));

    [Fact]
    public void Puts_the_settings_before_what_it_finds() => Assert.Equal(@"E:\a.mkv", new HostPaths("/media/films=E:\\", ["36 25 0:32 /Films /media/films rw - 9p D:\\134 rw"]).Outside("/media/films/a.mkv"));
}
