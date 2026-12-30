// The pieces of a title's own page.
// Adding to a playlist or collection, either an existing one or a new one.
const PER_ADD = 100; // titles that are added at once, as they go into the address, which has a limit
class AddTo extends Component {
  constructor() {
    super();
    this.state = { lists: null, name: '' };
  }
  componentDidMount() {
    get('Items', {
      userId: this.props.userId,
      Recursive: true,
      IncludeItemTypes: this.props.what === 'playlist' ? 'Playlist' : 'BoxSet',
      SortBy: 'SortName',
      EnableTotalRecordCount: false,
      EnableImages: false,
    }).then(
      // Jellyfin keeps music and films in playlists of their own.
      (r) => this.setState({ lists: r.Items.filter((l) => !l.MediaType || (l.MediaType === 'Audio') === (this.props.kind === 'Audio')) }),
      () => this.setState({ lists: [] }),
    );
  }
  async add(list) {
    const { what, t, userId, onDone, onError } = this.props,
      name = this.state.name.trim(),
      ids = t.id.split(','),
      kind = what === 'playlist' ? 'Playlists' : 'Collections';
    if (this.adding || (!list && !name)) return;
    this.adding = true;
    let done = 0;
    try {
      if (list)
        // One after the other, so that they stay in order.
        for (; done < ids.length; done += PER_ADD)
          await send('POST', kind + '/' + list.Id + '/Items', {
            ids: ids.slice(done, done + PER_ADD).join(','),
            ...(what === 'playlist' ? { userId } : {}),
          });
      else if (what === 'playlist')
        // Without the last one, Jellyfin shows it to everyone.
        await send('POST', kind, null, { Name: name, Ids: ids, UserId: userId, MediaType: this.props.kind || 'Video', IsPublic: false });
      else await send('POST', kind, { name, ids: t.id });
      onDone('Added to ' + (list ? list.Name : name) + '.', what);
    } catch (e) {
      onError(done ? 'Only the first ' + done + ' were added to ' + list.Name + '.' : 'Could not add it to that ' + what + '.', e);
    } finally {
      this.adding = false;
    }
  }
  render({ what }, { lists, name }) {
    return h(
      'div',
      { class: 'adder' },
      h(
        'form',
        {
          onSubmit: (e) => {
            e.preventDefault();
            this.add();
          },
        },
        h('input', {
          'aria-label': 'New ' + what,
          placeholder: 'New ' + what,
          value: name,
          autocomplete: 'off',
          onInput: (e) => this.setState({ name: e.target.value }),
        }),
        h('button', { class: 'hv', type: 'submit', disabled: !name.trim() }, 'Create'),
      ),
      lists
        ? lists.map((l) => h('button', { key: l.Id, class: 'hv', onClick: () => this.add(l) }, l.Name))
        : several(3, (i) => pulse('text', i)),
    );
  }
}

// Saves the files of films or episodes, each as a file of its own, the way Jellyfin's own page does.
const saveFiles = (items) => {
  const shell = window.NativeShell || {},
    files = items.map((i) => ({
      // Not getItemDownloadUrl: it still sends the token as api_key, which Jellyfin 12 refuses.
      url: api().getUrl('Items/' + i.Id + '/Download', { ApiKey: api().accessToken() }),
      item: i,
      itemId: i.Id,
      serverId: i.ServerId,
      title: i.Name,
      filename: (i.Path || i.Name).split(/[\\/]/).pop(),
    }));
  if (shell.downloadFiles) shell.downloadFiles(files);
  else if (shell.downloadFile) files.forEach((f) => shell.downloadFile(f));
  // Without a pause between them, a browser only takes the last one.
  else
    files.forEach((f, n) => setTimeout(() => Object.assign(document.createElement('a'), { href: f.url, download: '' }).click(), n * 100));
};

// What can be downloaded of a series: a season or everything. Each button says how much that is before it is pressed.
// season: only that one.
class Downloads extends Component {
  constructor() {
    super();
    this.state = { eps: null };
  }
  componentDidMount() {
    const { t, season, userId, onDone, onError } = this.props;
    get('Shows/' + t.id + '/Episodes', { userId, ...(season ? { SeasonId: season } : {}), Fields: 'CanDownload,Path,MediaSources' }).then(
      (r) => !this.gone && this.setState({ eps: r.Items.filter((e) => e.CanDownload && e.LocationType !== 'Virtual') }),
      (e) => {
        if (this.gone) return;
        onDone();
        onError('Could not load the episodes. Try again in a moment.', e);
      },
    );
  }
  componentWillUnmount() {
    this.gone = true;
  }
  row(name, eps) {
    const bytes = eps.reduce((sum, e) => sum + (((e.MediaSources || [])[0] || {}).Size || 0), 0);
    return h(
      'button',
      {
        key: name,
        class: 'hv',
        onClick: () => {
          this.props.onDone();
          saveFiles(eps);
        },
      },
      name + ': ' + joined([eps.length + (eps.length === 1 ? ' episode' : ' episodes'), bytes > 0 && size(bytes).replace(' ', '\u00a0')]),
    );
  }
  render(props, { eps }) {
    if (!eps)
      return h(
        'div',
        null,
        several(3, (i) => pulse('text', i)),
      );
    if (!eps.length) return h('p', null, 'No episodes to download.');
    const seasons = new Map();
    eps.forEach((e) => {
      const name = e.SeasonName || (e.ParentIndexNumber === 0 ? 'Specials' : 'Season ' + e.ParentIndexNumber);
      seasons.set(name, (seasons.get(name) || []).concat(e));
    });
    const rows = Array.from(seasons).map(([name, l]) => this.row(name, l));
    return h('div', null, rows, seasons.size > 1 && this.row('All seasons', eps));
  }
}

// A bubble that says More... and slides open to the right to show what is in it.
class Tray extends Component {
  constructor() {
    super();
    this.state = { at: '' };
  }
  componentWillUnmount() {
    clearTimeout(this.folding);
  }
  flip() {
    const open = this.state.at !== 'open';
    clearTimeout(this.folding);
    if (closeMenu) closeMenu();
    this.setState({ at: open ? 'open' : 'shut' });
    if (!open) this.folding = setTimeout(() => this.setState({ at: '' }), calm ? 0 : 340);
    if (this.props.onFlip) this.props.onFlip(open);
  }
  render({ name, children }, { at }) {
    return h(
      'div',
      { class: 'l-tray ' + (at || 'none'), role: 'group', 'aria-label': name },
      h(
        'button',
        { class: 'l-open hv', 'aria-expanded': String(at === 'open'), onClick: () => this.flip() },
        at === 'open' ? 'Less' : 'More...',
      ),
      at && children,
    );
  }
}

// The start of the description. Read more opens the rest, and what is below glides down to make room.
class About extends Component {
  constructor() {
    super();
    this.state = { cut: false, all: 0 };
    this.text = createRef();
    this.measure = () => {
      const p = this.text.current;
      if (!p) return;
      if (this.state.all) {
        if (p.offsetHeight !== this.state.all) this.setState({ all: p.offsetHeight });
      } else if (p.scrollHeight > p.clientHeight + 2 !== this.state.cut) this.setState({ cut: !this.state.cut });
    };
  }
  componentDidMount() {
    this.measure();
    addEventListener('resize', this.measure);
    if (document.fonts) document.fonts.ready.then(this.measure);
  }
  componentDidUpdate() {
    this.measure();
  }
  componentWillUnmount() {
    removeEventListener('resize', this.measure);
  }
  render({ text }, { cut, all }) {
    return h(
      'div',
      { class: 'l-about', style: { height: all ? all + 'px' : null } },
      h('p', { ref: this.text, class: 'about' + (all ? ' all' : '') }, text || 'No description.'),
      cut &&
        h(
          'button',
          {
            class: 'hv l-rest',
            'aria-expanded': String(!!all),
            onClick: () => this.setState({ all: all ? 0 : this.text.current.scrollHeight }),
          },
          all ? 'Show less' : 'Read more',
        ),
    );
  }
}

// A name in a space that is always the same height. A long one is written smaller, and then over two lines.
// least: the smallest size it is written in on one line.
class Name extends Component {
  constructor() {
    super();
    this.text = createRef();
    this.fit = () => {
      const el = this.text.current;
      if (!el) return;
      el.style.fontSize = '';
      el.classList.remove('two');
      if (handheld()) return; // there it can take several lines
      const size = parseFloat(getComputedStyle(el).fontSize) * Math.min(1, el.clientWidth / el.scrollWidth);
      if (el.scrollWidth <= el.clientWidth) return;
      if (size >= (this.props.least || 38)) el.style.fontSize = Math.floor(size) + 'px';
      else el.classList.add('two');
    };
  }
  componentDidMount() {
    this.fit();
    addEventListener('resize', this.fit);
    if (document.fonts) document.fonts.ready.then(this.fit);
  }
  componentDidUpdate() {
    this.fit();
  }
  componentWillUnmount() {
    removeEventListener('resize', this.fit);
  }
  render({ text, tag = 'h1', cls = 'l-title' }) {
    return h('div', { class: cls }, h(tag, { ref: this.text, title: text }, text));
  }
}
