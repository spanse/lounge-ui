// When a channel reaches this device too slowly, a small window over the film says so. A pause lets more of the film come in first.
// The viewer stays where they are: nothing is skipped.
const LAG = { enough: 15, within: 120000, again: 120000, closed: 600000, shown: 15, pause: 30 }; // seconds that are lost, and times
const lag = {
  lost: [], // when time was lost, and how many seconds
  shown: false,
  begin() {
    lag.end();
    lag.lost = [];
    lag.last = lag.said = null;
    lag.next = -Infinity; // when it may be said again
    lag.timer = setInterval(lag.look, 500);
    lag.asking = setInterval(lag.ask, 10000);
  },
  end() {
    clearInterval(lag.timer);
    clearInterval(lag.asking);
    clearInterval(lag.pausing);
    notes.hide('lag');
    notes.hide('pause');
    lag.shown = false;
  },
  lose(seconds) {
    const now = performance.now();
    lag.lost = lag.lost.filter((l) => now - l.at < LAG.within).concat({ at: now, seconds });
    const sum = lag.lost.reduce((all, l) => all + l.seconds, 0);
    if (sum >= LAG.enough && now > lag.next && !lag.shown) lag.show();
  },
  // A film that should play and stands still. The first seconds of each program do not count, as loading it takes a moment.
  look() {
    const v = document.querySelector('.videoPlayerContainer video'),
      now = performance.now(),
      was = lag.last;
    if (!v || v.paused || v.ended || document.hidden) return (lag.last = null);
    const same = was && was.v === v && was.src === v.currentSrc;
    lag.last = { v, src: v.currentSrc, time: v.currentTime, at: now, since: same ? was.since : now };
    if (same && v.currentTime === was.time && now - was.since > 10000) lag.lose(Math.min(2, (now - was.at) / 1000));
  },
  // In Jellyfin Media Player there is no video on the page. What it tells the server shows whether the film went on as fast as the clock.
  async ask() {
    if (document.querySelector('.videoPlayerContainer video')) return (lag.said = null);
    try {
      const own = await ownSession(),
        s = own && own.NowPlayingItem && own.PlayState,
        was = lag.said;
      if (!s || s.IsPaused || s.PositionTicks == null) return (lag.said = null);
      lag.said = { id: own.NowPlayingItem.Id, at: Date.parse(own.LastPlaybackCheckIn) / 1000, position: s.PositionTicks / 1e7 };
      const missing = lagOf(was, lag.said);
      if (missing > 2) lag.lose(missing);
    } catch (e) {
      lag.said = null; // the server did not answer, and is asked again
    }
  },
  show() {
    lag.shown = true;
    notes.show('lag', {
      title: 'This channel keeps stopping',
      text: 'The video is not reaching this device fast enough. The server may be busy, or the connection slow.',
      buttons: [
        ['Pause for 30 seconds to smooth out playback', lag.pause, true],
        ...(grade.allowed && grade.button() ? [['Lower quality', lag.lower]] : []),
        ['Close', () => lag.done(LAG.closed)],
      ],
      seconds: LAG.shown,
      onEnd: () => lag.done(LAG.again),
    });
  },
  done(time) {
    lag.shown = false;
    lag.lost = [];
    lag.next = performance.now() + time;
  },
  // Jellyfin's own button, as a command would have to come over the same slow line.
  press(paused) {
    const button = document.querySelector('#videoOsdPage:not(.hide) .btnPause');
    if (button && tuned.paused() !== paused) button.click();
  },
  lower() {
    lag.done(LAG.again);
    grade.open();
  },
  pause() {
    lag.done(LAG.again);
    lag.press(true);
    let left = LAG.pause;
    const go = () => {
      clearInterval(lag.pausing);
      notes.hide('pause');
      lag.press(false);
    };
    const tell = () =>
      notes.show('pause', {
        title: 'Paused for ' + left + (left === 1 ? ' second' : ' seconds'),
        text: 'More of the video is loading. It goes on by itself.',
        buttons: [['Play Now', go, true]],
      });
    tell();
    clearInterval(lag.pausing);
    lag.pausing = setInterval(() => (--left > 0 ? tell() : go()), 1000);
  },
};
// How many seconds a film fell behind the clock between two times that the player told where it is.
const lagOf = (was, is) => (was && was.id === is.id && is.position >= was.position ? is.at - was.at - (is.position - was.position) : 0);
