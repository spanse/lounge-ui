// Narrowing the library: to some of its libraries, and to what the filter lets through. Both stay on from one part of the library to
// the next, until they are taken back or Lounge is opened again.
extend(
  App,
  class {
    // Whether a part of the library has a title in it, with everything that narrows it.
    within(t, s, but) {
      return this.inPicks(t, s.picks) && passes(t, s.filters, but);
    }
    // They apply to whatever is being browsed. A part of the library, or a genre, that they leave nothing of is left.
    narrow(change) {
      const s = { ...this.chosen(), ...change },
        titles = Array.from(s.data.titles.values()).filter((t) => this.within(t, s)),
        kind = titles.some((t) => this.inKind(t, s.kind)) ? s.kind : 'all',
        genre = titles.some((t) => t.genres.includes(s.genre) && this.inKind(t, kind)) ? s.genre : null;
      this.filter({ picks: s.picks, filters: s.filters, kind, genre, q: '' });
    }
    pick(picks) {
      this.narrow({ picks });
    }
    // One choice of the filter, on or off.
    sift(k, v) {
      const { [k]: was = [], ...filters } = this.chosen().filters,
        now = was.includes(v) ? was.filter((x) => x !== v) : FILTERS[k].one ? [v] : was.concat(v);
      this.narrow({ filters: now.length ? { ...filters, [k]: now } : filters });
    }
    // How many choices are on.
    sifts(s, but) {
      return SIEVE.reduce((n, k) => n + (k !== but && s.filters[k] ? s.filters[k].length : 0), 0);
    }
    // Whether the filter has a say in what is listed now: not in what was searched for, nor in what is in a collection.
    siftable(s) {
      return !s.q.trim() && !s.only && s.kind !== 'sets' && s.kind !== 'lists';
    }
    sifting(s) {
      return this.sifts(s) > 0 && this.siftable(s);
    }
    // How many titles there would be without it.
    unsifted(s) {
      let n = 0;
      for (const t of s.data.titles.values())
        if (this.inKind(t, s.kind) && this.inPicks(t, s.picks) && (!s.genre || t.genres.includes(s.genre))) n++;
      return n;
    }
    // Every choice of a group, with how many titles it would list while everything else stays as it is.
    tally(s, k) {
      const every = Array.from(s.data.titles.values()),
        wide = s.kind === 'sets' || s.kind === 'lists',
        count = new Map();
      for (const t of every)
        if ((wide || this.inKind(t, s.kind)) && this.within(t, s, k) && (!s.genre || t.genres.includes(s.genre))) {
          const v = FILTERS[k].of(t);
          count.set(v, (count.get(v) || 0) + 1);
        }
      return choicesIn(k, every, s.ages || {}).map((v) => ({ v, n: count.get(v) || 0, on: (s.filters[k] || []).includes(v) }));
    }
    // From which age each rating is, which differs from country to country. Asked for when the filter is first opened.
    async readAges() {
      if (this.state.ages) return;
      const ages = {};
      try {
        for (const { Name, RatingScore: r } of await get('Localization/ParentalRatings'))
          if (r) ages[Name] = r.score + (r.subScore || 0) / 10;
      } catch (e) {
        console.warn('Lounge could not read the order of the age ratings.', e);
      }
      if (!this.gone) this.setState({ ages });
    }
    // All of the filter: every choice with its count, in columns, so that nothing moves when a number changes.
    filterPanel(shut) {
      const s = this.chosen(),
        on = this.sifts(s) > 0;
      return [
        SIEVE.map((k) => {
          const l = this.tally(s, k);
          return (
            l.length > 0 && [
              h('h3', { key: k }, FILTERS[k].name),
              h(
                'div',
                {
                  key: k + 's',
                  class: 'l-few' + (l.length === 2 ? ' l-two' : '') + (k === 'age' && !s.ages ? ' l-unseen' : ''),
                  role: 'group',
                  'aria-label': FILTERS[k].name,
                },
                l.map(({ v, n, on }) =>
                  h(
                    'button',
                    { key: v, class: on ? 'on' : '', 'aria-pressed': String(on), disabled: !n && !on, onClick: () => this.sift(k, v) },
                    h('span', { class: 't' }, v),
                    h('span', { class: 'n' }, n),
                  ),
                ),
              ),
            ]
          );
        }),
        h(
          'div',
          { key: 'acts', class: 'l-few l-last' },
          h('button', { disabled: !on, onClick: () => this.narrow({ filters: {} }) }, 'Show all'),
          h(
            'button',
            {
              disabled: this.list().length < 2,
              onClick: () => {
                shut();
                this.random();
              },
            },
            'Random title',
          ),
          h('button', { class: 'l-done', onClick: shut }, 'Done'),
        ),
      ];
    }
    // For whoever cannot choose. The carousel and the shelves turn to it, and elsewhere its page opens.
    random() {
      const list = this.list(),
        at = this.here(),
        n = (at + 1 + Math.floor(Math.random() * (list.length - 1))) % list.length;
      if (/^(Flow|Bookshelf)$/.test(this.state.view)) this.jump(n);
      else this.openCard(list[n].id);
    }
    // Under the search box: what is used most, and the way to the rest.
    filterPair(s) {
      const on = (s.filters.seen || []).includes('Unwatched');
      return h(
        'div',
        { class: 'l-quick', role: 'group', 'aria-label': 'Show only' },
        h(
          'button',
          {
            class: 'second hv' + (on ? ' on' : ''),
            'aria-pressed': String(on),
            disabled: !s.data,
            onClick: () => this.sift('seen', 'Unwatched'),
          },
          'Unwatched',
        ),
        h(
          Menu,
          {
            name: 'Filter',
            cls: this.sifts(s) > (on ? 1 : 0) ? 'on' : '',
            beside: true,
            off: !s.data,
            onOpen: () => this.readAges(),
            label: [icon('filter', 18), 'Filter'],
          },
          (shut) => this.filterPanel(shut),
        ),
      );
    }
    // Beside the search box: all of it behind one button.
    filterButton(s) {
      return h(
        Menu,
        {
          name: 'Filter',
          cls: 'l-sift' + (this.sifts(s) ? ' on' : ''),
          beside: true,
          off: !s.data,
          onOpen: () => this.readAges(),
          label: icon('filter', 22),
        },
        (shut) => this.filterPanel(shut),
      );
    }
  },
);
