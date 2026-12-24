# Picture of the Day

A background that changes each day: a picture, or a short video that repeats. Everyone can choose it in their Lounge settings, under **Background**.

## Choosing

|                            |                                                                                                                               |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Subjects                   | One or more. They take turns from one day to the next. **All** uses every subject                                             |
| Show another               | Goes on to the next one. It stays until the day is over                                                                       |
| Four minutes without input | Hides the page, so only the background is seen. The arrow keys go to the previous and the next one. Not on phones and tablets |

The author, the licence and a link to the source are always shown with it. Buttons and highlights take their colours from it.

A theme can start with it: see `background` and `pictureOfTheDay` in [Themes](../themes/README.md).

## Sources

| Source                                             | What is used                                                                 | Needs      |
| -------------------------------------------------- | ---------------------------------------------------------------------------- | ---------- |
| [Wikimedia Commons](https://commons.wikimedia.org) | Featured pictures that are in the public domain, CC0, CC BY or CC BY-SA      | Nothing    |
| [NASA](https://images.nasa.gov)                    | Its own photographs. Those that belong to others, and drawings, are left out | Nothing    |
| [Pexels](https://www.pexels.com)                   | Videos of 6 to 90 seconds                                                    | A free key |

To add videos, get a key at [pexels.com/api](https://www.pexels.com/api/) and enter it in the plugin's settings.

| Subject             | Pexels | Wikimedia Commons | NASA |
| ------------------- | ------ | ----------------- | ---- |
| Jellyfish           | ✓      | ✓                 |      |
| Aquariums and reefs | ✓      | ✓                 |      |
| Oceans and coasts   | ✓      | ✓                 |      |
| Landscapes          | ✓      | ✓                 |      |
| Wildlife            | ✓      | ✓                 |      |
| Space               |        | ✓                 | ✓    |
| Cities              | ✓      | ✓                 |      |
| Earth from above    | ✓      | ✓                 | ✓    |

## On the Server

- Nothing is fetched until someone chooses this background.
- The server fetches the pictures, so browsers never contact the sources. The sources are sent the search words and, for Pexels, the key.
- The first one of a day can take a minute. The last one is shown until then.
- Videos are cut to 20 seconds, and the end fades into the beginning. They are saved as VP9 at 1080p, without sound.
- The last 24 are kept, in `lounge-daily` in Jellyfin's data folder.
- If a source does not answer, the next one is used. If none does, the server waits 10 minutes before it asks again.

## In This Folder

| Folder or file                                            | What it is                                                                            |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| [server/DailySources.cs](server/DailySources.cs)          | The subjects, their search words, and what is taken from each source                  |
| [server/DailyService.cs](server/DailyService.cs)          | Chooses one for each day, fetches it, and prepares it with Jellyfin's ffmpeg          |
| [server/DailyController.cs](server/DailyController.cs)    | Answers the page, and sends the files                                                 |
| [page/13-daily.js](page/13-daily.js)                      | Shows it, credits it, and has its part of the settings                                |
| [tests](../../tests/README.md#modules-picture-of-the-day) | Each source, how one is chosen, and a real server that prepares a picture and a video |
