// Episodes in a search and among the favourites. Each opens on the page of its series.
extend(
  App,
  class {
    // Everything but the titles, which are here already. It is shown at once, so that nothing gives way to what comes in later.
    async lookFurther() {
      const { userId } = this.props,
        q = this.state.q.trim(),
        ask = (path, query) =>
          get(path, { userId, searchTerm: q, Limit: 60, EnableTotalRecordCount: false, ...query }).then(
            (r) => r.Items,
            (e) => {
              console.warn('Lounge could not search for everything.', e);
              return [];
            },
          );
      const [people, episodes] = await Promise.all([
        ask('Persons'),
        ask('Items', { Recursive: true, IncludeItemTypes: 'Episode', IsMissing: false, EnableImageTypes: 'Primary', ImageTypeLimit: 1 }),
      ]);
      const { data, q: now } = this.state;
      if (this.gone || now.trim() !== q) return;
      this.setState({ people: { q, list: people }, episodes: { q, list: episodes.filter((e) => data && data.titles.has(e.SeriesId)) } });
    }
    // The favourites among the episodes, by the names of their series. Whatever narrows the library narrows them too.
    favourites(s) {
      const { seen } = s.filters,
        dear = Array.from(s.data.titles.values())
          .filter((t) => t.loved && t.loved.length && this.within(t, s, 'seen') && (!s.genre || t.genres.includes(s.genre)))
          .sort(alphabet)
          .map((t) => t.loved.filter((e) => !seen || seen.includes(e.UserData.Played ? 'Watched' : 'Unwatched')));
      return [].concat(...dear);
    }
    // On the page of its series, an episode became a favourite, or is no longer one.
    love(t, e) {
      const others = (t.loved || []).filter((x) => x.Id !== e.Id);
      t.loved = e.UserData.IsFavorite ? others.concat(e).sort(byNumber) : others;
      this.touch();
    }
    // Whether the titles share their place with people, episodes or music, with a button for each of them.
    shared() {
      const s = bare(this.state);
      return !!(s.data && (s.q.trim() || (s.kind === 'saved' && !s.only && this.favourites(s).length)));
    }
    episodes() {
      const s = bare(this.state),
        asked = s.q.trim(),
        list = asked ? s.episodes && s.episodes.list : this.favourites(s);
      if (!list) return h('div', { class: 'msg', key: 'none' }, 'Looking for episodes.');
      if (!list.length) return h('div', { class: 'msg', key: 'none' }, 'No episodes match.');
      return h(EpisodeGrid, { key: 'episodes', list, userId: this.props.userId, onOpen: (e) => this.openEpisode(e) });
    }
    openEpisode(e) {
      this.setState({ sel: e.SeriesId, open: e.SeriesId, episode: e });
    }
  },
);
