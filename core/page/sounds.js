// Small, quiet sounds for Lounge. The theme gives each as a few notes, which are played here, or as a sound file.
// The sound device is only held while something is heard, and is let go before a film starts.
window.LoungeSounds = (function () {
  'use strict';
  const LEVELS = { Off: 0, Quiet: 0.45, Normal: 1 };
  let level = 'Normal',
    ctx = null,
    out = null,
    rest = 0,
    until = 0,
    waiting = 0,
    busy = 0,
    stepped = 0;

  // One soft note that glides from one pitch to another. at and long are in seconds.
  function note(c, to, from, till, at, long, loud) {
    const o = c.createOscillator(),
      g = c.createGain(),
      t = c.currentTime + at;
    o.type = voice;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(till, t + long * 0.6);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(loud, t + Math.min(0.012, long / 4));
    g.gain.exponentialRampToValueAtTime(0.0001, t + long);
    o.connect(g);
    g.connect(to);
    o.start(t);
    o.stop(t + long + 0.02);
  }
  // What each sound is when the theme does not say. A note is [from, to, start, length, loudness]: the two pitches in hertz,
  // the times in seconds.
  const PLAIN = {
    tap: [[720, 720, 0, 0.045, 0.024]],
    step: [[1000, 1000, 0, 0.02, 0.007]],
    down: [
      [520, 520, 0, 0.1, 0.02],
      [390, 390, 0.05, 0.14, 0.02],
    ],
    up: [
      [390, 390, 0, 0.1, 0.02],
      [520, 520, 0.05, 0.14, 0.02],
    ],
    open: [
      [390, 390, 0, 0.12, 0.024],
      [585, 585, 0.06, 0.2, 0.02],
    ],
    back: [
      [585, 585, 0, 0.1, 0.02],
      [390, 390, 0.06, 0.18, 0.022],
    ],
    play: [
      [390, 390, 0, 0.5, 0.022],
      [585, 585, 0.08, 0.5, 0.018],
      [780, 780, 0.16, 0.6, 0.014],
    ],
  };
  // These are only heard in a theme that has them.
  const EXTRA = ['start', 'favourite', 'watched', 'nothing', 'error'];
  const LOUDEST = 0.12;
  // A sound file is cut off after this many seconds, and turned down if it is louder on average than this.
  const LONGEST = 10,
    LOUD_FILE = 0.12;
  function quieter(sound) {
    const wave = sound.getChannelData(0);
    let sum = 0,
      n = 0;
    for (let i = 0; i < wave.length; i += 16, n++) sum += wave[i] * wave[i];
    return Math.min(1, LOUD_FILE / Math.max(0.001, Math.sqrt(sum / Math.max(1, n))));
  }
  // What each sound can be: { notes } or { file }, with chance (from 0 to 1) and speech (a voice line) if the theme says so.
  let bank = {},
    voice = 'sine',
    speech = true, // the choice in Lounge's settings
    talking = null, // the voice line that is playing or about to play
    playing = []; // the files being heard
  const isNote = (n) =>
    Array.isArray(n) && n.length === 5 && n.every((v) => typeof v === 'number' && v >= 0) && n[0] > 0 && n[1] > 0 && n[3] > 0;
  function load(url) {
    const data = fetch(url).then((r) => {
      if (!r.ok) throw new Error(r.status + ' ' + url);
      return r.arrayBuffer();
    });
    data.catch(() => {});
    return { file: { url, data } };
  }
  // One sound as the theme gives it. Returns nothing for what cannot be used.
  function read(own) {
    if (own === 'none') return { notes: [] };
    if (typeof own === 'string') return own.includes('/') ? load(own) : null;
    if (Array.isArray(own)) return own.length && own.every(isNote) ? { notes: own } : null;
    if (!own || typeof own !== 'object') return null;
    const it = read(own.file || own.notes);
    if (!it) return null;
    if (typeof own.chance === 'number') it.chance = own.chance;
    it.speech = own.speech === true;
    return it;
  }
  // Those with a chance are tried first, one after the other. Otherwise it is any of the rest.
  function pick(name) {
    const can = (bank[name] || []).filter((it) => !it.speech || (speech && !talking)),
      rare = can.find((it) => it.chance !== undefined && Math.random() < it.chance),
      often = can.filter((it) => it.chance === undefined);
    return rare || often[Math.floor(Math.random() * often.length)] || (PLAIN[name] ? { notes: PLAIN[name] } : null);
  }
  function sketch(c, what, loud) {
    const it = typeof what === 'string' ? pick(what) : what,
      g = c.createGain(),
      soft = c.createBiquadFilter();
    if (!it) return;
    g.gain.value = loud;
    soft.type = 'lowpass';
    // Notes are softened. A sound file is played as it is.
    soft.frequency.value = it.file ? 20000 : 3200;
    g.connect(soft);
    soft.connect(c.destination);
    const { file } = it;
    if (!file) {
      it.notes.forEach(([from, till, at, long, l]) => note(c, g, from, till, at, Math.min(long, 4), Math.min(l, LOUDEST)));
      return;
    }
    if (it.speech) talking = it;
    const over = () => {
      if (talking === it) talking = null;
      playing = playing.filter((one) => one.it !== it);
    };
    const one = { it, g, c, stopped: false };
    playing.push(one);
    // A sound file is only unpacked once. Until it is there, nothing is heard.
    file.ready = file.ready || file.data.then((d) => c.decodeAudioData(d.slice(0)));
    file.ready.then(
      (sound) => {
        if (c.state === 'closed' || one.stopped) {
          over();
          return;
        }
        const s = c.createBufferSource();
        s.buffer = sound;
        file.gain = file.gain || quieter(sound);
        g.gain.value = loud * file.gain;
        s.connect(g);
        s.onended = over;
        s.start(0, 0, LONGEST);
        if (c === ctx) keep(Math.min(LONGEST, sound.duration) * 1000 + 300);
      },
      (e) => {
        over();
        console.warn('Lounge could not play the sound ' + file.url + '.', e);
        for (const name of Object.keys(bank)) bank[name] = bank[name].filter((other) => other !== it);
      },
    );
  }
  function end() {
    clearTimeout(rest);
    until = 0;
    talking = null;
    playing = [];
    if (ctx) ctx.close().catch(() => {});
    ctx = null;
  }
  // Holds the sound device for at least this long, or for exactly this long.
  function keep(ms, exactly) {
    const at = performance.now() + ms;
    if (!exactly && at <= until) return;
    until = at;
    clearTimeout(rest);
    rest = setTimeout(end, ms);
  }
  function make(it, name) {
    if (!LEVELS[level] || !it) return;
    try {
      ctx = ctx || new AudioContext();
      const mine = ctx,
        asked = performance.now();
      const go = () => {
        // A browser may hold all sound back until the first click. By then it is too late for this one.
        if (ctx === mine && performance.now() - asked < 500) sketch(ctx, it, LEVELS[level]);
      };
      if (ctx.state === 'suspended') ctx.resume().then(go, () => {});
      else go();
      if (name === 'play') keep(1300, !talking && !playing.length);
      else keep(4000);
    } catch (e) {
      console.warn('Lounge has no sound.', e);
      level = 'Off';
    }
  }
  return {
    names: Object.keys(LEVELS),
    // The theme's sounds, by name: notes, the address of a file, or a list of these to choose from.
    use(theme) {
      voice = ['sine', 'triangle', 'square', 'sawtooth'].includes(theme.voice) ? theme.voice : 'sine';
      bank = {};
      for (const name of [...Object.keys(PLAIN), ...EXTRA]) {
        const own = theme[name];
        if (own === undefined) continue;
        const several = Array.isArray(own) && !own.every(isNote);
        bank[name] = (several ? own : [own]).map(read).filter(Boolean);
      }
    },
    load,
    play: make,
    // Fades out every file that is being heard. The built-in sounds end by themselves.
    hush() {
      playing.forEach((one) => {
        one.stopped = true;
        if (one.c.state === 'closed') return;
        one.g.gain.setTargetAtTime(0, one.c.currentTime, 0.05);
      });
      if (playing.length) keep(400, true);
    },
    set speech(v) {
      speech = !!v;
      if (!speech && talking) this.hush();
    },
    get level() {
      return level;
    },
    set level(v) {
      level = LEVELS[v] === undefined ? 'Normal' : v;
      if (level === 'Off') end();
    },
    // A press waits a moment, in case it turns out to open something that has a sound of its own.
    tap() {
      if (performance.now() < busy) return;
      clearTimeout(waiting);
      waiting = setTimeout(() => make(pick('tap'), 'tap'), 35);
    },
    say(name) {
      const it = pick(name);
      if (!it) return;
      clearTimeout(waiting);
      busy = performance.now() + 120;
      make(it, name);
    },
    // The press that was just made is not heard, because something else will be.
    hold() {
      clearTimeout(waiting);
      busy = performance.now() + 120;
    },
    step() {
      const now = performance.now();
      if (now < busy || now - stepped < 70) return;
      stepped = now;
      make(pick('step'), 'step');
    },
    sketch,
  };
})();
