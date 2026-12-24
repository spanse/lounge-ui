# Testing

## Supported devices

| Where | Result |
|---|---|
| Jellyfin Media Player 1.12 on Windows | Tested |
| Chrome on a computer | Tested |
| Firefox on a computer | Tested |
| Edge and other Chromium browsers | Should work, not tested |
| Safari | Not tested |
| Android phones | Tested on a phone, and on a simulated phone and tablet |
| iPhone and iPad | Should work, not tested |
| Swiftfin, Findroid and other apps with an interface of their own | Cannot show Lounge |
| Televisions | Keep standard Jellyfin |

## Test requirements

- `tests/run.sh` passes. It runs the [unit tests and the container tests](../tests/README.md), which cover the core and every module.
- `tests/run.sh speed` passes. It keeps Lounge [light and smooth](../tests/README.md#speed) in a library of 2,000 titles.
- Every change is tried in **Jellyfin Media Player 1.12** as well as a current browser. The app's built-in browser is from 2020, and newer CSS and JavaScript do not work there. [How it works](how-it-works.md#limits) lists the limits.
- Every change is checked against the [design rules](design-rules.md).

## Choosing where Lounge shows

To keep standard Jellyfin on phones and tablets, untick **On phones and tablets too** in the plugin's settings. To keep it in web browsers, tick **Only in Jellyfin's apps**. If Lounge fails to start, standard Jellyfin is shown.
