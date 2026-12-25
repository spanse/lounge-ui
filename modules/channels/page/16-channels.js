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
// What is seen of a channel between two times, each with where it starts and how wide it is, in percent.
const lane = (channel, from, span) =>
  channel.Programs.filter((p) => p.End > from && p.Start < from + span).map((p) => {
    const start = Math.max(p.Start, from),
      end = Math.min(p.End, from + span);
    return { p, left: ((start - from) / span) * 100, wide: ((end - start) / span) * 100, begun: p.Start < from, goes: p.End > from + span };
  });
const programName = (p) => (p.Item ? p.Series || p.Name : 'Not available to you');
const programMore = (p) =>
  !p.Item ? '' : p.Series ? joined([epCode({ ParentIndexNumber: p.Season, IndexNumber: p.Number }), p.Name]) : p.Year || '';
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
const SLIDE = 420; // how long the guide takes to its new time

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
    this.known = new Map();
    this.rows = createRef();
    this.far = new Map();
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
    cancelAnimationFrame(this.sliding);
    const { data, channel } = this.state;
    Object.assign(this.props.was, { data, channel });
  }
  componentDidUpdate(_, was) {
    const { from, channel, start } = this.state;
    if (was.channel !== channel || was.start !== start) this.rest();
    if (was.from !== from && !this.props.phone)
      this.slide(was.slide !== null ? was.slide : was.from === null ? startOfHalf(was.now) : was.from);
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
  // From one time to another, so that the eye can follow it.
  slide(from) {
    cancelAnimationFrame(this.sliding);
    const to = this.from();
    if (calm || from === to) return this.state.slide !== null && this.setState({ slide: null });
    let began = 0;
    const step = (time) => {
      began = began || time;
      const x = Math.min(1, (time - began) / SLIDE);
      this.setState({ slide: x < 1 ? from + (to - from) * (1 - Math.pow(1 - x, 3)) : null });
      if (x < 1) this.sliding = requestAnimationFrame(step);
    };
    this.setState({ slide: from });
    this.sliding = requestAnimationFrame(step);
  }
  // By the server's clock, as that is what the schedule follows.
  time() {
    return Date.now() + (this.state.data ? this.state.data.ahead : 0);
  }
  async load() {
    this.asked = Date.now();
    try {
      const data = await get('Lounge/Channels', { offset: -new Date().getTimezoneOffset() });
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
    if (from !== null && from <= startOfHalf(now)) change.from = null;
    this.setState(change, () => this.tell());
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
  span() {
    return this.props.phone ? HALF : spanFor(this.props.wide - 256);
  }
  from() {
    const { from, now } = this.state;
    return from === null ? (this.props.phone ? now : startOfHalf(now)) : from;
  }
  last() {
    return startOfHalf(this.state.now) + 24 * HOUR - Math.max(this.span(), HOUR);
  }
  move(by) {
    const first = startOfHalf(this.state.now),
      to = Math.min(this.last(), startOfHalf(this.from()) + by);
    this.setState({ from: to <= first ? null : to });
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
      const half = startOfHalf(Math.min(next.Start, this.last()));
      this.setState({ from: half <= startOfHalf(now) ? null : half });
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
      h('button', { disabled: live, onClick: () => this.move(-HOUR) }, icon('left', 20), h('span', null, 'Earlier')),
      h('button', { class: live ? 'on' : '', 'aria-pressed': String(live), onClick: () => this.setState({ from: null }) }, 'Now'),
      h('button', { disabled: from >= this.last(), onClick: () => this.move(HOUR) }, h('span', null, 'Later'), icon('right', 20)),
      this.props.phone && h('p', null, clock(from)),
    );
  }
  cell(c, { p, left, wide, begun, goes }) {
    const { channel, start, now } = this.state,
      chosen = channel === c.Key && start === p.Start,
      on = p.Start <= now && p.End > now,
      name = programName(p);
    return h(
      'button',
      {
        key: p.Start,
        class:
          'l-cell' +
          (on ? ' l-on' : '') +
          (chosen ? ' on' : '') +
          (begun ? ' l-begun' : '') +
          (goes ? ' l-goes' : '') +
          (wide < 4 ? ' l-thin' : ''),
        style: { left: left + '%', width: 'calc(' + wide + '% - 4px)' },
        disabled: !p.Item,
        'aria-pressed': String(chosen),
        'aria-label': joined([name, programMore(p), between(p)]),
        onClick: () => this.choose(c, p),
      },
      h('b', null, name),
      h('span', null, programMore(p)),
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
          this.setState({ from: null });
        },
      },
      h('b', null, c.Number),
      h('span', null, c.Name),
    );
  }
  // As on cable: the channels below each other, and the time from left to right.
  grid() {
    const { data, now, slide } = this.state,
      from = slide === null ? this.from() : slide,
      span = this.span(),
      at = ((now - from) / span) * 100,
      seen = at >= 0 && at < 100,
      first = startOfHalf(from);
    return h(
      'div',
      { class: 'l-guide', ref: this.rows, onScroll: (e) => this.onScroll(e) },
      h(
        'div',
        { class: 'l-hours' },
        h('b', null, dayName(from, now)),
        h(
          'div',
          null,
          several(span / HALF + 1, (i) => first + i * HALF)
            .filter((t) => t >= from && t < from + span)
            .map((t) => h('span', { key: t, style: { left: ((t - from) / span) * 100 + '%' } }, clock(t))),
          seen && h('i', { class: 'l-now', style: { left: at + '%' } }),
        ),
      ),
      data.Channels.map((c, i) => {
        const near = this.near(i),
          was = this.far.get(c.Key);
        if (!near && was && was.c === c && was.now === now) return was.row;
        const row = h(
          'div',
          { key: c.Key, class: 'l-channel', 'data-key': c.Key, role: 'group', 'aria-label': c.Name },
          this.station(c),
          h(
            'div',
            { class: 'l-lane' },
            near && lane(c, from, span).map((x) => this.cell(c, x)),
            near && seen && h('i', { class: 'l-line', style: { left: at + '%' } }),
          ),
        );
        if (near) this.far.delete(c.Key);
        else this.far.set(c.Key, { c, now, row });
        return row;
      }),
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
            onClick: () => this.choose(c, p),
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
  render({ phone }, { data, error }) {
    const some = data && data.Channels.length > 0;
    return [
      h(
        'header',
        { class: phone ? 'l-strip' : 'bar', key: 'bar' },
        !phone && h('h1', null, 'TV Channels'),
        !phone && h('span', { class: 'n' }, some ? plural(data.Channels.length, 'channel') : ''),
        some && this.times(),
      ),
      some
        ? h('div', { class: 'l-channels', key: 'guide' }, this.about(), phone ? this.cards() : this.grid())
        : h(
            'div',
            { class: 'msg', key: 'none', role: 'status' },
            error && !data
              ? [
                  'Could not read the program guide.',
                  h('div', { class: 'acts' }, h('button', { class: 'play', onClick: () => this.load() }, 'Try again')),
                ]
              : data && data.Scanning
                ? 'Jellyfin is still reading your library. The program guide appears here when it is done.'
                : data
                  ? 'There is not enough in your library for a channel yet. A channel needs at least three titles and eight hours to show.'
                  : 'Making the program guide. The first time can take a moment.',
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
        onJoin: (c, p) => this.start(() => joinChannel(c.Key), programName(p)),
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
