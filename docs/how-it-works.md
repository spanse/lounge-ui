# How it works

Jellyfin's desktop app has no interface of its own. It opens the web interface that the server sends, inside a built-in browser. I made Lounge a server plugin for that reason: whatever the server sends is what the app and every browser show.

## From the server to the screen

1. Jellyfin sends its web page. `PageInjector.cs` adds one script tag to it on the way out. Jellyfin's files on disk are never changed.
2. That script, `start.js`, runs for everyone. It asks the server whether this account should see Lounge, and leaves televisions out. Phones and tablets can be left out in the plugin's settings.
3. If so, it loads the interface and shows it over Jellyfin's home page. Every other page stays Jellyfin's own.
4. To play something, Lounge asks the server to tell this app to play it. Jellyfin's own player does the rest. Its controls stay Jellyfin's own: `16-player.js` gives each button a name and an icon, and `50-player.css` arranges them in the theme. Both are taken off again when the film ends.

If any step fails, standard Jellyfin is shown.

## The parts

### `plugin/`: the server side, in C#

| | |
|---|---|
| `Plugin.cs`, `Registration.cs` | The plugin itself, its settings, and what it starts |
| `PageInjector.cs` | Adds the script tag to Jellyfin's page |
| `SkinFiles.cs`, `LoungeController.cs` | Hold the interface's files and send them |
| `settings.html` | The settings page in the dashboard |
| `Web.cs` | Reads other sites, no faster than each allows |
| `People.cs`, `PeopleController.cs` | Keep each account's theme and options |

### `skin/`: the interface, in plain JavaScript and CSS

| | |
|---|---|
| `start.js` | Decides whether to show Lounge, and loads the rest |
| `app/` | The interface, written with [Preact](https://preactjs.com) |
| `styles/` | Its stylesheet |
| `tank.js` | Draws the moving background and the glass panels with WebGL 2 |
| `moves.js` | The movement from one page to the next |
| `sounds.js` | Plays the theme's sounds, from notes or files |
| `fonts/`, `vendor/` | Fonts, and Preact |

I left out a JavaScript build step to keep the project simple. The files in `app/` are one script in parts, and those in `styles/` are one stylesheet in parts. The plugin joins each set **in the order of the file names**, so the numbers matter: a script can use what an earlier one defines as it loads, and a later style wins over an earlier one.

### `modules/`: features with a folder of their own

A module keeps its code, its files and its documentation together. The plugin builds in the C# of each module, and the JavaScript and CSS as part of the interface, in the order of the file names. They are in `loader` for Themes, and in `server` and `page` for other modules.

**[Themes](../modules/themes/README.md)**

| | |
|---|---|
| `loader/Themes.cs`, `ThemesController.cs` | Find the themes on the server and send their files |
| `loader/ThemeRules.cs` | Checks each theme against `theme.schema.json` whenever it is read |
| `loader/02-theme.js` | Fills in what a theme leaves out, and applies it. Nothing else reads a `theme.json` |
| `loader/08-clips.js`, `51-clips.css` | A theme's clips |
| `loader/14-theme-picker.js`, `21-theme-picker.css` | The themes in Lounge's settings, and what happens to someone's choices when they change theme |
| `loader/20-theme-options.css` | What each option looks like: poster shapes, corners, edges, buttons, and how icons move |
| `official/` | The official themes, installed in the plugin's own `themes/official`. Only themes there are marked as official |
| `examples/starter/` | Copied to the server's own themes folder as `_starter` when that folder is made |

These parts of Lounge use what a theme sets, and are not part of the module: `sounds.js` plays sounds, `tank.js` draws backgrounds and pointer trails, `start.js` shows the loading screen, and `settings.html` has the server's choice of theme.

**[Curator](../modules/curator/README.md#in-this-folder)** has the library checks in `server/`, and its page in `page/`. The button that opens it is in `16-app.js`, and its folder setting is in `settings.html`.

**[Picture of the day](../modules/picture-of-the-day/README.md#in-this-folder)** has the sources and the preparing of pictures in `server/`, and what is shown of it in `page/`. `16-app.js` puts it behind the page, and its Pexels key is in `settings.html`.

### `tests/`: unit tests and container tests

`tests/modules/` has a folder for each module, and `tests/core/` is for the rest of Lounge. Each keeps its `unit` and `container` tests apart. [Tests](../tests/README.md) says what they cover and how to run them.

### What each account has chosen

`People.cs` keeps a small file for each account in `lounge-settings`, in Jellyfin's data folder. A page reads it as it starts and when it comes back into view, and sends only what was changed. Everyone can read and change their own, and administrators everyone's. `SHARED` in `skin/app/15-memory.js` lists what is kept there. The rest is remembered by each browser.

## Phones and tablets

`start.js` marks a phone or tablet with `lounge-touch` on the page, and `03-options.js` tells two cases apart:

- **`touched()`**: a finger in place of a mouse. `60-touch.css` leaves out what only makes sense with a pointer.
- **`handheld()`**: a screen that is also too small for the menu beside the page. `16-app.js` then draws the bars at the top and bottom (`handBar`, `handTabs`), menus come up from the bottom, and `61-phone.css` puts everything in one column. The class is `l-phone`, with `l-flat` on its side and `l-short` when it is low.

`62-phone-player.css` does the same for the controls over a film. A theme needs nothing extra for any of this.

## Limits

- **An old browser.** Jellyfin Media Player 1.12 uses Chromium 83, from 2020. Newer CSS and JavaScript do not work there: `:has()`, container queries, `aspect-ratio`, `inset`, `gap` in flexbox, `??=`, `.at()` and others. Check changes in that app, not only in a current browser.
- **A transparent page.** The desktop app draws the video behind the page, so the page must stay transparent during playback.
- **WebGL 2.** Without it, Lounge shows blurred artwork in place of the moving background.
- **One Jellyfin series.** A plugin built for one series of Jellyfin does not load in another. Lounge is built for Jellyfin 12.
