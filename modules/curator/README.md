# Curator

Curator lists what is missing or wrong in the library. It is a page for administrators, at the bottom of the left menu. It uses fixed rules, and never changes anything in the library.

## What It Finds

| List | What is in it |
|---|---|
| Missing episodes, films and specials | What a source lists and the library does not have |
| Coming soon | Announced episodes in the next 90 days, and films in the next 12 months |
| On Disk & Not In Library | Archives that were not extracted, videos that Jellyfin skipped, and discs |
| Unidentified & Misidentified | Titles with no match, or with a match that does not fit the file's name, year, length or numbers. Episodes under the wrong season |
| Missing details, Missing artwork | No description, episode number or poster, or a file name shown as the title |
| No English audio, No English subtitles | Also files whose label is missing or looks wrong |
| Low resolution, Duplicates | Below 720p, and more than one file for the same title |
| Other problems | Unreadable files, unfinished downloads (also those that already have their full size), files that are gone |
| Could Not Check | Titles that a check had to skip, and why |

- **Unconfirmed** marks a finding from a rule that can be wrong.
- **New** marks what was first found in the last 7 days.
- **Hide** puts a finding away for good. It is then under Hidden.

## When It Checks

After each library scan, once a day when the page is opened, or with **Check again**. The result is kept over a restart.

## Sources

**Sources** sets where Curator looks up which episodes and films exist, and in what order.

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
- Keys are kept in the plugin's settings on the server, and are not sent back to the page.

## Limits

It cannot tell whether a dub or subtitle exists anywhere, whether a poster shows the right film, or what language an unlabelled track is in.

Unfinished downloads are found by reading a little of each large video from the last 3 days, once. One that is nearly complete can be missed.

## Folders in Docker

With Docker Desktop on Windows, paths are shown as Windows knows them. If they show the container's folders instead, fill in **Folders outside the container** in the plugin's settings.

## In This Folder

| Folder or file | What it is |
|---|---|
| [server/Checks.cs](server/Checks.cs) | Reads the library once, and runs every check |
| [server/Rules.cs](server/Rules.cs) | The rules for names, numbers and languages |
| [server/Disk.cs](server/Disk.cs), [HostPaths.cs](server/HostPaths.cs) | Read the media folders, and find the Windows folder behind each |
| [server/Guide.cs](server/Guide.cs) | Looks up what exists, and keeps the answers. Each source is read in one of the `*Sources.cs` files |
| [server/CuratorService.cs](server/CuratorService.cs), [CuratorController.cs](server/CuratorController.cs) | Run the checks in the background, and answer the page |
| [page](page) | The page and its styles. All wording is in [13-curator-words.js](page/13-curator-words.js) |
| [tests](../../tests/README.md#modules-curator) | Every kind of problem in a small library, each source, and the page |
