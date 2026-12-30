# Core

The core is everything in Lounge that is not a feature of its own: starting, the pages with the library, playing, settings, and what each account has chosen. The [modules](../modules) build on it.

[How it works](../docs/how-it-works.md) follows a page from the server to the screen, and lists the limits.

## The Order of the Files

There is no JavaScript build step. The files in `page/app/` are one script in parts, and those in `page/styles/` are one stylesheet in parts. The plugin joins each set with those of the modules, **in the order of the file names**. So the numbers matter: a script can use what an earlier one defines as it loads, and a later style wins over an earlier one.

`App` is one class in several files. `16-app.js` has its state and the page around it, and each `16-app-….js` adds the methods for one part. Two methods with the same name stop Lounge from loading, and the tests find that first.

## In This Folder

### `server/`: the plugin, in C#

| File | What it is |
|---|---|
| [Plugin.cs](server/Plugin.cs), [Registration.cs](server/Registration.cs) | The plugin itself, its settings, and what it starts |
| [PageInjector.cs](server/PageInjector.cs) | Adds the script tag to Jellyfin's page |
| [PageFiles.cs](server/PageFiles.cs), [LoungeController.cs](server/LoungeController.cs) | Hold the interface's files and send them |
| [People.cs](server/People.cs), [PeopleController.cs](server/PeopleController.cs) | Keep each account's theme and options, and its last connected device |
| [Web.cs](server/Web.cs) | Reads other sites, no faster than each allows |
| [settings.html](server/settings.html) | The settings page in the dashboard |

### `page/`: the interface, in plain JavaScript and CSS

| File or folder | What it is |
|---|---|
| [start.js](page/start.js) | Decides whether to show Lounge, and loads the rest |
| [app](page/app) | The interface, written with [Preact](https://preactjs.com) |
| [styles](page/styles) | Its stylesheet |
| [tank.js](page/tank.js) | Draws the moving background and the glass panels with WebGL 2 |
| [moves.js](page/moves.js) | The movement from one page to the next |
| [sounds.js](page/sounds.js) | Plays the theme's sounds, from notes or files |
| [fonts](page/fonts), [vendor](page/vendor) | Fonts, and Preact |

### `page/app/`

| File | What it is |
|---|---|
| `01` to `05` | Icons, options, small helpers and colours |
| `06-background.js` | What is behind the page |
| `07-library.js`, `08-playback.js` | Reading the library, and playing something |
| `08-loudness.js` | How loud each number on the volume slider is |
| `09-pictures.js`, `10-menus.js`, `10-dialog.js` | Posters, small menus, and windows over the page |
| `11-flow.js`, `11-shelf.js` | The Flow and Bookshelf views |
| `12-title.js`, `12-title-….js` | The Title Page, its pieces, scenes and extras, a whole season, and an opened episode |
| `12-list-menu.js` | What can be done with a whole collection or playlist |
| `13-playlist.js` | The page of a playlist, and changing what is in it |
| `13-episodes.js` | Episodes away from their series, for a search and the favourites |
| `14-sorting.js`, `14-filter.js`, `15-memory.js` | Sorting, what the library can be narrowed to, and what is remembered |
| `16-app.js`, `16-app-….js` | The page around everything: accounts, background, bar, episodes, filter, keys, library, menu, moving between pages, phones, playlists, settings and views |
| `16-player.js` | The Playback overlay |
| `17-start.js` | What `start.js` uses to show, pause and reset the interface |

[Its tests](../tests/README.md#core) are in `tests/core/`.
