// Which sources to compare with. Nothing changes until it is saved, as that starts a check.
class Sources extends Component {
  constructor(props) {
    super(props);
    const { Shows, Films, All } = props.now;
    this.state = { Shows, Films, All };
    this.box = createRef();
  }
  componentDidMount() {
    this.box.current.scrollIntoView({ block: 'start' });
  }
  change(list, l) {
    this.setState({ [list]: l });
  }
  // The key goes to the server once and is never sent back here.
  async saveKey(s, first, second) {
    const remove = !first;
    this.setState({ trying: s.Name });
    try {
      const r = await this.props.onKey({ Name: s.Name, First: first, Second: second });
      const kept = r.Works !== false;
      this.setState((x) => ({
        trying: null,
        entering: kept ? null : s.Name,
        refused: kept ? null : s.Name,
        Shows: kept ? x.Shows.map((o) => (o.Name === s.Name ? { ...o, HasKey: !remove } : o)) : x.Shows,
      }));
      if (kept)
        this.props.say(
          remove
            ? s.Name + ' key removed.'
            : r.Works
              ? s.Name + ' accepted the key.'
              : 'Key saved. ' + s.Name + ' could not be reached to test it.',
        );
    } catch (e) {
      this.setState({ trying: null });
      this.props.say('Could not save the key.', e);
    }
  }
  keyForm(s) {
    const { trying, refused } = this.state,
      fields = [createRef(), createRef()];
    return h(
      'form',
      {
        class: 'key',
        onSubmit: (e) => {
          e.preventDefault();
          const [a, b] = fields.map((r) => (r.current ? r.current.value.trim() : ''));
          if (a) this.saveKey(s, a, b);
        },
      },
      s.Asks.map((name, i) =>
        h(
          'label',
          { key: name },
          h('span', null, name),
          h('input', { ref: fields[i], type: s.Name === 'AniDB' ? 'text' : 'password', autocomplete: 'off', spellcheck: false }),
        ),
      ),
      refused === s.Name && h('p', { class: 'refused', role: 'alert' }, s.Name + ' did not accept this.'),
      h(
        'div',
        { class: 'acts' },
        h('button', { class: 'second glass hv', type: 'submit', disabled: !!trying }, trying === s.Name ? 'Testing' : 'Save key'),
        web(s.Name === 'AniDB' ? 'Register a client' : 'Get a key', s.KeySite),
      ),
    );
  }
  keyPart(s) {
    const open = this.state.entering === s.Name;
    return h(
      'button',
      {
        class: 'link',
        'aria-expanded': String(open),
        onClick: () => (s.HasKey ? this.saveKey(s, '', '') : this.setState({ entering: open ? null : s.Name, refused: null })),
      },
      s.HasKey ? 'Remove key' : open ? 'Close' : 'Add key',
    );
  }
  list(name, key) {
    const l = this.state[key],
      live = (s) => s.On && (!s.Asks || s.HasKey),
      used = l.filter(live);
    const move = (i, by) => {
      const n = l.slice();
      n.splice(i + by, 0, n.splice(i, 1)[0]);
      this.change(key, n);
    };
    return h(
      'div',
      { class: 'choose' },
      h('h3', null, name),
      l.map((s, i) => [
        h(
          'div',
          { key: s.Name, class: 'source' + (live(s) ? '' : ' off') },
          h('span', { class: 'rank' }, live(s) ? used.indexOf(s) + 1 : ''),
          h(
            'button',
            {
              class: 'use hv',
              role: 'checkbox',
              'aria-checked': String(s.On),
              onClick: () =>
                this.change(
                  key,
                  l.map((x) => (x === s ? { ...x, On: !x.On } : x)),
                ),
            },
            h('span', { class: 'box' + (s.On ? ' on' : '') }, s.On && icon('check', 14)),
            h(
              'span',
              null,
              h('b', null, s.Name),
              h(
                'small',
                null,
                s.Covers + (s.Asks && !s.HasKey ? (s.Name === 'AniDB' ? '. Needs a registered client' : '. Needs a key') : ''),
              ),
            ),
          ),
          s.Asks && this.keyPart(s),
          web('Website', s.Site),
          h(
            'button',
            {
              class: 'second glass hv round up',
              disabled: i === 0,
              'aria-label': 'Move ' + s.Name + ' up',
              title: 'Move up',
              onClick: () => move(i, -1),
            },
            icon('down', 18),
          ),
          h(
            'button',
            {
              class: 'second glass hv round',
              disabled: i === l.length - 1,
              'aria-label': 'Move ' + s.Name + ' down',
              title: 'Move down',
              onClick: () => move(i, 1),
            },
            icon('down', 18),
          ),
        ),
        s.Asks && !s.HasKey && this.state.entering === s.Name && this.keyForm(s),
      ]),
      !used.length && h('p', null, 'Not checked while no source is on.'),
    );
  }
  render({ onSave, onClose, busy }, { Shows, Films, All }) {
    const text = (l) => l.map((s) => (s.On ? '' : '-') + s.Name).join(',');
    return h(
      'div',
      { class: 'sources glass', ref: this.box, role: 'group', 'aria-label': 'Sources' },
      h('h2', null, 'Sources'),
      this.list('Series', 'Shows'),
      this.list('Films', 'Films'),
      h(
        'div',
        { class: 'choose' },
        h('h3', null, 'Using more than one'),
        h(
          'div',
          { class: 'chips' },
          h('button', { class: All ? '' : 'on', 'aria-pressed': String(!All), onClick: () => this.setState({ All: false }) }, 'In order'),
          h('button', { class: All ? 'on' : '', 'aria-pressed': String(All), onClick: () => this.setState({ All: true }) }, 'All together'),
        ),
        h(
          'p',
          null,
          All
            ? 'Source 1 comes first. The others add what it does not list.'
            : 'Source 1 is used. The next is only used for titles that source 1 does not have, or that do not match your files there.',
        ),
      ),
      h(
        'div',
        { class: 'acts' },
        h(
          'button',
          { class: 'second glass hv', disabled: busy, onClick: () => onSave({ shows: text(Shows), films: text(Films), all: All }) },
          'Save and check again',
        ),
        h('button', { class: 'second glass hv', onClick: onClose }, 'Cancel'),
      ),
    );
  }
}
