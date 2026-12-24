// The short clips a theme can bring: one while Lounge starts, one when something is played, and a see-through one that
// crosses the page on the way to another category. They are only ever in front of the page. If one is missing, late or
// cannot be played, everything goes on without it, and a click or a key ends it.
const LONGEST = { intro: 10000, play: 4000, change: 2000 };
const clips = {
  on: true, // the choice in Lounge's settings
  small: false, // whether this computer should have the smaller video
  skip: null, // ends the clip that covers the page, while there is one
  opened: false, // whether Lounge has started before, since the app was opened
  spare: {}, // the clips that must be there at once, loaded beforehand
  of(kind) {
    return clips.on && !calm ? look.clips[kind] : null;
  },
  reel(url) {
    const v = document.createElement('video');
    v.muted = v.playsInline = v.disablePictureInPicture = true;
    v.preload = 'auto';
    v.src = url;
    return v;
  },
  // Gives back the memory of a video that is no longer needed.
  drop(v) {
    v.pause();
    v.removeAttribute('src');
    v.load();
    v.remove();
  },
  prepare(small = clips.small) {
    clips.small = small;
    ['play', 'change'].forEach((kind) => {
      const c = clips.of(kind),
        url = c && (small ? c.small : c.video),
        had = clips.spare[kind];
      if (had && had.url === url) return;
      if (had) clips.drop(had.video);
      clips.spare[kind] = url ? { url, video: clips.reel(url), tune: c.sound && sounds.load(c.sound) } : null;
    });
  },
  // Shows a clip over the whole page. began: once nothing but the clip can be seen, or it could not start. over: once it has
  // ended. wait is how long it has to start. The last picture stays until hold is done.
  cover(kind, video, { tune, wait, hold }) {
    const sheet = document.createElement('div');
    sheet.className = 'l-clip';
    sheet.appendChild(video);
    document.body.appendChild(sheet);
    let done = false,
      timer = 0,
      begun,
      ended;
    const began = new Promise((r) => (begun = r)),
      over = new Promise((r) => (ended = r));
    const finish = () => {
      if (done) return;
      done = true;
      clips.skip = null;
      clearTimeout(timer);
      removeEventListener('keydown', key, true);
      video.onplaying = video.onended = video.onerror = null;
      if (app && app.visible() && !app.state.plain && app.state.back !== 'none') tank.resume();
      sheet.classList.remove('on');
      setTimeout(() => {
        video.pause();
        sheet.remove();
        if (kind === 'intro') clips.drop(video);
      }, 320);
      begun();
      ended();
    };
    const last = () => (hold ? soon(hold, 10000).then(finish) : finish());
    const key = (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey || /^(F\d+|Shift|Control|Alt|Meta|.*Lock|Audio.*|Media.*)$/.test(e.key)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      clips.skip();
    };
    clips.skip = () => {
      sounds.hush();
      finish();
    };
    addEventListener('keydown', key, true);
    sheet.addEventListener('click', () => clips.skip && clips.skip());
    video.onplaying = () => {
      video.onplaying = null;
      clearTimeout(timer);
      timer = setTimeout(last, LONGEST[kind]);
      sheet.classList.add('on');
      if (tune) sounds.play(tune);
      setTimeout(() => {
        begun();
        // The moving background is not worth drawing behind a clip.
        if (!done && tank) tank.stop();
      }, 280);
    };
    video.onended = last;
    video.onerror = finish;
    timer = setTimeout(finish, wait);
    if (video.currentTime) video.currentTime = 0;
    video.play().catch(finish);
    return { began, over };
  },
  // The clip while Lounge starts. It stays until the library is there.
  intro() {
    const c = clips.of('intro');
    if (!c || clips.skip) return null;
    const tune = c.sound && sounds.load(c.sound);
    const hold = new Promise((r) => {
      const watch = setInterval(() => {
        if (app && !app.state.data && !app.state.error) return;
        clearInterval(watch);
        r();
      }, 100);
    });
    return clips.cover('intro', clips.reel(clips.small ? c.small : c.video), { tune, wait: 5000, hold });
  },
  // The clip between pressing Play and the film. Resolves when the film may open.
  async play() {
    const s = clips.spare.play;
    if (!s || clips.skip) return;
    await clips.cover('play', s.video, { tune: s.tune, wait: 900 }).over;
  },
  change() {
    const s = clips.spare.change;
    if (!s || clips.skip || s.video.readyState < 3) return;
    const { video } = s,
      end = () => {
        clearTimeout(s.timer);
        video.pause();
        video.remove();
      };
    end();
    video.className = 'l-sweep';
    video.onended = video.onerror = end;
    video.currentTime = 0;
    document.body.appendChild(video);
    s.timer = setTimeout(end, LONGEST.change);
    video.play().catch(end);
  },
};
