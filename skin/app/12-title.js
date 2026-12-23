// A title's own page.
const send = (type, path, query, body) =>
  api().ajax({ type, url: api().getUrl(path, query), ...(body ? { data: JSON.stringify(body), contentType: 'application/json' } : {}) });
const size = (b) => (b > 1e9 ? (b / 1e9).toFixed(1) + ' GB' : Math.round(b / 1e6) + ' MB');
const streams = (source, type) => ((source && source.MediaStreams) || []).filter((s) => s.Type === type);
const clock = (time) => new Date(time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const people = (info, type) =>
  (info.People || [])
    .filter((p) => p.Type === type)
    .map((p) => p.Name)
    .filter((n, i, a) => a.indexOf(n) === i)
    .slice(0, 5)
    .join(', ');
const outside = (url) => {
  if (window.NativeShell && window.NativeShell.openUrl) window.NativeShell.openUrl(url, '_blank');
  else window.open(url, '_blank', 'noopener');
};

// Adding to a playlist or collection, either an existing one or a new one.
class AddTo extends Component {
  constructor() {
    super();
    this.state = { lists: null, name: '' };
  }
  componentDidMount() {
    get('Items', {
      userId: this.props.userId,
      Recursive: true,
      IncludeItemTypes: this.props.what === 'playlist' ? 'Playlist' : 'BoxSet',
      SortBy: 'SortName',
      EnableTotalRecordCount: false,
      EnableImages: false,
    }).then(
      (r) => this.setState({ lists: r.Items }),
      () => this.setState({ lists: [] }),
    );
  }
  async add(list) {
    const { what, t, userId, onDone, onError } = this.props,
      name = this.state.name.trim();
    if (!list && !name) return;
    try {
      if (what === 'playlist')
        await (list
          ? send('POST', 'Playlists/' + list.Id + '/Items', { ids: t.id, userId })
          : send('POST', 'Playlists', null, { Name: name, Ids: [t.id], UserId: userId, MediaType: 'Video' }));
      else
        await (list ? send('POST', 'Collections/' + list.Id + '/Items', { ids: t.id }) : send('POST', 'Collections', { name, ids: t.id }));
      onDone('Added to ' + (list ? list.Name : name) + '.', what);
    } catch (e) {
      onError('Could not add it to that ' + what + '.', e);
    }
  }
  render({ what }, { lists, name }) {
    return h(
      'div',
      { class: 'adder' },
      h(
        'form',
        {
          onSubmit: (e) => {
            e.preventDefault();
            this.add();
          },
        },
        h('input', {
          'aria-label': 'New ' + what,
          placeholder: 'New ' + what,
          value: name,
          autocomplete: 'off',
          onInput: (e) => this.setState({ name: e.target.value }),
        }),
        h('button', { class: 'hv', type: 'submit', disabled: !name.trim() }, 'Create'),
      ),
      lists
        ? lists.map((l) => h('button', { key: l.Id, class: 'hv', onClick: () => this.add(l) }, l.Name))
        : several(3, (i) => pulse('text', i)),
    );
  }
}

// A bubble that says More... and slides open to the right to show what is in it.
class Tray extends Component {
  constructor() {
    super();
    this.state = { at: '' };
  }
  componentWillUnmount() {
    clearTimeout(this.folding);
  }
  flip() {
    const open = this.state.at !== 'open';
    clearTimeout(this.folding);
    if (closeMenu) closeMenu();
    this.setState({ at: open ? 'open' : 'shut' });
    if (!open) this.folding = setTimeout(() => this.setState({ at: '' }), calm ? 0 : 340);
    if (this.props.onFlip) this.props.onFlip(open);
  }
  render({ name, children }, { at }) {
    return h(
      'div',
      { class: 'l-tray ' + (at || 'none'), role: 'group', 'aria-label': name },
      h(
        'button',
        { class: 'l-open hv', 'aria-expanded': String(at === 'open'), onClick: () => this.flip() },
        at === 'open' ? 'Less' : 'More...',
      ),
      at && children,
    );
  }
}

// The start of the description. Read more opens the rest, and what is below glides down to make room.
class About extends Component {
  constructor() {
    super();
    this.state = { cut: false, all: 0 };
    this.text = createRef();
    this.measure = () => {
      const p = this.text.current;
      if (!p) return;
      if (this.state.all) {
        if (p.offsetHeight !== this.state.all) this.setState({ all: p.offsetHeight });
      } else if (p.scrollHeight > p.clientHeight + 2 !== this.state.cut) this.setState({ cut: !this.state.cut });
    };
  }
  componentDidMount() {
    this.measure();
    addEventListener('resize', this.measure);
    if (document.fonts) document.fonts.ready.then(this.measure);
  }
  componentDidUpdate() {
    this.measure();
  }
  componentWillUnmount() {
    removeEventListener('resize', this.measure);
  }
  render({ text }, { cut, all }) {
    return h(
      'div',
      { class: 'l-about', style: { height: all ? all + 'px' : null } },
      h('p', { ref: this.text, class: 'about' + (all ? ' all' : '') }, text || 'No description.'),
      cut &&
        h(
          'button',
          {
            class: 'hv l-rest',
            'aria-expanded': String(!!all),
            onClick: () => this.setState({ all: all ? 0 : this.text.current.scrollHeight }),
          },
          all ? 'Show less' : 'Read more',
        ),
    );
  }
}

// A name in a space that is always the same height. A long one is written smaller, and then over two lines.
class Name extends Component {
  constructor() {
    super();
    this.text = createRef();
    this.fit = () => {
      const el = this.text.current;
      if (!el) return;
      el.style.fontSize = '';
      el.classList.remove('two');
      if (handheld()) return; // there it can take several lines
      const size = parseFloat(getComputedStyle(el).fontSize) * Math.min(1, el.clientWidth / el.scrollWidth);
      if (el.scrollWidth <= el.clientWidth) return;
      if (size >= 38) el.style.fontSize = Math.floor(size) + 'px';
      else el.classList.add('two');
    };
  }
  componentDidMount() {
    this.fit();
    addEventListener('resize', this.fit);
    if (document.fonts) document.fonts.ready.then(this.fit);
  }
  componentDidUpdate() {
    this.fit();
  }
  componentWillUnmount() {
    removeEventListener('resize', this.fit);
  }
  render({ text }) {
    return h('div', { class: 'l-title' }, h('h1', { ref: this.text }, text));
  }
}

// One episode, opened under the row: its picture, everything about it, and its own Play button.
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
      video = streams(src, 'Video')[0],
      tracks = (type) =>
        streams(src, type)
          .map((x) => x.DisplayTitle || x.Language)
          .filter(Boolean)
          .join(', ');
    return [
      ['Director', people(info, 'Director')],
      ['Writer', people(info, 'Writer')],
      ['Guests', people(info, 'GuestStar')],
      ['Video', video && (video.DisplayTitle || video.Codec)],
      ['Audio', tracks('Audio')],
      ['Subtitles', tracks('Subtitle')],
    ].filter((f) => f[1]);
  }
  render({ e, pic, small, onPlay, onClose }, { info }) {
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
            h(
              'button',
              {
                class: 'second glass hv round',
                'aria-label': 'Play from the start',
                title: 'Play from the start',
                onClick: () => onPlay(0),
              },
              icon('restart'),
            ),
        ),
      ),
      info &&
        h(
          'div',
          { class: 'l-story' },
          h(
            'div',
            { class: 'l-named' },
            h('h3', null, e.Name),
            h('button', { class: 'second glass hv l-close', onClick: onClose }, icon('up', 18), h('span', null, 'Close')),
          ),
          h(
            'dl',
            { class: 'l-known' },
            this.facts().map(([n, v]) => h('div', { key: n }, h('dt', null, n), h('dd', null, v))),
          ),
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

class Title extends Component {
  constructor() {
    super();
    this.state = this.blank();
    this.rail = createRef();
    this.spot = createRef();
    this.ghost = createRef();
  }
  blank() {
    return {
      info: null,
      target: null,
      seasons: null,
      season: null,
      eps: null,
      like: null,
      tab: null,
      source: null,
      audio: null,
      sub: null,
      adding: null,
      sure: false,
      opened: null,
    };
  }
  componentDidMount() {
    this.load();
  }
  componentWillUnmount() {
    this.gone = true;
  }
  componentDidUpdate(prev) {
    const { t, stamp } = this.props;
    if (prev.t.id !== t.id) {
      this.setState(this.blank());
      this.load();
    } else if (prev.stamp !== stamp) {
      this.loadTarget();
      if (this.state.season) this.openSeason(this.state.season);
    }
  }
  same(t) {
    return !this.gone && this.props.t.id === t.id;
  }
  async load() {
    const { t, userId, onError } = this.props;
    this.loadTarget();
    get('Items/' + t.id + '/Similar', { userId, Limit: 24 }).then(
      (r) => {
        if (this.same(t))
          this.setState({
            like: r.Items.map((i) => this.props.titles.get(i.Id))
              .filter(Boolean)
              .slice(0, 14),
          });
      },
      () => {
        if (this.same(t)) this.setState({ like: [] });
      },
    );
    try {
      const [info, seasons] = await Promise.all([
        get('Items/' + t.id, { userId }),
        t.film ? null : get('Shows/' + t.id + '/Seasons', { userId }),
      ]);
      if (!this.same(t)) return;
      this.setState({ info });
      if (seasons) {
        const l = seasons.Items,
          at = t.next && l.find((s) => s.Id === t.next.SeasonId),
          first = at || l.find((s) => s.IndexNumber !== 0) || l[0];
        this.setState({ seasons: l });
        if (first) this.openSeason(first.Id);
        else this.setState({ eps: [] });
      }
    } catch (e) {
      onError('Could not load everything about this title. Try again in a moment.', e);
    }
  }
  // The film or episode that Play would start, with its versions, audio and subtitles.
  async loadTarget() {
    const { t, userId } = this.props;
    try {
      const what = await whatToPlay(t, userId),
        target = await get('Items/' + what.id, { userId });
      if (this.same(t)) this.setState({ target });
    } catch (e) {
      if (this.same(t)) this.setState({ target: {} });
    }
  }
  async openSeason(id) {
    const { t, userId, onError } = this.props;
    const change = this.state.eps && this.state.season !== id;
    if (change) this.closeEpisode();
    this.setState({ season: id });
    try {
      const eps = (await get('Shows/' + t.id + '/Episodes', { userId, SeasonId: id, Fields: 'Overview' })).Items;
      if (!this.same(t) || this.state.season !== id) return;
      this.setState({ eps }, () => {
        // While an episode is open, the row stays where it is.
        if (this.state.opened) return;
        const now = this.rail.current && this.rail.current.querySelector('.now');
        if (this.rail.current) this.rail.current.scrollLeft = now ? now.offsetLeft - 60 : 0;
        if (change && this.rail.current && !calm) moves.swap(this.rail.current);
      });
    } catch (e) {
      onError('Could not load the episodes. Try again in a moment.', e);
    }
  }
  async markEpisode(e) {
    const { userId, onError, onChanged } = this.props,
      u = e.UserData,
      was = u.Played;
    u.Played = !was;
    this.forceUpdate();
    if (!was) sounds.say('watched');
    try {
      await (was ? api().markUnplayed(userId, e.Id) : api().markPlayed(userId, e.Id, new Date()));
      onChanged();
    } catch (x) {
      u.Played = was;
      this.forceUpdate();
      onError('Could not save that change.', x);
    }
  }
  epPic(e, width = 400) {
    const tag = e.ImageTags && e.ImageTags.Primary;
    return tag ? image(e.Id, 'Primary', tag, { fillWidth: width, fillHeight: Math.round(width * 0.565) }) : null;
  }
  // Pressing an episode's picture moves it to the space under the row, where the rest about the episode opens beside it.
  // Pressing it again, or Close, sends it back.
  toggleEpisode(e) {
    const again = this.state.opened === e.Id;
    this.closeEpisode(again);
    if (again) return;
    this.setState({ opened: e.Id }, () => {
      const row = this.rowPic(e.Id);
      if (row && !calm) moves.lift(this.spot.current.querySelector('.pic'), row);
    });
  }
  // last: nothing else opens in its place, so the page also scrolls back up.
  closeEpisode(last = true) {
    const { opened } = this.state;
    if (!opened) return;
    if (!calm) moves.putBack(this.spot.current, this.ghost.current, this.rowPic(opened), last);
    this.setState({ opened: null });
  }
  rowPic(id) {
    return this.rail.current && this.rail.current.querySelector('[data-ep="' + id + '"] .pic');
  }
  // All of the opened episode comes into view, but never at the cost of the buttons and the row above it.
  showEpisode() {
    const spot = this.spot.current,
      page = spot && spot.closest('.title');
    if (!page || !this.rail.current) return;
    const top = page.getBoundingClientRect().top,
      under = spot.getBoundingClientRect().bottom + 24 - top - page.clientHeight,
      room = page.querySelector('.tabs').getBoundingClientRect().top - top - 8;
    if (under <= 0) return;
    const to = page.scrollTop + Math.min(under, room);
    if (calm) page.scrollTop = to;
    else moves.glide(page, to, 460);
  }
  episode(e) {
    const u = e.UserData || {},
      { t } = this.props,
      missing = e.LocationType === 'Virtual',
      open = this.state.opened === e.Id,
      pic = this.epPic(e);
    const pct = u.PlaybackPositionTicks && e.RunTimeTicks ? (u.PlaybackPositionTicks / e.RunTimeTicks) * 100 : 0;
    return h(
      'div',
      { key: e.Id, 'data-ep': e.Id, class: 'ep' + (t.next && t.next.Id === e.Id ? ' now' : '') + (open ? ' l-out' : '') },
      h(
        'button',
        {
          class: 'go',
          'aria-expanded': String(open),
          'aria-label': (open ? 'Close ' : 'Open ') + e.Name,
          onClick: () => this.toggleEpisode(e),
        },
        h(
          'span',
          { class: 'pic' },
          pic && h(Pic, { src: pic, lazy: true }),
          pct > 0 && h('span', { class: 'track' }, h('i', { style: { width: pct + '%' } })),
          h('span', { class: 'l-go' }, h('b', null, icon(open ? 'up' : 'down', 20), open ? 'Close' : 'Open')),
        ),
      ),
      h('span', { class: 't' }, (e.IndexNumber != null ? e.IndexNumber + '. ' : '') + e.Name),
      h(
        'span',
        { class: 's' },
        missing
          ? 'Not in your library'
          : pct
            ? length(e.RunTimeTicks - u.PlaybackPositionTicks) + ' left'
            : u.Played
              ? 'Watched'
              : length(e.RunTimeTicks),
      ),
      !missing &&
        h(
          'button',
          {
            class: 'tick' + (u.Played ? ' on' : ''),
            'aria-pressed': String(!!u.Played),
            'aria-label': (u.Played ? 'Mark as not watched: ' : 'Mark as watched: ') + e.Name,
            title: u.Played ? 'Watched' : 'Mark as watched',
            onClick: () => this.markEpisode(e),
          },
          icon('check', 16),
        ),
    );
  }
  openedEpisode() {
    const { opened, eps, target } = this.state,
      { userId, onPlay } = this.props,
      e = opened && (eps || []).find((x) => x.Id === opened);
    return (
      e &&
      h(Episode, {
        key: e.Id,
        e,
        userId,
        pic: this.epPic(e, 800),
        small: this.epPic(e),
        onReady: () => this.showEpisode(),
        onClose: () => this.closeEpisode(),
        // The audio and subtitles picked at the top are those of the episode that is up next.
        onPlay: (at) => onPlay({ id: e.Id, at, ...(target && target.Id === e.Id ? this.picked() : {}) }),
      })
    );
  }

  /* what Play starts with: small and in the corner, as these rarely change */
  picked() {
    const { source, audio, sub } = this.state,
      out = {};
    if (source) out.MediaSourceId = source;
    if (audio !== null) out.AudioStreamIndex = audio;
    if (sub !== null) out.SubtitleStreamIndex = sub;
    return out;
  }
  source() {
    const l = (this.state.target && this.state.target.MediaSources) || [];
    return l.find((s) => s.Id === this.state.source) || l[0];
  }
  choices() {
    const s = this.state,
      l = (s.target && s.target.MediaSources) || [],
      src = this.source(),
      au = streams(src, 'Audio'),
      su = streams(src, 'Subtitle');
    const track = (x) => ({ v: x.Index, t: x.DisplayTitle || x.Language || 'Track ' + x.Index });
    const one = (name, pic, found, value, onPick) => {
      const l = found.length ? found : [{ v: value, t: 'None' }],
        now = l.find((o) => o.v === value) || l[0],
        first = (o) => o.t.split(' - ')[0],
        // The language is enough, unless two of them would then read the same.
        brief = l.filter((o) => first(o) === first(now)).length > 1 ? now.t : first(now),
        label = [icon(pic, 18), h('b', { class: 'l-name' }, name), h('span', null, brief)];
      return h(Menu, { key: name, name: name + ': ' + now.t, cls: 'pick l-small', label: label.concat(icon('down', 18)) }, (shut) =>
        l.map((o) =>
          h(
            'button',
            {
              key: o.v,
              class: 'hv' + (o === now ? ' on' : ''),
              'aria-pressed': String(o === now),
              onClick: () => {
                shut();
                if (found.length) onPick(o.v);
              },
            },
            o.t,
          ),
        ),
      );
    };
    return [
      one('Audio', 'sound', au.map(track), s.audio !== null ? s.audio : src && src.DefaultAudioStreamIndex, (audio) =>
        this.setState({ audio, source: src.Id }),
      ),
      one(
        'Subtitles',
        'subs',
        su.length ? [{ v: -1, t: 'Off' }].concat(su.map(track)) : [],
        s.sub !== null ? s.sub : src && src.DefaultSubtitleStreamIndex != null ? src.DefaultSubtitleStreamIndex : -1,
        (sub) => this.setState({ sub, source: src.Id }),
      ),
      l.length > 1 &&
        one(
          'Version',
          'film',
          l.map((x) => ({ v: x.Id, t: x.Name })),
          src.Id,
          (source) => this.setState({ source, audio: null, sub: null }),
        ),
    ];
  }
  ends() {
    const { target } = this.state,
      left = target.RunTimeTicks ? target.RunTimeTicks - ((target.UserData || {}).PlaybackPositionTicks || 0) : 0;
    return left > 0 ? clock(Date.now() + left / 10000) : '';
  }
  quality() {
    const v = streams(this.source(), 'Video')[0],
      end = this.ends();
    return joined([v && (v.DisplayTitle || v.Codec), end && 'Ends ' + end]);
  }
  async trailer() {
    const { t, onPlay, userId, onError } = this.props,
      { info } = this.state;
    try {
      if (info.LocalTrailerCount) {
        const l = await get('Items/' + t.id + '/LocalTrailers', { userId });
        if (l.length) {
          onPlay({ id: l[0].Id, at: 0 });
          return;
        }
      }
      outside(info.RemoteTrailers[0].Url);
    } catch (e) {
      onError('Could not open the trailer.', e);
    }
  }
  download() {
    const { info } = this.state,
      url = api().getItemDownloadUrl(info.Id),
      shell = window.NativeShell;
    if (shell && shell.downloadFile) shell.downloadFile({ url, title: info.Name, filename: (info.Path || info.Name).split(/[\\/]/).pop() });
    else outside(url);
  }
  more() {
    const { t, admin, curate, userId, say, onError, onGone, onCollections, inSet, onLeaveSet } = this.props,
      { info, adding, sure } = this.state;
    const row = (text, act, cls) => h('button', { key: text, class: 'hv ' + (cls || ''), onClick: act }, text);
    return h(
      Menu,
      {
        name: 'Lists and details',
        cls: 'round',
        label: this.props.phone ? [icon('more', 26), h('b', { key: 'b' }, 'More')] : icon('more'),
        onOpen: () => this.setState({ adding: null, sure: false }),
      },
      (shut) => {
        const done = (text, what) => {
          shut();
          this.setState({ adding: null });
          say(text);
          if (what === 'collection') onCollections();
        };
        if (adding)
          return [
            h('button', { key: 'b', class: 'hv up', onClick: () => this.setState({ adding: null }) }, 'Back'),
            h(AddTo, { key: adding, what: adding, t, userId, onDone: done, onError }),
          ];
        if (sure)
          return [
            h('p', { key: 'q' }, 'Delete "' + t.t + '" and its files from the server? This cannot be undone.'),
            row('Keep it', () => this.setState({ sure: false })),
            row(
              'Delete for good',
              async () => {
                try {
                  await send('DELETE', 'Items/' + t.id);
                  shut();
                  onGone(t);
                } catch (e) {
                  onError('Could not delete it.', e);
                }
              },
              'bad',
            ),
          ];
        return [
          row('Add to playlist', () => this.setState({ adding: 'playlist' })),
          curate && row('Add to collection', () => this.setState({ adding: 'collection' })),
          curate &&
            inSet &&
            row('Remove from ' + inSet.t, async () => {
              try {
                await send('DELETE', 'Collections/' + inSet.id + '/Items', { ids: t.id });
                done('Removed from ' + inSet.t + '.', 'collection');
                onLeaveSet(t);
              } catch (e) {
                onError('Could not remove it.', e);
              }
            }),
          info &&
            info.CanDownload &&
            t.film &&
            row('Download', () => {
              shut();
              this.download();
            }),
          admin &&
            row('Edit details', () => {
              shut();
              go('#/metadata?id=' + t.id);
            }),
          admin &&
            row('Refresh details', async () => {
              try {
                await send('POST', 'Items/' + t.id + '/Refresh', {
                  Recursive: true,
                  MetadataRefreshMode: 'Default',
                  ImageRefreshMode: 'Default',
                });
                done('Refreshing. It can take a minute to show.');
              } catch (e) {
                onError('Could not refresh it.', e);
              }
            }),
          info && info.CanDelete && row('Delete', () => this.setState({ sure: true }), 'bad'),
        ];
      },
    );
  }

  // What the title is, each part with its name over it.
  about() {
    const { t, genre } = this.props;
    return [
      ['Year', t.y],
      ['Genres', genreText(t, genre, 9)],
      t.film ? ['Length', length(t.ticks)] : ['Seasons', t.seasons],
      ['Age rating', t.cert],
      ['Rating', t.r ? t.r.toFixed(1) + ' / 10' : ''],
    ].map(([n, v]) => [n, v || '\u2013']);
  }

  /* the tabs under the buttons */
  tabs() {
    return (this.props.t.film ? [] : ['Episodes']).concat('Cast', 'More like this', 'Details');
  }
  ghostRail(kind) {
    return h(
      'div',
      { class: 'rail' },
      several(kind === 'ep' ? 5 : 7, (i) => h('span', { key: i, class: kind }, pulse('pic', i), pulse('text', i))),
    );
  }
  section(tab) {
    const { t, onOpen, onPerson } = this.props,
      s = this.state;
    const gate = (id, ready, urls, ghost, body) =>
      h(Gate, { key: tab, id: t.id + id, inline: true, wait: !ready, urls: ready ? urls() : [], ghost }, ready && body());
    if (tab === 'Episodes')
      return h(
        'div',
        { key: 'eps' },
        gate(
          'eps',
          s.eps,
          () => {
            const at = t.next
              ? Math.max(
                  0,
                  s.eps.findIndex((e) => e.Id === t.next.Id),
                )
              : 0;
            return s.eps
              .slice(Math.max(0, at - 1), at + 5)
              .map((e) => this.epPic(e))
              .filter(Boolean);
          },
          this.ghostRail('ep'),
          () =>
            h(
              'div',
              { class: 'rail' + (s.opened ? ' l-chosen' : ''), ref: this.rail, onWheel: sideways },
              s.eps.length ? s.eps.map((e) => this.episode(e)) : 'No episodes here yet.',
            ),
        ),
      );
    if (tab === 'Cast') {
      const cast = s.info && (s.info.People || []).filter((p) => /Actor|GuestStar/.test(p.Type)).slice(0, 40),
        face = (p) => (p.PrimaryImageTag ? image(p.Id, 'Primary', p.PrimaryImageTag, { fillWidth: 180, fillHeight: 270 }) : null);
      return gate(
        'cast',
        cast,
        () => cast.slice(0, 8).map(face).filter(Boolean),
        this.ghostRail('like'),
        () =>
          h(
            'div',
            { class: 'rail', onWheel: sideways },
            !cast.length && 'No cast listed.',
            cast.map((p) =>
              h(
                'button',
                { key: p.Id + p.Role, class: 'like', title: 'Everything with ' + p.Name, onClick: () => onPerson(p) },
                h('span', { class: 'poster' }, face(p) ? h(Pic, { src: face(p), lazy: true }) : h('span', { class: 'name' }, p.Name)),
                h('span', { class: 't' }, p.Name),
                h('span', { class: 's' }, p.Role),
              ),
            ),
          ),
      );
    }
    if (tab === 'More like this')
      return gate(
        'like',
        s.like,
        () =>
          s.like
            .slice(0, 8)
            .map((l) => posterUrl(l, 360))
            .filter(Boolean),
        this.ghostRail('like'),
        () =>
          h(
            'div',
            { class: 'rail', onWheel: sideways },
            !s.like.length && 'Nothing similar in your library.',
            s.like.map((l) =>
              h(
                'button',
                { key: l.id, 'data-id': l.id, class: 'like', title: l.t, onClick: () => onOpen(l.id) },
                h(Poster, { t: l, height: 360, now: true }),
                h('span', { class: 't' }, l.t),
                h('span', { class: 's' }, l.y),
              ),
            ),
          ),
      );
    return gate(
      'info',
      s.info && s.target,
      () => [],
      h(
        'div',
        { class: 'info' },
        several(6, (i) => pulse('text', i)),
      ),
      () => this.details(),
    );
  }
  details() {
    const { t, onGenre } = this.props,
      { info, target } = this.state,
      src = this.source(),
      v = streams(src, 'Video')[0];
    const names = (type) =>
      streams(src, type)
        .map((x) => x.DisplayTitle || x.Language)
        .filter(Boolean)
        .join(', ');
    const end = this.ends();
    const facts = [
      [
        'Genres',
        t.genres.length > 0 &&
          h(
            'span',
            null,
            t.genres.map((g) => h('button', { key: g, class: 'link', onClick: () => onGenre(g) }, g)),
          ),
      ],
      ['Director', people(info, 'Director')],
      ['Writer', people(info, 'Writer')],
      [
        'Studio',
        (info.Studios || [])
          .map((s) => s.Name)
          .slice(0, 4)
          .join(', '),
      ],
      ['Ends', end && end + (t.film ? '' : ', for ' + epCode(target)) + ' if you start now'],
      ['Added', t.added && new Date(t.added).toLocaleDateString([], { year: 'numeric', month: 'long', day: 'numeric' })],
      ['Video', v && (v.DisplayTitle || v.Codec)],
      ['Audio', names('Audio')],
      ['Subtitles', names('Subtitle')],
      ['File', src && joined([src.Size && size(src.Size), src.Container && src.Container.toUpperCase().split(',')[0], src.Path])],
    ].filter((f) => f[1]);
    return h(
      'dl',
      { class: 'info' },
      facts.map(([k, x]) => [h('dt', { key: k }, k), h('dd', { key: k + 'v' }, x)]),
    );
  }
  render({ t, phone, genre, onPlayTitle, onSave, onWatched, onPlay, onRate }, s) {
    const tabs = this.tabs(),
      rest = tabs.slice(1),
      tab = s.tab || tabs[0],
      pick = (n) =>
        h(
          'button',
          {
            key: n,
            class: 'l-tab hv' + (n === tab ? ' on' : ''),
            'aria-pressed': String(n === tab),
            onClick: () => {
              if (n !== tab) this.closeEpisode();
              this.setState({ tab: n });
            },
          },
          n,
        ),
      resuming = progress(t),
      choices = this.choices(),
      trailer = s.info && (s.info.LocalTrailerCount || (s.info.RemoteTrailers || []).length);
    // On a phone nothing slides out: every button is there, with its name under it.
    const short = (name, pic) => [pic, h('b', { key: 'b' }, name)];
    const round = (name, pic, act, on, brief = name) =>
      h(
        'button',
        {
          key: pic,
          class: 'second glass hv round' + (on ? ' on' : ''),
          'aria-label': name,
          title: name,
          'aria-pressed': on === undefined ? null : String(on),
          onClick: act,
        },
        phone ? short(brief, icon(pic, 26)) : icon(pic),
      );
    const known = this.about();
    const actions = (all) =>
      phone
        ? h('div', { class: 'l-all', role: 'group', 'aria-label': 'More for this title' }, all)
        : h(Tray, { key: 'acts' + t.id, name: 'More for this title' }, all);
    return h(
      'div',
      { class: 'title', key: t.id },
      h(Poster, { t, height: 900, now: true }),
      h(
        'div',
        { class: 'panel glass' },
        h(
          'div',
          { class: 'l-top' },
          h('p', { class: 'l-quiet' }, s.target && this.quality()),
          h('div', { class: 'choices' }, s.target && choices),
        ),
        h(Name, { text: t.t }),
        h(
          'dl',
          { class: 'l-known' },
          known.map(([n, v]) => h('div', { key: n, title: String(v) }, h('dt', null, n), h('dd', null, v))),
        ),
        h(About, { key: 'about' + t.id, text: t.about }),
        h(
          'div',
          { class: 'acts' },
          h('button', { class: 'play', onClick: () => onPlayTitle(this.picked()) }, icon('play'), h('span', null, playText(t))),
          actions([
            resuming &&
              round(
                'Play from the start',
                'restart',
                () => onPlay({ id: t.film ? t.id : t.next.Id, at: 0, ...this.picked() }),
                undefined,
                'Restart',
              ),
            !t.film && round('Shuffle', 'shuffle', () => onPlay({ id: t.id, at: 0, shuffle: true })),
            trailer ? round('Trailer', 'film', () => this.trailer()) : null,
            round(t.saved ? 'Remove from favourites' : 'Add to favourites', 'saved', onSave, t.saved, 'Favourite'),
            round(t.watched ? 'Mark as not watched' : 'Mark as watched', 'check', onWatched, t.watched, 'Watched'),
            h(
              Menu,
              {
                name: t.mine ? 'Your rating: ' + t.mine : 'Your rating',
                cls: 'round' + (t.mine ? ' on' : ''),
                label: phone ? short(t.mine ? t.mine + ' of 10' : 'Rate', icon('star', 26)) : t.mine ? String(t.mine) : icon('star'),
              },
              (shut) =>
                [10, 9, 8, 7, 6, 5, 4, 3, 2, 1]
                  .map((n) =>
                    h(
                      'button',
                      {
                        key: n,
                        class: 'hv' + (n === t.mine ? ' on' : ''),
                        'aria-pressed': String(n === t.mine),
                        onClick: () => {
                          shut();
                          onRate(n);
                        },
                      },
                      n + ' out of 10',
                    ),
                  )
                  .concat(
                    t.mine
                      ? h(
                          'button',
                          {
                            key: 'none',
                            class: 'hv',
                            onClick: () => {
                              shut();
                              onRate(null);
                            },
                          },
                          'Remove my rating',
                        )
                      : [],
                  ),
            ),
            this.more(),
          ]),
        ),
        h(
          'div',
          { class: 'tabs' },
          pick(tabs[0]),
          phone
            ? rest.map(pick)
            : h(
                Tray,
                {
                  key: 'tabs' + t.id,
                  name: 'More about this title',
                  // Closing it goes back to the first one, so that what is shown always has its button lit.
                  onFlip: (open) => !open && rest.includes(tab) && this.setState({ tab: null }),
                },
                rest.map(pick),
              ),
          s.seasons &&
            s.seasons.length > 0 &&
            h(Field, {
              name: 'Season',
              pic: 'series',
              strong: true,
              value: s.season,
              options: s.seasons.map((x) => ({ v: x.Id, t: x.Name })),
              onPick: (id) => {
                this.setState({ tab: null });
                this.openSeason(id);
              },
            }),
        ),
        h('div', { class: 'section' }, this.section(tab)),
        h('div', { class: 'l-spot' }, h('div', { ref: this.spot }, this.openedEpisode()), h('div', { class: 'l-ghost', ref: this.ghost })),
      ),
    );
  }
}
