# TV Channels

A program guide, as on cable TV, for when nobody knows what to watch. The channels are made from the library: there is no tuner, and nothing to set up. **TV Channels** is in the menu when there are films or series.

## Watching

| Button | What it does |
|---|---|
| Watch channel | Joins what is on now, at the point it has reached. What follows in the guide plays after it |
| Notify me 5 minutes before | On what comes later. Lounge says so when it is time, see [Reminders](#reminders) |
| The name of a channel | Chooses what is on there now, also when the guide shows another time |
| Earlier, Now, Later | Moves the guide by an hour, up to a day ahead. The arrow keys go from one program to the next |

- **The line down the guide is the time now.** What is on now has a colour of its own.
- When the guide is opened again, it is at the time now.
- **What stays chosen for 4 seconds plays in the preview,** silent and for up to 3 minutes: what is on now from where it is, and anything else from its beginning. It is not on phones or in narrow windows, and does not count as watched.
- **Everyone sees the same schedule.** What an account may not watch is shown as not available to it. A channel that would be mostly that is left out.
- **A channel does not count as watched.** It leaves Continue watching, watched marks and dates as they were.
- The film or episode itself is played, by the same player as always, so quality, audio and subtitles are the same as from the library.
- **While a channel plays there are few controls:** audio, subtitles, the volume, and **Return to Program Guide (Back)**. A click on the picture or a key does not pause or move it, and a double click still changes to full screen. If something else pauses it, such as a phone call, a Play button appears.
- **Nobody is moved back to the schedule.** The player joins at the right point and then goes on like any other. A slow start or a freeze leaves the viewer that far behind, and the next program still starts from its beginning.
- **A small window says when a channel keeps stopping,** after 15 seconds of freezing within 2 minutes. It stays for 15 seconds, and can pause the channel for 30 seconds, so that more of it is loaded first. **Lower quality** opens Jellyfin's own menu for it.
- **A Quality button is beside audio and subtitles while the quality is not Auto.** Jellyfin remembers the quality for everything that is played on the device, so films have it too. An account that may not have videos converted does not get this choice.
- **Every program starts in the account's own language**, which is its preferred audio language in Jellyfin's settings, or English. Without that audio it is in English, and without both as the file has it. Subtitles are only on when the audio is in another language than the account's, and there are some in the account's language. Something else can be chosen for one program at a time.

## Reminders

5 minutes before the program starts, a small window says so wherever the viewer is in Jellyfin, also over a film. It has a button that goes to the channel. A reminder is kept on the device it was set on, for that account, and only works while Jellyfin is open there.

A notification on the desktop comes with it where the app can show one:

| App | Notification on the desktop |
|---|---|
| Chrome, Edge, Firefox, Safari | Yes, once allowed, and only when Jellyfin is opened over https or on the server itself |
| Jellyfin Media Player and Jellyfin Desktop | No. The app does not pass them on |
| Jellyfin for Android and iOS | No. The built-in browsers do not have them |

## Channels

There can be 100. A small library gets fewer: every channel needs enough of its own to show. How the server decides, what very different libraries get, and what has to be looked after over the years is in [TV Channels: how they are made](../../docs/tv-channels.md).

### Themed: up to 30

These were thought out beforehand, each with a name for the parts of its day, such as VHS Night on The 80s. Unless the table says more, one needs 3 titles and 8 hours.

| Number | Channel | What is on it | What it needs |
|---|---|---|---|
| 2 | Lounge Mix | Everything, by the time of day | |
| 3 | Movie Channel | Films only, by the time of day | |
| 4 | Marathon | One series a day, in order, from 6 in the morning | |
| 5 | Acclaimed | Rated 7.8 or higher | 10 titles, 20 hours |
| 6 | Fresh | From this year or last year | 6 titles, 12 hours |
| 10 | Comedy | Comedies, short and long | |
| 11 | Sitcoms | Comedy series of up to 35 minutes | 20 hours |
| 12 to 17 | Drama, Action & Adventure, Sci-Fi & Fantasy, Crime & Mystery, Horror, Romance | By genre, without anime and documentaries | |
| 20 to 23 | Cartoons, Anime, Family, Documentary | By genre. Family only has what is rated for children | |
| 24 | Reality & Shows | Reality, talk and game shows | 2 titles, 20 hours |
| 25 | Music & Musicals | By genre | 5 titles, 9 hours |
| 30, 31 | Superheroes, Spies & Heists | By tags | 5 titles, 12 hours |
| 32 | Deep Space | By tags | 5 titles, 14 hours |
| 33 | Creature Feature | Zombies, vampires, dinosaurs, by tags | 6 titles, 12 hours |
| 34 | War & History | By genre | 5 titles, 12 hours |
| 35 | Westerns | By genre | 4 titles, 12 hours |
| 36 | World Cinema | From outside the English-speaking countries, without anime | 6 titles, 12 hours |
| 37 | Holidays | By tags. Only from November 20 to January 1 | 4 titles, 6 hours |
| 40 to 42 | Classics, The 80s, The 90s | By year. Classics is everything from before 1980 | |

Two of these with almost the same titles are one channel, the first of them. Tags come from TMDB. Without them, only names of titles count for the channels that go by tags.

### Dynamic: up to 70

These are made from what a library has a lot of. Each is a group of titles, listed in [server/Groups.cs](server/Groups.cs). None is about one series, one row of films that belong together, or one actor.

| Numbers | Made from | What one needs |
|---|---|---|
| 100 and up | A kind of show, such as Case of the Week or 90s TV | 4 series, 20 hours |
| 200 and up | What films are like, such as Quick Watch or Sequel Season | 8 films, 14 hours |
| 300 and up | Actors or directors who fit together, such as 80s Action Heroes, or those who are there most | 6 films by 3 of them, 10 hours |
| 400 and up | A subject, such as Time Travel or Martial Arts, by names and tags | 6 titles, 10 hours |
| 500 and up | Two genres, such as Romantic Comedy | 8 titles, 14 hours |
| 600 and up | A decade, or a genre in a decade | 8 titles, 14 hours |
| 700 and up | Studios or networks of the same kind, such as British Telly | 6 titles, 14 hours |
| 800 and up | A part of the world, such as European Tour | 5 titles, 10 hours |
| 900 and up | A genre that Lounge does not know, under its own name | 6 titles, 10 hours |

- **Not too much of the same:** films that belong together are a third of a channel at most, and those with the same actor half. The ones that people like least are left out.
- **The places are shared:** each kind gets one in turn, the best first, so that there are not 70 of one kind.
- **No two are nearly the same.** One that shares 70% with another is left out, and so is one with 70% of the whole library.
- **Not more than the library can carry:** there is one for every 4 titles at most.
- **They stay.** A channel keeps its number, and is only taken away when well below what it needs. They are looked at again once a day.

### What is on

- What is rated for 16 or older is not on from 6:00 to 18:00, unless a channel has nothing else.
- Themes: Lounge Mix and Movie Channel have another one every evening of the week, and the other themed channels have special evenings, such as The Sunday Film.
- Series go on where they were last on that channel, about an hour at a time. Their first time starts with one of their seasons.
- A film rests for a week and a series for most of a day, unless there is too little to choose from.
- Specials, clips under 2 minutes, disc images and files over 5 hours are left out.

## On the Server

- **Plan the TV Channels**, under Dashboard > Scheduled Tasks, runs once a day and when the server starts. It keeps the next two weeks filled, with two days to spare. The first time waits until someone opens the guide, if the server does not know its time zone.
- The schedule is kept in `lounge-channels` in Jellyfin's data folder. What has a place keeps it, also after a restart, so what is new in the library first comes up after about two weeks.
- When something leaves the library, something else of about the same length takes its place. When its file was only replaced, a series shows the same episode.
- Themes follow the clock of the administrator who last opened the guide, or of whoever opened it first, as a server in a container often has no time zone.
- The preview is a small video that the server makes with Jellyfin's ffmpeg while it is watched, two at a time at most. It uses the graphics card to read the film when Jellyfin's transcoding does. Only accounts that may transcode video see it, and some Dolby Vision films (profile 5) keep their picture.
- While a channel plays, Jellyfin saves how far it is. The server puts back what was there before each time. It goes by the device and by when each report came in, so the same film on another device counts as usual.
- The log says once a day which channels there are, and what the library lacks for more of them. See [how to read it](../../docs/tv-channels.md#how-to-see-what-is-out-of-date).

## In This Folder

| Folder or file | What it is |
|---|---|
| [server/Lineup.cs](server/Lineup.cs) | The themed channels, and what genres and ratings mean for them |
| [server/Dynamic.cs](server/Dynamic.cs) | Makes channels from what a library has |
| [server/Groups.cs](server/Groups.cs) | What those channels can be about |
| [server/Planner.cs](server/Planner.cs) | Chooses what is on next |
| [server/ChannelsService.cs](server/ChannelsService.cs) | Reads the library, keeps the schedule, and makes the guide for an account |
| [server/Tracks.cs](server/Tracks.cs) | Chooses audio and subtitles |
| [server/Tuned.cs](server/Tuned.cs) | Keeps channels out of what has been watched |
| [server/Viewings.cs](server/Viewings.cs) | Knows which device is on a channel, and until when |
| [server/Reports.cs](server/Reports.cs) | Knows which device a report comes from, and when it came in |
| [server/Preview.cs](server/Preview.cs) | Makes the moving picture of the chosen program |
| [server/PlanTask.cs](server/PlanTask.cs) | The daily task |
| [server/ChannelsController.cs](server/ChannelsController.cs) | Answers the page |
| [page/16-channels.js](page/16-channels.js) | The guide, and what the player leaves out while a channel is on |
| [page/16-channel-lag.js](page/16-channel-lag.js) | Sees that a channel keeps stopping |
| [page/16-channel-quality.js](page/16-channel-quality.js) | Opens Jellyfin's menu for the quality |
| [page/16-channel-menus.js](page/16-channel-menus.js) | Opens the menus out of their buttons |
| [page/16-channel-notes.js](page/16-channel-notes.js) | The small windows, and the reminders |
| [tests](../../tests/README.md#modules-tv-channels) | The schedule, the guide, and joining a channel on a real server |
