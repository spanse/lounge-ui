// What the bar and the menu lead to: the four views, their placeholders, and people.
extend(
  App,
  class {
    // What a search looks through, or what the favourites are, each with how many there are. n: how many titles.
    places(n) {
      const s = bare(this.state),
        asked = !!s.q.trim(),
        count = (what) => (what ? what.list.length : '');
      return [
        ['titles', 'Titles', n],
        ['episodes', 'Episodes', asked ? count(s.episodes) : this.favourites(s).length],
        asked && ['people', 'People', count(s.people)],
        asked && s.data.music.length > 0 && ['music', 'Music', s.tunes ? this.countMusic() : ''],
      ].filter(Boolean);
    }
    finds(found, places) {
      return h(
        'div',
        {
          class: 'seg glass l-finds' + (places.length > 3 ? ' l-four' : ''),
          role: 'group',
          'aria-label': this.state.q.trim() ? 'Search in' : 'Favourites',
        },
        places.map(([k, name, c]) =>
          h(
            'button',
            { key: k, class: found === k ? 'on' : '', 'aria-pressed': String(found === k), onClick: () => this.setState({ find: k }) },
            name + ' ',
            h('span', { class: 'l-many' }, c),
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
      const { high, wide, info, clutter, phone } = bare(this.state);
      // On a phone everything else comes first, and the poster takes what is left. On its side, the words are beside it.
      if (phone) {
        const room = this.space();
        if (wide > high) return Math.max(150, room - 44);
        return Math.round(
          Math.max(140, Math.min(wide * 0.93, 620, room - (room < 500 ? 230 : 341) - (info.length ? (room < 500 ? 64 : 92) : 0))),
        );
      }
      return Math.max(
        this.decked() ? 170 : 230,
        Math.round(Math.min(620, high - (info.length ? 576 : 502)) * (1 - 0.04 * (ROOM - clutter))),
      );
    }
    flow(list, t) {
      const s = bare(this.state),
        at = Math.max(0, list.indexOf(t)),
        ph = this.cardHeight(),
        pw = Math.round(ph / 1.5);
      return h(
        'div',
        { class: 'stage', style: { '--ph': ph + 'px', '--pw': pw + 'px' }, onWheel: this.onSpin },
        h(Flow, {
          ref: this.row,
          list,
          choice: this.choice(),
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
              { class: 'l-info' + (t.set ? '' : ' l-holds') },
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
            h('button', { class: 'second hv', onClick: () => this.openCard(t.id) }, 'Open'),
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
            slider({
              id: 'lounge-scrub',
              ref: this.slider,
              'aria-label': 'Jump through titles',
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
      const s = bare(this.state),
        thin = ROOM - s.clutter,
        small = s.wide <= 1000;
      // On a phone the case that is out stands above the shelves, with its words beside it. On its side there is room beside them.
      if (s.phone) {
        const room = this.space(),
          flat = s.wide > s.high,
          side = flat ? Math.min(330, Math.round(s.wide * 0.38)) : 0,
          above = flat ? 8 : 246,
          full = this.room ? this.room.wide : s.wide,
          letters = this.lettered(list) ? 38 : 0,
          h = Math.min(156, room - 86);
        return {
          above,
          high: Math.max(230, room - above - 8),
          left: side + 10,
          desk: (flat ? side : full - letters) - 32,
          thin: Math.min(1, thin),
          small: true,
          wide: Math.max(200, full - side - 20 - letters),
          spot: { x: 20, y: 12, w: Math.round(h / 1.5), h },
        };
      }
      const above = small ? 150 : 104,
        full = s.wide - 284,
        high = Math.max(230, s.high - above - 20),
        desk = Math.min(400, Math.max(306, Math.round(full * 0.29))),
        left = 32 + desk + 20 + thin * 6,
        // The words and buttons below the case always have the same height, whatever they say.
        words = 128 + 138 + (s.info.length ? s.info.length * 28 + 30 : 0),
        room = high - words - 14 - thin * 6,
        // Edit for a collection is above the case, or at its left in a low window. The shelves stay where they are.
        edit = this.topped(),
        under = edit && room >= 184 ? 44 : 0,
        tall = Math.max(140, Math.min(Math.round((desk - 90) * 1.5), room - under));
      const w = Math.round(tall / 1.5);
      return {
        above,
        high,
        left,
        desk,
        thin,
        wide: Math.max(200, full - left - (this.lettered(list) ? 92 : 48)),
        spot: { x: 32 + Math.max(edit && !under ? 130 : 0, Math.round((desk - w) / 2)), y: above + under + 6, w, h: tall },
      };
    }
    shelf(list, t) {
      const s = bare(this.state),
        at = this.shelves(list),
        { spot, desk } = at;
      return h(
        'div',
        { class: 'l-library' },
        h(Shelf, {
          ref: this.row,
          pane: this.pane,
          list,
          choice: this.choice(),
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
            { key: t.id, class: 'l-words', style: s.phone ? { height: spot.h + 8 + 'px' } : null },
            h('h2', { class: t.t.length > 26 ? 'l-long' : '' }, h('span', null, t.t)),
            h('p', { class: 'facts' }, s.phone ? whole(facts(t, s.genre, 1)) : facts(t, s.genre)),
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
            h('button', { class: 'second hv', onClick: () => this.openCard(t.id) }, 'Open'),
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
      if (v === 'Flow' && !this.row.current) growPoster(this.cardHeight());
      const some =
        v === 'Flow'
          ? list.slice(Math.max(0, at - 5), at + 6).map((x) => posterUrl(x, flowPoster))
          : v === 'Bookshelf'
            ? [posterUrl(list[at])].concat(list.slice(Math.max(0, at - 12), at + 24).map((x) => posterUrl(x, 240)))
            : v === 'Grid'
              ? list.slice(0, 18).map((x) => posterUrl(x, tilePoster()))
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
        { genre, info: show } = bare(this.state);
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
                    h(Poster, { t, bar: true, height: tilePoster(), now: n < 18 }),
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
      const { genre, info: show } = bare(this.state);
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
                t.set
                  ? facts(t)
                  : joined([t.y, t.film ? length(t.ticks) : t.seasons && plural(t.seasons, 'season'), t.r && t.r.toFixed(1)]),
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
      const { genre, info: show, wide } = bare(this.state),
        told = (n) => (t) => {
          const [, v, more] = info(t, [n])[0];
          return t.set ? '' : v + (more ? ', ' + more : '');
        };
      const next = (t) => {
          const p = progress(t),
            e = upNext(t);
          return p ? p.left : e ? 'Next: ' + epCode(e) : t.watched ? 'Watched' : '';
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
  },
);
