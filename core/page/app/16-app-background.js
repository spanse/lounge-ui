// What is behind the page: the theme's footage, the artwork of a title, or a plain colour, and showing only that.
extend(
  App,
  class {
    // Which part of the library is showing, by the name the theme has for it.
    exhibit() {
      const s = this.state;
      return s.curator
        ? 'curator'
        : s.only && s.only.set
          ? s.only.set.playlist
            ? 'playlists'
            : 'collections'
          : PARTS[s.kind] || 'everything';
    }
    // The theme's video or picture for a part of the library, if it has one.
    footage(name = this.exhibit()) {
      return look.parts[name].film;
    }
    showExhibit(first) {
      if (!tank || this.state.watching) return;
      const name = this.exhibit();
      if (name === this.shownExhibit) return;
      this.shownExhibit = name;
      tank.exhibit(name, first);
      this.film(name);
    }
    // Changes what is behind the page.
    setBack(back) {
      if (back === this.state.back) return;
      this.filmOn = null;
      this.daily.forget();
      this.setState({ back }, () => {
        this.film();
        this.daily.ask();
        const t = this.current();
        if (t) this.tint(t);
      });
    }
    // Asks the browser whether it can play the footage without dropping pictures. If not, the smaller video takes its place.
    async gauge() {
      try {
        const video = { contentType: 'video/webm; codecs="vp09.00.42.08"', width: 1920, height: 1080, bitrate: 5000000, framerate: 60 },
          can = await navigator.mediaCapabilities.decodingInfo({ type: 'file', video });
        if (!can.supported || can.smooth) return;
      } catch (e) {
        return;
      }
      smooth = false;
      clips.prepare(true);
      if (this.gone || this.state.detail !== 'Automatic') return;
      this.filmOn = null;
      this.film();
    }
    setDetail(detail) {
      const was = this.state.detail;
      if (detail === was) return;
      if (tank) tank.detail = detail;
      clips.prepare(detail === 'Low' || (detail === 'Automatic' && !smooth));
      this.setState({ detail }, () => {
        this.filmOn = null;
        this.film();
      });
    }
    // Puts the theme's video or picture for this part of the library behind the page.
    async film(name = tank ? tank.name : this.exhibit()) {
      if (tank && this.state.back !== 'film') tank.tame(1);
      if (this.state.back !== 'film') return;
      const f = this.footage(name) || 'none';
      if (f === this.filmOn) return;
      this.filmOn = f;
      if (this.motionless) {
        this.scenery(f);
        return;
      }
      if (!tank) return;
      tank.tame(1);
      if (f === 'none') {
        tank.backing(null);
        return;
      }
      const lost = () => {
        if (this.filmOn !== f) return;
        this.filmOn = this.shownExhibit = null;
        console.warn('Lounge could not show ' + (f.video || f.picture) + '.');
      };
      const still = this.state.detail === 'Still';
      if (!f.video || (still && f.picture)) {
        const img = await picture(f.picture);
        if (this.gone || this.filmOn !== f || this.state.back !== 'film') return;
        if (!img) {
          lost();
          return;
        }
        const one = this.still(img);
        tank.tame(look.standard ? calmed(one) : 1);
        tank.backing(one, true);
        return;
      }
      // One frame of the smaller video is enough for a theme without a picture.
      const small = still || this.state.detail === 'Low' || (this.state.detail === 'Automatic' && !smooth);
      const reel = this.reel(small ? f.small : f.video);
      reel.addEventListener('error', () => {
        if (reel.getAttribute('src')) lost();
      });
      reel.addEventListener(
        'loadeddata',
        () => {
          if (this.filmOn === f) tank.tame(look.standard ? calmed(reel) : 1);
        },
        { once: true },
      );
      tank.backing(reel);
    }
    // Without hardware acceleration: the theme's still picture for this part of the library, or if it has none, the title's artwork.
    async scenery(f) {
      const img = f.picture ? await picture(f.picture) : null;
      if (this.gone || this.filmOn !== f || this.state.back !== 'film') return;
      if (img) this.setState({ scene: painted(img, f.shade), scenic: true });
      else
        this.setState({ scenic: false }, () => {
          const t = this.current();
          if (t) this.tint(t);
        });
    }
    // A picture as the tank takes it, no larger than a screen needs.
    still(img) {
      const c = document.createElement('canvas');
      c.width = Math.min(2560, img.naturalWidth);
      c.height = Math.round((c.width * img.naturalHeight) / img.naturalWidth);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      return c;
    }
    reel(src) {
      const v = document.createElement('video');
      v.muted = v.loop = v.playsInline = true;
      v.crossOrigin = 'anonymous';
      v.preload = 'auto';
      v.src = src;
      return v;
    }
    // Opening a title shows its artwork in the background.
    async dive(t) {
      if (!tank) return;
      const turn = (this.diving = {});
      if (!t) {
        tank.art(null);
        return;
      }
      const img = t.backdrop ? await picture(image(t.id, 'Backdrop/0', t.backdrop, { maxWidth: 1920 })) : null;
      if (this.diving !== turn || this.gone) return;
      tank.art(img);
    }
    async tint(title) {
      const { back } = this.state;
      const t = title.collage && title.collage[0] && !title.poster ? title.collage[0] : title;
      if (this.state.back === 'none') {
        const colours = await palette(t.id, posterUrl(t, 90));
        if (!this.gone && this.tinting === title.id) this.setState({ colours });
        return;
      }
      if (!this.state.plain) {
        const colours = await palette(t.id, posterUrl(t, 90));
        if (this.gone || this.tinting !== title.id) return;
        if (this.state.back === 'art') {
          const art = await picture(t.backdrop ? image(t.id, 'Backdrop/0', t.backdrop, { maxWidth: 1280 }) : posterUrl(t, 675));
          if (this.gone || this.tinting !== title.id || this.state.back !== 'art') return;
          tank.backing(paint(art, colours.dk, true));
        }
        tank.glow(
          numbers(colours.hi),
          this.state.back === 'art'
            ? 0
            : this.state.open
              ? 0.25
              : this.state.back === 'film'
                ? 0.15
                : this.state.back === 'daily'
                  ? 0
                  : 0.4,
          [(this.edge() + (this.state.wide - this.edge()) / 2) / this.state.wide, 0.62],
        );
        this.setState({ colours });
        return;
      }
      if (this.state.back === 'film' && (this.footage() || {}).picture) {
        const colours = await palette(t.id, posterUrl(t, 90));
        if (!this.gone && this.tinting === title.id) this.setState({ colours });
        return;
      }
      const [colours, art] = await Promise.all([
        palette(t.id, posterUrl(t, 90)),
        picture(t.backdrop ? image(t.id, 'Backdrop/0', t.backdrop, { maxWidth: 480 }) : posterUrl(t, 480)),
      ]);
      // The theme's own picture may have been chosen in the meantime.
      if (!this.gone && this.tinting === title.id && this.state.back === back) this.setState({ colours, scene: paint(art, colours.dk) });
    }
    // Shows the background on its own, or returns from it.
    watch(on) {
      this.since = Date.now();
      this.stirred = Date.now();
      if (closeMenu) closeMenu();
      if (!on) this.shownExhibit = null;
      this.setState({ watching: on, on: tank.name });
    }
    another(n) {
      if (this.state.back === 'daily') this.daily.skip(n);
      else this.tour(n);
    }
    tour(n) {
      const all = PLACES,
        next = all[(all.indexOf(tank.name) + n + all.length) % all.length];
      this.since = Date.now();
      tank.exhibit(next);
      this.film(next);
      this.setState({ on: next });
    }
  },
);
