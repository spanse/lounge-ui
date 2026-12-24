// The picture of the day: a picture or a short video behind the page, with its author and licence. The server chooses and
// fetches it. This asks for it, shows it, and has its part of the settings. What was chosen is kept in the state of the
// whole interface: themes are the subjects, skips how many were passed over today, and day the server's last answer.
const firstToday = () => ({ day: today(), n: 0 });
class Daily {
  constructor(app, skips) {
    this.app = app;
    app.state.skips = skips && skips.day === today() ? skips : firstToday();
    app.state.day = null;
  }
  on() {
    return this.app.state.back === 'daily';
  }
  // What is shown now, if anything is.
  item() {
    const { day } = this.app.state;
    return this.on() && day && day.Item;
  }
  // The server can take a minute to fetch the first one of a day. Until then it is asked again and again.
  async ask() {
    const { app } = this;
    clearTimeout(this.timer);
    if (!this.on() || app.state.plain || !tank) return;
    const asked = (this.asked = {});
    let day = null;
    try {
      day = await get('Lounge/Daily', { themes: app.state.themes.join(','), skip: app.state.skips.n });
    } catch (e) {
      console.warn('Lounge could not ask for the picture of the day.', e);
    }
    if (app.gone || this.asked !== asked || !this.on()) return;
    if (!day) {
      app.setState({ day: { ...app.state.day, Error: 'The server did not answer.' } });
      this.timer = setTimeout(() => this.ask(), 60000);
      return;
    }
    app.setState({ day });
    if (!day.Ready) this.timer = setTimeout(() => this.ask(), day.Error ? 600000 : 3000);
    const item = day.Item;
    if (!item || item.File === this.shown) return;
    this.shown = item.File;
    const at = (name) => api().getUrl('Lounge/Daily/' + name);
    const [img, tone] = await Promise.all([item.Video ? null : picture(at(item.File)), palette('day-' + item.File, at(item.Still))]);
    if (app.gone || this.shown !== item.File || !this.on()) return;
    if (item.Video) tank.backing(app.reel(at(item.File)));
    else if (img) tank.backing(app.still(img), true);
    app.setState({ tone });
  }
  // Something else is behind the page now, so the next answer is drawn even if it is the same picture.
  forget() {
    this.shown = null;
  }
  stop() {
    clearTimeout(this.timer);
  }
  pick(change) {
    this.app.setState(change, () => this.ask());
  }
  skip(n) {
    this.app.since = Date.now();
    this.pick({ skips: { day: today(), n: Math.max(0, Math.min(50, this.app.state.skips.n + n)) } });
  }
  // Nothing chosen means every subject.
  toggle(key) {
    const { themes } = this.app.state;
    this.pick({ themes: themes.includes(key) ? themes.filter((k) => k !== key) : [...themes, key], skips: firstToday() });
  }
  // Lounge can stay open past midnight.
  turn() {
    if (this.on() && this.app.state.skips.day !== today()) this.pick({ skips: firstToday() });
  }
  credit(item) {
    return h(
      'p',
      { class: 'by' },
      item.By === item.Source ? null : item.By + ', ',
      item.LicenceUrl ? web(item.Licence, item.LicenceUrl) : item.Licence,
      ', ',
      web(item.Source, item.Page),
    );
  }
  settings() {
    const { day, themes, admin } = this.app.state,
      item = this.item(),
      said = !day ? 'Loading' : day.Error ? day.Error : !day.Ready ? 'Getting a new one' : null;
    const subject = (key, name, on, act) =>
      h('button', { key, class: 'hv' + (on ? ' on' : ''), 'aria-pressed': String(on), onClick: act }, name);
    return h(
      'section',
      { key: 'day', class: 'day' },
      h('h2', null, 'Picture Of The Day'),
      day &&
        day.Themes &&
        h(
          'div',
          { class: 'themes', role: 'group', 'aria-label': 'Subjects' },
          subject('all', 'All', !themes.length, () => this.pick({ themes: [], skips: firstToday() })),
          day.Themes.map((t) => subject(t.Key, t.Name, themes.includes(t.Key), () => this.toggle(t.Key))),
        ),
      item && h('p', null, item.Title),
      item && this.credit(item),
      said && h('p', { role: 'status' }, said),
      h('button', { class: 'hv plain', disabled: !day || (!day.Ready && !day.Error), onClick: () => this.skip(1) }, 'Show another'),
      day &&
        admin &&
        (day.KeyRefused || !day.HasKey) &&
        h(
          'p',
          null,
          day.KeyRefused ? 'Pexels did not accept the key. ' : 'Videos need a free Pexels key. ',
          h('button', { class: 'link', onClick: () => go('#/configurationpage?name=Lounge') }, 'Open the plugin’s settings'),
        ),
    );
  }
}
