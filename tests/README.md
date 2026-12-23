# Tests

| Kind | What it tests | Needs | Time |
|---|---|---|---|
| Unit | The code by itself: what is accepted, refused and filled in | Docker or .NET 10, and Node 22 | Seconds |
| Container | A real Jellyfin with this build of Lounge, on the server and in a browser | Docker, Node 22 and Python 3 | About 4 minutes |

```sh
tests/run.sh unit
tests/run.sh container
tests/run.sh             # both
```

## Structure

```
tests/
├── run.sh           Runs them
├── core/            What every part of Lounge depends on: accounts, settings, starting
│   └── container/
├── modules/         One folder for each module, named as in the main modules folder
│   └── themes/
│       ├── unit/
│       └── container/
└── support/         The demo server, and what the tests share
```

The tests move here one module at a time. **Themes** is the first, and core has only just begun.

## Core

| File | What it covers |
|---|---|
| [container/accounts.spec.js](core/container/accounts.spec.js) | Who may change an account's settings |
| [container/install.spec.js](core/container/install.spec.js) | Installing from a plugin catalog, and updating the last release with someone's own themes and settings in place. Uses a second server, and downloads the last release |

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
| [container/look.spec.js](modules/themes/container/look.spec.js) | Official themes in every view, each option on the page, non-standard themes, and phones |
| [container/files.spec.js](modules/themes/container/files.spec.js) | Fonts, frames, pointers, icons, backgrounds, sounds, clips and the loading screen |

A new option has to come with tests: the unit tests fail until `cases.json` has a good and a bad value for it, it is in the documentation, and its styles are there.

## The demo server

`support/demo.sh start` makes a new Jellyfin with a few seconds of plain colour as films, and `demo.sh stop` removes it. It never touches another server. The test themes are in [modules/themes/container/fixtures](modules/themes/container/fixtures).

| To | Use |
|---|---|
| Keep the server after the tests | `KEEP=1 tests/run.sh container`, then open `http://localhost:8199`. The account and its password are in `support/server.js` |
| Run some of the tests again | `cd tests && npx playwright test -g "phone"` |
| Test another version of Jellyfin | `JELLYFIN=12.0 tests/run.sh container` |

## Adding a test

- **Put it under its module**, or under core if it belongs to none.
- **Make it a unit test where possible.** Those are faster, and point closer to the mistake.
- **Every fixed bug gets a test** that fails without the fix.
- Test what someone would notice, not how the code does it.
- Every test works by itself, in any order.
- Measure the page instead of comparing screenshots. Small differences between computers would make those fail for no reason.

Both kinds run on every pull request.

## Not tested here

Jellyfin Media Player's old browser, Firefox, and real phones are still tested by hand. See [testing](../docs/testing.md).
