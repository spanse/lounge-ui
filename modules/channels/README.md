# TV Channels

A program guide, as on cable TV, for when nobody knows what to watch. The channels are made from the library: there is no tuner, and nothing to set up. **TV Channels** is in the menu, below Collections.

## Watching

| Button              | What it does                                                                                  |
| ------------------- | --------------------------------------------------------------------------------------------- |
| Watch channel       | Joins what is on now, at the point it has reached. What follows in the guide plays after it   |
| Earlier, Now, Later | Moves the guide by an hour, up to a day ahead. The arrow keys go from one program to the next |

- **Everyone sees the same schedule.** What an account may not watch is shown as not available to it. A channel that would be mostly that is left out.
- **A channel does not count as watched.** It leaves Continue watching, watched marks and dates as they were.
- The film or episode itself is played, by the same player as always, so quality, audio and subtitles are the same as from the library.
- **While a channel plays there are few controls:** audio, subtitles, the volume, and **Return to Program Guide (Back)**. A click on the picture or a key does not pause or move it, and a double click still changes to full screen. If something else pauses it, such as a phone call, a Play button appears.
- **Every program starts in the account's own language**, which is its preferred audio language in Jellyfin's settings, or English. Without that audio it is in English, and without both as the file has it. Subtitles are only on when the audio is in another language than the account's, and there are some in the account's language. Something else can be chosen for one program at a time.

## Channels

One is shown when the library has at least 3 titles and 8 hours for it.

| Number   | Channel                                                                               | What is on it                                        |
| -------- | ------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| 2        | Lounge Mix                                                                            | Everything, by the time of day                       |
| 3        | Movie Channel                                                                         | Films only, by the time of day                       |
| 4        | Marathon                                                                              | One series a day, in order, from 6 in the morning    |
| 10 to 16 | Comedy, Drama, Action & Adventure, Sci-Fi & Fantasy, Crime & Mystery, Horror, Romance | By genre, without anime and documentaries            |
| 20 to 24 | Cartoons, Anime, Family, Documentary, Reality & Shows                                 | By genre. Family only has what is rated for children |
| 30 to 33 | Classics, The 80s, The 90s, The 00s                                                   | By year                                              |

Lounge Mix and Movie Channel have themes:

| Time           | Theme                                                                                             |
| -------------- | ------------------------------------------------------------------------------------------------- |
| 6:00 to 12:00  | Easy Morning, and Weekend Cartoons on Saturday and Sunday                                         |
| 18:00 to 23:00 | Sunday Cinema, Comedy Night, Mystery Night, Sci-Fi Night, Drama Night, Action Night, Family Night |
| 23:00 to 6:00  | Late Night: horror, crime and science fiction                                                     |

- What is rated for adults is not on from 6:00 to 18:00, unless a channel has nothing else.
- Series go on where they were last on that channel, about an hour at a time. Their first time starts with one of their seasons.
- A film rests for a week and a series for most of a day, unless there is too little to choose from.
- Specials, clips under 2 minutes, disc images and files over 5 hours are left out.

## On the Server

- **Plan the TV Channels**, under Dashboard > Scheduled Tasks, runs once a day and when the server starts. It keeps the next two weeks filled, with two days to spare. The first time waits until someone opens the guide, if the server does not know its time zone.
- The schedule is kept in `lounge-channels` in Jellyfin's data folder. What has a place keeps it, also after a restart, so what is new in the library first comes up after about two weeks.
- When something leaves the library, something else of about the same length takes its place. When its file was only replaced, a series shows the same episode.
- Themes follow the clock of the administrator who last opened the guide, or of whoever opened it first, as a server in a container often has no time zone.
- While a channel plays, Jellyfin saves how far it is. The server puts back what was there before each time.

## In This Folder

| Folder or file                                               | What it is                                                                |
| ------------------------------------------------------------ | ------------------------------------------------------------------------- |
| [server/Lineup.cs](server/Lineup.cs)                         | The channels, the themes, and what genres and ratings mean for them       |
| [server/Planner.cs](server/Planner.cs)                       | Chooses what is on next                                                   |
| [server/ChannelsService.cs](server/ChannelsService.cs)       | Reads the library, keeps the schedule, and makes the guide for an account |
| [server/Tracks.cs](server/Tracks.cs)                         | Chooses audio and subtitles                                               |
| [server/Tuned.cs](server/Tuned.cs)                           | Keeps channels out of what has been watched                               |
| [server/PlanTask.cs](server/PlanTask.cs)                     | The daily task                                                            |
| [server/ChannelsController.cs](server/ChannelsController.cs) | Answers the page                                                          |
| [page/16-channels.js](page/16-channels.js)                   | The guide, and what the player leaves out while a channel is on           |
| [tests](../../tests/README.md#modules-tv-channels)           | The schedule, the guide, and joining a channel on a real server           |
