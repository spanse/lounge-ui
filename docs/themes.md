# Making a theme

A theme changes how Lounge looks and sounds. It never changes where things are or what they do. Lounge comes with two:

- **Aquarium**: footage from real aquariums, jellyfish in the menu, bubbles.
- **Default**: neutral dark panels with moving light and a colour for each part of the library.

[`examples/deep-space`](../examples/deep-space) is a third that uses nearly everything described here: photographs, its own icons, pointer, slider, font and sounds.

A theme is a folder with a `theme.json` and the pictures, videos, sounds and fonts that it names. Everything except the name can be left out.

## Start

1. Find the themes folder on the server. The Lounge page in the dashboard shows where it is. With Docker it is usually `data/lounge-themes` inside the config folder.
2. Copy the `_starter` folder there and name the copy, for example `my-theme`. Folders whose names begin with `_` or `.` are not listed.
3. Change `theme.json` in it with any text editor.
4. In Lounge, open **Settings**, then **Lounge**, and choose the theme. After changing its files, open the settings again and press the theme again. The server does not need a restart.

Lines that begin with `//` are notes. If something is wrong with a theme, an administrator sees what and where under the list of themes.

The smallest theme is a name and a colour:

```json
{ "name": "Gold", "colours": { "accent": "#c9a227" } }
```

## The parts of a theme

| Part | In `theme.json` | What it can be |
|---|---|---|
| Icons | `categories.*.icon`, `slider`, `icons` | SVG, PNG or WebP |
| Posters | `posters` | Shape, hover, floating, shine, a frame |
| Pointer | `pointer` | A picture, a trail, what a click shows |
| Background | `categories.*.background`, `categories.*.light` | Video, picture or moving light |
| Sounds | `sounds` | Files, notes, or a list of them |
| Clips | `clips` | An intro, one for Play, one between categories |
| Categories | `categories` | Icon, colours and background for each |
| Starting choices | `settings` | What the settings page begins with |

File names are relative to the theme's folder, such as `pictures/films.jpg`. **Capital letters count.** Colours are `#` and six digits.

### General

| Setting | Meaning |
|---|---|
| `name` | Shown in the settings |
| `about`, `author` | One line each, shown in the settings |
| `preview` | A picture for the settings, about 560 × 315. Without one, the theme's colours are shown |
| `corners` | `round`, `soft` or `square` |
| `colours.accent` | Selected things and the button to press. Any category can have its own |
| `colours.shade` | See-through panels. Keep it dark, as the text is white |
| `colours.shadow` | Shadows under words |
| `colours.floor` | The page before anything has loaded |
| `fonts.headings`, `fonts.text` | A font file, or several: `{ "files": ["a.woff2", "b.woff2"], "weight": "300 900" }` |
| `style` | A stylesheet for anything not covered here. It may stop working when Lounge changes |

### Starting choices

What the settings page begins with. Whoever uses the theme can change them, and Lounge keeps their changes for that theme.

| In `settings` | Values |
|---|---|
| `background` | `theme`, `daily`, `artwork`, `none` |
| `pictureOfTheDay` | A list of subjects, such as `["space"]` |
| `sounds` | `Off`, `Quiet`, `Normal` |
| `animations` | `Full`, `Reduced` |
| `posters` | `Full`, `Simple` |
| `clutter` | `0` to `4` |
| `view` | `Flow`, `Grid`, `List`, `Bookshelf` |
| `clips`, `speech` | `true` or `false`: whether clips and voice lines are on |

### Categories

`everything`, `continue`, `films`, `series`, `favourites`, `collections` and `curator`. What is under `shared` is for all of them. Each takes:

| Setting | Meaning |
|---|---|
| `icon` | Its icon in the side menu |
| `colours.accent` | Its colour. `accent2`, `light`, `ink` (text on the colour), `deep` (the darkest shade) and `button` (a CSS gradient) are worked out from it if left out |
| `background.video` | A WebM or MP4 that loops, without sound. 1080p is enough |
| `background.videoSmall` | A smaller copy for slower computers |
| `background.picture` | A picture in place of a video, 2560 × 1440 or less. It drifts slowly |
| `background.shade` | `0` to `1`: how much bright parts are darkened, so that text can be read |
| `background.colours` | Colours to use only while the video or picture is showing |
| `background.credit` | `title`, `detail`, `place`, `by` and `licence`, shown in the settings and with the background |
| `light` | The moving light when there is no video or picture |

`light` takes the colours `top`, `middle`, `bottom` and `lamp`, a place for the lamp such as `"lampAt": [0.2, 1.1]`, and amounts from `0` to `2`: `lampPower`, `waves`, `rays`, `dust`, `spots` and `glow`.

`background.name` at the top level, beside `categories`, is what the settings call the theme's background.

### Posters

| In `posters` | Values |
|---|---|
| `shape` | `rounded`, `square`, `arch`, `cut` (corners cut off) or `bell` (the Aquarium's) |
| `hover` | In Grid: `lift`, `wobble`, `glow` or `none` |
| `float` | `true` or `false`: whether posters float slowly in Flow |
| `shine` | `true` or `false` |
| `frame` | A see-through PNG laid over every poster, two wide by three high |

### Pointer

| In `pointer` | Values |
|---|---|
| `picture`, `at` | A picture up to 128 × 128, best 32 × 32, and the point in it that clicks, such as `[3, 3]` |
| `buttonPicture`, `buttonAt` | The same over buttons |
| `trail` | `none`, `sparks` or `embers` |
| `click` | `ring`, `bubbles`, `sparks` or `none` |
| `clickPicture` | A small picture that floats up from a click, in place of bubbles |
| `colour` | The colour of the trail and the click |

### Slider and loading screen

`slider` is the handle under the posters in Flow: `{ "picture": "icons/slider.svg", "width": 52, "height": 40 }`.

`loading` is shown while Lounge starts: a `picture`, how it moves (`bob`, `pulse`, `spin` or `none`), and two or more `colours` from top to bottom.

### Sounds

`tap` (a button), `step` (moving through posters), `up` and `down` (another part of the library), `open`, `back` and `play`. Each is one of:

- A file: `"tap": "sounds/tap.ogg"`. OGG, MP3 or WAV. Keep it short and quiet.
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

`chance`, from `0` to `1`, is how often it is heard. Those with a chance are tried first, in order. If none comes up, one of the others is chosen, or the built-in sound if there are no others. `speech` marks a voice line: one never starts while another is heard, it stops when a film opens, and it can be turned off in the settings.

`voice` is the kind of tone for notes: `sine`, `triangle`, `square` or `sawtooth`.

### Clips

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

### Icons that move

In an SVG, a group directly inside the drawing can move by itself:

```xml
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <circle cx="16" cy="16" r="6" fill="#ffb45e"/>
  <g data-move="spin"><circle cx="28" cy="16" r="2" fill="#ffffff"/></g>
</svg>
```

`data-move` is `spin`, `pulse`, `bob`, `sway`, `swim`, `trail`, `flicker` or `nudge`. Add `data-when="hover"` to move only under the mouse. Scripts, styles and links to other sites are taken out of the drawing.

The small icons on buttons can be replaced too: `"icons": { "play": "icons/play.svg" }`. The names are in [`01-icons.js`](../skin/app/01-icons.js).

### While something plays

The controls over a film need nothing of their own. They use the theme's colours, corners, fonts, pointer and `slider`. Their icons can be replaced like any other: `play`, `pause`, `previous`, `next`, `rewind`, `forward`, `sound`, `muted`, `subs`, `settings`, `saved`, `popout`, `full`, `window`, `together` and `cast`.

### On phones and tablets

A theme works there without anything extra. Three things to know:

- The icons for Everything, Continue watching, Films and Series are also the buttons along the bottom of a phone, at about 26 pixels. Check that they can be told apart at that size.
- Backgrounds fill a tall screen, so the middle of a picture is what shows.
- iPhones before iOS 17.4 cannot play WebM videos. They show the category's `light` colours instead, so choose those with care.

## Other people's work

Pictures, videos, sounds and fonts belong to whoever made them. To share a theme or add one to Lounge, use only work whose licence allows it, and name the author under `credit` and in a `CREDITS.md` in the folder. Artwork from films, games and shows usually cannot be shared.

The files of a theme can be fetched from the server without signing in, so put nothing private in the folder.
