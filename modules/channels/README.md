# TV Channels

A program guide, as on cable TV, for when nobody knows what to watch. The channels are made from the library: there is no tuner, and nothing to set up. **TV Channels** is in the menu, below Collections.

## Watching

| Button                  | What it does                                                                                  |
| ----------------------- | --------------------------------------------------------------------------------------------- |
| Watch channel           | Joins what is on now, at the point it has reached. What follows in the guide plays after it   |
| Play from the beginning | Plays the chosen film or episode as usual, now or before it is on                             |
| Open                    | Opens its Title Page                                                                          |
| Earlier, Now, Later     | Moves the guide by an hour, up to a day ahead. The arrow keys go from one program to the next |

- **Everyone sees the same schedule.** What an account may not watch is shown as not available to it. A channel that would be mostly that is left out.
- **A channel does not count as watched.** It leaves Continue watching, watched marks and dates as they were. Play from the beginning counts as usual.
- The film or episode itself is played, by the same player as always, so quality, audio and subtitles are the same as from the library.
- Pausing or skipping puts someone behind or ahead of the schedule. Joining again catches up.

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

- The schedule is made 36 hours ahead and kept in `lounge-channels` in Jellyfin's data folder. What has a place keeps it, also after a restart. What is new in the library has its first chance about a day later.
- Themes follow the clock of the administrator who last opened the guide, as a server in a container often has no time zone.
- While a channel plays, Jellyfin saves how far it is. The server puts back what was there before each time.

## In This Folder

| Folder or file                                               | What it is                                                                |
| ------------------------------------------------------------ | ------------------------------------------------------------------------- |
| [server/Lineup.cs](server/Lineup.cs)                         | The channels, the themes, and what genres and ratings mean for them       |
| [server/Planner.cs](server/Planner.cs)                       | Chooses what is on next                                                   |
| [server/ChannelsService.cs](server/ChannelsService.cs)       | Reads the library, keeps the schedule, and makes the guide for an account |
| [server/Tuned.cs](server/Tuned.cs)                           | Keeps channels out of what has been watched                               |
| [server/ChannelsController.cs](server/ChannelsController.cs) | Answers the page                                                          |
| [page/16-channels.js](page/16-channels.js)                   | The guide                                                                 |
| [tests](../../tests/README.md#modules-tv-channels)           | The schedule, the guide, and joining a channel on a real server           |
