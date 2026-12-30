// The library: reading it from the server, and what is known about each title.
const FIELDS = 'Genres,DateCreated,DateLastMediaAdded,Overview,SortName,Width,Height';

// How sharp a picture is. The widths are those of Jellyfin's own filter. An old film is narrower, and then its height counts.
const QUALITIES = ['4K', 'HD', 'SD'];
const quality = ({ Width: w, Height: high }) => (!w ? null : w >= 3800 || high >= 2000 ? '4K' : w >= 1200 || high >= 700 ? 'HD' : 'SD');

function entry(i) {
  const u = i.UserData || {};
  return {
    id: i.Id,
    t: i.Name,
    sort: (i.SortName || i.Name).toLowerCase(),
    film: i.Type === 'Movie',
    y: i.ProductionYear,
    genres: i.Genres || [],
    about: i.Overview || '',
    r: i.CommunityRating,
    critic: i.CriticRating,
    mine: u.Rating,
    released: i.PremiereDate,
    seen: u.LastPlayedDate,
    eps: null,
    cert: i.OfficialRating,
    added: i.DateCreated || '',
    fresh: i.DateLastMediaAdded || '', // when a series last got an episode
    quality: quality(i),
    ticks: i.RunTimeTicks,
    seasons: 0,
    poster: i.ImageTags && i.ImageTags.Primary,
    backdrop: i.BackdropImageTags && i.BackdropImageTags[0],
    saved: !!u.IsFavorite,
    watched: !!u.Played,
    at: i.Type === 'Movie' ? u.PlaybackPositionTicks || 0 : 0,
    libs: new Set(),
    next: null,
    order: null,
  };
}

async function loadLibrary(userId) {
  const views = (await get('UserViews', { userId })).Items;
  const video = views.filter((v) => ['movies', 'tvshows', undefined, null, ''].includes(v.CollectionType));
  const titles = new Map();
  const counting = get('Items', {
    userId,
    Recursive: true,
    IncludeItemTypes: 'Season',
    EnableImages: false,
    EnableUserData: false,
    EnableTotalRecordCount: false,
  });
  const boxes = get('Items', {
    userId,
    Recursive: true,
    IncludeItemTypes: 'BoxSet,Playlist',
    Fields: 'Overview,DateCreated,SortName,ChildCount,PrimaryImageAspectRatio',
    EnableTotalRecordCount: false,
  });
  // A server set to group films into collections would otherwise send the collection in place of the films in it.
  const lists = await Promise.all(
    video.map((v) =>
      get('Items', {
        userId,
        ParentId: v.Id,
        Recursive: true,
        CollapseBoxSetItems: false,
        IncludeItemTypes: 'Movie,Series',
        Fields: FIELDS,
        EnableImageTypes: 'Primary,Backdrop',
        ImageTypeLimit: 1,
        EnableTotalRecordCount: false,
      }),
    ),
  );
  lists.forEach((l, n) =>
    l.Items.forEach((i) => {
      if (i.Type !== 'Movie' && i.Type !== 'Series') return;
      if (!titles.has(i.Id)) titles.set(i.Id, entry(i));
      titles.get(i.Id).libs.add(video[n].Id);
    }),
  );
  // Asking for season counts with the titles makes the server look each series up in turn, so count them from one list.
  const seasons = (await counting).Items;
  for (const s of seasons) {
    const t = titles.get(s.SeriesId);
    if (t && s.IndexNumber !== 0) t.seasons++;
  }
  const used = (v) => {
    for (const t of titles.values()) if (t.libs.has(v.Id)) return true;
    return false;
  };
  const libs = video.filter(used),
    sets = new Map(),
    playlists = new Map();
  for (const i of (await boxes).Items)
    if (i.Type === 'Playlist') playlists.set(i.Id, playlist(i));
    else sets.set(i.Id, { ...entry(i), film: false, set: true, seasons: 0, count: null, members: null });
  return {
    titles,
    sets,
    playlists,
    libs,
    music: views.filter((v) => v.CollectionType === 'music').map((v) => v.Id),
    others: views.filter((v) => !libs.includes(v) && !['boxsets', 'playlists', 'music'].includes(v.CollectionType)),
  };
}

// What an account has that has no films or series at all, such as only home videos. Libraries for films that are empty do not count.
const elsewhere = (data) => (data.titles.size ? [] : data.others.filter((v) => !['movies', 'tvshows'].includes(v.CollectionType)));

// A playlist is listed like a collection, but can hold single episodes, and in an order of its own. Its page is in 13-playlist.js.
function playlist(i) {
  const t = { ...entry(i), film: false, set: true, playlist: true, seasons: 0, count: i.ChildCount || 0, members: null };
  // One with music is played as music is, and its page shows covers.
  t.music = i.MediaType === 'Audio';
  // Jellyfin makes a square picture for a playlist. Posters stand in for it, as on a collection.
  if (!t.music && Math.abs((i.PrimaryImageAspectRatio || 0) - 1) < 0.1) t.poster = null;
  return t;
}
const playlistItems = async (userId, id, more) =>
  (await get('Playlists/' + id + '/Items', { userId, EnableImageTypes: 'Primary', ImageTypeLimit: 1, ...more })).Items;
// The films in a playlist, and the series that its episodes belong to.
const titlesIn = (items, titles) => Array.from(new Set(items.map((i) => i.SeriesId || i.Id))).filter((id) => titles.has(id));
// Its first titles are enough for its picture.
async function loadPlaylist(userId, data, list) {
  if (list.music || !list.count) return;
  list.collage = titlesIn(await playlistItems(userId, list.id, { Limit: 40, EnableUserData: false }), data.titles)
    .map((id) => data.titles.get(id))
    .filter((t) => t.poster);
}

// What a collection holds, in the order the server gives. Anything that is not a film or series here is left out.
async function loadSet(userId, data, set) {
  const l = (await get('Items', { userId, ParentId: set.id, EnableImages: false, EnableUserData: false, EnableTotalRecordCount: false }))
    .Items;
  set.members = l.map((i) => i.Id).filter((id) => data.titles.has(id));
  set.count = set.members.length;
  set.collage = set.members.map((id) => data.titles.get(id)).filter((t) => t.poster);
}

// Jellyfin's own page has two settings for what is next: for how many days a series that is no longer watched stays there, which is
// a year if nobody chose, and whether one that is watched again counts. Each browser remembers them for itself.
function limits(userId) {
  const kept = (name) => localStorage.getItem(userId + '-' + name),
    days = parseInt(kept('maxDaysForNextUp'), 10),
    since = new Date();
  since.setDate(since.getDate() - (days >= 0 ? days : 365));
  return { NextUpDateCutoff: since.toISOString().slice(0, 10), EnableRewatching: kept('enableRewatchingInNextUp') === 'true' };
}

// Marks what is part-watched, then what is next up, on the titles themselves.
async function loadProgress(userId, titles) {
  const [resume, next] = await Promise.all([
    get('UserItems/Resume', { userId, Limit: 60, MediaTypes: 'Video', IncludeItemTypes: 'Movie,Episode', EnableTotalRecordCount: false }),
    get('Shows/NextUp', { userId, Limit: 60, EnableTotalRecordCount: false, EnableResumable: false, ...limits(userId) }),
  ]);
  for (const t of titles.values()) {
    t.order = null;
    t.next = null;
    if (t.film) t.at = 0;
  }
  let n = 0;
  for (const i of resume.Items.concat(next.Items)) {
    const t = titles.get(i.Type === 'Episode' ? i.SeriesId : i.Id);
    if (!t || t.order !== null) continue;
    t.order = n++;
    if (t.film) {
      t.at = i.UserData.PlaybackPositionTicks;
      t.ticks = i.RunTimeTicks;
    } else t.next = i;
  }
}

// The episode to go on with. One that Jellyfin no longer lists, as it was not watched for a long time, is known from the episodes.
const upNext = (t) => t.next || (t.eps && t.eps.now) || null;

// Specials have no place of their own among the seasons, so they are not sorted apart.
const byNumber = (a, b) => (a.ParentIndexNumber || 1) - (b.ParentIndexNumber || 1) || (a.IndexNumber || 0) - (b.IndexNumber || 0);

// Adds up every series from its episodes: how many are left, how long they run, when one was last watched and which is next, how
// sharp most of them are, and which are favourites. Specials are left out of the sums, as they rarely count towards finishing a
// show. only: the id of the one series to add up.
async function loadEpisodes(userId, titles, only) {
  const all = (
      await get('Items', {
        userId,
        ...(only ? { ParentId: only } : {}),
        Recursive: true,
        IncludeItemTypes: 'Episode',
        IsMissing: false,
        Fields: 'Width,Height',
        EnableImages: false,
        EnableTotalRecordCount: false,
      })
    ).Items,
    by = new Map();
  for (const e of all)
    if (e.LocationType !== 'Virtual' && titles.has(e.SeriesId)) {
      if (!by.has(e.SeriesId)) by.set(e.SeriesId, []);
      by.get(e.SeriesId).push(e);
    }
  for (const [id, every] of by) {
    const main = every.filter((e) => e.ParentIndexNumber !== 0),
      l = main.length ? main : every,
      sum = { total: l.length, left: 0, ticks: 0, begun: false, now: null },
      sharp = l.map(quality),
      count = (q) => sharp.filter((x) => x === q).length;
    l.sort(byNumber);
    let seen = '',
      after = false;
    for (const e of l) {
      const u = e.UserData || {},
        at = u.PlaybackPositionTicks || 0;
      if (u.LastPlayedDate > seen) seen = u.LastPlayedDate;
      if (u.Played || at) sum.begun = true;
      if (u.Played) {
        after = true;
        if (!at) continue;
      }
      if (!u.Played) sum.left++;
      sum.ticks += Math.max(0, (e.RunTimeTicks || 0) - at);
      // The part-watched one, or else the first one not watched after the last that was.
      if (at && (!sum.now || !sum.now.UserData.PlaybackPositionTicks)) sum.now = e;
      else if (after && !sum.now) {
        sum.now = e;
        after = false;
      }
    }
    const t = titles.get(id);
    t.eps = sum;
    t.quality = QUALITIES.filter(count).sort((a, b) => count(b) - count(a))[0] || null;
    t.loved = every.filter((e) => (e.UserData || {}).IsFavorite).sort(byNumber);
    if (seen) t.seen = seen;
  }
}

/* what can be shown with each title. Each has a fixed name and place, the same for every title. */
const INFO = ['Status', 'Current', 'Time left'];
const MEANS = {
  Status: 'Not started, in progress or finished',
  Current: 'The episode you are on, and how far in you are',
  'Time left': 'How long the rest takes to watch',
};
const named = (n, t) => (n !== 'Current' ? n : t.film ? 'Watched so far' : 'Current episode');
const status = (t) =>
  t.set
    ? ''
    : t.film
      ? t.at
        ? 'In progress'
        : t.watched
          ? 'Finished'
          : 'Not started'
      : !t.eps
        ? ''
        : !t.eps.left
          ? 'Finished'
          : t.eps.begun
            ? 'In progress'
            : 'Not started';
const ticksLeft = (t) =>
  t.set ? null : t.film ? (t.at ? t.ticks - t.at : t.watched ? null : t.ticks) || null : (t.eps && t.eps.left && t.eps.ticks) || null;
// The episode being watched, or how far into a film, and then how far into that episode.
function current(t) {
  const e = upNext(t),
    at = t.film ? t.at : e && e.UserData ? e.UserData.PlaybackPositionTicks : 0,
    time = at ? length(at) + ' in' : '';
  return t.film ? [time || '\u2013', ''] : e && status(t) === 'In progress' ? [epCode(e), time] : ['\u2013', ''];
}
// The name, the value and any second part of each. A dash means there is no value. Empty means it is still being counted.
function info(t, show) {
  const known = status(t),
    left = ticksLeft(t);
  return INFO.filter((n) => show.includes(n)).map((n) => [
    n,
    ...(!known
      ? ['']
      : n === 'Status'
        ? [known]
        : n === 'Current'
          ? current(t)
          : [left ? length(left) : '\u2013', left && !t.film ? plural(t.eps.left, 'episode') : '']),
  ]);
}

// How far in, and what is left, for whatever Play would start.
function progress(t) {
  const e = upNext(t),
    at = t.film ? t.at : e && e.UserData ? e.UserData.PlaybackPositionTicks : 0,
    all = t.film ? t.ticks : e && e.RunTimeTicks;
  return at && all ? { pct: Math.min(100, (at / all) * 100), left: length(all - at) + ' left' } : null;
}
const playText = (t) => {
  if (t.set) return 'Play all';
  const p = progress(t),
    e = upNext(t);
  return p ? 'Resume, ' + p.left : e ? 'Play ' + epCode(e) : 'Play';
};
// The genre being browsed always comes first, so it is clear why a title is listed.
const genreText = (t, chosen, most = 2) =>
  (chosen && t.genres.includes(chosen) ? [chosen].concat(t.genres.filter((g) => g !== chosen)) : t.genres).slice(0, most).join(', ');
const facts = (t, chosen, most) =>
  t.set
    ? t.count === null
      ? ''
      : t.playlist
        ? joined([plural(t.count, 'item'), length(t.ticks)])
        : plural(t.count, 'title')
    : joined([
        t.y,
        genreText(t, chosen, most),
        t.film ? length(t.ticks) : t.seasons ? plural(t.seasons, 'season') : '',
        t.cert,
        t.r ? 'Rated ' + t.r.toFixed(1) : '',
      ]);
// Posters come in a few sizes, as the server keeps a copy of each that was asked for. This is the smallest that is sharp when
// shown this high. A poster in memory takes the square of its size, however small it is shown.
const POSTERS = [360, 480, 675];
const sharp = (high) => POSTERS.find((n) => n >= high * (window.devicePixelRatio || 1)) || 675;
const tilePoster = () => Math.min(480, sharp(345)); // a tile of the grid is never higher than this
// The carousel's own. It only grows, and not while the carousel is there, so its posters are never exchanged in view.
let flowPoster = 360;
const growPoster = (high) => (flowPoster = Math.max(flowPoster, sharp(high * 1.03)));
const posterUrl = (t, height = 675) =>
  t.poster ? image(t.id, 'Primary', t.poster, { fillHeight: height, fillWidth: Math.round(height / 1.5) }) : null;
