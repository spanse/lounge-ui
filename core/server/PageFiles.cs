using System.Reflection;
using System.Security.Cryptography;

namespace Jellyfin.Plugin.Lounge;

/// <summary>
/// The interface's files, built into the plugin. core/page/app and core/page/styles hold one script and one stylesheet in
/// parts, and a module adds the ones in its page folder. They are joined here in the order of their names. The browser then has
/// two files to fetch, and no build tool is needed.
/// </summary>
internal static class PageFiles
{
    private const string Prefix = "page/";

    private static readonly Dictionary<string, byte[]> _files = Load();

    /// <summary>Gets a short code that changes whenever any file does, so browsers never keep an old copy.</summary>
    public static string Version { get; } = Hash();

    public static byte[]? Find(string name) => _files.GetValueOrDefault(name);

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
                stream.CopyTo(whole);
            }

            if (script)
            {
                whole.Write("})();\n"u8);
            }

            files[file.Key] = whole.ToArray();
        }

        return files;
    }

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
