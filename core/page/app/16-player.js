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
const player = {
  on: false,
  vars: [],
  classes: [],
  // Puts the theme on Jellyfin's page while something plays. film: whether it is a film or an episode.
  show(place) {
    if (!look) return;
    const root = document.documentElement;
    player.hide();
    player.on = true;
    const vars = { ...look.vars, ...colouring(place, 'none') };
    player.vars = Object.keys(vars).filter((k) => vars[k]);
    player.vars.forEach((k) => root.style.setProperty(k, vars[k]));
    player.classes = ['lounge-player'].concat(look.classes.split(' ').filter((c) => /^corners-/.test(c)));
    root.classList.add(...player.classes);
    player.theme = look.id + look.version;
    player.name();
    // Jellyfin builds its page a little later, and swaps icons as it plays.
    player.timer = setInterval(player.name, 200);
  },
  hide() {
    if (!player.on) return;
    const root = document.documentElement;
    player.on = false;
    clearInterval(player.timer);
    player.vars.forEach((k) => root.style.removeProperty(k));
    root.classList.remove(...player.classes);
    // The bar at the top is on Jellyfin's other pages too.
    document.querySelectorAll('.l-named-button').forEach((el) => el.remove());
  },
  name() {
    const page = document.querySelector('#videoOsdPage:not(.hide)');
    PLAYER.forEach(([where, name, pic, mark, other, otherPic]) => {
      const box = where.startsWith('.osdHeader') ? document : page,
        button = box && box.querySelector(where);
      if (!button) return;
      const now = mark && button.querySelector(mark) ? [other, otherPic] : [name, pic],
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
