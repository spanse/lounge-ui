// What is in the library, which part of it is listed, and what a title's buttons do.
extend(
  App,
  class {
    async load() {
      const { userId } = this.props;
      this.setState({ error: null });
      this.listen();
      try {
        const [data, me] = await Promise.all([loadLibrary(userId), api().getCurrentUser()]);
        await loadProgress(userId, data.titles);
        if (this.gone) return;
        const waiting = Array.from(data.titles.values()).some((t) => t.order !== null);
        const can = me.Policy || {};
        // Libraries can be removed between visits, so drop filters that no longer exist.
        const picks = this.state.picks.filter((id) => data.libs.some((l) => l.Id === id));
        const may = {
          admin: !!can.IsAdministrator,
          curate: !!(can.IsAdministrator || can.EnableCollectionManagement),
          downloads: !!can.EnableContentDownloading,
          groups: can.SyncPlayAccess || 'None',
        };
        this.setState({ data, ...may }, () =>
          // On a phone, a part of the library can be chosen before it is here.
          this.settle({ picks, kind: this.early ? this.state.kind : waiting ? 'resume' : 'all' }),
        );
        this.loadSets(data);
        this.countEpisodes(data);
        if (may.admin) this.countFound();
      } catch (e) {
        console.error('Lounge could not load the library.', e);
        if (this.gone) return;
        if (clips.skip) clips.skip();
        sounds.say('error');
        this.setState({ error: 'Could not reach your library.' });
      }
    }
    // Hears from the server when the library, or what has been watched, changes. Called before the library is read, so that
    // anything after that is known about. Without an open line nothing can be heard, and the library then always counts as old.
    listen() {
      const l = line(),
        open = !!l && l.socketStatus === WebSocket.OPEN;
      if (open && !this.deaf && l.onStatusChange && api().subscribe) {
        const aged = () => (this.aged = true),
          heard = ({ MessageType } = {}) => {
            aged();
            // The server waits a little before it tells, so what was done just before coming back is heard only now.
            const soon = MessageType === 'LibraryChanged' ? 90000 : 3000;
            if (!this.visible() || performance.now() - this.came > soon) return;
            clearTimeout(this.heardTimer);
            this.heardTimer = setTimeout(() => this.visible() && this.refresh(), 300);
          },
          stops = [
            api().subscribe(['LibraryChanged', 'UserDataChanged', 'UserUpdated'], heard),
            api().subscribe(['SyncPlayGroupUpdate'], together.hear),
            l.onStatusChange((status) => {
              aged();
              if (status !== WebSocket.OPEN) together.lost();
            }),
          ];
        this.deaf = () => stops.forEach((stop) => stop && stop());
      }
      this.aged = !open || !this.deaf;
      this.read = Date.now();
    }
    // When Lounge comes back into view. Most often nothing has changed, and then there is nothing to read again.
    catchUpLibrary() {
      const l = line();
      if (this.aged || !l || l.socketStatus !== WebSocket.OPEN || Date.now() - this.read > 1800000) this.refresh();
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
      const todo = Array.from(data.sets.values()).concat(Array.from(data.playlists.values()));
      const work = async () => {
        while (todo.length && !this.gone) {
          const set = todo.shift();
          await (set.playlist ? loadPlaylist : loadSet)(this.props.userId, data, set).catch(() => {
            if (!set.playlist) set.count = null;
          });
        }
      };
      await Promise.all([work(), work(), work()]);
      if (!this.gone && this.state.data === data && data.sets.size + data.playlists.size) this.touch();
    }
    touch() {
      this.setState((s) => ({ marks: (s.marks || 0) + 1 }));
    }
    // Something was marked or deleted here. The library can be being read just then and does not know of it, so it is done to
    // that one as well.
    also(change) {
      this.done.push(change);
      change(this.state.data);
      this.touch();
    }
    drop(id) {
      this.also(({ titles, sets, playlists }) => [titles, sets, playlists].forEach((all) => all.delete(id)));
    }
    putIn(id, key, value) {
      this.also(({ titles }) => titles.has(id) && (titles.get(id)[key] = value));
    }
    // Reads the library again and puts it in place of what is here.
    async refresh() {
      const { data } = this.state;
      if (!data) {
        if (this.state.error) this.load();
        return;
      }
      this.listen();
      // It can be read twice at a time, and then the first answer can be the last to come.
      const turn = (this.readings += 1),
        since = this.done.length;
      try {
        const fresh = await loadLibrary(this.props.userId);
        await loadProgress(this.props.userId, fresh.titles);
        if (this.gone || turn < this.newest) return;
        this.newest = turn;
        this.done.slice(since).forEach((change) => change(fresh));
        // Keep what is still being counted from the last time, so nothing flickers.
        for (const [id, t] of fresh.titles) {
          const old = this.state.data.titles.get(id);
          if (old) {
            // The episode that was next may just have been watched.
            t.eps = old.eps && old.next && !t.next ? { ...old.eps, now: null } : old.eps;
            t.loved = old.loved;
            if (!t.film) {
              t.seen = old.seen;
              t.quality = old.quality;
            }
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
        for (const [id, t] of fresh.playlists) t.collage = (this.state.data.playlists.get(id) || {}).collage;
        this.setState(
          (s) => ({ data: fresh, stamp: s.stamp + 1, open: s.open && fresh.titles.has(s.open) ? s.open : null }),
          () => this.filter({}, true),
        );
        this.loadSets(fresh);
        this.countEpisodes(fresh);
        if (this.state.admin) this.countFound();
      } catch (e) {
        this.aged = true;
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
    list(state = this.state) {
      const s = bare(state);
      if (!s.data) return [];
      // The last two: what is on the page, and what is about to be.
      const known = this.known || [],
        same = known.find(({ was }) =>
          ['data', 'stamp', 'kind', 'genre', 'picks', 'filters', 'only', 'q', 'sort', 'flip', 'marks'].every((k) => was[k] === s[k]),
        );
      if (same) return same.list;
      const words = s.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
      const sets = Array.from(s.data.sets.values()),
        playlists = Array.from(s.data.playlists.values()),
        from = words.length
          ? sets.concat(playlists, Array.from(s.data.titles.values()))
          : s.only
            ? s.only.ids.map((id) => s.data.titles.get(id)).filter(Boolean)
            : s.kind === 'sets'
              ? sets
              : s.kind === 'lists'
                ? playlists
                : Array.from(s.data.titles.values());
      const list = from.filter((t) => {
        if (words.length) {
          const text = (t.t + ' ' + t.genres.join(' ') + ' ' + (t.y || '')).toLowerCase();
          return words.every((w) => text.includes(w));
        }
        return t.set || s.only || (this.inKind(t, s.kind) && this.within(t, s) && (!s.genre || t.genres.includes(s.genre)));
      });
      // Continue watching and collections keep the server's order.
      if (words.length || !s.only) list.sort(s.kind === 'resume' && !words.length ? (a, b) => a.order - b.order : sorter(s.sort, s.flip));
      this.known = [{ was: s, list }, ...known.slice(0, 1)];
      return list;
    }
    // What is listed, and in what order. As long as that stays the same, a new list only means that the library was read again.
    choice() {
      const s = bare(this.state),
        { set, name } = s.only || {};
      return JSON.stringify([s.kind, s.genre, s.picks, s.filters, s.q, s.sort, s.flip, set ? set.id : name]);
    }
    // What was chosen, which the menu and the buttons show straight away. The titles follow once those that leave are gone.
    chosen() {
      const s = this.state;
      return bare(s.soon ? { ...s, ...s.soon.to } : s);
    }
    // The state after a change to what is listed, with a title from the new list selected.
    after(s, change, stay) {
      const next = {
          ...s,
          ...(!stay && s.soon ? { ...s.soon.to, soon: null } : {}),
          curator: stay ? s.curator : false,
          guide: stay ? s.guide : false,
          radio: stay ? s.radio : false,
          music: stay ? s.music : null,
          prefs: stay ? s.prefs : false,
          only: stay ? s.only : null,
          ...change,
          open: stay ? s.open : null,
          shown: stay ? s.shown : PAGE,
          find: change.q === '' ? null : s.find,
          ...(s.music && change.q ? { find: 'music' } : {}),
          ...(change.find ? { find: change.find } : {}),
        },
        l = this.list(next);
      if (l.length && !l.some((t) => t.id === next.sel)) {
        const { id, at } = this.stood || {};
        // When the chosen one is gone, as it has just been watched, it is the turn of the one that was after it.
        next.sel = l[Math.min(stay && id === next.sel ? at : next.kind === 'resume' ? 0 : 3, l.length - 1)].id;
      }
      return next;
    }
    // Change what is listed. back: this returns to a list, which is then where it was left.
    filter(change, stay, back) {
      this.leaving = !!back;
      if (!this.state.data) this.early = true;
      // Typing changes the list with every letter, so nothing flies about then.
      if (stay || Object.keys(change).join() === 'q' || !this.shuffles()) this.settle(change, stay);
      else this.shift(change);
    }
    // At once.
    settle(change, stay) {
      if (!stay) {
        this.jumped = null;
        this.unhold();
      }
      this.setState((s) => this.after(s, change, stay));
    }
    // Only from one list to another, and only where things move. While the pictures of a list are still loading, there is
    // nothing in sight that could leave.
    shuffles() {
      const s = this.state,
        main = this.mainBox.current;
      return !!(
        s.data &&
        main &&
        !main.querySelector('.ghost') &&
        this.page(s)[0] === 'list' &&
        !s.watching &&
        this.lively() &&
        this.visible()
      );
    }
    // The page keeps the old titles until those that leave are gone.
    shift(change) {
      const was = this.chosen(),
        next = this.after(this.state, change),
        goal = bare(next),
        main = this.mainBox.current,
        elsewhere = this.page(was).join() !== this.page(goal).join(),
        left = this.leaving && this.tops[this.page(next)[1]];
      // Chosen again, so there is nothing to move.
      if (
        !this.state.soon &&
        !elsewhere &&
        ['q', 'sort', 'flip'].every((k) => was[k] === goal[k]) &&
        was.picks.join() === goal.picks.join() &&
        JSON.stringify(was.filters) === JSON.stringify(goal.filters)
      )
        return;
      if (left) next.shown = Math.max(next.shown, left.shown);
      this.jumped = null;
      const list = this.list(next),
        t = list.find((x) => x.id === next.sel) || list[0],
        turn = (this.shifting = {}),
        to = {};
      ['kind', 'genre', 'picks', 'filters', 'only', 'q', 'find', 'sort', 'flip', 'sel', 'shown'].forEach((k) => (to[k] = next[k]));
      const way = this.depth(goal) < this.depth(was) ? -1 : 1;
      if (elsewhere && !clips.skip) sounds.say(way > 0 ? 'down' : 'up');
      this.setState({ soon: { to, total: list.length } }, () => {
        if (elsewhere) moves.name(main, way, '.bar h1');
      });
      const pictures = Promise.all((t ? this.first(list, t) : []).map(warm));
      moves
        .sortOut(main, left && left.top ? () => false : this.staying(list))
        // New pictures get a moment to load, so that they come in complete.
        .then(() => Promise.race([pictures, new Promise((done) => setTimeout(done, 250))]))
        .then(() => {
          if (this.shifting !== turn || this.gone) return;
          const places = moves.places(main);
          this.keepTop(this.state);
          if (this.pane.current) this.pane.current.scrollTop = 0;
          this.landing = true;
          this.setState({ ...to, soon: null }, () => {
            this.landing = false;
            this.shifting = null;
            // The shelves first draw what is on them now.
            Promise.resolve().then(() => {
              if (!this.shifting && !this.gone && this.mainBox.current) moves.sortIn(this.mainBox.current, places);
            });
          });
        })
        // Something else was chosen meanwhile, or another page.
        .catch(() => {});
    }
    current() {
      const s = this.state;
      if (!s.data) return null;
      return s.data.titles.get(s.open || s.sel) || s.data.sets.get(s.sel) || s.data.playlists.get(s.sel) || null;
    }
    sortBy(name) {
      const to = sortOf(name).same || name,
        s = this.chosen();
      this.filter({ only: s.only, sort: to, flip: s.sort === to ? !s.flip : false });
      if (!this.shifting && this.pane.current) this.pane.current.scrollTop = 0;
    }
    // Where a list is left, for when it is gone back to.
    keepTop(s) {
      if (this.pane.current) this.tops[this.page(s)[1]] = { top: this.pane.current.scrollTop, shown: s.shown };
    }
    unhold() {
      this.shifting = null;
      moves.stopSorting();
    }
    // Which of the titles in sight will still be in sight in the new list: those in its first rows, or in all of it if it fits.
    staying(next) {
      const pane = this.pane.current,
        seen = pane ? Array.from(moves.places(this.mainBox.current).keys()) : [];
      if (seen.length >= next.length) {
        const all = new Set(next.map((t) => t.id)),
          same = next.length === this.list().length;
        // The shelves do not say which title a case belongs to.
        return (el) => (el.dataset.id ? all.has(el.dataset.id) : same);
      }
      if (!pane || this.state.view === 'Bookshelf' || !seen.length) return () => false;
      const { top, height } = seen[seen.length - 1].getBoundingClientRect(),
        row = seen.filter((el) => Math.abs(el.getBoundingClientRect().top - top) < 4).length,
        first = new Set(next.slice(0, Math.max(1, Math.floor((pane.clientHeight - 60) / (height + 8))) * row).map((t) => t.id));
      return (el) => first.has(el.dataset.id);
    }
    // The letters only apply when the list is sorted by name.
    lettered(list) {
      const s = bare(this.state);
      return s.sort === 'A to Z' && s.kind !== 'resume' && !s.only && !s.q.trim() && list.length > 20;
    }
    route(v) {
      const end = '&serverId=' + api().serverId();
      if (v.CollectionType === 'livetv') return '#/livetv?collectionType=livetv' + end;
      return '#/list?parentId=' + v.Id + end;
    }
    openCard(id) {
      const { sets, playlists } = this.state.data,
        list = playlists.get(id);
      if (list) this.openPlaylist(list);
      else if (sets.has(id)) this.openSet(sets.get(id));
      else this.setState({ sel: id, open: id, episode: null });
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
    async openPlaylist(list) {
      const turn = (this.opening = {});
      try {
        const queue = new Queue(list, this.props.userId);
        await queue.read();
        if (this.gone || this.opening !== turn) return;
        this.queue = queue;
        const ids = titlesIn(queue.items, this.state.data.titles);
        this.filter({
          kind: 'lists',
          genre: null,
          q: '',
          sel: ids[0] || list.id,
          only: {
            name: list.t,
            ids,
            set: list,
            back: { kind: 'lists', sel: list.id, ...(this.state.music ? { music: this.state.music } : {}) },
          },
        });
      } catch (e) {
        this.say('Could not open that playlist.', e);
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
    // Which of the buttons above the titles is chosen, when they are there: the first that has something, until one is pressed.
    finding(list) {
      const s = this.state,
        some = (found) => found && found.list.length > 0;
      if (!this.shared()) return null;
      if (!s.q.trim()) return s.find || (list.length ? 'titles' : 'episodes');
      return (
        s.find ||
        (list.length ? 'titles' : some(s.episodes) ? 'episodes' : some(s.people) ? 'people' : this.countMusic() ? 'music' : 'titles')
      );
    }
    // name: what the screen says while it loads, when that is not the title that is chosen. here: only this device can play it.
    async start(getItem, name, here) {
      if (this.starting) return;
      if (!here && this.there()) {
        this.startThere(getItem, name);
        return;
      }
      const turn = (this.starting = {});
      tuner.stop();
      this.setState({ busy: true });
      const t = this.current(),
        el = document.activeElement,
        r = !this.pressed && el && el.getBoundingClientRect();
      if (clips.spare.play && clips.spare.play.tune) sounds.hold();
      else sounds.say('play');
      if (this.lively() && !castTo())
        moves.dark(
          ...(this.pressed
            ? [this.pressed.x, this.pressed.y]
            : r && r.width < innerWidth / 2
              ? [r.left + r.width / 2, r.top + r.height / 2]
              : [innerWidth / 2, innerHeight / 2]),
          name || (t && t.t),
          () => this.cancel(),
        );
      try {
        const ready = async () => {
          const item = await getItem();
          if (!item.channel) await leaveChannel();
          return [item, await lastStarted(item.id, this.props.userId).catch(() => null)];
        };
        const [[item, before]] = await Promise.all([ready(), clips.play()]);
        await undoneFirst();
        if (this.starting !== turn) return;
        turn.sent = true;
        await play(item, () => this.starting === turn);
        if (this.starting === turn) this.follow(item, before, 8);
      } catch (e) {
        if (this.starting !== turn) return;
        this.setState({ busy: false });
        this.say('Could not start playback. ' + (e.message || ''), e);
      } finally {
        if (this.starting === turn) {
          this.starting = null;
          this.sent = !!turn.sent;
        }
      }
    }
    // Back, while something is still loading.
    cancel() {
      const sent = this.starting ? this.starting.sent : this.sent;
      this.starting = null;
      clearTimeout(this.playTimer);
      this.playTimer = 0;
      if (clips.skip) clips.skip();
      if (sent) unplay();
      this.setState({ busy: false });
    }
    // Lounge is paused as soon as the player shows. Until then, look every two seconds at what became of it.
    follow(item, before, left) {
      clearTimeout(this.playTimer);
      const turn = (this.playTimer = setTimeout(async () => {
        let stopped = false,
          playing = false;
        try {
          playing = !!((await ownSession()) || {}).NowPlayingItem;
          stopped = !playing && before !== null && (await lastStarted(item.id, this.props.userId)) !== before;
        } catch (e) {
          console.warn('Lounge could not ask what is playing.', e);
        }
        if (this.gone || this.playTimer !== turn || !document.documentElement.classList.contains('lounge-on')) return;
        if (!playing && castTo()) {
          // Jellyfin's own player was given to another device, and what plays there is not known as playing here.
          this.setState({ busy: false });
          this.say('Playing on ' + castTo() + '.');
          this.refresh();
        } else if (playing || this.shown === item) {
          // The app shows the film in a player of its own, on top of this page. The page is ready again for when that closes.
          this.shown = playing ? item : null;
          this.setState({ busy: false });
          if (playing) this.follow(item, before, left);
          else this.refresh();
        } else if (stopped) {
          // A file can say that it is longer than it is, and then a saved position lies past its end.
          this.setState({ busy: false });
          this.say(
            'This stopped as soon as it started.' +
              (item.at && this.state.mode !== 'basic' ? ' Choose Restart under More... to play it from the beginning.' : ''),
          );
          this.refresh();
        } else if (left > 1) this.follow(item, before, left - 1);
        else if (left > -60 && loadingFilm()) this.follow(item, before, left - 1);
        else {
          this.setState({ busy: false });
          this.say('This did not start. Please try again.');
        }
      }, 2000));
    }
    // picked: gives what was picked for the film or episode with that id.
    playTitle(t, picked = () => ({})) {
      if (t.music) {
        playlistItems(this.props.userId, t.id).then(
          (items) => music.start(items),
          (e) => this.say('Could not start the music.', e),
        );
        return;
      }
      this.start(async () => {
        const what = await whatToPlay(t, this.props.userId);
        return { ...what, ...picked(what.id) };
      });
    }
    async rate({ id, mine: was }, mine) {
      this.putIn(id, 'mine', mine);
      try {
        await (mine
          ? send('POST', 'UserItems/' + id + '/UserData', { userId: this.props.userId }, { Rating: mine })
          : send('DELETE', 'UserItems/' + id + '/Rating', { userId: this.props.userId }));
      } catch (e) {
        this.putIn(id, 'mine', was);
        this.say('Could not save your rating.', e);
      }
    }
    async mark(t, key, call) {
      const was = t[key];
      this.putIn(t.id, key, !was);
      if (!was) sounds.say(key === 'saved' ? 'favourite' : 'watched');
      try {
        await call(!was);
        if (key === 'watched') this.recount(this.state.data.titles.get(t.id) || t);
      } catch (e) {
        this.putIn(t.id, key, was);
        this.say('Could not save that change.', e);
      }
    }
  },
);
