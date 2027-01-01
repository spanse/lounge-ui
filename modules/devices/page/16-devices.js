// Playing on another device, such as a TV. Every app that is open has a session on the server, and the server passes on what is
// asked of it. A Google Cast has none: only Jellyfin's own player can reach that, from Jellyfin's menu.
const ROOM_FOR = 3; // how many other devices the list always has room for
const REMOTE = 'lounge-remote'; // where this window remembers the device, for when the page is loaded again
// Where a film is now that has gone on from a place since then. since: 0 while it stands still.
const wentOn = ({ at, since }) => at + (since ? (Date.now() - since) * (TICKS / 1000) : 0);
const remote = {
  // The device that was chosen, to which everything goes that is played: its session, itself, and its name. once: it was only chosen
  // for one film. 'next' until that is played, and then 'now', for as long as it is on.
  at: null,
  now: null, // its session, as the server last told
  status: 'off', // what it does: on, paused, wait while something is about to start there, or off
  heard: { at: 0, since: 0 }, // where the film was, and since when it has gone on from there
  goal: null, // what it was asked to play, until it does
  held: {}, // the film that a button was pressed here for, and until when the server can still tell how it was before that
  moved: 0, // until when something else can take the place of what plays there, as that was asked for here
  quiet: 0, // until when the next one is waited for, while nothing plays
  told: 0, // when the server last told what it does
  missed: 0, // how many times in a row the server did not know the device
  changes: 0,
  timer: 0,

  say(status = remote.status) {
    const was = remote.status;
    remote.status = status;
    remote.changes++;
    if (status === 'off' && remote.at && remote.at.once === 'now') remote.choose(null);
    if (app) app.setState({ far: remote.changes });
    // How far it was watched has changed.
    if (was !== 'off' && status === 'off' && app) app.refresh();
  },
  // What of a session can be seen here. Most of the time nothing of it is new, and then nothing is drawn.
  looks(s) {
    const { NowPlayingItem: item, PlayState: p } = s;
    return [item && item.Id, remote.more(s), p && [p.IsPaused, p.VolumeLevel, p.IsMuted, p.AudioStreamIndex, p.SubtitleStreamIndex]].join();
  },
  // Whether something comes after what plays there. The server often does not know, or only knows an older list. Most apps go on with
  // the next episode by themselves.
  more({ NowPlayingItem: item, NowPlayingQueue, PlaylistItemId: place } = {}) {
    if (!item) return false;
    const queue = NowPlayingQueue || [],
      song = item.MediaType === 'Audio',
      n = queue.findIndex((x) => x.Id === item.Id && (!place || x.PlaylistItemId === place));
    return n >= 0 && (song || queue.length > 1) ? n < queue.length - 1 : song || item.Type === 'Episode';
  },
  // Every open app of this account, and those of others where this account may use them.
  async list() {
    const c = api(),
      all = await c.getSessions({ ControllableByUserId: c.getCurrentUserId() });
    return all.filter((s) => s.DeviceId !== c.deviceId() && (s.PlayableMediaTypes || []).includes('Video'));
  },
  choose(s, once) {
    remote.at = s ? { id: s.Id, device: s.DeviceId, name: s.DeviceName, user: api().getCurrentUserId(), once: once && 'next' } : null;
    remote.now = remote.goal = null;
    remote.held = {};
    remote.moved = remote.quiet = remote.missed = 0;
    remote.note();
    if (s) {
      remote.status = 'off';
      remote.hear(s);
    } else remote.say('off');
    remote.look();
  },
  // Whether everything goes there, and not only one film.
  always: () => !!remote.at && !remote.at.once,
  // For when the page is loaded again.
  note() {
    if (remote.at) sessionStorage.setItem(REMOTE, JSON.stringify(remote.at));
    else sessionStorage.removeItem(REMOTE);
  },
  // It goes on with what it plays, and nothing else is played there.
  last() {
    if (remote.status === 'off') {
      remote.choose(null);
      return;
    }
    remote.at.once = 'now';
    remote.note();
  },
  // The page was loaded again. brief: a device only stays for what it plays now.
  wake(brief) {
    remote.at = null;
    try {
      const was = JSON.parse(sessionStorage.getItem(REMOTE));
      if (was && was.user === api().getCurrentUserId()) remote.at = { ...was, once: (brief || was.once) && 'now' };
    } catch (e) {
      console.warn('Lounge could not read which device it played on.', e);
    }
    remote.look();
  },
  // The server is asked, as it only tells administrators by itself. Nobody is asked while Lounge is out of sight.
  async look() {
    clearTimeout(remote.timer);
    const { at } = remote;
    if (!at) return;
    if (!document.hidden && document.documentElement.classList.contains('lounge-on'))
      try {
        const all = await api().getSessions({ deviceId: at.device });
        if (remote.at !== at) return;
        const s = all.find((x) => x.Id === at.id) || all[0];
        remote.missed = s ? 0 : remote.missed + 1;
        if (s) remote.hear(s);
        else if (remote.missed > 2) {
          // One that was only chosen for a film is let go without a word once that has ended.
          const over = at.once && (remote.quiet || remote.late());
          remote.choose(null);
          if (app && !over) app.say(at.name + ' is no longer there. Lounge plays on this device again.');
          return;
        }
      } catch (e) {
        console.warn('Lounge could not ask what plays on the other device.', e);
      }
    if (remote.at !== at) return;
    clearTimeout(remote.timer);
    const soon = remote.goal || Date.now() < Math.max(remote.held.until || 0, remote.quiet);
    remote.timer = setTimeout(remote.look, remote.status === 'off' ? 5000 : soon && !remote.missed ? 1000 : 2000);
  },
  hear(s) {
    const item = s.NowPlayingItem,
      { PositionTicks, IsPaused } = s.PlayState || {},
      place = PositionTicks || 0,
      { goal, now: was, held } = remote,
      { name } = remote.at,
      before = goal ? goal.before : was && was.NowPlayingItem,
      same = !!(item && before && item.Id === before.Id),
      late = remote.late(),
      now = Date.now();
    remote.at.id = s.Id;
    remote.told = now;
    if (goal) {
      const waited = now - goal.since,
        // It goes on with what it played before, until it has loaded the next. That can be the same one, from another place.
        old = same && waited < (item.Id === goal.id ? 4000 : 15000) && Math.abs(place - wentOn(goal.from)) < 5 * TICKS;
      remote.now = s;
      if (!item || old) {
        if (waited < 25000) return;
        remote.goal = null;
        remote.say('off');
        if (app && !late) app.say('This did not start on ' + name + '. Please try again.');
        return;
      }
      remote.goal = null;
    } else if (item ? item.Id === held.id && now < held.until : !late && remote.between()) return;
    remote.now = s;
    remote.quiet = 0;
    if (item) remote.held = {};
    if (!same) remote.moved = 0;
    remote.heard = { at: place, since: IsPaused ? 0 : now };
    const status = !item ? 'off' : IsPaused ? 'paused' : 'on';
    if (goal || !was || status !== remote.status || remote.looks(was) !== remote.looks(s)) remote.say(status);
    // How far the one before it was watched has changed.
    if (app && before && item && !same && before.MediaType !== 'Audio') app.refresh();
  },
  // Whether nobody asked for a while, as Lounge was out of sight. What was waited for before that is over.
  late: () => Date.now() - remote.told > 10000,
  // Whether the next one may still begin. Nothing plays until the device has loaded it, and at the end of an episode, a TV can first
  // show what comes next.
  between() {
    if (remote.status === 'off') return false;
    const now = Date.now(),
      left = remote.length() - remote.position(),
      next = remote.more(remote.now || {}) ? now + (left < remote.length() / 10 ? 30000 : 10000) : 0;
    remote.quiet = remote.quiet || Math.max(remote.moved, next);
    return now < remote.quiet;
  },

  /* What it is asked */
  // shown: what the bar says until the device has it.
  async play({ id, at, shuffle, ...picked }, shown) {
    const { at: there, goal } = remote;
    if (there.once) there.once = 'now';
    // What it plays, and where, is what it was before the first of two that are asked for in a row.
    remote.goal = { before: (remote.now || {}).NowPlayingItem, from: remote.heard, ...goal, ...shown, id, since: Date.now() };
    remote.moved = Date.now() + 30000;
    remote.heard = { at: at || 0, since: 0 };
    remote.say('wait');
    try {
      await api().sendPlayCommand(there.id, {
        ItemIds: id,
        PlayCommand: shuffle ? 'PlayShuffle' : 'PlayNow',
        StartPositionTicks: at || 0,
        ...picked,
      });
    } catch (e) {
      remote.goal = null;
      remote.say('off');
      throw e;
    }
    remote.soon();
  },
  soon() {
    clearTimeout(remote.timer);
    remote.timer = setTimeout(remote.look, 700);
  },
  // A device can take a while to do what was pressed here. Until then, this shows it as done.
  hold: () => (remote.held = { id: ((remote.now || {}).NowPlayingItem || {}).Id, until: Date.now() + 4000 }),
  async press(work) {
    const { id, name } = remote.at;
    remote.hold();
    try {
      await work(api(), id);
    } catch (e) {
      remote.held = {};
      remote.moved = 0;
      if (app) app.say('Could not reach ' + name + '.', e);
    }
    remote.soon();
  },
  // part: what of its state this changes.
  become: (part) => (remote.now = { ...remote.now, PlayState: { ...(remote.now || {}).PlayState, ...part } }),
  command: (name, options) => remote.press((c, id) => c.sendPlayStateCommand(id, name, options)),
  set: (Name, Arguments) => remote.press((c, id) => c.sendCommand(id, { Name, Arguments })),
  can: (name) => {
    const { SupportedCommands: all, Capabilities } = remote.now || {};
    return (all || (Capabilities || {}).SupportedCommands || []).includes(name);
  },
  toggle() {
    const on = remote.status === 'paused';
    remote.heard = { at: remote.position(), since: on ? Date.now() : 0 };
    remote.command(on ? 'Unpause' : 'Pause');
    remote.say(on ? 'on' : 'paused');
  },
  stop() {
    remote.goal = null;
    remote.command('Stop');
    if (remote.now) remote.now = { ...remote.now, NowPlayingItem: null };
    remote.say('off');
  },
  next: () => remote.move('NextTrack', 0),
  // Most apps first go back to the beginning of a song.
  previous: () => remote.move('PreviousTrack', Date.now()),
  move(name, since) {
    remote.command(name);
    remote.moved = Date.now() + 30000;
    remote.heard = { at: 0, since };
    remote.say();
  },
  // type: Audio or Subtitle.
  track(type, Index) {
    remote.become({ [type + 'StreamIndex']: Index });
    remote.set('Set' + type + 'StreamIndex', { Index });
    remote.say();
  },
  seek(ticks) {
    const at = Math.max(0, Math.min(ticks, remote.length() || ticks));
    remote.heard = { at, since: remote.status === 'on' ? Date.now() : 0 };
    remote.command('Seek', { SeekPositionTicks: Math.round(at) });
    remote.say();
  },
  skip: (seconds) => remote.seek(remote.position() + seconds * TICKS),

  /* Where it is, and how loud. The bar asks this as it asks the music. */
  length: () => (!remote.goal && remote.now && (remote.now.NowPlayingItem || {}).RunTimeTicks) || 0,
  position() {
    const now = wentOn(remote.heard);
    return Math.min(now, remote.length() || now);
  },
  get volume() {
    const { VolumeLevel, IsMuted } = (remote.now && remote.now.PlayState) || {};
    return IsMuted ? 0 : VolumeLevel === undefined ? 100 : VolumeLevel;
  },
  // A slider says every step that it takes, and the device is only told of the last one.
  set volume(value) {
    remote.become({ VolumeLevel: value, IsMuted: false });
    clearTimeout(remote.loud);
    remote.loud = setTimeout(() => remote.set('SetVolume', { Volume: value }), 150);
    remote.hold();
  },
};
document.addEventListener('visibilitychange', () => !document.hidden && remote.look());

// The device that Jellyfin's own player was given to, such as a Google Cast. Only Jellyfin's page knows.
const castTo = () => {
  const at = document.querySelector('[aria-controls="app-remote-play-active-menu"], .headerSelectedPlayer');
  return ((at && at.textContent) || '').trim();
};
// Jellyfin's own menu, for what Lounge cannot reach.
const castMenu = () =>
  document.querySelector('[aria-controls="app-remote-play-active-menu"], [aria-controls="app-remote-play-menu"], .headerCastButton');

const SCREENS = ['series', 'phone', 'laptop']; // their pictures, and the order in which they are listed: a TV first
const kindOf = ({ Client = '', DeviceName = '' }) =>
  /tv|roku|tizen|webos|kodi|fire|shield/i.test(Client + ' ' + DeviceName)
    ? 'series'
    : /mobile|phone|ipad|ios|tablet|swiftfin|findroid/i.test(Client + ' ' + DeviceName)
      ? 'phone'
      : 'laptop';

const listed = (list) =>
  list.sort(
    (a, b) => SCREENS.indexOf(kindOf(a)) - SCREENS.indexOf(kindOf(b)) || a.DeviceName.localeCompare(b.DeviceName) || (a.Id < b.Id ? -1 : 1),
  );
// A list that is read again while it is open. What is in it keeps its place, also when it goes, and what is new comes after it.
const inPlace = (was, now, id) =>
  was
    ? [...was.map((w) => now.find((x) => x[id] === w[id]) || { ...w, left: true }), ...now.filter((x) => !was.some((w) => w[id] === x[id]))]
    : now;
// Places that are kept free for what may still come, so that nothing moves when it does. The first says how to fill it.
const free = (n, text) => several(Math.max(0, n), (i) => h('p', { key: 'free' + i, class: 'l-place-to l-free' }, !i && text));

// What can be played on. The list is read again and again while it is open, as a TV may only just have been turned on.
// away: only the others, for one film.
class Devices extends Component {
  constructor() {
    super();
    this.state = { list: null, asking: null };
  }
  componentDidMount() {
    this.read();
    this.timer = setInterval(() => this.read(), 3000);
  }
  componentWillUnmount() {
    this.gone = true;
    clearInterval(this.timer);
  }
  async read() {
    try {
      const list = listed(await remote.list());
      if (!this.gone) this.setState((s) => ({ list: inPlace(s.list, list, 'Id') }));
    } catch (e) {
      console.warn('Lounge could not ask for other devices.', e);
      if (!this.gone) this.setState((s) => ({ list: s.list || [] }));
    }
  }
  // Whether someone else is watching something there.
  taken(s) {
    return !!s.NowPlayingItem && s.UserId !== api().getCurrentUserId();
  }
  about(s) {
    const item = s.NowPlayingItem,
      what = item && (item.SeriesName || item.Name);
    if (s.left) return 'No longer there';
    return item
      ? (this.taken(s) ? s.UserName + ' is watching ' : 'Playing ') + what
      : joined([s.UserId !== api().getCurrentUserId() && s.UserName, s.Client]);
  }
  render({ shut, away, onChoose }, { list, asking }) {
    const cast = castTo(),
      last = (act) => () => {
        shut();
        act();
      },
      row = (key, pic, name, about, on, act, more) =>
        h(
          'button',
          { key, class: 'hv l-place-to' + (on ? ' on' : ''), 'aria-pressed': String(on), onClick: act, ...more },
          icon(pic, 26),
          h('span', null, h('b', null, name), about && h('span', null, about)),
        );
    if (asking)
      return [
        h('p', { key: 'q' }, this.about(asking) + ' on ' + asking.DeviceName + '. What you play there takes its place.'),
        h('button', { key: 'no', class: 'hv', onClick: () => this.setState({ asking: null }) }, 'Choose another device'),
        h('button', { key: 'yes', class: 'hv bad', onClick: last(() => onChoose(asking)) }, 'Use ' + asking.DeviceName),
      ];
    return [
      !away &&
        row(
          'here',
          handheld() ? 'phone' : 'laptop',
          'This device',
          null,
          !remote.at && !cast,
          last(() => onChoose(null)),
        ),
      list
        ? list.map((s) =>
            row(
              s.Id,
              kindOf(s),
              s.DeviceName,
              this.about(s),
              !!remote.at && remote.at.device === s.DeviceId,
              this.taken(s) ? () => this.setState({ asking: s }) : last(() => onChoose(s)),
              { disabled: s.left },
            ),
          )
        : several(ROOM_FOR, (i) => h('p', { key: 'g' + i, class: 'l-place-to' }, pulse('text', i))),
      list && free(ROOM_FOR - list.length, list.length ? '' : 'Open Jellyfin on your TV or phone, and it is listed here.'),
      castMenu() &&
        row('cast', 'cast', cast || 'Google Cast', cast ? 'Chosen in Jellyfin' : 'From Jellyfin\u2019s own menu', !!cast, last(castOpen)),
    ];
  }
}
const castOpen = () => {
  const button = castMenu();
  if (button) button.click();
};

extend(
  App,
  class {
    // The device that Play goes to, if it is another one.
    there() {
      return remote.at && remote.at.once !== 'now' ? remote.at : null;
    }
    // Whether the bar at the bottom is for the other device.
    afar() {
      return !!remote.at && remote.status !== 'off';
    }
    // Only Advanced has a device for everything, and groups. What already plays there goes on, and keeps its bar at the bottom.
    letGo() {
      const { group } = together;
      if (remote.always()) {
        remote.last();
        this.say('What you play now starts on this device. Devices is only in Advanced.');
      }
      if (group)
        together.leave().then(
          () => this.say('You left ' + group.name + '. Together is only in Advanced.'),
          (e) => this.say('Could not leave the group.', e),
        );
    }
    // Where Play starts it, if that is not only here.
    whither() {
      const { group } = together;
      return this.there() ? 'On ' + remote.at.name : group && group.people.length > 1 ? 'For ' + together.said() : '';
    }
    // once: only what is played next. When a device was already chosen for everything, this one takes its place for everything.
    goThere(s, once) {
      const only = once && !remote.always();
      if (s && together.group) together.leave();
      remote.choose(s, only);
      if (!only) this.say(s ? 'What you play now starts on ' + s.DeviceName + '.' : 'What you play now starts on this device.');
    }
    // Nothing here has to make room for the film, so the page stays as it is, and the bar at the bottom says what happens.
    async startThere(getItem, name) {
      const turn = (this.starting = {}),
        t = this.current(),
        where = remote.at.name;
      sounds.say('play');
      try {
        const item = await getItem();
        if (this.starting === turn)
          await remote.play(item, { name: name || (t && t.t), pic: !name && t ? still({ Id: t.id }, this.state.data.titles) : null });
      } catch (e) {
        if (remote.at && remote.at.once) remote.choose(null);
        this.say('Could not start that on ' + where + '. ' + (e.message || ''), e);
      } finally {
        if (this.starting === turn) this.starting = null;
      }
    }
    // Goes on with it on this device, from where it is now.
    async fetchHere() {
      const { NowPlayingItem: item, NowPlayingQueue: queue = [] } = remote.now || {},
        at = remote.position();
      if (!item) return;
      remote.stop();
      remote.choose(null);
      if (item.MediaType !== 'Audio') {
        this.start(async () => ({ id: item.Id, at }), item.SeriesName || item.Name);
        return;
      }
      const ids = queue.length ? queue.map((x) => x.Id) : [item.Id],
        from = within(Math.max(0, ids.indexOf(item.Id)), ids.length);
      try {
        const songs = await music.named(ids.slice(from, from + ATONCE)),
          n = songs.findIndex((x) => x.Id === item.Id);
        await music.start(songs, Math.max(0, n), false, n < 0 ? 0 : at);
      } catch (e) {
        this.say('Could not go on with that here.', e);
      }
    }
    // Where it is in the library.
    openThere() {
      const { NowPlayingItem: item } = remote.now || {},
        t = item && this.state.data && this.state.data.titles.get(item.SeriesId || item.Id);
      if (t) this.setState({ sel: t.id, open: t.id, episode: item.SeriesId ? item : null, prefs: false });
    }
    // The buttons for it. all: also those that the small bar of a phone has no room for.
    farButtons(all) {
      const { status, now } = remote,
        item = (now && now.NowPlayingItem) || {},
        song = item.MediaType === 'Audio',
        b = (name, pic, act, off, cls = '') =>
          h(
            'button',
            { key: name, class: 'round second hv ' + cls, 'aria-label': name, title: name, disabled: off, onClick: act },
            icon(pic, cls ? 28 : 24),
          ),
        wait = status === 'wait',
        fixed = wait || !(now && now.PlayState && now.PlayState.CanSeek);
      return [
        all && (song ? b('Previous', 'previous', remote.previous, wait) : b('Back 10 seconds', 'rewind', () => remote.skip(-10), fixed)),
        b(
          status === 'paused' ? 'Play' : 'Pause',
          status === 'paused' ? 'play' : 'pause',
          remote.toggle,
          wait,
          'l-main' + (wait ? ' l-waits' : ''),
        ),
        all && !song && b('Forward 30 seconds', 'forward', () => remote.skip(30), fixed),
        all && b('Next', 'next', remote.next, wait || !remote.more(now || {})),
      ];
    }
    // Audio and subtitles of what plays there.
    farTracks(shut) {
      const { NowPlayingItem: item, PlayState: state = {} } = remote.now || {},
        of = (type) => ((item && item.MediaStreams) || []).filter((x) => x.Type === type),
        row = (key, text, on, act) =>
          h(
            'button',
            {
              key,
              class: 'hv' + (on ? ' on' : ''),
              'aria-pressed': on === undefined ? null : String(on),
              onClick: () => {
                shut();
                act();
              },
            },
            text,
          ),
        tracks = (type, name, now, l) => [
          h('h3', { key: type }, name),
          l.map((x) =>
            row(type + x.Index, x.DisplayTitle || x.Language || 'Track ' + x.Index, x.Index === now, () => remote.track(type, x.Index)),
          ),
        ],
        audio = of('Audio'),
        subs = of('Subtitle');
      return [
        subs.length > 0 &&
          remote.can('SetSubtitleStreamIndex') &&
          tracks('Subtitle', 'Subtitles', state.SubtitleStreamIndex === undefined ? -1 : state.SubtitleStreamIndex, [
            { Index: -1, DisplayTitle: 'Off' },
            ...subs,
          ]),
        audio.length > 1 && remote.can('SetAudioStreamIndex') && tracks('Audio', 'Audio', state.AudioStreamIndex, audio),
      ].filter(Boolean);
    }
    // The bar at the bottom, for as long as something plays there.
    farDeck() {
      const { phone, data } = this.state,
        { at, goal, status } = remote,
        item = (!goal && remote.now && remote.now.NowPlayingItem) || {},
        name = goal ? goal.name : item.SeriesName ? joined([item.SeriesName, epCode(item)]) : item.Name,
        pic = goal ? goal.pic : item.MediaType === 'Audio' ? songPicture(item, 160) : still(item, data && data.titles),
        said = [
          h('span', { key: 'p', class: 'l-cover l-still' }, pic ? h(Pic, { src: pic }) : icon('film', 26)),
          h('span', { key: 'w' }, h('b', null, name || at.name), h('span', null, (status === 'wait' ? 'Starting on ' : 'On ') + at.name)),
        ],
        loud = h(Loud, {
          key: 'loud',
          value: remote.volume,
          max: 100,
          disabled: !remote.can('SetVolume'),
          onInput: (e) => (remote.volume = Number(e.target.value)),
        }),
        along = h(Along, { key: 'along', of: remote, name: 'Place in the film' });
      if (phone)
        return h(
          'section',
          { class: 'l-deck l-deck-far', 'aria-label': 'Playing on ' + at.name, key: 'far' },
          h(Menu, { name: at.name, cls: 'l-what', label: said, tall: true }, (shut) => [
            h('p', { key: 'n', class: 'l-far-name' }, name),
            along,
            h('div', { key: 'b', class: 'l-buttons' }, this.farButtons(true)),
            loud,
            h(
              'button',
              {
                key: 'here',
                class: 'hv',
                disabled: status === 'wait',
                onClick: () => {
                  shut();
                  this.fetchHere();
                },
              },
              'Continue on this device',
            ),
            this.farTracks(shut),
            h('button', { key: 's', class: 'hv', onClick: remote.stop }, 'Stop'),
            h('button', { key: 'done', class: 'l-done', onClick: shut }, 'Done'),
          ]),
          h('div', { class: 'l-buttons' }, this.farButtons(false)),
        );
      return h(
        'section',
        { class: 'l-deck l-deck-far', 'aria-label': 'Playing on ' + at.name, key: 'far' },
        h('button', { class: 'l-what', title: 'Open it in the library', onClick: () => this.openThere() }, said),
        h('div', { class: 'l-buttons' }, this.farButtons(true)),
        along,
        loud,
        h(
          Menu,
          { name: 'Subtitles and audio', cls: 'round', label: icon('subs', 24), up: true, tall: true, off: !this.farTracks().length },
          (shut) => this.farTracks(shut),
        ),
        h(
          'button',
          {
            class: 'round second hv',
            'aria-label': 'Continue on this device',
            title: 'Continue on this device',
            disabled: status === 'wait',
            onClick: () => this.fetchHere(),
          },
          icon('laptop', 24),
        ),
        h('button', { class: 'round second hv', 'aria-label': 'Stop ' + at.name, title: 'Stop', onClick: remote.stop }, icon('stop', 24)),
      );
    }
    // The two buttons for it, at the foot of the menu.
    ways(s) {
      if (s.mode !== 'advanced' || !s.data) return null;
      const cast = !remote.at && castTo(),
        way = (key, name, pic, text, on, body) =>
          h(Menu, { key, name, cls: 'l-way' + (on ? ' on' : ''), up: true, tall: true, label: [icon(pic), h('span', null, text)] }, body);
      return h('div', { key: 'ways', class: 'l-far-ways' + (s.admin ? ' l-row' : '') }, [
        way('devices', 'Play on', 'cast', remote.at ? remote.at.name : cast || 'Devices', !!(remote.at || cast), (shut) =>
          h(Devices, { shut, onChoose: (d) => this.goThere(d) }),
        ),
        s.groups !== 'None' &&
          way('together', 'Watch together', 'together', together.said(), !!together.group, (shut) =>
            h(Groups, { shut, may: s.groups, say: (m, e) => this.say(m, e) }),
          ),
      ]);
    }
  },
);
