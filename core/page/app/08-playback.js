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
async function play(item) {
  undone();
  const c = api();
  const mine = await ownSession();
  if (!mine) throw new Error('This app has no session on the server.');
  const { id, at, shuffle, ...picked } = item;
  await c.sendPlayCommand(mine.Id, {
    ItemIds: id,
    PlayCommand: shuffle ? 'PlayShuffle' : 'PlayNow',
    StartPositionTicks: at || 0,
    ...picked,
  });
}

// Ends what was asked for and is still loading. Jellyfin only stops a film that has started, so its video is held back until
// then, and is never seen. A phone's own player has no video on the page, but the server knows of it.
function unplay() {
  undone();
  document.addEventListener('play', holdBack, true);
  let turns = 0,
    seen = false;
  undoing = setInterval(async () => {
    const mine = undoing,
      video = document.querySelector('.videoPlayerContainer video'),
      // What is started from one of Jellyfin's own pages is wanted.
      elsewhere = !document.documentElement.classList.contains('lounge-on') && !location.hash.startsWith('#/video');
    if (video && !video.paused) video.pause();
    if ((seen && !video) || elsewhere || ++turns > 600) undone();
    else if (turns % 10 === 0)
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

async function whatToPlay(t, userId) {
  if (t.set) return { id: t.members.join(','), at: 0 };
  if (t.film) return { id: t.id, at: t.at };
  if (t.next) return { id: t.next.Id, at: (t.next.UserData || {}).PlaybackPositionTicks || 0 };
  const first = (await get('Shows/' + t.id + '/Episodes', { userId, Limit: 40 })).Items;
  const pick = first.find((e) => e.ParentIndexNumber !== 0 && e.LocationType !== 'Virtual') || first[0];
  if (!pick) throw new Error('This series has no episodes yet.');
  return { id: pick.Id, at: 0 };
}
