// What is remembered from one visit to the next. themes, the kinds of picture of the day, is saved as subjects. looks holds
// the changes made to each theme, so that returning to a theme restores them.
const ROOM = 4; // steps on the Spacing slider: at the last one the page is as full as it can be
const KEPT = [
  'sort',
  'flip',
  'view',
  'picks',
  'info',
  'back',
  'themes',
  'skips',
  'sound',
  'motion',
  'detail',
  'player',
  'posters',
  'clutter',
  'clips',
  'speech',
  'theme',
  'looks',
  'single',
  'wait',
  'mode',
  'town',
  'stations',
  'tuned',
  'band',
  'airs',
];
// The settings that a theme can start with, and what each may be.
const DRESS = {
  back: (v) => BACKS.includes(v),
  themes: (v) => Array.isArray(v),
  sound: (v) => sounds.names.includes(v),
  motion: (v) => v === 'Full' || v === 'Reduced',
  posters: (v) => v === 'Full' || v === 'Simple',
  clutter: (v) => [0, 1, 2, 3, ROOM].includes(v),
  view: (v) => VIEWS.includes(v),
  clips: (v) => typeof v === 'boolean',
  speech: (v) => typeof v === 'boolean',
};
const USUAL = {
  back: 'film',
  themes: [],
  sound: 'Normal',
  motion: 'Full',
  posters: 'Full',
  clutter: 2,
  view: 'Flow',
  clips: true,
  speech: true,
};
const fitting = (from) => Object.keys(DRESS).reduce((all, k) => (DRESS[k](from[k]) ? { ...all, [k]: from[k] } : all), {});
// The settings that belong to the person and not to a theme, so no theme sets them and none of them goes with a theme.
// mode: how much of Lounge is shown. single: whether the second half of a double click is left out. wait: for how long after a click, in
// milliseconds. town: where the Radio Player looks for stations, or null before one is chosen. stations: where the Radio Player gets its
// stations from: the internet, the library, or both. tuned: the favourite stations of internet radio.
const MODES = ['basic', 'normal', 'advanced']; // each has everything of the one before it
const WAIT = { least: 200, most: 1000, step: 100 };
const STATIONS = ['mix', 'public', 'library'];
const HABITS = {
  mode: (v) => MODES.includes(v),
  single: (v) => typeof v === 'boolean',
  wait: (v) => Number.isInteger(v) && v >= WAIT.least && v <= WAIT.most,
  town: (v) => !!v && typeof v.Name === 'string' && typeof v.Code === 'string' && Number.isFinite(v.Lat) && Number.isFinite(v.Lon),
  stations: (v) => STATIONS.includes(v),
  tuned: (v) => Array.isArray(v) && v.every((s) => s && typeof s.Name === 'string' && Array.isArray(s.Feeds) && s.Feeds.length > 0),
};
const habits = (from) =>
  Object.keys(HABITS).reduce((all, k) => (HABITS[k](from[k]) ? { ...all, [k]: from[k] } : all), {
    mode: 'normal',
    single: true,
    wait: 200,
    town: null,
    stations: 'mix',
    tuned: [],
  });
// What a mode does without: Ultra Basic has nothing that narrows or sorts the library or tells about each title, and only Advanced has the
// filter. What was chosen there is only passed over, so it is back with the mode. Always the same objects, as lists compare what they
// were made with.
const BARE = {
  basic: { sort: 'A to Z', flip: false, picks: [], filters: {}, genre: null, info: [] },
  normal: { filters: {} },
};
const bare = (s) => (BARE[s.mode] ? { ...s, ...BARE[s.mode] } : s);
// Before there were modes, there was Ultra Simple, which was on or off.
const moded = ({ ultra, ...rest }) => (ultra ? { mode: 'basic', ...rest } : rest);
const saved = {
  read(userId) {
    try {
      return moded(JSON.parse(localStorage.getItem('lounge-' + userId)) || {});
    } catch (e) {
      return {};
    }
  },
  write(userId, value) {
    try {
      localStorage.setItem('lounge-' + userId, JSON.stringify(value));
    } catch (e) {
      /* storage is full or blocked, so the choices last for this visit only */
    }
  },
};

// The choices that are also kept on the server. They are the same on every device, and an administrator can change them for
// someone else. The rest, such as the order of the list, belongs to one device. Phones have a view of their own.
const SHARED = ['theme', 'looks', ...Object.keys(DRESS), ...Object.keys(HABITS)];
const called = (k) => (k === 'themes' ? 'subjects' : touched() && (k === 'view' || k === 'clutter') ? 'phone-' + k : k);
const packed = (s, keys = SHARED) => keys.reduce((all, k) => (s[k] === undefined ? all : { ...all, [called(k)]: s[k] }), {});
const unpacked = (kept) => SHARED.reduce((all, k) => (kept[called(k)] === undefined ? all : { ...all, [k]: kept[called(k)] }), {});
const account = {
  first: 'aquarium', // the server's theme for whoever has not chosen one
  stamp: 0, // which of the server's copies this page has
  waiting: null, // changes that are about to be sent, and whose they are
  timer: 0,
  sending: Promise.resolve(),
  // Settings are sent a moment after the last change, as a slider makes many. failed is called if that does not work.
  put(id, values, failed) {
    if (account.waiting && account.waiting.id !== id) account.flush();
    account.waiting = { id, failed, values: { ...(account.waiting || {}).values, ...values } };
    clearTimeout(account.timer);
    account.timer = setTimeout(account.flush, 500);
  },
  flush() {
    const job = account.waiting;
    clearTimeout(account.timer);
    account.waiting = null;
    if (!job) return account.sending;
    account.sending = account.sending.then(async () => {
      try {
        const { Stamp } = await api().ajax({
          type: 'POST',
          url: api().getUrl('Lounge/Settings/' + job.id),
          data: JSON.stringify(job.values),
          contentType: 'application/json',
          dataType: 'json',
        });
        // Any other number means the settings also changed elsewhere. They are read when Lounge is next opened.
        if (job.id === api().getCurrentUserId() && Stamp === account.stamp + 1) account.stamp = Stamp;
      } catch (e) {
        if (job.failed) job.failed(e);
        else console.warn('Lounge could not save its settings on the server.', e);
      }
    });
    return account.sending;
  },
  // Takes over the server's copy. If it has none yet, what this device remembers becomes the first.
  take(id, kept) {
    if (!kept) return;
    account.stamp = kept.Stamp;
    const mine = saved.read(id);
    // Habits that the server does not have were never chosen, so they stay as Lounge has them.
    if (kept.Settings)
      saved.write(id, { ...mine, ...Object.keys(HABITS).reduce((none, k) => ({ ...none, [k]: undefined }), {}), ...local(kept.Settings) });
    else if (mine.theme) account.put(id, packed({ ...mine, themes: mine.subjects }));
  },
};
// The server's copy, by the names that this device uses.
const local = (kept) => {
  const { themes, ...rest } = unpacked(moded(kept));
  return themes === undefined ? rest : { ...rest, subjects: themes };
};

const today = () => {
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].join('-');
};

// Whether the settings were opened from one of Jellyfin's own pages. start.js sets the flag.
const asked = () => {
  const on = sessionStorage.getItem('lounge-prefs') === '1';
  sessionStorage.removeItem('lounge-prefs');
  return on;
};
