// The keyboard, the mouse, and where the list is.

// Everything that a press of the mouse or a finger sends, from its start to its end.
const PRESSES = ['pointerdown', 'mousedown', 'pointerup', 'pointercancel', 'mouseup', 'click', 'dblclick'];
const NEAR = 40; // how far apart the two halves of a double click can be, in pixels: as wide as the smallest button
extend(
  App,
  class {
    visible() {
      return (
        document.documentElement.classList.contains('lounge-on') && !document.querySelector('.dialogContainer .opened, .dialog.opened')
      );
    }
    onKey(e) {
      if (!this.visible() || clips.skip || e.altKey || e.metaKey) return;
      // Focus rings show while the keyboard is in use, not after a mouse click.
      document.documentElement.classList.add('lounge-keys');
      this.stirred = this.used = Date.now();
      if (this.state.watching) {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') this.another(e.key === 'ArrowLeft' ? -1 : 1);
        else if (!e.ctrlKey && e.key !== 'Shift') this.watch(false);
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      // While something is starting to play, the page stays as it is, and Back stops it.
      if (this.state.busy && !e.ctrlKey) {
        if (/^(Escape|Backspace|BrowserBack)$/.test(e.key)) this.back();
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (this.state.asking) {
        if (/^(Escape|Backspace|BrowserBack)$/.test(e.key)) {
          this.setState({ asking: false });
          e.preventDefault();
        }
        if (e.key !== 'Tab') e.stopPropagation();
        return;
      }
      const s = this.state,
        typing = e.target.tagName === 'INPUT' && e.target.type !== 'range';
      if (e.ctrlKey && e.key.toLowerCase() === 'f') {
        this.search.current.focus();
        this.search.current.select();
        e.preventDefault();
      } else if (e.ctrlKey) return;
      else if (e.key === 'Escape' || (e.key === 'Backspace' && !typing) || e.key === 'BrowserBack') {
        if (!this.back()) {
          if (typing) e.target.blur();
          else return;
        }
        e.preventDefault();
      } else if ((s.guide || s.radio) && e.target.type !== 'range' && !typing && !s.open && !s.prefs && /^Arrow/.test(e.key)) {
        const guide = (s.guide ? this.guide : this.dial).current;
        if (guide) guide.key(e.key);
        e.preventDefault();
      } else if (
        !typing &&
        !s.open &&
        !s.curator &&
        !s.guide &&
        !s.radio &&
        !s.music &&
        !s.prefs &&
        !this.inPlaylist() &&
        (s.view === 'Flow' || (s.view === 'Bookshelf' && !e.target.closest('.menu,.bar,.l-set'))) &&
        e.target.type !== 'range' &&
        (s.view === 'Flow' ? /^(ArrowLeft|ArrowRight|PageUp|PageDown|Home|End)$/ : /^(Arrow.*|PageUp|PageDown|Home|End)$/).test(e.key)
      ) {
        if (/^Arrow(Up|Down)$/.test(e.key)) {
          if (this.row.current) this.row.current.line(e.key === 'ArrowUp' ? -1 : 1);
        } else this.step({ ArrowLeft: -1, ArrowRight: 1, PageUp: -8, PageDown: 8, Home: -1e6, End: 1e6 }[e.key]);
        e.preventDefault();
      } else if (!typing && e.target.type !== 'range' && !/^(Enter| |Tab|Arrow.*)$/.test(e.key)) return;
      // Keep Jellyfin's own shortcuts from also acting on the hidden page.
      e.stopPropagation();
    }
    // Double click protection. Everything here takes one click, so with it on, a second one in the same place is left out until
    // the time has passed. That is counted from the last click that did something, so whoever keeps clicking still gets on.
    onTwice(e) {
      if (e.type === 'pointerdown') {
        const { single, wait } = this.state,
          last = this.clicked,
          near = (at) => Math.hypot(e.clientX - at.x, e.clientY - at.y) < NEAR;
        this.twice = false;
        this.held = null;
        // Sliders are held and text is selected, which can take two quick presses.
        if (e.button || !e.isPrimary || e.target.closest('input,textarea,select')) return;
        // Wherever the first click led to, also when that is a page of Jellyfin's own.
        this.twice = single && !!last && e.timeStamp - last.time < wait && near(last);
        // Over a film only the buttons count: a double click on the picture is Jellyfin's own, for the full screen.
        if (!this.twice && (this.visible() || (player.on && e.target.closest('button')))) this.held = { x: e.clientX, y: e.clientY };
      } else if (e.type === 'pointerup' && this.held) {
        const { x, y } = this.held;
        // Something that was dragged was not clicked.
        if (Math.hypot(e.clientX - x, e.clientY - y) < NEAR) this.clicked = { x: e.clientX, y: e.clientY, time: e.timeStamp };
        this.held = null;
      } else if (e.type === 'pointercancel') this.held = null;
      // A click without a count comes from the keyboard.
      if (!this.twice || e.button || (e.type === 'click' && !e.detail)) return;
      e.stopImmediatePropagation();
      if (e.type === 'click') e.preventDefault();
    }
    onMouse(e) {
      if (e.button === 3 && this.visible() && this.back()) {
        e.preventDefault();
        e.stopPropagation();
      }
    }
    step(n) {
      if (this.row.current) this.row.current.nudge(n);
    }
    // While the row spins only the slider follows. The rest of the page waits until it slows down.
    onPass(at) {
      if (this.passed !== undefined && this.passed !== at) sounds.step();
      this.passed = at;
      if (!this.sliding) this.point(at);
      if (this.letters.current) this.letters.current.mark(at);
    }
    // The slider under the row, and the number beside it.
    point(at) {
      const bar = this.slider.current;
      if (!bar) return;
      bar.value = at;
      filled(bar);
      this.count.current.firstChild.data = at + 1;
    }
    here() {
      const s = this.state,
        box = this.pane.current;
      if (s.view === 'Flow' || s.view === 'Bookshelf') return this.row.current ? this.row.current.near() : 0;
      if (!box) return 0;
      // Just after a jump it is the title jumped to, which may sit partway along the top row.
      if (this.jumped && Math.abs(this.jumped.top - box.scrollTop) < 2) return this.jumped.at;
      // Otherwise the first one not scrolled past.
      const l = box.querySelectorAll('.tile,.line'),
        top = box.getBoundingClientRect().top + 30 + this.heads();
      let a = 0,
        b = l.length - 1;
      while (a < b) {
        const m = (a + b) >> 1;
        if (l[m].getBoundingClientRect().bottom > top) b = m;
        else a = m + 1;
      }
      return a;
    }
    // The names over the list's columns stay at the top while it scrolls, and cover this much of it.
    heads() {
      const el = this.pane.current && this.pane.current.querySelector('.l-heads');
      return el ? el.offsetHeight : 0;
    }
    jump(at) {
      if (at < 0) return;
      if (this.state.view === 'Flow' || this.state.view === 'Bookshelf') {
        this.row.current.go(at);
        return;
      }
      this.setState(
        (s) => ({ shown: Math.max(s.shown, at + PAGE) }),
        () => {
          const box = this.pane.current,
            el = box.querySelectorAll('.tile,.line')[at];
          box.scrollTop += el.getBoundingClientRect().top - box.getBoundingClientRect().top - 14 - this.heads();
          this.jumped = { at, top: box.scrollTop };
          if (this.letters.current) this.letters.current.mark(at);
        },
      );
    }
  },
);
