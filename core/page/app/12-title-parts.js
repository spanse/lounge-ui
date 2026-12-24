// The pieces of a title's own page.
// Adding to a playlist or collection, either an existing one or a new one.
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
      (r) => this.setState({ lists: r.Items }),
      () => this.setState({ lists: [] }),
    );
  }
  async add(list) {
    const { what, t, userId, onDone, onError } = this.props,
      name = this.state.name.trim();
    if (!list && !name) return;
    try {
      if (what === 'playlist')
        await (list
          ? send('POST', 'Playlists/' + list.Id + '/Items', { ids: t.id, userId })
          : send('POST', 'Playlists', null, { Name: name, Ids: [t.id], UserId: userId, MediaType: 'Video' }));
      else
        await (list ? send('POST', 'Collections/' + list.Id + '/Items', { ids: t.id }) : send('POST', 'Collections', { name, ids: t.id }));
      onDone('Added to ' + (list ? list.Name : name) + '.', what);
    } catch (e) {
      onError('Could not add it to that ' + what + '.', e);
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
      if (size >= 38) el.style.fontSize = Math.floor(size) + 'px';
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
  render({ text }) {
    return h('div', { class: 'l-title' }, h('h1', { ref: this.text }, text));
  }
}
