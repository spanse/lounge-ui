# Themes

A theme changes how Lounge looks and sounds. It never changes where things are, or what they do.

## Official Themes

Default, Accessible (Minimal), Aquarium and Deep Space come with Lounge, are supported, and are updated with each release. Lounge Settings marks them as **Official**. Compatibility of other themes is not guaranteed.

| Theme | Look | Files |
|---|---|---|
| Default | Neutral dark panels, with a colour for each part of the library | [official/default](official/default) |
| Accessible (Minimal) | Plain dark panels, clear letters, more space, and one colour for whatever is selected | [official/accessible](official/accessible) |
| Aquarium | Footage from real aquariums, jellyfish in the menu, bubbles | [official/aquarium](official/aquarium) |
| Deep Space | Photographs from NASA, planets and satellites in the menu | [official/deep-space](official/deep-space) |

## Creating a Theme

| Step | Action |
|:---:|---|
| 1 | Open the [themes folder](#themes-folder) on the server |
| 2 | Copy `_starter` in it, and give the copy its own name. For a full example, copy [official/deep-space](official/deep-space) instead |
| 3 | Change `theme.json` and the files it names |
| 4 | Lounge Settings > choose the theme |
| 5 | Correct anything that Lounge lists under the themes |

- To import a theme, put its folder in the same place.
- The server does not need a restart. After changing a theme, choose it again.

### Themes folder

| Jellyfin | Folder |
|---|---|
| Docker | `/config/data/lounge-themes` |
| Linux package | `/var/lib/jellyfin/data/lounge-themes` |
| Windows | `C:\ProgramData\Jellyfin\Server\data\lounge-themes` |

- Lounge makes this folder the first time that it lists the themes. Dashboard > Plugins > Lounge > Settings shows where it is on your server.
- Each theme is a folder in it. Updates to Lounge never change them.

## Theme Assets

The following elements and assets can be customized. If not provided, the default will be used. The [theme reference](reference.md) has every value.

### Look

| Element | In `theme.json` | What to provide | Default |
|---|---|---|---|
| Colours | `colours` | Accent, titles, headings, panels, shadows and page, as `#` and six digits | Soft blue on dark, with white titles |
| Fonts | `fonts` | A font file for headings, and one for text | Jost |
| Corners | `corners` | `round`, `soft` or `square` | `round` |
| Panels | `panels` | `opacity` and `frost`, each from `0` to `1`, and the colour of an `edge` | `0.3`, `0.5` and no edge |
| Bookcase | `bookcase` | Colours for the shelves, their trim and the back | Brown wood |
| Round buttons | `buttons` | `plain` or `bubbles` | `plain` |
| Movement | `movement` | `plain` or `jelly` | `plain` |
| Posters | `posters` | Shape, hover, floating, shine, or a PNG frame | Rounded, lifts, floats, shines |
| Pointer | `pointer` | A picture, a trail, and what a click shows | The computer's own pointer, a ring on click |
| Slider | `slider` | A picture for the handle | A plain handle |
| Button icons | `icons` | SVG | Lounge's own icons |
| Loading screen | `loading` | A picture, how it moves, and its colours | A spinning ring on dark blue |

### Library sections

Each part of the library can have its own look: Everything, Continue watching, Films, Series, Favourites, Collections, Playlists and Curator. These go under `categories`.

| Element | In each category | What to provide | Default |
|---|---|---|---|
| Menu icon | `icon` | SVG, PNG or WebP | Lounge's own icon |
| Colour | `colours` | An accent. The other shades are worked out from it | The theme's accent |
| Background | `background` | A WebM or MP4 video with a smaller copy and a still picture, or only a picture, with its credit. [Which is shown when](#backgrounds-and-performance) | Moving light |
| Moving light | `light` | Colours, and amounts of waves, rays and dust | Made from the section's colour |

### Sounds and clips

| Element | In `theme.json` | What to provide | Default |
|---|---|---|---|
| Action sounds | `sounds` | `tap`, `step`, `up`, `down`, `open`, `back`, `play`: an OGG, MP3 or WAV file, or notes | Lounge's own quiet notes |
| Extra sounds | `sounds` | `start`, `favourite`, `watched`, `nothing`, `error` | Silent |
| Voice lines | `sounds` | A sound marked as `speech` | None |
| Clips | `clips` | A video for `intro`, `play` or `change` | None |

### In the settings

| Element | In `theme.json` | What to provide | Default |
|---|---|---|---|
| Type | `type` | `standard` or `non-standard` | `standard` |
| Name | `name` | **Required** | The folder's name |
| Description | `about`, `author` | One line each | None |
| Preview | `preview` | A picture, about 560 × 315 | The theme's colours |

### Theme type

Lounge Settings shows an icon for the type on every theme.

| Type | How a theme gets it | Checks | Own CSS | What it can change |
|---|---|---|---|---|
| Official | It is installed with Lounge | Every value | Not used | The look and feel, but not the layout or what the buttons do |
| Standard | `"type": "standard"`, or no `type` | Every value. Lounge uses its default for anything missing, misspelled or out of range | Not used | The same |
| Non-standard | `"type": "non-standard"` | None. Mistakes are not listed, and the limits below are off | A CSS file, named as `style` | Almost anything, so it may break when Lounge changes |

A theme cannot make itself official. Lounge goes by the folder it is in: the official themes are in the plugin's own `themes/official`, and all others are in the server's themes folder. A theme there with the same folder name as an official one replaces it, and is not marked as official.

### Built-in limits

These apply to official and standard themes. The last three apply to every theme.

| What | Limit |
|---|---|
| Colours behind text | A light colour is not used, because the text is white |
| Titles and headings | A dark colour is not used, because what is behind them is dark |
| Accent | A dark colour is not used, because it marks what is selected |
| Text on the accent | A colour that is hard to read on it is not used |
| Backgrounds | A very bright picture or video is darkened |
| Sound files | Stopped after 10 seconds, and turned down if they are very loud |
| Clips | Stopped after 10 seconds at most, and skipped with a click or a key |
| Missing files | Left out. The rest of the theme still works |

## Backgrounds and Performance

A moving background is the most expensive part of a theme, because it is drawn again and again for as long as Lounge is open. Not every device can do that, and not everyone wants it. **A theme should therefore look right with a moving background, a still one and none at all, and provide the files for each.**

### What to provide

For every section with a background of its own:

| File | In `background` | Shown when | Without it |
|---|---|---|---|
| Video, 1920 × 1080, up to 60 frames per second | `video` | Background Detail is **Detailed** | The `picture`, drifting slowly, or the moving light |
| Smaller video, such as 1280 × 720 at 30 frames per second | `videoSmall` | Background Detail is **Simple**, or the device cannot decode the full video smoothly. Phones start with it | The full video, also on slow devices |
| Still picture | `picture` | Background Detail is **Fast**, or the device has no hardware acceleration | One frame of the video on Fast. Artwork from the title without hardware acceleration |

- A theme with only a `picture` needs nothing else: the same file is used for every detail.
- A theme with only the moving light needs no files. On Fast it stands still. Without hardware acceleration, artwork from the title takes its place.
- With `background` set to `none`, no file is used: the page is a gradient in the section's `colours.deep`.

### What people can choose

| Setting | Choices |
|---|---|
| Background | The theme's own, the picture of the day, artwork from the title, or none |
| Background Detail | **Detailed**: full resolution and frame rate, reduced only if the GPU cannot keep up. **Simple**: a lower resolution, with at most 30 frames per second. **Fast**: a still background, drawn again only when the page changes |

A theme sets where Background starts, under [`settings`](#required). Background Detail belongs to each device, so a theme cannot set it.

### Hardware acceleration

Moving backgrounds need hardware-accelerated WebGL 2: a GPU, and a browser or app that uses it. Without it, the CPU would have to render every frame, which keeps one or more of its cores busy. Lounge then shows only still backgrounds, whatever the theme says. The badge at the top of **Lounge Settings** shows whether a device has it.

### Checklist

- The theme can be read and looks right with all four choices of Background, and with all three of Background Detail.
- It also does with hardware acceleration turned off in the browser. The panels then cannot blur what is behind them.
- Colours that only suit the video or picture are in `background.colours`. The section's own `colours` are for the moving light and for no background.
- `posters.float` and icons that never stop moving are used sparingly. The browser draws those again for every frame of the screen, whatever the background is, until Animations is set to Reduced.
- A theme for slow devices starts with `none` or `artwork`, as Accessible (Minimal) does with `none`.

## Theme Configuration

These are the options on the Lounge Settings page. A theme gives its starting defaults under `settings`. Whoever uses the theme can change them, and Lounge remembers their changes for each theme.

### Required

| Option | In `settings` | Values |
|---|---|---|
| Background | `background` | `theme`, `daily` (picture of the day), `artwork` (from the title), `none`. [What each one needs](#backgrounds-and-performance) |
| Sounds | `sounds` | `Off`, `Quiet`, `Normal` |

### If the theme uses them

| Option | In `settings` | Values | Default |
|---|---|---|---|
| Picture of the day | `pictureOfTheDay` | A list of `jellyfish`, `aquarium`, `coast`, `land`, `wild`, `space`, `city`, `earth` | All of them |
| Clips | `clips` | `true`, `false` | `true` |
| Voice lines | `speech` | `true`, `false` | `true` |

### Personal choices

These stay the same when someone changes theme. A theme that sets one replaces their choice, so leave them out unless the theme needs them.

| Option | In `settings` | Values | Default |
|---|---|---|---|
| View | `view` | `Flow`, `Grid`, `List`, `Bookshelf` | `Flow` |
| Spacing | `clutter` | `0` (most space) to `4` (most titles) | `2` |
| Animations | `animations` | `Full`, `Reduced` | `Full` |
| Poster detail | `posters` | `Full`, `Simple` | `Full` |

A small theme:

```json
{
  "name": "Gold",
  "settings": { "background": "theme", "sounds": "Normal" },
  "colours": { "accent": "#c9a227" }
}
```

## Structure

Themes are expected to match the following structure. Only `theme.json` has a fixed place, so leave out any folder that is not used.

```
my-theme/
├── theme.json       The theme. Names every file below
├── preview.jpg      Shown in the settings
├── theme.css        Extra styles
├── CREDITS.md       Who made the files, and their licences
├── fonts/           Headings and text
├── icons/           Menu sections, buttons, slider, loading screen
├── pictures/        Backgrounds, pointer, poster frame
├── videos/          Backgrounds and clips
└── sounds/          Action sounds and voice lines
```

- `theme.json` names each file by its path in the folder, such as `icons/films.svg`. **Capital letters count.**
- Folders whose names begin with `_` or `.` are not listed.
- Lounge checks official and standard themes in the same way. Anything misspelled, missing or out of range is listed for administrators under the themes, and its default is used.

## Sharing a Theme

Use only pictures, videos, sounds and fonts whose licence allows sharing, and name the authors under `credit` and in `CREDITS.md`. Artwork from films, games and shows usually cannot be shared.

The files of a theme can be fetched from the server without signing in, so put nothing private in the folder.

## In This Folder

| Folder or file | What it is |
|---|---|
| [official](official) | The themes that are installed with Lounge |
| [examples/starter](examples/starter) | The template, installed as `_starter` |
| [server](server) | Finds the themes, checks them and sends their files |
| [page](page) | Fills in what a theme leaves out, applies it, and lists the themes in Lounge's settings |
| [theme.schema.json](theme.schema.json) | The one list of what a theme can contain |
| [reference.md](reference.md) | Every value, explained |
| [tests](../../tests/README.md#modules-themes) | Checks the code that reads themes, and that the themes, the code and these pages agree |
