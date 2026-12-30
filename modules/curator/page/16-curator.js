// The button that opens Curator, with how many titles have something new since this administrator last looked.
extend(
  App,
  class {
    curatorButton(s) {
      const on = s.curator && !s.prefs,
        n = on ? 0 : s.fresh;
      return h(
        'button',
        {
          class: 'hv l-curates' + (on ? ' on' : ''),
          'aria-pressed': String(on),
          title: n > 0 ? plural(n, 'title') + ' with something new' : null,
          onClick: () => this.openCurator(),
        },
        icon('curator'),
        'Curator',
        n > 0 && h('span', { class: 'l-fresh', 'aria-hidden': 'true' }, n > 99 ? '99+' : n),
      );
    }
    // From another page it opens without what was searched for the last time, and at what is new if there is any.
    openCurator() {
      const { curator, fresh } = this.state,
        was = this.curating;
      if (!curator) Object.assign(was, tidied(was), { find: '' }, fresh > 0 && { kind: 'new', top: 0 });
      this.setState({ curator: true, fresh: 0, guide: false, radio: false, music: null, prefs: false, open: null, q: '' });
    }
    // While Curator is open, all of it is being looked at.
    async countFound() {
      try {
        const { Count } = await get('Lounge/Curator/New');
        if (!this.gone && !this.state.curator) this.setState({ fresh: Count });
      } catch (e) {
        console.warn('Lounge could not count what Curator found.', e);
      }
    }
  },
);
