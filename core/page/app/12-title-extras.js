// The scenes of a film, and what comes with a title beside it. Both are rows of pictures, each of which starts something.
const MINUTE = 60 * TICKS;
const EXTRAS = {
  BehindTheScenes: 'Behind the scenes',
  DeletedScene: 'Deleted scene',
  Interview: 'Interview',
  Scene: 'Scene',
  Sample: 'Sample',
  Featurette: 'Featurette',
  Short: 'Short film',
  Clip: 'Clip',
  Trailer: 'Trailer',
};

// The small pictures that a player shows over its bar, if the server has made them: a hundred and more on one sheet, a few seconds apart.
// They are of the version that is played first.
const sheetsOf = ({ Id, Trickplay: all = {}, MediaSources: l = [] }) => {
  const source = all[(l[0] || {}).Id] ? l[0].Id : Object.keys(all)[0],
    sizes = Object.values(all[source] || {}).sort((a, b) => a.Width - b.Width),
    one = sizes.find((x) => x.Width >= 300) || sizes[sizes.length - 1];
  return one && { ...one, id: Id, source };
};
// Where on which sheet the one for a moment is.
const onSheet = (s, ticks) => {
  const n = Math.max(0, Math.min(s.ThumbnailCount - 1, Math.floor(ticks / (TICKS / 1000) / s.Interval))),
    each = s.TileWidth * s.TileHeight,
    at = n % each;
  return {
    url: api().getUrl('Videos/' + s.id + '/Trickplay/' + s.Width + '/' + Math.floor(n / each) + '.jpg', {
      MediaSourceId: s.source,
      ApiKey: api().accessToken(),
    }),
    x: (at % s.TileWidth) * s.Width,
    y: Math.floor(at / s.TileWidth) * s.Height,
  };
};
// A sheet is large, so they are read one after the other, and only the last one is kept, for as long as something still waits for one.
const sheets = { line: Promise.resolve(), waiting: 0, url: '', image: null };
const sheet = (url, wanted) => {
  sheets.waiting++;
  sheets.line = sheets.line.then(async () => {
    if (wanted() && sheets.url !== url)
      try {
        const img = new Image();
        img.src = url;
        await img.decode();
        Object.assign(sheets, { url, image: img });
      } catch (e) {
        Object.assign(sheets, { url: '', image: null });
      }
    const { image: it } = sheets;
    if (!--sheets.waiting) Object.assign(sheets, { url: '', image: null });
    return it;
  });
  return sheets.line;
};
// One picture from a sheet, cut out so that the rest of it need not stay in memory. It is only read once the row is moved to it.
class Glimpse extends Component {
  constructor() {
    super();
    this.at = createRef();
  }
  componentDidMount() {
    this.near = new IntersectionObserver(
      (seen) => {
        if (!seen.some((x) => x.isIntersecting)) return;
        this.near.disconnect();
        this.draw();
      },
      { rootMargin: '0px 400px' },
    );
    this.near.observe(this.at.current);
  }
  async draw() {
    const { from, ticks } = this.props,
      { url, x, y } = onSheet(from, ticks),
      img = await sheet(url, () => !this.gone),
      box = this.at.current;
    if (!img || this.gone || !box) return;
    box.getContext('2d').drawImage(img, x, y, from.Width, from.Height, 0, 0, box.width, box.height);
    box.classList.remove('wait');
  }
  componentWillUnmount() {
    this.gone = true;
    this.near.disconnect();
  }
  render({ from }) {
    return h('canvas', { ref: this.at, class: 'wait', width: from.Width, height: from.Height });
  }
}

const into = (ticks) => (ticks < MINUTE / 2 ? 'The beginning' : length(ticks) + ' in');
// Where a film can be started: its chapters. A film without them has one every 5 or 10 minutes, if there are pictures to choose by.
const scenesOf = (info) => {
  const { Id, Chapters: all = [], RunTimeTicks: whole = 0 } = info,
    from = sheetsOf(info);
  if (all.length > 1)
    return all.map((c, i) => ({
      at: c.StartPositionTicks,
      name: c.Name || 'Chapter ' + (i + 1),
      about: into(c.StartPositionTicks),
      pic: c.ImageTag && image(Id, 'Chapter/' + i, c.ImageTag, { fillWidth: 400, fillHeight: 226 }),
      from,
    }));
  const step = (whole > 60 * MINUTE ? 10 : 5) * MINUTE;
  return from && whole > 2 * step ? several(Math.ceil(whole / step), (i) => ({ at: i * step, name: into(i * step), from })) : [];
};
// How far the film is in each of them. now: where it was stopped.
const inScenes = (scenes, whole, now) =>
  scenes.map((s, i) => {
    const end = i + 1 < scenes.length ? scenes[i + 1].at : whole;
    return { ...s, here: now > 0 && now >= s.at && now < end && Math.max(4, ((now - s.at) / (end - s.at)) * 100) };
  });

// One that starts something. pic: its picture. without: what is in its place when there is none.
const Start = ({ name, about, pic, from, at, without, here, onClick }) =>
  h(
    'div',
    { class: 'ep' + (here ? ' now' : '') },
    h(
      'button',
      { class: 'go', 'aria-label': 'Play ' + joined([name, about]), onClick },
      h(
        'span',
        { class: 'pic' },
        pic ? h(Pic, { src: pic, lazy: true }) : from ? h(Glimpse, { from, ticks: at }) : h('span', { class: 'l-without' }, without),
        here && h('span', { class: 'track' }, h('i', { style: { width: here + '%' } })),
        h('span', { class: 'l-go' }, h('b', null, icon('play', 20), 'Play')),
      ),
    ),
    h('span', { class: 't' }, name),
    h('span', { class: 's' }, about && whole(about)),
  );
