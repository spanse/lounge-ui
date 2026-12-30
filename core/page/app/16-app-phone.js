// On a phone. What a desktop has in the menu and in the bar is here: Back, the name of the page, Search and Options at the
// top, the parts of the library that are used most along the bottom, and the whole menu behind the last button there.
extend(
  App,
  class {
    edge() {
      return this.state.phone ? 0 : MENU;
    }
    // The room between the bar at the top and the buttons at the bottom. It is measured, as phones have edges of their own.
    space() {
      const { high, wide } = this.state;
      // During a search, Titles and People are above everything else.
      return (this.room ? this.room.high : high - (wide > high ? 56 : 128)) - (this.shared() ? 56 : 0);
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
      const s = this.chosen(),
        list = this.list(),
        found = s.data && this.finding(list),
        listed = !!s.data && !s.open && !s.prefs && !s.curator && !s.guide && !s.radio && !s.music,
        deep = this.deep(),
        ordered = (s.kind !== 'resume' && !s.only) || s.q.trim();
      const name = s.menu
        ? 'Menu'
        : s.prefs
          ? s.guest
            ? 'Settings for ' + s.guest.name
            : 'Lounge settings'
          : s.open
            ? ''
            : s.curator
              ? 'Curator'
              : s.guide
                ? 'TV Channels'
                : s.radio
                  ? 'Radio Player'
                  : s.music
                    ? s.music[s.music.length - 1].k === 'now'
                      ? 'Now playing'
                      : 'Music'
                    : this.heading();
      return h(
        'header',
        { class: 'l-top-bar' },
        h(
          'button',
          { class: 'l-back' + (deep ? ' on' : ''), disabled: !deep, 'aria-label': 'Back', onClick: () => this.back() },
          icon('left', 28),
        ),
        s.seek && !s.open && !s.menu && !s.music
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
                placeholder: 'Titles, people and music',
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
                      this.counted(s, s.soon ? s.soon.total : list.length) +
                      (ordered && !s.menu && s.sort !== 'A to Z' ? ', by ' + s.sort.toLowerCase() : ''),
                  ),
              ),
              h(
                'button',
                {
                  key: 'seek',
                  class: 'l-tool' + ((listed || (s.music && !s.open && !s.prefs)) && !s.menu ? '' : ' l-gone'),
                  'aria-label': 'Search',
                  // From the music, it looks for music first.
                  onClick: () => this.setState(s.music ? { seek: true, music: null, find: 'music' } : { seek: true }),
                },
                icon('search', 26),
              ),
            ],
        h(
          'div',
          { class: 'l-ways' + (listed && !s.menu && (!found || found === 'titles') && !this.inPlaylist(s) ? '' : ' l-gone') },
          h(
            Menu,
            {
              name: 'Options',
              cls: 'l-tool' + (this.sifting(s) ? ' on' : ''),
              label: icon('tune', 26),
              onOpen: () => this.setState({ sieving: false }),
            },
            (shut) => this.handOptions(ordered, shut),
          ),
        ),
      );
    }
    // How the list is shown and sorted. It stays open while things are tried, so what each does can be seen above it.
    handOptions(ordered, shut) {
      const s = this.chosen(),
        up = !!sortOf(s.sort).down === s.flip;
      const one = (text, on, act, more) =>
        h(
          'button',
          { key: text, class: 'l-option' + (on ? ' on' : ''), 'aria-pressed': String(on), onClick: act },
          h('span', null, text),
          more,
        );
      const set = !s.ultra && s.only && s.only.set,
        narrows = !s.ultra && this.siftable(s),
        only = (s.filters.seen || []).includes('Unwatched');
      if (s.sieving)
        return [h('button', { key: 'up', class: 'up', onClick: () => this.setState({ sieving: false }) }, 'Back'), this.filterPanel(shut)];
      return [
        set && h('h3', { key: 'w' }, 'This collection'),
        set && h('div', { class: 'l-pair', key: 'whole' }, this.listActions(set, shut, 'l-option')),
        narrows && h('h3', { key: 'o' }, 'Show only'),
        narrows &&
          h(
            'div',
            { class: 'l-pair', key: 'only' },
            one('Unwatched', only, () => this.sift('seen', 'Unwatched')),
            one('Filter', this.sifts(s) > (only ? 1 : 0), () => this.setState({ sieving: true }, () => this.readAges()), icon('right', 18)),
          ),
        h('h3', { key: 'v' }, 'View'),
        h(
          'div',
          { class: 'l-pair', key: 'views' },
          VIEWS.map((v) => one(v, s.view === v, () => this.setState({ view: v, shown: PAGE }))),
        ),
        ordered && !s.ultra && h('h3', { key: 's' }, 'Sort by'),
        ordered &&
          !s.ultra &&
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
                    h(
                      'span',
                      { class: 'way' + (up ? '' : ' down'), 'aria-label': up ? 'lowest first' : 'highest first' },
                      icon('rise', 18),
                    ),
                ),
              ),
          ),
        !s.ultra && h('h3', { key: 'i' }, 'Show with each title'),
        !s.ultra &&
          h(
            'div',
            { class: 'l-pair', key: 'infos' },
            INFO.map((n) =>
              one(n, s.info.includes(n), () => this.setState({ info: INFO.filter((x) => (x === n) !== s.info.includes(x)) })),
            ),
          ),
        h('button', { key: 'done', class: 'l-done', onClick: shut }, 'Done'),
      ];
    }
    // Along the bottom, or down the side when the phone is on its side.
    handTabs() {
      const s = this.chosen(),
        every = s.data ? Array.from(s.data.titles.values()) : [],
        has = (film) => !s.data || every.some((t) => t.film === film),
        quiet = s.menu || s.q || s.curator || s.guide || s.radio || s.music || s.prefs || (s.only && !s.only.set);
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
            class: s.menu || inMenu || s.curator || s.guide || s.radio || s.music || s.prefs ? 'on' : '',
            'aria-expanded': String(s.menu),
            onClick: () => this.setState({ menu: !s.menu }),
          },
          h('span', { class: 'pet plain', style: { width: '30px', height: '30px' } }, icon('menu', 30)),
          h('b', null, 'Menu'),
        ),
      );
    }
  },
);
