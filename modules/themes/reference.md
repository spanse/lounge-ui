# Theme reference

Every value that a `theme.json` can use. [Themes](README.md) lists what can be customized, and is the place to start. The same list, for the server and for text editors, is in [`theme.schema.json`](theme.schema.json).

File names are relative to the theme's folder, such as `pictures/films.jpg`. **Capital letters count.** Colours are `#` and six digits.

## General

| Setting | Meaning |
|---|---|
| `type` | `standard`, or `non-standard` to turn the checks off and use a `style`. `standard` if left out |
| `name` | Shown in the settings |
| `about`, `author` | One line each, shown in the settings |
| `preview` | A picture for the settings, about 560 × 315. Without one, the theme's colours are shown |
| `panels.opacity` | How solid the panels are, from `0` (clear) to `1` (solid). `0.3` if left out |
| `panels.frost` | How blurred the background is behind the panels, from `0` (sharp) to `1` (very soft). `0.5` if left out |
| `panels.edge` | The colour of a line around the panels. No line if left out |
| `panels.edgeLine` | `single`, or `double` for a thicker line with dark edges |
| `buttons` | `plain`, or `bubbles` for round buttons that look like bubbles |
| `movement` | `plain`, or `jelly` for highlights and loading shapes that squash and swell |
| `corners` | `round`, `soft` or `square` |
| `colours.accent` | Selected things and the button to press. Any category can have its own |
| `colours.shade` | The panels. It has to be dark, as the text is white |
| `colours.shadow` | Shadows under words. It has to be dark |
| `colours.floor` | The page before anything has loaded. It has to be dark |
| `colours.titles` | The name of the page, and of a film or series. It has to be light. White if left out |
| `colours.headings` | The headings of sections. It has to be light. The same as `titles` if left out |
| `bookcase.shelves` | The boards and sides of the bookcase in Bookshelf. Brown wood if left out |
| `bookcase.trim` | The front edge of the boards. A lighter shade of `shelves` if left out |
| `bookcase.back` | The back of the bookcase. It has to be dark |
| `fonts.headings`, `fonts.text` | A font file, or several: `{ "files": ["a.woff2", "b.woff2"], "weight": "300 900" }` |
| `style` | A stylesheet for anything not covered here, for a `non-standard` theme only. It may stop working when Lounge changes |

## Categories

`everything`, `continue`, `films`, `series`, `favourites`, `collections`, `playlists` and `curator`. What is under `shared` is for all of them. What `playlists` leaves out is taken from `collections`, except the icon. Each takes:

| Setting | Meaning |
|---|---|
| `icon` | Its icon in the side menu |
| `colours.accent` | Its colour. `accent2`, `light`, `ink` (text on the colour), `deep` (the darkest shade) and `button` (a CSS gradient) are worked out from it if left out |
| `background.video` | A WebM or MP4 that loops, without sound. 1080p is enough |
| `background.videoSmall` | A smaller copy, such as 1280 × 720 at 30 frames a second, for phones and for devices that cannot decode the full one smoothly |
| `background.picture` | A picture, 2560 × 1440 or less. Without a video it is the background, and drifts slowly. Beside a video it is the still version of it, for the detail Fast and for devices without hardware acceleration. [Which file is shown when](README.md#backgrounds-and-performance) |
| `background.shade` | `0` to `1`: how much bright parts are darkened, so that text can be read |
| `background.colours` | Colours to use only while the video or picture is showing |
| `background.credit` | `title`, `detail`, `place`, `by` and `licence`, shown in the settings and with the background |
| `light` | The moving light when there is no video or picture |

`light` takes the colours `top`, `middle`, `bottom` and `lamp`, a place for the lamp such as `"lampAt": [0.2, 1.1]`, and amounts from `0` to `2`: `lampPower`, `waves`, `rays`, `dust`, `spots` and `glow`.

`background.name` at the top level, beside `categories`, is what the settings call the theme's background.

## Posters

| In `posters` | Values |
|---|---|
| `shape` | `rounded`, `square`, `arch`, `cut` (corners cut off) or `bell` (the Aquarium's) |
| `hover` | In Grid: `lift`, `wobble`, `glow` or `none` |
| `float` | `true` or `false`: whether posters float slowly in Flow. `true` if left out |
| `shine` | `true` or `false` |
| `frame` | A see-through PNG laid over every poster, two wide by three high |

## Pointer

| In `pointer` | Values |
|---|---|
| `picture`, `at` | A picture up to 128 × 128, best 32 × 32, and the point in it that clicks, such as `[3, 3]` |
| `buttonPicture`, `buttonAt` | The same over buttons |
| `trail` | `none`, `sparks` or `embers` |
| `click` | `ring`, `bubbles`, `sparks` or `none` |
| `clickPicture` | A small picture that floats up from a click, in place of bubbles |
| `colour` | The colour of the trail and the click |

## Slider and loading screen

`slider` is the handle under the posters in Flow: `{ "picture": "icons/slider.svg", "width": 52, "height": 40 }`.

`loading` is shown while Lounge starts: a `picture`, its `move` (`bob`, `pulse`, `spin` or `none`), and two or more `colours` from top to bottom.

## Sounds

`tap` (a button), `step` (moving through posters), `up` and `down` (another part of the library), `open`, `back` and `play`. Each is one of:

- A file: `"tap": "sounds/tap.ogg"`. OGG, MP3 or WAV. Keep it short and quiet: it stops after 10 seconds, and a very loud one is turned down.
- Notes: `"open": [[294, 440, 0, 0.3, 0.03]]`. Each note is a start and end pitch in hertz, when it starts and how long it lasts in seconds, and how loud it is. `0.03` is normal and `0.12` is the most.
- `"none"`.
- A list of these. One is chosen at random each time.

`start`, `favourite`, `watched`, `nothing` (a search or a category is empty) and `error` are silent unless the theme gives them.

In a list, an entry can also say more about itself:

```json
"open": [
  { "file": "sounds/hello.ogg", "chance": 0.15, "speech": true },
  "sounds/door-1.ogg",
  "sounds/door-2.ogg"
]
```

An entry can have `notes` in place of `file`. `chance`, from `0` to `1`, is how often it is heard. Those with a chance are tried first, in order. If none comes up, one of the others is chosen, or the built-in sound if there are no others. `speech` marks a voice line: one never starts while another is heard, it stops when a film opens, and it can be turned off in the settings.

`voice` is the kind of tone for notes: `sine`, `triangle`, `square` or `sawtooth`.

## Clips

```json
"clips": {
  "intro": { "video": "videos/intro.webm", "videoSmall": "videos/intro-small.webm", "sound": "sounds/intro.ogg", "every": "day" },
  "play": { "video": "videos/play.webm", "sound": "sounds/play.ogg" },
  "change": { "video": "videos/change.webm" }
}
```

| In `clips` | When | Longest |
|---|---|---|
| `intro` | Lounge starts. `every` is `start`, or `day` for once a day. It stays on its last picture until the library is ready | 10 seconds |
| `play` | Between pressing Play and the film | 4 seconds |
| `change` | On the way to another category. Make it see-through, as it lies over the page | 2 seconds |

Clips fill the screen and are cut at the edges if the shape differs. Any sound inside the video is left out, so give it as `sound`. It replaces `sounds.start` or `sounds.play`. A click or a key skips a clip. One that is missing or loads too slowly is left out, so keep files small: a few megabytes for the intro and under one for the others. Use VP9 in WebM, which the desktop app can play, with an alpha channel for `change`. **Reduced** animations leaves clips out.

## Icons that move

In an SVG, a group directly inside the drawing can move by itself:

```xml
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <circle cx="16" cy="16" r="6" fill="#ffb45e"/>
  <g data-move="spin"><circle cx="28" cy="16" r="2" fill="#ffffff"/></g>
</svg>
```

`data-move` is `spin`, `pulse`, `bob`, `sway`, `swim`, `trail`, `flicker` or `nudge`. Add `data-when="hover"` to move only under the mouse. Scripts, styles and links to other sites are taken out of the drawing.

## Button icons

The small icons on buttons can be replaced too, each with an SVG: `"icons": { "play": "icons/play.svg" }`.

| Where | Names |
|---|---|
| Library | `all`, `resume`, `film`, `series`, `saved`, `sets`, `lists`, `folder`, `curator`, `channels`, `radio`, `note`, `person`, `repeat`, `once`, `close`, `bell` |
| Menus and pages | `menu`, `search`, `settings`, `dashboard`, `tune`, `filter`, `edit`, `more`, `away`, `laptop`, `phone`, `left`, `right`, `up`, `down`, `rise` |
| A title | `play`, `restart`, `shuffle`, `check`, `star`, `sound`, `subs` |
| Playback | `pause`, `stop`, `previous`, `next`, `rewind`, `forward`, `muted`, `record`, `popout`, `full`, `window`, `together`, `cast` |

## While something plays

The controls over a film need nothing of their own. They use the theme's colours, corners, fonts, pointer and `slider`. Their icons can be replaced like any other: `play`, `pause`, `previous`, `next`, `rewind`, `forward`, `sound`, `muted`, `subs`, `settings`, `saved`, `popout`, `full`, `window`, `together` and `cast`.

## On phones and tablets

A theme works there without anything extra. Three things to know:

- The icons for Everything, Continue watching, Films and Series are also the buttons along the bottom of a phone, at about 26 pixels. Check that they can be told apart at that size.
- Backgrounds fill a tall screen, so the middle of a picture is what shows.
- iPhones before iOS 17.4 cannot play WebM videos. They show the category's `light` colours instead, so choose those with care.

