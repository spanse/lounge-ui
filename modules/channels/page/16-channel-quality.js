// The quality of a channel. It is Jellyfin's own, with its own menu, and Jellyfin remembers it for everything on this device. That menu
// is behind Options, which a channel leaves out. So here that button is called Quality, opens the menu for it straight away, and only
// shows while the quality is not Auto.
const WAITS = { late: 20000, picked: 3000 }; // how long to wait for Options, which Jellyfin may have to load first, and then for the quality
const grade = {
  was: null,
  allowed: false, // whether this account may have a film converted. Without that, Jellyfin has no choice of quality
  // What Jellyfin remembers: 'Auto', or how many bits per second at most. It has one for at home and one for elsewhere.
  now() {
    const { IsInNetwork } = (api().getSavedEndpointInfo && api().getSavedEndpointInfo()) || {},
      kept = (name) => localStorage.getItem(name + '-Video-' + IsInNetwork);
    return kept('enableautobitratebitrate') === 'false' ? kept('maxbitrate') || 'Auto' : 'Auto';
  },
  // Called again and again while a channel plays.
  tell() {
    const now = grade.now(),
      root = document.documentElement;
    // The button also stays for as long as its menu is open.
    if (now !== 'Auto' && grade.allowed) root.classList.add('lounge-graded');
    else if (!root.classList.contains('lounge-grading') && !document.querySelector('.actionSheet')) root.classList.remove('lounge-graded');
    // Jellyfin now loads the program again, and that must not open the player once the channel has been left.
    if (grade.was !== null && grade.was !== now) tuned.changed = { at: Date.now(), src: (channelVideo() || {}).src };
    grade.was = now;
  },
  button: () => document.querySelector('#videoOsdPage:not(.hide) .btnVideoOsdSettings'),
  // The menu opens at the button, so that has to show. Jellyfin's controls come up when the mouse moves, and otherwise the menu would be
  // in a corner.
  wake() {
    [0, 100, 200].forEach((screenX) =>
      document.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', screenX, screenY: screenX })),
    );
  },
  // From the window that says that a channel keeps stopping.
  open() {
    const button = grade.button();
    if (!button) return;
    document.documentElement.classList.add('lounge-graded');
    grade.wake();
    button.click();
  },
  // Jellyfin's button was pressed, and opens Options. Quality is chosen in there before it is seen.
  pressed(e) {
    if (!e.target.closest || !e.target.closest('.btnVideoOsdSettings')) return;
    const root = document.documentElement;
    // Options is still on its way, and would come twice.
    if (root.classList.contains('lounge-grading')) {
      e.stopImmediatePropagation();
      return;
    }
    let picked = false,
      until = performance.now() + WAITS.late,
      seen = false;
    root.classList.add('lounge-grading');
    clearInterval(grade.timer);
    grade.timer = setInterval(() => {
      if (!seen && document.querySelector('.actionSheet')) {
        seen = true;
        grade.wake(); // they may have gone while it was loading
        until = performance.now() + WAITS.picked;
      }
      const entry = document.querySelector('.actionSheet [data-id="quality"]');
      if (entry && !picked) {
        picked = true;
        entry.click();
      }
      // The menu for the quality is there: Auto is 0 in it. Or there is no such entry, and then Options itself is better than nothing.
      if ((picked && document.querySelector('.actionSheet [data-id="0"]')) || performance.now() > until) grade.end();
    }, 30);
  },
  end() {
    clearInterval(grade.timer);
    document.documentElement.classList.remove('lounge-grading');
  },
  listen(on) {
    document[on ? 'addEventListener' : 'removeEventListener']('click', grade.pressed, true);
    grade.was = null;
    grade.allowed = false; // until it is known again, as it can be another account
    grade.end();
    if (!on) return document.documentElement.classList.remove('lounge-graded');
    api()
      .getCurrentUser()
      .then(
        (me) => (grade.allowed = !!(me.Policy || {}).EnableVideoPlaybackTranscoding),
        () => (grade.allowed = false),
      );
  },
};
