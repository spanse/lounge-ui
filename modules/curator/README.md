# Curator

Curator lists what is missing or wrong in the library. It is a page for administrators, at the bottom of the left menu. It uses fixed rules, and never changes anything in the library by itself.

## What It Finds

| List | What is in it |
|---|---|
| New | What was first found in the last 7 days, from every list |
| Missing episodes, films and specials | What a source lists and the library does not have |
| Coming soon | Announced episodes in the next 90 days, and films in the next 12 months |
| On Disk & Not In Library | Archives that were not extracted, videos that Jellyfin skipped, discs, and folders without a video |
| Unidentified & Misidentified | Titles with no match, or with a match that is not out yet or does not fit the file's name, year, length or numbers. Films among series, and episodes among films. Episodes under the wrong season, or with a number that was misread |
| Missing details, Missing artwork | No description, genre, episode number, poster or background picture. A file name, or a placeholder such as "Episode 5", shown as the title. No age rating, if an account has an age limit |
| No English audio, No English subtitles | Also files whose label is missing or looks wrong, and subtitle files that Jellyfin does not use. A commentary does not count as audio |
| Low resolution | Below 720p, or filmed in a cinema |
| Hard to play | Formats that browsers and many devices cannot play, so the server converts them every time |
| Duplicates | More than one file for the same title, exact copies, and series in more than one folder |
| Other problems | Unreadable files, files without sound, files that were cut off, a dub or commentary that plays first, unfinished downloads (also those that already have their full size), files that are gone |
| Could Not Check | Titles that a check had to skip, and why |
| Hidden | What was put away |

- **Unconfirmed** marks a finding from a rule that can be wrong.
- **Nothing found** marks what is still missing after a fetch.
- What was solved or hidden stays in its place until another list is opened.
- A search looks through every list.
- The number on Curator's button counts the titles with something new since it was last opened.

## What It Can Do

Nothing happens until one of these is pressed.

| Button | What it does |
|---|---|
| Identify | Searches for the right match and uses the one that is chosen. Curator does not question that match afterwards |
| Fetch details, Fetch artwork | Lets Jellyfin look up what is missing. **Fetch all** does that for a whole list |
| Scan files, Scan library | Lets Jellyfin read the files again, after they were renamed or moved |
| Open title, Edit details | Opens the title, or Jellyfin's editor for it |
| Hide, Hide list | Puts a finding or a whole list away for good. **Unhide** brings it back |

Files are never renamed, moved or deleted.

## When It Checks

After each library scan and each fetch, or with **Check again**. Also when the page is opened, if the library has changed or the last check is a day old. The result is kept over a restart.

## Options

| Option | |
|---|---|
| Languages | The audio and the subtitles a title should have. With more than one, any of them will do. At first, the language Jellyfin fetches details in |
| Low resolution | Below 480p, 720p or 1080p |
| Libraries | Which ones are checked. A film in another one still does not count as missing |
| Where to look it up | The sources, and their order |

## Sources

Curator asks these which episodes and films exist.

| Using more than one | |
|---|---|
| In order | Source 1 is used. The next is only used for titles that source 1 does not have, or that do not match the files there |
| All together | Source 1 comes first. The others add what it does not list |

| Source | For | Needs |
|---|---|---|
| [TMDb](https://www.themoviedb.org) | Series, films | Nothing. Uses Jellyfin's own lookups |
| [TVmaze](https://www.tvmaze.com) | Series | Nothing. Data under CC BY-SA |
| [Wikidata](https://www.wikidata.org) | Films | Nothing |
| [AniList](https://anilist.co) | Anime series and films | Nothing. No episode titles |
| [Kitsu](https://kitsu.app) | Anime series | Nothing |
| [MyAnimeList](https://myanimelist.net), through [Jikan](https://jikan.moe) | Anime series | Nothing |
| [AniDB](https://anidb.net) | Anime series | A client name registered there |
| [TheTVDB](https://thetvdb.com) | Series | An API key, and a PIN for some keys |
| [OMDb](https://www.omdbapi.com) | Series | An API key |
| [Trakt](https://trakt.tv) | Series | A client ID |

- Anime ids come from [Fribb/anime-lists](https://github.com/Fribb/anime-lists).
- The sources are sent ids, and names only where there is no id.
- Identify and Fetch use Jellyfin's own lookups, with what its libraries are set to use.
- Keys are kept in the plugin's settings on the server, and are not sent back to the page.

## Limits

It cannot tell whether a dub or subtitle exists anywhere, whether a poster shows the right film, or what language an unlabelled track is in. It does not check music.

A title that is locked in Jellyfin's editor is still listed, but nothing can be fetched for it.

Unfinished downloads are found by reading a little of each large video from the last 3 days, once. One that is nearly complete can be missed.

## Folders in Docker

With Docker Desktop on Windows, paths are shown as Windows knows them. If they show the container's folders instead, fill in **Folders outside the container** in the plugin's settings.

## In This Folder

| Folder or file | What it is |
|---|---|
| [server/Checks.cs](server/Checks.cs), [Checks.Copies.cs](server/Checks.Copies.cs), [Checks.Files.cs](server/Checks.Files.cs) | Read the library once, and run every check |
| [server/Rules.cs](server/Rules.cs), [Tongues.cs](server/Tongues.cs) | The rules for names, numbers and languages |
| [server/Disk.cs](server/Disk.cs), [HostPaths.cs](server/HostPaths.cs) | Read the media folders, and find the Windows folder behind each |
| [server/Guide.cs](server/Guide.cs) | Looks up what exists, and keeps the answers. Each source is read in one of the `*Sources.cs` files |
| [server/CuratorService.cs](server/CuratorService.cs), [CuratorController.cs](server/CuratorController.cs) | Run the checks and fetches in the background, and answer the page |
| [page/13-curator.js](page/13-curator.js), [16-curator.js](page/16-curator.js) | The page, and its button in the menu |
| [page/13-curator-options.js](page/13-curator-options.js), [13-curator-identify.js](page/13-curator-identify.js) | Options, and the window that finds another match |
| [page/13-curator-words.js](page/13-curator-words.js) | All wording |
| [tests](../../tests/README.md#modules-curator) | Every kind of problem in a small library, each source, and the page |
