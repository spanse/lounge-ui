// The small windows of the TV Channels, at the top right of whatever shows: Lounge, the player, or one of Jellyfin's own pages.
const notes = {
  all: new Map(), // key: { box, timer }
  room: null,
  // buttons: [name, what it does, whether it is the main one]. Each of them closes the window too. seconds: how long it stays.
  show(key, { title, text, buttons, seconds, onEnd }) {
    if (!notes.room) {
      notes.room = document.createElement('div');
      notes.room.className = 'l-tv-notes';
      document.body.appendChild(notes.room);
    }
    let note = notes.all.get(key);
    if (!note) {
      note = { box: document.createElement('div') };
      note.box.className = 'l-tv-note' + (calm ? '' : ' l-moves');
      note.box.setAttribute('role', 'status');
      const vars = look ? { ...look.vars, ...colouring(app ? app.exhibit() : 'everything', 'none') } : {};
      Object.keys(vars).forEach((k) => vars[k] && note.box.style.setProperty(k, vars[k]));
      notes.room.appendChild(note.box);
      notes.all.set(key, note);
      if (seconds)
        note.timer = setTimeout(() => {
          notes.hide(key);
          if (onEnd) onEnd();
        }, seconds * 1000);
    }
    render(
      [
        h('b', null, title),
        h('p', null, text),
        ...buttons.map(([name, act, main]) =>
          h(
            'button',
            {
              key: name,
              class: main ? 'l-main' : '',
              onClick: () => {
                notes.hide(key);
                if (act) act();
              },
            },
            name,
          ),
        ),
      ],
      note.box,
    );
  },
  hide(key) {
    const note = notes.all.get(key);
    if (!note) return;
    clearTimeout(note.timer);
    notes.all.delete(key);
    render(null, note.box);
    note.box.remove();
  },
};
// Goes to a channel from wherever the viewer is, also from the middle of a film.
async function goToChannel(key, name) {
  if (app && !player.on && document.documentElement.classList.contains('lounge-on')) return app.start(() => joinChannel(key), name, true);
  channelled.again = true;
  // Jellyfin can close its player for a moment, and it is still a channel when it opens again.
  setTimeout(() => (channelled.again = false), 10000);
  try {
    await play(await joinChannel(key), () => true);
    if (player.on && !player.channel) player.show(app ? app.exhibit() : 'everything', true);
  } catch (e) {
    console.warn('Lounge could not go to the channel.', e);
  }
}

// Programs that someone wants to be told about 5 minutes before they start. They are kept on this device for each account.
const SOON = 5 * 60000;
const reminders = {
  name: () => 'lounge-reminders-' + api().getCurrentUserId(),
  read() {
    try {
      return JSON.parse(localStorage.getItem(reminders.name())) || [];
    } catch (e) {
      return [];
    }
  },
  write(all) {
    localStorage.setItem(reminders.name(), JSON.stringify(all));
  },
  has: (key, p) => reminders.read().some((r) => r.key === key && r.start === p.Start),
  // ahead: how far the server's clock is ahead of this one.
  toggle(c, p, ahead) {
    const all = reminders.read(),
      left = all.filter((r) => r.key !== c.Key || r.start !== p.Start);
    if (left.length === all.length) {
      left.push({ key: c.Key, start: p.Start, end: p.End, item: p.Item, name: programName(p), channel: c.Number + ' ' + c.Name, ahead });
      reminders.ask();
    }
    reminders.write(left);
  },
  // Browsers only let a page do this over https or on the same computer. Jellyfin's apps have no answer to it, so nothing waits for one.
  ask() {
    if (window.Notification && Notification.permission === 'default') {
      const asked = Notification.requestPermission();
      if (asked && asked.catch) asked.catch(() => {});
    }
  },
  // Those that are due, those to keep, and nothing of what has ended.
  sort(all, now) {
    const open = all.filter((r) => r.end > now + r.ahead);
    return { due: open.filter((r) => r.start - SOON <= now + r.ahead), kept: open.filter((r) => r.start - SOON > now + r.ahead) };
  },
  // For as long as the page is open, also while a film plays.
  begin() {
    clearInterval(reminders.timer);
    reminders.timer = setInterval(() => reminders.look().catch((e) => console.warn('Lounge could not look at the reminders.', e)), 10000);
  },
  async look() {
    if (!window.ApiClient || !api().getCurrentUserId() || reminders.busy) return;
    const all = reminders.read();
    if (!all.length) return;
    const { due, kept } = reminders.sort(all, Date.now());
    if (due.length + kept.length < all.length) reminders.write(due.concat(kept));
    if (!due.length) return;
    reminders.busy = true;
    try {
      // The schedule can have moved since, when something left the library.
      const data = await get('Lounge/Channels', { offset: -new Date().getTimezoneOffset() }).catch(() => null);
      for (const r of due) {
        const now = Date.now() + r.ahead,
          c = data && data.Channels.find((x) => x.Key === r.key),
          same = c && c.Programs.filter((p) => p.Item === r.item && p.End > now && Math.abs(p.Start - r.start) < 3 * HOUR),
          p = same && same.sort((a, b) => Math.abs(a.Start - r.start) - Math.abs(b.Start - r.start))[0];
        const others = reminders.read().filter((x) => x.key !== r.key || x.start !== r.start);
        if (p && p.Start - SOON > now + 60000) reminders.write(others.concat({ ...r, start: p.Start, end: p.End }));
        else {
          reminders.write(others);
          if (p || !data) reminders.tell({ ...r, start: p ? p.Start : r.start }, now);
        }
      }
    } finally {
      reminders.busy = false;
    }
  },
  tell(r, now) {
    const minutes = Math.round((r.start - now) / 60000),
      title = minutes > 0 ? r.name + ' starts in ' + minutes + (minutes === 1 ? ' minute' : ' minutes') : r.name + ' is on now',
      text = 'On channel ' + r.channel + ', at ' + clock(r.start - r.ahead) + '.';
    notes.show('reminder-' + r.key + r.start, {
      title,
      text,
      buttons: [
        ['Watch Channel', () => goToChannel(r.key, r.name), true],
        ['Close', null],
      ],
      // Over a film it does not stay in the way. Elsewhere it can wait for someone to look.
      seconds: player.on ? 30 : 300,
    });
    reminders.outside(title, text);
  },
  // On the desktop too, where that is allowed. Chrome on Android only takes it from Jellyfin's service worker.
  async outside(title, body) {
    if (!window.Notification || Notification.permission !== 'granted') return;
    try {
      const shown = new Notification(title, { body });
      shown.onclick = () => {
        window.focus();
        shown.close();
      };
    } catch (e) {
      const worker = navigator.serviceWorker && (await navigator.serviceWorker.getRegistration());
      if (worker) worker.showNotification(title, { body }).catch(() => {});
    }
  },
};
