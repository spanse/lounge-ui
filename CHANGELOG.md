# Changelog

## 1.12.0.0

- **TV Channels** is new in the menu: a program guide made from the library, with up to 100 channels: 30 themed ones, and up to 70 groups made from what a library has a lot of, such as 80s Action Heroes or Time Travel. How they are made is in [its own page](docs/tv-channels.md). It has a theme every evening and two weeks planned ahead. A channel starts what is on now at the point it has reached, and does not count as watched. What stays chosen for 4 seconds plays in the preview. When a channel keeps stopping, a small window says why, and can pause it for a moment or lower the quality with Jellyfin's own menu. **Notify me 5 minutes before** reminds of a program in the guide. While it plays there are only audio, subtitles, the volume and the way back to the guide, and the quality while it is lowered. Each program starts in the account's language, with subtitles only when it is not spoken.
- **Music** is new in the menu, and opens in Lounge instead of on Jellyfin's own pages. It has albums, artists, songs, genres, playlists and favourites, a page for each album and artist, sorting, instant mixes and lyrics. While something plays, a bar at the bottom of every page has what every player has: previous, next, shuffle, repeat, the place in the song and the volume. The queue can be changed and saved as a playlist. Search finds music too. Jellyfin's own player still makes the sound, so plays are counted and media keys work.
- **Radio Player** is new in the menu, with two pages. **Your stations** are made from the music in the library, such as Rock, The 80s or 80s Rock, and from playlists. They are always on, and have a guide like that of TV Channels, with the songs of the next hour and a half. They do not count as played. **Internet radio** has the stations of a town and those nearby and keeps favourites. Lounge's settings can leave only one of the two. The radio goes on while the library is looked at, and stops for a film.
- **Playlists** are a part of the library now, below Collections, and open in Lounge instead of on Jellyfin's own page. A playlist lists its films and episodes in their order, and plays from any of them. **Edit** changes the order, removes, renames and deletes. What was removed can be put back until Done is pressed.
- **Accessible (Minimal)** is a new official theme: plain dark panels, letters made for people with low vision, more space, and one colour for whatever is selected.
- **Deep Space** is now an official theme, installed with Aquarium and Default.
- **Themes are official, standard or non-standard**, with an icon for it in the settings. The official ones are those that come with Lounge. Only a non-standard theme can have a stylesheet of its own, and it is not checked.
- **Every standard theme is checked in full.** Anything misspelled, missing or out of range is listed for administrators under the themes in Lounge's settings.
- **More for themes to change without a stylesheet:** how solid and how frosted the panels are, a line around them, the colour of titles and headings, and the bookcase.
- A button gradient in the main `colours` of a theme now works. It was ignored before.
- **Standard themes cannot make text hard to read.** Lounge no longer uses colours that would make text hard to read, and darkens very bright backgrounds.
- **Lounge's settings use more of the width of the window**, with smaller buttons and shorter texts. Nothing moves any more when something else is chosen. Choosing another background no longer scrolls the page to its top.
- The button **Show only the background** is gone. The background is still shown on its own after four minutes without input.
- **Opening an episode no longer makes the page jump.** Its space is there from the start, as empty outlines, and is the same for every episode. The page no longer scrolls back to its top when an episode is closed.
- **An opened episode has Read more** when its description is long. The rest of it could not be read.
- **Double Click Protection** is a new setting for people who click everything twice. The second click is ignored, for a time that a slider sets from 0.2 to 1 second. It also covers the buttons over a film. It is on at 0.2 seconds, and everyone can change it or turn it off.
- **Ultra Simple** is a new setting that leaves only what is needed to find something and play it. The menu has no Libraries, Genres or More in Jellyfin, everything is sorted from A to Z, and the buttons for Info, sorting, **More...** beside Play, and Details are gone. An opened episode has no Download or Play from the start. What was chosen there comes back when it is turned off.
- **Lounge's settings are divided into Accessibility and Look & Feel.** **Accessible Defaults** sets everything under Accessibility with one press, and can be undone. Hardware acceleration is only a badge at the top.
- **Lounge's settings open straight from the menu**, under Settings. Back returns to where you were.
- Lounge's settings no longer close by themselves right after they open from Jellyfin's Settings page on a slow computer.
- **Revert To Defaults** in Lounge's settings returns a theme to the way it came, and can itself be undone.
- **The volume slider over a film is easier to use.** It is longer and answers over the whole height of the bar. The handle still grows when it is pointed at, but no longer flickers at its edge. Over a TV channel, it no longer lets go in the middle.
- **The volume is even from quiet to loud.** Below about 60 films and music were nearly silent, because Jellyfin's players cube the number. Now 50 is half as loud as 100. The same number is louder than before, except at 100.
- The library's view can also be chosen in the settings, so an administrator can set it for someone else. **Clutter** is now called **Spacing**.
- **The plugin's settings are grouped and reworded**, and Save is always in sight. They also list what is wrong with a theme, which was in Lounge's settings before.
- The plugin's settings can no longer be saved when they could not be loaded. That would have taken Lounge away from everyone.
- **Curator** finds archives that are not extracted when their parts are numbered from `part01`. It missed them before.
- **Curator** no longer takes files with the same number for copies when the titles in their names are different.
- **Curator finds more wrong matches.** It tells shows with the same name apart by the year in the folders and files below, understands names that start with the year such as `1970 - The Aristocats`, and says what to call a film that has no match. It no longer lists every episode as missing when the show itself is wrong or its files have no numbers.
- **Curator** also finds episodes under the wrong season, file names shown as titles, and downloads that are not finished although they have their full size and name.
- **Curator can put things right.** **Identify** searches for the right match of a title, by name or by a link, and uses the one that is chosen. **Fetch** lets Jellyfin look up missing details and artwork, for one title or a whole list. **Scan** lets it read the files of one series again after they were renamed. Then Curator checks again. It still changes nothing by itself.
- **Curator shows what is new.** What was found in the last 7 days is in a list of its own, and the button in the menu says how many titles that is since the last visit.
- **Whole lists of Curator can be hidden**, a search looks through every list, and finds folders too. What was solved or hidden stays in its place until another list is opened.
- **Curator's Options**, which were Sources, now also have the languages a title should have, the size that counts as low, and the libraries to check. It always looked for English before, and for 720p.
- **Curator finds many more problems:** formats that browsers and many devices cannot play, files without sound, episodes that were cut off, a dub or commentary that plays first, exact copies, series in more than one folder, films among series and episodes among films, folders without a video, and subtitle files that Jellyfin does not use. Also matches that are not out yet, placeholders such as "Episode 5" shown as titles, and missing genres, age ratings and background pictures.
- **Curator finds the numbers that Jellyfin misreads**, such as episode 1080 in `Show 1080p`, and no longer takes such files for other episodes.
- **Curator raises fewer false alarms.** It leaves alone versions that were put together by hand, folders that Jellyfin was told to ignore, titles in other languages, and episodes in the order of their discs. A match that was chosen by hand is no longer questioned.
- A source that takes too long, or one title that cannot be read, no longer ends the whole check of Curator. What it reads during a library scan is no longer shown.
- In windows narrower than 1750 pixels, Curator did not show how far its check was. It does now.
- **Sorting, and switching between categories, libraries, genres and collections, is smoother.** Titles that make room for others fly out past the nearest edge, each in a direction of its own, and only when all of them are gone do the others come in. In List they go straight up or down, one after the other, faster and faster. In Flow the whole row leaves upwards and the new one comes down.
- **Buttons no longer look like information.** Buttons are light and raised, and panels with information are dark and flat.
- **Sliders have a handle to hold.** It lights up, grows while it is held, and makes a sound at every step.
- **The bar of a film can be moved precisely.** Held further up the screen, its handle moves ever slower, and faster further down. The handle is a little smaller.
- **Scroll bars have one size everywhere.** Those in the menu and in the sorting list were too narrow to aim at.
- A film that stops as soon as it starts no longer opens Jellyfin's own page. Lounge stays where it is and says what happened.
- **Back works while a film is loading.** It stops the film and returns to the page in Lounge, also with the Back button of an Android phone. A film that takes long to load no longer opens Jellyfin's own page.
- **A film starts although the phone was asleep.** The app's connection to the server breaks then, and the command to play got lost. Lounge now notices and starts the film itself. If nothing starts at all, Lounge says so and no longer opens Jellyfin's own page.
- **Lounge's playback controls in the Android app.** That app has a player of its own that a theme cannot change, so Lounge uses the one in the page. The plugin's settings have a choice between the two, with what each is good at, and every phone can choose for itself.
- On a phone, a part of the library that is chosen while Lounge is still loading stays chosen.
- **On a phone, a title's page is shorter.** Shuffle, Trailer, Favourite, Watched and Rate are behind More.
- **On a phone, Bookshelf shows about twice as many titles**, and Flow shows all the information about a title.
- On a phone, Curator's bars for how much of a series is there stay within the screen.
- "3 daies ago" is now "3 days ago".
- **Picture of the day** saves its videos in the usual colour format. Computers and phones can now play them with their graphics chip, which takes less power.
- After another Pexels key is entered, the settings no longer say that it was not accepted.
- **Lounge is much lighter while nobody touches it.** An unseen loading animation kept every page being drawn at full speed, also Jellyfin's own. The moving light of a theme takes less than half the work and looks the same.
- A theme's picture, which drifts about a pixel a second, is drawn 20 times a second instead of 60 or more. With still backgrounds, Lounge no longer looks for changes in every frame of the screen.
- **Without hardware acceleration in the browser, the background does not move.** It is a still picture from the theme, or if the theme has none, one made from the chosen title. The moving one was rendered in software there, which kept one or more processor cores busy.
- **Lounge's settings show whether this device has hardware acceleration** for WebGL 2, which moving backgrounds need, in a badge at the top, and the name of its GPU further down. When an administrator changes the settings of someone else, they show the same for the last connected device of that person.
- When that is the artwork of the title, the buttons take their colours from it. They had those that a theme chose for its own background.
- An administrator whose own device cannot show a moving background can now still choose one for someone else.
- Lounge no longer reads the whole library again when it comes back into view, unless something in it has changed.
- **A theme can have a still picture beside each video.** It is shown when Background Detail is on Fast, which fetched the whole video before to show one frame of it, and on devices without hardware acceleration. Aquarium has them.
- **With hardware acceleration, the browser's compositor turns Flow** on its own, instead of a script in every frame. It moves as before, with less work for the CPU.
- Posters in Flow and Grid are fetched in the size they are shown in, which takes less memory.
- **Download for series.** The menu of a series offers each season and all of them, with the number of episodes and their size. An opened episode has its own Download button. Every episode is a file of its own, as in standard Jellyfin.
- **Every episode has its own audio and subtitles.** They are picked with buttons in the opened episode, where they were only listed before. Those at the top of a series are for the episode that Play or Resume starts, and now say which one that is.
- What was picked for one episode is no longer sent along with the next one after it was watched. That could keep the next one from starting.
- **Download works again.** It opened a page with an error, because Jellyfin 12 no longer accepts the kind of address that Lounge used.

## 1.11.0.0

First public release, for Jellyfin 12.

- **Four views:** Flow (carousel), Grid, List and Bookshelf, with filters, sorting and an A to Z bar.
- **Title pages** with versions, audio, subtitles, seasons, episodes, ratings, favourites, playlists and collections.
- **Playback controls** with a clear Back button and a name on every button.
- **Themes:** Aquarium and Default are included. Your own can change the icons, pictures, videos, pointer and sounds.
- **Phones and tablets** have a layout of their own.
- **Settings for each account** are kept on the server. Administrators can set them for someone else.
- **Curator** shows administrators what is missing or wrong in the library.
