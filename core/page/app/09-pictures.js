// Posters and other pictures, and the shapes shown while they load.
// Pictures are fetched ahead of when they are needed and fade in once they can be drawn.
const loaded = new Set(),
  warming = new Map();
function warm(url) {
  if (loaded.has(url)) return Promise.resolve();
  if (!warming.has(url))
    warming.set(
      url,
      new Promise((resolve) => {
        const img = new Image();
        const done = () => {
          loaded.add(url);
          warming.delete(url);
          resolve();
        };
        img.onerror = () => {
          warming.delete(url);
          resolve();
        };
        img.onload = () => (img.decode ? img.decode().then(done, done) : done());
        img.src = url;
      }),
    );
  return warming.get(url);
}
function Pic({ src, lazy }) {
  return h('img', {
    key: src,
    src,
    alt: '',
    class: loaded.has(src) ? '' : 'wait',
    loading: lazy ? 'lazy' : 'eager',
    decoding: 'async',
    draggable: false,
    onLoad: (e) => {
      loaded.add(src);
      e.target.classList.remove('wait');
    },
  });
}
function Poster({ t, height, bar, now }) {
  const url = posterUrl(t, height),
    p = bar && progress(t);
  const collage = !url && t.collage && t.collage.length > (t.playlist ? 0 : 1) && t.collage.slice(0, 4);
  return h(
    'span',
    { class: 'poster' },
    url
      ? h(Pic, { src: url, lazy: !now })
      : collage
        ? h(
            'span',
            { class: 'collage n' + collage.length },
            collage.map((c) => h('span', { key: c.id }, h(Pic, { src: posterUrl(c, 360), lazy: !now }))),
          )
        : h('span', { class: 'name' }, t.t),
    p && h('span', { class: 'track' }, h('i', { style: { width: p.pct + '%' } })),
  );
}

// Holds a page or section back behind a loading animation until its pictures are ready, then fades it in.
class Gate extends Component {
  constructor(props) {
    super(props);
    this.begin(props);
  }
  componentDidMount() {
    this.componentDidUpdate({});
  }
  // Reports when the content is on the page.
  componentDidUpdate(prev) {
    const { id, onShow } = this.props;
    if (prev.id !== id) this.told = false;
    if (this.open && !this.told) {
      this.told = true;
      if (onShow) onShow(this.base.querySelector('.real'));
    }
  }
  componentWillUnmount() {
    this.turn = null;
  }
  shouldComponentUpdate(p) {
    if (p.id !== this.props.id || (p.wait !== this.props.wait && !this.open)) this.begin(p);
    return true;
  }
  begin({ urls, wait, now }) {
    const turn = (this.turn = {});
    this.open = !wait && (now || urls.every((u) => loaded.has(u)));
    if (this.open || wait) return;
    // Never hold a page for long: slow pictures fade in on their own.
    Promise.race([Promise.all(urls.map(warm)), new Promise((r) => setTimeout(r, 4000))]).then(() => {
      if (this.turn === turn) {
        this.open = true;
        this.forceUpdate();
      }
    });
  }
  render({ ghost, inline, children }) {
    return h(
      'div',
      { class: 'gate' + (inline ? ' inline' : '') + (this.open ? ' open' : '') },
      h('div', { class: 'real', key: 'real', 'aria-busy': String(!this.open) }, children),
      !this.open && h('div', { class: 'ghost', key: 'ghost', role: 'status', 'aria-label': 'Loading' }, ghost),
    );
  }
}
// A wide picture for a small place: what is behind a film or a series here, or the picture of an episode.
const still = (i, titles) => {
  const t = titles && titles.get(i.Id),
    tag = i.ImageTags && i.ImageTags.Primary,
    size = { fillWidth: 320, fillHeight: 180 };
  if (t && t.backdrop) return image(t.id, 'Backdrop/0', t.backdrop, size);
  return tag ? image(i.Id, 'Primary', tag, size) : null;
};
const pulse = (cls, i, style) => h('i', { key: i, class: 'pulse ' + cls, style: { ...style, animationDelay: i * 90 + 'ms' } });

// A mouse wheel moves the row it is over sideways, and the page behind it stays put.
function sideways(e) {
  const el = e.currentTarget,
    room = el.scrollWidth - el.clientWidth;
  if (room < 2 || e.ctrlKey) return;
  e.preventDefault();
  e.stopPropagation();
  if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
    el.scrollLeft += e.deltaX;
    return;
  }
  const from = el.glide ? el.glide.to : el.scrollLeft;
  const g = el.glide || (el.glide = { at: el.scrollLeft });
  g.to = Math.max(0, Math.min(room, from + e.deltaY * (e.deltaMode === 1 ? 34 : 1) * 1.6));
  if (g.on) return;
  g.on = true;
  const move = () => {
    g.at += (g.to - g.at) * 0.2;
    if (Math.abs(g.to - g.at) < 0.6) {
      el.scrollLeft = g.to;
      el.glide = null;
      return;
    }
    el.scrollLeft = g.at;
    requestAnimationFrame(move);
  };
  requestAnimationFrame(move);
}
