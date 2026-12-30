using System.Collections.Concurrent;
using System.IO.Compression;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

namespace Jellyfin.Plugin.Lounge;

/// <summary>
/// The interface's files, built into the plugin. core/page/app and core/page/styles hold one script and one stylesheet in
/// parts, and a module adds the ones in its page folder. They are joined here in the order of their names. The browser then has
/// two files to fetch, and no build tool is needed. Comments stay behind, which makes the download a tenth smaller.
/// </summary>
public static partial class PageFiles
{
    private const string Prefix = "page/";

    private static readonly Dictionary<string, byte[]> _files = Load();
    private static readonly ConcurrentDictionary<(string Name, string Way), byte[]> _packed = new();

    /// <summary>Gets a short code that changes whenever any file does, so browsers never keep an old copy.</summary>
    public static string Version { get; } = Hash();

    /// <summary>Gets how a file can be compressed, the better way first. Browsers only take that one over HTTPS.</summary>
    public static IReadOnlyList<string> Ways { get; } = ["br", "gzip"];

    public static byte[]? Find(string name) => _files.GetValueOrDefault(name);

    /// <summary>
    /// Compresses a file, once. Jellyfin would do it anew for every browser and as fast as it can, and that is half as large again.
    /// </summary>
    public static byte[] Pack(string name, string way) => _packed.GetOrAdd((name, way), _ =>
    {
        using var packed = new MemoryStream();
        // The best that Brotli can do takes ten times as long, and someone waits for it after every restart.
        using (Stream into = way == "br"
            ? new BrotliStream(packed, new BrotliCompressionOptions { Quality = 9 })
            : new GZipStream(packed, CompressionLevel.SmallestSize))
        {
            into.Write(_files[name]);
        }

        return packed.ToArray();
    });

    private static Dictionary<string, byte[]> Load()
    {
        var assembly = Assembly.GetExecutingAssembly();
        var files = new Dictionary<string, byte[]>(StringComparer.Ordinal);
        var parts = assembly.GetManifestResourceNames()
            .Where(n => n.StartsWith(Prefix, StringComparison.Ordinal))
            .Order(StringComparer.Ordinal)
            .GroupBy(n => n[Prefix.Length..].Split('/')[0]);
        foreach (var file in parts)
        {
            using var whole = new MemoryStream();
            // The parts of the script share their names with each other, and with nothing else on the page.
            var script = file.Key == "lounge.js";
            if (script)
            {
                whole.Write("(function () {\n'use strict';\n"u8);
            }

            foreach (var part in file)
            {
                using var stream = assembly.GetManifestResourceStream(part)!;
                if (script || file.Key == "lounge.css")
                {
                    using var text = new StreamReader(stream);
                    whole.Write(Encoding.UTF8.GetBytes(Bare(text.ReadToEnd(), script)));
                }
                else
                {
                    stream.CopyTo(whole);
                }
            }

            if (script)
            {
                whole.Write("})();\n"u8);
            }

            files[file.Key] = whole.ToArray();
        }

        return files;
    }

    /// <summary>Takes out the comments that have lines of their own. The lines stay, so the ones in an error message are still right.</summary>
    public static string Bare(string text, bool script)
        => script ? Remark().Replace(text, string.Empty) : Note().Replace(text, m => new string('\n', m.Value.Count(c => c == '\n')));

    [GeneratedRegex(@"^[ \t]*//.*$", RegexOptions.Multiline)]
    private static partial Regex Remark();

    [GeneratedRegex(@"/\*.*?\*/", RegexOptions.Singleline)]
    private static partial Regex Note();

    private static string Hash()
    {
        using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        foreach (var file in _files.OrderBy(f => f.Key, StringComparer.Ordinal))
        {
            hash.AppendData(file.Value);
        }

        return Convert.ToHexString(hash.GetHashAndReset())[..12];
    }
}
