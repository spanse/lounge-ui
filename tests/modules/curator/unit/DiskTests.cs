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
        var disk = new Disk();
        disk.Read(_root, [.. known], CancellationToken.None);
        return disk;
    }

    private string[] Unlisted(params string[] known) => Read(known).Unlisted.Select(f => Path.GetRelativePath(_root, f.Path)).Order().ToArray();

    [Fact]
    public void Lists_a_video_that_the_library_does_not_have()
    {
        var known = File("Amber/Amber.mkv");
        File("Cobalt/Cobalt.mkv", 2_500_000_000, 24 * 7);
        File("Cobalt/Cobalt.nfo");
        var found = Assert.Single(Read(known).Unlisted);
        Assert.Equal((Path.Combine(_root, "Cobalt"), Path.Combine(_root, "Cobalt/Cobalt.mkv")), (found.Top, found.Path));
        Assert.Equal("2.5 GB", Disk.Bytes(found.Bytes));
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
        var disk = new Disk();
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
