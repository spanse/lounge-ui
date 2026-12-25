// RadioPlayer: the radio stations of a town and those near it. This app plays a station directly where it can, and through the
// server where it cannot.
const VOLUME = 20; // steps on the slider
const PATIENCE = 12000; // how long a station may take to start, or to go on, before something else is tried
// The ways to hear a station, in the order they are tried. A page on https may not play from http, but many stations have both. Lists
// of short files, HLS, are something that most browsers cannot play by themselves.
const waysTo = (station, secure, hls) =>
  station.Feeds.slice(0, 3).reduce(
    (all, f) => all.concat(f.Hls && !hls ? [] : { url: secure ? f.Url.replace(/^http:/, 'https:') : f.Url }, { through: f.Id }),
    [],
  );

// What plays. It is not part of the page, as it goes on while the library is looked at.
const tuner = {
  station: null, // the last one that was chosen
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
    if (app) app.setState({ onAir: status + ' ' + (tuner.station ? tuner.station.Name : '') });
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
    if (!tuner.audio) {
      tuner.audio = new Audio();
      // Whatever Jellyfin starts to play takes over.
      document.addEventListener(
        'play',
        (e) => e.target.closest && e.target.closest('.videoPlayerContainer, .mediaPlayerAudio') && tuner.stop(),
        true,
      );
    }
    document.querySelectorAll('audio.mediaPlayerAudio').forEach((a) => a.pause());
    tuner.say('wait');
    const hls = !!tuner.audio.canPlayType('application/vnd.apple.mpegurl');
    for (const way of waysTo(station, location.protocol === 'https:', hls)) {
      const heard = await tuner.attempt(way);
      if (tuner.turn !== turn) return;
      if (heard) {
        tuner.heard();
        // The directory counts this. Nothing here depends on it.
        send('POST', 'Lounge/Radio/' + station.Feeds[0].Id + '/Played').catch(() => {});
        return;
      }
    }
    tuner.hush();
    tuner.say('bad');
    sounds.say('error');
  },
  // While it plays: a connection that breaks is made again, but not over and over.
  heard() {
    const a = tuner.audio,
      since = Date.now();
    const lost = () => {
      if (Date.now() - since > 30000) tuner.play(tuner.station);
      else {
        tuner.turn = null;
        tuner.hush();
        tuner.say('bad');
      }
    };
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
const sameStation = (a, b) => !!a && !!b && a.Feeds[0].Id === b.Feeds[0].Id;
// The United States and the United Kingdom measure in miles.
const distance = (km, language) => (/^en-(US|GB)$/i.test(language) ? Math.round(km / 1.609) + ' mi' : km + ' km');
const SAID = { off: 'Not playing', wait: 'Connecting', on: 'Playing now', bad: 'This station cannot be played right now' };

class Radio extends Component {
  constructor(props) {
    super(props);
    this.state = { picking: !props.town, words: '', places: null, finding: false, failed: false, ...props.was };
  }
  componentDidMount() {
    this.load();
  }
  componentDidUpdate(prev) {
    if (prev.town !== this.props.town) this.load();
  }
  componentWillUnmount() {
    this.gone = true;
    const { stations, of } = this.state;
    Object.assign(this.props.was, { stations, of });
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
  async find() {
    const name = this.state.words.trim();
    if (name.length < 2 || this.state.finding) return;
    this.setState({ finding: true, failed: false });
    try {
      const places = await get('Lounge/Radio/Places', { name });
      if (this.gone) return;
      this.setState({ finding: false, places });
      if (!places.length) sounds.say('nothing');
    } catch (e) {
      console.warn('Lounge could not look up a town.', e);
      if (!this.gone) this.setState({ finding: false, places: null, failed: true });
    }
  }
  choose(town) {
    this.setState({ picking: false, places: null, words: '' });
    this.props.onTown(town);
  }
  // Where the stations should come from.
  picker() {
    const { words, places, finding, failed } = this.state;
    return h(
      'div',
      { class: 'l-town', key: 'town' },
      h('h2', null, 'Where do you want to listen?'),
      h(
        'form',
        {
          onSubmit: (e) => {
            e.preventDefault();
            this.find();
          },
        },
        h(
          'label',
          { class: 'find' },
          icon('search', 20),
          h('input', {
            'aria-label': 'Town or city',
            placeholder: 'Town or city',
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
        { role: 'status' },
        failed
          ? 'Could not look that up. Is the server connected to the internet?'
          : places && !places.length
            ? 'No town with that name was found.'
            : places
              ? 'Choose the right one:'
              : '\u00a0',
      ),
      places &&
        h(
          'div',
          { class: 'l-places' },
          places.map((p) =>
            h(
              'button',
              { key: p.Lat + ' ' + p.Lon, class: 'l-tune', onClick: () => this.choose(p) },
              h('b', null, p.Name),
              h('span', null, placeMore(p)),
            ),
          ),
        ),
    );
  }
  // What plays, with its buttons. Everything keeps its place, whatever is chosen.
  playing(first) {
    const s = tuner.station || first,
      { status } = tuner,
      on = status === 'on' || status === 'wait';
    return h(
      'section',
      { class: 'l-tuner', 'aria-label': 'Radio' },
      h('div', { class: 'l-dial l-large' + (status === 'on' ? ' l-live' : '') }, s && s.Dial ? s.Dial : icon('radio', 64)),
      h(
        'div',
        { class: 'l-tuner-words' },
        h('p', { role: 'status', class: status === 'bad' ? 'l-bad' : '' }, SAID[status]),
        h('h2', null, s ? s.Name : '\u00a0'),
        h(
          'div',
          { class: 'acts' },
          h(
            'button',
            { class: 'play', disabled: !s, onClick: () => (on ? tuner.stop() : tuner.play(s)) },
            icon(on ? 'stop' : 'play'),
            h('span', null, on ? 'Stop' : status === 'bad' ? 'Try again' : 'Play'),
          ),
          // Phones have buttons for it, and some do not let a page change it.
          !touched() &&
            h(
              'label',
              { class: 'l-volume' },
              icon('sound'),
              slider({
                value: tuner.volume,
                max: VOLUME,
                'aria-label': 'Volume',
                onInput: (e) => (tuner.volume = Number(e.target.value)),
              }),
            ),
        ),
      ),
    );
  }
  station(s) {
    const chosen = sameStation(s, tuner.station),
      about = joined([s.About, s.Away && distance(s.Away, navigator.language)]);
    return h(
      'button',
      {
        key: s.Feeds[0].Id,
        class: 'l-tune' + (chosen ? ' on' : ''),
        'aria-pressed': String(chosen),
        // Pressing what already plays leaves it alone. Stop has a button of its own.
        onClick: () => !(chosen && (tuner.status === 'on' || tuner.status === 'wait')) && tuner.play(s),
      },
      h('span', { class: 'l-dial' }, s.Dial || icon('radio', 30)),
      h('span', { class: 'l-tune-words' + (about ? '' : ' l-only') }, h('b', null, s.Name), about && h('span', null, about)),
    );
  }
  render({ town, phone }, { picking, stations, failed }) {
    const some = !picking && stations && stations.length > 0,
      own = some ? stations.filter((s) => !s.Away) : [],
      near = some ? stations.filter((s) => s.Away) : [];
    return [
      h(
        'header',
        { class: phone ? 'l-strip' : 'bar', key: 'bar' },
        !phone && h('h1', null, 'RadioPlayer'),
        !phone && h('span', { class: 'n' }, some ? plural(stations.length, 'station') : ''),
        town &&
          h(
            'button',
            { class: 'second hv l-change', onClick: () => this.setState({ picking: !picking, places: null, words: '', failed: false }) },
            picking ? 'Keep ' + town.Name : 'Change town',
          ),
      ),
      h(
        'div',
        { class: 'l-radio', key: 'radio' },
        picking
          ? this.picker()
          : [
              this.playing(own[0] || near[0]),
              some
                ? h(
                    'div',
                    { class: 'l-stations', key: 'some' },
                    own.length > 0 && [
                      h('h2', { key: 'own' }, 'In ' + town.Name),
                      h(
                        'div',
                        { key: 'owns' },
                        own.map((s) => this.station(s)),
                      ),
                    ],
                    near.length > 0 && [
                      h('h2', { key: 'near' }, 'Nearby'),
                      h(
                        'div',
                        { key: 'nears' },
                        near.map((s) => this.station(s)),
                      ),
                    ],
                    h('p', { key: 'by' }, 'Stations from ', web('Radio Browser', 'https://www.radio-browser.info')),
                  )
                : h(
                    'div',
                    { class: 'l-stations l-none', key: 'none', role: 'status' },
                    failed
                      ? [
                          'Could not read the list of stations. Is the server connected to the internet?',
                          h('div', { class: 'acts' }, h('button', { class: 'play', onClick: () => this.load() }, 'Try again')),
                        ]
                      : stations
                        ? 'No stations are known in or near ' + town.Name + '. Try a larger town.'
                        : 'Looking for stations in and near ' + town.Name + '.',
                  ),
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
      return h(Radio, { key: 'radio', was: this.dialling, town: s.town, phone: s.phone, onTown: (town) => this.setState({ town }) });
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
          onClick: () => {
            this.unhold();
            this.setState((x) => ({
              ...(x.soon ? x.soon.to : {}),
              soon: null,
              radio: true,
              guide: false,
              curator: false,
              prefs: false,
              open: null,
              q: '',
              seek: false,
            }));
          },
        },
        h('span', { class: 'pet plain', 'aria-hidden': 'true', style: { width: '30px', height: '30px' } }, icon('radio', 30)),
        h('span', { class: 't' }, 'RadioPlayer'),
        h('span', { class: 'n' }, tuner.status === 'on' ? 'Playing' : ''),
      );
    }
  },
);
