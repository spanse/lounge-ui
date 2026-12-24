// Playing something.
// Jellyfin's own player does the playing: the server is asked to send this app a play command.
async function ownSession() {
  const c = api(),
    sessions = await c.getSessions({ deviceId: c.deviceId() });
  return sessions.find((s) => s.UserId === c.getCurrentUserId()) || sessions[0];
}
async function play(item) {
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
