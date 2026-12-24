// The Flow view: the carousel.
// One moving position drives every card. The wheel, the keys and dragging only choose which title it is heading for, and
// that is always a whole title further along, so the row never drifts back. It speeds up gently, never passes TOP cards a
// second however fast the wheel turns, and slows down as it arrives.
let struggles = 0;
const TOP = 9,
  LEAD = 4,
  EASE = 0.05,
  ARRIVE = 4.8;
const curve = (a) => Math.tanh(1.35 * a);
class Flow extends Component {
  constructor(props) {
    super(props);
    this.box = createRef();
    this.pos = this.goal = Math.max(
      0,
      props.list.findIndex((t) => t.id === props.sel),
    );
    this.told = props.sel;
    this.speed = 0;
    this.turned = 0;
    this.slow = 0;
    ['frame', 'onDown', 'onMove', 'onUp', 'onClick'].forEach((k) => {
      this[k] = this[k].bind(this);
    });
  }
  componentDidMount() {
    this.place();
    this.ahead();
    this.props.onPass(this.near());
  }
  componentWillUnmount() {
    cancelAnimationFrame(this.next);
    this.leaping = this.growing = null;
    this.letGo();
    if (tank) tank.current(0);
  }
  shouldComponentUpdate(p) {
    const was = this.props;
    if (p.list !== was.list) {
      const at = Math.max(
          0,
          p.list.findIndex((t) => t.id === p.sel),
        ),
        here = p.list[Math.round(this.goal)];
      if (!here || here.id !== p.sel) {
        this.pos = this.goal = at;
        this.speed = 0;
        this.leaping = null;
        this.box.current.classList.remove('away');
      }
      this.told = p.sel;
      return true;
    }
    if (p.sel !== was.sel && p.sel !== this.told) {
      this.told = p.sel;
      this.go(
        p.list.findIndex((t) => t.id === p.sel),
        p,
      );
    }
    return p.ph !== was.ph || p.wide !== was.wide || p.thin !== was.thin || p.stamp !== was.stamp;
  }
  componentDidUpdate() {
    this.place();
    this.ahead();
    this.wake();
    this.grow();
  }
  // In a window that was made larger, sharper posters take the place of these once all of them are there.
  grow() {
    const { list, ph } = this.props,
      size = sharp(ph * 1.03);
    if (size <= flowPoster || this.growing === size) return;
    this.growing = size;
    const near = list.slice(this.first, this.middle * 2 - this.first + 1);
    Promise.all(
      near
        .map((t) => posterUrl(t, size))
        .filter(Boolean)
        .map(warm),
    ).then(() => {
      if (this.growing !== size) return;
      flowPoster = size;
      if (this.box.current) this.forceUpdate();
    });
  }

  /* choosing the target */
  last(p = this.props) {
    return p.list.length - 1;
  }
  go(index, p) {
    const to = Math.max(0, Math.min(this.last(p), index));
    if (Math.abs(to - this.pos) > 14) {
      this.leap(to, p);
      return;
    }
    this.goal = to;
    this.wake();
  }
  // Too far to spin to: fade out, wait for the posters there, and fade in on the spot.
  leap(to, p = this.props) {
    this.goal = to;
    const box = this.box.current,
      turn = (this.leaping = {});
    box.classList.add('away');
    const reach = this.reach(),
      near = p.list
        .slice(Math.max(0, to - reach), to + reach + 1)
        .map((t) => posterUrl(t, flowPoster))
        .filter(Boolean);
    const wait = (ms) => new Promise((done) => setTimeout(done, ms));
    Promise.all([wait(170), Promise.race([Promise.all(near.map(warm)), wait(1500)])]).then(() => {
      if (this.leaping !== turn) return;
      this.leaping = null;
      this.pos = this.goal;
      this.speed = 0;
      this.moving = false;
      this.forceUpdate();
      this.props.onPass(this.near());
      this.tell();
      box.classList.remove('away');
    });
  }
  // Move on by whole titles. Turning the wheel faster keeps it at top speed; it does not store up a long run,
  // so the row comes to rest just after the wheel does.
  nudge(n) {
    if (Math.abs(n) > 1) {
      this.go(Math.round(this.goal) + n);
      return;
    }
    this.push(n, 3);
  }
  push(n, lead = LEAD) {
    if (this.leaping) return;
    const way = Math.sign(n),
      ahead = (this.goal - this.pos) * way > 0;
    const from = ahead ? this.goal : way > 0 ? Math.floor(this.pos + 0.02) : Math.ceil(this.pos - 0.02);
    const most = way > 0 ? Math.ceil(this.pos) + lead : Math.floor(this.pos) - lead;
    const to = way > 0 ? Math.max(from, Math.min(from + n, most)) : Math.min(from, Math.max(from + n, most));
    this.goal = Math.max(0, Math.min(this.last(), to));
    this.wake();
  }
  wheel(e) {
    e.preventDefault();
    // wheelDelta is 120 for one notch whatever the scroll speed set in Windows. Touchpads send small parts of that.
    const across = Math.abs(e.deltaX) > Math.abs(e.deltaY),
      raw = across ? e.wheelDeltaX : e.wheelDeltaY,
      way = across ? e.deltaX : e.deltaY,
      d = raw ? (Math.sign(way) * Math.abs(raw)) / 120 : way / 100;
    const now = performance.now();
    if (now - (this.wheeled || 0) > 250 || d * this.turned < 0) this.turned = 0;
    this.wheeled = now;
    this.turned = (this.turned || 0) + d;
    const steps = Math.trunc(this.turned / 0.8);
    if (!steps) return;
    this.turned = Math.abs(d) >= 0.8 ? 0 : this.turned - steps * 0.8;
    this.push(steps);
  }
  onDown(e) {
    if (this.grip) return;
    const stop = follow(e, this.onMove, this.onUp);
    if (!stop) return;
    this.dragged = false;
    this.grip = {
      stop,
      slip: e.type === 'pointerdown' ? 10 : 6, // how far the pointer may move and still count as a press
      x: e.clientX,
      pos: this.pos,
      to: this.pos,
      since: performance.now(),
      on: this.under(e),
      again: e.detail > 1 && this.moving,
    };
  }
  onMove(e) {
    const g = this.grip,
      moved = g.x - e.clientX;
    if (!this.dragged) {
      if (Math.abs(moved) < g.slip) return;
      this.dragged = true;
      this.leaping = null;
      this.box.current.classList.remove('away');
    }
    g.to = Math.max(0, Math.min(this.last(), g.pos + moved / ((this.props.ph / 1.5) * 0.55)));
    this.goal = g.to;
    this.wake();
  }
  onUp(e) {
    const g = this.grip;
    this.letGo();
    // The browser has claimed the touch for something else, such as going back from the edge of the screen.
    if (e.type === 'pointercancel') {
      this.goal = Math.round(this.pos);
      this.wake();
      return;
    }
    // A quick press is a click on the poster that was pressed, even if the hand slipped or the row moved meanwhile.
    if (!this.dragged || (g.slip < 10 && Math.abs(g.x - e.clientX) < 16 && performance.now() - g.since < 350)) {
      // The second half of a double click lands on whatever has just moved under the mouse, so leave it out.
      if (g.on >= 0 && !g.again && !this.leaping) this.choose(g.on);
      else {
        this.goal = Math.round(this.goal);
        this.wake();
      }
      return;
    }
    // Continue in the same direction, to a whole title. Only a drag that has stopped settles on the nearest one.
    const v = this.speed,
      on = this.pos + v * 0.22;
    this.goal = Math.max(0, Math.min(this.last(), v > 0.6 ? Math.ceil(on) : v < -0.6 ? Math.floor(on) : Math.round(this.pos)));
    this.wake();
  }
  letGo() {
    if (this.grip) this.grip.stop();
    this.grip = null;
  }
  under(e) {
    const poster = e.target.closest('.slide');
    return poster ? this.first + Array.prototype.indexOf.call(this.box.current.children, poster) : -1;
  }
  choose(at) {
    if (at === Math.round(this.goal) && Math.abs(this.pos - at) < 0.5) this.props.onOpen(this.props.list[at].id);
    else this.go(at);
  }
  // Mouse clicks are handled on release above. This one is for Enter and screen readers.
  onClick(e) {
    if (!e.detail) this.choose(this.under(e));
  }

  /* the motion */
  wake() {
    if (this.next || this.leaping) return;
    if (this.pos === this.goal && !this.speed) {
      this.tell();
      return;
    }
    if (!this.moving) this.then = 0;
    this.moving = true;
    this.next = requestAnimationFrame(this.frame);
  }
  frame(now) {
    this.next = 0;
    if (this.leaping) {
      this.moving = false;
      return;
    }
    const gap = this.then ? now - this.then : 16,
      dt = Math.min(0.05, gap / 1000);
    this.then = now;
    this.pace(gap);
    if (calm) {
      this.pos = this.goal;
      this.speed = 0;
    } else if (this.grip && this.dragged) {
      const step = (this.grip.to - this.pos) * (1 - Math.exp(-dt / 0.035));
      this.pos += step;
      this.speed = 0.6 * this.speed + (0.4 * step) / dt;
    } else this.advance(dt);
    if (Math.abs(this.pos - this.goal) < 0.001 && Math.abs(this.speed) < 0.02 && !this.grip) {
      this.pos = this.goal;
      this.speed = 0;
    }
    this.moving = this.pos !== this.goal || this.speed !== 0;
    const fast = Math.abs(this.speed) > 4;
    if (fast !== this.fast) {
      this.fast = fast;
      this.box.current.parentNode.classList.toggle('spinning', fast);
    }
    if (this.near() !== this.middle) {
      this.forceUpdate();
      this.props.onPass(this.near());
    } else this.place();
    // The page around the row catches up once the row is nearly still, so it never interrupts the movement.
    if (Math.abs(this.pos - this.goal) < 0.12) this.tell();
    if (tank) tank.current(-this.speed * 0.42);
    if (this.moving) this.wake();
  }
  // Speed follows the distance left, up to the limit, and changes gradually. Small steps keep it the same at any frame rate.
  advance(dt) {
    for (let left = dt; left > 1e-6; left -= 0.004) {
      const t = Math.min(0.004, left),
        far = this.goal - this.pos,
        want = TOP * Math.tanh((far * ARRIVE) / TOP);
      this.speed += (want - this.speed) * (1 - Math.exp(-t / EASE));
      const step = this.speed * t;
      // Arriving means stopping there, never going past and coming back.
      if (step * far >= 0 && Math.abs(step) >= Math.abs(far)) {
        this.pos = this.goal;
        this.speed = 0;
        return;
      }
      this.pos += step;
    }
  }
  // On a computer that cannot keep up, drop the reflections and gloss rather than frames.
  pace(gap) {
    if (simple) return;
    if (gap < 250) this.slow = this.slow * 0.95 + (gap > 30 ? 0.05 : 0);
    const page = document.documentElement.classList,
      lite = page.contains('lounge-lite');
    // It may only have been busy with something else for a moment, so they come back, unless that keeps happening.
    if (!lite && this.slow > 0.6) {
      page.add('lounge-lite');
      struggles++;
    } else if (lite && this.slow < 0.05 && struggles < 4) page.remove('lounge-lite');
  }
  near() {
    return Math.max(0, Math.min(this.last(), Math.round(this.pos)));
  }
  tell() {
    const t = this.props.list[Math.max(0, Math.min(this.last(), Math.round(this.goal)))];
    if (t && t.id !== this.told) {
      this.told = t.id;
      this.props.onRest(t.id);
    }
  }
  ahead() {
    const way = Math.sign(this.goal - this.pos),
      l = this.props.list,
      reach = this.reach();
    for (let n = 1; n <= 8; n++)
      for (const g of way ? [way] : [1, -1]) {
        const t = l[this.middle + g * (reach + n)],
          url = t && posterUrl(t, flowPoster);
        if (url) warm(url);
      }
  }
  reach() {
    const all = Math.max(4, Math.min(8, Math.ceil(this.props.wide / 2 / ((this.props.ph / 1.5) * 0.32))));
    return Math.max(2, Math.round(all * (1 - 0.16 * this.props.thin)));
  }
  place() {
    const cards = this.box.current.children,
      pw = this.props.ph / 1.5,
      reach = this.reach();
    for (let n = 0; n < cards.length; n++) {
      const d = this.first + n - this.pos,
        a = Math.abs(d),
        g = Math.sign(d),
        turn = curve(a),
        style = cards[n].style;
      style.transform =
        'translate3d(' +
        (g * pw * (0.52 * turn + (0.35 + 0.05 * this.props.thin) * a)).toFixed(2) +
        'px,0,' +
        (-150 * turn * turn - 38 * (Math.sqrt(a * a + 0.25) - 0.5)).toFixed(2) +
        'px) rotateY(' +
        (-55 * g * turn).toFixed(2) +
        'deg)';
      const seen = Math.max(0.01, Math.min(1, reach + 0.6 - a)).toFixed(2),
        z = String(60 - Math.round(a * 2));
      if (style.opacity !== seen) style.opacity = seen;
      if (style.zIndex !== z) style.zIndex = z;
    }
  }
  render({ list }) {
    this.middle = this.near();
    const reach = this.reach() + 2;
    this.first = Math.max(0, this.middle - reach);
    const goal = Math.round(this.goal);
    return h(
      'div',
      { class: 'flow', ref: this.box, onMouseDown: this.onDown, onPointerDown: this.onDown, onClick: this.onClick },
      list.slice(this.first, this.middle + reach + 1).map((c, n) => {
        return h(
          'button',
          { key: c.id, 'data-id': c.id, class: 'slide', 'aria-label': c.t, tabIndex: this.first + n === goal ? 0 : -1 },
          h(
            'span',
            { class: 'float', style: { animationDelay: -(parseInt(c.id.slice(-4), 16) % 7000) + 'ms' } },
            h(Poster, { t: c, bar: true, now: true, height: flowPoster }),
          ),
        );
      }),
    );
  }
}
const ghostFlow = (ph) =>
  h(
    'div',
    { class: 'flow ghosts', style: { '--ph': ph + 'px', '--pw': Math.round(ph / 1.5) + 'px' } },
    [0, 1, -1, 2, -2, 3, -3].map((d, i) => {
      const a = Math.abs(d),
        turn = curve(a),
        pw = ph / 1.5;
      return h(
        'span',
        {
          key: d,
          class: 'slide',
          style: {
            zIndex: 60 - a,
            transform:
              'translateX(' +
              Math.sign(d) * pw * (0.52 * turn + 0.35 * a) +
              'px) translateZ(' +
              (-150 * turn * turn - 38 * a) +
              'px) rotateY(' +
              -55 * Math.sign(d) * turn +
              'deg)',
          },
        },
        pulse('shape', i),
      );
    }),
  );
