// What is behind the page: blurred artwork, or the moving WebGL background in tank.js.
class Scene extends Component {
  constructor() {
    super();
    this.box = createRef();
  }
  componentDidMount() {
    this.put();
  }
  shouldComponentUpdate(next) {
    if (next.canvas !== this.props.canvas) this.put(next.canvas);
    return false;
  }
  componentWillUnmount() {
    clearTimeout(this.timer);
  }
  put(canvas = this.props.canvas) {
    if (!canvas) return;
    const box = this.box.current;
    box.appendChild(canvas);
    clearTimeout(this.timer);
    // Once the new one has faded in, the ones underneath can go.
    this.timer = setTimeout(() => {
      while (box.firstChild !== canvas) box.firstChild.remove();
    }, 800);
  }
  render() {
    return h('div', { class: 'scene', ref: this.box });
  }
}

// The WebGL background. It bends and blurs the picture behind every glass panel, so it needs their positions.
class Tank extends Component {
  constructor() {
    super();
    this.box = createRef();
    this.froth = createRef();
  }
  shouldComponentUpdate() {
    return false;
  }
  componentDidMount() {
    froth.mount(this.froth.current);
    if (
      !tank.start(this.box.current, (e) => {
        console.warn('Lounge stopped the tank.', e);
        this.lost();
      })
    ) {
      this.lost();
      return;
    }
    document.documentElement.classList.add('lounge-tank');
    let list = [],
      at = 0;
    const tint = (el) =>
      el.closest('.panel') === el ? 0.5 : el.classList.contains('side') ? 0.66 : /list|kinds|sources|notes/.test(el.className) ? 0.5 : 0.62;
    tank.panels(() => {
      const now = performance.now(),
        root = document.getElementById('lounge');
      if (!root || root.querySelector('.watching')) return [];
      if (now - at > (moves.running ? 30 : 160)) {
        at = now;
        list = Array.from(root.querySelectorAll('.glass:not(.arrow):not(.round)'))
          .filter((el) => !el.closest('.ghost') && el.offsetWidth && getComputedStyle(el).visibility !== 'hidden')
          .map((el) => ({
            el,
            bar: el.closest('.bar'), // fades out on a title's page
            page: el.closest('.title'), // scrolls, and what is above it cannot be seen
            r: parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0,
            tint: tint(el),
            size: el.offsetWidth * el.offsetHeight,
          }))
          .sort((a, b) => b.size - a.size)
          .slice(0, 14);
      }
      const seen = [];
      for (const p of list) {
        const b = p.el.getBoundingClientRect();
        if (b.width && b.bottom > 0 && b.top < innerHeight)
          seen.push({
            x: b.left,
            y: b.top,
            w: b.width,
            h: b.height,
            r: p.r,
            top: p.page ? p.page.getBoundingClientRect().top : 0,
            tint: p.tint,
            seen: p.bar ? +getComputedStyle(p.bar).opacity : moves.seen(p.el),
          });
      }
      return seen;
    });
  }
  lost() {
    document.documentElement.classList.remove('lounge-tank');
    this.props.onLost();
  }
  componentWillUnmount() {
    tank.stop();
    document.documentElement.classList.remove('lounge-tank');
  }
  render() {
    return h('div', { class: 'scene' }, h('canvas', { ref: this.box }), h('canvas', { ref: this.froth, class: 'froth' }));
  }
}
