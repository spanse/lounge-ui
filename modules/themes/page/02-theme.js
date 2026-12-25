// The theme: everything about how Lounge looks and sounds that is not layout. A theme is a folder with a theme.json, which
// modules/themes/README.md describes. Whatever a theme leaves out is filled in here, so the smallest theme is a name and a colour.

// The parts of the library that a theme can dress on their own, by the names this script uses for them.
const PARTS = {
  all: 'everything',
  resume: 'continue',
  film: 'films',
  series: 'series',
  saved: 'favourites',
  sets: 'collections',
  lists: 'playlists',
};
const PLACES = [...Object.values(PARTS), 'curator'];
const STAND_IN = {
  everything: 'all',
  continue: 'resume',
  films: 'film',
  series: 'series',
  favourites: 'saved',
  collections: 'sets',
  playlists: 'lists',
  curator: 'curator',
};
// The values a theme can use. The first in each list is the default.
const SHAPES = ['rounded', 'square', 'arch', 'cut', 'bell'],
  HOVERS = ['lift', 'wobble', 'glow', 'none'],
  CORNERS = ['round', 'soft', 'square'],
  TRAILS = ['none', 'sparks', 'embers'],
  CLICKS = ['ring', 'bubbles', 'sparks', 'none'],
  LOADERS = ['bob', 'pulse', 'spin', 'none'],
  BUTTONS = ['plain', 'bubbles'],
  MOVEMENTS = ['plain', 'jelly'],
  LINES = ['single', 'double'],
  TYPES = ['standard', 'non-standard'],
  SUBJECTS = ['jellyfish', 'aquarium', 'coast', 'land', 'wild', 'space', 'city', 'earth'],
  VOICES = ['sine', 'triangle', 'square', 'sawtooth'];
// How light a colour may be, from 0 to 1, so that text can always be read and what is selected always stands out.
const DARK = 0.1,
  BACKDROP = 0.5,
  VIVID = 0.2,
  PALE = 0.45;
const GREY = '#8fb4e8',
  OPACITY = 0.3, // of the panels
  WOOD = '#6d452b';

/* ---------------------------------------------------------------- colours */
const isHex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const isGradient = (v) => typeof v === 'string' && /^(linear|radial|conic)-gradient\([#\w\s.,%()-]+\)$/.test(v);
const hexes = (v) => [1, 3, 5].map((i) => parseInt(v.substr(i, 2), 16));
const blend = (a, b, k) => {
  const to = hexes(b);
  return (
    '#' +
    hexes(a)
      .map((v, i) =>
        Math.round(v + (to[i] - v) * k)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
};
const bright = (v) => {
  const [r, g, b] = hexes(v).map((c) => Math.pow(c / 255, 2.2));
  return 0.21 * r + 0.72 * g + 0.07 * b;
};
const contrast = (a, b) => (Math.max(bright(a), bright(b)) + 0.05) / (Math.min(bright(a), bright(b)) + 0.05);
// Which colours a theme may use for what. A non-standard theme may use any colour for anything.
const CHECKED = {
  dark: (v) => isHex(v) && bright(v) <= DARK,
  backdrop: (v) => isHex(v) && bright(v) <= BACKDROP,
  vivid: (v) => isHex(v) && bright(v) >= VIVID,
  pale: (v) => isHex(v) && bright(v) >= PALE,
  ink: (v, on) => isHex(v) && contrast(v, on) >= 4.5,
};
const UNCHECKED = { dark: isHex, backdrop: isHex, vivid: isHex, pale: isHex, ink: isHex };
// One colour is enough: the others are worked out from it.
function shades(given, fits, from = {}) {
  const pick = (key, make, ok = isHex) => (ok(given[key]) ? given[key] : make());
  const accent = pick('accent', () => from.accent || GREY, fits.vivid),
    same = accent === from.accent;
  const or = (key, make, ok) => pick(key, () => (same && from[key]) || make(), ok);
  const accent2 = or('accent2', () => blend(accent, '#000000', 0.2)),
    light = or('light', () => blend(accent, '#ffffff', 0.62));
  return {
    accent,
    accent2,
    light,
    ink: or(
      'ink',
      () => blend(accent, '#000000', 0.88),
      (v) => fits.ink(v, accent),
    ),
    deep: or('deep', () => blend(accent, '#080a12', 0.8), fits.dark),
    button: or('button', () => 'linear-gradient(180deg, ' + light + ', ' + accent + ' 46%, ' + accent2 + ')', isGradient),
  };
}
const number = (v, or, least = 0, most = 2) => (typeof v === 'number' && v >= least && v <= most ? v : or);
const point = (v, least, most) => (Array.isArray(v) && v.length === 2 && v.every((n) => number(n, null, least, most) !== null) ? v : null);
// The animated light behind the page, used wherever a theme has no picture or video.
function lighting(given, c, fits) {
  const pick = (key, or, ok = fits.backdrop) => (ok(given[key]) ? given[key] : or),
    at = point(given.lampAt, -1, 2) || [0.2, 1.1];
  return {
    top: pick('top', blend(c.deep, c.accent, 0.3)),
    mid: pick('middle', blend(c.deep, c.accent, 0.06)),
    low: pick('bottom', blend(c.deep, '#000000', 0.6)),
    lampColour: pick('lamp', blend(c.accent, '#ffffff', 0.25), isHex),
    lamp: [...at, number(given.lampPower, 0.5)],
    ray: number(given.rays, 0),
    snow: number(given.dust, 0),
    bloom: number(given.glow, 0.5),
    spots: number(given.spots, 0),
    waves: number(given.waves, 0),
  };
}

// The bookcase of the Bookshelf view. Its boards and sides are one colour, lit from above, and the trim is their front edge.
function carpentry(given, fits) {
  const shelves = isHex(given.shelves) ? given.shelves : WOOD,
    darker = (k) => blend(shelves, '#000000', k);
  return {
    '--shelf': shelves,
    '--shelf-trim': isHex(given.trim) ? given.trim : blend(shelves, '#ffffff', 0.2),
    '--shelf-side': darker(0.22),
    '--shelf-low': darker(0.3),
    '--shelf-end': darker(0.43),
    '--shelf-foot': darker(0.6),
    '--shelf-back': hexes(fits.dark(given.back) ? given.back : '#100a09').join(','),
  };
}

/* ----------------------------------------------------------------- icons */
// An SVG file goes into the page itself, so that its parts can move. Scripts, styles and outside links are removed first.
const BANNED = 'script,style,foreignObject,iframe,object,embed,audio,video,animate,animateMotion,animateTransform,set,title,desc,metadata';
const MOVES = ['pulse', 'trail', 'sway', 'swim', 'spin', 'flicker', 'bob', 'nudge'];
let drawings = 0;
function drawing(text) {
  const root = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement;
  if (root.nodeName !== 'svg' || root.querySelector('parsererror')) return null;
  const mine = 'l-i' + ++drawings + '-';
  root.querySelectorAll(BANNED).forEach((el) => el.remove());
  [root, ...root.querySelectorAll('*')].forEach((el) =>
    Array.from(el.attributes).forEach((a) => {
      const name = a.name.toLowerCase(),
        value = a.value.trim();
      if (
        name.startsWith('on') ||
        (/href$/.test(name) && !/^(#|data:image\/(png|jpe?g|webp|gif);)/i.test(value)) ||
        /url\(\s*['"]?[^#'"\s]/i.test(value)
      )
        el.removeAttribute(a.name);
      // Two icons may both call something "a", and on one page the first would be used for both.
      else if (name === 'id') el.setAttribute('id', mine + value);
      else if (/href$/.test(name) && value[0] === '#') el.setAttribute(a.name, '#' + mine + value.slice(1));
      else if (value.includes('url('))
        el.setAttribute(a.name, value.replace(/url\(\s*['"]?#([^'")\s]+)['"]?\s*\)/g, 'url(#' + mine + '$1)'));
    }),
  );
  const wide = +root.getAttribute('width') || 24,
    box = root.getAttribute('viewBox') || '0 0 ' + wide + ' ' + (+root.getAttribute('height') || wide);
  // What is set on the drawing as a whole goes onto a group around each of its layers.
  const around = document.createElementNS(root.namespaceURI, 'g');
  Array.from(root.attributes).forEach((a) => {
    if (!/^(xmlns.*|viewBox|width|height|id|class|version|x|y)$/.test(a.name)) around.setAttribute(a.name, a.value);
  });
  const write = (nodes) => {
    const g = around.cloneNode(false);
    nodes.forEach((n) => g.appendChild(n.cloneNode(true)));
    return new XMLSerializer().serializeToString(g).replace(/>\s+</g, '><');
  };
  // Every group that moves becomes a picture of its own, which the graphics card can move without the page being drawn again.
  const layers = [];
  let still = [];
  const rest = () => {
    if (still.length) layers.push({ html: write(still) });
    still = [];
  };
  const all = Array.from(root.children);
  all.forEach((el) => {
    const move = el.getAttribute('data-move');
    if (el.nodeName !== 'g' || !(MOVES.includes(move) || move === 'frames')) {
      still.push(el);
      return;
    }
    rest();
    const strip = move === 'frames' ? el : Array.from(el.children).find((n) => n.getAttribute('data-move') === 'frames');
    const frames = strip && { n: Math.max(1, Math.min(60, +strip.getAttribute('data-frames') || 1)), html: write([strip]) };
    if (strip && strip !== el) strip.remove();
    layers.push({
      move: move === 'frames' ? null : move,
      hover: el.getAttribute('data-when') === 'hover',
      html: strip === el ? null : write([el]),
      frames,
    });
  });
  rest();
  return { box, layers, flat: write(all) };
}
const inside = (html) => ({ dangerouslySetInnerHTML: { __html: html } });
function strip(box, { n, html }) {
  const [x, y, w, tall] = box.split(/[\s,]+/).map(Number);
  return h(
    'span',
    { class: 'rows' },
    h('svg', {
      viewBox: [x, y, w * n, tall].join(' '),
      style: { width: n * 100 + '%', animationTimingFunction: 'steps(' + n + ')' },
      ...inside(html),
    }),
  );
}
// The icon of one part of the library.
function mark(place, size = 28) {
  const own = look.icons[place],
    style = { width: size + 'px', height: size + 'px' };
  if (!own) return h('span', { class: 'pet plain', 'aria-hidden': 'true', style }, icon(STAND_IN[place], size));
  if (own.src) return h('span', { class: 'pet', 'aria-hidden': 'true', style }, h('img', { src: own.src, alt: '', draggable: false }));
  return h(
    'span',
    { class: 'pet', 'aria-hidden': 'true', style },
    own.layers.map((l, i) => {
      const cls = (l.move ? 'i-' + l.move : '') + (l.hover ? ' when' : '');
      if (!l.frames) return h('svg', { key: i, viewBox: own.box, class: cls, ...inside(l.html) });
      return h('span', { key: i, class: cls }, l.html && h('svg', { viewBox: own.box, ...inside(l.html) }), strip(own.box, l.frames));
    }),
  );
}

/* --------------------------------------------------------------- the file */
const object = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const words = (v, or = '') => (typeof v === 'string' ? v.slice(0, 200) : or);
const one = (v, list) => (list.includes(v) ? v : list[0]);
// A file in the theme's folder, of a kind that fits where it is used.
const PICTURE = /\.(svg|png|jpe?g|webp|gif|avif)$/i,
  DRAWING = /\.svg$/i,
  VIDEO = /\.(webm|mp4)$/i,
  AUDIO = /\.(ogg|mp3|wav)$/i,
  FONT = /\.(woff2?|ttf|otf)$/i,
  STYLE = /\.css$/i;
const isFile = (v, kind) => typeof v === 'string' && /^[^:?#\\]+$/.test(v) && kind.test(v) && v[0] !== '/' && !v.split('/').includes('..');

// Reads the settings a theme starts with into the names that the settings page uses.
function preset(given) {
  const s = object(given),
    out = {},
    put = (key, value, ok) => {
      if (ok) out[key] = value;
    };
  const back = { theme: 'film', daily: 'daily', artwork: 'art', none: 'none' }[s.background];
  put('back', back, back);
  put('themes', s.pictureOfTheDay, Array.isArray(s.pictureOfTheDay) && s.pictureOfTheDay.every((k) => SUBJECTS.includes(k)));
  put('sound', s.sounds, sounds.names.includes(s.sounds));
  put('motion', s.animations, ['Full', 'Reduced'].includes(s.animations));
  put('posters', s.posters, ['Full', 'Simple'].includes(s.posters));
  put('clutter', s.clutter, [0, 1, 2, 3, ROOM].includes(s.clutter));
  put('view', s.view, VIEWS.includes(s.view));
  put('clips', s.clips, typeof s.clips === 'boolean');
  put('speech', s.speech, typeof s.speech === 'boolean');
  return out;
}

// Turns a theme.json into a theme with nothing missing. It loads no files yet.
function tailor(id, version, given) {
  const t = object(given),
    file = (name, kind = PICTURE) =>
      isFile(name, kind)
        ? api().getUrl('Lounge/Themes/' + encodeURIComponent(id) + '/' + name.split('/').map(encodeURIComponent).join('/')) + '?' + version
        : null,
    list = (v) => (Array.isArray(v) ? v : [v]).map((one) => file(one, FONT)).filter(Boolean);
  const type = one(t.type, TYPES),
    standard = type === 'standard',
    fits = standard ? CHECKED : UNCHECKED;
  const colours = object(t.colours),
    posters = object(t.posters),
    pointer = object(t.pointer),
    slider = object(t.slider),
    loading = object(t.loading),
    cats = object(t.categories),
    base = object(cats.shared),
    first = shades({ ...colours, ...object(base.colours) }, fits);
  const parts = {};
  PLACES.forEach((place) => {
    // Playlists came later than most themes. One that says nothing about them has them look like Collections, but for the icon.
    const c = { ...(place === 'playlists' ? { ...object(cats.collections), icon: undefined } : {}), ...object(cats[place]) },
      back = { ...object(base.background), ...object(c.background) },
      own = shades(object(c.colours), fits, first);
    const film = {
      video: file(back.video, VIDEO),
      small: file(back.videoSmall, VIDEO) || file(back.video, VIDEO),
      picture: file(back.picture),
      shade: number(back.shade, 0, 0, 1),
      credit: ['title', 'detail', 'place', 'by', 'licence'].reduce((all, k) => ({ ...all, [k]: words(object(back.credit)[k]) }), {}),
    };
    parts[place] = {
      icon: file(c.icon || base.icon),
      colours: own,
      onFilm: back.colours ? shades(object(back.colours), fits, own) : own,
      film: film.video || film.picture ? film : null,
      light: lighting({ ...object(base.light), ...object(c.light) }, own, fits),
    };
  });
  const font = (v) => {
    const f = Array.isArray(v) || typeof v === 'string' ? { files: v } : object(v);
    return { files: list(f.files), weight: /^\d{1,4}( \d{1,4})?$/.test(f.weight) ? f.weight : '100 900' };
  };
  // A sound is a file, notes or 'none', or a list of these, where each can say how often it is heard.
  const isNote = (n) => Array.isArray(n) && n.length === 5 && n.every((v) => typeof v === 'number' && v >= 0);
  const heard = (v, inList) => {
    if (isFile(v, AUDIO)) return file(v, AUDIO);
    if (v === 'none') return v;
    if (Array.isArray(v)) {
      if (v.length && v.every(isNote)) return v;
      const some = inList ? [] : v.map((one) => heard(one, true)).filter(Boolean);
      return some.length ? some : undefined;
    }
    if (!v || typeof v !== 'object') return undefined;
    const { file: own, notes, chance, speech } = v,
      it = heard(own, true) || heard(notes, true);
    if (!it) return undefined;
    return { [typeof it === 'string' ? 'file' : 'notes']: it, chance: number(chance, undefined, 0, 1), speech: speech === true };
  };
  const clip = (v) => {
    const c = object(v),
      video = file(c.video, VIDEO);
    return video ? { video, small: file(c.videoSmall, VIDEO) || video, sound: file(c.sound, AUDIO), daily: c.every === 'day' } : null;
  };
  const short = object(t.clips),
    noises = object(t.sounds);
  const icons = object(t.icons),
    shade = fits.dark(colours.shade) ? colours.shade : '#0a0c16',
    shadow = fits.dark(colours.shadow) ? colours.shadow : '#05060c',
    titles = fits.pale(colours.titles) ? colours.titles : null,
    panels = object(t.panels),
    opacity = number(panels.opacity, OPACITY, 0, 1);
  return {
    id,
    version,
    name: words(t.name, id),
    about: words(t.about),
    author: words(t.author),
    preview: file(t.preview),
    settings: preset(t.settings),
    parts,
    buttons: {},
    icons: {},
    files: {
      style: standard ? null : file(t.style, STYLE),
      buttons: Object.keys(ICONS)
        .filter((k) => isFile(icons[k], DRAWING))
        .map((k) => [k, file(icons[k], DRAWING)]),
      headings: font(object(t.fonts).headings),
      text: font(object(t.fonts).text),
    },
    frost: number(panels.frost, 0.5, 0, 1),
    type,
    standard,
    backdrop: words(object(t.background).name, "The theme's own"),
    classes: [
      'shape-' + one(posters.shape, SHAPES),
      'hover-' + one(posters.hover, HOVERS),
      'corners-' + one(t.corners, CORNERS),
      'buttons-' + one(t.buttons, BUTTONS),
      'moves-' + one(t.movement, MOVEMENTS),
      isHex(panels.edge) ? 'edge-' + one(panels.edgeLine, LINES) : '',
      posters.float === false ? 'l-moored' : '',
      posters.shine === false && !file(posters.frame) ? 'l-matt' : '',
      file(posters.frame) ? 'l-framed' : '',
    ]
      .filter(Boolean)
      .join(' '),
    vars: {
      '--shade': hexes(shade).join(','),
      '--fill': String(opacity),
      // Small pieces of glass are clear until the panels are more solid than usual.
      '--fill-small': String(Math.max(0, (opacity - OPACITY) / (1 - OPACITY))),
      '--shadow': hexes(shadow).join(','),
      '--titles': titles,
      '--headings': fits.pale(colours.headings) ? colours.headings : titles,
      '--edge': isHex(panels.edge) ? hexes(panels.edge).join(',') : null,
      ...carpentry(object(t.bookcase), fits),
      '--floor': fits.dark(colours.floor) ? colours.floor : blend(first.deep, first.accent, 0.1),
      '--frame': file(posters.frame) ? 'url("' + file(posters.frame) + '")' : 'none',
      '--thumb': file(slider.picture) ? 'url("' + file(slider.picture) + '")' : null,
      '--grip': file(slider.picture) ? 'none' : null,
      '--thumb-w': file(slider.picture) ? number(slider.width, 44, 28, 90) + 'px' : null,
      '--thumb-h': file(slider.picture) ? number(slider.height, 40, 28, 64) + 'px' : null,
      '--cursor': hand(file(pointer.picture), pointer.at, 'default'),
      '--cursor-on': hand(file(pointer.buttonPicture) || file(pointer.picture), pointer.buttonAt || pointer.at, 'pointer'),
    },
    pointer: {
      trail: one(pointer.trail, TRAILS),
      click: one(pointer.click, CLICKS),
      picture: file(pointer.clickPicture),
      colour: isHex(pointer.colour) ? pointer.colour : null,
    },
    sounds: Object.keys(noises).reduce(
      (all, k) => ({ ...all, [k]: k === 'voice' ? VOICES.find((v) => v === noises[k]) : heard(noises[k]) }),
      {},
    ),
    speaks: Object.values(noises).some((v) => [].concat(v).some((one) => object(one).speech === true)),
    clips: { intro: clip(short.intro), play: clip(short.play), change: clip(short.change) },
    loading: {
      picture: file(loading.picture),
      move: one(loading.move, LOADERS),
      colours: Array.isArray(loading.colours) && loading.colours.every(isHex) && loading.colours.length > 1 ? loading.colours : null,
    },
  };
}
const hand = (url, at, otherwise) =>
  url ? 'url("' + url + '") ' + (point(at, 0, 127) || [0, 0]).map(Math.round).join(' ') + ', ' + otherwise : null;

/* ------------------------------------------------------------ putting it on */
const soon = (work, ms) => Promise.race([work, new Promise((r) => setTimeout(r, ms))]);
const quietly = (work, what) => work.catch((e) => console.warn('Lounge: the theme could not use ' + what + '.', e));
async function text(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(r.status + ' ' + url);
  return r.text();
}
async function face(name, { files, weight }) {
  const faces = files.map((url, i) => new FontFace('Lounge ' + name + ' ' + i, 'url("' + url + '")', { weight }));
  await Promise.all(faces.map((f) => f.load()));
  faces.forEach((f) => document.fonts.add(f));
  return faces;
}
const families = (faces) => faces.map((f) => "'" + f.family.replace(/['"]/g, '') + "', ").join('');

// Fetches a theme and what it needs to be seen for the first time. Something missing is left out, never the whole theme.
async function fetchTheme(id) {
  const { Version, Theme, Problems } = await get('Lounge/Themes/' + encodeURIComponent(id));
  if (!Theme) throw new Error(Problems[0]);
  const t = tailor(id, Version, Theme),
    { files } = t,
    name = id + ' ' + Version;
  const draw = async (url) => {
    if (!/\.svg\?/.test(url)) {
      await warm(url);
      return { src: url };
    }
    const d = drawing(await text(url));
    if (!d) throw new Error('This is not an SVG drawing: ' + url);
    return d;
  };
  const jobs = PLACES.filter((p) => t.parts[p].icon).map((p) =>
    quietly(
      draw(t.parts[p].icon).then((d) => {
        t.icons[p] = d;
      }),
      'its icon for ' + p,
    ),
  );
  files.buttons.forEach(([k, url]) =>
    jobs.push(
      quietly(
        draw(url).then((d) => {
          if (d.flat) t.buttons[k] = d;
        }),
        'its icon for ' + k,
      ),
    ),
  );
  t.faces = [];
  ['headings', 'text'].forEach((kind) => {
    if (files[kind].files.length)
      jobs.push(
        quietly(
          face(name + ' ' + kind, files[kind]).then((faces) => {
            t.faces.push(...faces);
            t.vars[kind === 'text' ? '--text' : '--big'] = families(faces) + 'Jost, Arial, sans-serif';
          }),
          'its font for ' + kind,
        ),
      );
  });
  if (files.style)
    jobs.push(
      quietly(
        new Promise((resolve, reject) => {
          const tag = document.createElement('link');
          tag.rel = 'stylesheet';
          tag.media = 'not all'; // fetched now, and used once the theme is put on
          tag.className = 'lounge-theme';
          tag.href = files.style;
          tag.onload = resolve;
          tag.onerror = () => reject(new Error('Could not load ' + files.style));
          document.head.appendChild(tag);
          t.tag = tag;
        }),
        'its style',
      ),
    );
  await soon(Promise.all(jobs), 6000);
  return t;
}
// Changes everything that is not drawn by the page itself. The page follows when it is next drawn.
function wear(t) {
  const was = look;
  look = t;
  if (t.tag) t.tag.media = 'all';
  if (was && was.tag && was !== t) was.tag.remove();
  if (was && was !== t) was.faces.forEach((f) => document.fonts.delete(f));
  if (tank) {
    tank.scenes = PLACES.reduce((all, p) => ({ ...all, [p]: t.parts[p].light }), {});
    tank.frost = t.frost;
    tank.trail = t.pointer.trail;
    tank.trailColour = t.pointer.colour;
    tank.bubbles = t.pointer.click === 'bubbles';
  }
  if (froth) froth.look(t.pointer);
  sounds.use(t.sounds);
  // start.js shows these before anything else has loaded.
  const c = t.parts.everything.colours;
  try {
    localStorage.setItem('lounge-look', JSON.stringify({ ...t.loading, floor: t.vars['--floor'], button: c.button, ink: c.ink }));
  } catch (e) {
    /* storage is full or blocked, which only costs the themed loading screen */
  }
}
// The colours for one part of the library. With artwork or the picture of the day behind the page, the stylesheet takes them from that.
function colouring(place, back) {
  const { colours, onFilm, film } = look.parts[place];
  if (back === 'art' || back === 'daily') return {};
  const c = back === 'film' && film ? onFilm : colours;
  return { '--acc': c.accent, '--acc2': c.accent2, '--ink': c.ink, '--deep': c.deep, '--pill': c.button, '--light': c.light };
}
// Finds the theme an account last used, or the server's choice, or the plain one that is always there.
async function firstTheme(ids) {
  for (const id of ids.filter((v, i) => v && ids.indexOf(v) === i)) {
    try {
      wear(await fetchTheme(id));
      return;
    } catch (e) {
      console.warn('Lounge could not open the theme "' + id + '".', e);
    }
  }
  wear(tailor('default', '0', { name: 'Default' }));
}
