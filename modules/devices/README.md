# Devices

Plays on another device, such as a TV, and watches together with others.

- **Play on a TV or another device**, under **More...** on the page of a title, lists every other device where Jellyfin is open, with a TV first. The one that is chosen plays that title, and what is played after it starts here again. The list keeps places for devices that are turned on later.
- **Devices**, at the foot of the menu, chooses one for everything. Play starts everything there from then on, and the button is lit and has its name.
- While something plays there, the bar at the bottom controls it: pause, 10 seconds back, 30 seconds forward, the next episode, the place in the film, the volume, subtitles and audio. It stays when the device goes on with the next episode. On a phone the bar opens into a remote control.
- **Continue on this device** goes on here from the same moment.
- **Google Cast** opens Jellyfin's own menu, as only Jellyfin's player can reach that.
- **Together** opens a group, or joins one of someone else. What anyone in a group plays starts for everyone, and so do pauses and jumps.
- What only this device can play stays here: TV Channels, the radio and trailers from other sites.
- **Devices** and **Together** are only in the mode Advanced, and nothing of this is offered in Ultra Basic. When Advanced is left, a device that was chosen for everything only goes on with what it plays, and so does the bar for it. A group is left.

## How It Works

Every app that is open has a session on the server, and the server passes on what is asked of it. Lounge asks the server what the chosen device does every two seconds while something plays there, every second after a button was pressed, and every five seconds otherwise, but not while Lounge is out of sight. Between two answers it counts on by itself. The device is remembered for as long as the window is open.

A device can take a few seconds to do what was pressed. Until then, for up to four seconds, the bar shows it as done. A device that is given another film can go on with the one before it for a while, and the bar says for up to fifteen seconds that the new one is starting. It also plays nothing until it has loaded the next episode, and a TV can first show what comes next. So the bar waits for the next episode: for up to thirty seconds at the end of one or after **Next**, and ten seconds otherwise. The server often does not know whether anything comes next, and then Lounge expects it after an episode and a song, but not after a film. Nothing is waited for any more when Lounge comes back into view.

Groups are Jellyfin's own [SyncPlay](https://jellyfin.org/docs/general/server/syncplay/). Jellyfin's player keeps everyone at the same moment, and Lounge only opens, joins and leaves groups. An administrator decides for each account whether it may control the devices of others, and whether it may open or join groups.

## In This Folder

| File | What it does |
|---|---|
| [page/16-devices.js](page/16-devices.js) | The list, the chosen device, and the bar that controls it |
| [page/16-together.js](page/16-together.js) | Groups |
| [page/09-devices.css](page/09-devices.css), [page/63-devices-phone.css](page/63-devices-phone.css) | How they look, on a computer and on a phone |
