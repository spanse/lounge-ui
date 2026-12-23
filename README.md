<div align="center">

<img src="docs/icon.png" width="112" alt="">

# Lounge

**A rich, easy-to-use interface for [Jellyfin](https://jellyfin.org), on computers, phones and tablets.**

Jellyfin 12 · [GPL-3.0](LICENSE) · [Install](#install) · [Changelog](CHANGELOG.md)

[![A one-minute tour: the four views, sorting, the fixed menu, the question before Settings, the themes, standard Jellyfin beside Lounge, a browser and a phone, and Curator](docs/images/demo.webp)](docs/video/lounge-demo.mp4)

</div>

## Purpose

I've spent a good chunk of my life helping people work through difficulties navigating complex UIs. The Jellyfin apps have been no different. Many "accessible" options often stop at making text bigger and adding higher contrast themes. I wanted a complete re-work that enshrined the functionality of the UI without making it barebones and ugly.

The result is a redesign that follows a few simple rules. **No unforgiving misclicks, consistent element placement, clear feedback from actions, buttons should look like buttons, and navigation should be obvious.**

The redesign only affects the pages a watcher would see, and it only needs to be installed as a plugin on the server - no complicated install for the end users.

## A look around

### Four ways to browse

![The same library four times: Flow, a carousel of large posters. Grid, posters in rows. List, one title to a line with its details. Bookshelf, cases on wooden shelves with the chosen one pulled out](docs/images/views.jpg)

### Themes

![The same page in three themes: Aquarium, Default and Deep Space](docs/images/themes.jpg)

### Mobile

![Library View: Flow, Library View: Grid, Library View: Bookshelf, and the Title Page, on phones](docs/images/phone.jpg)

### Title Page

![A series, a film, the buttons behind More, and the details of an episode](docs/images/title.jpg)

### Settings, Curator, Search and Collections

![Lounge's settings, Curator, search results and collections](docs/images/more-pages.jpg)

### Playback overlay

![The controls over a film: a large Back button at the top, and labelled buttons along the bottom](docs/images/player.jpg)

[Picture credits](docs/images/CREDITS.md)

## Accessibility and ease of use

Small buttons, clickable words, and things that disappear and reload make it hard to tell what a click did, or how to get back. Lounge is not meant to be the fastest interface for someone who already knows their way around. It is meant to be **consistent, obvious, easy to learn and forgiving**.

### Big buttons that look like buttons

![Main buttons are 40 to 60 pixels tall. Descriptions expand with a button, not by clicking the text. Default Jellyfin puts several buttons on top of a poster, and Lounge puts them side by side below it](docs/images/ease-buttons.jpg)

### Easy to follow, and hard to get lost

![The menu stays in the same place on every page. The Back button is always at the top of it, and lights up when you can go back. Clicking Settings asks first, with Stay here as the main button](docs/images/ease-finding-the-way.jpg)

### Every action has a clear response

![Buttons and posters light up under the pointer. A click shows a ring, or bubbles in Aquarium. All user actions have an audio cue](docs/images/ease-feedback.jpg)

### Smooth animations the eye can follow

A page that reloads goes blank, and everything comes back somewhere else. In Lounge the poster moves to its new place, so there is always something to follow.

![Opening the same title side by side. Default Jellyfin goes blank and loads a new page. In Lounge the poster slides to its place while the details fade in](docs/images/ease-animations.webp)

## Features

**Library Views**
- Four views: Flow (carousel), Grid, List, and Bookshelf, where every title is a case on a shelf.
- Left side navigation bar that remains in place, acting as a visual anchor, and an easy way to return to a familiar view.
- A top navigation bar that includes additional viewing and sorting options.

**Phones and tablets**
- The same views, themes and settings, laid out for a small screen: the library along the bottom, Back, Search and Options at the top, and posters to swipe through.
- Works upright and sideways. A tablet with room for it has the same layout as a computer.

**Title Views**
- Includes all information available in the default Jellyfin design.
- High traffic elements are clear and visible.

**While Watching**
- A clear Back button, and labelled controls that always stay in the same place.
- The controls follow the chosen theme.

**Making it yours**, for each account, under **Settings > Lounge**
- [Themes](docs/themes.md): Aquarium, a neutral Default, or your own with your icons, pictures, videos and sounds. [Deep Space](examples/deep-space) is an example to start from.
- Background: the theme's own, a picture of the day, the title's own artwork, or a plain gradient.
- Clutter: a slider that adds empty space and shows fewer titles at once.
- Performance: less background detail and simpler posters, for slower computers. By default Lounge adapts by itself.
- Sounds and animations can be reduced, and sounds turned off.
- The choices follow the account from one computer to the next, and an administrator can make them for someone else.

**Looking after the library**
- [Curator](docs/curator.md) shows administrators what is missing or wrong: episodes, films, matches, artwork, languages, duplicates and more. It uses fixed rules and never changes anything in the library.

## Install

Lounge needs **Jellyfin 12**.

1. Open **Dashboard > Plugins**, go to the page for managing repositories, and add:
   ```
   https://raw.githubusercontent.com/spanse/lounge-ui/main/manifest.json
   ```
2. Install **Lounge** from the catalogue. The download is about 76 MB, nearly all of it footage.
3. Restart Jellyfin.
4. Open **Dashboard > Plugins > Lounge > Settings**, tick the accounts that should see Lounge, and save. Until then nobody sees a difference.
5. Reload the page, or close and reopen the desktop app.

<details>
<summary><b>Install by hand</b></summary>

Download the zip from [Releases](https://github.com/spanse/lounge-ui/releases), unpack it into a folder named `Lounge_1.11.0.0` inside Jellyfin's `plugins` folder, and restart Jellyfin. Then follow steps 4 and 5.

</details>

<details>
<summary><b>Turn it off or remove it</b></summary>

Untick an account to give it standard Jellyfin again. To remove Lounge altogether, uninstall the plugin and restart. Jellyfin's own files are never changed, so nothing is left behind in them.

</details>

### Where it works

| | |
|---|---|
| Jellyfin Media Player 1.12 on Windows | Tested |
| Chrome on a computer | Tested |
| Edge and other Chromium browsers | Should work, not tested |
| Firefox and Safari | Not tested |
| Android phones | Tested on a phone, and on a simulated phone and tablet |
| iPhone and iPad | Should work, not tested |
| Swiftfin, Findroid and other apps with an interface of their own | Cannot show Lounge |
| Televisions | Keep standard Jellyfin |

To keep standard Jellyfin on phones and tablets, untick **On phones and tablets too** in the plugin's settings. To keep it in web browsers, tick **Only in Jellyfin's apps**. If Lounge fails to start, standard Jellyfin is shown.

## Privacy

Lounge has no tracking and no server of its own. Your Jellyfin server contacts other sites for two things only:

- **Curator** looks up which episodes and films exist. It sends ids, and names only where there is no id. Each [source](docs/curator.md#sources) can be turned off.
- **Picture of the day** fetches from Wikimedia Commons and NASA, and from Pexels if you add a key. It starts only once someone chooses that background.

Keys you enter stay in the plugin's settings on your server.

## Documentation

| | |
|---|---|
| [Goals and design rules](docs/design-rules.md) | What I check every change against |
| [How it works](docs/how-it-works.md) | The parts, how they fit together, and the limits |
| [Making a theme](docs/themes.md) | The parts of a theme, and how to add one |
| [Curator](docs/curator.md) | The checks, the sources and the settings |
| [Contributing](CONTRIBUTING.md) | Reporting a problem, building, and making a change |
| [Security](SECURITY.md) | Reporting a security problem in private |

## Made with AI

Programming is completed by AI. Purpose, visual design, review and validation completed manually.

## Licence and credits

The code is under the [GNU General Public License v3.0](LICENSE). These parts keep their own licences:

- **Footage** in `themes/aquarium/`: Creative Commons. [Its credits](themes/aquarium/CREDITS.md) name each author.
- **Photographs** in the screenshots: listed in [docs/images/CREDITS.md](docs/images/CREDITS.md).
- **Photographs** in `examples/deep-space/`: NASA. [Its credits](examples/deep-space/CREDITS.md) name each picture.
- **Fonts**: Jost in `skin/fonts/`, Sansita Swashed in `themes/aquarium/`, and Oxanium in `examples/deep-space/`, all under the SIL Open Font License.
- **Preact** in `skin/vendor/`: MIT licence.

Lounge is an independent project. It is not made or endorsed by the Jellyfin project.
