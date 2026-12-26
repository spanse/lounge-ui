// How loud a number on the volume slider is. Jellyfin's web player and mpv, which the desktop app plays with, both cube it:
// 60 is only a fifth of the full loudness and 30 is a fortieth, so everything useful is squeezed into the top of the slider.
// Here half of the slider is half of the loudness. It is put right where the player is told, so the slider, the mouse wheel,
// the keyboard and a remote control all still agree on the number. Casting is left alone, as other devices have their own scale.
const loudness = {
  // The number that the desktop app has to be given for this one.
  evened: (number) => Math.round(100 * Math.cbrt(Math.max(0, Math.min(100, number)) / 100)),
  on: false,
  // Only Jellyfin's own players. Whatever else makes a sound here has an even scale already.
  ours: (el) => el.classList.contains('htmlvideoplayer') || el.classList.contains('mediaPlayerAudio'),
  web() {
    if (loudness.on) return;
    loudness.on = true;
    const media = HTMLMediaElement.prototype,
      real = Object.getOwnPropertyDescriptor(media, 'volume');
    Object.defineProperty(media, 'volume', {
      ...real,
      get() {
        const now = real.get.call(this);
        return loudness.ours(this) ? Math.pow(now, 3) : now;
      },
      set(value) {
        real.set.call(this, loudness.ours(this) ? Math.cbrt(value) : value);
      },
    });
  },
  // The desktop app's own player. The app makes this a moment after its page has started, so it is looked for whenever Lounge is shown.
  app() {
    const to = window.api && window.api.player;
    if (!to || !to.setVolume || to.setVolume.evened) return;
    const tell = to.setVolume;
    to.setVolume = function (number, ...rest) {
      return tell.call(this, loudness.evened(number), ...rest);
    };
    to.setVolume.evened = true;
  },
  begin() {
    loudness.web();
    loudness.app();
  },
};
