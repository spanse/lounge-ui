# How it works

Jellyfin's desktop app has no interface of its own. It opens the web interface that the server sends, inside a built-in browser. I made Lounge a server plugin for that reason: whatever the server sends is what the app and every browser show.

## From the server to the screen

1. Jellyfin sends its web page. `PageInjector.cs` adds one script tag to it on the way out. Jellyfin's files on disk are never changed.
2. That script, `start.js`, runs for everyone. It asks the server whether this account should see Lounge, and leaves televisions out. Phones and tablets can be left out in the plugin's settings.
3. If so, it loads the interface and shows it over Jellyfin's home page. Every other page stays Jellyfin's own.
4. To play something, Lounge asks the server to tell this app to play it. Jellyfin's own player does the rest. Its controls stay Jellyfin's own: `16-player.js` gives each button a name and an icon, and `50-player.css` arranges them in the theme. Both are taken off again when the film ends. The volume is Jellyfin's too, but `08-loudness.js` evens out how loud each number is, as Jellyfin's players make everything below about 60 very quiet. If the connection that brings the server's command is broken, as it is after a phone has slept, `08-playback.js` gives the command to Jellyfin's page itself. The Android app also has a player outside the page, which is only used when it is chosen in the plugin's settings or on that phone.

If any step fails, standard Jellyfin is shown.

## The parts

### `core/`: everything that is not a feature of its own

`core/server/` is the plugin itself, in C#. `core/page/` is the interface, in plain JavaScript and CSS. [Core](../core/README.md) says what each file does, and how the files are joined.

### `modules/`: features with a folder of their own

A module keeps its code, its files and its documentation together. The plugin builds in the C# of each module, and the JavaScript and CSS as part of the interface, in the order of the file names. Each module has them in `server` and `page`, like the core.

**[Themes](../modules/themes/README.md)**

| | |
|---|---|
| `server/Themes.cs`, `ThemesController.cs` | Find the themes on the server and send their files |
| `server/ThemeRules.cs` | Checks each theme against `theme.schema.json` whenever it is read |
| `page/02-theme.js` | Fills in what a theme leaves out, and applies it. Nothing else reads a `theme.json` |
| `page/08-clips.js`, `51-clips.css` | A theme's clips |
| `page/14-theme-picker.js`, `21-theme-picker.css` | The themes in Lounge's settings, and what happens to someone's choices when they change theme |
| `page/20-theme-options.css` | What each option looks like: poster shapes, corners, edges, buttons, and how icons move |
| `official/` | The official themes, installed in the plugin's own `themes/official`. Only themes there are marked as official |
| `examples/starter/` | Copied to the server's own themes folder as `_starter` when that folder is made |

These parts of Lounge use what a theme sets, and are not part of the module: `sounds.js` plays sounds, `tank.js` draws backgrounds and pointer trails, `start.js` shows the loading screen, and `settings.html` has the server's choice of theme.

**[Curator](../modules/curator/README.md#in-this-folder)** has the library checks in `server/`, and its page in `page/`. `16-app-menu.js` shows its button, and `16-app-library.js` asks what is new in it. Its folder setting is in `settings.html`.

**[Picture of the day](../modules/picture-of-the-day/README.md#in-this-folder)** has the sources and the preparing of pictures in `server/`, and what is shown of it in `page/`. `16-app-background.js` puts it behind the page, and its Pexels key is in `settings.html`.

**[TV Channels](../modules/channels/README.md#in-this-folder)** has the schedule in `server/`, and the guide in `page/`. `16-app-menu.js` shows its button. To join a channel, the page asks the server what is on and how far it is, and then plays it as described above, with what follows after it.

**[Music](../modules/music/README.md#in-this-folder)** has only a `page/`, as Jellyfin's server already has everything it asks for. `16-app-menu.js` shows its button and `16-app.js` its bar. Jellyfin's own player makes the sound, and is told what to do within the page.

**[Devices](../modules/devices/README.md#in-this-folder)** has only a `page/`. It asks Jellyfin's server what other devices play and tells them what to do, and opens and joins its groups. `16-app-menu.js` shows its buttons, `16-music-queue.js` its bar in place of the one of music, and `start` in `16-app-library.js` sends what is played to the chosen device.

**[Radio Player](../modules/radio-player/README.md#in-this-folder)** finds stations in `server/` or makes them from the library, and plays them in `page/`. Its guide is the one of TV Channels, with songs for programs. `16-app-menu.js` shows its button. It has an audio player of its own, apart from Jellyfin's, which `16-app-library.js` and `17-start.js` stop when a film starts. Music and radio stop each other.

### `tests/`: unit tests and container tests

`tests/modules/` has a folder for each module, and `tests/core/` is for the rest of Lounge. Each keeps its `unit` and `container` tests apart. [Tests](../tests/README.md) says what they cover and how to run them.

### What each account has chosen

`People.cs` keeps a small file for each account in `lounge-settings`, in Jellyfin's data folder. A page reads it as it starts and when it comes back into view, and sends only what was changed. Everyone can read and change their own, and administrators everyone's. `SHARED` in `core/page/app/15-memory.js` lists what is kept there. The rest is remembered by each browser.

The same file has the account's last connected device: its name and app, as Jellyfin has them, whether it has hardware-accelerated WebGL 2, and what renders WebGL there. A page reports this a few seconds after Lounge comes into view (`connected` in `16-app-accounts.js`), and a badge at the top of the settings tells the account itself and administrators whether it has. The file is only written when the device or its answer changes, or after an hour.

### Hardware acceleration

`tank.js` asks the browser for a WebGL 2 context with `failIfMajorPerformanceCaveat`, and looks at the name of its renderer (`UNMASKED_RENDERER_WEBGL`). A software renderer, such as SwiftShader or llvmpipe, does not count. When no moving background has asked yet, a worker does so once nobody has done anything for three seconds, because making the first context can hold up a page for seconds. Without hardware acceleration there is no moving background: it is a still picture of the theme, or one that `05-colours.js` paints from the artwork of the chosen title. This says nothing about the decoding of films, which the browser and the player decide on their own.

## Phones and tablets

`start.js` marks a phone or tablet with `lounge-touch` on the page, and `03-options.js` tells two cases apart:

- **`touched()`**: a finger in place of a mouse. `60-touch.css` leaves out what only makes sense with a pointer.
- **`handheld()`**: a screen that is also too small for the menu beside the page. `16-app-phone.js` then draws the bars at the top and bottom (`handBar`, `handTabs`), menus come up from the bottom, and `61-phone.css` puts everything in one column. The class is `l-phone`, with `l-flat` on its side and `l-short` when it is low.

`62-phone-player.css` does the same for the controls over a film. A theme needs nothing extra for any of this.

## Limits

- **An old browser.** Jellyfin Media Player 1.12 uses Chromium 83, from 2020. Newer CSS and JavaScript do not work there: `:has()`, container queries, `aspect-ratio`, `inset`, `gap` in flexbox, `??=`, `.at()` and others. Check changes in that app, not only in a current browser.
- **A transparent page.** The desktop app draws the video behind the page, so the page must stay transparent during playback.
- **WebGL 2.** Without it, Lounge shows blurred artwork in place of the moving background.
- **One Jellyfin series.** A plugin built for one series of Jellyfin does not load in another. Lounge is built for Jellyfin 12.
