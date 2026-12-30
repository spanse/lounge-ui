// What plays music. Jellyfin's own player makes the sound, so that plays are counted, other formats are converted, and the buttons of a
// keyboard, a headset or a locked phone work. Lounge keeps the queue, tells that player what to do and follows what it does.
const ATONCE = 200; // songs that Jellyfin's player is given at once. It asks for them in one address, which has a limit
const BEFORE = 20; // how many of those are the ones before the song that was chosen
// Where that part of a list begins, for the song at n.
const within = (n, length) => (length <= ATONCE ? 0 : Math.max(0, n - BEFORE));
// The songs around the one at n that Jellyfin's player can be given. It leaves out a song that it was given before, and would then start with the
// wrong one, so they go no further than to where a song comes again.
const given = (list, n) => {
  const from = within(n, list.length),
    ids = list.slice(from, from + ATONCE).map((i) => i.Id),
    had = new Set([ids[n - from]]);
  let first = n - from,
    end = first + 1;
  while (end < ids.length && !had.has(ids[end])) had.add(ids[end++]);
  while (first > 0 && !had.has(ids[first - 1])) had.add(ids[--first]);
  return { ids: ids.slice(first, end), at: n - from - first };
};
const TURNS = ['RepeatNone', 'RepeatAll', 'RepeatOne'];
let copies = 0;
// A song can be in the queue twice, so each place in it has a key of its own.
const queued = (items) => items.map((i) => ({ ...i, key: 'q' + ++copies }));
const songPicture = (i, size = 200) => {
  const own = i.ImageTags && i.ImageTags.Primary,
    fit = { fillWidth: size, fillHeight: size };
  return own
    ? image(i.Id, 'Primary', own, fit)
    : i.AlbumId && i.AlbumPrimaryImageTag
      ? image(i.AlbumId, 'Primary', i.AlbumPrimaryImageTag, fit)
      : null;
};
const singers = (i) => (i.Artists && i.Artists.length ? i.Artists.join(', ') : i.AlbumArtist || '');
const time = (ticks) => {
  const s = Math.max(0, Math.floor((ticks || 0) / TICKS)),
    two = (n) => String(n).padStart(2, '0');
  return s < 3600
    ? Math.floor(s / 60) + ':' + two(s % 60)
    : Math.floor(s / 3600) + ':' + two(Math.floor((s % 3600) / 60)) + ':' + two(s % 60);
};

const music = {
  list: [], // the queue
  at: -1, // which of them plays
  status: 'off', // off, wait, on or paused
  repeat: TURNS[0],
  order: null, // while shuffled: the queue in its own order
  theirs: { ids: [], at: -1 }, // what Jellyfin's player was given
  goal: null, // the song that was asked for and is not heard yet. Until then, what is heard is the one before it
  copy: null, // which entry of the player's own queue plays, when the server tells
  heard: { at: 0, since: 0 }, // for a player that is not on the page: where it was, and when
  changes: 0,
  now: () => music.list[music.at] || null,
  live: () => music.status !== 'off',
  sound: () => document.querySelector('audio.mediaPlayerAudio'),
  say(status = music.status) {
    if (status === 'off') {
      music.goal = null;
      clearTimeout(music.timer);
    }
    music.status = status;
    // Jellyfin's own bar is not shown then, see 01-base.css.
    document.documentElement.classList.toggle('lounge-tune', status !== 'off');
    music.changes++;
    if (app) app.setState({ played: music.changes });
  },

  /* What comes next, by the queue here and by the player. They differ once the queue was changed. */
  follower() {
    const n = music.at + 1;
    return n < music.list.length ? n : music.repeat === TURNS[1] && music.list.length ? 0 : -1;
  },
  agreed() {
    const n = music.follower(),
      { ids, at } = music.theirs,
      id = at + 1 < ids.length ? ids[at + 1] : music.repeat === TURNS[1] ? ids[0] : undefined;
    return (n < 0 ? undefined : music.list[n].Id) === id;
  },

  /* Commands. They are given within the page, as if the server had sent them. */
  async tell(type, data) {
    const waiting = line() && line().subscriptions,
      takes = [...((waiting && waiting.get(type)) || [])];
    if (takes.length) {
      takes.forEach((take) => take({ MessageType: type, Data: data }));
      return;
    }
    const mine = await ownSession();
    if (!mine) throw new Error('This app has no session on the server.');
    if (type === 'Play') await api().sendPlayCommand(mine.Id, { ...data, ItemIds: data.ItemIds.join(',') });
    else if (type === 'Playstate') await api().sendPlayStateCommand(mine.Id, data.Command, data);
    else await api().sendCommand(mine.Id, data);
  },
  async press(type, data) {
    try {
      await music.tell(type, data);
    } catch (e) {
      if (app) app.say('Could not reach the player.', e);
    }
  },
  // Plays the queue from one of its songs on.
  async jump(n, from = 0) {
    const song = music.list[n];
    if (!song) return;
    const { ids, at } = given(music.list, n),
      again = music.live() && (music.now() || {}).Id === song.Id;
    music.at = n;
    music.theirs = { ids, at };
    music.expect(song, again);
    await music.press('Play', { ItemIds: ids, PlayCommand: 'PlayNow', StartIndex: at, StartPositionTicks: Math.round(from) });
    // Jellyfin's player starts without it every time.
    if (music.repeat !== TURNS[0]) music.press('GeneralCommand', { Name: 'SetRepeatMode', Arguments: { RepeatMode: music.repeat } });
  },
  // again: the song before it was the same one.
  expect(song, again) {
    const goal = (music.goal = { id: song.Id, again });
    music.heard = { at: 0, since: 0 };
    clearTimeout(music.timer);
    music.timer = setTimeout(() => {
      if (music.goal !== goal) return;
      music.say('off');
      if (app) app.say('This song did not start. Please try again.');
    }, 20000);
    music.say('wait');
  },
  // items: songs as the server lists them. n: the one to start with. mix: in a random order. from: where in it.
  async start(items, n = 0, mix = false, from = 0) {
    if (!items.length) {
      if (app) app.say('There is nothing to play here.');
      return;
    }
    if (app && app.there()) {
      const { ids, at } = given(mix ? mixed(items) : items, mix ? 0 : n);
      await app.startThere(async () => ({ id: ids.join(), at: 0, StartIndex: at }), mix ? 'Music' : items[n].Name);
      return;
    }
    tuner.stop();
    await undoneFirst();
    music.listen();
    const list = queued(items);
    music.order = mix ? list : null;
    music.list = mix ? mixed(list) : list;
    await leaveChannel();
    await music.jump(mix ? 0 : n, from);
  },
  toggle() {
    if (!music.live()) return;
    const on = music.status === 'paused';
    music.press('Playstate', { Command: on ? 'Unpause' : 'Pause' });
    music.heard = { at: music.position(), since: on ? Date.now() : 0 };
    if (music.status !== 'wait') music.say(on ? 'on' : 'paused');
  },
  stop() {
    if (!music.live()) return;
    music.say('off');
    music.stopped = Date.now();
    music.press('Playstate', { Command: 'Stop' });
  },
  next() {
    let n = music.follower();
    if (n < 0) n = music.repeat === TURNS[2] ? 0 : -1;
    if (n >= 0) music.jump(n);
  },
  // Like every player: first back to the beginning of the song.
  previous() {
    if (music.position() > 4 * TICKS || music.at <= 0) music.seek(0);
    else music.jump(music.at - 1);
  },
  seek(ticks) {
    music.press('Playstate', { Command: 'Seek', SeekPositionTicks: Math.round(ticks) });
    music.heard = { at: ticks, since: music.status === 'on' ? Date.now() : 0 };
    music.say();
  },
  turn() {
    music.repeat = TURNS[(TURNS.indexOf(music.repeat) + 1) % TURNS.length];
    music.press('GeneralCommand', { Name: 'SetRepeatMode', Arguments: { RepeatMode: music.repeat } });
    music.say();
  },
  // Songs that were already heard keep their place, so that Previous leads back to them.
  shuffle() {
    const now = music.now();
    if (music.order) {
      const there = new Set(music.list);
      music.list = music.order.filter((i) => there.delete(i)).concat([...there]);
      music.order = null;
      music.at = music.list.indexOf(now);
    } else {
      music.order = music.list.slice();
      music.list = music.list.slice(0, music.at + 1).concat(mixed(music.list.slice(music.at + 1)));
    }
    music.say();
  },
  // The queue changes here at once. Jellyfin's player only hears of it when the song that plays has ended.
  add(items, soon) {
    if (!items.length) return;
    if (!music.live()) {
      music.start(items);
      return;
    }
    const more = queued(items),
      at = soon ? music.at + 1 : music.list.length;
    music.list = music.list.slice(0, at).concat(more, music.list.slice(at));
    if (music.order) music.order = music.order.concat(more);
    music.say();
  },
  remove(n) {
    if (n === music.at) return;
    music.list = music.list.filter((_, i) => i !== n);
    if (n < music.at) music.at--;
    music.say();
  },
  // Moves a song up or down among those that are still to come.
  move(n, by) {
    const to = n + by;
    if (n <= music.at || to <= music.at || to >= music.list.length) return;
    const list = music.list.slice();
    list.splice(to, 0, list.splice(n, 1)[0]);
    music.list = list;
    music.say();
  },
  clear() {
    music.list = music.list.slice(0, music.at + 1);
    music.say();
  },

  /* Where it is, and how loud */
  position() {
    return music.status === 'wait' ? 0 : music.reached();
  },
  reached() {
    const a = music.sound(),
      { at, since } = music.heard;
    if (a && a.getAttribute('src')) return a.currentTime * TICKS;
    return at + (since ? (Date.now() - since) * (TICKS / 1000) : 0);
  },
  length() {
    const a = music.sound(),
      now = music.now();
    return (now && now.RunTimeTicks) || (a && Number.isFinite(a.duration) ? a.duration * TICKS : 0);
  },
  // Jellyfin's player cubes the number. 08-loudness.js evens out how loud that is, but not what is read here.
  get volume() {
    const a = music.sound();
    return a ? Math.round(Math.cbrt(a.volume) * 100) : music.loud === undefined ? 100 : music.loud;
  },
  set volume(value) {
    music.loud = value;
    music.press('GeneralCommand', { Name: 'SetVolume', Arguments: { Volume: value } });
  },

  /* Following the player */
  listen() {
    if (music.listening) return;
    music.listening = true;
    for (const name of ['playing', 'pause', 'waiting', 'emptied', 'ended', 'loadstart'])
      document.addEventListener(
        name,
        (e) => {
          if (!e.target.classList || !e.target.classList.contains('mediaPlayerAudio')) return;
          if (name !== 'ended') music.look();
          else if (music.live() && !music.goal && music.repeat !== TURNS[2]) music.ended(e);
        },
        true,
      );
  },
  ended(e) {
    const n = music.follower();
    if (music.agreed()) music.again();
    else {
      // The queue was changed: what Jellyfin's player has next is not what comes next, so it is not told that this one ended.
      e.stopImmediatePropagation();
      if (n < 0) music.stop();
      else music.jump(n);
    }
  },
  // The same song can come twice in a row. The player then goes on with a song that looks like the one before it.
  again() {
    const n = music.follower(),
      { ids, at } = music.theirs;
    if (n < 0 || music.list[n].Id !== music.now().Id || !music.agreed()) return;
    music.at = n;
    music.theirs.at = at + 1 < ids.length ? at + 1 : 0;
    music.say();
  },
  // Jellyfin shows its own bar for as long as its player has a song, also when that is on another device.
  barred() {
    const bar = document.querySelector('.nowPlayingBar');
    return !!bar && !bar.classList.contains('hide') && !bar.classList.contains('nowPlayingBar-hidden');
  },
  // Called when something happens to the sound, and every second.
  look() {
    const a = music.sound(),
      src = a && a.getAttribute('src'),
      id = (/\/Audio\/([0-9a-f-]{32,36})\//i.exec(src || '') || [])[1];
    if (!music.barred()) {
      // The bar comes a moment after the song.
      if (music.live() && !music.goal && !(src && !a.paused)) music.say('off');
      return;
    }
    if (Date.now() - (music.stopped || 0) < 3000 && !music.goal) return;
    if (id) music.found(id.replace(/-/g, ''), a.paused ? 'paused' : a.readyState < 3 ? 'wait' : 'on');
    else if (Date.now() - (music.asked || 0) > 3000) music.ask();
  },
  // For players that are not on the page, and songs that are converted: the server knows what plays.
  async ask() {
    music.asked = Date.now();
    try {
      const { NowPlayingItem: item, PlayState: state, PlaylistItemId } = (await ownSession()) || {},
        a = music.sound(),
        mine = item && item.MediaType === 'Audio';
      // Without a song of its own, the bar belongs to another device that is controlled from here.
      if (!mine) {
        if (music.live() && !music.goal && !(a && a.getAttribute('src'))) music.say('off');
        return;
      }
      const paused = a && a.getAttribute('src') ? a.paused : state.IsPaused;
      music.loud = state.VolumeLevel;
      music.heard = { at: state.PositionTicks || 0, since: paused ? 0 : Date.now() };
      // A player on the page says itself when a song ends.
      music.found(item.Id, paused ? 'paused' : 'on', a && a.getAttribute('src') ? null : PlaylistItemId);
    } catch (e) {
      console.warn('Lounge could not ask what is playing.', e);
    }
  },
  // copy: which entry of the player's queue it is, if that is known.
  found(id, status, copy = null) {
    const other = copy && music.copy && copy !== music.copy;
    const asked = !!music.goal;
    if (asked) {
      if (music.goal.id !== id || status === 'wait') return;
      // What is heard is still the end of the copy before it.
      if (music.goal.again && (status !== 'on' || music.reached() > 15 * TICKS)) return;
      music.goal = null;
      clearTimeout(music.timer);
    }
    music.copy = copy;
    const now = music.now();
    if (now && now.Id === id) {
      if (other && !asked && music.repeat !== TURNS[2]) music.again();
      if (status !== music.status) music.say(status);
      return;
    }
    // It went on by itself, or somebody pressed a button of the keyboard or of the phone.
    const { ids, at } = music.theirs,
      theirs = [ids.indexOf(id, at + 1), ids.indexOf(id)].find((n) => n >= 0),
      forward = music.list.findIndex((i, n) => n > music.at && i.Id === id),
      n = forward < 0 ? music.list.findIndex((i) => i.Id === id) : forward,
      goes = music.follower(),
      differs = theirs === at + 1 && !music.agreed();
    if (theirs === undefined) {
      music.adopt(id, status);
      return;
    }
    music.theirs.at = theirs;
    if (differs && goes >= 0) music.jump(goes);
    else if (n < 0) music.stop();
    else {
      music.at = n;
      music.say(status);
    }
  },
  // The songs with these ids, in that order. What the server no longer has is left out.
  async named(ids) {
    const { Items } = await get('Items', { userId: api().getCurrentUserId(), Ids: ids.join(','), EnableTotalRecordCount: false }),
      known = new Map(Items.map((i) => [i.Id, i]));
    return ids.map((i) => known.get(i)).filter(Boolean);
  },
  // Something that was started on one of Jellyfin's own pages, or on another device: the queue is read from the server.
  async adopt(id, status) {
    if (music.adopting === id) return;
    music.adopting = id;
    try {
      const { NowPlayingQueue = [], NowPlayingItem, PlaylistItemId, PlayState = {} } = (await ownSession()) || {},
        ids = NowPlayingQueue.map((q) => q.Id),
        exact = NowPlayingQueue.findIndex((q) => q.Id === id && q.PlaylistItemId && q.PlaylistItemId === PlaylistItemId),
        place = exact < 0 ? ids.indexOf(id) : exact,
        from = within(place, ids.length),
        want = place < 0 ? [id] : ids.slice(from, from + ATONCE),
        list = await music.named(want),
        known = new Set(list.map((i) => i.Id));
      if (!list.length && NowPlayingItem) list.push(NowPlayingItem);
      if (!list.length) return;
      music.listen();
      music.order = null;
      music.list = queued(list);
      // Songs that the server no longer has are left out.
      music.at = known.has(id) ? want.slice(0, Math.max(0, place - from)).filter((i) => known.has(i)).length : 0;
      music.theirs = { ids: list.map((i) => i.Id), at: music.at };
      if (TURNS.includes(PlayState.RepeatMode)) music.repeat = PlayState.RepeatMode;
      music.say(status);
    } catch (e) {
      console.warn('Lounge could not read what is in the queue.', e);
    } finally {
      music.adopting = null;
    }
  },
};
