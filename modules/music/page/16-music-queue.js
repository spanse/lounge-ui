// What plays now: the bar at the bottom of every page, and the page with the queue and the words of a song.
const DECK = 92; // how high the bar is on a computer. The same number is in 09-music.css

// The buttons that both of them have. all: also the ones that a small bar has no room for.
const musicButtons = (all) => {
  const { status, repeat } = music,
    b = (name, pic, act, more) =>
      h(
        'button',
        {
          key: name,
          class: 'round second hv ' + ((more && more.cls) || ''),
          'aria-label': name,
          title: name,
          onClick: act,
          ...(more && more.is),
        },
        icon(pic, (more && more.size) || 24),
      ),
    on = status === 'on' || status === 'wait';
  return [
    all && b('Shuffle', 'shuffle', () => music.shuffle(), { cls: music.order ? 'on' : '', is: { 'aria-pressed': String(!!music.order) } }),
    all && b('Previous song', 'previous', () => music.previous()),
    b(on ? 'Pause' : 'Play', on ? 'pause' : 'play', () => music.toggle(), {
      cls: 'l-main' + (status === 'wait' ? ' l-waits' : ''),
      size: 28,
    }),
    b('Next song', 'next', () => music.next()),
    all &&
      b(
        { RepeatNone: 'Repeat: off', RepeatAll: 'Repeat: the queue', RepeatOne: 'Repeat: this song' }[repeat],
        repeat === TURNS[2] ? 'once' : 'repeat',
        () => music.turn(),
        {
          cls: repeat === TURNS[0] ? '' : 'on',
        },
      ),
  ];
};
// How far the song is, or the film on another device. While the handle is held, it goes along with the hand instead.
class Along extends Component {
  componentDidMount() {
    this.timer = setInterval(() => this.held === undefined && this.forceUpdate(), 500);
  }
  componentWillUnmount() {
    clearInterval(this.timer);
  }
  render({ of = music, name = 'Place in the song' }) {
    const max = Math.round(of.length() / TICKS),
      at = this.held === undefined ? Math.min(max, of.position() / TICKS) : this.held;
    return h(
      'div',
      { class: 'l-along' },
      h('span', null, time(at * TICKS)),
      slider({
        value: Math.round(at),
        max: Math.max(1, max),
        disabled: !max,
        'aria-label': name,
        'aria-valuetext': time(at * TICKS),
        onInput: (e) => {
          this.held = Number(e.target.value);
          this.setState({});
        },
        onChange: (e) => {
          of.seek(Number(e.target.value) * TICKS);
          this.held = undefined;
        },
      }),
      h('span', null, time(max * TICKS)),
    );
  }
}
const Loud = (how) => h('label', { class: 'l-loud' }, icon('sound'), slider({ 'aria-label': 'Volume', ...how }));

class Playing extends Component {
  constructor() {
    super();
    this.state = { words: null, of: null, lyrics: false };
    this.rows = createRef();
  }
  componentDidMount() {
    this.read();
    this.timer = setInterval(() => this.state.lyrics && this.sing(), 300);
    const on = this.rows.current && this.rows.current.querySelector('.on');
    if (on) this.rows.current.scrollTop = Math.max(0, on.offsetTop - 80);
  }
  componentDidUpdate() {
    this.read();
  }
  componentWillUnmount() {
    this.gone = true;
    clearInterval(this.timer);
  }
  async read() {
    const now = music.now();
    if (!now || this.state.of === now.Id) return;
    this.line = -1;
    this.setState({ of: now.Id, words: null });
    if (now.HasLyrics === false) return;
    try {
      const { Lyrics } = await get('Audio/' + now.Id + '/Lyrics');
      if (!this.gone && this.state.of === now.Id) this.setState({ words: Lyrics });
    } catch (e) {
      // It has none.
    }
  }
  // The line that is sung now stays in the middle.
  sing() {
    const { words } = this.state,
      at = music.position(),
      n = words ? words.reduce((last, l, i) => (l.Start != null && l.Start <= at ? i : last), -1) : -1;
    if (n === this.line) return;
    this.line = n;
    this.forceUpdate(() => {
      const box = this.rows.current,
        el = box && box.querySelector('.l-sung');
      if (el) box.scrollTo({ top: el.offsetTop - box.clientHeight / 2, behavior: calm ? 'auto' : 'smooth' });
    });
  }
  row(i, n) {
    const on = n === music.at,
      { basic } = this.props,
      b = (name, pic, act, off) =>
        h(
          'button',
          { class: 'round second hv', 'aria-label': name + ': ' + i.Name, title: name, disabled: off, onClick: act },
          icon(pic, 20),
        );
    return h(
      'div',
      { key: i.key, class: 'l-song' + (on ? ' on' : '') },
      h(
        'button',
        { class: 'l-song-go', 'aria-label': 'Play ' + i.Name, onClick: () => (on ? music.toggle() : music.jump(n)) },
        h('span', { class: 'l-place' }, on ? icon(music.status === 'paused' ? 'play' : 'pause', 20) : n + 1),
        cover(i, 120),
        h('span', { class: 'l-song-words' }, h('b', null, i.Name), h('span', null, singers(i) || '\u00a0')),
        h('span', { class: 'l-time' }, time(i.RunTimeTicks)),
      ),
      !basic && b('Move up', 'up', () => music.move(n, -1), n <= music.at + 1),
      !basic && b('Move down', 'down', () => music.move(n, 1), n <= music.at || n === music.list.length - 1),
      !basic && b('Remove', 'close', () => music.remove(n), on),
    );
  }
  render({ phone, basic, onGo, say }, { words, lyrics }) {
    const now = music.now(),
      sung = lyrics && !!words,
      artist = now && now.ArtistItems && now.ArtistItems[0];
    if (!now || !music.live()) return h('div', { class: 'msg', key: 'none' }, 'Nothing is playing.');
    // Only as much of a long queue as can be of use.
    const from = Math.max(0, music.at - 50),
      part = music.list.slice(from, music.at + 200);
    return [
      !phone && h('header', { class: 'bar', key: 'bar' }, h('h1', null, 'Now playing')),
      h(
        'div',
        { class: 'l-playing', key: 'playing' },
        h(
          'section',
          { class: 'l-hears', 'aria-label': 'This song' },
          cover(now, 720),
          h('h2', null, now.Name),
          h('p', null, joined([singers(now), now.Album]) || '\u00a0'),
          phone && h(Along),
          phone && h('div', { class: 'l-buttons' }, musicButtons(!basic)),
          h(
            'div',
            { class: 'l-by' },
            h('button', { class: 'link', disabled: !now.AlbumId, onClick: () => onGo({ k: 'album', id: now.AlbumId }) }, 'Album'),
            h('button', { class: 'link', disabled: !artist, onClick: () => onGo({ k: 'artist', id: artist.Id }) }, 'Artist'),
            !basic && h(Heart, { item: now, cls: 'round', say, key: now.key }),
            phone && h('button', { class: 'link', onClick: () => music.stop() }, 'Stop'),
          ),
        ),
        h(
          'section',
          { class: 'l-queue' },
          h(
            'div',
            { class: 'l-queue-top' },
            h(
              'div',
              { class: 'seg glass', role: 'group', 'aria-label': 'Show' },
              h(
                'button',
                { class: sung ? '' : 'on', 'aria-pressed': String(!sung), onClick: () => this.setState({ lyrics: false }) },
                'Queue',
              ),
              h(
                'button',
                {
                  class: sung ? 'on' : '',
                  'aria-pressed': String(sung),
                  disabled: !words,
                  onClick: () => {
                    this.line = undefined;
                    this.setState({ lyrics: true });
                  },
                },
                'Lyrics',
              ),
            ),
            !basic && h(SaveQueue, { say }),
            !basic &&
              h('button', { class: 'link', disabled: music.at >= music.list.length - 1, onClick: () => music.clear() }, 'Clear the rest'),
          ),
          h(
            'div',
            { class: 'l-queue-rows', ref: this.rows },
            sung
              ? words.map((l, i) => h('p', { key: 'w' + i, class: 'l-word' + (i === this.line ? ' l-sung' : '') }, l.Text || '\u00a0'))
              : part.map((i, n) => this.row(i, n + from)),
          ),
        ),
      ),
    ];
  }
}
const SaveQueue = ({ say }) =>
  h(Menu, { name: 'Save the queue as a playlist', cls: 'link', label: 'Save' }, (shut) =>
    h(AddTo, {
      what: 'playlist',
      kind: 'Audio',
      t: {
        id: music.list.map((i) => i.Id).join(','),
      },
      userId: api().getCurrentUserId(),
      onDone: (m) => {
        shut();
        say(m);
        app.refresh();
      },
      onError: (m, e) => {
        shut();
        say(m, e);
      },
    }),
  );

extend(
  App,
  class {
    // Whether the bar has something to show. The radio has it too, so that it can be stopped from anywhere, and another device.
    decked() {
      return this.afar() || music.live() || tuner.status === 'on' || tuner.status === 'wait';
    }
    // The height that the pages have.
    tall() {
      return innerHeight - (this.decked() && !handheld() ? DECK : 0);
    }
    deck() {
      const { phone, mode } = this.state,
        now = music.live() && music.now();
      if (!this.decked()) return null;
      if (this.afar()) return this.farDeck();
      const s = tuner.station,
        song = tuner.song,
        there = this.state.music && this.state.music[this.state.music.length - 1].k === 'now';
      const what = (picture, name, about, label, act, on) =>
        h(
          'button',
          { class: 'l-what' + (on ? ' on' : ''), 'aria-label': label, 'aria-pressed': String(on), onClick: act },
          picture,
          h('span', null, h('b', null, name), h('span', null, about || '\u00a0')),
        );
      return h(
        'section',
        { class: 'l-deck' + (now ? '' : ' l-deck-radio'), 'aria-label': 'Player', key: 'deck' },
        now
          ? what(
              cover(now, 160),
              now.Name,
              singers(now),
              'Open the queue',
              () => (there ? this.back() : this.goMusic({ k: 'now' })),
              !!there,
            )
          : what(
              song && song.Picture
                ? cover({ Id: song.Picture, ImageTags: { Primary: true } }, 160)
                : h('span', { class: 'l-cover' }, icon('radio', 30)),
              s.Name,
              song ? joined([song.Name, song.Artist]) : s.About,
              'Open the Radio Player',
              () => this.goRadio(),
              !!this.state.radio,
            ),
        h(
          'div',
          { class: 'l-buttons' },
          now
            ? musicButtons(!phone && mode !== 'basic')
            : [
                h(
                  'button',
                  {
                    key: 'stop',
                    class: 'round second hv l-main',
                    'aria-label': 'Stop the radio',
                    title: 'Stop',
                    onClick: () => tuner.stop(),
                  },
                  icon('stop', 28),
                ),
                h(
                  'button',
                  {
                    key: 'skip',
                    class: 'round second hv',
                    'aria-label': 'Skip this song',
                    title: 'Skip',
                    disabled: !s.Key,
                    onClick: () => tuner.skip(),
                  },
                  icon('next', 24),
                ),
              ],
        ),
        !phone && now && h(Along, { key: 'along' }),
        !phone &&
          (now
            ? h(Loud, { value: music.volume, max: 100, onInput: (e) => (music.volume = Number(e.target.value)) })
            : h(Loud, { value: tuner.volume, max: VOLUME, onInput: (e) => (tuner.volume = Number(e.target.value)) })),
        !phone &&
          now &&
          h(
            'button',
            { class: 'round second hv', 'aria-label': 'Stop the music', title: 'Stop', onClick: () => music.stop() },
            icon('stop', 24),
          ),
      );
    }
  },
);
