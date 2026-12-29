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
      return plural(n, { sets: 'collection', lists: 'playlist' }[s.kind] || 'title');
    }
    // Whether a playlist is open. It has one layout and an order of its own, so nothing about views or sorting applies.
    inPlaylist(s = this.state) {
      return !!(s.only && s.only.set && s.only.set.playlist && !s.q.trim());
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
    // A collection keeps the order that it has on the server. What can be done with it is behind the three dots there.
    sorts(off) {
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
    // The bar at the top. What does not apply is dimmed, not taken away. On a title's page the bar fades out and its space
    // stays empty, to prevent leaving the title through a misclick.
    bar(list, found, name) {
      const s = this.chosen(),
        total = s.soon ? s.soon.total : list.length,
        people = ((found === 'people' || found === 'music') && !s.open) || this.inPlaylist(s),
        ordered = (s.kind !== 'resume' && !s.only) || s.q.trim();
      if (s.phone) return found && !s.open && h('div', { class: 'l-strip', key: 'bar' }, this.finds(found, total));
      return h(
        'header',
        { class: 'bar' + (s.open ? ' l-away' : ''), key: 'bar', 'aria-hidden': s.open ? 'true' : null },
        h('h1', null, name),
        !found && h('span', { class: 'n' }, this.counted(s, total) + (MORE[s.sort] && ordered ? ', by ' + s.sort.toLowerCase() : '')),
        found && this.finds(found, total),
        !s.ultra && this.infos(people),
        !s.ultra && this.sorts(people || !ordered),
        this.seg('View', VIEWS, 'view', people),
      );
    }
  },
);
