// The controls over a film. They are Jellyfin's own, and Jellyfin still does everything they do: this gives each button a
// name and one of Lounge's icons, and styles/50-player.css puts them in place. Without it, Jellyfin's standard controls are shown.
// Each button: where it is, its name, its icon, and how it reads while it is on.
const PLAYER = [
  ['.osdHeader .videoOsd-appBar > button', 'Back', 'left'],
  ['.osdHeader [aria-controls="app-sync-play-menu"]', 'Watch together', 'together'],
  ['.osdHeader [aria-controls="app-remote-play-menu"]', 'Cast', 'cast'],
  // The same three in Jellyfin's older layout.
  ['.osdHeader .headerBackButton', 'Back', 'left'],
  ['.osdHeader .headerSyncButton', 'Watch together', 'together'],
  ['.osdHeader .headerCastButton', 'Cast', 'cast'],
  ['.btnSubtitles', 'Subtitles', 'subs'],
  ['.btnAudio', 'Audio', 'sound'],
  ['.btnVideoOsdSettings', 'Options', 'settings'],
  ['.btnPreviousTrack', 'Previous', 'previous'],
  ['.btnPreviousChapter', 'Chapter', 'previous'],
  ['.btnRewind', 'Rewind', 'rewind'],
  ['.btnPause', 'Pause', 'pause', '.play_arrow', 'Play', 'play'],
  ['.btnFastForward', 'Forward', 'forward'],
  ['.btnNextChapter', 'Chapter', 'next'],
  ['.btnNextTrack', 'Next', 'next'],
  ['.btnRecord', 'Record', 'record'],
  ['.buttonMute', 'Mute', 'sound', '.volume_off', 'Muted', 'muted'],
  ['.btnUserRating', 'Favourite', 'saved'],
  ['.btnAirPlay', 'AirPlay', 'cast'],
  ['.btnPip', 'Pop out', 'popout'],
  ['.btnFullscreen', 'Full screen', 'full', '.fullscreen_exit', 'Window', 'window'],
];
// How fast the handle on the bar goes along with the pointer: just as fast on the bar itself, ever slower further up the
// screen, down to a twelfth, and up to three times as fast below the bar.
const pace = (y, bar) =>
  y < bar.top
    ? Math.pow(12, (Math.max(0, y) - bar.top) / bar.top)
    : 1 + (2 * Math.max(0, y - bar.bottom)) / Math.max(40, innerHeight - bar.bottom);
// Holding that handle. It tells Jellyfin's bar what the browser would: 'input' while it moves, and 'change' once it is let go.
const seeking = {
  now: null,
  tell(what) {
    const { bar, at } = seeking.now;
    bar.value = +bar.min + at * (bar.max - bar.min);
    bar.dispatchEvent(new Event(what, { bubbles: true }));
  },
  down(e) {
    const bar = e.target;
    if (!bar.matches || !bar.matches('.osdPositionSlider') || bar.disabled) return;
    // The browser would move the handle as well.
    if (e.type !== 'pointerdown') {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (e.button || !e.isPrimary) return;
    const box = bar.getBoundingClientRect(),
      knob = parseFloat(getComputedStyle(bar.parentNode.querySelector('.sliderBubbleTrack')).left) * 2 || 0,
      room = Math.max(1, box.width - knob),
      way = getComputedStyle(bar).direction === 'rtl' ? -1 : 1,
      under = (x) => (way > 0 ? x - box.left - knob / 2 : box.right - x - knob / 2) / room,
      at = (bar.value - bar.min) / (bar.max - bar.min) || 0,
      there = Math.max(0, Math.min(1, under(e.clientX)));
    // Pressed beside the handle, it comes to the pointer.
    seeking.now = { bar, box, room, way, under, id: e.pointerId, x: e.clientX, at: Math.abs(there - at) * room > knob / 2 ? there : at };
    bar.setPointerCapture(e.pointerId);
    bar.focus({ preventScroll: true });
    seeking.tell('input');
  },
  move(e) {
    const s = seeking.now;
    if (!s || e.pointerId !== s.id) return;
    const speed = pace(e.clientY, s.box),
      step = ((e.clientX - s.x) * s.way) / s.room,
      gap = s.under(e.clientX) - s.at;
    s.x = e.clientX;
    if (!step) return;
    s.at += step * speed;
    // Back on the bar, the handle catches up with the pointer a little with every move.
    if (speed === 1 && gap * step > 0) s.at += Math.sign(step) * Math.min(Math.abs(gap - step), Math.abs(step) / 2);
    s.at = Math.max(0, Math.min(1, s.at));
    seeking.tell('input');
  },
  up(e) {
    if (!seeking.now || e.pointerId !== seeking.now.id) return;
    seeking.tell('change');
    seeking.now = null;
  },
  listen(on) {
    const each = on ? 'addEventListener' : 'removeEventListener';
    ['pointerdown', 'mousedown', 'touchstart'].forEach((k) => document[each](k, seeking.down, { capture: true, passive: false }));
    document[each]('pointermove', seeking.move, true);
    ['pointerup', 'pointercancel'].forEach((k) => document[each](k, seeking.up, true));
    seeking.now = null;
  },
};
const player = {
  on: false,
  vars: [],
  classes: [],
  channel: false,
  // Puts the theme on Jellyfin's page while something plays. channel: whether it was opened from the program guide.
  show(place, channel) {
    if (!look) return;
    const root = document.documentElement;
    player.hide();
    player.on = true;
    player.channel = !!channel;
    const vars = { ...look.vars, ...colouring(place, 'none') };
    player.vars = Object.keys(vars).filter((k) => vars[k]);
    player.vars.forEach((k) => root.style.setProperty(k, vars[k]));
    player.classes = ['lounge-player'].concat(
      look.classes.split(' ').filter((c) => /^corners-/.test(c)),
      channel ? 'lounge-channel' : [],
    );
    root.classList.add(...player.classes);
    player.theme = look.id + look.version;
    player.name();
    seeking.listen(true);
    if (channel) tuned.listen(true);
    // Jellyfin builds its page a little later, and swaps icons as it plays.
    player.timer = setInterval(player.name, 200);
  },
  hide() {
    if (!player.on) return;
    const root = document.documentElement;
    player.on = false;
    clearInterval(player.timer);
    seeking.listen(false);
    tuned.listen(false);
    player.vars.forEach((k) => root.style.removeProperty(k));
    root.classList.remove(...player.classes, 'lounge-paused');
    // The bar at the top is on Jellyfin's other pages too.
    document.querySelectorAll('.l-named-button').forEach((el) => el.remove());
  },
  name() {
    const page = document.querySelector('#videoOsdPage:not(.hide)');
    if (player.channel) {
      document.documentElement.classList.toggle('lounge-paused', tuned.paused());
      tuned.tell();
      grade.tell();
    }
    PLAYER.forEach(([where, usual, pic, mark, other, otherPic]) => {
      const box = where.startsWith('.osdHeader') ? document : page,
        button = box && box.querySelector(where);
      if (!button) return;
      const name = (player.channel && { Back: 'Return to Program Guide (Back)', Options: 'Quality' }[usual]) || usual,
        now = mark && button.querySelector(mark) ? [other, otherPic] : [name, pic],
        key = now.join() + player.theme;
      let label = button.querySelector('.l-named-button');
      if (label && label.dataset.now === key) return;
      if (!label) {
        label = document.createElement('span');
        label.className = 'l-named-button';
        button.appendChild(label);
      }
      label.dataset.now = key;
      render([icon(now[1], 22), h('b', null, now[0])], label);
    });
  },
};
