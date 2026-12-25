# RadioPlayer

The radio stations of a town, played in Lounge. Enter a town, anywhere in the world, and its stations are listed with those nearby. **RadioPlayer** is in the menu, below TV Channels.

## Listening

| Button | What it does |
|---|---|
| A station | Plays it |
| Stop, Play | Stops it, and starts it again at what is on now |
| Volume | For the radio only, and kept on each device. Phones use their own buttons |
| Change town | Looks for another town. The town follows the account to its other devices |

- **The radio goes on while the library is looked at**, and also on Jellyfin's own pages. The menu says Playing.
- **It makes way for a film.** Whatever starts to play in Jellyfin stops it.
- When the connection breaks, it is made again. If that does not help, the page says that the station cannot be played.

## How Stations Are Found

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

1. **Directly**, from the station to this device. On a page with https, the station is asked for https as well.
2. **Through the server**, when the first way does not work: the app lacks the format, or the station has no https. Jellyfin's ffmpeg turns it into Opus, or MP3 where Opus cannot be played. This needs an account that may transcode audio, and 10 can listen this way at once.

## On the Server

- The server looks up towns and stations, and keeps the answers for an hour. The sources are sent the name of the town and where it is, and nothing about the account.
- Radio Browser is told when a station is played, as it asks for. That is how it knows which ones are popular.
- To play directly, a device contacts the station itself, as any radio app does.
- Pages send the id of a station and never an address. The server refuses stations whose address leads into its own network, and ffmpeg may not read files.

## In This Folder

| Folder or file | What it is |
|---|---|
| [server/RadioDirectory.cs](server/RadioDirectory.cs) | Asks the sources, tells towns apart, and puts the entries of one station together |
| [server/RadioService.cs](server/RadioService.cs) | Remembers the answers, and which addresses may be passed on |
| [server/Relay.cs](server/Relay.cs) | Passes a station on with ffmpeg |
| [server/RadioController.cs](server/RadioController.cs) | Answers the page |
| [page/16-radio.js](page/16-radio.js) | The player and the page |
| [tests](../../tests/README.md#modules-radioplayer) | Finding stations, and playing them on a real server |
