# Music

The music of the library, with pages of its own and a player. **Music** is in the menu when the server has a music library that the account may see.

## The Pages

| Page | What it has |
|---|---|
| Overview | Shuffle all music, the albums that were added last, and the songs that were played last and most |
| Albums, Artists | All of them as covers, with the letters down the right side when there are many |
| Songs | Every song, read bit by bit |
| Genres | Each leads to its albums |
| Playlists | Those with music. They open like any other playlist, and are changed there |
| Favourites | Artists, albums and songs with a heart |

- **An album** has its songs in order, and leads to its artist, its genres and similar albums.
- **An artist** has what is played most, albums, the albums of others with a part in them, and similar artists.
- Albums, artists and songs can be sorted, and each device remembers how.
- **Search** finds artists, albums and songs, beside titles and people.
- In Ultra Simple there are Albums, Artists, Playlists and Favourites, without sorting and without what can be done beyond playing.

## Playing

Pressing a song plays the list that it is in from there on. While something plays, there is a bar at the bottom of every page.

| Button | What it does |
|---|---|
| The song | Opens the page with the queue and the lyrics |
| Shuffle | Mixes what is still to come. Pressed again, the queue has its own order back |
| Previous | Back to the beginning of the song, or to the one before in its first 4 seconds |
| Repeat | Off, the queue, or this song |
| Stop | Ends it, and takes the bar away |

**More** beside a song, an album, an artist or a genre has Play next, Add to queue, Instant mix, Add to playlist, and the way to Jellyfin's own page. In the queue, songs can be moved and removed, and all of it can be saved as a playlist.

- On a phone the bar has only Play and Next. The rest is on the page that the song opens.
- The radio and a film make the music stop, and music stops the radio.
- Lyrics are shown when Jellyfin has them. With times in them, they follow the song.

## How It Is Played

Jellyfin's own player makes the sound. So plays are counted, formats that the app lacks are converted, media keys and a locked phone work, and other apps can see and control what plays.

- Lounge keeps the queue. It gives the player up to 200 songs at once, and more when it gets there.
- When the queue was changed, the player is given the new one as the current song ends. That can make a short pause between those two songs.
- Music that was started on one of Jellyfin's own pages is taken over when Lounge is opened.
- While this app controls another device, Jellyfin's own bar is shown.

## In This Folder

| File | What it is |
|---|---|
| [page/16-music-player.js](page/16-music-player.js) | The queue, and what tells Jellyfin's player what to do |
| [page/16-music.js](page/16-music.js) | The pages |
| [page/16-music-queue.js](page/16-music-queue.js) | The bar, the queue and the lyrics |
| [tests](../../tests/README.md#modules-music) | The queue, and all of it on a real server |
