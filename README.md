<div align="center">

<img src="docs/icon.png" width="112" alt="">

# Lounge

**A rich, easy-to-use interface for [Jellyfin](https://jellyfin.org), on computers, phones and tablets.**

Jellyfin 12 · [GPL-3.0](LICENSE) · [Install](#install) · [Changelog](CHANGELOG.md)

[![A tour of Lounge: the four views, sorting, the fixed menu, the question before Settings, TV Channels, playlists, episodes, Accessible Defaults, the themes, standard Jellyfin beside Lounge, phones, and Curator](docs/images/demo.webp)](docs/video/lounge-demo.mp4)

**[Watch the full demo](docs/video/lounge-demo.mp4)** (1 min 42 s) · **[Watch the Accessible demo](docs/video/lounge-accessible.mp4)** (1 min 3 s)

</div>

## Purpose

I've spent a good chunk of my life helping people work through difficulties navigating complex UIs. The Jellyfin apps have been no different. Many "accessible" options often stop at making text bigger and adding higher contrast themes. I wanted a complete re-work that enshrined the functionality of the UI without making it barebones and ugly.

The result is a redesign that follows a few simple rules. **No unforgiving misclicks, consistent element placement, clear feedback from actions, buttons should look like buttons, and navigation should be obvious.**

The redesign only affects the pages a watcher would see, and it only needs to be installed as a plugin on the server - no complicated install for the end users.

## Accessible

**For anyone who wants only what is needed to find something and play it.** One press on **Accessible Defaults** in Lounge's settings sets it up, and the same button undoes it. The **Accessible (Minimal)** theme goes with it.

[![The Accessible version: the same page in standard Jellyfin and in Lounge, setting it up with one press, finding and playing a film, a double click that counts as one, and phones](docs/images/accessible.webp)](docs/video/lounge-accessible.mp4)

| Setting | What it does |
|---|---|
| Accessible Defaults | Turns on Ultra Simple, ignores a second click for half a second, adds space, and shows full animations |
| Ultra Simple | Leaves only what is needed to find something and play it. No libraries, genres or sorting, and fewer buttons beside Play |
| Double Click Protection | For anyone who clicks everything twice. The second click is ignored, for 0.2 to 1 second |
| Accessible (Minimal) theme | Plain dark panels, letters made for people with low vision, and one colour for whatever is selected |

Each one can also be used on its own, with any theme. An administrator can set them for someone else.

![The page of the same series in default Jellyfin and in Lounge with the Accessible theme, where every button is large and has its name on it](docs/images/accessible-compare.jpg)

| On a computer | On a phone |
|:---:|:---:|
| <img src="docs/images/accessible.jpg" alt="Finding a title, its page with a bright Play button, the named buttons over a film, and the question before leaving the library" width="396"> | <img src="docs/images/accessible-phone.jpg" alt="The library, a title page, TV Channels and the menu on phones, in the Accessible theme" width="396"> |

## Documentation and development

| Topic | Details |
|---|---|
| Themes | For information on tweaking or creating new Themes: [Themes Documentation](modules/themes/README.md) |
| Design | For more details on design rules and project goals: [Design Guidelines](docs/design-rules.md) |
| Testing | For supported devices and test requirements: [Testing Documentation](docs/testing.md) |
| Curator | For details on the Curator feature: [Curator Documentation](modules/curator/README.md) |
| Picture of the day | For its sources and what the server keeps: [Picture of the Day Documentation](modules/picture-of-the-day/README.md) |
| TV Channels | For the channels, their themes and how the schedule is made: [TV Channels Documentation](modules/channels/README.md) |
| Music | For what can be done with it and how it is played: [Music Documentation](modules/music/README.md) |
| Radio Player | For where stations come from and how they are played: [Radio Player Documentation](modules/radio-player/README.md) |
| Core | For how the rest of the code is organized: [Core Documentation](core/README.md) |

Also: [How it works](docs/how-it-works.md) · [How TV Channels are made](docs/tv-channels.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

## A look around

| Four ways to browse | Themes |
|:---:|:---:|
| <img src="docs/images/views.jpg" alt="The same library four times: Flow, a carousel of large posters. Grid, posters in rows. List, one title to a line with its details. Bookshelf, cases on wooden shelves with the chosen one pulled out" width="396"> | <img src="docs/images/themes.jpg" alt="Four themes: Default, Aquarium, Deep Space and Accessible" width="396"> |
| **Title Page** | **Settings, Curator, Search and Collections** |
| <img src="docs/images/title.jpg" alt="A series, a film, the buttons behind More, and an opened episode with its own audio, subtitles and download" width="396"> | <img src="docs/images/more-pages.jpg" alt="Lounge's settings, Curator, search results and collections" width="396"> |
| **TV Channels** | **Playlists** |
| <img src="docs/images/tv-channels.jpg" alt="A program guide with a preview of what is on now, and a row for each channel" width="396"> | <img src="docs/images/playlists.jpg" alt="Changing the order of a playlist, the list of playlists, and an opened one" width="396"> |
| **Mobile** | **Playback overlay** |
| <img src="docs/images/phone.jpg" alt="The library, a title page, TV Channels and the menu, on phones" width="396"> | <img src="docs/images/player.jpg" alt="The controls over a film: a large Back button at the top, and labelled buttons along the bottom" width="396"> |

**TV Channels** is a program guide for when nobody knows what to watch. It is made from your library, with up to 100 channels and two weeks planned ahead. Join whatever is on now, or be reminded 5 minutes before something starts. There is no tuner, and nothing to set up. More in the [TV Channels readme](modules/channels/README.md).

**Playlists** open in Lounge and play from any title. Edit changes the order, removes and renames, and what was removed can be put back until Done is pressed.

**Every episode has its own audio, subtitles and download.** A whole season or series can be downloaded too.

## Ease of use

Small buttons, clickable words, and things that disappear and reload make it hard to tell what a click did, or how to get back. Lounge is not meant to be the fastest interface for someone who already knows their way around. It is meant to be **consistent, obvious, easy to learn and forgiving**.

### Big buttons that look like buttons

| Big enough to hit | The look says what it does |
|:---:|:---:|
| <img src="docs/images/ease-size.jpg" alt="Play is 60 pixels tall, Back and the menu are 50, and the views are 40" width="396"> | <img src="docs/images/ease-look.jpg" alt="A solid coloured button is used often, a button with a lit outline is selected now, a raised grey button can be pressed, and plain text is only for reading" width="396"> |
| **No clickable text** | **No buttons inside buttons** |
| <img src="docs/images/ease-text.jpg" alt="A description that expands when its text is clicked, and the same one in Lounge with a Read more button" width="396"> | <img src="docs/images/ease-nested.jpg" alt="Default Jellyfin puts several buttons on top of a poster. Lounge puts them side by side below it" width="396"> |

### Easy to follow, and hard to get lost

| What you use most is easy to spot | Back button is always easy to find |
|:---:|:---:|
| <img src="docs/images/ease-spot.jpg" alt="The menu, Back and Play are large, bright, and always in the same place" width="396"> | <img src="docs/images/ease-back.jpg" alt="The Back button is dimmed on the first page, and lights up when you can go back" width="396"> |

| Protects the user from accidentally leaving the library |
|:---:|
| ![Clicking Settings asks first. Choosing Stay here returns to the library](docs/images/ease-stay.jpg) |

### Every action has a clear response

| Hover | Click and sound |
|:---:|:---:|
| <img src="docs/images/ease-hover.jpg" alt="A menu button and a poster light up under the pointer" width="396"> | <img src="docs/images/ease-click.jpg" alt="A click shows a ring, or bubbles in Aquarium. All user actions have an audio cue" width="396"> |

### Smooth animations the eye can follow

A page that reloads goes blank, and everything comes back somewhere else. In Lounge the poster moves to its new place, so there is always something to follow.

![Opening the same title side by side. Default Jellyfin goes blank and loads a new page. In Lounge the poster slides to its place while the details fade in](docs/images/ease-animations.webp)

## Customizable

**Themes:** The appearance is set by a "Theme". Aquarium, Default, Deep Space and Accessible (Minimal) are included. Themes can be customized or imported, more details in the [Themes readme](modules/themes/README.md).

**Customizations:** Options are available in the Lounge Settings page to tweak appearance and sounds within a theme.

## Install

| Step | Action |
|:---:|---|
| 1 | Dashboard > Plugins > Manage Repositories > Add<br>`https://raw.githubusercontent.com/spanse/lounge-ui/main/manifest.json` |
| 2 | Dashboard > Plugins > Install Lounge > Restart Server |
| 3 | Dashboard > Plugins > Lounge > Settings > Enable Lounge for users |

- Requires minimum version Jellyfin 12.
- This page shows version 1.12. Until it is released, the steps above install 1.11, which does not have Accessible Defaults and its theme, TV Channels, or Playlists in Lounge.
- To uninstall, simply remove the plugin.
- Can be installed manually by unpacking the [latest release](https://github.com/spanse/lounge-ui/releases/latest) into your Jellyfin server's `plugins/Lounge_1.11.0.0` folder.

## Privacy

Lounge has no tracking and no server of its own. Your Jellyfin server contacts other sites for three things only:

- **Curator** looks up which episodes and films exist. It sends ids, and names only where there is no id. Each [source](modules/curator/README.md#sources) can be turned off.
- **[Picture of the day](modules/picture-of-the-day/README.md#sources)** fetches from Wikimedia Commons and NASA, and from Pexels if you add a key. It starts only once someone chooses that background.
- **[Radio Player](modules/radio-player/README.md#on-the-server)** looks up towns with Open-Meteo and stations with Radio Browser, once someone enters a town. Stations from your own library need no other site. A station that plays directly is contacted by your own device.

Keys you enter stay in the plugin's settings on your server.

## Made with AI

Programming is completed by AI. Purpose, visual design, review and validation completed manually.

## Licence and credits

The code is under the [GNU General Public License v3.0](LICENSE). These parts keep their own licences:

- **Footage** in `modules/themes/official/aquarium/`: Creative Commons. [Its credits](modules/themes/official/aquarium/CREDITS.md) name each author.
- **Photographs** in the screenshots: listed in the [picture credits](docs/images/CREDITS.md).
- **Photographs** in `modules/themes/official/deep-space/`: NASA. [Its credits](modules/themes/official/deep-space/CREDITS.md) name each picture.
- **Fonts**: Jost in `core/page/fonts/`, Atkinson Hyperlegible Next in `modules/themes/official/accessible/fonts/`, Sansita Swashed in `modules/themes/official/aquarium/`, and Oxanium in `modules/themes/official/deep-space/`, all under the SIL Open Font License.
- **Preact** in `core/page/vendor/`: MIT licence.

Lounge is an independent project. It is not made or endorsed by the Jellyfin project.

## P.S. Curator

[Curator](modules/curator/README.md) is an extra page for administrators. It lists what is missing or wrong in the library: episodes, films, matches, artwork, languages, duplicates and more. It uses fixed rules and never changes anything in the library.
