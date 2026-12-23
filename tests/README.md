# Tests

| Kind | What it tests | Needs | Time |
|---|---|---|---|
| [Unit](unit) | The code by itself: what is accepted, refused and filled in | Docker or .NET 10, and Node 22 | Seconds |
| [Container](container) | A real Jellyfin with this build of Lounge, on the server and in a browser | Docker and Node 22 | About 2 minutes |

```sh
tests/run.sh unit
tests/run.sh container
tests/run.sh             # both
```

The tests move here one module at a time. **Themes** is the first.

## Themes

| File | What it covers |
|---|---|
| [unit/themes/cases.json](unit/themes/cases.json) | Good and bad values for the options of a theme. The server and the page are both tested with them, so they always agree |
| [unit/themes/ThemeRulesTests.cs](unit/themes/ThemeRulesTests.cs) | What the server lists as a mistake, and theme types |
| [unit/themes/ThemesTests.cs](unit/themes/ThemesTests.cs) | Finding themes in their folders, and never sending a file from outside them |
| [unit/themes/loader.test.mjs](unit/themes/loader.test.mjs) | What the page makes of a theme, readable colours, and values that make no sense |
| [unit/themes/agreement.test.mjs](unit/themes/agreement.test.mjs) | The schema, the code, the documentation and the example theme say the same |
| [container/themes/server.spec.js](container/themes/server.spec.js) | What the server answers, and to whom |
| [container/themes/settings.spec.js](container/themes/settings.spec.js) | Choosing a theme, its type, and remembering it |
| [container/themes/look.spec.js](container/themes/look.spec.js) | Official themes in every view, each option on the page, non-standard themes, and phones |

## The demo server

`container/demo.sh start` makes a new Jellyfin with a few seconds of plain colour as films, and `demo.sh stop` removes it. It never touches another server. The test themes are in [container/fixtures](container/fixtures).

| To | Use |
|---|---|
| Keep the server after the tests | `KEEP=1 tests/run.sh container`, then open `http://localhost:8199`. The account and its password are in `container/server.js` |
| Run some of the tests again | `cd tests/container && npx playwright test -g "phone"` |
| Test another version of Jellyfin | `JELLYFIN=12.0 tests/run.sh container` |

## Adding a test

- **Put it in the unit tests if it can be tested there.** They are faster, and point closer to the mistake.
- **Every fixed bug gets a test** that fails without the fix.
- Test what someone would notice, not how the code does it.
- Every test works by itself, in any order.
- Measure the page instead of comparing screenshots. Small differences between computers would make those fail for no reason.

Both kinds run on every pull request.

## Not tested here

Jellyfin Media Player's old browser, Firefox, and real phones are still tested by hand. See [testing](../docs/testing.md).
