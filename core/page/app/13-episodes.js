// Episodes on their own, away from their series: those that a search finds, and favourites.
class EpisodeGrid extends Component {
  constructor() {
    super();
    this.state = { tags: {} };
    this.asked = new Set();
  }
  componentDidMount() {
    this.componentDidUpdate({});
  }
  // Favourites are known from adding up every episode, which leaves the pictures out.
  async componentDidUpdate(prev) {
    const { list, userId } = this.props;
    if (prev.list === list) return;
    const ids = list.filter((e) => !e.ImageTags && !this.asked.has(e.Id)).map((e) => e.Id);
    if (!ids.length) return;
    ids.forEach((id) => this.asked.add(id));
    const parts = several(Math.ceil(ids.length / QUEUE), (n) => ids.slice(n * QUEUE, (n + 1) * QUEUE).join());
    try {
      const found = await Promise.all(
          parts.map((Ids) => get('Items', { userId, Ids, EnableImageTypes: 'Primary', ImageTypeLimit: 1, EnableTotalRecordCount: false })),
        ),
        tags = {};
      found.forEach(({ Items }) => Items.forEach((e) => (tags[e.Id] = (e.ImageTags || {}).Primary)));
      if (!this.gone) this.setState((s) => ({ tags: { ...s.tags, ...tags } }));
    } catch (e) {
      console.warn('Lounge could not read the pictures of the episodes.', e);
    }
  }
  componentWillUnmount() {
    this.gone = true;
  }
  render({ list, onOpen }, { tags }) {
    return h(
      'div',
      { class: 'scroll' },
      h(
        'div',
        { class: 'grid l-stills' },
        list.map((e) => {
          const tag = e.ImageTags ? e.ImageTags.Primary : tags[e.Id],
            u = e.UserData || {},
            pct = u.PlaybackPositionTicks && e.RunTimeTicks ? (u.PlaybackPositionTicks / e.RunTimeTicks) * 100 : 0;
          return h(
            'button',
            { key: e.Id, 'data-ep': e.Id, class: 'tile', onClick: () => onOpen(e) },
            h(
              'span',
              { class: 'pic' },
              tag ? h(Pic, { src: image(e.Id, 'Primary', tag, { fillWidth: 480, fillHeight: 270 }), lazy: true }) : icon('film', 30),
              pct > 0 && h('span', { class: 'track' }, h('i', { style: { width: pct + '%' } })),
            ),
            h('span', { class: 't' }, e.Name),
            h('span', { class: 's' }, joined([e.SeriesName, epCode(e)])),
            h(
              'span',
              { class: 's' },
              pct ? length(e.RunTimeTicks - u.PlaybackPositionTicks) + ' left' : u.Played ? 'Watched' : length(e.RunTimeTicks),
            ),
          );
        }),
      ),
    );
  }
}
