// One episode, opened under the row: its picture, everything about it, and its own Play button, audio and subtitles.
class Episode extends Component {
  constructor() {
    super();
    this.state = { info: null };
  }
  componentDidMount() {
    const { e, userId, onReady } = this.props,
      show = (info) => !this.gone && this.setState({ info }, onReady);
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
      ['Writer', people(info, 'Writer')],
      ['Guests', people(info, 'GuestStar')],
      ['Video', video && (video.DisplayTitle || video.Codec)],
    ].filter((f) => f[1]);
  }
  render({ e, ultra, pic, small, choices, onPlay, onClose }, { info }) {
    const at = (e.UserData || {}).PlaybackPositionTicks || 0,
      missing = e.LocationType === 'Virtual';
    return h(
      'div',
      { class: 'l-episode', role: 'group', 'aria-label': e.Name },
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
            !ultra &&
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
        !ultra &&
          info &&
          info.CanDownload &&
          !missing &&
          h('button', { class: 'second hv l-save', onClick: () => saveFiles([info]) }, 'Download'),
      ),
      info &&
        h(
          'div',
          { class: 'l-story' },
          h(
            'div',
            { class: 'l-named' },
            h('h3', null, e.Name),
            h('button', { class: 'second hv l-close', onClick: onClose }, icon('up', 18), h('span', null, 'Close')),
          ),
          h(
            'dl',
            { class: 'l-known' },
            this.facts().map(([n, v]) => h('div', { key: n }, h('dt', null, n), h('dd', null, v))),
          ),
          !missing && h('div', { class: 'choices' }, choices(info)),
          h('p', { class: 'l-plot' }, info.Overview || e.Overview || 'No description.'),
          h(
            'dl',
            { class: 'l-credits' },
            this.credits().map(([n, v]) => h('div', { key: n }, h('dt', null, n), h('dd', null, v))),
          ),
        ),
    );
  }
}
