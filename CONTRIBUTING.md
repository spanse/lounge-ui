# Contributing

## Reporting a problem or suggesting something

Open an [issue](https://github.com/spanse/lounge-ui/issues). For a problem, describe the steps, what happened, and the Jellyfin version and the app or browser. For a security problem, see [SECURITY.md](SECURITY.md) instead.

If a page is broken, untick your account under **Dashboard > Plugins > Lounge > Settings** to get standard Jellyfin back.

## Building

You need Docker, and Python 3 to pack a release.

```sh
scripts/build.sh
```

This builds `dist/Lounge_<version>`. Copy that folder into the `plugins` folder of a test server, remove any older `Lounge_` folder there, and restart Jellyfin.

## Making a change

1. Read [the goals and design rules](docs/design-rules.md). A change that breaks one needs a good reason, and a line under Exceptions on that page.
2. Read [how it works](docs/how-it-works.md), above all the limits. Try the change in **Jellyfin Media Player 1.12** as well as a current browser, because the app's built-in browser is much older.
3. Format JavaScript and CSS with [Prettier](https://prettier.io): `npx prettier@3 --write core/page "modules/**/*.{js,json,css}" "tests/**/*.{js,mjs,json}"`. `tests/run.sh lint` finds mistakes in the JavaScript. The C# build treats warnings as errors.
4. Before opening a pull request, run `tests/run.sh`. [Tests](tests/README.md) explains the two kinds.
5. Add a line to [CHANGELOG.md](CHANGELOG.md) that describes the visible change.

Footage, pictures, fonts and sounds must have a licence that allows them to be shared here, and must be credited.

AI-assisted changes are welcome. Mention it in the pull request, and test the change yourself first.

## Making a release

1. Set the new version in `core/server/Jellyfin.Plugin.Lounge.csproj`, `core/server/meta.json` and the README, and describe it in `CHANGELOG.md`.
2. Run `scripts/build.sh`, then `scripts/release.py`. The second packs `dist/lounge_<version>.zip` and adds it to `manifest.json`.
3. Publish a GitHub release tagged `v<version>` with that zip attached.
4. Push `manifest.json`. Servers then offer the update. The zip has to be the exact file the script made, because Jellyfin compares its checksum.
