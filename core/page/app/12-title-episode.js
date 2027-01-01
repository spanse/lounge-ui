// Where everything about an episode will be, as empty outlines. They have the space from the start, so opening one moves nothing.
// shown: only among the episodes, but the space is kept everywhere.
const Frames = ({ shown, basic, downloads }) => {
  const frame = (cls) => h('i', { class: 'l-frame ' + cls });
  return h(
    'div',
    { class: 'l-frames' + (shown ? '' : ' l-unseen'), 'aria-hidden': 'true' },
    h(
      'div',
      { class: 'l-screen' },
      frame('at-pic'),
      frame('at-play'),
      !basic && h('div', { class: 'l-also' }, downloads && frame('at-also'), frame('at-also')),
    ),
    h(
      'div',
      { class: 'l-story' },
      h('div', { class: 'l-named' }, frame('at-name'), frame('at-close')),
      frame('at-facts'),
      h('div', { class: 'choices' }, frame('at-choice'), frame('at-choice')),
      frame('l-about'),
      frame('at-people'),
    ),
  );
};

// One episode, opened under the row: its picture, everything about it, and its own Play button, audio and subtitles.
class Episode extends Component {
  constructor() {
    super();
    this.state = { info: null, level: null };
  }
  componentDidMount() {
    const { e, userId } = this.props,
      show = (info) => !this.gone && this.setState({ info });
    // Without the rest, what the row already knows is still worth showing.
    get('Items/' + e.Id, { userId }).then(show, () => show(e));
  }
  // Once it has been played, Jellyfin may start it with other audio and subtitles.
  componentDidUpdate(prev) {
    const { e, userId, stamp } = this.props;
    if (prev.stamp !== stamp)
      get('Items/' + e.Id, { userId }).then(
        (info) => !this.gone && this.setState({ info }),
        (x) => console.warn('Lounge could not read that episode again.', x),
      );
  }
  componentWillUnmount() {
    this.gone = true;
  }
  facts() {
    const { e } = this.props,
      left = e.RunTimeTicks ? e.RunTimeTicks - ((e.UserData || {}).PlaybackPositionTicks || 0) : 0;
    return [
      ['Season', e.ParentIndexNumber === 0 ? 'Specials' : e.ParentIndexNumber],
      ['Episode', e.IndexNumber],
      ['Aired', e.PremiereDate && new Date(e.PremiereDate).toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' })],
      ['Length', length(e.RunTimeTicks)],
      ['Rating', e.CommunityRating ? e.CommunityRating.toFixed(1) + ' / 10' : ''],
      ['Ends', left > 0 && clock(Date.now() + left / 10000)],
    ].map(([n, v]) => [n, v || '\u2013']);
  }
  credits() {
    const { info } = this.state,
      src = (info.MediaSources || [])[0],
      video = streams(src, 'Video')[0];
    return [
      ['Director', people(info, 'Director')],
      ['Video', video && (video.DisplayTitle || video.Codec)],
      ['Writer', people(info, 'Writer')],
      ['Guests', people(info, 'GuestStar')],
    ].map(([n, v]) => [n, v || '\u2013']);
  }
  // What is not needed to watch it.
  more(missing) {
    const { e, advanced, userId, onPlay, onSave, onDone, onError } = this.props,
      { info, level } = this.state,
      scenes = (info.Chapters || []).length > 1 ? scenesOf(info) : [],
      row = (key, text, act) => h('button', { key, class: 'hv', onClick: act }, text);
    return h(
      Menu,
      { key: 'more', name: 'More for this episode', label: 'More...', up: true, onOpen: () => this.setState({ level: null }) },
      (shut) => {
        const last = (act) => () => {
            shut();
            act();
          },
          back = h('button', { key: 'b', class: 'hv up', onClick: () => this.setState({ level: null }) }, 'Back');
        if (level === 'scenes')
          return [
            back,
            ...scenes.map((x) =>
              row(
                x.at,
                [h('span', null, x.name), h('span', { class: 'n' }, x.about)],
                last(() => onPlay(x.at)),
              ),
            ),
          ];
        if (level === 'playlist')
          return [
            back,
            h(AddTo, { key: 'to', what: 'playlist', t: { id: e.Id }, userId, onError, onDone: (text) => last(() => onDone(text))() }),
          ];
        return [
          scenes.length > 0 && row('scenes', 'Start from a scene', () => this.setState({ level: 'scenes' })),
          row('s', (e.UserData || {}).IsFavorite ? 'Remove from favourites' : 'Add to favourites', last(onSave)),
          !missing && row('p', 'Add to playlist', () => this.setState({ level: 'playlist' })),
          advanced &&
            row(
              'j',
              'Open in Jellyfin',
              last(() => inJellyfin(e.Id)),
            ),
        ];
      },
    );
  }
  render({ e, basic, pic, small, choices, onPlay, onClose }, { info }) {
    const at = (e.UserData || {}).PlaybackPositionTicks || 0,
      missing = e.LocationType === 'Virtual',
      menus = info && !missing ? choices(info).filter(Boolean) : [];
    return h(
      'div',
      { class: 'l-episode' + (info ? ' l-full' : ''), role: 'group', 'aria-label': e.Name },
      h(
        'div',
        { class: 'l-screen' },
        h(
          'span',
          { class: 'pic', style: small && { backgroundImage: 'url("' + small + '")' } },
          pic && h(Pic, { src: pic }),
          at > 0 && e.RunTimeTicks && h('span', { class: 'track' }, h('i', { style: { width: (at / e.RunTimeTicks) * 100 + '%' } })),
        ),
        h(
          'div',
          { class: 'acts' },
          h(
            'button',
            { class: 'play', disabled: missing, onClick: () => onPlay(at) },
            !missing && icon('play'),
            h('span', null, missing ? 'Not in your library' : at ? 'Resume, ' + length(e.RunTimeTicks - at) + ' left' : 'Play episode'),
          ),
          at > 0 &&
            !basic &&
            h(
              'button',
              {
                class: 'second hv round',
                'aria-label': 'Play from the start',
                title: 'Play from the start',
                onClick: () => onPlay(0),
              },
              icon('restart'),
            ),
        ),
        !basic &&
          info &&
          h(
            'div',
            { class: 'l-also' },
            info.CanDownload && !missing && h('button', { class: 'second hv', onClick: () => saveFiles([info]) }, 'Download'),
            this.more(missing),
          ),
      ),
      info &&
        h(
          'div',
          { class: 'l-story' },
          h(
            'div',
            { class: 'l-named' },
            h(Name, { text: e.Name, tag: 'h3', cls: 'l-epname', least: 21 }),
            h('button', { class: 'second hv l-close', onClick: onClose }, icon('up', 18), h('span', null, 'Close')),
          ),
          h(
            'dl',
            { class: 'l-known' },
            this.facts().map(([n, v]) => h('div', { key: n }, h('dt', null, n), h('dd', null, v))),
          ),
          h('div', { class: 'choices' + (menus.length > 2 ? ' l-three' : '') }, menus),
          h(About, { text: info.Overview || e.Overview }),
          h(
            'dl',
            { class: 'l-credits' },
            this.credits().map(([n, v]) => h('div', { key: n, title: n + ': ' + v }, h('dt', null, n), h('dd', null, v))),
          ),
        ),
    );
  }
}
