// The music of the library: its pages, and what can be done with a song, an album or an artist. What plays it is in 16-music-player.js.
const MUSIC_TABS = {
  overview: 'Overview',
  albums: 'Albums',
  artists: 'Artists',
  songs: 'Songs',
  genres: 'Genres',
  lists: 'Playlists',
  saved: 'Favourites',
};
const EASY_TABS = ['albums', 'artists', 'lists', 'saved']; // in Ultra Basic
const SONGS = 100; // songs read at a time
// How albums and artists can be sorted here, and songs by the server, which can have a great many. down: the highest first.
const WAYS = {
  albums: ['A to Z', 'Artist', 'Year', 'Added'],
  artists: ['A to Z', 'Added'],
  songs: {
    'A to Z': { by: 'SortName' },
    Artist: { by: 'AlbumArtist,Album,ParentIndexNumber,IndexNumber,SortName' },
    Album: { by: 'Album,ParentIndexNumber,IndexNumber,SortName' },
    Year: { by: 'ProductionYear,Album,ParentIndexNumber,IndexNumber', down: true },
    Added: { by: 'DateCreated,Album,ParentIndexNumber,IndexNumber', down: true },
    'Most played': { by: 'PlayCount,SortName', down: true },
  },
};
const inOrder = (list, way, flip) =>
  way === 'Artist'
    ? list.slice().sort((a, b) => (flip ? -1 : 1) * (order.compare(a.by, b.by) || (a.y || 0) - (b.y || 0) || alphabet(a, b)))
    : list.slice().sort(sorter(way, flip));

/* Asking the server */
const LITTLE = { ImageTypeLimit: 1, EnableImageTypes: 'Primary', EnableTotalRecordCount: false };
const every = async (query) => (await get('Items', { userId: api().getCurrentUserId(), Recursive: true, ...LITTLE, ...query })).Items;
const albumsBy = (query) => every({ IncludeItemTypes: 'MusicAlbum', SortBy: 'ProductionYear,SortName', SortOrder: 'Descending', ...query });
const songsBy = (query) => every({ IncludeItemTypes: 'Audio', ...query });
const ON_ALBUM = 'ParentIndexNumber,IndexNumber,SortName';
// The songs of anything. mix: in a random order, so that a part of a great many is a part of all of them.
function songsOf(item, mix) {
  const by = (usual) => (mix ? { SortBy: 'Random', Limit: ATONCE } : { SortBy: usual, Limit: 1000 });
  if (item.Type === 'Audio') return Promise.resolve([item]);
  if (item.Type === 'Playlist') return playlistItems(api().getCurrentUserId(), item.Id);
  if (item.Type === 'MusicAlbum') return songsBy({ ParentId: item.Id, ...by(ON_ALBUM) });
  if (item.Type === 'MusicArtist') return songsBy({ ArtistIds: item.Id, ...by('Album,' + ON_ALBUM) });
  return songsBy({ Genres: item.Name, ...by('AlbumArtist,Album,' + ON_ALBUM) });
}
const mixOf = async (item) => (await get('Items/' + item.Id + '/InstantMix', { userId: api().getCurrentUserId(), Limit: ATONCE })).Items;

// What each page needs. was: what it had before, for songs that are read bit by bit.
const reading = {
  async overview() {
    const heard = { IsPlayed: true, SortOrder: 'Descending', Limit: 12 };
    const [added, recent, often] = await Promise.all([
      every({ IncludeItemTypes: 'MusicAlbum', SortBy: 'DateCreated,SortName', SortOrder: 'Descending', Limit: 12 }),
      songsBy({ ...heard, SortBy: 'DatePlayed' }),
      songsBy({ ...heard, SortBy: 'PlayCount' }),
    ]);
    return { added, recent, often };
  },
  async albums() {
    const l = await every({ IncludeItemTypes: 'MusicAlbum', Fields: 'SortName,DateCreated', SortBy: 'SortName' });
    return { list: l.map((i) => ({ ...entry(i), by: i.AlbumArtist || '', item: i })) };
  },
  async artists({ music: ids }) {
    const { Items } = await get('Artists/AlbumArtists', {
      userId: api().getCurrentUserId(),
      ...(ids.length === 1 ? { ParentId: ids[0] } : {}),
      ...LITTLE,
      Fields: 'SortName,DateCreated',
    });
    return { list: Items.map((i) => ({ ...entry(i), item: i })) };
  },
  async songs(_, place, was) {
    const { way, flip } = place,
      { by, down } = WAYS.songs[way] || WAYS.songs['A to Z'],
      have = (was && was.list) || [];
    const { Items, TotalRecordCount: total } = await get('Items', {
      userId: api().getCurrentUserId(),
      Recursive: true,
      IncludeItemTypes: 'Audio',
      SortBy: by,
      SortOrder: !!down !== !!flip ? 'Descending' : 'Ascending',
      ...LITTLE,
      EnableTotalRecordCount: true,
      StartIndex: have.length,
      Limit: SONGS,
    });
    return { list: have.concat(Items), total: Items.length ? total : have.length };
  },
  async genres({ music: ids }) {
    // Only with a library of music does the server give the genres of music.
    const all = await Promise.all(
        ids.map((ParentId) => get('Genres', { userId: api().getCurrentUserId(), ParentId, ...LITTLE, SortBy: 'SortName' })),
      ),
      seen = new Map();
    all.forEach((l) => l.Items.forEach((i) => seen.has(i.Name) || seen.set(i.Name, i)));
    return { list: [...seen.values()].sort((a, b) => order.compare(a.Name, b.Name)) };
  },
  lists: async () => ({}),
  async saved() {
    const liked = { IsFavorite: true, SortBy: 'SortName' };
    const [songs, albums, artists] = await Promise.all([
      songsBy({ ...liked, SortBy: 'AlbumArtist,Album,' + ON_ALBUM }),
      every({ ...liked, IncludeItemTypes: 'MusicAlbum' }),
      get('Artists', { userId: api().getCurrentUserId(), IsFavorite: true, ...LITTLE }).then((r) => r.Items),
    ]);
    return { songs, albums, artists };
  },
  async album(_, { id }) {
    const userId = api().getCurrentUserId();
    const [item, songs, similar] = await Promise.all([
      get('Items/' + id, { userId }),
      songsBy({ ParentId: id, SortBy: ON_ALBUM }),
      get('Items/' + id + '/Similar', { userId, Limit: 6 }).then(
        (r) => r.Items,
        () => [],
      ),
    ]);
    return { item, songs, similar: similar.filter((i) => i.Type === 'MusicAlbum') };
  },
  async artist(_, { id }) {
    const userId = api().getCurrentUserId();
    const [item, albums, others, often, similar] = await Promise.all([
      get('Items/' + id, { userId }),
      albumsBy({ AlbumArtistIds: id }),
      albumsBy({ ContributingArtistIds: id }),
      songsBy({ ArtistIds: id, SortBy: 'PlayCount,SortName', SortOrder: 'Descending', Limit: 5 }),
      get('Items/' + id + '/Similar', { userId, Limit: 6 }).then(
        (r) => r.Items,
        () => [],
      ),
    ]);
    const own = new Set(albums.map((i) => i.Id));
    return {
      item,
      albums,
      others: others.filter((i) => !own.has(i.Id)),
      often,
      heard: often.some((i) => i.UserData && i.UserData.PlayCount),
      similar: similar.filter((i) => i.Type === 'MusicArtist'),
    };
  },
  async genre(_, { name }) {
    return {
      item: { Name: name, Type: 'MusicGenre' },
      albums: await albumsBy({ Genres: name, SortBy: 'SortName', SortOrder: 'Ascending' }),
    };
  },
  now: async () => ({}),
};
const placeKey = (p) => [p.k, p.id || p.name, p.way, p.flip].filter(Boolean).join('|');

const cover = (i, size = 360) => {
  const src = songPicture(i, size),
    round = i.Type === 'MusicArtist';
  return h(
    'span',
    { class: 'l-cover' + (round ? ' l-round' : '') },
    src ? h(Pic, { src, lazy: true }) : icon(round ? 'person' : 'note', 48),
  );
};

// What else can be done with a song, an album, an artist or a genre.
class MoreMusic extends Component {
  render({ item, cls, ids, onGo, say }, { adding }) {
    const song = item.Type === 'Audio',
      artist = (song && item.ArtistItems && item.ArtistItems[0]) || (!song && item.AlbumArtists && item.AlbumArtists[0]);
    const act = (text, run) =>
      h(
        'button',
        {
          key: text,
          class: 'hv',
          onClick: async () => {
            this.shut();
            try {
              await run();
            } catch (e) {
              say('That did not work. Please try again.', e);
            }
          },
        },
        text,
      );
    return h(
      Menu,
      { name: 'More for ' + item.Name, cls: cls || 'round', label: icon('more'), onOpen: () => this.setState({ adding: false }) },
      (shut) => {
        this.shut = shut;
        if (adding)
          return [
            h('button', { key: 'b', class: 'hv up', onClick: () => this.setState({ adding: false }) }, 'Back'),
            h(AddTo, {
              key: 'a',
              what: 'playlist',
              kind: 'Audio',
              t: { id: ids || item.Id },
              userId: api().getCurrentUserId(),
              onDone: (m) => {
                shut();
                say(m);
                app.refresh();
              },
              onError: (m, e) => {
                shut();
                say(m, e);
              },
            }),
          ];
        return [
          act('Play next', async () => {
            music.add(await songsOf(item), true);
            say(item.Name + ' plays next.');
          }),
          act('Add to queue', async () => {
            music.add(await songsOf(item));
            say(item.Name + ' is in the queue.');
          }),
          item.Id && act('Instant mix', async () => music.start(await mixOf(item))),
          item.Id && h('button', { key: 'p', class: 'hv', onClick: () => this.setState({ adding: true }) }, 'Add to playlist'),
          song && item.AlbumId && act('Go to the album', () => onGo({ k: 'album', id: item.AlbumId })),
          artist && act('Go to the artist', () => onGo({ k: 'artist', id: artist.Id })),
        ];
      },
    );
  }
}

// The heart of a song, an album or an artist.
class Heart extends Component {
  render({ item, cls, words, say }) {
    const on = !!(item.UserData && item.UserData.IsFavorite);
    return h(
      'button',
      {
        class: 'second hv l-heart ' + (cls || '') + (on ? ' on' : ''),
        'aria-pressed': String(on),
        'aria-label': 'Favourite: ' + item.Name,
        title: 'Favourite',
        onClick: async () => {
          const put = (i, IsFavorite) => {
            i.UserData = { ...i.UserData, IsFavorite };
            this.forceUpdate();
          };
          put(item, !on);
          if (!on) sounds.say('favourite');
          try {
            await api().updateFavoriteStatus(api().getCurrentUserId(), item.Id, !on);
            // The pages that were read before are read again when they are next opened.
            app.tunes.forEach((kept) => (kept.old = true));
            // This one can have been read again just before it was saved.
            const { item: now } = this.props;
            if (now !== item && now.Id === item.Id) put(now, !on);
          } catch (e) {
            put(item, on);
            say('Could not save that change.', e);
          }
        },
      },
      icon('saved'),
      words && h('span', null, words),
    );
  }
}

// A song in a list. n: its place there. Pressing it plays the list from it on.
function Tune({ item, list, n, place, pictured, basic, onGo, say }) {
  const now = music.now(),
    on = music.live() && !!now && now.Id === item.Id,
    plays = on && music.status !== 'paused';
  return h(
    'div',
    { class: 'l-song' + (on ? ' on' : '') },
    h(
      'button',
      {
        class: 'l-song-go',
        'aria-label': (plays ? 'Pause ' : 'Play ') + item.Name,
        onClick: () => (on ? music.toggle() : music.start(list, n)),
      },
      h('span', { class: 'l-place' }, on ? icon(plays ? 'pause' : 'play', 20) : place),
      pictured && cover(item, 120),
      h(
        'span',
        { class: 'l-song-words' },
        h('b', null, item.Name),
        h('span', null, joined([singers(item), pictured && item.Album]) || '\u00a0'),
      ),
      h('span', { class: 'l-time' }, time(item.RunTimeTicks)),
    ),
    !basic && h(Heart, { item, cls: 'round', say }),
    !basic && h(MoreMusic, { item, onGo, say }),
  );
}

class Music extends Component {
  constructor(props) {
    super(props);
    this.pane = createRef();
    this.letters = createRef();
  }
  componentDidMount() {
    this.load();
    this.arrive();
  }
  componentDidUpdate(prev) {
    const moved = placeKey(prev.place) !== placeKey(this.props.place);
    if (prev.stamp !== this.props.stamp) this.props.was.forEach((x) => (x.old = true));
    if (moved || prev.stamp !== this.props.stamp) this.load();
    if (moved) this.arrive();
  }
  componentWillUnmount() {
    this.gone = true;
  }
  kept(place = this.props.place) {
    const key = placeKey(place),
      { was } = this.props;
    if (!was.has(key)) was.set(key, { data: null, top: 0, shown: PAGE });
    return was.get(key);
  }
  // Where the page was left, once there is something on it.
  arrive() {
    const { top } = this.kept();
    if (this.pane.current) this.pane.current.scrollTop = top;
  }
  async load(more) {
    const { place, library } = this.props,
      kept = this.kept(place);
    if (kept.busy || (kept.data && !kept.old && !more)) return;
    const first = !kept.data;
    let missed = false;
    kept.busy = true;
    kept.failed = false;
    // Set first, so that a change made while this is read is not missed.
    if (!more) kept.old = false;
    try {
      const data = await reading[place.k](library, place, more ? kept.data : null);
      kept.data = data;
    } catch (e) {
      console.warn('Lounge could not read the music.', e);
      kept.failed = !kept.data;
      missed = true;
      if (!more) kept.old = true;
    }
    kept.busy = false;
    if (this.gone) return;
    this.setState({}, () => first && placeKey(this.props.place) === placeKey(place) && this.arrive());
    // Something changed while this was read.
    if (kept.old && !missed && !more && placeKey(this.props.place) === placeKey(place)) this.load();
  }
  onScroll(e) {
    const b = e.currentTarget,
      kept = this.kept(),
      { data } = kept,
      { k } = this.props.place;
    kept.top = b.scrollTop;
    if (this.letters.current) this.letters.current.mark(this.here());
    if (!data || !data.list || b.scrollTop + b.clientHeight * 3 < b.scrollHeight) return;
    if (k === 'songs') {
      if (data.list.length < data.total) this.load(true);
    } else if (kept.shown < data.list.length) {
      kept.shown += PAGE;
      this.setState({});
    }
  }
  // The first tile that is not scrolled past.
  here() {
    const box = this.pane.current,
      l = box ? Array.from(box.querySelectorAll('.tile')) : [],
      top = box ? box.getBoundingClientRect().top + 30 : 0;
    return Math.max(
      0,
      l.findIndex((el) => el.getBoundingClientRect().bottom > top),
    );
  }
  jump(at) {
    if (at < 0) return;
    const kept = this.kept();
    kept.shown = Math.max(kept.shown, at + PAGE);
    this.setState({}, () => {
      const box = this.pane.current,
        el = box.querySelectorAll('.tile')[at];
      box.scrollTop += el.getBoundingClientRect().top - box.getBoundingClientRect().top - 14;
      if (this.letters.current) this.letters.current.mark(at);
    });
  }
  // One of these at a time, as the server can take a moment.
  async play(item, mix) {
    if (this.fetching) return;
    this.fetching = true;
    try {
      await music.start(await songsOf(item, mix), 0, mix);
    } catch (e) {
      this.props.say('Could not start the music.', e);
    } finally {
      this.fetching = false;
    }
  }

  /* pieces */
  tile(i) {
    const { onGo } = this.props,
      artist = i.Type === 'MusicArtist';
    return h(
      'button',
      { key: i.Id, class: 'tile l-square', onClick: () => onGo({ k: artist ? 'artist' : 'album', id: i.Id }) },
      cover(i),
      h('span', { class: 't' }, i.Name),
      h('span', { class: 's' }, artist ? '\u00a0' : joined([i.AlbumArtist, i.ProductionYear]) || '\u00a0'),
    );
  }
  tiles(name, list) {
    return (
      list.length > 0 &&
      h(
        'section',
        { key: name },
        h('h2', null, name),
        h(
          'div',
          { class: 'grid' },
          list.map((i) => this.tile(i)),
        ),
      )
    );
  }
  songs(name, list, { pictured = true, numbered } = {}) {
    const { basic, onGo, say } = this.props;
    let disc = null;
    return (
      list.length > 0 &&
      h(
        'section',
        { key: name || 'songs' },
        name && h('h2', null, name),
        list.map((item, n) => {
          const next = numbered && list[list.length - 1].ParentIndexNumber > 1 && item.ParentIndexNumber !== disc && item.ParentIndexNumber;
          disc = item.ParentIndexNumber;
          return [
            next && h('h3', { key: 'd' + next }, 'Disc ' + next),
            h(Tune, { key: item.Id + n, item, list, n, place: numbered ? item.IndexNumber || n + 1 : n + 1, pictured, basic, onGo, say }),
          ];
        }),
      )
    );
  }
  // The top of a page about one thing: its picture, what it is, and what can be done with it.
  hero(item, kind, about, links) {
    const { basic, onGo, say } = this.props;
    return h(
      'section',
      { class: 'l-hero', key: 'hero' },
      cover(item, 480),
      h(
        'div',
        { class: 'l-hero-words' },
        h('p', null, kind),
        h('h1', null, item.Name),
        h('p', null, about || '\u00a0'),
        links && h('div', { class: 'l-by' }, links),
        h(
          'div',
          { class: 'acts' },
          h('button', { class: 'play', onClick: () => this.play(item) }, icon('play'), h('span', null, 'Play')),
          h('button', { class: 'second hv l-mix', onClick: () => this.play(item, true) }, icon('shuffle', 20), h('span', null, 'Shuffle')),
          !basic && item.Id && h(Heart, { item, cls: 'round', say }),
          !basic && h(MoreMusic, { item, onGo, say }),
        ),
      ),
    );
  }
  link(i, k) {
    return h(
      'button',
      { key: i.Id || i.Name, class: 'link', onClick: () => this.props.onGo({ k, id: k === 'genre' ? undefined : i.Id, name: i.Name }) },
      i.Name,
    );
  }

  /* pages */
  overview({ added, recent, often }) {
    return [
      h(
        'div',
        { key: 'all', class: 'acts l-first' },
        h(
          'button',
          {
            class: 'play',
            disabled: !added.length,
            onClick: async () => {
              try {
                await music.start(await songsBy({ SortBy: 'Random', Limit: ATONCE }));
              } catch (e) {
                this.props.say('Could not start the music.', e);
              }
            },
          },
          icon('shuffle', 20),
          h('span', null, 'Shuffle all music'),
        ),
      ),
      this.tiles('Recently added', added),
      this.songs('Recently played', recent),
      this.songs('Most played', often),
      !added.length && h('p', { key: 'none' }, 'There is no music in your library yet.'),
    ];
  }
  grid({ list }, kept) {
    const { way, flip } = this.props.place,
      all = kept.sorted && kept.sorted.of === list ? kept.sorted.list : inOrder(list, way || 'A to Z', flip);
    kept.sorted = { of: list, list: all };
    return all.length
      ? h(
          'div',
          { class: 'grid', key: 'grid' },
          all.slice(0, kept.shown).map((t) => this.tile(t.item)),
        )
      : h('p', { key: 'none' }, 'Nothing here yet.');
  }
  genres({ list }) {
    return h(
      'div',
      { class: 'l-genres', key: 'genres' },
      list.map((g) =>
        h('button', { key: g.Name, class: 'second hv', onClick: () => this.props.onGo({ k: 'genre', name: g.Name }) }, g.Name),
      ),
      !list.length && h('p', null, 'No genres here yet.'),
    );
  }
  lists() {
    const { library, onList } = this.props,
      all = Array.from(library.playlists.values())
        .filter((t) => t.music)
        .sort(alphabet);
    return all.length
      ? h(
          'div',
          { class: 'grid', key: 'lists' },
          all.map((t) =>
            h(
              'button',
              { key: t.id, class: 'tile l-square', onClick: () => onList(t) },
              cover({ Id: t.id, ImageTags: { Primary: t.poster } }),
              h('span', { class: 't' }, t.t),
              h('span', { class: 's' }, facts(t)),
            ),
          ),
        )
      : h('p', { key: 'none' }, 'No playlists with music yet. Choose Add to playlist under More beside a song or an album.');
  }
  saved({ songs, albums, artists }) {
    return songs.length + albums.length + artists.length
      ? [this.tiles('Artists', artists), this.tiles('Albums', albums), this.songs('Songs', songs)]
      : h('p', { key: 'none' }, 'No favourites yet. Choose the heart beside a song, an album or an artist.');
  }
  album({ item, songs, similar }) {
    const artists = item.AlbumArtists || [];
    return [
      this.hero(
        item,
        'Album',
        joined([item.ProductionYear, plural(songs.length, 'song'), length(songs.reduce((n, i) => n + (i.RunTimeTicks || 0), 0))]),
        [...artists.map((a) => this.link(a, 'artist')), ...(item.Genres || []).slice(0, 3).map((Name) => this.link({ Name }, 'genre'))],
      ),
      this.songs(null, songs, { pictured: false, numbered: true }),
      this.tiles('Similar albums', similar),
    ];
  }
  artist({ item, albums, others, often, heard, similar }) {
    return [
      this.hero(
        item,
        'Artist',
        plural(albums.length, 'album'),
        (item.Genres || []).slice(0, 4).map((Name) => this.link({ Name }, 'genre')),
      ),
      item.Overview && h('p', { key: 'about', class: 'l-life' }, item.Overview),
      heard && this.songs('Most played', often),
      this.tiles('Albums', albums),
      this.tiles('Appears on', others),
      this.tiles('Similar artists', similar),
    ];
  }
  genre({ item, albums }) {
    return [this.hero(item, 'Genre', plural(albums.length, 'album')), this.tiles('Albums', albums)];
  }
  body(place, kept) {
    const { data } = kept,
      { k } = place;
    if (kept.failed)
      return [
        h('p', { key: 'no', role: 'status' }, 'Could not read the music.'),
        h('div', { key: 'acts', class: 'acts' }, h('button', { class: 'play', onClick: () => this.load() }, 'Try again')),
      ];
    if (!data)
      return h(
        'div',
        { class: 'grid', key: 'ghosts', role: 'status', 'aria-label': 'Loading' },
        several(12, (i) => h('span', { key: i, class: 'tile l-square' }, pulse('l-cover', i % 6), pulse('text', i % 6))),
      );
    if (k === 'albums' || k === 'artists') return this.grid(data, kept);
    if (k === 'songs') return this.songs(null, data.list) || h('p', { key: 'none' }, 'Nothing here yet.');
    return this[k](data);
  }
  // Sorting, for the pages that have it.
  sorts(place) {
    const { k, way = 'A to Z', flip } = place,
      ways = WAYS[k] && (Array.isArray(WAYS[k]) ? WAYS[k] : Object.keys(WAYS[k])),
      { onSort } = this.props,
      // Whether the highest is first, as the arrow says.
      down = !!((WAYS[k] && WAYS[k][way]) || SORTS[way] || {}).down !== !!flip;
    return h(
      'div',
      { class: 'l-orders' + (ways ? '' : ' l-gone') },
      h(Choice, {
        name: 'Sort',
        value: way,
        options: (ways || ['A to Z']).map((v) => ({ v, t: v })),
        onPick: (to) => onSort(k, to, false),
      }),
      h(
        'button',
        {
          class: 'second hv round',
          'aria-label': 'Reverse the order',
          title: 'Reverse the order',
          'aria-pressed': String(!!flip),
          onClick: () => onSort(k, way, !flip),
        },
        h('span', { class: 'way' + (down ? ' down' : '') }, icon('rise', 18)),
      ),
    );
  }
  render({ place, phone, basic, stamp, onGo, onTab, say }) {
    const kept = this.kept(place),
      { k } = place,
      tabs = Object.keys(MUSIC_TABS).filter((t) => !basic || EASY_TABS.includes(t)),
      body = k !== 'now' && this.body(place, kept), // it also puts the list in order, which the letters need
      letters =
        (k === 'albums' || k === 'artists') &&
        kept.data &&
        kept.sorted &&
        (place.way || 'A to Z') === 'A to Z' &&
        kept.sorted.list.length > 20;
    // The queue has a page of its own.
    if (k === 'now') return h(Playing, { phone, basic, stamp, onGo, say });
    return [
      h(
        'header',
        { class: phone ? 'l-strip l-music-strip' : 'bar l-music-bar', key: 'bar' },
        !phone && h('h1', null, 'Music'),
        h(
          'div',
          { class: 'seg glass', role: 'group', 'aria-label': 'Music' },
          tabs.map((t) =>
            h(
              'button',
              { key: t, class: k === t ? 'on' : '', 'aria-pressed': String(k === t), onClick: () => k !== t && onTab(t) },
              MUSIC_TABS[t],
            ),
          ),
        ),
        !phone && !basic && this.sorts(place),
      ),
      h(
        'div',
        { class: 'scroll l-music' + (letters ? ' l-lettered' : ''), key: 'music', ref: this.pane, onScroll: (e) => this.onScroll(e) },
        phone && !basic && WAYS[k] && this.sorts(place),
        body,
      ),
      letters &&
        h(Letters, {
          key: 'letters',
          ref: this.letters,
          list: kept.sorted.list,
          flip: place.flip,
          at: () => this.here(),
          onJump: (at) => this.jump(at),
        }),
    ];
  }
}

// How the rest of Lounge uses it.
extend(
  App,
  class {
    musicPage() {
      const s = this.state;
      return h(Music, {
        key: 'music',
        place: s.music[s.music.length - 1],
        was: this.tunes,
        library: s.data,
        stamp: s.stamp,
        played: s.played,
        phone: s.phone,
        basic: s.mode === 'basic',
        say: (m, e) => this.say(m, e),
        onGo: (place) => this.goMusic(place),
        onTab: (k) => this.setState((x) => ({ music: [this.tabPlace(k, x)] })),
        onSort: (k, way, flip) => this.setState({ airs: { ...s.airs, [k]: [way, flip] }, music: [{ k, way, flip }] }),
        onList: (t) => this.openPlaylist(t),
      });
    }
    // A tab, in the order that it was last given.
    tabPlace(k, s = this.state) {
      const [way, flip] = (WAYS[k] && Array.isArray(s.airs[k]) && s.airs[k]) || [];
      return way && (Array.isArray(WAYS[k]) ? WAYS[k].includes(way) : WAYS[k][way]) ? { k, way, flip: !!flip } : { k };
    }
    // Opens a page about music on top of what is there, or the first one.
    goMusic(place) {
      this.unhold();
      this.setState((x) => {
        const there = x.music || [],
          last = there[there.length - 1];
        return {
          ...(x.soon ? x.soon.to : {}),
          soon: null,
          music:
            last && placeKey(last) === placeKey(place)
              ? there
              : there.concat(place || this.tabPlace(x.mode === 'basic' ? 'albums' : 'overview', x)),
          radio: false,
          guide: false,
          curator: false,
          prefs: false,
          open: null,
          seek: false,
          menu: false,
        };
      });
    }
    // The row in the menu. It is there when the server has music.
    musicRow(s) {
      const on = !!s.music && !s.prefs;
      return (
        s.data.music.length > 0 &&
        h(
          'button',
          {
            key: 'music',
            class: 'row hv big' + (on ? ' on' : ''),
            'aria-pressed': String(on),
            onClick: () => {
              this.setState({ music: null, q: '' });
              this.goMusic();
            },
          },
          h('span', { class: 'pet plain', 'aria-hidden': 'true', style: { width: '30px', height: '30px' } }, icon('note', 30)),
          h('span', { class: 't' }, 'Music'),
          h('span', { class: 'n' }, music.status === 'on' ? 'Playing' : ''),
        )
      );
    }
    async lookForMusic() {
      const q = this.state.q.trim(),
        find = { searchTerm: q, Limit: 24 };
      if (!this.state.data || !this.state.data.music.length) return;
      try {
        const [artists, albums, songs] = await Promise.all([
          get('Artists', { userId: this.props.userId, ...find, ...LITTLE }).then((r) => r.Items),
          every({ IncludeItemTypes: 'MusicAlbum', ...find }),
          songsBy({ ...find, Limit: 60 }),
        ]);
        if (!this.gone && this.state.q.trim() === q) this.setState({ tunes: { q, artists, albums, songs } });
      } catch (e) {
        console.warn('Lounge could not search for music.', e);
      }
    }
    // What a search finds of it.
    musicFound() {
      const { tunes, phone, mode } = this.state;
      if (!tunes) return h('div', { class: 'msg', key: 'none' }, 'Looking for music.');
      if (!this.countMusic()) return h('div', { class: 'msg', key: 'none' }, 'No music matches.');
      return h(MusicFound, {
        key: 'tunes',
        tunes,
        phone,
        basic: mode === 'basic',
        onGo: (p) => this.goMusic(p),
        say: (m, e) => this.say(m, e),
      });
    }
    countMusic() {
      const { tunes } = this.state;
      return tunes ? tunes.artists.length + tunes.albums.length + tunes.songs.length : 0;
    }
  },
);
class MusicFound extends Music {
  componentDidMount() {}
  componentDidUpdate() {}
  render({ tunes }) {
    return h(
      'div',
      { class: 'scroll l-music' },
      this.tiles('Artists', tunes.artists),
      this.tiles('Albums', tunes.albums),
      this.songs('Songs', tunes.songs),
    );
  }
}
