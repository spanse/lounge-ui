// Sorting, and the letters down the right side.
const SORTS = {
  'A to Z': { of: (t) => t.sort },
  Rating: { of: (t) => t.r, down: true },
  Year: { of: (t) => t.y, down: true },
  // A new episode makes a series new again.
  Added: { of: (t) => (t.fresh > t.added ? t.fresh : t.added), down: true },
};
const MORE = {
  'Your rating': { of: (t) => t.mine, down: true },
  'Audience rating': { same: 'Rating' },
  'Critic rating': { of: (t) => t.critic, down: true },
  'Last watched': { of: (t) => t.seen, down: true },
  'Release date': { of: (t) => t.released, down: true },
  Length: { of: (t) => (t.film ? t.ticks : null), down: true },
  'Time left': { of: ticksLeft },
};
const sortOf = (name) => SORTS[name] || MORE[name];
const order = new Intl.Collator(undefined, { numeric: true });
const alphabet = (a, b) => order.compare(a.sort, b.sort);
// Titles without the value being sorted by go last, whichever way round it is.
function sorter(name, flip) {
  const { of, down } = sortOf(name),
    way = !!down === !!flip ? 1 : -1;
  if (name === 'A to Z') return (a, b) => way * alphabet(a, b);
  return (a, b) => {
    const x = of(a),
      y = of(b);
    if (!x || !y) return (x ? 0 : 1) - (y ? 0 : 1) || alphabet(a, b);
    return x === y ? alphabet(a, b) : way * (x < y ? -1 : 1);
  };
}

/* the letters down the right side */
const LETTERS = ['#'].concat('ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''));
const letterOf = (t) => {
  if (t.letter) return t.letter;
  const c = t.sort.normalize('NFD').charAt(0).toUpperCase();
  return (t.letter = c >= 'A' && c <= 'Z' ? c : '#');
};
// Click a letter or drag along them. The current one is marked directly, so a spinning carousel is not redrawn for it.
class Letters extends Component {
  constructor() {
    super();
    this.box = createRef();
    this.press = (e) => {
      if (this.stop) return;
      this.stop = follow(e, this.pull, this.drop);
      if (!this.stop) return;
      const r = this.box.current.getBoundingClientRect();
      this.x = r.left + r.width / 2;
      e.preventDefault();
      this.to(e.target.closest('button'));
    };
    this.pull = (e) => {
      if (e.buttons !== 1) {
        this.drop();
        return;
      }
      const el = document.elementFromPoint(this.x, e.clientY);
      this.to(el && el.closest && el.closest('.letters button'));
    };
    this.drop = () => {
      if (this.stop) this.stop();
      this.stop = this.last = null;
    };
  }
  componentDidMount() {
    this.mark(this.props.at());
  }
  componentDidUpdate() {
    this.now = null;
    this.mark(this.props.at());
  }
  componentWillUnmount() {
    this.drop();
  }
  to(b) {
    if (!b || b.disabled || b === this.last) return;
    this.last = b;
    this.props.onJump(this.props.list.findIndex((t) => letterOf(t) === b.textContent));
  }
  mark(at) {
    // The carousel can still report where it is while both are being taken away.
    if (!this.box.current) return;
    const t = this.props.list[at],
      now = t && letterOf(t);
    if (!now || now === this.now) return;
    this.now = now;
    for (const b of this.box.current.children) {
      if (b.textContent === now) b.setAttribute('aria-current', 'true');
      else b.removeAttribute('aria-current');
    }
  }
  render({ list, flip }) {
    const have = new Set(list.map(letterOf)),
      l = flip ? LETTERS.slice().reverse() : LETTERS;
    return h(
      'div',
      {
        class: 'letters',
        ref: this.box,
        role: 'group',
        'aria-label': 'Jump to a letter',
        onMouseDown: this.press,
        onPointerDown: this.press,
        onClick: (e) => {
          if (!e.detail) {
            this.last = null;
            this.to(e.target.closest('button'));
          }
        },
      },
      l.map((c) => h('button', { key: c, disabled: !have.has(c), 'aria-label': c === '#' ? 'Numbers and symbols' : c }, c)),
    );
  }
}
