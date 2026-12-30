# Devices

Plays on another device, such as a TV, and watches together with others.

- **Devices**, at the foot of the menu, lists every other device where Jellyfin is open, with a TV first. The one that is chosen is where Play starts everything from then on, and the button is lit and has its name. The list keeps places for devices that are turned on later.
- While something plays there, the bar at the bottom controls it: pause, 10 seconds back, 30 seconds forward, the next episode, the place in the film, the volume, subtitles and audio. On a phone the bar opens into a remote control.
- **Continue on this device** goes on here from the same moment.
- **Google Cast** opens Jellyfin's own menu, as only Jellyfin's player can reach that.
- **Together** opens a group, or joins one of someone else. What anyone in a group plays starts for everyone, and so do pauses and jumps.
- What only this device can play stays here: TV Channels, the radio and trailers from other sites. Ultra Simple has neither button.

## How It Works

Every app that is open has a session on the server, and the server passes on what is asked of it. Lounge asks the server what the chosen device does every two seconds while something plays there, and every five seconds otherwise, but not while Lounge is out of sight. Between two answers it counts on by itself. The device is remembered for as long as the window is open.

Groups are Jellyfin's own [SyncPlay](https://jellyfin.org/docs/general/server/syncplay/). Jellyfin's player keeps everyone at the same moment, and Lounge only opens, joins and leaves groups. An administrator decides for each account whether it may control the devices of others, and whether it may open or join groups.

## In This Folder

| File | What it does |
|---|---|
| [page/16-devices.js](page/16-devices.js) | The list, the chosen device, and the bar that controls it |
| [page/16-together.js](page/16-together.js) | Groups |
| [page/09-devices.css](page/09-devices.css), [page/63-devices-phone.css](page/63-devices-phone.css) | How they look, on a computer and on a phone |
