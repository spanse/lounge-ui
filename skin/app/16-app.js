// The whole interface: what is shown now, the side menu, the bar at the top, the views and the settings.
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
      only: null,
      busy: false,
      q: '',
      sort: sortOf(was.sort) && !sortOf(was.sort).same ? was.sort : 'A to Z',
      flip: !!was.flip,
      info: Array.isArray(was.info) ? was.info.filter((n) => INFO.includes(n)) : INFO,
      find: null,
      people: null,
      sel: null,
      open: null,
      shown: PAGE,
      curator: false,
      prefs: asked(),
      colours: DEFAULT,
      toast: null,
      stamp: 0,
      high: innerHeight,
      wide: innerWidth,
      phone: handheld(),
      menu: false, // on a phone: whether the menu is open
      seek: false, // on a phone: whether the search box is open
      scene: null,
      plain: !tank,
      watching: null,
      // A phone has a small screen, a battery and perhaps a slow connection, so it starts with the smaller videos.
      detail: DETAIL.some(([k]) => k === was.detail) ? was.detail : DETAIL[touched() ? 1 : 0][0],
      ...dress,
    };
    sounds.level = this.state.sound;
    sounds.speech = this.state.speech;
    clips.on = this.state.clips;
    settle(this.state.motion);
    trim(this.state.posters);
    if (tank) tank.detail = this.state.detail;
    this.state.skips = was.skips && was.skips.day === today() ? was.skips : { day: today(), n: 0 };
    this.state.day = null;
    this.curating = {};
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
      this.setState((s) => ({ high: innerHeight, wide: innerWidth, phone, menu: phone && s.menu, seek: phone && s.seek }));
    };
    this.onKey = this.onKey.bind(this);
    this.onMouse = this.onMouse.bind(this);
    this.onPop = this.onPop.bind(this);
    this.menuBox = createRef();
    this.mainBox = createRef();
    this.wings = createRef();
    this.tops = {};
    this.came = performance.now(); // when Lounge last came into view
    this.way = 1;
    this.onPress = (e) => {
      document.documentElement.classList.remove('lounge-keys');
      this.stirred = Date.now();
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
      this.stirred = Date.now();
    };
    this.onStir = (e) => {
      this.stirred = Date.now();
      if (live()) tank.pointer(e.clientX, e.clientY);
      if (this.state.watching === 'idle' && Date.now() - this.since > 900) this.watch(false);
    };
  }
  componentDidMount() {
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
    this.stirred = Date.now();
    // After a few minutes without input, the page fades and only the background is shown.
    this.idleTimer = setInterval(() => {
      if (!this.visible() || !live() || this.state.back === 'art') {
        this.stirred = Date.now();
        return;
      }
      if (this.state.back === 'daily' && this.state.skips.day !== today()) this.pickDay({ skips: { day: today(), n: 0 } });
      if (this.state.watching) {
        if (this.state.back !== 'daily' && Date.now() - this.since > 45000) this.tour(1);
      } else if (Date.now() - this.stirred > 240000 && !touched() && !this.state.busy && !this.state.prefs) this.watch('idle');
    }, 2000);
    this.showExhibit(true);
    this.part = this.exhibit();
    clips.prepare(this.state.detail === 'Low');
    this.gauge();
    this.daily();
    this.load();
    this.measure();
  }
  componentWillUnmount() {
    this.gone = true;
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
    clearTimeout(this.dayTimer);
    clearTimeout(this.toastTimer);
    clearTimeout(this.playTimer);
    clearTimeout(this.tintTimer);
    clearTimeout(this.peopleTimer);
    clearTimeout(this.hollowTimer);
  }
  componentDidCatch(error) {
    this.props.options.fail(error);
  }
  componentDidUpdate(_, prev, copy) {
    const s = this.state;
    this.measure();
    this.turn(prev, copy);
    this.leaf();
    if (KEPT.some((k) => prev[k] !== s[k])) this.keep(prev);
    // Leaving the settings also leaves the other person.
    if (s.guest && !s.prefs && !s.changing) this.become(null);
    if (prev.q !== s.q) {
      clearTimeout(this.peopleTimer);
      if (s.q.trim()) this.peopleTimer = setTimeout(() => this.lookForPeople(), 250);
    }
    if (s.prefs && (!prev.prefs || !s.wardrobe) && !this.browsing) {
      this.browsing = true;
      this.browse().then(() => {
        this.browsing = false;
      });
    }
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
          : Math.max(shade, s.open ? 0.25 : s.curator || s.prefs ? 0.3 : s.view === 'Flow' ? 0 : 0.55),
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

  /* ------------------------------------------------- from page to page */
  lively() {
    return !calm;
  }
  // Which page a state shows. Typing in the search box, sorting and choosing libraries stay on the same page.
  page(s) {
    if (s.prefs) return ['prefs'];
    if (s.open) return ['title', s.open];
    if (s.curator) return ['curator'];
    return ['list', [s.kind, s.genre, s.only && s.only.name, s.view].join('|')];
  }
  // How far down the menu a part of the library is. Collections and people opened from a list come after everything.
  depth(s) {
    return s.only
      ? 1000
      : s.genre
        ? 100 + s.genre.toLowerCase().charCodeAt(0) + s.genre.toLowerCase().charCodeAt(1) / 200
        : Object.keys(PARTS).indexOf(s.kind);
  }
  // Before the page changes, keep a copy of it.
  getSnapshotBeforeUpdate(_, prev) {
    const s = this.state,
      was = this.page(prev),
      now = this.page(s),
      main = this.mainBox.current;
    if (was.join() === now.join())
      return now[0] === 'list' && (prev.sort !== s.sort || prev.flip !== s.flip) && main && this.visible() && this.lively()
        ? { places: moves.places(main) }
        : null;
    // Worked out here because a list says it has arrived before the page as a whole has changed.
    const lists = was[0] === 'list' && now[0] === 'list';
    this.way = lists && this.depth(s) < this.depth(prev) ? -1 : 1;
    this.dealt = !lists;
    if (was[0] === 'list' && this.pane.current) this.tops[was[1]] = { top: this.pane.current.scrollTop, shown: prev.shown };
    if (!main || !this.visible() || prev.watching || s.watching || (!prev.data && !prev.prefs) || !this.lively()) return { was, now };
    return { was, now, ...moves.copy(main, now[0] === 'title' && now[1]) };
  }
  turn(prev, copy) {
    if (!copy) return;
    if (copy.places) {
      moves.sort(this.mainBox.current, copy.places);
      return;
    }
    const s = this.state,
      { was, now } = copy,
      main = this.mainBox.current,
      to = now[0],
      from = was[0],
      deeper = to !== 'list' && (from === 'list' || to === 'title');
    // A list that is gone back to is where it was left.
    const at = to === 'list' && (from !== 'list' || this.leaving) && this.tops[now[1]],
      put = () => {
        if (this.pane.current) this.pane.current.scrollTop = at.top;
      };
    this.leaving = false;
    if (at && at.top) {
      if (at.shown > s.shown) this.setState({ shown: at.shown }, put);
      else put();
    }
    if (this.visible() && prev.data && !clips.skip)
      sounds.say(from === 'list' && to === 'list' ? (this.way > 0 ? 'down' : 'up') : deeper ? 'open' : 'back');
    if (!copy.page) return;
    // The new page is already there. If its movement fails, it is shown without one.
    try {
      if (from === 'list' && to === 'list') moves.turn(copy, main, this.way);
      else if (to === 'title') moves.open(copy, main);
      else if (from === 'title' && to === 'list') moves.shut(copy, main, was[1]);
      else moves.slide(copy, main, deeper ? 1 : -1);
    } catch (e) {
      console.warn('Lounge could not move between two pages.', e);
      copy.page.remove();
    }
  }
  // A search or a choice that finds nothing has a sound of its own, once the typing has stopped.
  hollow() {
    const s = this.state,
      list = s.data && !s.open && !s.prefs && !s.curator && this.list(s),
      now = list && !list.length && this.finding(list) !== 'people' ? [s.q.trim(), s.kind, s.genre].join('|') : null;
    if (now === this.hollowed) return;
    this.hollowed = now;
    clearTimeout(this.hollowTimer);
    if (now)
      this.hollowTimer = setTimeout(() => {
        if (this.visible() && !clips.skip) sounds.say('nothing');
      }, 900);
  }
  // A list has its pictures and is on the page.
  arrive(real) {
    // Coming back to a list, it is simply there: only the poster that was opened moves.
    if (this.dealt) {
      this.dealt = false;
      return;
    }
    if (this.lively() && this.visible()) moves.deal(real, this.way);
  }

  /* ------------------------------------------------------------ the theme */
  // Which part of the library is showing, by the name the theme has for it.
  exhibit() {
    const s = this.state;
    return s.curator ? 'curator' : s.only && s.only.set ? 'collections' : PARTS[s.kind] || 'everything';
  }
  // The theme's video or picture for a part of the library, if it has one.
  footage(name = this.exhibit()) {
    return look.parts[name].film;
  }
  // The list of themes is read each time the settings are opened, so one that was just added is there.
  async browse() {
    try {
      const [wardrobe, folk] = await Promise.all([get('Lounge/Themes'), this.state.admin ? this.lookUpFolk() : null]);
      if (!this.gone) this.setState({ wardrobe, folk });
    } catch (e) {
      console.warn('Lounge could not list the themes.', e);
      if (!this.gone) this.setState({ wardrobe: { Themes: [] } });
    }
  }
  /* ------------------------------------------------------ whose settings */
  // Every account that sees Lounge, by name.
  async lookUpFolk() {
    try {
      const [{ UserIds }, all] = await Promise.all([get('Lounge/Settings'), api().getUsers()]),
        plain = (id) => id.replace(/-/g, '').toLowerCase(),
        ids = UserIds.map(plain);
      return all
        .filter((u) => ids.includes(plain(u.Id)))
        .map((u) => ({ id: u.Id, name: u.Name }))
        .sort((a, b) => a.name.localeCompare(b.name));
    } catch (e) {
      console.warn('Lounge could not list the accounts.', e);
      return null;
    }
  }
  // Saves changes on this device, and on the server for the settings that belong to the account.
  keep(prev) {
    const s = this.state,
      { userId } = this.props,
      own = s.guest ? KEPT.filter((k) => !SHARED.includes(k)) : KEPT;
    saved.write(userId, { ...saved.read(userId), ...own.reduce((all, k) => ({ ...all, [k === 'themes' ? 'subjects' : k]: s[k] }), {}) });
    // Settings just read from the server are not sent back.
    if (this.reading) return;
    const changed = SHARED.filter((k) => prev[k] !== s[k]);
    if (!changed.length) return;
    if (s.guest) this.give();
    else account.put(userId, packed(s, changed));
  }
  // Saves everything that an administrator sees for someone else, not only what was changed. Otherwise that
  // person's own device would fill in the rest from its local copy.
  give() {
    const { guest } = this.state;
    account.put(guest.id, packed(this.state), (e) => this.say('Could not save this for ' + guest.name + '.', e));
    if (guest.fresh) this.setState({ guest: { ...guest, fresh: false } });
  }
  // An administrator opens someone else's settings. Lounge looks the way it does for that person until the settings are left.
  // who: null for the administrator again.
  async become(who) {
    if (this.state.changing) return;
    this.setState({ changing: 'person' });
    account.flush();
    let kept = saved.read(this.props.userId);
    if (who)
      try {
        await account.sending;
        const { Settings } = await get('Lounge/Settings/' + who.id);
        kept = local(Settings || {});
        who = { ...who, fresh: !kept.theme }; // no theme has been set for them on the server yet
      } catch (e) {
        if (!this.gone) this.setState({ changing: null });
        this.say('Could not open the settings of ' + who.name + '.', e);
        return;
      }
    if (this.gone) return;
    await this.dress(kept.theme || account.first, kept, { guest: who });
  }
  // On return, picks up any changes an administrator has made in the meantime.
  async catchUp() {
    const { userId } = this.props;
    if (this.state.guest || this.state.changing) return;
    try {
      await account.flush();
      const now = await get('Lounge/Settings/' + userId);
      if (this.gone || now.Stamp === account.stamp || !now.Settings || account.waiting || this.state.guest) return;
      account.take(userId, now);
      const kept = saved.read(userId);
      if (
        JSON.stringify(packed({ ...USUAL, ...fitting({ ...kept, themes: kept.subjects }), theme: kept.theme })) !==
        JSON.stringify(packed({ ...fitting(this.state), theme: this.state.theme }))
      )
        this.dress(kept.theme || account.first, kept, {});
    } catch (e) {
      console.warn('Lounge could not check for changed settings.', e);
    }
  }
  // Changes to another theme: the page fades, everything changes at once, and it fades back while the background blends over.
  // kept and more: used when switching to another account's settings: all of its choices, and any other state to change.
  async dress(id, kept, more) {
    if (this.state.changing && !(more && this.state.changing === 'person')) return;
    this.setState({ changing: kept ? 'person' : id });
    let next = null;
    for (const name of kept ? [id, account.first, 'default'] : [id])
      try {
        next = next || (await fetchTheme(name));
      } catch (e) {
        if (kept) console.warn('Lounge could not open the theme "' + name + '".', e);
        else this.say('This theme cannot be used. ' + e.message, e);
      }
    if (this.gone) return;
    // The settings still apply when no theme can be fetched.
    if (kept && !next) next = look;
    if (!next) {
      this.setState({ changing: null });
      return;
    }
    if (this.lively()) {
      this.setState({ fading: true });
      await new Promise((r) => setTimeout(r, 260));
      if (this.gone) return;
    }
    const s = this.state,
      // The view and similar choices carry over from theme to theme, unless the theme sets them.
      themed = ['back', 'themes', 'sound', 'clips', 'speech', ...Object.keys(look.settings)],
      looks = kept ? kept.looks || {} : { ...s.looks, [s.theme]: themed.reduce((all, k) => ({ ...all, [k]: s[k] }), {}) },
      { back, themes, sound, clips: shown, speech } = USUAL,
      now = kept
        ? { ...USUAL, ...next.settings, ...fitting({ ...kept, themes: kept.subjects }) }
        : { ...fitting(s), back, themes, sound, clips: shown, speech, ...next.settings, ...fitting(looks[id] || {}) };
    wear(next);
    sounds.level = now.sound;
    sounds.speech = now.speech;
    clips.on = now.clips;
    settle(now.motion);
    clips.prepare();
    trim(now.posters);
    this.filmOn = this.dayOn = null;
    this.reading = !!kept;
    this.setState({ ...now, theme: next === look ? id : next.id, looks, changing: null, ...more }, () => {
      this.reading = false;
      this.film(this.exhibit());
      this.daily();
      const t = this.current();
      if (t) this.tint(t);
      sounds.say('open');
      // The new look is laid out once while nothing can be seen of it.
      requestAnimationFrame(() => requestAnimationFrame(() => this.setState({ fading: false })));
    });
  }
  showExhibit(first) {
    if (!tank || this.state.watching) return;
    const name = this.exhibit();
    if (name === this.shownExhibit) return;
    this.shownExhibit = name;
    tank.exhibit(name, first);
    this.film(name);
  }
  // Changes what is behind the page.
  setBack(back) {
    if (back === this.state.back) return;
    this.filmOn = null;
    this.dayOn = null;
    this.setState({ back }, () => {
      this.film();
      this.daily();
      const t = this.current();
      if (t) this.tint(t);
    });
  }
  // Asks the browser whether it can play the footage without dropping pictures. If not, the smaller video takes its place.
  async gauge() {
    try {
      const video = { contentType: 'video/webm; codecs="vp09.00.42.08"', width: 1920, height: 1080, bitrate: 5000000, framerate: 60 },
        can = await navigator.mediaCapabilities.decodingInfo({ type: 'file', video });
      if (!can.supported || can.smooth) return;
    } catch (e) {
      return;
    }
    smooth = false;
    clips.prepare(true);
    if (this.gone || this.state.detail !== 'Automatic') return;
    this.filmOn = null;
    this.film();
  }
  setDetail(detail) {
    const was = this.state.detail;
    if (detail === was) return;
    if (tank) tank.detail = detail;
    clips.prepare(detail === 'Low' || (detail === 'Automatic' && !smooth));
    this.setState({ detail }, () => {
      if (detail !== 'Low' && was !== 'Low') return;
      this.filmOn = null;
      this.film();
    });
  }
  // Puts the theme's video or picture for this part of the library behind the page.
  async film(name = tank.name) {
    if (tank && this.state.back !== 'film') tank.tame(1);
    if (!tank || this.state.back !== 'film' || this.state.plain) return;
    const f = this.footage(name) || 'none';
    if (f === this.filmOn) return;
    this.filmOn = f;
    tank.tame(1);
    if (f === 'none') {
      tank.backing(null);
      return;
    }
    const lost = () => {
      if (this.filmOn !== f) return;
      this.filmOn = this.shownExhibit = null;
      console.warn('Lounge could not show ' + (f.video || f.picture) + '.');
    };
    if (!f.video) {
      const img = await picture(f.picture);
      if (this.gone || this.filmOn !== f || this.state.back !== 'film') return;
      if (!img) {
        lost();
        return;
      }
      const still = this.still(img);
      tank.tame(look.standard ? calmed(still) : 1);
      tank.backing(still, true);
      return;
    }
    const small = this.state.detail === 'Low' || (this.state.detail === 'Automatic' && !smooth);
    const reel = this.reel(small ? f.small : f.video);
    reel.addEventListener('error', () => {
      if (reel.getAttribute('src')) lost();
    });
    reel.addEventListener(
      'loadeddata',
      () => {
        if (this.filmOn === f) tank.tame(look.standard ? calmed(reel) : 1);
      },
      { once: true },
    );
    tank.backing(reel);
  }
  // A picture as the tank takes it, no larger than a screen needs.
  still(img) {
    const c = document.createElement('canvas');
    c.width = Math.min(2560, img.naturalWidth);
    c.height = Math.round((c.width * img.naturalHeight) / img.naturalWidth);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c;
  }
  /* ---------------------------------------------------------- its settings */
  prefs() {
    const s = this.state,
      { day, themes } = s,
      item = day && day.Item,
      film = this.footage(),
      said = !day ? 'Loading' : day.Error ? day.Error : !day.Ready ? 'Getting a new one' : null;
    const backs = BACKS.map((k) => [k, backName(k)]);
    const options = (label, list, now, onPick, off) =>
      h(
        'div',
        { class: 'seg' + (off ? ' off' : ''), role: 'group', 'aria-label': label },
        list.map(([k, name]) =>
          h(
            'button',
            { key: k, class: now === k ? 'on' : '', disabled: off, 'aria-pressed': String(now === k), onClick: () => onPick(k) },
            name,
          ),
        ),
      );
    const theme = (key, name, on, act) =>
      h('button', { key, class: 'hv' + (on ? ' on' : ''), 'aria-pressed': String(on), onClick: act }, name);
    const onOff = (label, now, onPick, off) =>
      options(
        label,
        [
          [true, 'On'],
          [false, 'Off'],
        ],
        now,
        onPick,
        off,
      );
    const brings = [
      look.clips.intro && 'One while Lounge starts.',
      look.clips.play && 'One when something is played.',
      look.clips.change && 'One on the way to another category.',
    ].filter(Boolean);
    const { guest, folk } = s;
    return [
      !s.phone && h('header', { class: 'bar', key: 'bar' }, h('h1', null, guest ? 'Settings for ' + guest.name : 'Lounge settings')),
      h(
        'div',
        { class: 'scroll tuning', key: 'tuning' },
        h(
          'div',
          { class: 'list glass' },
          s.admin &&
            folk &&
            folk.length > 1 &&
            h(
              'section',
              { key: 'whose' },
              h('h2', null, 'Whose settings'),
              h(
                'div',
                { class: 'themes l-folk', role: 'group', 'aria-label': 'Whose settings' },
                [{ id: null, name: 'Mine' }].concat(folk.filter((u) => u.id !== this.props.userId)).map((u) =>
                  h(
                    'button',
                    {
                      key: u.id || 'mine',
                      class: 'hv' + ((guest ? guest.id : null) === u.id ? ' on' : ''),
                      'aria-pressed': String((guest ? guest.id : null) === u.id),
                      disabled: !!s.changing,
                      onClick: () => (guest ? guest.id : null) !== u.id && this.become(u.id ? u : null),
                    },
                    u.name,
                  ),
                ),
              ),
              h(
                'p',
                null,
                guest && guest.fresh
                  ? 'Nothing is set for ' + guest.name + ' yet. Press a theme to set it, even the one already marked.'
                  : guest
                    ? 'Everything below is saved for ' +
                      guest.name +
                      ', who sees it the next time Lounge opens there. Your own settings come back when you leave this page.'
                    : 'Choose a person to set their theme and options.',
              ),
            ),
          h('section', { key: 'looks', class: 'l-looks' }, h('h2', null, 'Theme'), this.wardrobe()),
          h(
            'section',
            null,
            h('h2', null, 'Background'),
            s.plain
              ? [
                  h('p', { key: 'plain' }, 'This device cannot show moving backgrounds.'),
                  options(
                    'Background',
                    backs.filter(([k]) => k === 'art' || k === 'none'),
                    s.back === 'none' ? 'none' : 'art',
                    (k) => this.setBack(k),
                  ),
                ]
              : [
                  options('Background', backs, s.back, (k) => this.setBack(k)),
                  s.back === 'film' &&
                    h(
                      'p',
                      { key: 'film' },
                      film
                        ? this.credit(film, true) + 'Each part of the library has its own.'
                        : 'Slowly moving light. Each part of the library has its own colours.',
                    ),
                  s.back === 'art' && h('p', { key: 'art' }, 'The background changes with the title you choose.'),
                  s.back === 'none' && h('p', { key: 'none' }, 'A plain colour gradient. Each part of the library has its own colour.'),
                  s.back !== 'art' &&
                    s.back !== 'none' &&
                    h('button', { key: 'only', class: 'hv plain', onClick: () => this.watch('asked') }, 'Show only the background'),
                ],
          ),
          !s.plain &&
            s.back === 'daily' &&
            h(
              'section',
              { key: 'day', class: 'day' },
              h('h2', null, 'Picture of the day'),
              day &&
                day.Themes &&
                h(
                  'div',
                  { class: 'themes', role: 'group', 'aria-label': 'Themes' },
                  theme('all', 'All', !themes.length, () => this.pickDay({ themes: [], skips: { day: today(), n: 0 } })),
                  day.Themes.map((t) => theme(t.Key, t.Name, themes.includes(t.Key), () => this.pickTheme(t.Key))),
                ),
              item && h('p', null, item.Title),
              item && this.dayCredit(item),
              said && h('p', { role: 'status' }, said),
              h(
                'button',
                { class: 'hv plain', disabled: !day || (!day.Ready && !day.Error), onClick: () => this.skipDay(1) },
                'Show another',
              ),
              day &&
                s.admin &&
                (day.KeyRefused || !day.HasKey) &&
                h(
                  'p',
                  null,
                  day.KeyRefused ? 'Pexels did not accept the key. ' : 'Videos need a free Pexels key. ',
                  h('button', { class: 'link', onClick: () => go('#/configurationpage?name=Lounge') }, 'Open the plugin page'),
                ),
            ),
          h(
            'section',
            null,
            h('h2', null, 'Clutter'),
            h(
              'div',
              { class: 'l-range' },
              h('span', null, 'Less'),
              h('input', {
                type: 'range',
                'aria-label': 'Clutter',
                min: 0,
                max: ROOM,
                step: 1,
                value: s.clutter,
                onInput: (e) => this.setState({ clutter: +e.target.value }),
              }),
              h('span', null, 'More'),
            ),
            h(
              'p',
              null,
              'Less leaves more empty space and shows fewer titles at once. On the Bookshelf, the cases also lean to the side. Text and buttons keep their size.',
            ),
          ),
          h(
            'section',
            null,
            h('h2', null, 'Performance'),
            h('p', null, 'Background detail'),
            options(
              'Background detail',
              DETAIL.map(([k]) => [k, k]),
              s.detail,
              (detail) => this.setDetail(detail),
              s.plain || s.back === 'none' || !!guest,
            ),
            h(
              'p',
              null,
              guest
                ? 'Set on each computer by itself.'
                : s.back === 'none'
                  ? 'There is no background to lighten.'
                  : DETAIL.find(([k]) => k === s.detail)[1],
            ),
            h('p', null, 'Posters in Flow'),
            options(
              'Posters in Flow',
              [
                ['Full', 'Full'],
                ['Simple', 'Simple'],
              ],
              s.posters,
              (posters) => {
                trim(posters);
                this.setState({ posters });
              },
            ),
            h('p', null, 'Simple leaves out the shaped edges, the shine and the floating.'),
          ),
          h(
            'section',
            null,
            h('h2', null, 'Sounds'),
            options(
              'Sounds',
              sounds.names.map((n) => [n, n]),
              s.sound,
              (sound) => {
                sounds.level = sound;
                this.setState({ sound });
                if (sound !== 'Off') sounds.say('open');
              },
            ),
            look.speaks && h('p', { key: 'lines' }, 'Voice lines'),
            look.speaks &&
              onOff(
                'Voice lines',
                s.speech,
                (speech) => {
                  sounds.speech = speech;
                  this.setState({ speech });
                },
                s.sound === 'Off',
              ),
          ),
          h(
            'section',
            null,
            h('h2', null, 'Animations'),
            options(
              'Animations',
              [
                ['Full', 'Full'],
                ['Reduced', 'Reduced'],
              ],
              s.motion,
              (motion) => {
                settle(motion);
                clips.prepare();
                this.setState({ motion });
              },
            ),
            brings.length > 0 && h('p', { key: 'clips' }, 'Clips from the theme'),
            brings.length > 0 &&
              onOff(
                'Clips from the theme',
                s.clips,
                (on) => {
                  clips.on = on;
                  clips.prepare();
                  this.setState({ clips: on });
                },
                !this.lively(),
              ),
            brings.length > 0 &&
              h(
                'p',
                { key: 'which' },
                this.lively()
                  ? brings.join(' ') + (touched() ? ' A tap skips a clip.' : ' A click or a key skips a clip.')
                  : 'Reduced animations leaves them out.',
              ),
            look.clips.intro &&
              h(
                'button',
                { key: 'intro', class: 'hv plain', disabled: !s.clips || !this.lively(), onClick: () => clips.intro() },
                'Show the intro',
              ),
          ),
        ),
      ),
    ];
  }
  // Who made a video or picture of the theme.
  credit(film, name) {
    const { title, place, by, licence } = film.credit,
      made = [by, licence].filter(Boolean).join(', ');
    const says = [name && title, place, made && (film.video ? 'Video: ' : 'Picture: ') + made].filter((v) => typeof v === 'string' && v);
    return says.length ? says.join('. ') + '. ' : '';
  }
  // The themes to choose from. Each button shows the theme's own picture, or its colours.
  wardrobe() {
    const s = this.state,
      all = s.wardrobe && s.wardrobe.Themes;
    const own = all && all.some((t) => t.Own);
    return [
      h(
        'div',
        { class: 'l-themes', key: 'themes', role: 'group', 'aria-label': 'Theme' },
        !all
          ? several(2, (i) => pulse('l-card', i))
          : all.map((t) => {
              const on = s.theme === t.Id,
                bad = !t.Theme,
                its = tailor(t.Id, t.Version, t.Theme);
              return h(
                'button',
                {
                  key: t.Id,
                  class: 'l-card' + (on ? ' on' : '') + (s.changing === t.Id ? ' busy' : ''),
                  disabled: bad || !!s.changing,
                  'aria-pressed': String(on),
                  // Pressed again after its files have changed, a theme is read anew.
                  onClick: () => {
                    if (!on || t.Version !== look.version) this.dress(t.Id);
                    else if (s.guest) this.give();
                  },
                },
                h(
                  'span',
                  { class: 'l-shot', style: { background: its.vars['--floor'] } },
                  its.preview
                    ? h('img', { src: its.preview, alt: '', draggable: false })
                    : PLACES.map((p) => h('i', { key: p, style: { background: its.parts[p].colours.button } })),
                ),
                h('span', { class: 'l-called' }, seal(its.type), h('b', null, its.name), on && icon('check', 20)),
              );
            }),
      ),
      all &&
        all
          .filter((t) => s.theme === t.Id)
          .map((t) => tailor(t.Id, t.Version, t.Theme))
          .filter((its) => its.about)
          .map((its) => h('p', { key: 'about' }, its.about + (own && its.author ? ' By ' + its.author + '.' : ''))),
      all &&
        h(
          'p',
          { key: 'types', class: 'l-types' },
          h('span', null, seal('standard'), 'Standard: checked by Lounge'),
          h('span', null, seal('non-standard'), 'Non-standard: has its own styling, not checked'),
        ),
      all &&
        s.admin &&
        all
          .filter((t) => t.Problems.length)
          .map((t) =>
            h(
              'div',
              { key: 'bad' + t.Id },
              h('p', null, 'The theme ' + t.Id + ' has something to correct:'),
              h(
                'ul',
                null,
                t.Problems.map((line) => h('li', { key: line }, line)),
              ),
            ),
          ),
      h('p', { key: 'keeps' }, 'A theme sets some of the choices below. What you change is kept for that theme.'),
    ];
  }
  dayCredit(item) {
    return h(
      'p',
      { class: 'by' },
      item.By === item.Source ? null : item.By + ', ',
      item.LicenceUrl ? web(item.Licence, item.LicenceUrl) : item.Licence,
      ', ',
      web(item.Source, item.Page),
    );
  }
  // Today's picture or video. The server fetches it, which can take a minute the first time each day.
  async daily() {
    clearTimeout(this.dayTimer);
    if (this.state.back !== 'daily' || this.state.plain || !tank) return;
    const asked = (this.dayAsked = {});
    let day = null;
    try {
      day = await get('Lounge/Daily', { themes: this.state.themes.join(','), skip: this.state.skips.n });
    } catch (e) {
      console.warn('Lounge could not ask for the picture of the day.', e);
    }
    if (this.gone || this.dayAsked !== asked || this.state.back !== 'daily') return;
    if (!day) {
      this.setState({ day: { ...this.state.day, Error: 'The server did not answer.' } });
      this.dayTimer = setTimeout(() => this.daily(), 60000);
      return;
    }
    this.setState({ day });
    if (!day.Ready) this.dayTimer = setTimeout(() => this.daily(), day.Error ? 600000 : 3000);
    const item = day.Item;
    if (!item || item.File === this.dayOn) return;
    this.dayOn = item.File;
    const at = (name) => api().getUrl('Lounge/Daily/' + name);
    const [img, tone] = await Promise.all([item.Video ? null : picture(at(item.File)), palette('day-' + item.File, at(item.Still))]);
    if (this.gone || this.dayOn !== item.File || this.state.back !== 'daily') return;
    if (item.Video) tank.backing(this.reel(at(item.File)));
    else if (img) tank.backing(this.still(img), true);
    this.setState({ tone });
  }
  pickDay(change) {
    this.setState(change, () => this.daily());
  }
  skipDay(n) {
    this.since = Date.now();
    this.pickDay({ skips: { day: today(), n: Math.max(0, Math.min(50, this.state.skips.n + n)) } });
  }
  pickTheme(key) {
    const { themes } = this.state;
    this.pickDay({ themes: themes.includes(key) ? themes.filter((k) => k !== key) : [...themes, key], skips: { day: today(), n: 0 } });
  }
  reel(src) {
    const v = document.createElement('video');
    v.muted = v.loop = v.playsInline = true;
    v.crossOrigin = 'anonymous';
    v.preload = 'auto';
    v.src = src;
    return v;
  }
  // The glow behind the selected menu row moves from one row to the next.
  lurk() {
    const box = this.menuBox.current,
      glow = box && box.querySelector('.lurk');
    if (!glow) return;
    const row = box.querySelector('.row.on'),
      key = row ? row.offsetTop + ':' + row.offsetHeight : '';
    if (key === this.lurkAt) return;
    const from = this.lurkAt;
    this.lurkAt = key;
    glow.style.opacity = row ? 1 : 0;
    if (!row) return;
    glow.style.height = row.offsetHeight + 'px';
    glow.style.transform = 'translateY(' + row.offsetTop + 'px)';
    glow.firstChild.style.animation = 'none';
    if (from) {
      void glow.offsetWidth;
      glow.firstChild.style.animation = '';
    }
  }
  // Opening a title shows its artwork in the background.
  async dive(t) {
    if (!tank) return;
    const turn = (this.diving = {});
    if (!t) {
      tank.art(null);
      return;
    }
    const img = t.backdrop ? await picture(image(t.id, 'Backdrop/0', t.backdrop, { maxWidth: 1920 })) : null;
    if (this.diving !== turn || this.gone) return;
    tank.art(img);
  }
  // Shows the background on its own. how: 'asked' or 'idle', or false to return.
  watch(how) {
    this.since = Date.now();
    this.stirred = Date.now();
    if (closeMenu) closeMenu();
    if (!how) this.shownExhibit = null;
    this.setState({ watching: how || null, on: tank.name });
  }
  tour(n) {
    const all = PLACES,
      next = all[(all.indexOf(tank.name) + n + all.length) % all.length];
    this.since = Date.now();
    tank.exhibit(next);
    this.film(next);
    this.setState({ on: next });
  }

  async load() {
    const { userId } = this.props;
    this.setState({ error: null });
    try {
      const [data, me] = await Promise.all([loadLibrary(userId), api().getCurrentUser()]);
      await loadProgress(userId, data.titles);
      if (this.gone) return;
      const waiting = Array.from(data.titles.values()).some((t) => t.order !== null);
      const can = me.Policy || {};
      // Libraries can be removed between visits, so drop filters that no longer exist.
      const picks = this.state.picks.filter((id) => data.libs.some((l) => l.Id === id));
      this.setState({ data, admin: !!can.IsAdministrator, curate: !!(can.IsAdministrator || can.EnableCollectionManagement) }, () =>
        this.filter({ picks, kind: waiting ? 'resume' : 'all' }),
      );
      this.loadSets(data);
      this.countEpisodes(data);
    } catch (e) {
      console.error('Lounge could not load the library.', e);
      if (this.gone) return;
      if (clips.skip) clips.skip();
      sounds.say('error');
      this.setState({ error: 'Could not reach your library.' });
    }
  }
  async countEpisodes(data) {
    try {
      await loadEpisodes(this.props.userId, data.titles);
      if (!this.gone && this.state.data === data) this.touch();
    } catch (e) {
      console.warn('Lounge could not add up the episodes.', e);
    }
  }
  async loadSets(data) {
    const todo = Array.from(data.sets.values());
    const work = async () => {
      while (todo.length && !this.gone) {
        const set = todo.shift();
        await loadSet(this.props.userId, data, set).catch(() => {
          set.count = null;
        });
      }
    };
    await Promise.all([work(), work(), work()]);
    if (!this.gone && this.state.data === data && data.sets.size) this.touch();
  }
  touch() {
    this.setState((s) => ({ marks: (s.marks || 0) + 1 }));
  }
  // Called when Lounge comes back into view, usually after watching something.
  async refresh() {
    const { data } = this.state;
    if (!data) {
      if (this.state.error) this.load();
      return;
    }
    try {
      const fresh = await loadLibrary(this.props.userId);
      await loadProgress(this.props.userId, fresh.titles);
      if (this.gone) return;
      // Keep what is still being counted from the last time, so nothing flickers.
      for (const [id, t] of fresh.titles) {
        const old = this.state.data.titles.get(id);
        if (old) {
          t.eps = old.eps;
          if (!t.film) t.seen = old.seen;
        }
      }
      for (const [id, t] of fresh.sets) {
        const old = this.state.data.sets.get(id);
        if (old && old.members) {
          t.members = old.members.filter((m) => fresh.titles.has(m));
          t.count = t.members.length;
          t.collage = old.collage;
        }
      }
      this.setState(
        (s) => ({ data: fresh, stamp: s.stamp + 1, open: s.open && fresh.titles.has(s.open) ? s.open : null }),
        () => this.filter({}, true),
      );
      this.loadSets(fresh);
      this.countEpisodes(fresh);
    } catch (e) {
      console.warn('Lounge could not refresh.', e);
    }
  }

  // After marking something as watched: only that title and what is next up can have changed.
  async recount(t) {
    const { userId } = this.props,
      { data } = this.state;
    try {
      const [item] = await Promise.all([
        get('Items/' + t.id, { userId }),
        loadProgress(userId, data.titles),
        t.film ? null : loadEpisodes(userId, data.titles, t.id),
      ]);
      if (this.gone || this.state.data !== data) return;
      const u = item.UserData || {};
      t.watched = !!u.Played;
      if (t.film || !u.LastPlayedDate) t.seen = u.LastPlayedDate;
      this.setState(
        (s) => ({ stamp: s.stamp + 1 }),
        () => this.filter({}, true),
      );
    } catch (e) {
      console.warn('Lounge could not refresh that title.', e);
    }
  }

  inKind(t, kind) {
    return (
      kind === 'all' ||
      (kind === 'resume' ? t.order !== null : kind === 'film' ? t.film : kind === 'series' ? !t.film : kind === 'saved' ? t.saved : false)
    );
  }
  inPicks(t, picks) {
    return !picks.length || picks.some((id) => t.libs.has(id));
  }
  list(s = this.state) {
    if (!s.data) return [];
    const same = this.cache;
    if (same && ['data', 'stamp', 'kind', 'genre', 'picks', 'only', 'q', 'sort', 'flip', 'marks'].every((k) => same.was[k] === s[k]))
      return same.list;
    const words = s.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const sets = Array.from(s.data.sets.values()),
      from = words.length
        ? sets.concat(Array.from(s.data.titles.values()))
        : s.only
          ? s.only.ids.map((id) => s.data.titles.get(id)).filter(Boolean)
          : s.kind === 'sets'
            ? sets
            : Array.from(s.data.titles.values());
    const list = from.filter((t) => {
      if (words.length) {
        const text = (t.t + ' ' + t.genres.join(' ') + ' ' + (t.y || '')).toLowerCase();
        return words.every((w) => text.includes(w));
      }
      return t.set || s.only || (this.inKind(t, s.kind) && this.inPicks(t, s.picks) && (!s.genre || t.genres.includes(s.genre)));
    });
    // Continue watching and collections keep the server's order.
    if (words.length || !s.only) list.sort(s.kind === 'resume' && !words.length ? (a, b) => a.order - b.order : sorter(s.sort, s.flip));
    this.cache = { was: s, list };
    return list;
  }
  // Change what is listed and keep a title from the new list selected.
  filter(change, stay) {
    if (!stay) this.jumped = null;
    this.setState((s) => {
      const next = {
          ...s,
          curator: stay ? s.curator : false,
          prefs: stay ? s.prefs : false,
          only: stay ? s.only : null,
          ...change,
          open: stay ? s.open : null,
          shown: stay ? s.shown : PAGE,
          find: change.q === '' ? null : s.find,
          ...(change.find ? { find: change.find } : {}),
        },
        l = this.list(next);
      if (l.length && !l.some((t) => t.id === next.sel)) next.sel = l[next.kind === 'resume' ? 0 : Math.min(3, l.length - 1)].id;
      return next;
    });
  }
  current() {
    const s = this.state;
    if (!s.data) return null;
    return s.data.titles.get(s.open || s.sel) || s.data.sets.get(s.sel) || null;
  }
  async tint(title) {
    const t = title.collage && title.collage[0] && !title.poster ? title.collage[0] : title;
    if (this.state.back === 'none') {
      const colours = await palette(t.id, posterUrl(t, 90));
      if (!this.gone && this.tinting === title.id) this.setState({ colours });
      return;
    }
    if (!this.state.plain) {
      const colours = await palette(t.id, posterUrl(t, 90));
      if (this.gone || this.tinting !== title.id) return;
      if (this.state.back === 'art') {
        const art = await picture(t.backdrop ? image(t.id, 'Backdrop/0', t.backdrop, { maxWidth: 1280 }) : posterUrl(t, 675));
        if (this.gone || this.tinting !== title.id || this.state.back !== 'art') return;
        tank.backing(paint(art, colours.dk, true));
      }
      tank.glow(
        numbers(colours.hi),
        this.state.back === 'art' ? 0 : this.state.open ? 0.25 : this.state.back === 'film' ? 0.15 : this.state.back === 'daily' ? 0 : 0.4,
        [(this.edge() + (this.state.wide - this.edge()) / 2) / this.state.wide, 0.62],
      );
      this.setState({ colours });
      return;
    }
    const [colours, art] = await Promise.all([
      palette(t.id, posterUrl(t, 90)),
      picture(t.backdrop ? image(t.id, 'Backdrop/0', t.backdrop, { maxWidth: 480 }) : posterUrl(t, 480)),
    ]);
    if (!this.gone && this.tinting === title.id) this.setState({ colours, scene: paint(art, colours.dk) });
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
  async start(getItem) {
    if (this.starting) return;
    this.starting = true;
    this.setState({ busy: true });
    const t = this.current(),
      el = document.activeElement,
      r = !this.pressed && el && el.getBoundingClientRect();
    if (clips.spare.play && clips.spare.play.tune) sounds.hold();
    else sounds.say('play');
    if (this.lively())
      moves.dark(
        ...(this.pressed
          ? [this.pressed.x, this.pressed.y]
          : r && r.width < innerWidth / 2
            ? [r.left + r.width / 2, r.top + r.height / 2]
            : [innerWidth / 2, innerHeight / 2]),
        t && t.t,
      );
    try {
      const [item] = await Promise.all([getItem(), clips.play()]);
      await play(item);
      clearTimeout(this.playTimer);
      // If the app never picked the command up, hand over to Jellyfin's own page for it.
      this.playTimer = setTimeout(() => {
        const showing = document.documentElement.classList.contains('lounge-on');
        this.setState({ busy: false });
        if (showing) go('#/details?id=' + item.id + '&serverId=' + api().serverId());
      }, 8000);
    } catch (e) {
      this.setState({ busy: false });
      this.say('Could not start playback. ' + (e.message || ''), e);
    } finally {
      this.starting = false;
    }
  }
  playTitle(t, picked) {
    this.start(async () => ({ ...(await whatToPlay(t, this.props.userId)), ...picked }));
  }
  openCard(id) {
    const set = this.state.data.sets.get(id);
    if (set) this.openSet(set);
    else this.setState({ sel: id, open: id });
  }
  async openSet(set) {
    try {
      if (!set.members) await loadSet(this.props.userId, this.state.data, set);
      this.filter({
        kind: 'sets',
        genre: null,
        q: '',
        only: { name: set.t, ids: set.members, set, back: { kind: 'sets', sel: set.id } },
      });
    } catch (e) {
      this.say('Could not open that collection.', e);
    }
  }
  async openPerson(p, from) {
    try {
      const l = (
        await get('Items', {
          userId: this.props.userId,
          Recursive: true,
          PersonIds: p.Id,
          IncludeItemTypes: 'Movie,Series,Episode',
          CollapseBoxSetItems: false,
          EnableImages: false,
          EnableUserData: false,
          EnableTotalRecordCount: false,
        })
      ).Items;
      // Guest parts are listed on the episode, so show the series it belongs to.
      const { kind, genre, only, q, find, sel } = this.state,
        ids = Array.from(new Set(l.map((i) => i.SeriesId || i.Id)));
      this.filter({
        kind,
        genre,
        q: '',
        only: {
          name: p.Name,
          ids,
          back: from ? { kind, genre, only, sel: from.id, open: from.id } : { kind, genre, only, q, find, sel },
        },
      });
    } catch (e) {
      this.say('Could not look that person up.', e);
    }
  }
  async lookForPeople() {
    const q = this.state.q.trim();
    try {
      const l = (await get('Persons', { userId: this.props.userId, searchTerm: q, Limit: 60, EnableTotalRecordCount: false })).Items;
      if (!this.gone && this.state.q.trim() === q) this.setState({ people: { q, list: l } });
    } catch (e) {
      console.warn('Lounge could not search for people.', e);
    }
  }
  // Shows people when People is selected, or when there are no matching titles.
  finding(list) {
    const s = this.state;
    return s.q.trim() && (s.find || (!list.length && s.people && s.people.list.length ? 'people' : 'titles'));
  }
  sortBy(name) {
    const to = sortOf(name).same || name;
    this.jumped = null;
    this.setState((s) => ({
      sort: to,
      flip: s.sort === to ? !s.flip : false,
      shown: PAGE,
    }));
    if (this.pane.current) this.pane.current.scrollTop = 0;
  }
  // The letters only apply when the list is sorted by name.
  lettered(list) {
    const s = this.state;
    return s.sort === 'A to Z' && s.kind !== 'resume' && !s.only && !s.q.trim() && list.length > 20;
  }
  here() {
    const s = this.state,
      box = this.pane.current;
    if (s.view === 'Flow' || s.view === 'Bookshelf') return this.row.current ? this.row.current.near() : 0;
    if (!box) return 0;
    // Just after a jump it is the title jumped to, which may sit partway along the top row.
    if (this.jumped && Math.abs(this.jumped.top - box.scrollTop) < 2) return this.jumped.at;
    // Otherwise the first one not scrolled past.
    const l = box.querySelectorAll('.tile,.line'),
      top = box.getBoundingClientRect().top + 30 + this.heads();
    let a = 0,
      b = l.length - 1;
    while (a < b) {
      const m = (a + b) >> 1;
      if (l[m].getBoundingClientRect().bottom > top) b = m;
      else a = m + 1;
    }
    return a;
  }
  // The names over the list's columns stay at the top while it scrolls, and cover this much of it.
  heads() {
    const el = this.pane.current && this.pane.current.querySelector('.l-heads');
    return el ? el.offsetHeight : 0;
  }
  jump(at) {
    if (at < 0) return;
    if (this.state.view === 'Flow' || this.state.view === 'Bookshelf') {
      this.row.current.go(at);
      return;
    }
    this.setState(
      (s) => ({ shown: Math.max(s.shown, at + PAGE) }),
      () => {
        const box = this.pane.current,
          el = box.querySelectorAll('.tile,.line')[at];
        box.scrollTop += el.getBoundingClientRect().top - box.getBoundingClientRect().top - 14 - this.heads();
        this.jumped = { at, top: box.scrollTop };
        if (this.letters.current) this.letters.current.mark(at);
      },
    );
  }
  async rate(t, mine) {
    const was = t.mine;
    t.mine = mine;
    this.touch();
    try {
      await (mine
        ? send('POST', 'UserItems/' + t.id + '/UserData', { userId: this.props.userId }, { Rating: mine })
        : send('DELETE', 'UserItems/' + t.id + '/Rating', { userId: this.props.userId }));
    } catch (e) {
      t.mine = was;
      this.touch();
      this.say('Could not save your rating.', e);
    }
  }
  leave() {
    const { open, ...back } = this.state.only.back;
    this.leaving = true;
    this.filter({ genre: null, ...back });
    if (open) this.setState({ open });
  }
  async mark(t, key, call) {
    const was = t[key];
    t[key] = !was;
    this.touch();
    if (!was) sounds.say(key === 'saved' ? 'favourite' : 'watched');
    try {
      await call(!was);
      if (key === 'watched') this.recount(t);
    } catch (e) {
      t[key] = was;
      this.touch();
      this.say('Could not save that change.', e);
    }
  }
  step(n) {
    if (this.row.current) this.row.current.nudge(n);
  }
  // While the row spins only the slider follows. The rest of the page waits until it slows down.
  onPass(at) {
    if (this.passed !== undefined && this.passed !== at) sounds.step();
    this.passed = at;
    const bar = this.slider.current;
    if (bar && !this.sliding) bar.value = at;
    if (this.count.current && !this.sliding) this.count.current.firstChild.data = at + 1;
    if (this.letters.current) this.letters.current.mark(at);
  }

  /* In a browser, its Back button does what Lounge's own does. While there is something to go back from, there is one more
     entry in the history, which Back uses up. Jellyfin's router never hears of it. */
  deep() {
    const s = this.state;
    return !!(s.menu || s.seek || s.asking || s.prefs || s.open || s.curator || s.q || s.only);
  }
  leaf() {
    if (window.jmpInfo || !this.visible() || this.unmarking) return;
    const marked = !!(history.state && history.state.lounge),
      deep = this.deep();
    if (deep && !marked) history.pushState({ ...history.state, lounge: true }, '', location.href);
    else if (!deep && marked) {
      this.unmarking = true;
      history.back();
    }
  }
  onPop(e) {
    const marked = !!(e.state && e.state.lounge),
      mine = this.unmarking;
    this.unmarking = false;
    if (window.jmpInfo || !this.visible() || !/^#\/home/.test(location.hash)) return;
    // The step that brought the page here is not a step back, even when it opens the settings straight away.
    if (performance.now() - this.came < 400) {
      this.leaf();
      return;
    }
    if (!mine && marked === this.deep()) return;
    e.stopImmediatePropagation();
    // Something may have been opened again in the meantime, and Forward leads to an entry with nothing behind it any more.
    if (mine || marked || !this.back()) this.leaf();
  }
  visible() {
    return document.documentElement.classList.contains('lounge-on') && !document.querySelector('.dialogContainer .opened, .dialog.opened');
  }
  onKey(e) {
    if (!this.visible() || clips.skip || e.altKey || e.metaKey) return;
    // Focus rings show while the keyboard is in use, not after a mouse click.
    document.documentElement.classList.add('lounge-keys');
    this.stirred = Date.now();
    if (this.state.watching) {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
        this[this.state.back === 'daily' ? 'skipDay' : 'tour'](e.key === 'ArrowLeft' ? -1 : 1);
      else if (!e.ctrlKey && e.key !== 'Shift') this.watch(false);
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    // While something is starting to play, the page stays as it is.
    if (this.state.busy && !e.ctrlKey) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (this.state.asking) {
      if (/^(Escape|Backspace|BrowserBack)$/.test(e.key)) {
        this.setState({ asking: false });
        e.preventDefault();
      }
      if (e.key !== 'Tab') e.stopPropagation();
      return;
    }
    const s = this.state,
      typing = e.target.tagName === 'INPUT' && e.target.type !== 'range';
    if (e.ctrlKey && e.key.toLowerCase() === 'f') {
      this.search.current.focus();
      this.search.current.select();
      e.preventDefault();
    } else if (e.ctrlKey) return;
    else if (e.key === 'Escape' || (e.key === 'Backspace' && !typing) || e.key === 'BrowserBack') {
      if (!this.back()) {
        if (typing) e.target.blur();
        else return;
      }
      e.preventDefault();
    } else if (
      !typing &&
      !s.open &&
      !s.curator &&
      !s.prefs &&
      (s.view === 'Flow' || (s.view === 'Bookshelf' && !e.target.closest('.menu,.bar'))) &&
      e.target.type !== 'range' &&
      (s.view === 'Flow' ? /^(ArrowLeft|ArrowRight|PageUp|PageDown|Home|End)$/ : /^(Arrow.*|PageUp|PageDown|Home|End)$/).test(e.key)
    ) {
      if (/^Arrow(Up|Down)$/.test(e.key)) {
        if (this.row.current) this.row.current.line(e.key === 'ArrowUp' ? -1 : 1);
      } else this.step({ ArrowLeft: -1, ArrowRight: 1, PageUp: -8, PageDown: 8, Home: -1e6, End: 1e6 }[e.key]);
      e.preventDefault();
    } else if (!typing && e.target.type !== 'range' && !/^(Enter| |Tab|Arrow.*)$/.test(e.key)) return;
    // Keep Jellyfin's own shortcuts from also acting on the hidden page.
    e.stopPropagation();
  }
  onMouse(e) {
    if (e.button === 3 && this.visible() && (this.state.busy || this.back())) {
      e.preventDefault();
      e.stopPropagation();
    }
  }
  // Leaves whatever is on top. Returns false when there is nothing to leave.
  back() {
    const s = this.state;
    if (s.asking) this.setState({ asking: false });
    else if (closeMenu) closeMenu();
    else if (s.menu) this.setState({ menu: false });
    else if (s.seek) this.unseek();
    else if (s.prefs) this.setState({ prefs: false });
    else if (s.open) this.setState({ open: null });
    else if (s.curator) this.setState({ curator: false });
    else if (s.q) this.filter({ q: '' });
    else if (s.only) this.leave();
    else return false;
    return true;
  }

  /* ------------------------------------------------------------ on a phone */
  // What a desktop has in the menu and in the bar is, on a phone: Back, the name of the page, Search and Options at the top,
  // the parts of the library that are used most along the bottom, and the whole menu behind the last button there.
  edge() {
    return this.state.phone ? 0 : MENU;
  }
  // The room between the bar at the top and the buttons at the bottom. It is measured, as phones have edges of their own.
  space() {
    const { high, wide, q } = this.state;
    // During a search, Titles and People are above everything else.
    return (this.room ? this.room.high : high - (wide > high ? 56 : 128)) - (q.trim() ? 56 : 0);
  }
  measure() {
    const box = this.mainBox.current,
      was = this.room;
    if (!this.state.phone || !box) this.room = null;
    else if (!was || was.high !== box.clientHeight || was.wide !== box.clientWidth) {
      this.room = { high: box.clientHeight, wide: box.clientWidth };
      this.forceUpdate();
    }
  }
  unseek() {
    this.setState({ seek: false });
    if (this.state.q) this.filter({ q: '' });
  }
  handBar() {
    const s = this.state,
      list = this.list(),
      found = s.data && this.finding(list),
      listed = !!s.data && !s.open && !s.prefs && !s.curator,
      deep = !!(s.prefs || s.open || s.curator || s.q || s.only || s.seek || s.menu),
      ordered = (s.kind !== 'resume' && !s.only) || s.q.trim();
    const name = s.menu
      ? 'Menu'
      : s.prefs
        ? s.guest
          ? s.guest.name
          : 'Lounge settings'
        : s.open
          ? ''
          : s.curator
            ? 'Curator'
            : this.heading();
    return h(
      'header',
      { class: 'l-top-bar' },
      h(
        'button',
        { class: 'l-back' + (deep ? ' on' : ''), disabled: !deep, 'aria-label': 'Back', onClick: () => this.back() },
        icon('left', 28),
      ),
      s.seek && !s.open && !s.menu
        ? h(
            'label',
            { class: 'find' },
            icon('search', 20),
            h('input', {
              id: 'lounge-search',
              ref: (el) => {
                this.search.current = el;
                if (el && !this.sought) el.focus();
                this.sought = !!el;
              },
              type: 'text',
              enterkeyhint: 'search',
              'aria-label': 'Search',
              placeholder: 'Titles and people',
              value: s.q,
              autocomplete: 'off',
              spellcheck: false,
              onInput: (e) => this.filter({ q: e.target.value }),
              onKeyDown: (e) => e.key === 'Enter' && e.target.blur(),
            }),
          )
        : [
            h(
              'div',
              { class: 'l-where', key: 'where' },
              h('h1', null, name),
              listed &&
                h(
                  'p',
                  null,
                  // While filtering in the menu: what it comes to.
                  (s.menu ? this.heading() + ', ' : '') +
                    plural(list.length, s.kind === 'sets' && !s.only && !s.q.trim() ? 'collection' : 'title') +
                    (ordered && !s.menu && s.sort !== 'A to Z' ? ', by ' + s.sort.toLowerCase() : ''),
                ),
            ),
            h(
              'button',
              {
                key: 'seek',
                class: 'l-tool' + (listed && !s.menu ? '' : ' l-gone'),
                'aria-label': 'Search',
                onClick: () => this.setState({ seek: true }),
              },
              icon('search', 26),
            ),
          ],
      h(
        'div',
        { class: 'l-ways' + (listed && !s.menu && found !== 'people' ? '' : ' l-gone') },
        h(Menu, { name: 'Options', cls: 'l-tool', label: icon('tune', 26) }, (shut) => this.handOptions(ordered, shut)),
      ),
    );
  }
  // How the list is shown and sorted. It stays open while things are tried, so what each does can be seen above it.
  handOptions(ordered, shut) {
    const s = this.state,
      up = !!sortOf(s.sort).down === s.flip;
    const one = (text, on, act, more) =>
      h(
        'button',
        { key: text, class: 'l-option' + (on ? ' on' : ''), 'aria-pressed': String(on), onClick: act },
        h('span', null, text),
        more,
      );
    return [
      h('h3', { key: 'v' }, 'View'),
      h(
        'div',
        { class: 'l-pair', key: 'views' },
        VIEWS.map((v) => one(v, s.view === v, () => this.setState({ view: v, shown: PAGE }))),
      ),
      ordered && h('h3', { key: 's' }, 'Sort by'),
      ordered &&
        h(
          'div',
          { class: 'l-pair', key: 'sorts' },
          Object.keys({ ...SORTS, ...MORE })
            .filter((n) => !sortOf(n).same)
            .map((n) =>
              one(
                n,
                s.sort === n,
                () => this.sortBy(n),
                s.sort === n &&
                  h('span', { class: 'way' + (up ? '' : ' down'), 'aria-label': up ? 'lowest first' : 'highest first' }, icon('rise', 18)),
              ),
            ),
        ),
      h('h3', { key: 'i' }, 'Show with each title'),
      h(
        'div',
        { class: 'l-pair', key: 'infos' },
        INFO.map((n) => one(n, s.info.includes(n), () => this.setState({ info: INFO.filter((x) => (x === n) !== s.info.includes(x)) }))),
      ),
      h('button', { key: 'done', class: 'l-done', onClick: shut }, 'Done'),
    ];
  }
  // Along the bottom, or down the side when the phone is on its side.
  handTabs() {
    const s = this.state,
      every = s.data ? Array.from(s.data.titles.values()) : [],
      has = (film) => !s.data || every.some((t) => t.film === film),
      quiet = s.menu || s.q || s.curator || s.prefs || (s.only && !s.only.set);
    const tabs = [
      ['all', 'All', 'Everything'],
      ['resume', 'Continue', 'Continue watching'],
      has(true) && ['film', 'Films'],
      has(false) && ['series', 'Series'],
      !(has(true) && has(false)) && ['saved', 'Favourites'],
    ].filter(Boolean);
    const inMenu = !quiet && !tabs.some(([k]) => k === s.kind);
    return h(
      'nav',
      { class: 'l-tabbar', 'aria-label': 'Library' },
      tabs.map(([kind, name, long]) => {
        const on = s.kind === kind && !quiet;
        return h(
          'button',
          {
            key: kind,
            class: on ? 'on' : '',
            'aria-label': long || name,
            'aria-pressed': String(on),
            onClick: () => this.setState({ menu: false, seek: false }, () => this.filter({ kind, genre: null, q: '' })),
          },
          mark(PARTS[kind], 30),
          h('b', null, name),
        );
      }),
      h(
        'button',
        {
          key: 'menu',
          class: s.menu || inMenu || s.curator || s.prefs ? 'on' : '',
          'aria-expanded': String(s.menu),
          onClick: () => this.setState({ menu: !s.menu }),
        },
        h('span', { class: 'pet plain', style: { width: '30px', height: '30px' } }, icon('menu', 30)),
        h('b', null, 'Menu'),
      ),
    );
  }

  /* ------------------------------------------------------------- drawing */
  // Every row has a fixed place: one with nothing in it for the current choice fades back but is never removed, so nothing
  // moves under the mouse. The menu counts every title, so keep the last drawing until something it shows has changed.
  side() {
    const s = this.state,
      now = [s.data, s.stamp, s.marks, s.theme, s.kind, s.genre, s.picks, s.only, s.q, s.admin, s.curator, s.prefs, s.phone];
    if (!this.menu || now.some((v, n) => v !== this.menu.now[n])) this.menu = { now, drawn: this.drawSide() };
    // Back has its place at the top whatever page this is, and is lit when there is something to go back from.
    const deep = !!(s.prefs || s.open || s.curator || s.q || s.only);
    return h(
      'nav',
      {
        class: 'side glass' + (s.menu ? ' l-shown' : ''),
        'aria-label': s.phone ? 'Menu' : 'Library',
        // Going to a part of the library, or out of Lounge, closes the menu of a phone, even if it is what was already showing.
        // Libraries and genres are filters, and leave it open.
        onClick: s.phone
          ? (e) =>
              e.target.closest('.row.big,.row:not([role]):not([aria-pressed]),.foot button') && this.setState({ menu: false, seek: false })
          : null,
      },
      !s.phone &&
        h(
          'div',
          { class: 'l-head' },
          h('div', { class: 'brand' }, 'Lounge'),
          h('button', { class: 'l-back' + (deep ? ' on' : ''), disabled: !deep, onClick: () => this.back() }, icon('left'), 'Back'),
        ),
      this.menu.drawn,
    );
  }
  drawSide() {
    const s = this.state,
      every = s.data ? Array.from(s.data.titles.values()) : [],
      all = every.filter((t) => this.inPicks(t, s.picks)),
      quiet = s.q || s.curator || s.prefs || (s.only && !s.only.set);
    const count = (kind) => all.reduce((n, t) => n + (this.inKind(t, kind) ? 1 : 0), 0);
    const row = (kind, name, pic) => {
      const n = kind === 'sets' ? s.data.sets.size : count(kind);
      return h(
        'button',
        {
          key: kind,
          class: 'row hv big' + (n ? '' : ' none') + (s.kind === kind && !quiet ? ' on' : ''),
          'aria-pressed': String(s.kind === kind && !quiet),
          onClick: () => this.filter({ kind, genre: null, q: '' }),
        },
        mark(pic, 30),
        h('span', { class: 't' }, name),
        h('span', { class: 'n' }, n),
      );
    };
    const has = (film) => every.some((t) => t.film === film);
    const genres = new Map();
    every.forEach((t) => t.genres.forEach((g) => genres.set(g, 0)));
    all.forEach((t) => {
      if (s.kind === 'sets' || this.inKind(t, s.kind)) t.genres.forEach((g) => genres.set(g, (genres.get(g) || 0) + 1));
    });
    const { libs, others } = s.data || { libs: [], others: [] };
    return [
      !s.phone &&
        h(
          'label',
          { class: 'find' },
          icon('search', 18),
          h('input', {
            id: 'lounge-search',
            ref: this.search,
            'aria-label': 'Search',
            placeholder: 'Search',
            value: s.q,
            autocomplete: 'off',
            spellcheck: false,
            onInput: (e) => this.filter({ q: e.target.value }),
          }),
        ),
      h(
        'div',
        { class: 'menu', ref: this.menuBox },
        h('i', { class: 'lurk', key: 'lurk' }, h('i', null)),
        s.data && [
          row('all', 'Everything', PARTS.all),
          row('resume', 'Continue watching', PARTS.resume),
          has(true) && row('film', 'Films', PARTS.film),
          has(false) && row('series', 'Series', PARTS.series),
          row('saved', 'Favourites', PARTS.saved),
          s.data.sets.size > 0 && row('sets', 'Collections', PARTS.sets),
        ],
        !s.data && several(9, (i) => pulse('line', i)),
        libs.length > 1 && [
          h(
            'h2',
            { key: 'libs' },
            'Libraries',
            h(
              'button',
              { class: 'link' + (s.picks.length ? '' : ' off'), disabled: !s.picks.length, onClick: () => this.pick([]) },
              'Show all',
            ),
          ),
          libs.map((v) => {
            const on = s.picks.includes(v.Id);
            return h(
              'button',
              {
                key: v.Id,
                class: 'row hv',
                role: 'checkbox',
                'aria-checked': String(on),
                onClick: () => this.pick(on ? s.picks.filter((x) => x !== v.Id) : s.picks.concat(v.Id)),
              },
              h('span', { class: 'box' + (on ? ' on' : '') }, on && icon('check', 16)),
              h('span', { class: 't' }, v.Name),
              h(
                'span',
                { class: 'n' },
                every.reduce((n, t) => n + (t.libs.has(v.Id) ? 1 : 0), 0),
              ),
            );
          }),
        ],
        genres.size > 0 && [
          h('h2', { key: 'genres' }, 'Genres'),
          Array.from(genres)
            .sort((a, b) => a[0].localeCompare(b[0]))
            .map(([g, n]) =>
              h(
                'button',
                {
                  key: g,
                  class: 'row hv' + (s.genre === g && !quiet ? ' on' : n ? '' : ' none'),
                  disabled: !n && s.genre !== g,
                  'aria-pressed': String(s.genre === g && !s.q),
                  onClick: () => this.filter({ kind: s.kind === 'sets' ? 'all' : s.kind, genre: s.genre === g && !s.q ? null : g, q: '' }),
                },
                h('span', { class: 't' }, g),
                h('span', { class: 'n' }, n),
              ),
            ),
        ],
        others.length > 0 && [
          h('h2', null, 'More in Jellyfin'),
          others.map((v) =>
            h(
              'button',
              { key: v.Id, class: 'row hv', onClick: () => go(this.route(v)) },
              icon('folder', 20),
              h('span', { class: 't' }, v.Name),
            ),
          ),
        ],
      ),
      h(
        'div',
        { class: 'foot' },
        h('button', { class: 'hv', onClick: () => this.setState({ asking: true }) }, icon('settings'), 'Settings'),
        s.admin &&
          h(
            'button',
            {
              class: 'hv' + (s.curator && !s.prefs ? ' on' : ''),
              'aria-pressed': String(s.curator && !s.prefs),
              onClick: () => {
                this.curating.find = '';
                this.setState({ curator: true, prefs: false, open: null, q: '' });
              },
            },
            icon('curator'),
            'Curator',
          ),
        s.admin && h('button', { class: 'hv', onClick: () => go('#/dashboard') }, icon('dashboard'), 'Dashboard'),
      ),
    ];
  }
  // Confirmation before leaving for Jellyfin's own settings.
  confirm() {
    const shut = () => this.setState({ asking: false });
    return h(
      'div',
      {
        class: 'l-ask',
        onClick: (e) => {
          if (e.target === e.currentTarget) shut();
        },
      },
      h(
        'div',
        {
          class: 'l-box',
          role: 'alertdialog',
          'aria-modal': 'true',
          'aria-labelledby': 'l-ask',
          onKeyDown: (e) => {
            if (e.key !== 'Tab') return;
            const all = e.currentTarget.querySelectorAll('button');
            all[document.activeElement === all[0] ? 1 : 0].focus();
            e.preventDefault();
          },
        },
        h('h2', { id: 'l-ask' }, 'There\u2019s nothing to watch in here, are you sure?'),
        h(
          'div',
          { class: 'acts' },
          h(
            'button',
            {
              class: 'play',
              ref: (b) => {
                if (b && !this.asked) b.focus();
                this.asked = !!b;
              },
              onClick: shut,
            },
            'Stay here',
          ),
          h(
            'button',
            {
              class: 'second glass hv',
              onClick: () => {
                shut();
                go('#/mypreferencesmenu');
              },
            },
            'Open settings',
          ),
        ),
      ),
    );
  }
  route(v) {
    const end = '&serverId=' + api().serverId();
    if (v.CollectionType === 'music') return '#/music?topParentId=' + v.Id + '&collectionType=music' + end;
    if (v.CollectionType === 'livetv') return '#/livetv?collectionType=livetv' + end;
    return '#/list?parentId=' + v.Id + end;
  }
  // Libraries narrow whatever is being browsed. A genre the chosen libraries do not have is dropped.
  pick(picks) {
    const s = this.state,
      left = Array.from(s.data.titles.values()).some((t) => this.inKind(t, s.kind) && this.inPicks(t, picks)),
      kind = left ? s.kind : 'all';
    const keep =
      s.genre &&
      Array.from(s.data.titles.values()).some((t) => t.genres.includes(s.genre) && this.inKind(t, kind) && this.inPicks(t, picks));
    this.filter({ picks, kind, genre: keep ? s.genre : null, q: '' });
  }
  heading() {
    const s = this.state;
    if (s.q.trim()) return 'Results';
    if (s.only) return s.only.name;
    const name =
      { all: 'Everything', resume: 'Continue watching', film: 'Films', series: 'Series', saved: 'Favourites', sets: 'Collections' }[
        s.kind
      ] || 'Everything';
    return s.genre ? (s.kind === 'all' ? s.genre : name + ', ' + s.genre) : name;
  }
  seg(label, names, key, off) {
    return h(
      'div',
      { class: 'seg glass', role: 'group', 'aria-label': label },
      names.map((t) =>
        h(
          'button',
          {
            key: t,
            class: this.state[key] === t ? 'on' : '',
            'aria-pressed': String(this.state[key] === t),
            disabled: off,
            onClick: () => this.setState({ [key]: t, shown: PAGE }),
          },
          t,
        ),
      ),
    );
  }
  sorts(off) {
    const s = this.state,
      up = !!sortOf(s.sort).down === s.flip,
      way = (on) => h('span', { class: 'way' + (on ? '' : ' off') + (up ? '' : ' down') }, icon('rise', 16));
    const words = (n, on) => ({
      disabled: off,
      'aria-pressed': String(on),
      'aria-label': n + (on ? (up ? ', lowest first' : ', highest first') : ''),
      title: on ? 'Click again to reverse the order' : null,
      onClick: () => this.sortBy(n),
    });
    return h(
      'div',
      { class: 'seg glass sorts', role: 'group', 'aria-label': 'Sort' },
      Object.keys(SORTS).map((n) =>
        h('button', { key: n, class: s.sort === n ? 'on' : '', ...words(n, s.sort === n) }, n, way(s.sort === n)),
      ),
      h(Menu, { name: 'More ways to sort', cls: 'dots' + (MORE[s.sort] ? ' on' : ''), label: icon('more'), off }, () =>
        Object.keys(MORE).map((n) => {
          const on = s.sort === (MORE[n].same || n);
          return h('button', { key: n, class: 'hv' + (on ? ' on' : ''), ...words(n, on) }, n, way(on));
        }),
      ),
    );
  }
  infos(off) {
    const s = this.state,
      flip = (n) => this.setState({ info: INFO.filter((x) => (x === n) !== s.info.includes(x)) }),
      one = (n, cls) =>
        h(
          'button',
          {
            key: n,
            class: cls + (s.info.includes(n) ? ' on' : ''),
            'aria-pressed': String(s.info.includes(n)),
            title: MEANS[n],
            disabled: off,
            onClick: () => flip(n),
          },
          n,
        );
    return s.wide >= 1500 && s.clutter > 1
      ? h(
          'div',
          { class: 'seg glass infos', role: 'group', 'aria-label': 'Show under each title' },
          INFO.map((n) => one(n, '')),
        )
      : h(
          'div',
          { class: 'seg glass' },
          h(Menu, { name: 'Show under each title', cls: 'dots text', label: 'Info', off }, () => INFO.map((n) => one(n, 'hv'))),
        );
  }
  finds(found, n) {
    const people = this.state.people ? this.state.people.list.length : 0;
    return h(
      'div',
      { class: 'seg glass', role: 'group', 'aria-label': 'Search in' },
      [
        ['titles', 'Titles', n],
        ['people', 'People', people],
      ].map(([k, name, c]) =>
        h(
          'button',
          {
            key: k,
            class: found === k ? 'on' : '',
            'aria-pressed': String(found === k),
            onClick: () => this.setState({ find: k }),
          },
          name + ' ' + c,
        ),
      ),
    );
  }
  people() {
    const { people } = this.state,
      face = (p) =>
        p.ImageTags && p.ImageTags.Primary ? image(p.Id, 'Primary', p.ImageTags.Primary, { fillWidth: 320, fillHeight: 480 }) : null;
    if (!people) return h('div', { class: 'msg', key: 'none' }, 'Looking for people.');
    if (!people.list.length) return h('div', { class: 'msg', key: 'none' }, 'No people match.');
    return h(
      'div',
      { class: 'scroll', key: 'people' },
      h(
        'div',
        { class: 'grid' },
        people.list.map((p) =>
          h(
            'button',
            { key: p.Id, class: 'tile', onClick: () => this.openPerson(p) },
            h('span', { class: 'poster' }, face(p) ? h(Pic, { src: face(p), lazy: true }) : h('span', { class: 'name' }, p.Name)),
            h('span', { class: 't' }, p.Name),
          ),
        ),
      ),
    );
  }
  // With the extra line under the title, the posters give up its height.
  cardHeight() {
    const { high, wide, info, clutter, phone } = this.state;
    // On a phone everything else comes first, and the poster takes what is left. On its side, the words are beside it.
    if (phone) {
      const room = this.space();
      if (wide > high) return Math.max(150, room - 44);
      return Math.round(
        Math.max(140, Math.min(wide * 0.93, 620, room - (room < 500 ? 206 : 316) - (info.length ? (room < 500 ? 64 : 92) : 0))),
      );
    }
    return Math.max(230, Math.round(Math.min(620, high - (info.length ? 576 : 502)) * (1 - 0.04 * (ROOM - clutter))));
  }
  flow(list, t) {
    const s = this.state,
      at = Math.max(0, list.indexOf(t)),
      ph = this.cardHeight(),
      pw = Math.round(ph / 1.5);
    return h(
      'div',
      { class: 'stage', style: { '--ph': ph + 'px', '--pw': pw + 'px' }, onWheel: this.onSpin },
      h(Flow, {
        ref: this.row,
        list,
        sel: t.id,
        ph,
        wide: s.phone && s.wide > s.high ? s.wide / 2 : s.wide - this.edge(),
        thin: ROOM - s.clutter,
        stamp: s.marks,
        onPass: this.onPass,
        onRest: (sel) => this.setState({ sel }),
        onOpen: (id) => this.openCard(id),
      }),
      list.length > 1 &&
        !s.phone && [
          h(
            'button',
            {
              key: 'l',
              class: 'arrow glass hv',
              style: { left: '24px' },
              'aria-label': 'Previous title',
              disabled: at === 0,
              onClick: () => this.step(-1),
            },
            icon('left', 26),
          ),
          h(
            'button',
            {
              key: 'r',
              class: 'arrow glass hv',
              style: { right: this.lettered(list) ? '54px' : '24px' },
              'aria-label': 'Next title',
              disabled: at === list.length - 1,
              onClick: () => this.step(1),
            },
            icon('right', 26),
          ),
        ],
      h(
        'div',
        { class: 'cap' },
        h(
          'div',
          { key: t.id, class: 'words' },
          h('h2', null, s.phone ? h('span', null, t.t) : t.t),
          h('p', { class: 'facts' }, s.phone ? whole(facts(t, s.genre)) : facts(t, s.genre)),
        ),
        // The strip stays where it is, and only the words on it change.
        s.info.length > 0 &&
          h(
            'div',
            { class: 'l-info' + (t.set ? '' : ' glass') },
            !t.set &&
              info(t, s.info).map(([n, v, more]) =>
                h(
                  'p',
                  { key: n },
                  h('b', null, s.phone && n === 'Current' ? (t.film ? 'Watched' : 'Episode') : named(n, t)),
                  h('span', { key: t.id }, v + (more && !s.phone ? ', ' + more : '')),
                  s.phone && h('span', { key: 'more' + t.id, class: 'l-extra' }, more),
                ),
              ),
          ),
        h(
          'div',
          { class: 'acts' },
          h(
            'button',
            { class: 'play', disabled: t.set && !t.count, onClick: () => this.playTitle(t) },
            icon('play'),
            h('span', null, playText(t)),
          ),
          h('button', { class: 'second glass hv', onClick: () => this.openCard(t.id) }, 'Open'),
        ),
      ),
      list.length > 1 &&
        h(
          'div',
          { class: 'scrub' },
          s.phone &&
            h(
              'button',
              { class: 'l-nudge', 'aria-label': 'Previous title', disabled: at === 0, onClick: () => this.step(-1) },
              icon('left', 26),
            ),
          h('span', { ref: this.count }, at + 1),
          h('input', {
            type: 'range',
            id: 'lounge-scrub',
            ref: this.slider,
            'aria-label': 'Jump through titles',
            min: 0,
            max: list.length - 1,
            value: at,
            onInput: (e) => {
              this.sliding = true;
              this.count.current.firstChild.data = +e.target.value + 1;
              this.row.current.go(+e.target.value);
            },
            onChange: () => {
              this.sliding = false;
            },
          }),
          h('span', null, list.length),
          s.phone &&
            h(
              'button',
              { class: 'l-nudge', 'aria-label': 'Next title', disabled: at === list.length - 1, onClick: () => this.step(1) },
              icon('right', 26),
            ),
        ),
    );
  }
  // Where everything stands in the Bookshelf view: the case that is out and what is said about it on the left, the shelves on the right.
  shelves(list) {
    const s = this.state,
      thin = ROOM - s.clutter,
      small = s.wide <= 1000;
    // On a phone the case that is out stands above the shelves, with its words beside it. On its side there is room beside them.
    if (s.phone) {
      const room = this.space(),
        flat = s.wide > s.high,
        side = flat ? Math.min(330, Math.round(s.wide * 0.38)) : 0,
        above = flat ? 8 : 246,
        full = this.room ? this.room.wide : s.wide;
      return {
        above,
        high: Math.max(230, room - above - 8),
        left: side + 10,
        desk: (flat ? side : full) - 32,
        thin,
        wide: Math.max(200, full - side - 20 - (this.lettered(list) ? 38 : 0)),
        spot: { x: 20, y: 12, w: 104, h: 156 },
      };
    }
    const above = small ? 150 : 104,
      full = s.wide - 284,
      high = Math.max(230, s.high - above - 20),
      desk = Math.min(400, Math.max(306, Math.round(full * 0.29))),
      left = 32 + desk + 20 + thin * 6,
      // The words and buttons below the case always have the same height, whatever they say.
      words = 128 + 138 + (s.info.length ? s.info.length * 28 + 30 : 0),
      tall = Math.max(140, Math.min(Math.round((desk - 90) * 1.5), high - words - 14 - thin * 6));
    const w = Math.round(tall / 1.5);
    return {
      above,
      high,
      left,
      desk,
      thin,
      wide: Math.max(200, full - left - (this.lettered(list) ? 92 : 48)),
      spot: { x: 32 + Math.round((desk - w) / 2), y: above + 6, w, h: tall },
    };
  }
  shelf(list, t) {
    const s = this.state,
      at = this.shelves(list),
      { spot, desk } = at;
    return h(
      'div',
      { class: 'l-library' },
      h(Shelf, {
        ref: this.row,
        pane: this.pane,
        list,
        sel: t.id,
        ...at,
        stamp: [s.stamp, s.marks].join(),
        onPass: this.onPass,
        onLook: (n) => this.letters.current && this.letters.current.mark(n),
        onRest: (sel) => this.setState({ sel }),
        onOpen: (id) => this.openCard(id),
      }),
      h(
        'div',
        {
          class: 'l-desk',
          style: s.phone
            ? { left: '16px', width: desk + 'px', top: '8px' }
            : { left: '32px', width: desk + 'px', top: spot.y + spot.h + 22 + at.thin * 6 + 'px' },
        },
        h(
          'div',
          { key: t.id, class: 'l-words' },
          h('h2', { class: t.t.length > 26 ? 'l-long' : '' }, h('span', null, t.t)),
          h('p', { class: 'facts' }, s.phone ? whole(facts(t, s.genre)) : facts(t, s.genre)),
        ),
        s.info.length > 0 &&
          !s.phone &&
          h(
            'div',
            { class: 'l-facts', style: { height: s.info.length * 28 + 14 + 'px' } },
            !t.set &&
              info(t, s.info).map(([n, v, more]) =>
                h('p', { key: n }, h('b', null, named(n, t)), h('span', { key: t.id }, v + (more ? ', ' + more : ''))),
              ),
          ),
        h(
          'div',
          { class: 'acts' },
          h(
            'button',
            { class: 'play', disabled: t.set && !t.count, onClick: () => this.playTitle(t) },
            icon('play'),
            h('span', null, playText(t)),
          ),
          h('button', { class: 'second glass hv', onClick: () => this.openCard(t.id) }, 'Open'),
        ),
      ),
    );
  }
  ghosts(view) {
    if (view === 'Bookshelf') return h('div', { class: 'l-library' }, ghostShelf(this.shelves(this.list())));
    if (view === 'Flow') {
      const ph = this.cardHeight();
      return h('div', { class: 'stage' }, ghostFlow(ph), h('div', { class: 'cap' }, pulse('big', 1), pulse('text', 2)));
    }
    return h(
      'div',
      { class: 'scroll' },
      view === 'Grid'
        ? h(
            'div',
            { class: 'grid' },
            several(18, (i) => h('span', { key: i, class: 'tile' }, pulse('shape', i % 6), pulse('text', i % 6))),
          )
        : h(
            'div',
            { class: 'list glass' },
            several(12, (i) => pulse('line', i)),
          ),
    );
  }
  // The pictures that must be ready before a view is shown.
  first(list, t) {
    const v = this.state.view,
      at = Math.max(0, list.indexOf(t));
    const some =
      v === 'Flow'
        ? list.slice(Math.max(0, at - 5), at + 6).map((x) => posterUrl(x))
        : v === 'Bookshelf'
          ? [posterUrl(list[at])].concat(list.slice(Math.max(0, at - 12), at + 24).map((x) => posterUrl(x, 240)))
          : v === 'Grid'
            ? list.slice(0, 18).map((x) => posterUrl(x, 480))
            : list.slice(0, 14).map((x) => posterUrl(x, 120));
    return some.filter(Boolean);
  }
  scroll(list, grid) {
    const more = (e) => {
      const b = e.currentTarget;
      b.classList.add('rolling');
      clearTimeout(this.rolling);
      this.rolling = setTimeout(() => b.classList.remove('rolling'), 140);
      if (!grid && !this.state.phone) b.querySelector('.l-heads').classList.toggle('stuck', b.scrollTop > 14);
      if (this.letters.current) this.letters.current.mark(this.here());
      // A few at a time and well ahead, so that adding them never holds up the scrolling.
      if (b.scrollTop + b.clientHeight * 3 > b.scrollHeight && this.state.shown < list.length)
        this.setState((s) => ({ shown: s.shown + PAGE / 3 }));
    };
    const open = (t) => () => this.openCard(t.id),
      genre = this.state.genre,
      show = this.state.info;
    const part = list.slice(0, this.state.shown);
    // A tile that has been drawn is used again as it is until something it shows may have changed.
    const s = this.state,
      now = [s.data, s.stamp, s.marks, genre, show];
    if (!grid && s.phone) return h('div', { class: 'scroll', ref: this.pane, onScroll: more }, this.lines(part, open));
    if (!this.tiles || !this.pane.current || now.some((v, n) => v !== this.tiles.now[n])) this.tiles = { now, drawn: new Map() };
    const { drawn } = this.tiles,
      tile = (t, draw) => {
        if (!drawn.has(t.id)) drawn.set(t.id, draw());
        return drawn.get(t.id);
      };
    return h(
      'div',
      { class: 'scroll', ref: this.pane, onScroll: more },
      grid
        ? h(
            'div',
            { class: 'grid' + (show.length ? ' l-more' : '') },
            part.map((t, n) =>
              tile(t, () =>
                h(
                  'button',
                  { key: t.id, 'data-id': t.id, class: 'tile', onClick: open(t) },
                  h(Poster, { t, bar: true, height: 480, now: n < 18 }),
                  h('span', { class: 't' }, t.t),
                  h('span', { class: 's' }, t.set ? facts(t) : genre ? genreText(t, genre) : joined([t.film ? 'Film' : 'Series', t.y])),
                  !t.set &&
                    show.length > 0 &&
                    h(
                      'span',
                      { class: 'l-plate' },
                      info(t, show).map(([n, v, more]) =>
                        h(
                          'span',
                          { key: n, class: 'l-told', title: v && named(n, t) + ': ' + v + (more ? ', ' + more : '') },
                          h('b', null, named(n, t)),
                          h('span', null, h('span', null, v), more && h('i', null, more)),
                        ),
                      ),
                    ),
                ),
              ),
            ),
          )
        : this.table(part, open),
    );
  }
  // The list on a phone: under each name, what the columns would say.
  lines(part, open) {
    const { genre, info: show } = this.state;
    return h(
      'div',
      { class: 'list glass' },
      part.map((t) =>
        h(
          'button',
          { key: t.id, 'data-id': t.id, class: 'line hv', onClick: open(t) },
          h(Poster, { t, height: 180 }),
          h(
            'span',
            { class: 'l-lines' },
            h('span', { class: 't' }, t.t),
            h(
              'span',
              { class: 's' },
              t.set ? facts(t) : joined([t.y, t.film ? length(t.ticks) : t.seasons && plural(t.seasons, 'season'), t.r && t.r.toFixed(1)]),
            ),
            h(
              'span',
              { class: 's' },
              t.set
                ? ''
                : show.length
                  ? joined(info(t, show).map(([, v, more]) => v && v + (more ? ', ' + more : '')))
                  : genreText(t, genre),
            ),
          ),
        ),
      ),
    );
  }
  // The list, with a name over every column. In a narrow window the chosen columns are the last to be dropped.
  table(part, open) {
    const { genre, info: show, wide } = this.state,
      told = (n) => (t) => {
        const [, v, more] = info(t, [n])[0];
        return t.set ? '' : v + (more ? ', ' + more : '');
      };
    const next = (t) => {
        const p = progress(t);
        return p ? p.left : t.next ? 'Next: ' + epCode(t.next) : t.watched ? 'Watched' : '';
      },
      room = (some, all) => wide > (show.length ? all : some);
    const cols = [
      ['Title', 'minmax(0,2fr)', (t) => t.t, 't'],
      room(0, 1600) && ['Genre', 'minmax(0,1.1fr)', (t) => (t.set ? facts(t) : genreText(t, genre))],
      room(0, 1150) && ['Year', '52px', (t) => t.y],
      room(1150, 1600) && ['Length', '100px', (t) => (t.film ? length(t.ticks) : t.seasons ? plural(t.seasons, 'season') : '')],
      ...(show.length
        ? [
            ['Status', '96px'],
            ['Current', '150px'],
            ['Time left', '206px'],
          ]
            .filter(([n]) => show.includes(n))
            .map(([n, w]) => [n, w, told(n)])
        : [wide > 1150 && ['Progress', '150px', next]]),
      room(0, 1150) && ['Rating', '56px', (t) => (t.r ? t.r.toFixed(1) : ''), 'r'],
    ].filter(Boolean);
    return h(
      'div',
      { class: 'list glass', style: { '--cols': '44px ' + cols.map((c) => c[1]).join(' ') } },
      h(
        'div',
        { class: 'l-heads', 'aria-hidden': 'true' },
        h('span', null),
        cols.map(([n, , , cls]) => h('span', { key: n, class: cls === 'r' ? 'r' : '', title: MEANS[n] }, n)),
      ),
      part.map((t) =>
        h(
          'button',
          { key: t.id, 'data-id': t.id, class: 'line hv', onClick: open(t) },
          h(Poster, { t, height: 120 }),
          cols.map(([n, , of, cls]) => h('span', { key: n, class: cls }, of(t))),
        ),
      ),
    );
  }
  // The bar at the top. What does not apply is dimmed, not taken away. On a title's page the bar fades out and its space
  // stays empty, to prevent leaving the title through a misclick.
  bar(list, found, name) {
    const s = this.state,
      people = found === 'people' && !s.open,
      ordered = (s.kind !== 'resume' && !s.only) || s.q.trim();
    if (s.phone) return found && !s.open && h('div', { class: 'l-strip', key: 'bar' }, this.finds(found, list.length));
    return h(
      'header',
      { class: 'bar' + (s.open ? ' l-away' : ''), key: 'bar', 'aria-hidden': s.open ? 'true' : null },
      h('h1', null, name),
      !found &&
        h(
          'span',
          { class: 'n' },
          plural(list.length, s.kind === 'sets' && !s.only && !s.q.trim() ? 'collection' : 'title') +
            (MORE[s.sort] && ordered ? ', by ' + s.sort.toLowerCase() : ''),
        ),
      found && this.finds(found, list.length),
      this.infos(people),
      this.sorts(people || !ordered),
      this.seg('View', VIEWS, 'view', people),
    );
  }
  body() {
    const s = this.state;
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
          h('button', { class: 'second glass hv', onClick: this.props.options.standard }, 'Use standard Jellyfin'),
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
    const name = this.heading();
    if (open)
      return [
        this.bar(list, found, name),
        h(Title, {
          key: 'title',
          t: open,
          phone: s.phone,
          stamp: s.stamp,
          titles: s.data.titles,
          userId,
          onOpen: (id) => this.setState({ open: id }),
          onError: (m, e) => this.say(m, e),
          say: (m) => this.say(m),
          genre: s.genre,
          admin: s.admin,
          curate: s.curate,
          inSet: s.only && s.only.set,
          onChanged: () => this.recount(open),
          onPerson: (p) => this.openPerson(p, open),
          onGenre: (genre) => this.filter({ kind: 'all', picks: [], genre, q: '' }),
          onCollections: () => this.refresh(),
          onLeaveSet: (t) => this.filter({ only: { ...s.only, ids: s.only.ids.filter((id) => id !== t.id) } }),
          onGone: (t) => {
            s.data.titles.delete(t.id);
            this.touch();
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
    const t = list.find((x) => x.id === s.sel) || list[0];
    const lettered = this.lettered(list);
    const nothing = s.q.trim()
      ? 'No films or series match.'
      : {
          resume: 'Nothing to continue. Start something and it will wait for you here.',
          saved: 'No favourites yet. Open a title and choose the heart.',
        }[s.kind] || 'Nothing here yet.';
    return [
      this.bar(list, found, name),
      found === 'people'
        ? this.people()
        : !list.length
          ? h(
              'div',
              { class: 'msg', key: 'none' },
              nothing,
              s.q.trim() &&
                h(
                  'div',
                  { class: 'acts' },
                  h(
                    'button',
                    { class: 'second glass hv', onClick: () => go('#/search?query=' + encodeURIComponent(s.q.trim())) },
                    'Search episodes, people and music',
                  ),
                ),
            )
          : // Typing a search keeps the page in place; the pictures fade in one by one instead.
            h(
              Gate,
              {
                key: 'gate',
                id: s.q ? 'search' + s.view : [s.view, s.kind, s.genre, s.picks, s.only && s.only.name].join('|'),
                urls: this.first(list, t),
                onShow: (real) => this.arrive(real),
                ghost: this.ghosts(s.view),
              },
              s.view === 'Flow' ? this.flow(list, t) : s.view === 'Bookshelf' ? this.shelf(list, t) : this.scroll(list, s.view === 'Grid'),
            ),
      lettered &&
        h(Letters, { key: 'letters', ref: this.letters, list, flip: s.flip, at: () => this.here(), onJump: (at) => this.jump(at) }),
    ];
  }
  render(_, s) {
    const name = s.watching ? s.on : this.exhibit(),
      sign = s.watching,
      shown = s.watching && s.back === 'film' && this.footage(s.on),
      day = s.back === 'daily' && s.day && s.day.Item,
      tone = (s.back === 'daily' && s.tone) || s.colours,
      air = (size, least, more) => (ROOM - s.clutter) * 8 * Math.max(0, Math.min(1, (size - least) / more)) + 'px',
      step = (n) => (s.back === 'daily' ? this.skipDay(n) : this.tour(n));
    return h(
      'div',
      {
        class:
          'app ' +
          look.classes +
          (s.phone ? ' l-phone' + (s.wide > s.high ? ' l-flat' : this.space() < 500 ? ' l-short' : '') : '') +
          (touched() ? ' l-touch' : '') +
          ' back-' +
          s.back +
          (s.busy ? ' busy' : '') +
          (this.lively() ? '' : ' calm') +
          (s.watching ? ' watching' : '') +
          (s.fading ? ' l-fading' : ''),
        'data-part': name,
        style: {
          ...look.vars,
          ...colouring(name, s.back),
          '--dk': tone.dk,
          '--glow': tone.hi,
          '--air': air(s.wide, 1000, 700),
          '--tall': air(s.high, 760, 300),
        },
        onWheel: jumpy ? glide : null,
      },
      s.back === 'none'
        ? h('div', { key: 'flat', class: 'scene flat' })
        : s.plain
          ? h(Scene, { key: 'scene', canvas: s.scene })
          : h(Tank, {
              key: 'tank',
              onLost: () =>
                this.setState({ plain: true }, () => {
                  this.tinting = null;
                  this.forceUpdate();
                }),
            }),
      s.phone && this.handBar(),
      this.side(),
      s.phone && this.handTabs(),
      h(
        'main',
        {
          ref: this.mainBox,
          class:
            'main' +
            (s.data && !s.open && !s.curator && !s.prefs && this.lettered(this.list())
              ? ' lettered' + (s.view === 'Flow' ? '' : ' barred')
              : '') +
            (s.phone && s.q.trim() && !s.open ? ' l-sought' : ''),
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
              ? day && [h('p', { key: 't' }, day.Title), this.dayCredit(day)]
              : shown && shown.credit.detail && h('p', { class: 'latin' }, words(shown.credit.detail)),
            shown && h('p', null, this.credit(shown)),
            h('p', null, touched() ? 'Tap anywhere to go back' : 'Click anywhere to go back'),
          ),
          h('button', { class: 'round hv', 'aria-label': 'Previous', onClick: () => step(-1) }, icon('left', 26)),
          h('button', { class: 'round hv', 'aria-label': 'Next', onClick: () => step(1) }, icon('right', 26)),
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
