// The bar at the top.
extend(
  App,
  class {
    heading() {
      const s = this.chosen();
      if (s.q.trim()) return 'Results';
      if (s.only) return s.only.name;
      const name =
        {
          all: 'Everything',
          resume: 'Continue watching',
          film: 'Films',
          series: 'Series',
          saved: 'Favourites',
          sets: 'Collections',
          lists: 'Playlists',
        }[s.kind] || 'Everything';
      return s.genre ? (s.kind === 'all' ? s.genre : name + ', ' + s.genre) : name;
    }
    // How many of what is listed.
    counted(s, n) {
      if (s.q.trim()) return plural(n, 'title');
      if (s.only) return s.only.set && s.only.set.playlist ? plural(this.queue.count(), 'item') : plural(n, 'title');
      if (this.sifting(s)) return n.toLocaleString() + ' of ' + plural(this.unsifted(s), 'title');
      return plural(n, { sets: 'collection', lists: 'playlist' }[s.kind] || 'title');
    }
    // Whether a playlist is open. It has one layout and an order of its own, so nothing about views or sorting applies.
    inPlaylist(s = this.state) {
      return !!(s.only && s.only.set && s.only.set.playlist && !s.q.trim());
    }
    // tight: there is no room for all of them, so they are in a menu.
    seg(label, names, key, off, tight) {
      const now = this.state[key],
        one = (t, cls) =>
          h(
            'button',
            {
              key: t,
              class: cls + (now === t ? ' on' : ''),
              'aria-pressed': String(now === t),
              disabled: off,
              onClick: () => this.setState({ [key]: t, shown: PAGE }),
            },
            t,
          );
      return tight
        ? this.folded(label, off, () => names.map((t) => one(t, 'hv')))
        : h(
            'div',
            { class: 'seg glass', role: 'group', 'aria-label': label },
            names.map((t) => one(t, '')),
          );
    }
    folded(name, off, all, label = name) {
      return h('div', { class: 'seg glass' }, h(Menu, { name, cls: 'dots text', label, off, tall: true }, all));
    }
    // A collection keeps the order that it has on the server. What can be done with it is behind the three dots there.
    sorts(off, tight) {
      const s = this.chosen(),
        set = !this.inPlaylist(s) && !s.q.trim() && s.only && s.only.set,
        up = !!sortOf(s.sort).down === s.flip,
        way = (on) => h('span', { class: 'way' + (on ? '' : ' off') + (up ? '' : ' down') }, icon('rise', 16));
      const words = (n, on) => ({
        disabled: off,
        'aria-pressed': String(on),
        'aria-label': n + (on ? (up ? ', lowest first' : ', highest first') : ''),
        title: on ? 'Click again to reverse the order' : null,
        onClick: () => this.sortBy(n),
      });
      const listed = (names) =>
        names.map((n) => {
          const on = s.sort === (sortOf(n).same || n);
          return h('button', { key: n, class: 'hv' + (on ? ' on' : ''), ...words(n, on) }, n, way(on));
        });
      if (tight) return this.folded('Sort', off, () => listed(Object.keys({ ...SORTS, ...MORE }).filter((n) => !sortOf(n).same)));
      return h(
        'div',
        { class: 'seg glass sorts', role: 'group', 'aria-label': 'Sort' },
        Object.keys(SORTS).map((n) =>
          h('button', { key: n, class: s.sort === n ? 'on' : '', ...words(n, s.sort === n) }, n, way(s.sort === n)),
        ),
        set
          ? h(Menu, { key: 'set' + set.id, name: 'More for this collection', cls: 'dots', label: icon('more') }, (shut) =>
              this.listActions(set, shut),
            )
          : h(Menu, { key: 'more', name: 'More ways to sort', cls: 'dots' + (MORE[s.sort] ? ' on' : ''), label: icon('more'), off }, () =>
              listed(Object.keys(MORE)),
            ),
      );
    }
    infos(off, tight) {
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
      return s.wide >= 1500 && s.clutter > 1 && !tight
        ? h(
            'div',
            { class: 'seg glass infos', role: 'group', 'aria-label': 'Show under each title' },
            INFO.map((n) => one(n, '')),
          )
        : this.folded('Show under each title', off, () => INFO.map((n) => one(n, 'hv')), 'Info');
    }
    // Beside the buttons of a search there is less room, and none for a heading that is cut off. n: how many of them there are.
    crowded(n) {
      const { wide } = this.state,
        rows = wide <= 1000,
        rest = wide - this.edge() - 176 - n * 95;
      return { sorts: rest - (rows ? 0 : 436) < 385, views: !rows && rest - 172 < 266 };
    }
    // The bar at the top. What does not apply is dimmed, not taken away. On a title's page the bar fades out and its space
    // stays empty, to prevent leaving the title through a misclick.
    bar(list, found, name) {
      const s = this.chosen(),
        total = s.soon ? s.soon.total : list.length,
        people = (found && found !== 'titles' && !s.open) || this.inPlaylist(s),
        ordered = (s.kind !== 'resume' && !s.only) || s.q.trim();
      const places = found ? this.places(total) : [],
        tight = found ? this.crowded(places.length) : {};
      if (s.phone) return found && !s.open && h('div', { class: 'l-strip', key: 'bar' }, this.finds(found, places));
      return h(
        'header',
        {
          class: 'bar' + (s.open ? ' l-away' : '') + (found ? ' l-finding' : ''),
          key: 'bar',
          'aria-hidden': s.open ? 'true' : null,
        },
        h('h1', null, name),
        !found && h('span', { class: 'n' }, this.counted(s, total) + (MORE[s.sort] && ordered ? ', by ' + s.sort.toLowerCase() : '')),
        found && this.finds(found, places),
        !s.ultra && this.infos(people, !!found),
        !s.ultra && this.sorts(people || !ordered, tight.sorts),
        this.seg('View', VIEWS, 'view', people, tight.views),
      );
    }
  },
);
