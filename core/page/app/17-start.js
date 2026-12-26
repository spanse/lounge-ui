// What start.js uses to show, pause and reset the interface.
let host = null,
  app = null,
  forUser = null;
const barWatch = () => {
  music.look();
  // Lounge has a bar of its own for what this app plays. Jellyfin's is shown when it controls another device.
  document.documentElement.classList.toggle('lounge-bar', !music.live() && music.barred() && !music.sound());
};
let barTimer = null;
let dressing = null; // the theme being fetched, and for whom
window.Lounge = {
  // Puts the theme on before anything is drawn, so the wrong theme never flashes up. first: the server's choice.
  // kept: what the server has of this account's settings. me: what else it says about this account.
  ready(userId, first, kept, me) {
    ownPlayer.usual = me && me.WebPlayer === false ? 'Native' : 'Web';
    if (!dressing || dressing.userId !== userId) {
      account.first = first || account.first;
      account.take(userId, kept);
      dressing = { userId, done: firstTheme([saved.read(userId).theme, first, 'aquarium', 'default']) };
    }
    return dressing.done;
  },
  show(element, options) {
    clearInterval(barTimer);
    barTimer = setInterval(barWatch, 1000);
    barWatch();
    loudness.begin();
    reminders.begin();
    if (app && forUser === options.userId) {
      if (tank && !app.state.plain && app.state.back !== 'none') tank.resume();
      app.appeared();
      app.setState({ toast: null, busy: false, ...(asked() ? { prefs: true, watching: false } : {}) });
      app.catchUpLibrary();
      app.catchUp();
      app.connected();
      return;
    }
    host = element;
    forUser = options.userId;
    render(
      h(Guard, {
        userId: options.userId,
        options,
        app: (a) => {
          app = a;
        },
      }),
      host,
    );
  },
  // The first time since the app was opened: the theme's intro, or its sound for starting. Returns when the page is covered.
  opening() {
    if (clips.opened || !app || app.state.prefs) return null;
    clips.opened = true;
    const c = clips.of('intro'),
      mark = look.id + ' ' + today();
    if (c && !(c.daily && localStorage.getItem('lounge-intro') === mark)) {
      localStorage.setItem('lounge-intro', mark);
      if (!c.sound) sounds.say('start');
      return clips.intro().began;
    }
    sounds.say('start');
    return null;
  },
  // Whether the player is showing. Its controls are dressed like the part of the library that it was started from.
  player(on) {
    if (on === player.on) return;
    loudness.begin();
    // How far a film was watched can still be on its way to the server when it closes.
    if (on && app) app.aged = true;
    if (on) tuner.stop();
    if (on) player.show(app ? app.exhibit() : 'everything', channelled.watching);
    else {
      player.hide();
      channelled.watching = channelled.again;
    }
  },
  // Back on a phone. Returns false when Lounge has nothing to go back from.
  back() {
    return !!app && app.back();
  },
  pause() {
    account.flush();
    clearInterval(barTimer);
    if (clips.skip) clips.skip();
    sounds.hush();
    if (tank) tank.stop();
    if (app) clearTimeout(app.connectedTimer);
    if (app && app.state.watching) app.watch(false);
    if (app) {
      clearTimeout(app.playTimer);
      app.playTimer = 0;
    }
  },
  reset() {
    player.hide();
    if (host) render(null, host);
    app = null;
    forUser = null;
    dressing = null;
  },
};
