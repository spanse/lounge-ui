# Radio Player

Stations made from the music in your library, and internet radio. **Radio Player** is in the menu, below TV Channels, and has a page for each:

- **Your stations:** nothing has to be set up. Lounge makes stations out of what there is a lot of, such as Rock, The 80s or 80s Rock. Playlists with music are stations too. They are in a guide like that of [TV Channels](../channels/README.md): the stations below each other, and their songs from left to right.
- **Internet radio:** set a location, anywhere in the world, and the stations of that town are listed with those nearby. What is chosen as a favourite comes first.

**Radio Player** in Lounge's settings can leave only one of the two. With only **Your stations**, it is in the menu when there is a music library. Each account has its own choice, and an administrator can change it for someone else.

## Listening

| Button | What it does |
|---|---|
| The name of a station | Plays it. The one that plays has a bright edge |
| A song in the guide | Chooses it, and shows who it is by and when it is on |
| Listen, Stop | Joins the station at what is on now, and stops it |
| Skip | Goes on to the next song, on your stations |
| Earlier, Now, Later | Moves the guide by a quarter of an hour, up to an hour and a half ahead. The arrow keys go from one song or station to the next |
| Favourite | Keeps a station of internet radio at the top. Up to 60 for each account, on all its devices |
| Set Location | Looks for a town, written as `Town, Province`. A state, region or country works too, and so do most short names: `Springfield, IL` or `Rome, Italy`. The town follows the account to its other devices |

- **The line down the guide is the time now,** and what is on now has a colour of its own.
- **After Skip you are ahead of the guide.** The top of the page always says what you hear.
- **Internet radio has no times,** as nobody publishes what those stations will play. Each has a row that says what is known about it.
- On a phone, each station shows the song that is on and the one that follows. Pressing it plays it.
- The volume is in the bar at the bottom. It is for the radio only, and kept on each device. Phones use their own buttons.
- **The radio goes on while the library is looked at**, and also on Jellyfin's own pages. The bar at the bottom says what plays, and stops it.
- **It makes way for a film.** Whatever starts to play in Jellyfin stops it.
- When the connection breaks, it is made again. If that does not help, the page says that the station cannot be played.

## Stations From Your Library

As with TV Channels, a station is always on: it starts with the song that is on now, at the point it has reached, and everyone who may hear the same music hears the same. What is played this way does not count as played in Jellyfin.

| Station | What it plays | How many |
|---|---|---|
| Lounge Mix | Everything but holiday music, music for children and what is spoken. Needs 3 songs | 1 |
| Kinds, such as Rock or Jazz & Blues | Genres that belong together, also in German, French, Spanish, Italian, Dutch and Portuguese | Up to 10 |
| Decades, such as The 80s | By the year of the song | Up to 7 |
| Both, such as 80s Rock | A kind in a decade | Up to 5 |
| Genres of your own | Under the name that your library gives them | Up to 7 |
| New Arrivals | Added in the last 60 days | 1 |
| Holidays | From November 20 to the end of December | 1 |
| For Children | Children's music | 1 |
| Playlists | Each one with 3 songs or more that the account may see, in a mixed order | All |

- Except for Lounge Mix and playlists, a station needs 20 songs, an hour and 4 artists. There are up to 24, without playlists. One that is nearly the same as another is left out.
- One artist is never a station, and has no more than a third of one.
- Every song is heard once before any comes back, and about half of the others are always heard in between.
- Songs under 30 seconds or over 20 minutes are left out.
- Stations follow the library: new ones are made when somebody opens Radio Player and the last ones are 15 minutes old.
- **To choose an album or an artist,** open [Music](../music/README.md).

## How Public Stations Are Found

| Source | What it is used for | Needs |
|---|---|---|
| [Open-Meteo](https://open-meteo.com/en/docs/geocoding-api) | Towns with that name, where they are, and what they are called in their own country. Its places come from [GeoNames](https://www.geonames.org) | Nothing |
| [Radio Browser](https://www.radio-browser.info) | Stations and their addresses. A public directory that anyone can add to | Nothing |

- A station belongs to a town when its name says so or when it is within 25 km. Those up to 100 km away are listed as nearby, or up to 300 km when there are fewer than five in all.
- Stations are looked for with the English name of the town and with its own: Rome and Roma.
- Many stations are in the directory several times. They are listed once, with the best address first, and the others are used when that one does not work.
- Stations that the directory could not reach at its last check are left out.
- **A station that is missing** can be added at [radio-browser.info](https://www.radio-browser.info/add), with the town in its name or its place on the map. It then appears in Lounge too.

## How It Is Played

A song of the library is played as the file is. When the app cannot play its format, Jellyfin turns it into MP3, which needs an account that may transcode audio.

A public station is played in one of two ways:

1. **Directly**, from the station to this device. On a page with https, the station is asked for https as well.
2. **Through the server**, when the first way does not work: the app lacks the format, or the station has no https. Jellyfin's ffmpeg turns it into Opus, or MP3 where Opus cannot be played. This needs an account that may transcode audio, and 10 can listen this way at once.

## On the Server

- With **Your stations** in the settings, no other site is asked.
- The server looks up towns and stations, and keeps the answers for an hour. The sources are sent the name of the town and where it is, and nothing about the account.
- Radio Browser is told when a station is played, as it asks for. That is how it knows which ones are popular.
- To play directly, a device contacts the station itself, as any radio app does.
- Pages send the id of a station and never an address. The server refuses stations whose address leads into its own network. That holds for every connection that ffmpeg makes for a station, also after a redirect and for the parts of a list, as all of them go through a gate in the plugin. Ffmpeg may not read files.

## In This Folder

| Folder or file | What it is |
|---|---|
| [server/MusicStations.cs](server/MusicStations.cs) | Makes stations out of songs, and works out what is on |
| [server/MusicService.cs](server/MusicService.cs) | Reads the music that an account may hear |
| [server/RadioDirectory.cs](server/RadioDirectory.cs) | Asks the sources, tells towns apart, and puts the entries of one station together |
| [server/RadioService.cs](server/RadioService.cs) | Remembers the answers, and which addresses may be passed on |
| [server/Relay.cs](server/Relay.cs) | Passes a station on with ffmpeg |
| [server/Gate.cs](server/Gate.cs) | The only way out for ffmpeg, which leads to the internet and not into the server's own network |
| [server/RadioController.cs](server/RadioController.cs) | Answers the page |
| [page/16-radio.js](page/16-radio.js) | The player and the page |
| [tests](../../tests/README.md#modules-radioplayer) | Finding stations, and playing them on a real server |
