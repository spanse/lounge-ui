# Curator

Curator is for administrators, at the bottom of the left menu. It lists what is missing or wrong in the library: episodes, films and specials you do not have, files Jellyfin cannot show, unknown or doubtful matches, missing details and artwork, no English audio or subtitles, duplicates, and other problems. **Could Not Check** lists the titles a check had to skip, and why. It never changes anything.

## The checks

The checks are fixed rules in `plugin/Curator/`, run by the server after each library scan, once a day when the page is opened, or with **Check again**. Findings marked **Unconfirmed** come from rules that can be wrong. **Hide** puts a finding away for good.

## Sources

**Sources** sets where Curator looks up which episodes and films exist, in what order, and which are left out. **In order** uses the first source, and the next only for titles the first does not have or that do not match the files there. **All together** adds what the later ones list. Every missing entry links to its page on the source it was compared with.

| Source | For | Needs |
| --- | --- | --- |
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

Anime ids come from [Fribb/anime-lists](https://github.com/Fribb/anime-lists). The sources are sent ids, and names only where there is no id. Keys are kept in the plugin's settings on the server and are not sent back to the page.

## Limits

It cannot tell whether a dub or subtitle exists anywhere, whether a poster shows the right film, or what language an unlabelled track is in.

## Folders in Docker

With Docker Desktop on Windows, paths are shown as Windows knows them. If they show the container's folders instead, fill in **Folders outside the container** in the plugin's settings.
