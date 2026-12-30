// The Bookshelf view: every title is a case on a shelf, with its spine to the front. The chosen one is pulled out, turns to
// show its cover and stands in a place of its own beside the shelves. Its gap on the shelf stays empty until it goes back.
const WALL = 24, // the side of the bookcase
  BOARD = 16, // the thickness of a shelf
  ROOMY = 18, // the space above the cases
  FAR = 1500, // how far away the eye is from a case that is pulled out
  LEAN = 5, // degrees the cases lean to the right for each step the Spacing slider is below its end
  TURNED = 26; // degrees a case is turned while it stands beside the shelves, so its spine can still be seen

// How the spines stand: as many shelves as fit, each filled from wall to wall. A series is thicker the more seasons it has.
// Leaning cases stand on their lower right corner, each against the next and the last one against the side of the bookcase.
// On a phone (small) the cases are lower and as narrow as a finger allows, so that there are more of them.
function stack(list, wide, high, thin, small) {
  const shelves = Math.max(1, small ? Math.floor(high / 165) : Math.round(high / (240 + 26 * thin))),
    pitch = Math.floor(high / shelves),
    lean = thin * LEAN,
    cos = Math.cos((lean * Math.PI) / 180),
    sin = Math.sin((lean * Math.PI) / 180),
    space = pitch - BOARD - ROOMY,
    base = small ? 43 : Math.max(46, Math.round(space * 0.2)) + thin * 5,
    tall = Math.floor((space - base * sin) / cos),
    // The top of the last one reaches further than its foot.
    room = wide - 2 * WALL - tall * sin,
    rows = [];
  let row = null,
    used = 0;
  const thick = (t) => base + Math.min(5, t.set ? 3 : Math.max(0, (t.seasons || 1) - 1)) * (small ? 3 : 7);
  list.forEach((t, at) => {
    const w = thick(t);
    if (!row || used + w / cos > room) {
      rows.push((row = []));
      used = 0;
    }
    used += w / cos;
    row.push({ t, at, foot: used, w });
  });
  const places = [];
  rows.forEach((r, n) => {
    const spare = n < rows.length - 1 ? (room - r[r.length - 1].foot) / r.length : 0;
    r.forEach(({ t, at, foot, w }, i) => {
      const thicker = w + spare * cos;
      places.push({ t, at, x: WALL + foot + spare * (i + 1) - thicker, w: thicker, y: (n + 1) * pitch - BOARD - tall, row: n });
    });
  });
  // On a shelf that is not full, a wooden block supports them.
  const end = places[places.length - 1],
    block = lean > 0 && end && { x: end.x + end.w + tall * sin, y: end.y + tall * (1 - cos) - 8, h: tall * cos + 8 };
  return {
    places,
    rows: rows.map((r) => [r[0].at, r[r.length - 1].at]),
    pitch,
    tall,
    base,
    lean,
    cos,
    sin,
    block: block && block.x + 16 < wide - WALL && block,
    high: Math.max(high, rows.length * pitch),
  };
}

// A title on a spine reads from top to bottom, or upwards when the cases lean, as that brings it closer to level. One that is too long for one line gets two smaller ones.
let ruler = null;
function lines(text, room) {
  ruler = ruler || document.createElement('canvas').getContext('2d');
  ruler.font = "600 19px Jost, 'Segoe UI', sans-serif";
  return ruler.measureText(text).width > room ? 2 : 1;
}
// The colour of the case comes from the title's artwork, dark enough for white letters.
const shells = new Map();
class Spine extends Component {
  componentDidMount() {
    const { t } = this.props,
      url = this.art();
    if (shells.has(t.id) || !url) return;
    palette('spine' + t.id, url).then(({ dk }) => {
      const [hue, rich] = dk.match(/[\d.]+/g);
      shells.set(t.id, 'hsl(' + hue + ',' + (rich < 30 ? 14 : 52) + '%,27%)');
      if (!this.gone) this.forceUpdate();
    });
  }
  componentWillUnmount() {
    this.gone = true;
  }
  art() {
    const { t } = this.props;
    return posterUrl(t, 240) || (t.collage && t.collage[0] && posterUrl(t.collage[0], 240));
  }
  render({ t, tall, up, small }) {
    const url = this.art(),
      p = progress(t),
      long = tall - (small ? 44 : 64);
    return h(
      'span',
      { class: 'l-shell', style: { '--shell': shells.get(t.id) || null } },
      h('span', { class: 'l-art' }, url && h(Pic, { src: url })),
      h(
        'span',
        { class: 'l-label' + (small || lines(t.t, long) > 1 ? ' l-two' : '') + (up ? ' l-up' : ''), style: { width: long + 'px' } },
        h('span', null, t.t),
      ),
      h(
        'span',
        { class: 'l-foot' },
        status(t) === 'Finished' ? icon('check', 20) : p && h('i', null, h('b', { style: { width: p.pct + '%' } })),
      ),
    );
  }
}

class Shelf extends Component {
  constructor(props) {
    super(props);
    this.goal = this.find(props);
    this.out = [{ t: props.list[this.goal] }];
    this.cases = new Map();
    this.state = { top: 0 };
    ['onScroll', 'onPick', 'stop'].forEach((k) => {
      this[k] = this[k].bind(this);
    });
  }
  find(p) {
    return Math.max(
      0,
      p.list.findIndex((t) => t.id === p.sel),
    );
  }
  componentDidMount() {
    this.show(this.goal, true);
    this.props.onPass(this.goal);
  }
  componentWillUnmount() {
    this.stop();
    this.gone = true;
  }
  componentDidUpdate(prev) {
    const p = this.props,
      was = prev.list[this.goal],
      again = p.list !== prev.list && p.choice === prev.choice && !!was && was.id === p.sel;
    // The library was only read again: the shelves stay where they were scrolled to, and a case on its way goes on.
    if (again) {
      const now = new Map(p.list.map((t) => [t.id, t]));
      this.goal = this.find(p);
      this.out.forEach((o) => (o.t = now.get(o.t.id) || o.t));
      this.forceUpdate();
    }
    if (p.list !== prev.list && !again) {
      // Another part of the library, or another order: what is out stays out if it is still here.
      this.goal = this.find(p);
      const t = p.list[this.goal];
      if (this.out.length !== 1 || this.out[0].t !== t) {
        this.out = [{ t }];
        this.forceUpdate();
      }
      this.show(this.goal, true);
      this.setState({ top: this.box().scrollTop });
      p.onPass(this.goal);
    } else if (p.sel !== prev.sel && p.list[this.goal].id !== p.sel) this.go(this.find(p));
    else if (p.high !== prev.high || p.wide !== prev.wide || p.thin !== prev.thin) this.show(this.goal, true);
  }

  /* called by the page */
  near() {
    return this.looking === undefined ? this.goal : this.looking;
  }
  nudge(n) {
    this.go(this.goal + n);
  }
  // Up or down to the case that stands closest on the next shelf.
  line(n) {
    const { places, rows } = this.now,
      from = places[this.goal],
      to = rows[from.row + n];
    if (!to) return;
    const x = from.x + from.w / 2,
      off = (p) => Math.abs(p.x + p.w / 2 - x);
    this.go(places.slice(to[0], to[1] + 1).reduce((a, b) => (off(b) < off(a) ? b : a)).at);
  }
  go(index) {
    const { list } = this.props,
      at = Math.max(0, Math.min(list.length - 1, index)),
      t = list[at];
    if (at === this.goal && this.out.some((o) => o.t === t && !o.back)) return;
    const focused = this.box().contains(document.activeElement);
    this.goal = at;
    const top = this.show(at);
    this.out.forEach((o) => {
      if (o.back) return;
      o.back = true;
      this.fly(o, list.indexOf(o.t), top);
    });
    // Only so many can be on their way back at once.
    this.out = this.out.filter((o) => o.t !== t).slice(-3);
    const mine = { t };
    this.out.push(mine);
    this.setState({}, () => {
      this.fly(mine, at, top);
      if (focused) {
        const el = this.box().querySelector('[data-at="' + at + '"]');
        if (el) el.focus({ preventScroll: true });
      }
    });
    this.props.onPass(at);
    this.props.onRest(t.id);
  }

  /* the shelves */
  box() {
    return this.props.pane.current;
  }
  // Bring a case into view, by as little as it takes, and say where the shelves will come to rest.
  show(at, now) {
    const box = this.box(),
      { places, pitch, high } = this.now,
      y = places[at].row * pitch,
      room = box.clientHeight,
      end = Math.max(0, high - room),
      top = Math.max(0, Math.min(end, y < box.scrollTop ? y : y + pitch > box.scrollTop + room ? y + pitch - room : box.scrollTop));
    this.looking = undefined;
    this.stop();
    this.aim = top;
    if (Math.abs(top - box.scrollTop) < 1) return top;
    if (now || calm) {
      box.scrollTop = top;
      return top;
    }
    // Long distances are shortened, so it never rolls past more than two screens.
    const from = Math.max(top - 2 * room, Math.min(top + 2 * room, box.scrollTop)),
      begun = performance.now();
    const roll = (time) => {
      const k = Math.max(0, Math.min(1, (time - begun) / 420));
      box.scrollTop = from + (top - from) * (1 - Math.pow(1 - k, 3));
      this.rolling = k < 1 ? requestAnimationFrame(roll) : 0;
    };
    this.rolling = requestAnimationFrame(roll);
    return top;
  }
  // Turning the wheel takes over from a shelf that is still rolling to its place.
  stop() {
    cancelAnimationFrame(this.rolling);
    this.rolling = 0;
  }
  onScroll(e) {
    const top = e.currentTarget.scrollTop;
    if (Math.abs(top - this.state.top) > this.now.pitch / 2 || top === 0) this.setState({ top });
    // Scrolling by hand: the letters follow the top shelf that can be read, not the case that is out.
    if (this.rolling || Math.abs(top - this.aim) < 2) return;
    this.aim = NaN;
    const row = this.now.rows[Math.min(this.now.rows.length - 1, Math.round(top / this.now.pitch))];
    this.looking = row[0];
    this.props.onLook(row[0]);
  }
  onPick(e) {
    const el = e.target.closest('.l-spine');
    if (!el) return;
    const at = +el.dataset.at;
    if (at === this.goal) this.props.onOpen(this.props.list[at].id);
    else this.go(at);
  }

  /* the cases that are out */
  // From the gap on the shelf to the place beside it, or back. The case comes straight out first and only then turns.
  fly(o, at, top) {
    const el = this.cases.get(o.t.id),
      done = () => {
        if (!o.back || this.gone) return;
        this.out = this.out.filter((x) => x !== o);
        this.forceUpdate();
      };
    const { places, tall, lean, cos, sin } = this.now,
      { spot, left, above, high } = this.props,
      p = places[at];
    if (!el || !p || calm) {
      done();
      return;
    }
    const y = p.y - top,
      // A case from a shelf that is out of sight goes no further than the edge.
      seen = Math.max(-tall, Math.min(high, y)),
      // The middle of a leaning case, seen from the corner it stands on.
      dx = left + p.x + p.w - (p.w / 2) * cos + (tall / 2) * sin - (spot.x + spot.w / 2),
      dy = above + seen + tall - (p.w / 2) * sin - (tall / 2) * cos - (spot.y + spot.h / 2),
      // While it faces us the spine is half a cover nearer than the middle of the case, which makes it look larger.
      k = (tall / spot.h) * (1 - spot.w / 2 / FAR);
    const pose = (x, y, size, turn, tilt) =>
      'translate(' +
      x.toFixed(1) +
      'px,' +
      y.toFixed(1) +
      'px) rotate(' +
      tilt +
      'deg) scale(' +
      size.toFixed(4) +
      ') perspective(' +
      FAR +
      'px) rotateY(' +
      turn +
      'deg)';
    const frames = [
      { transform: pose(dx, dy, k, 90, lean), easing: 'cubic-bezier(.3,.7,.4,1)' },
      { transform: pose(dx, dy, k * 1.16, 90, lean), offset: 0.3, easing: 'cubic-bezier(.45,.05,.2,1)' },
      { transform: pose(0, 0, 1, TURNED, 0) },
    ];
    if (o.flight) o.flight.onfinish = null;
    if (o.back) {
      frames.reverse();
      frames[0].easing = 'cubic-bezier(.45,.05,.3,1)';
      frames[1].offset = 0.72;
      frames[1].easing = 'ease-in';
      delete frames[2].easing;
    }
    o.flight = el.animate(frames, { duration: o.back ? 560 : 760, fill: 'backwards' });
    o.flight.onfinish = done;
  }

  render({ list, wide, high, thin, small, spot, left, above, pane, stamp }) {
    const same = this.key && [list, wide, high, thin, stamp].every((v, n) => v === this.key[n]);
    if (!same) {
      this.key = [list, wide, high, thin, stamp];
      this.now = stack(list, wide, high, thin, small);
      this.drawn = new Map();
    }
    const { places, rows, pitch, tall, lean, block } = this.now,
      from = Math.max(0, Math.floor(this.state.top / pitch) - 2),
      to = Math.min(rows.length, Math.ceil((this.state.top + high) / pitch) + 2),
      some = rows.length ? places.slice(rows[Math.min(from, rows.length - 1)][0], rows[to - 1][1] + 1) : [],
      gone = new Set(this.out.map((o) => o.t.id)),
      picked = list[this.goal];
    // What is out is drawn as it is now, not as it was when it was picked.
    const current = new Map(list.map((t) => [t.id, t]));
    return [
      h(
        'div',
        {
          key: 'shelves',
          class: 'scroll l-shelves',
          ref: pane,
          style: { top: above + 'px', left: left + 'px', height: high + 'px' },
          onScroll: this.onScroll,
          onWheel: this.stop,
          onClick: this.onPick,
        },
        h(
          'div',
          { class: 'l-bookcase', style: { width: wide + 'px', height: this.now.high + 'px' } },
          several(Math.max(rows.length, Math.round(high / pitch)), (n) =>
            h('i', { key: 'b' + n, class: 'l-board', style: { top: (n + 1) * pitch - BOARD + 'px', height: BOARD + 'px' } }),
          ),
          block && h('i', { key: 'end', class: 'l-block', style: { left: block.x + 'px', top: block.y + 'px', height: block.h + 'px' } }),
          some.map(({ t, at, x, y, w }) => {
            const on = t === picked,
              key = [on, gone.has(t.id)].join();
            const was = this.drawn.get(t.id);
            if (was && was.key === key) return was.node;
            const node = h(
              'button',
              {
                key: t.id,
                'data-at': at,
                class: 'l-spine' + (gone.has(t.id) ? ' l-gap' : '') + (on ? ' on' : ''),
                style: {
                  transform: lean ? 'rotate(' + lean + 'deg)' : null,
                  left: x + 'px',
                  top: y + 'px',
                  width: w + 'px',
                  height: tall + 'px',
                },
                'aria-label': t.t,
                'aria-pressed': String(on),
                tabIndex: on ? 0 : -1,
              },
              h('span', { class: 'l-body' }, h(Spine, { small, t, tall, up: lean > 0 })),
            );
            this.drawn.set(t.id, { key, node });
            return node;
          }),
        ),
      ),
      this.out.map((o) => {
        const t = current.get(o.t.id) || o.t,
          p = places.find((x) => x.t.id === t.id),
          deep = Math.round(((p ? p.w : 50) * spot.h) / tall);
        return h(
          'div',
          {
            key: 'out' + t.id,
            class: 'l-case' + (o.back ? ' l-back-in' : ''),
            ref: (el) => (el ? this.cases.set(t.id, el) : this.cases.delete(t.id)),
            'data-id': o.back ? null : t.id,
            style: {
              left: spot.x + 'px',
              top: spot.y + 'px',
              width: spot.w + 'px',
              height: spot.h + 'px',
              '--deep': deep + 'px',
              '--half': spot.w / 2 + 'px',
              transform: 'perspective(' + FAR + 'px) rotateY(' + TURNED + 'deg)',
            },
          },
          h(
            'button',
            { class: 'l-front', 'aria-label': 'Open ' + t.t, tabIndex: o.back ? -1 : 0, onClick: () => !o.back && this.props.onOpen(t.id) },
            h(Poster, { t, bar: true, now: true }),
          ),
          h(
            'span',
            { class: 'l-side', 'aria-hidden': 'true' },
            h(
              'span',
              { class: 'l-fit', style: { width: (p ? p.w : 50) + 'px', height: tall + 'px', transform: 'scale(' + spot.h / tall + ')' } },
              h(Spine, { small, t, tall, up: lean > 0 }),
            ),
          ),
        );
      }),
    ];
  }
}
// The shapes of the shelves while they load.
const ghostShelf = ({ wide, high, thin, small, left, above, spot }) => {
  const { pitch, tall, base, lean, cos, sin } = stack([], wide, high, thin, small),
    each = Math.floor((wide - 2 * WALL - tall * sin) / (base / cos));
  return [
    h('i', {
      key: 'c',
      class: 'pulse',
      style: {
        position: 'absolute',
        left: spot.x + 'px',
        top: spot.y + 'px',
        width: spot.w + 'px',
        height: spot.h + 'px',
        borderRadius: '8px',
      },
    }),
    several(Math.round(high / pitch), (r) =>
      h(
        'div',
        { key: r, class: 'l-ghosts', style: { left: left + WALL + 'px', top: above + (r + 1) * pitch - BOARD - tall + 'px' } },
        several(each, (i) =>
          h('i', {
            key: i,
            class: 'pulse',
            style: {
              left: ((i + 1) * base) / cos - base + 'px',
              width: base - 3 + 'px',
              height: tall + 'px',
              transform: 'rotate(' + lean + 'deg)',
              animationDelay: (r + i) * 40 + 'ms',
            },
          }),
        ),
      ),
    ),
  ];
};
