// Playing something.
// Jellyfin's own player does the playing: the server is asked to send this app a play command.
async function ownSession() {
  const c = api(),
    sessions = await c.getSessions({ deviceId: c.deviceId() });
  return sessions.find((s) => s.UserId === c.getCurrentUserId()) || sessions[0];
}
let undoing = null;
const undone = () => {
  clearInterval(undoing);
  undoing = null;
  document.removeEventListener('play', holdBack, true);
};
// Paused before its first picture, Jellyfin does not go to its page for the player.
const holdBack = (e) => {
  if (e.target.closest('.videoPlayerContainer')) e.target.pause();
};
// A film that was given up may still have to be stopped, and would otherwise get in the way of the next one.
async function undoneFirst() {
  for (let i = 0; undoing && i < 40; i++) await new Promise((done) => setTimeout(done, 100));
}
// The page's line to the server, over which the server sends its commands. It breaks when a phone sleeps, and Jellyfin can
// take minutes to make a new one. A command that is sent meanwhile is lost.
const line = () => (api()._sdk || {}).webSocket;
// Hands Jellyfin a play command within the page, exactly as if it had come over that line. Returns whether that worked.
async function playHere({ id, at, shuffle, ...picked }) {
  const waiting = line() && line().subscriptions,
    takes = [...((waiting && waiting.get('Play')) || [])];
  if (!takes.length) return false;
  let ItemIds = id.split(',');
  // The server is what shuffles, so without it the order is asked for.
  if (shuffle) {
    const inside = { ParentId: id, Recursive: true, IncludeItemTypes: 'Movie,Episode,Video', IsMissing: false };
    const { Items } = await get('Items', { userId: api().getCurrentUserId(), ...inside, SortBy: 'Random', Limit: 300 });
    ItemIds = Items.map((i) => i.Id);
  }
  takes.forEach((take) => take({ MessageType: 'Play', Data: { ItemIds, PlayCommand: 'PlayNow', StartPositionTicks: at || 0, ...picked } }));
  return true;
}
// wanted: whether it still is, as Back can be pressed at any time.
async function play(item, wanted = () => true) {
  undone();
  ownPlayer.look();
  const c = api(),
    open = line() && line().socketStatus === WebSocket.OPEN;
  if (line() && !open && (await playHere(item))) return;
  const mine = await ownSession();
  if (!wanted()) return;
  if (!mine) {
    if (await playHere(item)) return;
    throw new Error('This app has no session on the server.');
  }
  const { id, at, shuffle, ...picked } = item;
  let came = false;
  // Listening while the line is broken would make Jellyfin open a second one.
  const deaf = open && c.subscribe ? c.subscribe(['Play'], () => (came = true)) : null;
  try {
    await c.sendPlayCommand(mine.Id, {
      ItemIds: id,
      PlayCommand: shuffle ? 'PlayShuffle' : 'PlayNow',
      StartPositionTicks: at || 0,
      ...picked,
    });
    if (!deaf) return;
    for (let i = 0; !came && i < 30 && wanted(); i++) await new Promise((done) => setTimeout(done, 100));
  } finally {
    if (deaf) deaf();
  }
  // The line looked open, but nothing came through.
  if (!came && wanted()) await playHere(item);
}

// Jellyfin's app for Android has a player of its own, outside the page, which cannot be given a theme. While the web
// player is chosen, the app is told that its player cannot play anything, and then Jellyfin uses the one in the page.
const ownPlayer = {
  usual: 'Web', // the administrator's choice
  mine: undefined, // this device's
  now: () => ownPlayer.mine || ownPlayer.usual,
  // Whether there is a choice: the app's settings can also name the page's player.
  choice() {
    try {
      return !!window.ExoPlayer && window.NativePlayer.isEnabled();
    } catch (e) {
      return false;
    }
  },
  look() {
    const app = window.ExoPlayer;
    if (!app || app.lounge) return;
    const real = app.canPlayItem;
    app.lounge = true;
    app.canPlayItem = function () {
      return !(ownPlayer.now() === 'Web' && window.LoungeHere()) && real.apply(this, arguments);
    };
  },
};

// The player says that it was paused and that it stopped at almost the same time. When the server hears them the other way around, it
// would show the film as paused for five more minutes.
async function forget() {
  try {
    const { NowPlayingItem, PlayState } = (await ownSession()) || {};
    if (!NowPlayingItem || document.querySelector('.videoPlayerContainer')) return;
    await api().reportPlaybackStopped({ ItemId: NowPlayingItem.Id, PositionTicks: (PlayState && PlayState.PositionTicks) || 0 });
  } catch (e) {
    console.warn('Lounge could not tell the server that nothing plays.', e);
  }
}

// Ends what was asked for and is still loading. Jellyfin only stops a film that has started, so its video is held back until
// then, and is never seen. A phone's own player has no video on the page, but the server knows of it.
// again: it was stopped while it was loading once more, for other audio. Jellyfin then no longer knows of it when that is done, so
// a Stop does nothing. Its player still cleans up after itself when the video says that it ended.
function unplay(again) {
  undone();
  document.addEventListener('play', holdBack, true);
  // One that is still waiting for its first picture has already been told to play, and could show it before the first look below.
  const begun = document.querySelector('.videoPlayerContainer video');
  if (begun) begun.pause();
  let turns = 0,
    seen = false;
  undoing = setInterval(async () => {
    const mine = undoing,
      video = document.querySelector('.videoPlayerContainer video'),
      // What is started from one of Jellyfin's own pages is wanted.
      elsewhere = !document.documentElement.classList.contains('lounge-on') && !location.hash.startsWith('#/video');
    if (video && !video.paused) video.pause();
    if (again && video && video.src && video.readyState) {
      video.dispatchEvent(new Event('ended'));
      if (window.Dashboard && window.Dashboard.hideLoadingMsg) window.Dashboard.hideLoadingMsg();
      seen = true;
      return;
    }
    if ((seen && !video) || elsewhere || ++turns > (again ? 200 : 600)) {
      undone();
      if (again && seen) setTimeout(forget, 1500);
    } else if (!again && turns % 10 === 0)
      try {
        const own = await ownSession();
        if (mine !== undoing || !own || !own.NowPlayingItem) return;
        await api().sendPlayStateCommand(own.Id, 'Stop');
        seen = true;
      } catch (e) {
        console.warn('Lounge could not stop what was loading.', e);
      }
  }, 100);
}
const loadingFilm = () => !!document.querySelector('.videoPlayerContainer, .mdlSpinnerActive');

// When any of these was last started, by the server's clock.
async function lastStarted(ids, userId) {
  const { Items } = await get('Items', { userId, Ids: ids, EnableImages: false, EnableTotalRecordCount: false });
  return Items.map((i) => (i.UserData || {}).LastPlayedDate || '').join();
}

// One item of a playlist, and what follows it. The server takes the ids in an address, which cannot be longer than this allows.
const QUEUE = 200;
function playFrom(items, n) {
  const first = items[n];
  if (!first) throw new Error('This playlist is empty.');
  return {
    id: items
      .slice(n, n + QUEUE)
      .map((i) => i.Id)
      .join(','),
    at: (first.UserData || {}).PlaybackPositionTicks || 0,
  };
}

async function whatToPlay(t, userId) {
  if (t.playlist) return playFrom(await playlistItems(userId, t.id), 0);
  if (t.set) return { id: t.members.join(','), at: 0 };
  if (t.film) return { id: t.id, at: t.at };
  const next = upNext(t);
  if (next) return { id: next.Id, at: (next.UserData || {}).PlaybackPositionTicks || 0 };
  const first = (await get('Shows/' + t.id + '/Episodes', { userId, Limit: 40 })).Items;
  const pick = first.find((e) => e.ParentIndexNumber !== 0 && e.LocationType !== 'Virtual') || first[0];
  if (!pick) throw new Error('This series has no episodes yet.');
  return { id: pick.Id, at: 0 };
}
