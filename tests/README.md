# Tests

| Kind      | What it tests                                                             | Needs                          | Time            |
| --------- | ------------------------------------------------------------------------- | ------------------------------ | --------------- |
| Unit      | The code by itself: what is accepted, refused and filled in               | Docker or .NET 10, and Node 22 | Seconds         |
| Container | A real Jellyfin with this build of Lounge, on the server and in a browser | Docker, Node 22 and Python 3   | About 8 minutes |
| Speed     | How much work Lounge is for a browser: downloads, memory and movement     | The same as container          | About 3 minutes |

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
│   └── channels/
└── support/         The demo server, and what the tests share
```

## Core

| File                                                          | What it covers                                                                                                                                                        |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [unit/PageTests.cs](core/unit/PageTests.cs)                   | Adding the script to Jellyfin's page, sending the interface's files, and joining them in order                                                                        |
| [unit/PeopleTests.cs](core/unit/PeopleTests.cs)               | Keeping what each account has chosen, and its last connected device, also over a restart                                                                              |
| [unit/WebTests.cs](core/unit/WebTests.cs)                     | Reading other sites at the speed they allow, and what is said when one refuses                                                                                        |
| [unit/library.test.mjs](core/unit/library.test.mjs)           | Reading the library, what was being watched, and what Play starts                                                                                                     |
| [unit/lists.test.mjs](core/unit/lists.test.mjs)               | Sorting, searching, and what each part of the menu lists                                                                                                              |
| [unit/memory.test.mjs](core/unit/memory.test.mjs)             | What is remembered, and that the page and the server agree on it                                                                                                      |
| [unit/old-browser.test.mjs](core/unit/old-browser.test.mjs)   | Nothing in the code is too new for Jellyfin Media Player                                                                                                              |
| [container/start.spec.js](core/container/start.spec.js)       | Who sees Lounge and where, and standard Jellyfin whenever Lounge cannot start                                                                                         |
| [container/browse.spec.js](core/container/browse.spec.js)     | The menu, the four views, sorting, search, the keyboard, letters, and Back                                                                                            |
| [container/controls.spec.js](core/container/controls.spec.js) | Buttons, sliders and scroll bars: size, look, and an answer to every use                                                                                              |
| [container/title.spec.js](core/container/title.spec.js)       | The Title Page: favourites, watched, ratings, playlists and episodes                                                                                                  |
| [container/player.spec.js](core/container/player.spec.js)     | Playing a film, going on where it was stopped, and the Playback overlay                                                                                               |
| [container/phone.spec.js](core/container/phone.spec.js)       | The bars, the menu and the options on a phone, and that everything fits                                                                                               |
| [container/accounts.spec.js](core/container/accounts.spec.js) | Who may change an account's settings                                                                                                                                  |
| [container/install.spec.js](core/container/install.spec.js)   | Installing from a plugin catalog, and updating the last release with someone's own themes and settings in place. Uses a second server, and downloads the last release |

## Speed

Lounge has to stay light on old computers and phones. These tests use a made-up library of 2,000 titles, and list every number with its limit.

| File                                                      | What it covers                                                                                                                                                          |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [speed/start.spec.js](core/speed/start.spec.js)           | Size of the download, requests, time to the first titles, and that Lounge does nothing while nobody uses it                                                             |
| [speed/smooth.spec.js](core/speed/smooth.spec.js)         | Work and late frames in every view, while scrolling, opening, sorting and searching, and on a slow phone. Movement may only use what the graphics card can do by itself |
| [speed/background.spec.js](core/speed/background.spec.js) | What the moving background asks of the GPU, and that it stops for a film and is left out without hardware acceleration                                                  |
| [speed/memory.spec.js](core/speed/memory.spec.js)         | Nothing is left behind after many pages, and posters are no larger than they are shown                                                                                  |

- **Limits are about two to three times what was measured**, so they catch something that became slow, not small differences.
- Limits in milliseconds grow on a slower computer. The tests time a fixed sum first to know how much.
- If a limit is passed, look for the cause first. Raise it only for something that is worth the work.
- The demo server has no GPU, so the tests ask for the moving background with `LoungeTankAnyway`. How smooth it looks on a real one is still checked by hand.
- [support/compare.py](support/compare.py) compares Lounge with standard Jellyfin on a real server: processor, memory, graphics card and downloads. It can measure changed files without installing them, and changes nothing on the server.

## Modules: Themes

| File                                                                            | What it covers                                                                                                          |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| [unit/cases.json](modules/themes/unit/cases.json)                               | Good and bad values for the options of a theme. The server and the page are both tested with them, so they always agree |
| [unit/ThemeRulesTests.cs](modules/themes/unit/ThemeRulesTests.cs)               | What the server lists as a mistake, and theme types                                                                     |
| [unit/ThemesTests.cs](modules/themes/unit/ThemesTests.cs)                       | Finding themes in their folders, and never sending a file from outside them                                             |
| [unit/loader.test.mjs](modules/themes/unit/loader.test.mjs)                     | What the page makes of a theme, readable colours, and values that make no sense                                         |
| [unit/agreement.test.mjs](modules/themes/unit/agreement.test.mjs)               | The schema, the code, the documentation and the official themes say the same                                            |
| [container/server.spec.js](modules/themes/container/server.spec.js)             | What the server answers, and to whom                                                                                    |
| [container/settings.spec.js](modules/themes/container/settings.spec.js)         | Choosing a theme, its type, what is remembered, and choosing for someone else                                           |
| [container/look.spec.js](modules/themes/container/look.spec.js)                 | Official themes in every view, each option on the page, non-standard themes, and phones                                 |
| [container/acceleration.spec.js](modules/themes/container/acceleration.spec.js) | What the settings say about hardware acceleration, on this device and on the last connected one of someone else         |
| [container/files.spec.js](modules/themes/container/files.spec.js)               | Fonts, frames, pointers, icons, backgrounds, sounds, clips and the loading screen                                       |

A new option has to come with tests: the unit tests fail until `cases.json` has a good and a bad value for it, it is in the documentation, and its styles are there.

## Modules: Curator

| File                                                                       | What it covers                                                                            |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| [unit/problems.json](modules/curator/unit/problems.json)                   | Every kind of problem. The server has a library for each, and the page has words for each |
| [unit/ChecksTests.cs](modules/curator/unit/ChecksTests.cs)                 | Each problem is found, and nothing else is reported. A library in order gives no findings |
| [unit/RulesTests.cs](modules/curator/unit/RulesTests.cs)                   | Reading names, numbers and languages                                                      |
| [unit/DiskTests.cs](modules/curator/unit/DiskTests.cs)                     | Reading folders, and the Windows folders behind a container                               |
| [unit/SourcesTests.cs](modules/curator/unit/SourcesTests.cs)               | Every source, with made-up answers: no other site is contacted                            |
| [unit/CuratorServiceTests.cs](modules/curator/unit/CuratorServiceTests.cs) | What is kept over a restart, what counts as new, and that keys are never sent back        |
| [unit/page.test.mjs](modules/curator/unit/page.test.mjs)                   | What the page says about each finding, and the order of the sources                       |
| [container/server.spec.js](modules/curator/container/server.spec.js)       | What is found in a real library, for administrators only, and Jellyfin's own TMDb client  |
| [container/page.spec.js](modules/curator/container/page.spec.js)           | Using the page: lists, files, Hide, search, sources, themes and phones                    |

A new kind of problem has to come with tests: they fail until it is in `problems.json`, with a library that has it and words on the page.

## Modules: Picture of the day

| File                                                                              | What it covers                                                          |
| --------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| [unit/DailySourcesTests.cs](modules/picture-of-the-day/unit/DailySourcesTests.cs) | What is taken from each source: licences, sizes, lengths and credit     |
| [unit/DailyServiceTests.cs](modules/picture-of-the-day/unit/DailyServiceTests.cs) | Choosing one for each day, what is kept, and sources that do not answer |
| [unit/page.test.mjs](modules/picture-of-the-day/unit/page.test.mjs)               | Going on to another, changing subjects, and a new day                   |
| [container/server.spec.js](modules/picture-of-the-day/container/server.spec.js)   | A picture and a video, fetched and prepared by a real server            |
| [container/page.spec.js](modules/picture-of-the-day/container/page.spec.js)       | The picture behind the page, its credit, and its part of the settings   |

No other site is contacted. [container/pictures.js](modules/picture-of-the-day/container/pictures.js) gives the server search results that lead to its own files.

## Modules: TV Channels

| File                                                                      | What it covers                                                                                                 |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| [unit/PlannerTests.cs](modules/channels/unit/PlannerTests.cs)             | What airs when: no gaps, themes, episodes in order, ratings, repeats, and which titles fit a channel           |
| [unit/TracksTests.cs](modules/channels/unit/TracksTests.cs)               | Which audio and subtitles a program starts with                                                                |
| [unit/page.test.mjs](modules/channels/unit/page.test.mjs)                 | Where programs stand in the guide, and what is said about them                                                 |
| [container/channels.spec.js](modules/channels/container/channels.spec.js) | The guide for each account, joining a channel partway, its simple player, what is remembered of it, and phones |

The container tests add a library of their own that is long enough for a channel, and remove it again.

## The demo server

`support/demo.sh start` makes a new Jellyfin with short films of plain colour, and `demo.sh stop` removes it. It never touches another server. The test themes are in [modules/themes/container/fixtures](modules/themes/container/fixtures).

| To                               | Use                                                                                                                         |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Keep the server after the tests  | `KEEP=1 tests/run.sh container`, then open `http://localhost:8199`. The account and its password are in `support/server.js` |
| Run some of the tests again      | `cd tests && npx playwright test --project=container -g "phone"`                                                            |
| Test another version of Jellyfin | `JELLYFIN=12.0 tests/run.sh container`                                                                                      |

## Adding a test

- **Put it under its module**, or under core if it belongs to none.
- **Make it a unit test where possible.** Those are faster, and point closer to the mistake.
- **Every fixed bug gets a test** that fails without the fix.
- Test what someone would notice, not how the code does it.
- Every test works by itself, in any order.
- **Wait for something to happen**, never for a number of seconds.
- Measure the page instead of comparing screenshots. Small differences between computers would make those fail for no reason.

All of these run on every pull request.

## Not tested here

Jellyfin Media Player, Firefox, and real phones are still tested by hand. See [testing](../docs/testing.md).
