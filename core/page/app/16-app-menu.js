// The side menu, and the question before Jellyfin's own settings.
extend(
  App,
  class {
    // Every row has a fixed place: one with nothing in it for the current choice fades back but is never removed, so nothing
    // moves under the mouse. The menu counts every title, so keep the last drawing until something it shows has changed.
    side() {
      const s = this.chosen(),
        now = [
          s.data,
          s.stamp,
          s.marks,
          s.theme,
          s.kind,
          s.genre,
          s.picks,
          s.filters,
          s.ages,
          s.only,
          s.q,
          s.admin,
          s.curator,
          s.guide,
          s.radio,
          s.music,
          s.played,
          s.onAir,
          s.stations,
          s.prefs,
          s.phone,
          s.ultra,
          s.links,
          s.far,
          s.near,
          s.groups,
          s.tried,
        ];
      if (!this.menu || now.some((v, n) => v !== this.menu.now[n])) this.menu = { now, drawn: this.drawSide() };
      // Back has its place at the top whatever page this is, and is lit when there is something to go back from.
      const deep = !!(s.busy || s.prefs || s.open || s.curator || s.guide || s.radio || s.music || s.q || s.only);
      return h(
        'nav',
        {
          class: 'side glass' + (s.menu ? ' l-shown' : ''),
          'aria-label': s.phone ? 'Menu' : 'Library',
          // Going to a part of the library, or out of Lounge, closes the menu of a phone, even if it is what was already showing.
          // Libraries and genres are filters, and leave it open.
          onClick: s.phone
            ? (e) =>
                e.target.closest('.row.big,.row:not([role]):not([aria-pressed]):not([aria-haspopup]),.foot button') &&
                this.setState({ menu: false, seek: false })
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
      const s = this.chosen(),
        every = s.data ? Array.from(s.data.titles.values()) : [],
        all = every.filter((t) => this.within(t, s)),
        quiet = s.q || s.curator || s.guide || s.radio || s.music || s.prefs || (s.only && !s.only.set);
      const count = (kind) =>
        all.reduce((n, t) => n + (this.inKind(t, kind) ? 1 : 0), 0) +
        (kind === 'saved' ? this.favourites({ ...s, genre: null }).length : 0);
      const row = (kind, name, pic) => {
        const n = kind === 'sets' ? s.data.sets.size : kind === 'lists' ? s.data.playlists.size : count(kind);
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
        if (s.kind === 'sets' || s.kind === 'lists' || this.inKind(t, s.kind))
          t.genres.forEach((g) => genres.set(g, (genres.get(g) || 0) + 1));
      });
      const { libs, others } = s.data || { libs: [], others: [] },
        // Ultra Simple has those only for someone who has nothing else.
        away = s.ultra && s.data ? elsewhere(s.data) : others;
      return [
        !s.phone &&
          h(
            'div',
            { class: 'l-seek' },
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
            !s.ultra && trial.of('filter') === 'beside' && this.filterButton(s),
          ),
        !s.phone && !s.ultra && trial.of('filter') === 'under' && this.filterPair(s),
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
            s.data.playlists.size > 0 && row('lists', 'Playlists', PARTS.lists),
            this.musicRow(s),
            // What the server has nothing for is left out. Internet radio needs nothing.
            every.length > 0 && this.channelsRow(s),
            (s.stations !== 'library' || s.data.music.length > 0) && this.radioRow(s),
          ],
          !s.data && several(9, (i) => pulse('line', i)),
          !s.ultra &&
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
                    every.reduce((n, t) => n + (t.libs.has(v.Id) && passes(t, s.filters) ? 1 : 0), 0),
                  ),
                );
              }),
            ],
          !s.ultra &&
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
                      onClick: () =>
                        this.filter({
                          kind: s.kind === 'sets' || s.kind === 'lists' ? 'all' : s.kind,
                          genre: s.genre === g && !s.q ? null : g,
                          q: '',
                        }),
                    },
                    h('span', { class: 't' }, g),
                    h('span', { class: 'n' }, n),
                  ),
                ),
            ],
          away.length > 0 && [
            h('h2', { key: 'others' }, 'More in Jellyfin'),
            away.map((v) =>
              h(
                'button',
                { key: v.Id, class: 'row hv', onClick: () => go(this.route(v)) },
                icon('folder', 20),
                h('span', { class: 't' }, v.Name),
              ),
            ),
          ],
          !s.ultra &&
            s.links.length > 0 && [
              h('h2', { key: 'links' }, 'Links'),
              s.links.map((l) =>
                h(
                  'button',
                  { key: l.url + l.name, class: 'row hv', title: l.url, onClick: () => outside(l.url) },
                  icon('away', 20),
                  h('span', { class: 't' }, l.name),
                ),
              ),
            ],
        ),
        h(
          'div',
          { class: 'foot' },
          trial.of('devices') === 'menu' && this.ways(s),
          h(
            'button',
            { class: 'hv' + (s.prefs ? ' on' : ''), 'aria-pressed': String(s.prefs), onClick: () => this.setState({ asking: true }) },
            icon('settings'),
            'Settings',
          ),
          s.admin &&
            h(
              'button',
              {
                class: 'hv' + (s.curator && !s.prefs ? ' on' : ''),
                'aria-pressed': String(s.curator && !s.prefs),
                onClick: () => {
                  this.curating.find = '';
                  this.setState({ curator: true, guide: false, radio: false, music: null, prefs: false, open: null, q: '' });
                },
              },
              icon('curator'),
              'Curator',
            ),
          s.admin && h('button', { class: 'hv', onClick: () => go('#/dashboard') }, icon('dashboard'), 'Dashboard'),
        ),
      ];
    }
    // Whoever runs the server can add links to Jellyfin's own menu, in the config.json of its web client.
    async readLinks() {
      try {
        const { menuLinks } = await (await fetch('config.json', { cache: 'no-cache' })).json(),
          links = (menuLinks || [])
            .filter((l) => l && l.name && l.url)
            .map((l) => ({ name: l.name, url: new URL(l.url, location.href).href }))
            .filter((l) => /^https?:/.test(l.url));
        if (!this.gone && links.length) this.setState({ links });
      } catch (e) {
        console.warn('Lounge could not read the links for the menu.', e);
      }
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
    // Asks before leaving the library, and which settings are meant.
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
              all[(Array.from(all).indexOf(document.activeElement) + (e.shiftKey ? all.length - 1 : 1)) % all.length].focus();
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
                class: 'second hv',
                // Back leads to the page that is open now.
                onClick: () => this.setState({ asking: false, menu: false, prefs: true }),
              },
              'Lounge settings',
            ),
            h(
              'button',
              {
                class: 'second hv',
                onClick: () => {
                  shut();
                  go('#/mypreferencesmenu');
                },
              },
              'Jellyfin settings',
            ),
          ),
        ),
      );
    }
  },
);
