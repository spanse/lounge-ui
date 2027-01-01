// The whole interface: what is shown now, and the page around it. App is one class in several files: this one has its state
// and draws it, and each 16-app-*.js adds the methods for one part of it with extend.
const extend = (type, part) => {
  for (const [name, method] of Object.entries(Object.getOwnPropertyDescriptors(part.prototype))) {
    if (name === 'constructor') continue;
    if (Object.prototype.hasOwnProperty.call(type.prototype, name)) throw new Error('App has two methods with the name ' + name + '.');
    Object.defineProperty(type.prototype, name, method);
  }
};
class App extends Component {
  constructor(props) {
    super(props);
    const was = saved.read(props.userId);
    const dress = { ...USUAL, ...look.settings, ...fitting({ ...was, themes: was.subjects }) };
    this.state = {
      theme: look.id,
      looks: was.looks && typeof was.looks === 'object' ? was.looks : {},
      wardrobe: null,
      changing: null,
      folk: null, // whose settings an administrator can change
      guest: null, // who that is now, if it is someone else
      fading: false,
      data: null,
      error: null,
      admin: false,
      kind: 'all',
      genre: null,
      picks: Array.isArray(was.picks) ? was.picks : [],
      filters: {}, // the choices of each group of the filter
      ages: null, // how old one has to be for each age rating
      sieving: false, // on a phone: whether the filter is open, behind the options
      only: null,
      busy: false,
      q: '',
      sort: sortOf(was.sort) && !sortOf(was.sort).same ? was.sort : 'A to Z',
      flip: !!was.flip,
      info: Array.isArray(was.info) ? was.info.filter((n) => INFO.includes(n)) : INFO,
      find: null,
      people: null,
      episodes: null,
      sel: null,
      open: null,
      episode: null, // the one to open on the page of its series
      shown: PAGE,
      curator: false,
      guide: false, // whether the TV channels are open
      radio: false, // whether the Radio Player is open
      music: null, // while the music is open: its pages, the last one on top
      played: 0, // changes with the music that plays, so that the page and the menu follow it
      airs: was.airs && typeof was.airs === 'object' ? was.airs : {}, // how the albums, artists and songs are sorted
      tunes: null, // the music that a search found
      band: was.band === 'web' ? 'web' : 'own', // which of its two pages is showing
      onAir: '', // what the radio does, so that the page and the menu follow it
      prefs: asked(),
      undone: null, // the changes to a theme that were just taken back
      uneased: null, // what Accessible Defaults has just replaced
      colours: DEFAULT,
      toast: null,
      stamp: 0,
      high: this.tall(),
      wide: innerWidth,
      phone: handheld(),
      links: [], // what the server adds to the menu
      groups: 'None', // what this account may do with groups that watch together
      far: 0, // changes with what plays on another device
      near: 0, // changes with the group that this device is in
      menu: false, // on a phone: whether the menu is open
      seek: false, // on a phone: whether the search box is open
      scene: null,
      scenic: false, // whether that is a picture of the theme's
      plain: !tank,
      watching: false,
      // A phone has a small screen, a battery and perhaps a slow connection, so it starts with the smaller videos.
      detail: DETAIL.some(([k]) => k === was.detail) ? was.detail : DETAIL[touched() ? 1 : 0][0],
      player: ['Web', 'Native'].find((k) => k === was.player), // none: as the administrator has it
      ...dress,
      ...habits(was),
    };
    sounds.level = this.state.sound;
    sounds.speech = this.state.speech;
    clips.on = this.state.clips;
    settle(this.state.motion);
    trim(this.state.posters);
    ownPlayer.mine = this.state.player;
    ownPlayer.look();
    if (tank) tank.detail = this.state.detail;
    this.daily = new Daily(this, was.skips);
    this.curating = {};
    this.zapping = {}; // where the program guide was left
    this.dialling = { own: {}, web: {} }; // the same for the two pages of the radio
    this.tunes = new Map(); // the pages of music that were read
    this.dropped = []; // what was deleted here
    this.readings = 0; // how often the library was read again, and the last of those that is shown
    this.newest = 0;
    this.guide = createRef();
    this.dial = createRef();
    this.motionless = !tank; // known before the state is
    this.search = createRef();
    this.row = createRef();
    this.slider = createRef();
    this.count = createRef();
    this.letters = createRef();
    this.pane = createRef();
    this.onPass = this.onPass.bind(this);
    this.onSpin = (e) => {
      if (this.row.current) this.row.current.wheel(e);
    };
    this.onResize = () => {
      const phone = handheld();
      // The keyboard of a phone makes the window lower while something is typed. The page stays as it is behind it.
      if (phone && innerWidth === this.state.wide && innerHeight < this.state.high && document.activeElement.tagName === 'INPUT') return;
      if (phone !== this.state.phone && closeMenu) closeMenu();
      this.setState((s) => ({ high: this.tall(), wide: innerWidth, phone, menu: phone && s.menu, seek: phone && s.seek }));
    };
    this.onTwice = this.onTwice.bind(this);
    this.onKey = this.onKey.bind(this);
    this.onMouse = this.onMouse.bind(this);
    this.onPop = this.onPop.bind(this);
    this.menuBox = createRef();
    this.mainBox = createRef();
    this.wings = createRef();
    this.tops = {};
    this.appeared();
    this.way = 1;
    this.onPress = (e) => {
      document.documentElement.classList.remove('lounge-keys');
      this.stirred = this.used = Date.now();
      this.pressed = { x: e.clientX, y: e.clientY };
      if (!this.visible() || clips.skip) return;
      if (this.state.watching) {
        if (!e.target.closest('.placard')) {
          this.returned = true;
          this.watch(false);
          e.preventDefault();
          e.stopPropagation();
        } else return;
      }
      if (live() && this.lively()) {
        tank.startle(e.clientX, e.clientY);
        froth.pop(e.clientX, e.clientY, look.parts[this.exhibit()].colours.accent);
      }
    };
    // The press that brings the page back must not also press whatever was underneath it.
    this.onClickAway = (e) => {
      if (this.returned) {
        this.returned = false;
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      // A card in the carousel has sounds of its own.
      if (!e.detail) this.pressed = null;
      if (this.visible() && !clips.skip && e.target.closest && e.target.closest('#lounge button,#lounge a') && !e.target.closest('.slide'))
        sounds.tap();
    };
    this.onTouch = () => {
      this.stirred = this.used = Date.now();
    };
    this.onStir = (e) => {
      this.stirred = this.used = Date.now();
      if (live()) tank.pointer(e.clientX, e.clientY);
      if (this.state.watching && Date.now() - this.since > 900) this.watch(false);
    };
  }
  componentDidMount() {
    // Before anything else that listens to the mouse, so that a click it leaves out reaches nothing.
    PRESSES.forEach((name) => addEventListener(name, this.onTwice, true));
    addEventListener('resize', this.onResize);
    addEventListener('keydown', this.onKey, true);
    addEventListener('mouseup', this.onMouse, true);
    addEventListener('popstate', this.onPop, true);
    addEventListener('mousedown', this.onPress, true);
    addEventListener('click', this.onClickAway, true);
    addEventListener('mousemove', this.onStir, { passive: true });
    addEventListener('wheel', this.onStir, { passive: true });
    addEventListener('touchmove', this.onTouch, { passive: true });
    moves.mount(this.wings.current);
    this.stirred = this.used = Date.now(); // used: the last input. stirred also counts what keeps the page from fading.
    // After a few minutes without input, the page fades and only the background is shown.
    this.idleTimer = setInterval(() => {
      if (!this.visible() || !live() || this.state.back === 'art') {
        this.stirred = Date.now();
        return;
      }
      this.daily.turn();
      if (this.state.watching) {
        if (this.state.back !== 'daily' && Date.now() - this.since > 45000) this.tour(1);
      } else if (Date.now() - this.stirred > 240000 && !touched() && !this.state.busy && !this.state.prefs) this.watch(true);
    }, 2000);
    this.showExhibit(true);
    this.part = this.exhibit();
    clips.prepare(this.state.detail === 'Low');
    this.gauge();
    this.daily.ask();
    this.load();
    this.readLinks();
    remote.wake(this.state.mode !== 'advanced');
    this.measure();
    this.connected();
  }
  componentWillUnmount() {
    this.gone = true;
    tuner.stop();
    music.stop();
    PRESSES.forEach((name) => removeEventListener(name, this.onTwice, true));
    removeEventListener('resize', this.onResize);
    removeEventListener('keydown', this.onKey, true);
    removeEventListener('mouseup', this.onMouse, true);
    removeEventListener('popstate', this.onPop, true);
    removeEventListener('mousedown', this.onPress, true);
    removeEventListener('click', this.onClickAway, true);
    removeEventListener('mousemove', this.onStir);
    removeEventListener('wheel', this.onStir);
    removeEventListener('touchmove', this.onTouch);
    clearInterval(this.idleTimer);
    clearTimeout(this.arrivalTimer);
    this.daily.stop();
    clearTimeout(this.toastTimer);
    clearTimeout(this.playTimer);
    clearTimeout(this.tintTimer);
    clearTimeout(this.peopleTimer);
    clearTimeout(this.hollowTimer);
    clearTimeout(this.heardTimer);
    clearTimeout(this.connectedTimer);
    clearTimeout(remote.timer);
    if (this.deaf) this.deaf();
  }
  componentDidCatch(error) {
    this.props.options.fail(error);
  }
  componentDidUpdate(_, prev, copy) {
    const s = this.state;
    this.measure();
    // The page was drawn with the title that the row last stood still at. The slider belongs where the row is now, or is held.
    const row = this.row.current;
    if (row && this.slider.current) this.point(this.sliding ? Math.round(row.goal) : row.near());
    this.turn(prev, copy);
    // Another page was opened before the titles that were chosen had come in: they are there when it is left again.
    if (s.soon && !this.shifting) this.setState((x) => (x.soon ? { ...x.soon.to, sel: x.open ? x.sel : x.soon.to.sel, soon: null } : null));
    this.leaf();
    if (KEPT.some((k) => prev[k] !== s[k])) this.keep(prev);
    // Only an own change of mode counts, not those of someone else whose settings are looked at.
    if (prev.mode === 'advanced' && s.mode !== prev.mode && !s.guest && !prev.guest) this.letGo();
    // Leaving the settings also leaves the other person.
    if (s.guest && !s.prefs && !s.changing) this.become(null);
    if (prev.q !== s.q) {
      clearTimeout(this.peopleTimer);
      if (s.q.trim()) {
        this.peopleTimer = setTimeout(() => {
          this.lookFurther();
          this.lookForMusic();
        }, 250);
      }
    }
    if (s.prefs && (!prev.prefs || !s.wardrobe) && !this.browsing) {
      this.browsing = true;
      this.browse().then(() => {
        this.browsing = false;
      });
    }
    // The bar of the player takes room from the pages.
    if (!s.phone && s.high !== this.tall()) this.setState({ high: this.tall() });
    if (prev.busy && !s.busy) moves.light(!this.lively());
    const part = this.exhibit();
    if (part !== this.part) {
      this.part = part;
      if (this.visible() && prev.data && !s.open && !s.watching) clips.change();
    }
    this.hollow();
    const t = this.current();
    this.showExhibit();
    this.lurk();
    // Lists and grids have small text over the background, so it is dimmed for them.
    const shade = s.back === 'daily' ? 0.7 : (s.back === 'film' && (this.footage() || {}).shade) || 0;
    if (tank)
      tank.dim(
        s.back === 'art' || s.watching || !s.data
          ? 0
          : Math.max(shade, s.open ? 0.25 : s.curator || s.guide || s.radio || s.music || s.prefs ? 0.3 : s.view === 'Flow' ? 0 : 0.55),
      );
    // Another kind of page closes the menu of a phone. Filtering keeps it open, so several filters can be chosen.
    if (s.menu && prev.menu && this.page(prev)[0] !== this.page(s)[0]) this.setState({ menu: false });
    if (s.open !== prev.open) this.dive(s.open && s.data.titles.get(s.open));
    if (t && t.id !== this.tinting) {
      // Wait until the carousel rests, so the background never changes in the middle of a move.
      this.tinting = t.id;
      clearTimeout(this.tintTimer);
      this.tintTimer = setTimeout(() => this.tint(t), s.scene || !s.plain ? 260 : 0);
    }
  }
  say(text, error) {
    if (error) {
      console.error('Lounge: ' + text, error);
      sounds.say('error');
    }
    clearTimeout(this.toastTimer);
    this.setState({ toast: text });
    this.toastTimer = setTimeout(() => this.setState({ toast: null }), 5000);
  }
  body() {
    const s = bare(this.state);
    if (s.prefs) return this.prefs();
    if (s.error)
      return h(
        'div',
        { class: 'msg' },
        s.error,
        h(
          'div',
          { class: 'acts' },
          h('button', { class: 'play', onClick: () => this.load() }, 'Try again'),
          h('button', { class: 'second hv', onClick: this.props.options.standard }, 'Use standard Jellyfin'),
        ),
      );
    if (!s.data)
      return h(
        'div',
        { class: 'gate' },
        h('div', { class: 'ghost', role: 'status', 'aria-label': 'Loading your library' }, this.ghosts(s.view)),
      );
    const list = this.list(),
      found = this.finding(list),
      open = s.open && s.data.titles.get(s.open),
      userId = this.props.userId;
    const name = this.heading(),
      stands = list.findIndex((x) => x.id === s.sel);
    if (stands >= 0) this.stood = { id: s.sel, at: stands };
    if (open)
      return [
        this.bar(list, found, name),
        h(Title, {
          key: 'title',
          t: open,
          phone: s.phone,
          basic: s.mode === 'basic',
          advanced: s.mode === 'advanced',
          stamp: s.stamp,
          titles: s.data.titles,
          userId,
          at: s.episode && s.episode.SeriesId === open.id ? s.episode : null,
          onOpen: (id) => this.setState({ open: id, episode: null }),
          onError: (m, e) => this.say(m, e),
          say: (m) => this.say(m),
          genre: s.genre,
          admin: s.admin,
          curate: s.curate,
          downloads: s.downloads,
          whither: this.whither(),
          onDevice: (device) => this.goThere(device, true),
          inSet: s.only && s.only.set && !s.only.set.playlist && s.only.set,
          onChanged: () => this.recount(open),
          onLoved: (e) => this.love(open, e),
          onPerson: (p) => this.openPerson(p, open),
          onGenre: (genre) => this.filter({ kind: 'all', picks: [], filters: {}, genre, q: '' }),
          onLists: () => this.refresh(),
          onLeaveSet: (t) => this.filter({ only: { ...s.only, ids: s.only.ids.filter((id) => id !== t.id) } }),
          onGone: (t) => {
            this.drop(t.id);
            this.filter({}, true);
            this.setState({ open: null });
            this.say(t.t + ' was deleted.');
          },
          onPlay: (item) => this.start(async () => item),
          onPlayTitle: (picked) => this.playTitle(open, picked),
          onRate: (v) => this.rate(open, v),
          onSave: () => this.mark(open, 'saved', (on) => api().updateFavoriteStatus(userId, open.id, on)),
          onWatched: () =>
            this.mark(open, 'watched', (on) => (on ? api().markPlayed(userId, open.id, new Date()) : api().markUnplayed(userId, open.id))),
        }),
      ];
    if (s.curator)
      return h(Curator, {
        was: this.curating,
        titles: s.data.titles,
        onOpen: (id) => this.setState({ open: id }),
        say: (m, e) => this.say(m, e),
      });
    if (s.guide) return this.channels();
    if (s.radio) return this.radioPage();
    if (s.music) return this.musicPage();
    if (this.inPlaylist(s)) return [this.bar(list, found, name), this.playlist(s)];
    const t = list.find((x) => x.id === s.sel) || list[0];
    const lettered = this.lettered(list);
    const nothing = s.q.trim()
        ? 'No films or series match.'
        : this.sifting(s)
          ? 'Nothing here matches the filter.'
          : {
              resume: 'Nothing to continue. Start something and it will wait for you here.',
              saved: 'No favourites yet. Open a title and choose the heart.',
            }[s.kind] || 'Nothing here yet.',
      others = s.q.trim() ? [] : elsewhere(s.data);
    return [
      this.bar(list, found, name),
      found === 'people'
        ? this.people()
        : found === 'episodes'
          ? this.episodes()
          : found === 'music'
            ? this.musicFound()
            : !list.length
              ? h(
                  'div',
                  { class: 'msg', key: 'none' },
                  others.length ? 'No films or series here. These open in Jellyfin.' : nothing,
                  s.q.trim() &&
                    h(
                      'div',
                      { class: 'acts' },
                      h(
                        'button',
                        { class: 'second hv', onClick: () => go('#/search?query=' + encodeURIComponent(s.q.trim())) },
                        'Search in Jellyfin',
                      ),
                    ),
                  this.sifting(s) &&
                    h(
                      'div',
                      { class: 'acts' },
                      h('button', { class: 'second hv', onClick: () => this.narrow({ filters: {} }) }, 'Show all'),
                    ),
                  others.length > 0 &&
                    h(
                      'div',
                      { class: 'acts' },
                      others.map((v) => h('button', { key: v.Id, class: 'second hv', onClick: () => go(this.route(v)) }, v.Name)),
                    ),
                )
              : // Typing a search keeps the page in place; the pictures fade in one by one instead.
                h(
                  Gate,
                  {
                    key: 'gate',
                    id: s.q
                      ? 'search' + s.view
                      : [s.view, s.kind, s.genre, s.picks, JSON.stringify(s.filters), s.only && s.only.name].join('|'),
                    urls: this.first(list, t),
                    now: this.landing,
                    onShow: (real) => this.arrive(real),
                    ghost: this.ghosts(s.view),
                  },
                  s.view === 'Flow'
                    ? this.flow(list, t)
                    : s.view === 'Bookshelf'
                      ? this.shelf(list, t)
                      : this.scroll(list, s.view === 'Grid'),
                ),
      lettered &&
        h(Letters, { key: 'letters', ref: this.letters, list, flip: s.flip, at: () => this.here(), onJump: (at) => this.jump(at) }),
    ];
  }
  render(_, s) {
    const name = s.watching ? s.on : this.exhibit(),
      sign = s.watching,
      shown = s.watching && s.back === 'film' && this.footage(s.on),
      day = this.daily.item(),
      // Without hardware acceleration, a still picture of the theme takes the place of a moving background, or the artwork of the title
      // with its colours.
      still = s.plain && s.back === 'film' && s.scenic,
      behind = s.plain && s.back !== 'none' && !still ? 'art' : s.back,
      tone = (s.back === 'daily' && s.tone) || s.colours,
      air = (size, least, more) => (ROOM - s.clutter) * 8 * Math.max(0, Math.min(1, (size - least) / more)) + 'px';
    return h(
      'div',
      {
        class:
          'app ' +
          look.classes +
          (s.phone ? ' l-phone' + (s.wide > s.high ? ' l-flat' : this.space() < 500 ? ' l-short' : '') : '') +
          (touched() ? ' l-touch' : '') +
          ' back-' +
          behind +
          (still ? ' l-still' : '') +
          (still && !s.watching && (s.open || s.curator || s.guide || s.radio || s.music || s.prefs || s.view !== 'Flow')
            ? ' l-dimmed'
            : '') +
          (s.busy ? ' busy' : '') +
          (this.lively() ? '' : ' calm') +
          (s.watching ? ' watching' : '') +
          (s.fading ? ' l-fading' : '') +
          (this.decked() ? ' l-decked' : ''),
        'data-part': name,
        style: {
          ...look.vars,
          ...colouring(name, behind),
          '--dk': tone.dk,
          '--glow': tone.hi,
          '--air': air(s.wide, 1000, 700),
          '--tall': air(s.high, 760, 300),
        },
        onWheel: jumpy ? glide : null,
      },
      // In a list of its own, so that changing it leaves the page beside it where it is. A page that is moved in the document
      // loses how far it was scrolled.
      [
        s.back === 'none'
          ? h('div', { key: 'flat', class: 'scene flat' })
          : s.plain
            ? h(Scene, { key: 'scene', canvas: s.scene })
            : h(Tank, {
                key: 'tank',
                onLost: () => {
                  this.motionless = true;
                  this.setState({ plain: true }, () => {
                    this.tinting = this.filmOn = null;
                    this.film();
                    this.forceUpdate();
                  });
                },
              }),
      ],
      s.phone && this.handBar(),
      this.side(),
      s.phone && this.handTabs(),
      this.deck(),
      h(
        'main',
        {
          ref: this.mainBox,
          class:
            'main' +
            (s.data && !s.open && !s.curator && !s.guide && !s.radio && !s.music && !s.prefs && this.lettered(this.list())
              ? ' lettered' + (s.view === 'Flow' ? '' : ' barred')
              : '') +
            (s.phone && !s.open && this.shared() ? ' l-sought' : ''),
        },
        this.body(),
      ),
      // The key keeps this one element for good: the copies of pages that are leaving are put in it.
      h('div', { key: 'wings', class: 'wings', ref: this.wings }),
      s.toast && h('div', { class: 'note', role: 'status' }, s.toast),
      s.asking && this.confirm(),
      sign &&
        h(
          'div',
          { class: 'placard', key: s.on },
          s.back !== 'daily' && mark(s.on, 64),
          h(
            'div',
            null,
            h('h2', null, s.back === 'daily' ? 'Picture of the day' : words(shown && shown.credit.title) || look.name),
            s.back === 'daily'
              ? day && [h('p', { key: 't' }, day.Title), this.daily.credit(day)]
              : shown && shown.credit.detail && h('p', { class: 'latin' }, words(shown.credit.detail)),
            shown && h('p', null, credited(shown)),
            h('p', null, 'Click anywhere to go back'),
          ),
          h('button', { class: 'round hv', 'aria-label': 'Previous', onClick: () => this.another(-1) }, icon('left', 26)),
          h('button', { class: 'round hv', 'aria-label': 'Next', onClick: () => this.another(1) }, icon('right', 26)),
        ),
    );
  }
}

// An error that nothing catches would leave Preact unable to draw anything again, so no button would respond. This
// catches it and recovers. If errors keep coming, Jellyfin's own pages are shown.
class Guard extends Component {
  componentDidCatch(error) {
    const now = performance.now();
    this.errors = (this.errors || []).filter((t) => now - t < 10000).concat(now);
    if (this.errors.length > 5) {
      this.props.options.fail(error);
      return;
    }
    console.error('Lounge carried on after an error.', error);
    this.setState({ again: now });
  }
  render({ app, ...rest }) {
    return h(App, { ...rest, ref: app });
  }
}
