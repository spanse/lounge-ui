// Whose settings these are, and keeping them: on this device, on the server, and an administrator's changes for someone else.
extend(
  App,
  class {
    // The list of themes is read each time the settings are opened, so one that was just added is there.
    async browse() {
      try {
        const [wardrobe, folk] = await Promise.all([get('Lounge/Themes'), this.state.admin ? this.lookUpFolk() : null]);
        if (!this.gone) this.setState({ wardrobe, folk });
      } catch (e) {
        console.warn('Lounge could not list the themes.', e);
        if (!this.gone) this.setState({ wardrobe: { Themes: [] } });
      }
    }
    // Every account that sees Lounge, by name.
    async lookUpFolk() {
      try {
        const [{ UserIds }, all] = await Promise.all([get('Lounge/Settings'), api().getUsers()]),
          plain = (id) => id.replace(/-/g, '').toLowerCase(),
          ids = UserIds.map(plain);
        return all
          .filter((u) => ids.includes(plain(u.Id)))
          .map((u) => ({ id: u.Id, name: u.Name }))
          .sort((a, b) => a.name.localeCompare(b.name));
      } catch (e) {
        console.warn('Lounge could not list the accounts.', e);
        return null;
      }
    }
    // Saves changes on this device, and on the server for the settings that belong to the account.
    keep(prev) {
      const s = this.state,
        { userId } = this.props,
        own = s.guest ? KEPT.filter((k) => !SHARED.includes(k)) : KEPT;
      saved.write(userId, { ...saved.read(userId), ...own.reduce((all, k) => ({ ...all, [k === 'themes' ? 'subjects' : k]: s[k] }), {}) });
      // Settings just read from the server are not sent back.
      if (this.reading) return;
      const changed = SHARED.filter((k) => prev[k] !== s[k]);
      if (!changed.length) return;
      if (s.guest) this.give();
      else account.put(userId, packed(s, changed));
    }
    // Saves everything that an administrator sees for someone else, not only what was changed. Otherwise that
    // person's own device would fill in the rest from its local copy.
    give() {
      const { guest } = this.state;
      account.put(guest.id, packed(this.state), (e) => this.say('Could not save this for ' + guest.name + '.', e));
      if (guest.fresh) this.setState({ guest: { ...guest, fresh: false } });
    }
    // An administrator opens someone else's settings. Lounge looks the way it does for that person until the settings are left.
    // who: null for the administrator again.
    async become(who) {
      if (this.state.changing) return;
      this.setState({ changing: 'person' });
      account.flush();
      let kept = saved.read(this.props.userId);
      if (who)
        try {
          await account.sending;
          const { Settings, Device } = await get('Lounge/Settings/' + who.id);
          kept = local(Settings || {});
          who = { ...who, device: Device, fresh: !kept.theme }; // no theme has been set for them on the server yet
        } catch (e) {
          if (!this.gone) this.setState({ changing: null });
          this.say('Could not open the settings of ' + who.name + '.', e);
          return;
        }
      if (this.gone) return;
      await this.dress(kept.theme || account.first, kept, { guest: who });
    }
    // Tells the server whether this device has hardware acceleration, so that an administrator who sets a background for this
    // account knows what its last connected device can show.
    connected() {
      clearTimeout(this.connectedTimer);
      // Finding out can take a WebGL context. Making the first one keeps some browsers from drawing for a moment, so this waits
      // until the page is there and nobody has done anything for three seconds.
      this.connectedTimer = setTimeout(async () => {
        if (!acceleration() && Date.now() - this.used < 2900) {
          this.connected();
          return;
        }
        const { accelerated, renderer } = tank ? await tank.learn() : NO_WEBGL;
        if (this.gone) return;
        try {
          await api().ajax({
            type: 'POST',
            url: api().getUrl('Lounge/Settings/Device'),
            data: JSON.stringify({ Accelerated: accelerated, Renderer: renderer }),
            contentType: 'application/json',
          });
        } catch (e) {
          // Nothing here depends on it, and it is told again the next time.
        }
      }, 3000);
    }
    // On return, picks up any changes an administrator has made in the meantime.
    async catchUp() {
      const { userId } = this.props;
      if (this.state.guest || this.state.changing) return;
      try {
        await account.flush();
        const now = await get('Lounge/Settings/' + userId);
        if (this.gone || now.Stamp === account.stamp || !now.Settings || account.waiting || this.state.guest) return;
        account.take(userId, now);
        const kept = saved.read(userId);
        if (
          JSON.stringify(packed({ ...USUAL, ...fitting({ ...kept, themes: kept.subjects }), ...habits(kept), theme: kept.theme })) !==
          JSON.stringify(packed({ ...fitting(this.state), ...habits(this.state), theme: this.state.theme }))
        )
          this.dress(kept.theme || account.first, kept, {});
      } catch (e) {
        console.warn('Lounge could not check for changed settings.', e);
      }
    }
    // Passes a set of choices on to everything outside the page that goes by them.
    heed(now) {
      sounds.level = now.sound;
      sounds.speech = now.speech;
      clips.on = now.clips;
      settle(now.motion);
      clips.prepare();
      trim(now.posters);
      this.filmOn = null;
      this.daily.forget();
    }
    // Puts what those choices ask for behind the page.
    behind() {
      this.film(this.exhibit());
      this.daily.ask();
      const t = this.current();
      if (t) this.tint(t);
    }
    // Changes to another theme: the page fades, everything changes at once, and it fades back while the background blends over.
    // kept and more: used when switching to another account's settings: all of its choices, and any other state to change.
    async dress(id, kept, more) {
      if (this.state.changing && !(more && this.state.changing === 'person')) return;
      this.setState({ changing: kept ? 'person' : id });
      let next = null;
      for (const name of kept ? [id, account.first, 'default'] : [id])
        try {
          next = next || (await fetchTheme(name));
        } catch (e) {
          if (kept) console.warn('Lounge could not open the theme "' + name + '".', e);
          else this.say('This theme cannot be used. ' + e.message, e);
        }
      if (this.gone) return;
      // The settings still apply when no theme can be fetched.
      if (kept && !next) next = look;
      if (!next) {
        this.setState({ changing: null });
        return;
      }
      if (this.lively()) {
        this.setState({ fading: true });
        await new Promise((r) => setTimeout(r, 260));
        if (this.gone) return;
      }
      const { now, looks } = kept ? resumed(next, kept) : changed(look, next, id, this.state);
      if (kept) Object.assign(now, habits(kept));
      wear(next);
      this.heed(now);
      this.reading = !!kept;
      this.setState({ ...now, theme: next === look ? id : next.id, looks, changing: null, undone: null, uneased: null, ...more }, () => {
        this.reading = false;
        this.behind();
        sounds.say('open');
        // The new look is laid out once while nothing can be seen of it.
        requestAnimationFrame(() => requestAnimationFrame(() => this.setState({ fading: false })));
      });
    }
  },
);
