// Radio Player: stations made from the library, and internet radio: the stations of a town, and any other that is looked for. This app plays a song or a
// station directly where it can, and through the server where it cannot.
const VOLUME = 20; // steps on the slider
const PATIENCE = 12000; // how long a station may take to start, or to go on, before something else is tried
// The ways to hear a station, in the order they are tried. A page on https may not play from http, but many stations have both. Lists
// of short files, HLS, are something that most browsers cannot play by themselves.
const waysTo = (station, secure, hls) =>
  station.Feeds.slice(0, 3).reduce(
    (all, f) => all.concat(f.Hls && !hls ? [] : { url: secure ? f.Url.replace(/^http:/, 'https:') : f.Url }, { through: f.Id }),
    [],
  );

// The same for a song of the library. The first is the file as it is, which can be joined anywhere. The second is made for this app, from the
// right moment on.
const waysToSong = (song, now) => {
  const from = Math.max(0, now - song.Start),
    ask = { ApiKey: api().accessToken(), DeviceId: api().deviceId() };
  return [
    { url: api().getUrl('Audio/' + song.Id + '/stream', { ...ask, static: true }) + (from ? '#t=' + Math.round(from / 1000) : '') },
    {
      url: api().getUrl('Audio/' + song.Id + '/stream.mp3', {
        ...ask,
        audioCodec: 'mp3',
        audioBitRate: 192000,
        maxAudioChannels: 2,
        startTimeTicks: from * 10000,
        playSessionId: 'lounge' + Date.now(),
      }),
    },
  ];
};

// What plays. It is not part of the page, as it goes on while the library is looked at.
const tuner = {
  station: null, // the last one that was chosen
  song: null, // what it plays, if it is one of the library's
  next: [], // the songs after that
  since: 0, // when it began, or would have when it was joined partway
  status: 'off', // off, wait, on, or bad when it could not be played
  audio: null,
  turn: null, // the last press of a button: what an earlier one is still waiting for is forgotten
  get volume() {
    const kept = parseInt(localStorage.getItem('lounge-radio-volume'), 10);
    return kept >= 0 && kept <= VOLUME ? kept : VOLUME;
  },
  set volume(value) {
    localStorage.setItem('lounge-radio-volume', value);
    if (tuner.audio) tuner.audio.volume = value / VOLUME;
  },
  say(status) {
    tuner.status = status;
    if (app) app.setState({ onAir: [status, tuner.station && tuner.station.Name, tuner.song && tuner.song.Id].join(' ') });
  },
  // Takes the sound away without letting go of the player: phones only allow one that was started by a press.
  hush() {
    const a = tuner.audio;
    clearTimeout(tuner.timer);
    if (!a) return;
    a.onplaying = a.onwaiting = a.onerror = a.onended = a.onpause = null;
    a.pause();
    a.removeAttribute('src');
    a.load();
  },
  stop() {
    if (tuner.status !== 'wait' && tuner.status !== 'on') return;
    tuner.turn = null;
    tuner.hush();
    tuner.say('off');
  },
  // Resolves once it is heard, or not.
  attempt(way) {
    const a = tuner.audio;
    tuner.hush();
    return new Promise((done) => {
      a.onplaying = () => done(true);
      a.onerror = a.onended = () => done(false);
      tuner.timer = setTimeout(() => done(false), PATIENCE);
      a.src =
        way.url ||
        api().getUrl('Lounge/Radio/' + way.through + '/Listen', {
          mp3: !a.canPlayType('audio/webm; codecs="opus"'),
          ApiKey: api().accessToken(),
        });
      a.volume = tuner.volume / VOLUME;
      // Why it did not start is told by onerror too, except when the browser does not allow it.
      a.play().catch((e) => e.name === 'NotAllowedError' && done(false));
    });
  },
  async play(station) {
    const turn = (tuner.turn = {});
    tuner.station = station;
    tuner.song = null;
    tuner.next = [];
    if (!tuner.audio) {
      tuner.audio = new Audio();
      // Whatever Jellyfin starts to play takes over.
      document.addEventListener(
        'play',
        (e) => e.target.closest && e.target.closest('.videoPlayerContainer, .mediaPlayerAudio') && tuner.stop(),
        true,
      );
    }
    music.stop();
    tuner.say('wait');
    if (station.Key) return tuner.on(turn);
    const hls = !!tuner.audio.canPlayType('application/vnd.apple.mpegurl');
    for (const way of waysTo(station, location.protocol === 'https:', hls)) {
      const heard = await tuner.attempt(way);
      if (tuner.turn !== turn) return;
      if (heard) {
        tuner.heard((since) => (Date.now() - since > 30000 ? tuner.play(tuner.station) : tuner.fail()));
        // The directory counts this. Nothing here depends on it.
        send('POST', 'Lounge/Radio/' + station.Feeds[0].Id + '/Played').catch(() => {});
        return;
      }
    }
    tuner.fail();
    sounds.say('error');
  },
  fail() {
    tuner.turn = null;
    tuner.hush();
    tuner.say('bad');
  },
  // Goes on with the next song of the library: the one that is on now, when the station was only just chosen.
  async on(turn) {
    // One that cannot be played is passed over, but a server that is gone is not asked for ever.
    for (let tries = 0; tries < 3; tries++) {
      let now = 0;
      if (!tuner.next.length)
        try {
          const found = await get('Lounge/Radio/Library/Songs', {
            key: tuner.station.Key,
            ...(tuner.song ? { after: tuner.song.End } : {}),
          });
          if (tuner.turn !== turn) return;
          // Only the first is joined partway. What follows is heard in full, even if it is a little late by then.
          if (!tuner.song) now = found.Now;
          tuner.next = found.Songs;
        } catch (e) {
          console.warn('Lounge could not ask what is on this station.', e);
        }
      if (tuner.turn !== turn) return;
      const song = tuner.next.shift();
      if (!song) break;
      tuner.song = song;
      const began = () => (tuner.since = Date.now() - Math.max(0, now && now - song.Start));
      began();
      tuner.say('wait');
      for (const way of waysToSong(song, now)) {
        const heard = await tuner.attempt(way);
        if (tuner.turn !== turn) return;
        if (heard) {
          began();
          tuner.heard(tuner.skip);
          return;
        }
      }
    }
    tuner.fail();
    sounds.say('error');
  },
  skip() {
    if (!tuner.station || !tuner.station.Key) return;
    tuner.say('wait');
    tuner.on((tuner.turn = {}));
  },
  // While it plays. over: what to do when it ends or the connection breaks, with when it began. One that broke right away is not
  // tried over and over.
  heard(over) {
    const a = tuner.audio,
      since = Date.now(),
      lost = () => over(since);
    clearTimeout(tuner.timer);
    tuner.say('on');
    a.onerror = a.onended = lost;
    a.onwaiting = () => {
      clearTimeout(tuner.timer);
      tuner.timer = setTimeout(lost, PATIENCE);
      tuner.say('wait');
    };
    a.onplaying = () => {
      clearTimeout(tuner.timer);
      if (tuner.status !== 'on') tuner.say('on');
    };
    // Something else paused it, such as a phone call. What comes later would be what was said meanwhile, so it is stopped.
    a.onpause = () => a.ended || tuner.stop();
  },
};

const placeMore = (p) => [p.Region, p.Country].filter(Boolean).join(', ');
const idOf = (s) => s.Key || s.Feeds[0].Id;
const sameStation = (a, b) => !!a && !!b && idOf(a) === idOf(b);
const tunedTo = (s) => sameStation(s, tuner.station) && (tuner.status === 'on' || tuner.status === 'wait');
// The United States and the United Kingdom measure in miles.
const distance = (km, language) => (/^en-(US|GB)$/i.test(language) ? Math.round(km / 1.609) + ' mi' : km + ' km');
const MOST_KEPT = 60; // favourite stations, as each account has limited room for its settings
const SAID = { wait: 'Connecting', on: 'Playing now', bad: 'This station cannot be played right now' };
const FIVE = 300000; // the times above the guide are five minutes apart, as a song is short

// What both pages have: which of the two is showing, and what is chosen, with its buttons.
const radioBar = ({ phone, side, choice, onSide }, more) =>
  h(
    'header',
    { class: (phone ? 'l-strip' : 'bar') + (choice ? ' l-both' : ''), key: 'bar' },
    !phone && h('h1', null, 'Radio Player'),
    choice &&
      h(
        'div',
        { class: 'seg glass', role: 'group', 'aria-label': 'Which radio' },
        [
          ['own', 'Your stations'],
          ['web', 'Internet radio'],
        ].map(([k, name]) =>
          h(
            'button',
            { key: k, class: side === k ? 'on' : '', 'aria-pressed': String(side === k), onClick: () => side !== k && onSide(k) },
            name,
          ),
        ),
      ),
    !phone && h('span', { class: 'n' }),
    more,
  );
// s: the station. when, name, about and next are its lines, and gone is how much of the song is over, from 0 to 1. later: what the button says when
// the song is not on yet, or not any more.
const radioPanel = ({ phone, s, picture, when, name, about, next, gone, later, second }) => {
  const on = !!s && tunedTo(s),
    bad = tuner.status === 'bad' && !!s && sameStation(s, tuner.station),
    said = on || bad ? SAID[tuner.status] : '';
  return h(
    'section',
    { class: 'l-program', 'aria-label': 'Chosen station' },
    !phone && h('div', { class: 'l-still-picture' }, picture),
    h(
      'div',
      { class: 'l-program-words' },
      h('p', { class: 'l-when' + (bad ? ' l-bad' : '') }, h('b', { role: 'status' }, said || when[0]), bad ? '' : when[1]),
      h('h2', null, name || '\u00a0'),
      h('p', { class: 'l-which' }, about || '\u00a0'),
      h('i', { class: 'l-gone-by' + (gone === null ? ' l-hidden' : '') }, h('i', { style: { width: (gone || 0) * 100 + '%' } })),
      !phone && h('p', { class: 'l-plot' }, next),
      h(
        'div',
        { class: 'acts' },
        h(
          'button',
          { class: 'play', disabled: !s || (!on && !!later), onClick: () => (on ? tuner.stop() : tuner.play(s)) },
          icon(on ? 'stop' : 'play'),
          h('span', null, on ? 'Stop' : later || (bad ? 'Try again' : 'Listen')),
        ),
        second,
      ),
    ),
  );
};

// The stations made from the library, in the same guide as TV Channels, with songs for programs.
class OwnRadio extends Channels {
  constructor(props) {
    super(props);
    this.kind = ' l-radio';
    this.apart = FIVE;
    this.hop = 3 * FIVE;
    this.reach = 18 * FIVE;
    if (tuner.station && tuner.station.Key) this.state.channel = tuner.station.Key;
  }
  async read() {
    const { Now, Stations } = await get('Lounge/Radio/Library');
    return {
      Now,
      Channels: Stations.map(({ On, ...station }, i) => ({
        ...station,
        Number: i + 1,
        station,
        Programs: On.map((song) => ({ ...song, Item: song.Id })),
      })).filter((c) => c.Programs.length),
    };
  }
  starts(time) {
    return Math.floor(time / FIVE) * FIVE;
  }
  // As many minutes as leave room for the name of a song.
  span() {
    return this.props.phone ? FIVE : Math.max(2, Math.round((this.props.wide - 256) / 250)) * FIVE;
  }
  // Songs have no preview and no description.
  rest() {}
  tell() {}
  pick(c, p) {
    const now = this.time();
    this.choose(c, p);
    if (p.Start <= now && p.End > now && !tunedTo(c.station)) tuner.play(c.station);
  }
  about() {
    const { phone } = this.props,
      { now } = this.state,
      { c, p } = this.chosen();
    if (!p) return h('div', { class: 'l-program' });
    const on = p.Start <= now && p.End > now,
      over = p.End <= now,
      // After Skip it is another song than the one in the guide.
      heard = on && tunedTo(c.station) && tuner.song,
      song = heard || p,
      long = song.End - song.Start,
      gone = heard ? Math.min(long, Math.max(0, Date.now() - tuner.since)) : now - p.Start,
      next = heard ? tuner.next[0] : programAfter(c, p);
    return radioPanel({
      phone,
      s: c.station,
      picture: song.Picture
        ? h(Pic, { key: song.Picture, src: image(song.Picture, 'Primary', undefined, { fillWidth: 400, fillHeight: 400 }) })
        : icon('note', 72),
      when: [
        on ? 'On now' : over ? 'Earlier' : 'Later',
        joined([!heard && between(p), on && minutesLeft({ End: long }, gone), (!phone || heard) && c.Name]),
      ],
      name: song.Name,
      about: joined([song.Artist, !phone && song.Album]),
      next: next ? 'Next: ' + joined([next.Name, next.Artist]) : '',
      gone: on ? gone / long : 0,
      later: on ? '' : over ? 'Has ended' : (phone ? 'At ' : 'Starts at ') + clock(p.Start),
      second: h(
        'button',
        { key: 'skip', class: 'l-remind l-skip', disabled: !tunedTo(c.station), onClick: () => tuner.skip() },
        icon('next'),
        h('span', null, 'Skip'),
      ),
    });
  }
  // Its name plays it.
  station(c) {
    const on = programAt(c, this.state.now);
    return h(
      'button',
      {
        class: 'l-station' + (tunedTo(c.station) ? ' on' : ''),
        title: c.About,
        disabled: !on,
        'aria-pressed': String(tunedTo(c.station)),
        onClick: () => {
          this.pick(c, on);
          this.goTo(null);
        },
      },
      h('b', null, c.Number),
      h('span', null, c.Name),
    );
  }
  says({ data, error }) {
    return error && !data
      ? 'Could not read the music in your library.'
      : data
        ? 'There is no music in your library yet.' + (this.props.choice ? ' Internet radio works without it.' : '')
        : 'Looking for music in your library.';
  }
  bar(some) {
    return radioBar(this.props, some && this.times());
  }
}

// Internet radio. Nobody knows what these stations will play, so there are no times: each has a row that says what it is.
class WebRadio extends Component {
  constructor(props) {
    super(props);
    // stations: those of the town. seeking: what is being looked for, a town or a station. chosen: a station, and the row it is in.
    this.state = { seeking: null, words: '', results: null, finding: false, failed: false, chosen: null, ...props.was };
    if (tuner.station && !tuner.station.Key && !this.state.chosen) this.state.chosen = { s: tuner.station };
  }
  componentDidMount() {
    this.load();
  }
  componentDidUpdate(prev) {
    if (prev.town !== this.props.town) this.load();
  }
  componentWillUnmount() {
    this.gone = true;
    const { stations, of, chosen } = this.state;
    Object.assign(this.props.was, { stations, of, chosen });
  }
  async load() {
    const { town } = this.props;
    if (!town || (this.state.of === town && this.state.stations)) return;
    this.setState({ of: town, stations: null, failed: false });
    try {
      const stations = await get('Lounge/Radio/Stations', {
        name: town.Name,
        region: town.Region || '',
        code: town.Code,
        lat: town.Lat,
        lon: town.Lon,
      });
      if (!this.gone && this.props.town === town) this.setState({ stations });
    } catch (e) {
      console.warn('Lounge could not list the radio stations.', e);
      if (!this.gone && this.props.town === town) this.setState({ failed: true });
    }
  }
  async find(what) {
    const name = this.state.words.trim();
    if (name.length < 2 || this.state.finding) return;
    this.setState({ finding: true, lost: false });
    try {
      const results = await get('Lounge/Radio/' + (what === 'town' ? 'Places' : 'Search'), { name });
      if (this.gone) return;
      this.setState({ finding: false, results });
      if (!results.length) sounds.say('nothing');
    } catch (e) {
      console.warn('Lounge could not look up a ' + what + '.', e);
      if (!this.gone) this.setState({ finding: false, results: null, lost: true });
    }
  }
  seek(what) {
    this.focused = false;
    this.setState({ seeking: what, results: null, words: '', lost: false });
  }
  choose(town) {
    this.seek(null);
    this.props.onTown(town);
  }
  // Looking for a town, or for a station by its name.
  finder(what) {
    const { words, results, finding, lost } = this.state,
      town = what === 'town',
      label = town ? 'Town or city' : 'Name of a station';
    return [
      h('h2', { key: 'h' }, town ? 'Where do you want to listen?' : 'Which station are you looking for?'),
      h(
        'form',
        {
          key: 'f' + what,
          onSubmit: (e) => {
            e.preventDefault();
            this.find(what);
          },
        },
        h(
          'label',
          { class: 'find' },
          icon('search', 20),
          h('input', {
            'aria-label': label,
            placeholder: label,
            value: words,
            maxlength: 80,
            autocomplete: 'off',
            spellcheck: false,
            ref: (el) => {
              // A phone would open its keyboard over the page.
              if (el && !this.focused && !touched()) el.focus();
              this.focused = !!el;
            },
            onInput: (e) => this.setState({ words: e.target.value }),
          }),
        ),
        h(
          'div',
          { class: 'acts' },
          h('button', { class: 'play', type: 'submit', disabled: words.trim().length < 2 || finding }, finding ? 'Looking' : 'Find'),
        ),
      ),
      h(
        'p',
        { key: 'p', role: 'status' },
        lost
          ? 'Could not look that up. Is the server connected to the internet?'
          : results && !results.length
            ? 'No ' + what + ' with that name was found.'
            : results && town
              ? 'Choose the right one:'
              : results
                ? plural(results.length, 'station')
                : town
                  ? '\u00a0'
                  : 'In any country, by name or part of it.',
      ),
      results &&
        h(
          'div',
          { key: 'r', class: town ? 'l-places' : '' },
          results.map((p) =>
            town
              ? h(
                  'button',
                  { key: p.Lat + ' ' + p.Lon, class: 'l-tune', onClick: () => this.choose(p) },
                  h('b', null, p.Name),
                  h('span', null, placeMore(p)),
                )
              : this.row({ key: 'found ' + idOf(p), s: p }),
          ),
        ),
    ];
  }
  keeps(s) {
    return this.props.tuned.some((x) => sameStation(x, s));
  }
  keep(s) {
    const { tuned, onTuned, say } = this.props;
    if (this.keeps(s)) onTuned(tuned.filter((x) => !sameStation(x, s)));
    else if (tuned.length >= MOST_KEPT) say('There is room for ' + MOST_KEPT + ' favourites. Take one out first.');
    else {
      sounds.say('favourite');
      // How far away it is depends on the town, and three addresses are all that is ever tried.
      onTuned(tuned.concat({ Name: s.Name, About: s.About, Dial: s.Dial, Away: null, Feeds: s.Feeds.slice(0, 3) }));
    }
  }
  // The rows, in the order in which they are listed: the favourites, the town, and what is nearby.
  shelves(seeking) {
    const { town, tuned } = this.props,
      found = (town && this.state.stations) || [],
      shelf = (key, name, stations) => ({ key, name, rows: stations.map((s) => ({ key: key + ' ' + idOf(s), s })) });
    if (seeking) return [shelf('found', '', this.state.results || [])];
    return [
      shelf('tuned', 'Favourites', tuned),
      shelf(
        'own',
        'In ' + (town || {}).Name,
        found.filter((s) => !s.Away),
      ),
      shelf(
        'near',
        'Nearby',
        found.filter((s) => s.Away),
      ),
    ].filter((x) => x.rows.length);
  }
  rows(seeking) {
    return this.shelves(seeking).reduce((all, x) => all.concat(x.rows), []);
  }
  // The arrow keys: to the station above or below.
  key(name) {
    const { chosen } = this.state,
      rows = this.asks() ? [] : this.rows(this.state.seeking),
      at = Math.max(
        chosen ? rows.findIndex((r) => r.key === chosen.key) : 0,
        chosen ? rows.findIndex((r) => sameStation(r.s, chosen.s)) : 0,
      ),
      to = rows[at + ({ ArrowUp: -1, ArrowDown: 1 }[name] || 0)];
    if (!to) return;
    this.setState({ chosen: to });
    const row = this.base.parentNode.querySelector('[data-key="' + to.key + '"]');
    if (row) row.scrollIntoView({ block: 'nearest' });
  }
  about(s) {
    const kept = !!s && this.keeps(s);
    return radioPanel({
      phone: this.props.phone,
      s,
      picture: s && s.Dial ? h('b', { class: 'l-dial' }, s.Dial) : icon('radio', 72),
      when: ['Live', ''],
      name: s && s.Name,
      about: s && s.About,
      gone: null,
      second: h(
        'button',
        {
          key: 'keep',
          class: 'l-remind l-skip' + (kept ? ' on' : ''),
          disabled: !s,
          'aria-pressed': String(kept),
          onClick: () => this.keep(s),
        },
        icon('saved'),
        h('span', null, 'Favourite'),
      ),
    });
  }
  row({ key, s }) {
    const { chosen } = this.state,
      on = !!chosen && sameStation(s, chosen.s);
    return h(
      'button',
      {
        key,
        'data-key': key,
        class: 'l-card-row l-web' + (tunedTo(s) ? ' l-on' : '') + (on ? ' on' : ''),
        'aria-pressed': String(on),
        // Pressing what already plays leaves it alone. Stop has a button of its own.
        onClick: () => {
          this.setState({ chosen: { key, s } });
          if (!tunedTo(s)) tuner.play(s);
        },
      },
      h('span', { class: 'l-station' }, h('b', null, s.Dial || icon('radio', 26)), h('span', null, s.Name)),
      h('span', { class: 'l-now-next' }, h('b', null, s.About || 'Live'), s.Away && h('span', null, distance(s.Away, navigator.language))),
    );
  }
  // Without anything to hear, a town is asked for first.
  asks() {
    return this.state.seeking === 'town' || (!this.state.seeking && !this.props.town && !this.props.tuned.length);
  }
  list() {
    const { town } = this.props,
      { stations, failed } = this.state,
      none = town && stations && !stations.length;
    return h(
      'div',
      { class: 'l-guide', key: 'web' },
      this.shelves().map((x) => [h('h2', { class: 'l-hours', key: x.key }, x.name), x.rows.map((r) => this.row(r))]),
      town && stations && !none && h('p', { key: 'by' }, 'Stations from ', web('Radio Browser', 'https://www.radio-browser.info')),
      h(
        'p',
        { key: 'says', role: 'status' },
        !town
          ? 'Choose a town to see its stations.'
          : failed
            ? 'Could not read the list of stations. Is the server connected to the internet?'
            : !stations
              ? 'Looking for stations in and near ' + town.Name + '.'
              : none
                ? 'No stations are known in or near ' + town.Name + '. Try a larger town.'
                : '',
      ),
      town && failed && h('div', { class: 'acts', key: 'again' }, h('button', { class: 'play', onClick: () => this.load() }, 'Try again')),
    );
  }
  render({ town }, { seeking, chosen }) {
    const asks = this.asks(),
      now = asks ? 'town' : seeking,
      way = (what, name) =>
        h(
          'button',
          {
            key: what,
            class: 'second hv l-change' + (now === what ? ' on' : ''),
            'aria-pressed': String(now === what),
            onClick: () => this.seek(now === what ? null : what),
          },
          name,
        );
    return [
      radioBar(
        this.props,
        h(
          'div',
          { class: 'l-changes' },
          way('station', 'Find a station'),
          way('town', town ? (asks ? 'Keep ' + town.Name : 'Change town') : 'Choose a town'),
        ),
      ),
      h(
        'div',
        { class: 'l-channels l-radio', key: 'web' },
        asks
          ? h('div', { class: 'l-guide l-town', key: 'town' }, this.finder('town'))
          : [
              this.about(chosen ? chosen.s : (this.rows()[0] || {}).s),
              seeking ? h('div', { class: 'l-guide l-town', key: 'finder' }, this.finder('station')) : this.list(),
            ],
      ),
    ];
  }
}

// How the rest of Lounge uses it.
extend(
  App,
  class {
    radioPage() {
      const s = this.state;
      // Which of the two is showing, and whether there is a choice.
      const side = s.stations === 'mix' ? s.band : s.stations === 'public' ? 'web' : 'own';
      return h(side === 'web' ? WebRadio : OwnRadio, {
        key: 'radio ' + side,
        ref: this.dial,
        was: this.dialling[side],
        town: s.town,
        tuned: s.tuned,
        side,
        choice: s.stations === 'mix',
        phone: s.phone,
        wide: s.wide - this.edge(),
        visible: () => this.visible(),
        say: (m) => this.say(m),
        onSide: (band) => this.setState({ band }),
        onTown: (town) => this.setState({ town }),
        onTuned: (tuned) => this.setState({ tuned }),
      });
    }
    radioSettings() {
      return setting(
        'Radio Player',
        'Which stations it has.',
        choices(
          'Radio Player',
          [
            ['mix', 'Mix', 'Your own stations and internet radio, each with a page.'],
            ['public', 'Internet radio', 'Only radio stations from the internet, such as those of your town.'],
            [
              'library',
              'Your stations',
              'Only stations made from the music on this server, and from playlists. Nothing is asked of other sites.',
            ],
          ],
          this.state.stations,
          (stations) => this.setState({ stations }),
        ),
      );
    }
    goRadio() {
      this.unhold();
      this.setState((x) => ({
        ...(x.soon ? x.soon.to : {}),
        soon: null,
        radio: true,
        music: null,
        guide: false,
        curator: false,
        prefs: false,
        open: null,
        q: '',
        seek: false,
        menu: false,
      }));
    }
    // The row in the menu that opens it. It says so when something plays.
    radioRow(s) {
      const on = !!s.radio && !s.q && !s.prefs;
      return h(
        'button',
        {
          key: 'radio',
          class: 'row hv big' + (on ? ' on' : ''),
          'aria-pressed': String(on),
          onClick: () => this.goRadio(),
        },
        h('span', { class: 'pet plain', 'aria-hidden': 'true', style: { width: '30px', height: '30px' } }, icon('radio', 30)),
        h('span', { class: 't' }, 'Radio Player'),
        h('span', { class: 'n' }, tuner.status === 'on' ? 'Playing' : ''),
      );
    }
  },
);
