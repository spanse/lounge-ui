# Tests

| Kind | What it tests | Needs | Time |
|---|---|---|---|
| Unit | The code by itself: what is accepted, refused and filled in | Docker or .NET 10, and Node 22 | Seconds |
| Container | A real Jellyfin with this build of Lounge, on the server and in a browser | Docker, Node 22 and Python 3 | About 10 minutes with four cores |
| Speed | How much work Lounge is for a browser: downloads, memory and movement | The same as container | About 3 minutes with four cores |

```sh
tests/run.sh unit
tests/run.sh container
tests/run.sh             # unit and container
tests/run.sh speed
tests/run.sh lint        # finds mistakes in the JavaScript without running it
```

## Structure

```
tests/
├── run.sh           Runs them
├── core/            Everything that is not a module: starting, the library, playing, settings
│   ├── unit/
│   ├── container/
│   └── speed/
├── modules/         One folder for each module, named as in the main modules folder
│   ├── themes/
│   │   ├── unit/
│   │   └── container/
│   ├── curator/
│   ├── picture-of-the-day/
│   ├── channels/
│   ├── devices/
│   ├── music/
│   └── radio-player/
└── support/         The demo server, and what the tests share
```

## Core

| File | What it covers |
|---|---|
| [unit/PageTests.cs](core/unit/PageTests.cs) | Adding the script to Jellyfin's page, sending the interface's files, and joining them in order |
| [unit/PeopleTests.cs](core/unit/PeopleTests.cs) | Keeping what each account has chosen, and its last connected device, also over a restart |
| [unit/WebTests.cs](core/unit/WebTests.cs) | Reading other sites at the speed they allow, and what is said when one refuses |
| [unit/library.test.mjs](core/unit/library.test.mjs) | Reading the library, what was being watched, and what Play starts |
| [unit/loudness.test.mjs](core/unit/loudness.test.mjs) | How loud each number on the volume slider is, in a browser and in the desktop app |
| [unit/lists.test.mjs](core/unit/lists.test.mjs) | Sorting, searching, and what each part of the menu lists |
| [unit/flow.test.mjs](core/unit/flow.test.mjs) | Where the row of Flow goes on when it gets a new list while it turns |
| [unit/filter.test.mjs](core/unit/filter.test.mjs) | What the filter lets through, what it offers, and the numbers beside its choices |
| [unit/scenes.test.mjs](core/unit/scenes.test.mjs) | The scenes that a film can be started from, with and without chapters |
| [unit/season.test.mjs](core/unit/season.test.mjs) | How far a season is, its tick, marking all of it, and putting it back |
| [unit/memory.test.mjs](core/unit/memory.test.mjs) | What is remembered, and that the page and the server agree on it |
| [unit/old-browser.test.mjs](core/unit/old-browser.test.mjs) | Nothing in the code is too new for Jellyfin Media Player |
| [unit/names.test.mjs](core/unit/names.test.mjs) | No two modules give the same class a look, and none gives one to a class of Lounge itself, as both would get it |
| [container/start.spec.js](core/container/start.spec.js) | Who sees Lounge and where, and standard Jellyfin whenever Lounge cannot start |
| [container/browse.spec.js](core/container/browse.spec.js) | The menu, the four views, sorting, search, the keyboard, letters, and Back. Nothing jumps back while the library is read again |
| [container/filter.spec.js](core/container/filter.spec.js) | The filter, on a computer and a phone, and a title at random |
| [container/episodes.spec.js](core/container/episodes.spec.js) | Episodes in a search and among the favourites, what is next, and new episodes in the order of Added |
| [container/controls.spec.js](core/container/controls.spec.js) | Buttons, sliders and scroll bars: size, look, and an answer to every use |
| [container/double-click.spec.js](core/container/double-click.spec.js) | Double click protection: what it leaves out, what it does not, and its settings |
| [container/accessibility.spec.js](core/container/accessibility.spec.js) | The two panels of the settings, and Accessible Defaults: what it sets, what it leaves alone, and undoing it |
| [container/modes.spec.js](core/container/modes.spec.js) | The three modes: every button that each has, on a computer and a phone, and that what was chosen in one comes back with it. A new button fails here until it is listed in the mode that it belongs to |
| [container/title.spec.js](core/container/title.spec.js) | The Title Page: favourites, watched, ratings, playlists and episodes |
| [container/scenes.spec.js](core/container/scenes.spec.js) | Starting a film from a scene, the extras of a film, a series and a season, and the ways to other sites |
| [container/seasons.spec.js](core/container/seasons.spec.js) | The ticks of seasons and episodes, putting back what was marked, and adding an episode to the favourites or a playlist |
| [container/playlists.spec.js](core/container/playlists.spec.js) | Playlists: opening, playing, reordering, removing, renaming, deleting and sharing, and who may |
| [container/collections.spec.js](core/container/collections.spec.js) | Renaming and deleting a collection, on a computer and a phone, who may, and where Edit is in every view |
| [container/jellyfin.spec.js](core/container/jellyfin.spec.js) | What is left to Jellyfin: the links from its menu, and libraries that Lounge does not show |
| [container/player.spec.js](core/container/player.spec.js) | Playing a film, going on where it was stopped, and the Playback overlay |
| [container/phone.spec.js](core/container/phone.spec.js) | The bars, the menu and the options on a phone, and that everything fits |
| [container/accounts.spec.js](core/container/accounts.spec.js) | Who may change an account's settings |
| [container/install.spec.js](core/container/install.spec.js) | Installing from a plugin catalog, and updating the last release with someone's own themes and settings in place. Uses a second server, and downloads the last release |

## Speed

Lounge has to stay light on old computers and phones. These tests use a made-up library of 2,000 titles, and list every number with its limit.

| File | What it covers |
|---|---|
| [speed/start.spec.js](core/speed/start.spec.js) | Size of the download, requests, time to the first titles, and that Lounge does nothing while nobody uses it |
| [speed/smooth.spec.js](core/speed/smooth.spec.js) | Layouts and freezes in every view, while scrolling, opening, sorting and searching, and on a slow phone. Movement may only use what the graphics card can do by itself |
| [speed/background.spec.js](core/speed/background.spec.js) | What the moving background asks of the GPU, and that it stops for a film and is left out without hardware acceleration |
| [speed/memory.spec.js](core/speed/memory.spec.js) | Nothing is left behind after many pages, and posters are no larger than they are shown |

- **Counts have a limit**, such as requests, layouts, drawing steps and what is left in memory. They are the same on every computer. Limits are about two to three times what was measured, so they catch something that became heavy, not small differences.
- **Times are only listed**, because GitHub's computers are now and then busy with something else. Only a page that stands still for 1.5 seconds fails, or 3 where a lot is drawn at once and on the simulated slow phone.
- If a limit is passed, look for the cause first. Raise it only for something that is worth the work.
- The demo server has no GPU, so the tests ask for the moving background with `LoungeTankAnyway`. How smooth it looks on a real one is still checked by hand.
- [support/compare.py](support/compare.py) compares Lounge with standard Jellyfin on a real server: processor, memory, graphics card and downloads. It can measure changed files without installing them, and changes nothing on the server.

## Modules: Themes

| File | What it covers |
|---|---|
| [unit/cases.json](modules/themes/unit/cases.json) | Good and bad values for the options of a theme. The server and the page are both tested with them, so they always agree |
| [unit/ThemeRulesTests.cs](modules/themes/unit/ThemeRulesTests.cs) | What the server lists as a mistake, and theme types |
| [unit/ThemesTests.cs](modules/themes/unit/ThemesTests.cs) | Finding themes in their folders, and never sending a file from outside them |
| [unit/loader.test.mjs](modules/themes/unit/loader.test.mjs) | What the page makes of a theme, readable colours, and values that make no sense |
| [unit/agreement.test.mjs](modules/themes/unit/agreement.test.mjs) | The schema, the code, the documentation and the official themes say the same |
| [container/server.spec.js](modules/themes/container/server.spec.js) | What the server answers, and to whom |
| [container/settings.spec.js](modules/themes/container/settings.spec.js) | Choosing a theme, its type, what is remembered, and choosing for someone else |
| [container/settings-still.spec.js](modules/themes/container/settings-still.spec.js) | Nothing in the settings moves when something else is chosen |
| [container/look.spec.js](modules/themes/container/look.spec.js) | Official themes in every view, each option on the page, non-standard themes, and phones |
| [container/acceleration.spec.js](modules/themes/container/acceleration.spec.js) | What the settings say about hardware acceleration, on this device and on the last connected one of someone else |
| [container/files.spec.js](modules/themes/container/files.spec.js) | Fonts, frames, pointers, icons, backgrounds, sounds, clips and the loading screen |

A new option has to come with tests: the unit tests fail until `cases.json` has a good and a bad value for it, it is in the documentation, and its styles are there.

## Modules: Curator

| File | What it covers |
|---|---|
| [unit/problems.json](modules/curator/unit/problems.json) | Every kind of problem. The server has a library for each, and the page has words for each |
| [unit/ChecksTests.cs](modules/curator/unit/ChecksTests.cs) | Each problem is found, and nothing else is reported. A library in order gives no findings |
| [unit/RulesTests.cs](modules/curator/unit/RulesTests.cs) | Reading names, numbers and languages |
| [unit/DiskTests.cs](modules/curator/unit/DiskTests.cs) | Reading folders, and the Windows folders behind a container |
| [unit/SourcesTests.cs](modules/curator/unit/SourcesTests.cs) | Every source, with made-up answers: no other site is contacted |
| [unit/CuratorServiceTests.cs](modules/curator/unit/CuratorServiceTests.cs) | What is kept over a restart, what counts as new, fetching and reading files again, the options, and that keys are never sent back |
| [unit/page.test.mjs](modules/curator/unit/page.test.mjs) | What the page says about each finding, what its buttons ask for, Identify, and the options |
| [container/server.spec.js](modules/curator/container/server.spec.js) | What is found in a real library, for administrators only, and Jellyfin's own TMDb client |
| [container/page.spec.js](modules/curator/container/page.spec.js) | Using the page: lists, files, Hide, search, Identify, Fetch, options, themes and phones |

A new kind of problem has to come with tests: they fail until it is in `problems.json`, with a library that has it and words on the page.

## Modules: Picture of the day

| File | What it covers |
|---|---|
| [unit/DailySourcesTests.cs](modules/picture-of-the-day/unit/DailySourcesTests.cs) | What is taken from each source: licences, sizes, lengths and credit |
| [unit/DailyServiceTests.cs](modules/picture-of-the-day/unit/DailyServiceTests.cs) | Choosing one for each day, what is kept, and sources that do not answer |
| [unit/page.test.mjs](modules/picture-of-the-day/unit/page.test.mjs) | Going on to another, changing subjects, and a new day |
| [container/server.spec.js](modules/picture-of-the-day/container/server.spec.js) | A picture and a video, fetched and prepared by a real server |
| [container/page.spec.js](modules/picture-of-the-day/container/page.spec.js) | The picture behind the page, its credit, and its part of the settings |

No other site is contacted. [container/pictures.js](modules/picture-of-the-day/container/pictures.js) gives the server search results that lead to its own files.

## Modules: TV Channels

| File | What it covers |
|---|---|
| [unit/PlannerTests.cs](modules/channels/unit/PlannerTests.cs) | What airs when: no gaps, themes, episodes in order, ratings, repeats, and which titles fit a channel |
| [unit/DynamicTests.cs](modules/channels/unit/DynamicTests.cs) | Which channels small, medium and large libraries get, and that they stay |
| [unit/CollectionsTests.cs](modules/channels/unit/CollectionsTests.cs) | The channels of 11 very different collections, such as only anime, only old films or 10,000 titles. Genres in other languages, later years, and the lists of ideas |
| [unit/ViewingsTests.cs](modules/channels/unit/ViewingsTests.cs) | Which reports from a player are about a channel, in whichever order they come |
| [unit/PreviewTests.cs](modules/channels/unit/PreviewTests.cs) | What ffmpeg is told for the preview |
| [unit/TracksTests.cs](modules/channels/unit/TracksTests.cs) | Which audio and subtitles a program starts with |
| [unit/page.test.mjs](modules/channels/unit/page.test.mjs) | Where programs stand in the guide, and what is said about them |
| [container/channels.spec.js](modules/channels/container/channels.spec.js) | The guide for each account, that it slides without changing sizes, its preview, joining a channel partway, its simple player, what is remembered of it, and phones |

The container tests add a library of their own that is long enough for a channel, and remove it again.

## Modules: Music

| File | What it covers |
|---|---|
| [unit/player.test.mjs](modules/music/unit/player.test.mjs) | The queue: what comes next, the same song twice, shuffling, moving and removing, saving it, and when Jellyfin's player has to be told |
| [container/music.spec.js](modules/music/container/music.spec.js) | The pages about music, sorting, playing with the bar, changing the queue, the same song several times, repeating, making way for the radio and for a film, search, favourites, lyrics, playlists, and phones |

The container tests make a small music library of their own, and remove it again.

## Modules: Devices

| File | What it covers |
|---|---|
| [unit/devices.test.mjs](modules/devices/unit/devices.test.mjs) | What is known of another device between two answers of the server and between two episodes, when it is slow, does not start, is gone or was not asked for a while, the order of the list, and who is in a group |
| [container/devices.spec.js](modules/devices/container/devices.spec.js) | Playing on another device and controlling it, also when it is slow, for everything or from the page of one film, going on here, asking before it takes the place of what someone else watches, groups, what ends with Advanced, and who may use them |

[support/device.js](support/device.js) is a TV that does what the server tells it. One test uses a second browser instead.

## Modules: Radio Player

| File | What it covers |
|---|---|
| [unit/RadioDirectoryTests.cs](modules/radio-player/unit/RadioDirectoryTests.cs) | Finding towns and stations, their names, and several entries of one station, with made-up answers |
| [unit/MusicStationsTests.cs](modules/radio-player/unit/MusicStationsTests.cs) | Which stations small and large music libraries get, and what is on them when |
| [unit/RelayTests.cs](modules/radio-player/unit/RelayTests.cs) | What the server may pass on, and what ffmpeg is told |
| [unit/GateTests.cs](modules/radio-player/unit/GateTests.cs) | That nothing a station says leads ffmpeg into the server's own network |
| [unit/page.test.mjs](modules/radio-player/unit/page.test.mjs) | The ways to play a station, the volume, and the town |
| [container/radio.spec.js](modules/radio-player/container/radio.spec.js) | Stations from a real music library, choosing a town, favourites, playing, going on in the library, making way for a film, and phones |

No other site is contacted, so whether the real stations can be heard is checked by hand.

## At the same time

- **Every worker has a demo server of its own**, so a test can change whatever it likes there. `WORKERS` is how many there are. Without it there is one for each core, and at most four. The speed tests have half of that.
- A file whose tests share something that takes a while to make, such as the channels, stays on one worker: `test.describe.configure({ mode: 'default' })`.
- **GitHub splits the tests over several computers**, so that none takes much longer than two minutes. If they do, add a part in [build.yml](../.github/workflows/build.yml), or change how many tests go in each. `SHARD=2/5 tests/run.sh light` runs one part. Pull requests are tested with the newest Jellyfin, and `main` also with the oldest.
- **The moving background is off**, because without a graphics card the processor draws it and everything else waits. A test that is about it, or about what is in front of it, asks for it with `test.use({ moving: true })`.
- **Files that need much of the processor are named in [playwright.config.js](playwright.config.js)**, and only two of their tests run at once. `tests/run.sh heavy` runs those, and `tests/run.sh light` the others.

## The demo server

`support/demo.sh start` makes a new Jellyfin with short films of plain colour. [support/setup.js](support/setup.js) gives it accounts and a library, keeps that in `tests/.server`, and makes a copy of it with Lounge for each worker. `demo.sh stop` removes them. It never touches another server. The test themes are in [modules/themes/container/fixtures](modules/themes/container/fixtures).

| To | Use |
|---|---|
| Keep the server after the tests | `KEEP=1 tests/run.sh container`, then open `http://localhost:8199`. The account and its password are in `support/server.js` |
| Run some of the tests again | `cd tests && npx playwright test --project=light -g "phone"` |
| Use the accounts and library of the last time | `KEPT=1 tests/run.sh container`, with the same version of Jellyfin. Saves about 15 seconds. GitHub does this too |
| Test another version of Jellyfin | `JELLYFIN=12.0 tests/run.sh container` |

## Adding a test

- **Put it under its module**, or under core if it belongs to none.
- **Make it a unit test where possible.** Those are faster, and point closer to the mistake.
- **Every fixed bug gets a test** that fails without the fix.
- Test what someone would notice, not how the code does it.
- Every test works by itself, in any order.
- **Wait for something to happen**, never for a number of seconds.
- Measure the page instead of comparing screenshots. Small differences between computers would make those fail for no reason.

All of these run on every pull request, with the newest Jellyfin.

## New versions of Jellyfin

[jellyfin-releases.yml](../.github/workflows/jellyfin-releases.yml) looks every day for a new version of the Jellyfin server and of Jellyfin Desktop, and opens an issue for each. Test versions such as `12.0-rc7` are left out. The container tests then run with a new server, and the result is added to its issue. Desktop is not tested.

To look right away, choose **Actions → Jellyfin releases → Run workflow** on GitHub. GitHub turns the daily check off when nothing happens in the repository for 60 days, and **Enable workflow** in the same place turns it on again.

## Not tested here

Jellyfin Media Player, Firefox, and real phones are still tested by hand. See [testing](../docs/testing.md).
