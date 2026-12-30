// What Curator looks for, and the sources it compares with. Nothing changes until it is saved, as that starts a check.
const SIZES = [480, 720, 1080];
class CuratorOptions extends Component {
  constructor(props) {
    super(props);
    // known: every language there is, those in the library first. shelves: the libraries, and which of them are checked.
    this.state = { ...props.now, known: null, shelves: null, seek: '' };
    this.box = createRef();
  }
  async componentDidMount() {
    this.box.current.scrollIntoView({ block: 'start' });
    try {
      const { Languages, Libraries } = await get('Lounge/Curator/Choices');
      this.setState({ known: Languages, shelves: Libraries });
    } catch (e) {
      this.props.say('Could not load the languages and libraries.', e);
    }
  }
  change(list, l) {
    this.setState({ [list]: l });
  }
  // The key goes to the server once and is never sent back here.
  async saveKey(s, first, second) {
    const remove = !first;
    this.setState({ trying: s.Name });
    try {
      const r = await ask('Lounge/Curator/Key', { Name: s.Name, First: first, Second: second });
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
        h('button', { class: 'second hv', type: 'submit', disabled: !!trying }, trying === s.Name ? 'Testing' : 'Save key'),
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
              class: 'second hv round up',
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
              class: 'second hv round',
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
  // The languages of the sound or the subtitles, each a button that takes it away, and a menu with the others.
  languages(name, key) {
    const { [key]: chosen, known, seek } = this.state,
      words = seek.trim().toLowerCase(),
      left = (known || []).filter((t) => !chosen.some((c) => c.Code === t.Code) && t.Name.toLowerCase().includes(words)),
      files = (t) => (key === 'Audio' ? t.Audio : t.Subtitles);
    return h(
      'div',
      { class: 'l-tongues' },
      h('b', null, name),
      chosen.map((t) =>
        h(
          'button',
          {
            key: t.Code,
            class: 'second hv',
            // With none at all there would be nothing to look for.
            disabled: chosen.length < 2,
            title: chosen.length < 2 ? 'At least one is needed.' : 'Remove',
            'aria-label': 'Remove ' + t.Name + ' from ' + name.toLowerCase(),
            onClick: () =>
              this.change(
                key,
                chosen.filter((c) => c !== t),
              ),
          },
          t.Name,
          icon('close', 18),
        ),
      ),
      h(
        Menu,
        {
          name: 'Add a language for ' + name.toLowerCase(),
          cls: 'pick',
          label: [h('span', null, 'Add language'), icon('down', 18)],
          tall: true,
          off: !known,
          onOpen: () => this.setState({ seek: '' }),
        },
        (shut) => [
          h('input', {
            key: 'seek',
            class: 'l-seek',
            type: 'text',
            placeholder: 'Find a language',
            'aria-label': 'Find a language',
            autocomplete: 'off',
            spellcheck: false,
            value: seek,
            onInput: (e) => this.setState({ seek: e.target.value }),
          }),
          left.map((t) =>
            h(
              'button',
              {
                key: t.Code,
                class: 'hv',
                onClick: () => {
                  shut();
                  this.change(key, chosen.concat({ Code: t.Code, Name: t.Name }));
                },
              },
              t.Name,
              files(t) > 0 && h('small', { class: 'l-files' }, plural(files(t), 'file')),
            ),
          ),
          !left.length && h('p', { key: 'none' }, 'No language is called that.'),
        ],
      ),
    );
  }
  render({ onSave, onClose }, { Shows, Films, All, Audio, Subtitles, Lines, shelves }) {
    const text = (l) => l.map((s) => (s.On ? '' : '-') + s.Name).join(','),
      codes = (l) => l.map((t) => t.Code).join(','),
      only = (s) => s.On && shelves.filter((x) => x.On).length < 2,
      Unchecked = shelves && shelves.filter((s) => !s.On).map((s) => s.Id);
    return h(
      'div',
      { class: 'sources glass', ref: this.box, role: 'group', 'aria-label': 'Options' },
      h('h2', null, 'What to look for'),
      h(
        'div',
        { class: 'choose' },
        h('h3', null, 'Languages'),
        h('p', null, 'A title is listed when it has none of these.'),
        this.languages('Audio', 'Audio'),
        this.languages('Subtitles', 'Subtitles'),
      ),
      h(
        'div',
        { class: 'choose' },
        h('h3', null, 'Low resolution'),
        h(
          'div',
          { class: 'chips' },
          SIZES.map((n) =>
            h(
              'button',
              { key: n, class: Lines === n ? 'on' : '', 'aria-pressed': String(Lines === n), onClick: () => this.setState({ Lines: n }) },
              'Below ' + n + 'p',
            ),
          ),
        ),
      ),
      h(
        'div',
        { class: 'choose' },
        h('h3', null, 'Libraries'),
        h('p', null, 'Only the lit ones are checked.'),
        h(
          'div',
          { class: 'chips' },
          shelves
            ? shelves.map((s) =>
                h(
                  'button',
                  {
                    key: s.Id,
                    class: s.On ? 'on' : '',
                    'aria-pressed': String(s.On),
                    disabled: only(s),
                    title: only(s) ? 'At least one is needed.' : null,
                    onClick: () =>
                      this.change(
                        'shelves',
                        shelves.map((x) => (x === s ? { ...x, On: !x.On } : x)),
                      ),
                  },
                  s.Name,
                ),
              )
            : h('button', { style: { visibility: 'hidden' } }, 'Libraries'),
        ),
      ),
      h('h2', null, 'Where to look it up'),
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
          {
            class: 'second hv',
            onClick: () =>
              onSave({ Shows: text(Shows), Films: text(Films), All, Audio: codes(Audio), Subtitles: codes(Subtitles), Lines, Unchecked }),
          },
          'Save and check again',
        ),
        h('button', { class: 'second hv', onClick: onClose }, 'Cancel'),
      ),
    );
  }
}
