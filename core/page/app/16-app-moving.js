// From one page to the next: a copy of the old page is kept while it leaves, and the history of the browser follows.
extend(
  App,
  class {
    lively() {
      return !calm;
    }
    // Which page a state shows. Typing in the search box, sorting and choosing libraries stay on the same page.
    page(s) {
      if (s.prefs) return ['prefs'];
      if (s.open) return ['title', s.open];
      if (s.curator) return ['curator'];
      if (s.guide) return ['guide'];
      if (s.radio) return ['radio'];
      if (s.music) {
        const place = s.music[s.music.length - 1];
        return ['music', MUSIC_TABS[place.k] ? 'tabs' : placeKey(place), s.music.length];
      }
      return ['list', [s.kind, s.genre, s.only && (s.only.set ? s.only.set.id : s.only.name), s.view].join('|')];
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
      if (was.join() === now.join()) return null;
      if (!this.landing) this.unhold();
      // Worked out here because a list says it has arrived before the page as a whole has changed.
      const lists = was[0] === 'list' && now[0] === 'list';
      this.way = lists && this.depth(s) < this.depth(prev) ? -1 : 1;
      this.dealt = !lists;
      if (was[0] === 'list' && !this.landing) this.keepTop(prev);
      // Those titles have already left.
      if (this.landing) return { was, now, landed: true };
      if (!main || !this.visible() || prev.watching || s.watching || (!prev.data && !prev.prefs) || !this.lively()) return { was, now };
      return { was, now, ...moves.copy(main, now[0] === 'title' && now[1]) };
    }
    turn(prev, copy) {
      if (!copy) return;
      const s = this.state,
        { was, now } = copy,
        main = this.mainBox.current,
        to = now[0],
        from = was[0],
        deeper = to !== 'list' && (from === 'list' || to === 'title' || (from === 'music' && to === 'music' && now[2] >= was[2]));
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
      if (this.visible() && prev.data && !clips.skip && !copy.landed)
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
        list = s.data && !s.open && !s.prefs && !s.curator && !s.guide && !s.radio && !s.music && this.list(s),
        now =
          list && !list.length && (this.finding(list) || 'titles') === 'titles'
            ? [s.q.trim(), s.kind, s.genre, JSON.stringify(s.filters)].join('|')
            : null;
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
      if (this.dealt || this.landing) {
        this.dealt = false;
        return;
      }
      if (this.lively() && this.visible()) moves.deal(real, this.way);
    }
    /* In a browser, its Back button does what Lounge's own does. While there is something to go back from, there is one more
       entry in the history, which Back uses up. Jellyfin's router never hears of it. */
    deep() {
      const s = this.state;
      return !!(s.busy || s.menu || s.seek || s.asking || s.prefs || s.open || s.curator || s.guide || s.radio || s.music || s.q || s.only);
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
    // Called when Lounge comes into view. A timer, not the clock: when the page is held up, what waits comes before the timer.
    appeared() {
      this.came = performance.now();
      this.arriving = true;
      clearTimeout(this.arrivalTimer);
      this.arrivalTimer = setTimeout(() => (this.arriving = false), 400);
    }
    onPop(e) {
      const marked = !!(e.state && e.state.lounge),
        mine = this.unmarking;
      this.unmarking = false;
      if (window.jmpInfo || !this.visible() || !/^#\/home/.test(location.hash)) return;
      // The step that brought the page here is not a step back, even when it opens the settings straight away.
      if (this.arriving) {
        this.leaf();
        return;
      }
      if (!mine && marked === this.deep()) return;
      e.stopImmediatePropagation();
      // Something may have been opened again in the meantime, and Forward leads to an entry with nothing behind it any more.
      if (mine || marked || !this.back()) this.leaf();
    }
    // Leaves whatever is on top. Returns false when there is nothing to leave.
    back() {
      const s = this.state;
      if (s.busy) this.cancel();
      else if (s.asking) this.setState({ asking: false });
      else if (closeMenu) closeMenu();
      else if (s.menu) this.setState({ menu: false });
      else if (s.seek) this.unseek();
      else if (s.prefs) this.setState({ prefs: false });
      else if (s.open) this.setState({ open: null });
      else if (s.curator) this.setState({ curator: false });
      else if (s.guide) this.setState({ guide: false });
      else if (s.radio) this.setState({ radio: false });
      else if (s.music) this.setState({ music: s.music.length > 1 ? s.music.slice(0, -1) : null });
      else if (s.q) this.filter({ q: '' });
      else if (s.only) this.leave();
      else return false;
      return true;
    }
    leave() {
      const { open, music: pages, ...back } = this.state.only.back;
      // It was opened from the music.
      if (pages) {
        this.settle({ genre: null, ...back });
        this.setState({ music: pages });
        return;
      }
      if (!open) {
        this.filter({ genre: null, ...back }, false, true);
        return;
      }
      this.leaving = true;
      this.settle({ genre: null, ...back });
      this.setState({ open });
    }
  },
);
