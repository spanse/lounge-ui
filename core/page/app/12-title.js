// A title's own page. Its smaller pieces are in 12-title-parts.js, and an opened episode in 12-title-episode.js.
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

class Title extends Component {
  constructor() {
    super();
    this.state = this.blank();
    this.rail = createRef();
    // The scenes begin where the film was stopped.
    this.toHere = (rail) => {
      const now = rail && rail.querySelector('.now');
      if (now) rail.scrollLeft = now.offsetLeft - 60;
    };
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
      scenes: [],
      extras: null,
      tab: null,
      picks: {}, // the version, audio and subtitles picked for a film or an episode, by its id
      adding: null,
      saving: false,
      sure: false,
      opened: null,
      was: {}, // the episodes of a season, as they were before all of them were marked here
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
      // What was picked has been played with, and from then on Jellyfin remembers it, along with any change in the player.
      const { played } = this;
      if (played) this.setState({ picks: {}, was: {} });
      this.played = false;
      this.loadTarget();
      if (this.state.seasons) this.recountSeasons();
      if (this.state.season) this.openSeason(this.state.season, null, !played);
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
      const [info, seasons] = await Promise.all([get('Items/' + t.id, { userId }), t.film ? null : this.readSeasons()]);
      if (!this.same(t)) return;
      this.setState({ info, scenes: t.film ? scenesOf(info) : [] });
      if (seasons) {
        const l = seasons,
          next = this.props.at || upNext(t),
          at = next && l.find((s) => s.Id === next.SeasonId),
          first = at || l.find((s) => s.IndexNumber !== 0) || l[0];
        this.setState({ seasons: l });
        if (first) this.openSeason(first.Id, this.props.at && this.props.at.Id);
        else this.setState({ eps: [] });
      }
    } catch (e) {
      onError('Could not load everything about this title. Try again in a moment.', e);
    }
  }
  // What comes with the title beside it, and with each of its seasons. Trailers are among it, as Trailer only plays the first.
  extraCount() {
    const { info, seasons } = this.state,
      count = (i) => i.SpecialFeatureCount || 0;
    return info ? (seasons || []).reduce((n, s) => n + count(s), count(info) + (info.LocalTrailerCount || 0)) : 0;
  }
  async loadExtras() {
    const { t, userId, onError } = this.props,
      { info, seasons, extras } = this.state;
    if (extras || !this.extraCount()) return;
    const ask = (i, what) => get('Items/' + i.Id + '/' + what, { userId }),
      // Those of a season say so.
      among = async (i) => (await ask(i, 'SpecialFeatures')).map((x) => ({ ...x, of: i === info ? '' : i.Name }));
    try {
      const lists = await Promise.all([
        ...[info, ...(seasons || [])].filter((i) => i.SpecialFeatureCount).map(among),
        info.LocalTrailerCount ? ask(info, 'LocalTrailers') : [],
      ]);
      if (this.same(t)) this.setState({ extras: [].concat(...lists) });
    } catch (e) {
      if (this.same(t)) this.setState({ extras: [] });
      onError('Could not load the extras. Try again in a moment.', e);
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
  // ep: the id of the episode in it to open. stay: something was only marked, so the row stays where it is.
  async openSeason(id, ep, stay) {
    const { t, userId, onError } = this.props;
    const change = this.state.eps && this.state.season !== id;
    if (change) this.closeEpisode();
    this.setState({ season: id });
    try {
      const eps = (await get('Shows/' + t.id + '/Episodes', { userId, SeasonId: id, Fields: 'Overview' })).Items;
      if (!this.same(t) || this.state.season !== id) return;
      this.setState({ eps }, () => {
        // The same while an episode is open.
        if (stay || this.state.opened) return;
        const now = this.rail.current && this.rail.current.querySelector(ep ? '[data-ep="' + ep + '"]' : '.now');
        if (this.rail.current) this.rail.current.scrollLeft = now ? now.offsetLeft - 60 : 0;
        if (ep && now) this.setState({ opened: ep }, () => this.showEpisode());
        if (change && this.rail.current && !calm) moves.swap(this.rail.current);
      });
    } catch (e) {
      onError('Could not load the episodes. Try again in a moment.', e);
    }
  }
  async readSeasons() {
    const { t, userId } = this.props;
    return (await get('Shows/' + t.id + '/Seasons', { userId, Fields: 'SpecialFeatureCount' })).Items;
  }
  // How far each has got. Once a season has changed again, putting it back would undo that as well, so it is no longer offered.
  async recountSeasons() {
    const { t } = this.props;
    try {
      const seasons = await this.readSeasons(),
        same = ([id, past]) => {
          const u = (seasons.find((s) => s.Id === id) || {}).UserData || {};
          return past && u.Played === past.played && (past.played || !u.PlayedPercentage);
        };
      if (this.same(t)) this.setState(({ was }) => ({ seasons, was: Object.fromEntries(Object.entries(was).filter(same)) }));
    } catch (e) {
      console.warn('Lounge could not count the episodes of the seasons.', e);
    }
  }
  // Every episode of a season at once. The page shows it before the server has done it. Each is marked by itself: after a season is
  // marked as a whole, Jellyfin goes on answering with how an episode was before.
  async markSeason(season, played) {
    const { t, userId, onError } = this.props,
      date = new Date(),
      done = [];
    let eps = [];
    try {
      const all = this.state.season === season.Id && this.state.eps;
      eps = (all || (await get('Shows/' + t.id + '/Episodes', { userId, SeasonId: season.Id })).Items)
        .filter((e) => e.LocationType !== 'Virtual')
        .map((e) => ({ id: e.Id, e, u: e.UserData }));
    } catch (x) {
      onError('Could not save that change.', x);
      return;
    }
    const todo = eps.filter(({ u }) => (played ? !u.Played || u.PlaybackPositionTicks : begun(u))),
      before = season.UserData,
      // Marked twice, it is still put back to how it was at first.
      past = this.state.was[season.Id] || { before, eps: [] },
      more = todo.filter(({ id }) => !past.eps.some((one) => one.id === id)),
      remember = (what) => this.setState(({ was }) => ({ was: { ...was, [season.Id]: what } }));
    eps.forEach(({ e, u }) => (e.UserData = { ...u, Played: played, PlaybackPositionTicks: 0 }));
    season.UserData = marked(before, played, eps.length);
    remember({ ...past, played, eps: past.eps.concat(more) });
    if (played) sounds.say('watched');
    this.inTurn(async () => {
      try {
        await fewAtOnce(todo, async (one) => {
          await (played ? api().markPlayed(userId, one.id, date) : api().markUnplayed(userId, one.id));
          done.push(one);
        });
      } catch (x) {
        // All of it, or nothing.
        eps.forEach(({ e, u }) => (e.UserData = u));
        season.UserData = before;
        if (this.same(t)) remember(past.eps.length ? past : undefined);
        onError('Could not save that change.', x);
        await fewAtOnce(done, (one) => restore(userId, one)).catch(() => {});
      }
    });
  }
  // As it was, with what was watched when, and where each episode was stopped.
  putBack(season) {
    const { userId, onError } = this.props,
      { [season.Id]: past, ...was } = this.state.was;
    past.eps.forEach(({ id, u }) => {
      const e = (this.state.eps || []).find((x) => x.Id === id);
      if (e) e.UserData = u;
    });
    season.UserData = past.before;
    this.setState({ was });
    this.inTurn(() => fewAtOnce(past.eps, (one) => restore(userId, one)).catch((x) => onError('Could not put all of it back.', x)));
  }
  // One after the other, as a season can be put back before all of it was marked. The page is read again after the last.
  async inTurn(act) {
    const { onChanged } = this.props,
      mine = (this.turn = Promise.resolve(this.turn).then(act));
    await mine;
    if (this.turn === mine) onChanged();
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
  // It is among the favourites from then on, or no longer.
  async saveEpisode(e) {
    const { userId, say, onError, onLoved } = this.props,
      was = !!(e.UserData || {}).IsFavorite,
      put = (one, IsFavorite) => {
        one.UserData = { ...one.UserData, IsFavorite };
        this.forceUpdate();
        onLoved(one);
      };
    put(e, !was);
    if (!was) sounds.say('favourite');
    try {
      await api().updateFavoriteStatus(userId, e.Id, !was);
      say(was ? 'Removed from your favourites.' : 'Added to your favourites.');
      // The episodes can have been read again just before it was saved.
      const now = (this.state.eps || []).find((x) => x.Id === e.Id);
      if (now && now !== e) put(now, !was);
    } catch (x) {
      put(e, was);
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
    this.closeEpisode();
    if (again) return;
    this.setState({ opened: e.Id }, () => {
      const row = this.rowPic(e.Id);
      if (row && !calm) moves.lift(this.spot.current.querySelector('.pic'), row);
      this.showEpisode();
    });
  }
  // The page stays where it is, so the next one opens in the same place.
  closeEpisode() {
    const { opened } = this.state;
    if (!opened) return;
    if (!calm) moves.putBack(this.spot.current, this.ghost.current, this.rowPic(opened));
    this.setState({ opened: null });
  }
  rowPic(id) {
    return this.rail.current && this.rail.current.querySelector('[data-ep="' + id + '"] .pic');
  }
  // In a low window, all of the space for the episode comes into view, but never at the cost of the buttons and the row above it.
  // It stays in view, so this happens once.
  showEpisode() {
    const frames = this.spot.current && this.spot.current.querySelector('.l-frames'),
      page = frames && frames.closest('.title');
    if (!page || !this.rail.current) return;
    const top = page.getBoundingClientRect().top,
      under = frames.getBoundingClientRect().bottom + 24 - top - page.clientHeight,
      room = page.querySelector('.tabs').getBoundingClientRect().top - top - 8;
    if (under <= 0) return;
    const to = page.scrollTop + Math.min(under, room);
    if (calm) page.scrollTop = to;
    else moves.glide(page, to, 460);
  }
  episode(e) {
    const { t, basic } = this.props,
      u = e.UserData || {},
      next = upNext(t),
      missing = e.LocationType === 'Virtual',
      open = this.state.opened === e.Id,
      pic = this.epPic(e);
    const pct = u.PlaybackPositionTicks && e.RunTimeTicks ? (u.PlaybackPositionTicks / e.RunTimeTicks) * 100 : 0;
    return h(
      'div',
      { key: e.Id, 'data-ep': e.Id, class: 'ep' + (next && next.Id === e.Id ? ' now' : '') + (open ? ' l-out' : '') },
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
      // Before its name, which takes all of the width when there is none.
      !missing &&
        !basic &&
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
    );
  }
  openedEpisode() {
    const { opened, eps } = this.state,
      { userId, stamp, basic } = this.props,
      e = opened && (eps || []).find((x) => x.Id === opened);
    return (
      e &&
      h(Episode, {
        key: e.Id,
        e,
        userId,
        stamp,
        basic,
        pic: this.epPic(e, 800),
        small: this.epPic(e),
        onClose: () => this.closeEpisode(),
        choices: (info) => this.choices(info),
        onPlay: (at) => this.play({ id: e.Id, at }),
        onSave: () => this.saveEpisode(e),
        onError: this.props.onError,
        onDone: (text) => {
          this.props.say(text);
          this.props.onLists();
        },
      })
    );
  }

  /* What a film or an episode starts with. Nothing picked leaves it to Jellyfin. */
  // Every episode has its own, as the tracks of one say nothing about those of another.
  picked(id) {
    const { source, audio, sub } = this.state.picks[id] || {},
      out = {};
    if (source) out.MediaSourceId = source;
    if (audio != null) out.AudioStreamIndex = audio;
    if (sub != null) out.SubtitleStreamIndex = sub;
    return out;
  }
  play(item) {
    this.played = true;
    this.props.onPlay({ ...item, ...this.picked(item.id) });
  }
  // Which episode it is, is only asked for now. It can be another than the one at the top, if that is still being read.
  playTitle() {
    this.played = true;
    this.props.onPlayTitle((id) => this.picked(id));
  }
  // item: the film or the episode, with its media sources.
  source(item) {
    const l = (item && item.MediaSources) || [],
      { source } = (item && this.state.picks[item.Id]) || {};
    return l.find((s) => s.Id === source) || l[0];
  }
  // The menus for one film or episode. Those at the top and those of the opened episode agree when they are for the same one.
  choices(item) {
    const l = (item && item.MediaSources) || [],
      src = this.source(item),
      { audio, sub } = (item && this.state.picks[item.Id]) || {},
      set = (more) => this.setState((s) => ({ picks: { ...s.picks, [item.Id]: { ...s.picks[item.Id], source: src.Id, ...more } } })),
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
      one('Audio', 'sound', au.map(track), audio != null ? audio : src && src.DefaultAudioStreamIndex, (audio) => set({ audio })),
      one(
        'Subtitles',
        'subs',
        su.length ? [{ v: -1, t: 'Off' }].concat(su.map(track)) : [],
        sub != null ? sub : src && src.DefaultSubtitleStreamIndex != null ? src.DefaultSubtitleStreamIndex : -1,
        (sub) => set({ sub }),
      ),
      l.length > 1 &&
        one(
          'Version',
          'film',
          l.map((x) => ({ v: x.Id, t: x.Name })),
          src.Id,
          (source) => set({ source, audio: null, sub: null }),
        ),
    ];
  }
  ends() {
    const { target } = this.state,
      left = target.RunTimeTicks ? target.RunTimeTicks - ((target.UserData || {}).PlaybackPositionTicks || 0) : 0;
    return left > 0 ? clock(Date.now() + left / 10000) : '';
  }
  quality() {
    const v = streams(this.source(this.state.target), 'Video')[0],
      end = this.ends();
    return joined([this.props.whither || (v && (v.DisplayTitle || v.Codec)), end && 'Ends ' + end]);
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
  // actions: on a phone, what a computer has beside this button.
  more(actions) {
    const { t, admin, curate, downloads, userId, say, onError, onGone, onLists, inSet, onLeaveSet } = this.props,
      { info, adding, saving, casting, sure, rating } = this.state;
    const row = (text, act, cls) => h('button', { key: text, class: 'hv ' + (cls || ''), onClick: act }, text);
    return h(
      Menu,
      {
        name: actions ? 'More for this title' : 'Lists and details',
        cls: actions ? 'l-more' : 'round',
        label: actions ? 'More...' : icon('more'),
        onOpen: () => this.setState({ adding: null, saving: false, casting: false, sure: false, rating: false }),
      },
      (shut) => {
        const done = (text, what) => {
          shut();
          this.setState({ adding: null });
          say(text);
          if (what) onLists();
        };
        if (adding)
          return [
            h('button', { key: 'b', class: 'hv up', onClick: () => this.setState({ adding: null }) }, 'Back'),
            h(AddTo, { key: adding, what: adding, t, userId, onDone: done, onError }),
          ];
        if (saving)
          return [
            h('button', { key: 'b', class: 'hv up', onClick: () => this.setState({ saving: false }) }, 'Back'),
            h(Downloads, { key: 'saving', t, userId, onError, onDone: shut }),
          ];
        if (casting)
          return [h('button', { key: 'b', class: 'hv up', onClick: () => this.setState({ casting: false }) }, 'Back'), this.devices(shut)];
        if (rating)
          return [h('button', { key: 'b', class: 'hv up', onClick: () => this.setState({ rating: false }) }, 'Back'), this.ratings(shut)];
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
          actions && h('div', { key: 'acts', class: 'l-all' }, actions(shut)),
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
              saveFiles([info]);
            }),
          downloads && !t.film && row('Download', () => this.setState({ saving: true })),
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

  // The other devices that it can play on.
  devices(shut) {
    return [
      h('h3', { key: 'on' }, 'Play on'),
      h(Devices, {
        key: 'devices',
        shut,
        away: true,
        onChoose: (device) => {
          this.props.onDevice(device);
          this.playTitle();
        },
      }),
    ];
  }
  // Every rating that can be given, and none.
  ratings(shut) {
    const { t, onRate } = this.props;
    const give = (n, text) =>
      h(
        'button',
        {
          key: text,
          class: 'hv' + (n && n === t.mine ? ' on' : ''),
          'aria-pressed': n ? String(n === t.mine) : null,
          onClick: () => {
            shut();
            onRate(n);
          },
        },
        text,
      );
    return [10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => give(n, n + ' out of 10')).concat(t.mine ? give(null, 'Remove my rating') : []);
  }

  // What the title is, each part with its name over it.
  about() {
    const { t, genre, phone } = this.props;
    return [
      ['Year', t.y],
      ['Genres', genreText(t, genre, 9)],
      t.film ? ['Length', length(t.ticks)] : ['Seasons', t.seasons],
      ['Age rating', t.cert],
      ['Rating', t.r ? t.r.toFixed(1) + ' / 10' : ''],
      !phone && t.critic && ['Critics', t.critic + ' / 100'],
    ]
      .filter(Boolean)
      .map(([n, v]) => [n, v || '\u2013']);
  }

  /* the tabs under the buttons */
  tabs() {
    const { t, basic } = this.props,
      more = basic ? [] : [t.film && 'Scenes', 'Extras', 'Details'];
    return [!t.film && 'Episodes', 'Cast', 'More like this', ...more].filter(Boolean);
  }
  // A tab without anything behind it keeps its place, and is dimmed.
  bare(tab) {
    return (tab === 'Scenes' && !this.state.scenes.length) || (tab === 'Extras' && !this.extraCount());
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
            const next = this.props.at || upNext(t),
              at = next
                ? Math.max(
                    0,
                    s.eps.findIndex((e) => e.Id === next.Id),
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
    if (tab === 'Scenes') {
      const list = inScenes(s.scenes, t.ticks, t.at);
      return gate(
        'scenes',
        s.info,
        () =>
          list
            .slice(0, 6)
            .map((x) => x.pic)
            .filter(Boolean),
        this.ghostRail('ep'),
        () =>
          h(
            'div',
            { class: 'rail l-starts', ref: this.toHere, onWheel: sideways },
            list.map((x) => h(Start, { ...x, key: x.at, without: time(x.at), onClick: () => this.play({ id: t.id, at: x.at }) })),
          ),
      );
    }
    if (tab === 'Extras') {
      const pic = (x) => still(x) || (t.backdrop ? image(t.id, 'Backdrop/0', t.backdrop, { fillWidth: 400, fillHeight: 226 }) : null);
      return gate(
        'extras',
        s.extras,
        () => s.extras.slice(0, 6).map(pic).filter(Boolean),
        this.ghostRail('ep'),
        () =>
          h(
            'div',
            { class: 'rail l-starts', onWheel: sideways },
            s.extras.map((x) =>
              h(Start, {
                key: x.Id,
                name: x.Name,
                about: joined([x.of, EXTRAS[x.ExtraType] || (x.Type === 'Trailer' ? 'Trailer' : 'Extra'), length(x.RunTimeTicks)]),
                pic: pic(x),
                without: icon('film', 34),
                onClick: () => this.props.onPlay({ id: x.Id, at: 0 }),
              }),
            ),
          ),
      );
    }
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
      src = this.source(target),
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
      [
        'Links',
        (info.ExternalUrls || []).length > 0 &&
          h(
            'span',
            null,
            info.ExternalUrls.map((l) =>
              h('button', { key: l.Name, class: 'link l-outside', onClick: () => outside(l.Url) }, l.Name, icon('away', 16)),
            ),
          ),
      ],
      ['Tagline', (info.Taglines || [])[0]],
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
      ['Critics', t.critic && t.critic + ' / 100'],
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
  render({ t, phone, basic, downloads, onSave, onWatched, onPlay }, s) {
    const tabs = this.tabs(),
      rest = tabs.slice(1),
      tab = tabs.includes(s.tab) ? s.tab : tabs[0],
      pick = (n) =>
        h(
          'button',
          {
            key: n,
            class: 'l-tab hv' + (n === tab ? ' on' : ''),
            'aria-pressed': String(n === tab),
            disabled: this.bare(n),
            onClick: () => {
              if (n !== tab) this.closeEpisode();
              if (n === 'Extras') this.loadExtras();
              this.setState({ tab: n });
            },
          },
          n,
        ),
      resuming = progress(t),
      choices = this.choices(s.target),
      trailer = s.info && (s.info.LocalTrailerCount || (s.info.RemoteTrailers || []).length);
    // On a phone they are in a menu, each with its name under it.
    const round = (name, pic, act, on, brief = name) =>
      h(
        'button',
        {
          key: pic,
          class: 'second hv round' + (on ? ' on' : ''),
          'aria-label': name,
          title: name,
          'aria-pressed': on === undefined ? null : String(on),
          onClick: act,
        },
        phone ? [icon(pic, 26), h('b', { key: 'b' }, brief)] : icon(pic),
      );
    const known = this.about();
    // What closes the menu again is only there on a phone.
    const actions = (shut = () => {}) => [
      resuming &&
        round(
          'Play from the start',
          'restart',
          () => {
            shut();
            this.play({ id: t.film ? t.id : upNext(t).Id, at: 0 });
          },
          undefined,
          'Restart',
        ),
      !t.film &&
        round('Shuffle', 'shuffle', () => {
          shut();
          onPlay({ id: t.id, at: 0, shuffle: true });
        }),
      trailer
        ? round('Trailer', 'film', () => {
            shut();
            this.trailer();
          })
        : null,
      // A phone has a level of the same menu for it.
      phone
        ? round('Play on a TV or another device', 'cast', () => this.setState({ casting: true }), undefined, 'Play on TV')
        : h(Menu, { key: 'cast', name: 'Play on a TV or another device', cls: 'round', label: icon('cast'), tall: true }, (shut) =>
            this.devices(shut),
          ),
      round(t.saved ? 'Remove from favourites' : 'Add to favourites', 'saved', onSave, t.saved, 'Favourite'),
      round(t.watched ? 'Mark as not watched' : 'Mark as watched', 'check', onWatched, t.watched, 'Watched'),
      phone &&
        round(
          t.mine ? 'Your rating: ' + t.mine : 'Your rating',
          'star',
          () => this.setState({ rating: true }),
          t.mine ? true : undefined,
          t.mine ? t.mine + ' of 10' : 'Rate',
        ),
    ];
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
          // Of a series, these are only for the episode that Play starts.
          !t.film && h('p', { class: 'l-for' }, s.target && s.target.Id && 'For ' + epCode(s.target)),
          h('div', { class: 'choices' }, s.target && choices),
        ),
        h(Name, { text: t.t }),
        h(
          'dl',
          { class: 'l-known' + (known.length > 5 ? ' l-six' : '') },
          known.map(([n, v]) => h('div', { key: n, title: String(v) }, h('dt', null, n), h('dd', null, v))),
        ),
        h(About, { key: 'about' + t.id, text: t.about }),
        h(
          'div',
          { class: 'acts' },
          h('button', { class: 'play', onClick: () => this.playTitle() }, icon('play'), h('span', null, playText(t))),
          !basic &&
            (phone
              ? this.more(actions)
              : h(Tray, { key: 'acts' + t.id, name: 'More for this title' }, [
                  ...actions(),
                  h(
                    Menu,
                    {
                      key: 'rate',
                      name: t.mine ? 'Your rating: ' + t.mine : 'Your rating',
                      cls: 'round' + (t.mine ? ' on' : ''),
                      label: t.mine ? String(t.mine) : icon('star'),
                    },
                    (shut) => this.ratings(shut),
                  ),
                  this.more(),
                ])),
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
            h(Seasons, {
              seasons: s.seasons,
              season: s.season,
              was: s.was,
              basic,
              onPick: (id) => {
                this.setState({ tab: null });
                this.openSeason(id);
              },
              onMark: (season, played) => this.markSeason(season, played),
              onPutBack: (season) => this.putBack(season),
            }),
        ),
        h('div', { class: 'section' }, this.section(tab)),
        !t.film &&
          h(
            'div',
            { class: 'l-spot' },
            h(
              'div',
              { class: 'l-stack', ref: this.spot },
              this.openedEpisode(),
              h(Frames, { key: 'frames', shown: tab === 'Episodes' && !(s.eps && !s.eps.length), basic, downloads }),
            ),
            h('div', { class: 'l-ghost', ref: this.ghost }),
          ),
      ),
    );
  }
}
