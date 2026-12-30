// TV Channels: a program guide made from the library. The server keeps the schedule, so that everyone sees the same one, and
// joining a channel starts what is on at the point it has reached.
const HOUR = 3600000,
  HALF = HOUR / 2;
// How many hours fit beside the names of the channels.
const spanFor = (wide) => (wide < 760 ? 1.5 : wide < 1200 ? 2 : 3) * HOUR;
const startOfHalf = (time) => {
  // Half hours are those of the clock here: some time zones are a quarter of an hour apart.
  const at = new Date(time);
  at.setMinutes(at.getMinutes() < 30 ? 0 : 30, 0, 0);
  return at.getTime();
};
const programAt = (channel, time) => channel.Programs.find((p) => p.Start <= time && p.End > time);
const programAfter = (channel, p) => channel.Programs[channel.Programs.indexOf(p) + 1];
// The programs of a channel between two times, on a track that is as wide as what can be seen: how far along each one starts and how
// wide it is, in percent of that. Programs keep their whole length, and the edges of the guide cut them off. Their words are put
// where they can be read: words and room say where those start and how wide they may be, in percent of the program.
// drawn: more than what can be seen, while the guide slides.
const lane = (channel, from, span, drawn = { from, until: from + span }) =>
  channel.Programs.filter((p) => p.End > drawn.from && p.Start < drawn.until).map((p) => {
    const long = p.End - p.Start,
      part = (time) => ((Math.min(p.End, time + span) - Math.max(p.Start, time)) / long) * 100,
      // While it slides, they have as much room as they had, or will have.
      room = Math.max(0, part(from), drawn.was === undefined ? 0 : part(drawn.was));
    return { p, left: ((p.Start - from) / span) * 100, wide: (long / span) * 100, words: pinned(p, from) * 100, room };
  });
// How much of a program lies before what can be seen, from 0 to 1. Its words start there.
const pinned = (p, from) => Math.max(0, Math.min(1, (from - p.Start) / (p.End - p.Start)));
// How the guide slides: fast at first, and then ever slower.
const SLIDE = 520, // how long it takes, in ms
  STEPS = 26;
const eased = (x) => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);
const programName = (p) => (p.Item ? p.Series || p.Name : 'Not available to you');
const programMore = (p) =>
  !p.Item ? '' : p.Series ? joined([epCode({ ParentIndexNumber: p.Season, IndexNumber: p.Number }), p.Name]) : p.Year || p.Artist || '';
const between = (p) => clock(p.Start) + ' to ' + clock(p.End);
const dayName = (time, now) => {
  const day = (t) => new Date(t).toDateString();
  return day(time) === day(now)
    ? 'Today'
    : day(time) === day(now + 24 * HOUR)
      ? 'Tomorrow'
      : new Date(time).toLocaleDateString([], { weekday: 'long' });
};
const minutesLeft = (p, now) => Math.max(1, Math.round((p.End - now) / 60000)) + ' min left';

// Whether what plays on this device was last started from a channel. It has to be known after the page was loaded again too.
const channelled = {
  again: false, // while it catches up with the channel
  watching: false, // whether the player that shows, or is about to, was opened from the guide
  get on() {
    return localStorage.getItem('lounge-channel') === '1';
  },
  set on(value) {
    if (value) localStorage.setItem('lounge-channel', '1');
    else localStorage.removeItem('lounge-channel');
  },
};
const plainId = (id) => id.replace(/-/g, '').toLowerCase();
const tracksOf = ({ Audio, Subtitles }) => ({ ...(Audio == null ? {} : { AudioStreamIndex: Audio }), SubtitleStreamIndex: Subtitles });
// What to play to join a channel now. The server also keeps it out of Continue watching.
async function joinChannel(key) {
  const { Ids, At, Tracks } = await api().ajax({
    type: 'POST',
    url: api().getUrl('Lounge/Channels/' + encodeURIComponent(key) + '/Join'),
    dataType: 'json',
  });
  channelled.on = channelled.watching = true;
  tuned.tracks = new Map(Ids.map((id, i) => [plainId(id), Tracks[i]]));
  tuned.item = null;
  return { id: Ids.join(), at: At, channel: key, ...tracksOf(Tracks[0]) };
}
// Before something is played from the library, which counts as watched as usual.
async function leaveChannel() {
  channelled.watching = false;
  if (!channelled.on) return;
  await send('POST', 'Lounge/Channels/Leave');
  channelled.on = false;
}
// A channel goes on by itself, as on cable: nothing pauses or moves it by accident. What is left is the volume, audio and
// subtitles, the full screen and the way back. Something else can still pause it, such as a phone call, and then everything that starts it again works.
const channelVideo = () => document.querySelector('.videoPlayerContainer video');
const tuned = {
  tracks: new Map(), // the audio and subtitles that each program should start with
  item: null, // the program that was last given them
  changed: null, // when that was, and the video that showed then, until Jellyfin has loaded the program again for them
  paused: () => !!document.querySelector('#videoOsdPage:not(.hide) .btnPause .play_arrow'),
  press(e) {
    if (e.pointerType === 'mouse' && e.target.closest('#videoOsdPage') && !e.target.closest('.videoOsdBottom') && !tuned.paused())
      e.stopPropagation();
  },
  key(e) {
    // In the menu for audio and subtitles they work as usual.
    if (e.target.closest && e.target.closest('.dialog')) return;
    if (e.ctrlKey || e.altKey || e.metaKey || /^(Escape|Esc|Back|GoBack|BrowserBack|Enter|Tab|ArrowUp|ArrowDown|[mf])$/i.test(e.key))
      return;
    if (tuned.paused() && /^( |k)$/i.test(e.key)) return;
    e.stopPropagation();
  },
  // A command from the server can come when the player has just closed, so it is given within the page when that is possible.
  async set(Name, Index, session) {
    const command = { Name, Arguments: { Index } },
      waiting = line() && line().subscriptions,
      takes = [...((waiting && waiting.get('GeneralCommand')) || [])];
    if (takes.length) takes.forEach((take) => take({ MessageType: 'GeneralCommand', Data: command }));
    else await api().sendCommand(session, command);
  },
  // Jellyfin goes on with the tracks of the program before, so each one is put right once it has started. What is chosen after
  // that is left alone.
  async tell() {
    const now = channelVideo(),
      { at, src } = tuned.changed || {};
    // When a program has only just begun, the video can still be the one before it.
    if (now && now.src !== src && now.currentTime && Date.now() - at > 4000) tuned.changed = null;
    const button = document.querySelector('#videoOsdPage:not(.hide) .btnUserRating'),
      id = button && button.getAttribute('data-id') && plainId(button.getAttribute('data-id'));
    if (!id || id === tuned.item) return;
    tuned.item = id;
    const want = tuned.tracks.get(id);
    if (!want) return;
    const wait = (time) => new Promise((done) => setTimeout(done, time)),
      still = () => tuned.item === id && player.channel;
    // One after the other: Jellyfin can load the film again for the first, and would then undo the second. While it does that, or just
    // after the channel was left, there is no player to tell.
    let sent = '',
      error = null;
    for (let i = 0; i < 40 && still(); i++) {
      try {
        const own = await ownSession(),
          is = own && own.NowPlayingItem && plainId(own.NowPlayingItem.Id) === id && own.PlayState;
        if (is) {
          const audio = want.Audio != null && is.AudioStreamIndex !== want.Audio && 'Audio',
            wrong = audio || ((is.SubtitleStreamIndex == null ? -1 : is.SubtitleStreamIndex) !== want.Subtitles && 'Subtitle');
          if (!wrong) return;
          if (wrong !== sent && still()) {
            tuned.changed = { at: Date.now(), src: (channelVideo() || {}).src };
            const Index = String(audio ? want.Audio : want.Subtitles);
            await tuned.set('Set' + wrong + 'StreamIndex', Index, own.Id);
            sent = wrong;
          }
        }
        error = null;
      } catch (e) {
        error = e;
      }
      await wait(500);
    }
    if (error && still()) console.warn('Lounge could not choose the audio and subtitles.', error);
  },
  listen(on) {
    const each = on ? 'addEventListener' : 'removeEventListener';
    document[each]('pointerdown', tuned.press, true);
    window[each]('keydown', tuned.key, true);
    grade.listen(on);
    upward.listen(on);
    if (on) lag.begin();
    else lag.end();
    // What is still loading when a channel is left would open the player again.
    if (!on && tuned.changed && tuned.changed.src && Date.now() - tuned.changed.at < 15000) unplay(true);
    tuned.changed = null;
  },
};

// The moving picture beside the chosen program. The server makes it for as long as it is asked for, so it is let go at once.
class Moving extends Component {
  componentWillUnmount() {
    const v = this.base;
    if (!v) return;
    v.pause();
    v.removeAttribute('src');
    v.load();
  }
  render({ src, onEnd }) {
    return h('video', {
      class: 'wait',
      src,
      muted: true,
      autoplay: true,
      playsInline: true,
      disablePictureInPicture: true,
      'aria-hidden': 'true',
      ref: (v) => v && (v.muted = true),
      onPlaying: (e) => e.target.classList.remove('wait'),
      onEnded: onEnd,
      onError: onEnd,
    });
  }
}
const REST = 4000; // how long something is chosen before it moves
const LANE = 70, // how high a channel is, with the space below it
  AROUND = 10; // how many channels above and below what can be seen are drawn too

class Channels extends Component {
  constructor(props) {
    super(props);
    // When it is opened again, the guide is on the same channel, at what is on now.
    this.state = {
      data: null,
      error: false,
      now: Date.now(),
      from: null,
      channel: null,
      start: null,
      more: null,
      slide: null,
      moving: null,
      top: 0,
      ...props.was,
    };
    // kind: a class for its looks. The others: how far apart the times above the guide are, how far Earlier and Later go, and how far ahead the guide reaches.
    this.kind = '';
    this.apart = HALF;
    this.hop = HOUR;
    this.reach = 24 * HOUR;
    this.known = new Map();
    this.rows = createRef();
    this.far = new Map();
    this.sliding = null; // { was, to, began, moves }: from one time to another
  }
  componentDidMount() {
    this.load();
    this.rest();
    this.turn = setInterval(() => (this.props.visible() ? this.tick() : this.still()), 10000);
  }
  componentWillUnmount() {
    this.gone = true;
    clearInterval(this.turn);
    clearTimeout(this.telling);
    clearTimeout(this.resting);
    this.halt();
    const { data, channel } = this.state;
    Object.assign(this.props.was, { data, channel });
  }
  componentDidUpdate(_, was) {
    const { channel, start, slide } = this.state;
    if (was.channel !== channel || was.start !== start) this.rest();
    if (was.slide !== slide && slide) this.slide(slide);
  }
  // Whatever is chosen for a few seconds starts to move: what is on now from where it is, and what comes later from its beginning.
  rest() {
    clearTimeout(this.resting);
    this.rested = false;
    if (this.state.moving) this.setState({ moving: null });
    if (this.props.phone) return;
    this.resting = setTimeout(() => {
      const p = this.chosen().p;
      if (!p || !p.Item || !this.watched()) return;
      this.rested = true;
      const at = Math.max(0, Math.min(p.End - p.Start - 1000, this.time() - p.Start)) * 10000;
      this.setState({ moving: api().getUrl('Lounge/Channels/Preview/' + p.Item, { at: Math.round(at), ApiKey: api().accessToken() }) });
    }, REST);
  }
  still() {
    clearTimeout(this.resting);
    this.rested = false;
    if (this.state.moving) this.setState({ moving: null });
  }
  watched() {
    return this.props.visible() && !document.hidden;
  }
  // Everything that changes along with the time that the guide starts at. While it slides there, all that passes by is drawn.
  goTo(from, change = {}, done) {
    const now = change.now || this.state.now,
      to = from === null ? this.starts(now) : from,
      // It may be on its way there already.
      was = this.sliding && this.sliding.to === to ? to : this.shows(),
      still = calm || this.props.phone || !this.rows.current || was === to;
    if (still && was !== to) this.halt();
    const slide = still ? null : { was, to, from: Math.min(was, to), until: Math.max(was, to) + this.span() };
    this.setState({ ...change, from, ...(was === to ? {} : { slide }) }, done);
  }
  // The time at the left edge, also halfway.
  shows() {
    const s = this.sliding;
    return s ? s.was + (s.to - s.was) * eased((performance.now() - s.began) / SLIDE) : this.from();
  }
  halt() {
    if (this.sliding) this.sliding.moves.forEach((m) => m.cancel());
    this.sliding = null;
  }
  // The page is worked out once. Then the graphics card moves the tracks, and the words of a program that is cut off stay at the edge.
  slide({ was, to }) {
    this.halt();
    const guide = this.rows.current,
      hours = guide && guide.querySelector('.l-hours .l-track'),
      span = this.span(),
      wide = hours ? hours.clientWidth : 0;
    if (!wide) return this.setState({ slide: null });
    const box = guide.getBoundingClientRect(),
      steps = several(STEPS + 1, (i) => was + (to - was) * eased(i / STEPS)),
      go = (el, at) =>
        el.animate(
          steps.map((time) => ({ transform: 'translateX(' + at(time) + 'px)' })),
          { duration: SLIDE },
        ),
      track = (el) => go(el, (time) => ((to - time) / span) * wide),
      moves = [track(hours)];
    guide.querySelectorAll('.l-over .l-track').forEach((el) => moves.push(track(el)));
    guide.querySelectorAll('.l-channel').forEach((row) => {
      const place = row.getBoundingClientRect(),
        c = place.bottom > box.top && place.top < box.bottom && this.state.data.Channels.find((x) => x.Key === row.dataset.key);
      if (!c) return;
      moves.push(track(row.querySelector('.l-track')));
      row.querySelectorAll('.l-says').forEach((el) => {
        const p = c.Programs.find((x) => x.Start === Number(el.dataset.start));
        if (!p || (pinned(p, was) === 0 && pinned(p, to) === 0)) return;
        const px = ((p.End - p.Start) / span) * wide;
        moves.push(go(el, (time) => (pinned(p, time) - pinned(p, to)) * px));
      });
    });
    const mine = (this.sliding = { was, to, began: performance.now(), moves });
    moves[0].onfinish = () => {
      if (this.sliding !== mine) return;
      this.sliding = null;
      this.setState({ slide: null });
    };
  }
  // By the server's clock, as that is what the schedule follows.
  time() {
    return Date.now() + (this.state.data ? this.state.data.ahead : 0);
  }
  read() {
    return get('Lounge/Channels', { offset: -new Date().getTimezoneOffset() });
  }
  starts(time) {
    return startOfHalf(time);
  }
  async load() {
    this.asked = Date.now();
    try {
      const data = await this.read();
      if (this.gone) return;
      data.ahead = data.Now - Date.now();
      this.setState({ data, error: false }, () => this.tick());
    } catch (e) {
      console.warn('Lounge could not read the program guide.', e);
      if (!this.gone) this.setState({ error: true });
    }
  }
  tick() {
    // The player can be in front of the guide, or another window.
    if (!this.watched()) {
      if (this.state.moving) this.setState({ moving: null });
      this.rested = false;
    } else if (!this.state.moving && !this.rested) this.rest();
    const { data, channel, start, from, now: was } = this.state,
      now = this.time();
    if (!data) {
      if (this.state.error && Date.now() - this.asked > 30000) this.load();
      return;
    }
    // The guide is made once a scan of the library is done.
    if (data.Scanning && !data.Channels.length && Date.now() - this.asked > 9000) this.load();
    const change = { now },
      on = data.Channels.find((c) => c.Key === channel) || data.Channels[0],
      p = on && on.Programs.find((x) => x.Start === start);
    if (on) {
      // Someone who looks at what is on now goes on to what follows it.
      const next = !p || on.Key !== channel || (p.End <= now && p.End > was - 60000) ? programAt(on, now) || on.Programs[0] : p;
      change.channel = on.Key;
      change.start = next.Start;
    }
    this.goTo(from !== null && from <= this.starts(now) ? null : from, change, () => this.tell());
    if (Date.now() - this.asked > HALF) this.load();
  }
  // The description and the picture of what is chosen, once the choice has rested for a moment.
  tell() {
    const p = this.chosen().p,
      id = p && p.Item;
    if (!id || (this.state.more && this.state.more.Id === id)) return;
    clearTimeout(this.telling);
    if (this.known.has(id)) this.setState({ more: this.known.get(id) });
    else
      this.telling = setTimeout(async () => {
        try {
          const more = await get('Items/' + id, { userId: this.props.userId });
          this.known.set(id, more);
          if (!this.gone && (this.chosen().p || {}).Item === id) this.setState({ more });
        } catch (e) {
          console.warn('Lounge could not read about that program.', e);
        }
      }, 150);
  }
  chosen() {
    const { data, channel, start } = this.state,
      c = data && data.Channels.find((x) => x.Key === channel);
    return { c, p: c && c.Programs.find((x) => x.Start === start) };
  }
  choose(c, p) {
    this.setState({ channel: c.Key, start: p.Start }, () => this.tell());
  }
  pick(c, p) {
    this.choose(c, p);
  }
  span() {
    return this.props.phone ? HALF : spanFor(this.props.wide - 256);
  }
  from() {
    const { from, now } = this.state;
    return from === null ? (this.props.phone ? now : this.starts(now)) : from;
  }
  last() {
    return this.starts(this.state.now) + this.reach - Math.max(this.span(), this.hop);
  }
  move(by) {
    const first = this.starts(this.state.now),
      to = Math.min(this.last(), this.starts(this.from()) + by);
    this.goTo(to <= first ? null : to);
  }
  // The arrow keys: to the program before or after, or to what is on at that time on the channel above or below.
  key(name) {
    const { data, now } = this.state,
      { c, p } = this.chosen();
    if (!p) return;
    const at = data.Channels.indexOf(c);
    let to = c,
      next = null;
    if (name === 'ArrowLeft' || name === 'ArrowRight') {
      next = c.Programs[c.Programs.indexOf(p) + (name === 'ArrowLeft' ? -1 : 1)];
      if (next && next.End <= now) next = null;
    } else {
      to = data.Channels[at + (name === 'ArrowUp' ? -1 : 1)];
      next = to && programAt(to, Math.max(p.Start, this.from(), now));
    }
    if (!next) return;
    this.choose(to, next);
    const from = this.from(),
      span = this.span();
    if (next.Start >= from + span || next.End <= from) {
      const half = this.starts(Math.min(next.Start, this.last()));
      this.goTo(half <= this.starts(now) ? null : half);
    }
    const row = this.rows.current && this.rows.current.querySelector('[data-key="' + to.Key + '"]');
    if (row) row.scrollIntoView({ block: 'nearest' });
  }
  picture(p) {
    const { more } = this.state,
      own = more && p && more.Id === p.Item ? more : null,
      size = { fillWidth: 640, fillHeight: 360 };
    if (!own) return null;
    const tags = own.ImageTags || {};
    if (own.Type === 'Episode' && tags.Primary) return image(own.Id, 'Primary', tags.Primary, size);
    if ((own.BackdropImageTags || []).length) return image(own.Id, 'Backdrop', own.BackdropImageTags[0], size);
    if ((own.ParentBackdropImageTags || []).length)
      return image(own.ParentBackdropItemId, 'Backdrop', own.ParentBackdropImageTags[0], size);
    return tags.Primary ? image(own.Id, 'Primary', tags.Primary, size) : null;
  }
  // What is chosen, with its buttons. Every part of it has its place, whatever is chosen.
  about() {
    const { now, more, moving } = this.state,
      { c, p } = this.chosen(),
      { phone } = this.props;
    if (!p) return h('div', { class: 'l-program' });
    const on = p.Start <= now && p.End > now,
      over = p.End <= now,
      src = this.picture(p),
      text = more && more.Id === p.Item ? more.Overview || '' : '';
    return h(
      'section',
      { class: 'l-program', 'aria-label': 'Chosen program' },
      !phone &&
        h(
          'div',
          { class: 'l-still-picture' },
          src ? h(Pic, { key: src, src }) : icon('channels', 72),
          moving && h(Moving, { key: moving, src: moving, onEnd: () => this.setState({ moving: null }) }),
        ),
      h(
        'div',
        { class: 'l-program-words' },
        h(
          'p',
          { class: 'l-when' },
          h('b', null, on ? 'On now' : over ? 'Earlier' : dayName(p.Start, now)),
          joined([between(p), on && minutesLeft(p, now), !phone && c.Name, !phone && p.Block]),
        ),
        h('h2', null, programName(p)),
        h('p', { class: 'l-which' }, programMore(p) || '\u00a0'),
        h('i', { class: 'l-gone-by' }, h('i', { style: { width: (on ? ((now - p.Start) / (p.End - p.Start)) * 100 : 0) + '%' } })),
        !phone && h('p', { class: 'l-plot' }, text),
        h(
          'div',
          { class: 'acts' },
          h(
            'button',
            {
              class: 'play',
              disabled: !on || !p.Item,
              onClick: () => {
                this.still();
                this.props.onJoin(c, p);
              },
            },
            icon('play'),
            h(
              'span',
              null,
              on || !p.Item ? (phone ? 'Watch' : 'Watch channel') : over ? 'Has ended' : (phone ? 'At ' : 'Starts at ') + clock(p.Start),
            ),
          ),
          p.Item && p.Start - SOON > now && this.reminder(c, p),
        ),
      ),
    );
  }
  // Only for what has not started yet.
  reminder(c, p) {
    const set = reminders.has(c.Key, p);
    return h(
      'button',
      {
        class: 'l-remind' + (set ? ' on' : ''),
        'aria-pressed': String(set),
        onClick: () => {
          reminders.toggle(c, p, this.state.data.ahead);
          this.setState({}); // it is kept outside of the state
        },
      },
      icon('bell'),
      h(
        'span',
        null,
        this.props.phone ? (set ? 'Reminder set' : 'Notify me') : set ? 'You will be notified' : 'Notify me 5 minutes before',
      ),
    );
  }
  times() {
    const from = this.from(),
      live = this.state.from === null;
    return h(
      'div',
      { class: 'seg glass l-times', role: 'group', 'aria-label': 'Time' },
      h('button', { disabled: live, onClick: () => this.move(-this.hop) }, icon('left', 20), h('span', null, 'Earlier')),
      h('button', { class: live ? 'on' : '', 'aria-pressed': String(live), onClick: () => this.goTo(null) }, 'Now'),
      h('button', { disabled: from >= this.last(), onClick: () => this.move(this.hop) }, h('span', null, 'Later'), icon('right', 20)),
      this.props.phone && h('p', null, clock(from)),
    );
  }
  cell(c, { p, left, wide, words, room }) {
    const { channel, start, now } = this.state,
      chosen = channel === c.Key && start === p.Start,
      on = p.Start <= now && p.End > now,
      name = programName(p);
    return h(
      'button',
      {
        key: p.Start,
        class: 'l-cell' + (on ? ' l-on' : '') + (chosen ? ' on' : '') + ((wide * room) / 100 < 6 ? ' l-thin' : ''),
        style: { left: left + '%', width: 'calc(' + wide + '% - 4px)' },
        disabled: !p.Item,
        'aria-pressed': String(chosen),
        'aria-label': joined([name, programMore(p), between(p)]),
        onClick: () => this.choose(c, p),
      },
      h(
        'span',
        { class: 'l-says', 'data-start': p.Start, style: { left: 'calc(' + words + '% + ' + words / 25 + 'px)', width: room + '%' } },
        h('b', null, name),
        h('span', null, programMore(p)),
      ),
    );
  }
  // There can be a hundred channels, so only those around what can be seen get their programs. The others keep what was drawn for them.
  near(i) {
    const { top } = this.state,
      seen = Math.ceil(innerHeight / LANE);
    return i >= top - AROUND && i < top + seen + AROUND;
  }
  onScroll(e) {
    const top = Math.floor(e.currentTarget.scrollTop / LANE / 5) * 5;
    if (top !== this.state.top) this.setState({ top });
  }
  station(c) {
    const { now } = this.state,
      on = programAt(c, now);
    return h(
      'button',
      {
        class: 'l-station',
        title: c.About,
        disabled: !(on || {}).Item,
        onClick: () => {
          this.choose(c, programAt(c, this.state.now));
          this.goTo(null);
        },
      },
      h('b', null, c.Number),
      h('span', null, c.Name),
    );
  }
  // As on cable: the channels below each other, and the time from left to right.
  grid() {
    const { data, now, slide } = this.state,
      from = this.from(),
      span = this.span(),
      drawn = slide || { from, until: from + span },
      along = (time) => ((time - from) / span) * 100 + '%',
      seen = now >= drawn.from && now < drawn.until,
      first = this.starts(drawn.from);
    return h(
      'div',
      { class: 'l-guide', ref: this.rows, onScroll: (e) => this.onScroll(e) },
      h(
        'div',
        { class: 'l-hours' },
        h('b', null, dayName(from, now)),
        h(
          'div',
          { class: 'l-view' },
          h(
            'div',
            { class: 'l-track' },
            several((drawn.until - first) / this.apart + 1, (i) => first + i * this.apart)
              .filter((t) => t >= drawn.from && t < drawn.until)
              .map((t) => h('span', { key: t, style: { left: along(t) } }, clock(t))),
            seen && h('i', { class: 'l-now', key: 'now', style: { left: along(now) } }),
          ),
        ),
      ),
      h(
        'div',
        { class: 'l-rows' },
        data.Channels.map((c, i) => {
          const near = this.near(i),
            was = this.far.get(c.Key);
          if (!near && was && was.c === c && was.now === now) return was.row;
          const row = h(
            'div',
            { key: c.Key, class: 'l-channel', 'data-key': c.Key, role: 'group', 'aria-label': c.Name },
            this.station(c),
            h('div', { class: 'l-lane' }, h('div', { class: 'l-track' }, near && lane(c, from, span, drawn).map((x) => this.cell(c, x)))),
          );
          if (near) this.far.delete(c.Key);
          else this.far.set(c.Key, { c, now, row });
          return row;
        }),
        h(
          'div',
          { class: 'l-over', key: 'over' },
          h('div', { class: 'l-track' }, seen && h('i', { class: 'l-line', style: { left: along(now) } })),
        ),
      ),
    );
  }
  // On a phone there is only room for what is on, and what follows.
  cards() {
    const { data, now, channel, start } = this.state,
      time = this.from();
    return h(
      'div',
      { class: 'l-guide', ref: this.rows },
      data.Channels.map((c) => {
        const p = programAt(c, time) || c.Programs[0],
          next = programAfter(c, p),
          chosen = channel === c.Key && start === p.Start,
          on = p.Start <= now && p.End > now;
        return h(
          'button',
          {
            key: c.Key,
            class: 'l-card-row' + (on ? ' l-on' : '') + (chosen ? ' on' : ''),
            'data-key': c.Key,
            disabled: !p.Item,
            'aria-pressed': String(chosen),
            onClick: () => this.pick(c, p),
          },
          h('span', { class: 'l-station' }, h('b', null, c.Number), h('span', null, c.Name)),
          h(
            'span',
            { class: 'l-now-next', key: p.Start },
            h('b', null, programName(p)),
            h('i', { class: 'l-gone-by' }, h('i', { style: { width: (on ? ((now - p.Start) / (p.End - p.Start)) * 100 : 0) + '%' } })),
            h('span', null, next ? clock(next.Start) + '  ' + programName(next) : 'Until ' + clock(p.End)),
          ),
        );
      }),
    );
  }
  // What there is to say while there is no guide.
  says({ data, error }) {
    return error && !data
      ? 'Could not read the program guide.'
      : data && data.Scanning
        ? 'Jellyfin is still reading your library. The program guide appears here when it is done.'
        : data
          ? 'There is not enough in your library for a channel yet. A channel needs at least three titles and eight hours to show.'
          : 'Making the program guide. The first time can take a moment.';
  }
  bar(some) {
    const { phone } = this.props;
    return h(
      'header',
      { class: phone ? 'l-strip' : 'bar', key: 'bar' },
      !phone && h('h1', null, 'TV Channels'),
      !phone && h('span', { class: 'n' }, some ? plural(this.state.data.Channels.length, 'channel') : ''),
      some && this.times(),
    );
  }
  render({ phone }, { data, error }) {
    const some = !!data && data.Channels.length > 0;
    return [
      this.bar(some),
      some
        ? h('div', { class: 'l-channels' + this.kind, key: 'guide' }, this.about(), phone ? this.cards() : this.grid())
        : h(
            'div',
            { class: 'msg', key: 'none', role: 'status' },
            this.says(this.state),
            error && !data && h('div', { class: 'acts' }, h('button', { class: 'play', onClick: () => this.load() }, 'Try again')),
          ),
    ];
  }
}

// How the rest of Lounge uses it.
extend(
  App,
  class {
    channels() {
      const s = this.state;
      return h(Channels, {
        ref: this.guide,
        was: this.zapping,
        userId: this.props.userId,
        phone: s.phone,
        wide: s.wide - this.edge(),
        visible: () => this.visible(),
        onJoin: (c, p) => this.start(() => joinChannel(c.Key), programName(p), true),
      });
    }
    // The row in the menu that opens it.
    channelsRow(s) {
      return h(
        'button',
        {
          key: 'channels',
          class: 'row hv big' + (s.guide && !s.q && !s.prefs ? ' on' : ''),
          'aria-pressed': String(!!s.guide && !s.q && !s.prefs),
          onClick: () => {
            this.unhold();
            this.setState((x) => ({
              ...(x.soon ? x.soon.to : {}),
              soon: null,
              guide: true,
              radio: false,
              music: null,
              curator: false,
              prefs: false,
              open: null,
              q: '',
              seek: false,
            }));
          },
        },
        h('span', { class: 'pet plain', 'aria-hidden': 'true', style: { width: '30px', height: '30px' } }, icon('channels', 30)),
        h('span', { class: 't' }, 'TV Channels'),
      );
    }
  },
);
