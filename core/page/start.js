// Decides whether this account sees Lounge, and keeps it on Jellyfin's home page only.
// Runs for everyone, so it stays small and never throws into Jellyfin's own code.
(function () {
  'use strict';
  const base = document.currentScript.src.replace(/[^/]*$/, '');
  const version = document.currentScript.src.split('?')[1] || '';
  const desktop = !!(window.NativeShell && window.jmpInfo);
  const root = document.documentElement;
  let user = null; // the account that was last checked
  let me = null; // what the server said about it
  let loading = null;
  let host = null;
  let failed = false;
  let theme = ''; // the server's choice, for an account that has made none
  let choices = null; // what the account has chosen in Lounge, as the server keeps it

  const standard = {
    get on() {
      return sessionStorage.getItem('lounge-standard') === '1';
    },
    set on(value) {
      sessionStorage.setItem('lounge-standard', value ? '1' : '0');
    },
  };

  const script = (name) =>
    new Promise((resolve, reject) => {
      const tag = document.createElement('script');
      tag.src = base + name + '?' + version;
      tag.onload = resolve;
      tag.onerror = () => reject(new Error('Could not load ' + name));
      document.head.appendChild(tag);
    });

  const style = (name) =>
    new Promise((resolve, reject) => {
      const tag = document.createElement('link');
      tag.rel = 'stylesheet';
      tag.href = base + name + '?' + version;
      tag.onload = resolve;
      tag.onerror = () => reject(new Error('Could not load ' + name));
      document.head.appendChild(tag);
    });

  const load = () =>
    loading ||
    (loading = Promise.all([
      style('lounge.css'),
      script('preact.js'),
      script('sounds.js'),
      script('moves.js'),
      script('tank.js').catch((e) => console.warn('Lounge has no tank.', e)),
    ]).then(() => script('lounge.js')));

  // Jellyfin marks phones and tablets, and televisions, on the page itself. Televisions keep standard Jellyfin, which is made
  // for a remote control. Phones and tablets can be left out in the plugin's settings. Browsers on some tablets say that they
  // are computers, so a screen that is only touched counts as well.
  const onTv = () => root.classList.contains('layout-tv');
  const fingers = !desktop && matchMedia('(pointer: coarse) and (hover: none)').matches;
  const onPhone = () => root.classList.contains('layout-mobile') || (fingers && !onTv());
  const permitted = () =>
    !!me &&
    me.Enabled &&
    !onTv() &&
    (onPhone() ? me.Phones && (!!window.NativeShell || !me.DesktopAppOnly) : desktop || !me.DesktopAppOnly);

  // For the plugin's page in the dashboard, which has a button to this account's settings where Lounge is shown.
  window.LoungeHere = permitted;

  const atHome = () => {
    const [path, query] = location.hash.split('?');
    // Jellyfin's own Favourites tab lives on the home page too, so it is left alone.
    return /^#\/home(\.html)?$/.test(path) && !/(^|&)tab=[1-9]/.test(query || '');
  };

  const inPlayer = () => /^#\/video(osd)?(\.html)?$/.test(location.hash.split('?')[0]);

  function hide() {
    if (!root.classList.contains('lounge-on')) return;
    root.classList.remove('lounge-on');
    if (window.Lounge) window.Lounge.pause();
  }

  function fail(error) {
    failed = true;
    cover(false);
    console.error('Lounge stopped, so standard Jellyfin is showing.', error);
    hide();
  }

  function pill(show) {
    let button = document.getElementById('lounge-return');
    if (!show) {
      if (button) button.remove();
      return;
    }
    if (button) return;
    button = document.createElement('button');
    button.id = 'lounge-return';
    button.type = 'button';
    button.textContent = 'Back to Lounge';
    const { button: fill, ink } = dressed();
    button.style.cssText =
      'position:fixed;right:24px;bottom:calc(24px + env(safe-area-inset-bottom, 0px));z-index:900;height:46px;padding:0 22px;border:0;border-radius:23px;color:' +
      (ink || '#0c1016') +
      ';background:' +
      (fill || '#c9d6ea') +
      ';font:600 16px sans-serif;cursor:pointer;box-shadow:0 8px 26px rgba(0,0,0,.45)';
    button.addEventListener('click', () => {
      standard.on = false;
      update();
    });
    document.body.appendChild(button);
  }

  // Someone who had Lounge last time sees a loading screen straight away, not a flash of the standard page.
  const known = {
    get id() {
      return localStorage.getItem('lounge-known');
    },
    set id(value) {
      if (value) localStorage.setItem('lounge-known', value);
      else localStorage.removeItem('lounge-known');
    },
  };
  // What the loading screen and the button back look like, as the last theme left them. Nothing of it has loaded yet.
  const dressed = () => {
    try {
      return JSON.parse(localStorage.getItem('lounge-look')) || {};
    } catch (e) {
      return {};
    }
  };
  let coverTimer = null;
  let turning = null;
  function cover(on) {
    let sheet = document.getElementById('lounge-cover');
    clearTimeout(coverTimer);
    if (!on) {
      // A movement without an end goes on after its element is gone, and the browser then draws the page again for every frame.
      if (turning) turning.cancel();
      turning = null;
      if (sheet) sheet.remove();
      return;
    }
    // If anything goes wrong, standard Jellyfin is only ever hidden briefly.
    coverTimer = setTimeout(() => cover(false), 8000);
    if (sheet) return;
    const { picture, colours, move } = dressed();
    sheet = document.createElement('div');
    sheet.id = 'lounge-cover';
    sheet.setAttribute('role', 'img');
    sheet.setAttribute('aria-label', 'Loading');
    sheet.style.cssText =
      'position:fixed;top:0;left:0;width:100%;height:100%;z-index:900;display:flex;align-items:center;justify-content:center;background:linear-gradient(' +
      (colours || ['#26314a', '#141a28', '#07090f']).join() +
      ')';
    const sign = document.createElement(picture ? 'img' : 'i');
    if (picture) {
      sign.alt = '';
      sign.src = picture;
      sign.style.cssText = 'max-width:260px;max-height:260px';
    } else
      sign.style.cssText =
        'width:72px;height:72px;box-sizing:border-box;border-radius:50%;border:6px solid rgba(255,255,255,.2);border-top-color:#fff';
    const steps = {
      bob: ['translateY(16px)', 'translateY(-16px)', 'translateY(16px)'],
      pulse: ['scale(1)', 'scale(.86)', 'scale(1)'],
      spin: ['rotate(0)', 'rotate(162deg)', 'rotate(360deg)'],
    }[picture ? move : 'spin'];
    if (steps)
      turning = sign.animate([{ transform: steps[0] }, { transform: steps[1], offset: 0.35 }, { transform: steps[2] }], {
        duration: 1500,
        iterations: Infinity,
        easing: picture && move !== 'spin' ? 'ease-in-out' : 'linear',
      });
    sheet.appendChild(sign);
    document.body.appendChild(sheet);
  }

  async function show() {
    if (!window.Lounge) cover(true);
    await load();
    // The page or account may have changed while the files loaded.
    if (failed || !permitted() || !atHome() || standard.on) {
      cover(false);
      return;
    }
    if (!host) {
      host = document.createElement('div');
      host.id = 'lounge';
      document.body.appendChild(host);
    }
    await window.Lounge.ready(user, theme, choices, me);
    if (failed || !permitted() || !atHome() || standard.on) {
      cover(false);
      return;
    }
    root.classList.add('lounge-on');
    window.Lounge.show(host, {
      userId: user,
      standard: () => {
        standard.on = true;
        update();
      },
      fail,
    });
    // A theme may have a clip to start with. The loading screen stays until it can be seen.
    const began = window.Lounge.opening();
    if (began) began.then(() => cover(false));
    else cover(false);
  }

  // While a film plays, Jellyfin's own controls take on the theme.
  async function dress(on) {
    if (!on) {
      if (window.Lounge) window.Lounge.player(false);
      return;
    }
    await load();
    await window.Lounge.ready(user, theme, choices, me);
    if (permitted() && !failed && inPlayer() && !standard.on) window.Lounge.player(true);
  }

  function update() {
    const allowed = permitted(),
      usable = allowed && !failed && atHome();
    pill(usable && standard.on);
    if (!atHome() || standard.on) cover(false);
    dress(allowed && !failed && inPlayer() && !standard.on).catch((e) => console.warn('Lounge could not dress the player.', e));
    if (!usable || standard.on) hide();
    else if (!root.classList.contains('lounge-on')) show().catch(fail);
  }

  async function check(id) {
    try {
      const said = await window.ApiClient.getJSON(window.ApiClient.getUrl('Lounge/Me'));
      if (id !== user) return;
      me = said;
      theme = me.Theme;
      choices = me.Mine;
      if (permitted()) known.id = id;
      else {
        if (known.id === id) known.id = null;
        cover(false);
      }
    } catch (error) {
      me = null;
      cover(false);
      if (id === user) user = null; // so that it is checked again
      console.warn('Lounge could not check this account.', error);
    }
    update();
  }

  // Lounge's own settings are opened from Jellyfin's Settings page, next to the other personal settings.
  function link() {
    const page = document.querySelector('#myPreferencesMenuPage:not(.hide)'),
      like = page && page.querySelector('.lnkHomePreferences');
    if (!like || page.querySelector('.lnkLounge')) return;
    const mine = like.cloneNode(true),
      icon = mine.querySelector('.listItemIcon');
    mine.classList.replace('lnkHomePreferences', 'lnkLounge');
    mine.setAttribute('href', '#/home');
    if (icon) icon.classList.replace('home', 'palette');
    mine.querySelector('.listItemBodyText').textContent = 'Lounge';
    mine.addEventListener('click', () => {
      sessionStorage.setItem('lounge-prefs', '1');
      standard.on = false;
    });
    like.parentNode.insertBefore(mine, like.nextSibling);
  }

  // The Android app closes when Back is pressed on the home page, which to it is all of Lounge.
  function phoneBack() {
    const app = window.NavigationHelper;
    if (!app || app.lounge) return;
    const real = app.goBack;
    app.lounge = true;
    app.goBack = function () {
      if (!root.classList.contains('lounge-on') || !window.Lounge.back()) return real.apply(this, arguments);
    };
  }

  let last = null;
  let nextTry = 0;
  function look() {
    root.classList.toggle('lounge-touch', onPhone());
    const api = window.ApiClient;
    const id = (api && api.getCurrentUserId && api.getCurrentUserId()) || null;
    if (id !== user && Date.now() > nextTry) {
      user = id;
      me = null;
      nextTry = Date.now() + 3000;
      if (window.Lounge) window.Lounge.reset();
      if (id && known.id === id && atHome() && !standard.on && !failed && !onTv()) cover(true);
      if (id) check(id);
      update();
    }
    if (location.hash !== last) {
      last = location.hash;
      update();
    }
    phoneBack();
    if (permitted() && !failed && /^#\/mypreferencesmenu/.test(last)) link();
  }
  // Jellyfin changes page through the history object, which sends no event. Follow those calls so Lounge switches at
  // once, and keep a slow check as a safety net for sign-in and anything missed.
  ['pushState', 'replaceState'].forEach((name) => {
    const real = history[name];
    history[name] = function () {
      const result = real.apply(this, arguments);
      look();
      return result;
    };
  });
  addEventListener('popstate', look);
  addEventListener('hashchange', look);
  // Often while nobody has signed in yet, and seldom afterwards.
  (function again() {
    look();
    setTimeout(again, user && me ? 1000 : 200);
  })();
})();
