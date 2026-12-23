// The Curator page.
// The server runs the checks and sends facts. All wording is here: each kind's name, what its rows count, and its groups.
// A group is its heading and, where it helps, what to do about it.
const KINDS = [
  [
    'episodes',
    'Missing episodes',
    'episode',
    {
      all: ['Nothing in library'],
      seasons: ['Whole seasons missing'],
      some: ['Some episodes missing'],
      numbers: ['Numbered differently from the source', 'The missing episodes are an estimate.'],
      extra: ['Only in another source'],
    },
  ],
  ['films', 'Missing films', 'film', { other: ['From another source'] }],
  [
    'specials',
    'Missing specials',
    'special',
    { full: ['Specials'], short: ['Shorts and extras', 'Under 20 minutes.'], unknown: ['Length not known'] },
  ],
  ['upcoming', 'Coming soon', 'episode', { shows: ['Next 90 days'], films: ['Next 12 months'] }],
  [
    'unseen',
    'On Disk & Not In Library',
    'file',
    {
      packed: ['Archives not extracted', 'Extract them to add the videos.'],
      files: ['Videos Jellyfin skipped', 'Check the file and folder names.'],
      discs: ['Discs not split into episodes', 'Each disc is listed as one item.'],
    },
  ],
  [
    'match',
    'Unidentified & Misidentified',
    'file',
    {
      none: ['Not identified', 'Use Identify, or rename to "Title (Year)" and scan the library.'],
      name: ['Title does not match the file'],
      length: ['Length does not match the title', 'The file may be another film with the same name.'],
      numbers: ['Episodes do not match the show'],
      misread: ['Episode number misread', 'The file or folder name has another number.'],
      seasons: ['Season number misread', 'The folder name has another number.'],
      clash: ['Different episodes with the same number'],
      shift: ["Showing another episode's details", 'The title in the file name belongs to a different episode.'],
      titles: ['Episode title differs from the file name', 'May be another translation.'],
    },
  ],
  [
    'details',
    'Missing details',
    'file',
    { about: ['No description'], number: ['No episode number', 'Add the number to the file name, such as S01E02.'] },
  ],
  [
    'artwork',
    'Missing artwork',
    'title',
    { none: ['No poster'], frame: ['Video frame used as the poster'], seasons: ['No season poster'] },
  ],
  [
    'audio',
    'No English audio',
    'file',
    {
      none: ['No English track'],
      label: ['English titles labelled as another language', 'The label may be wrong.'],
      maybe: ['Language not labelled', 'Titles from other languages with unlabelled audio.'],
    },
  ],
  [
    'subtitles',
    'No English subtitles',
    'file',
    { stranded: ['No English audio or subtitles'], partial: ['Signs and songs only, no English audio'], none: ['No English subtitles'] },
  ],
  ['quality', 'Low resolution', 'file', { small: ['Below 720p'] }],
  [
    'duplicates',
    'Duplicates',
    'file',
    {
      films: ['Films with more than one file'],
      episodes: ['Episodes with more than one file'],
      differ: ['Same match, different file names', 'One of the files may be another film.'],
      archives: ['Archives already extracted'],
      discs: ['Disc folders inside another disc'],
    },
  ],
  [
    'other',
    'Other problems',
    'file',
    {
      unreadable: ['Unreadable files'],
      length: ['Length differs from the film'],
      place: ["In another film's folder"],
      parts: ['Unfinished downloads'],
      gone: ['File missing from disk', 'Scan the library to remove these entries.'],
      credits: ['Openings and endings listed as episodes'],
    },
  ],
  [
    'unchecked',
    'Could Not Check',
    'file',
    {
      shows: ['Series not in any source', 'Not checked for missing episodes. Identify the series, or turn on more sources.'],
      films: ['Films not on TMDb', 'Not checked for missing films. Use Identify to match the film.'],
      numbers: ['Episodes do not match the series', 'Not checked for missing episodes. Use Identify to pick the right series.'],
      misread: ['Episode numbers misread', 'Not checked for missing episodes. Rename the files, such as S01E02.'],
      audio: ['Audio language not labelled', 'Assumed to be English.'],
      subtitles: ['Subtitle language not labelled', 'Assumed to be English.'],
      discs: ['Discs and disc images', 'Jellyfin cannot list the subtitles inside.'],
      folder: ['Folder empty or not readable', 'Check that the drive is connected.'],
    },
  ],
];
const KIND = new Map(KINDS.map((k) => [k[0], k]));
// Groups whose parts are two things to compare, not seasons or names.
const COMPARED = /^(match-(name|numbers|none|length)|duplicates-differ|other-(length|place))$/;
const UNITS = {
  'upcoming-films': 'film',
  'unseen-packed': 'folder',
  'unseen-discs': 'disc',
  'duplicates-archives': 'folder',
  'duplicates-discs': 'folder',
  'duplicates-episodes': 'episode',
  'match-titles': 'episode',
  'match-shift': 'episode',
  'details-about': 'episode',
  'artwork-seasons': 'season',
  'other-gone': 'entry',
};
// Which lists each group in Could Not Check is absent from.
const SKIPPED = {
  shows: ['episodes', 'specials', 'upcoming'],
  films: ['films', 'upcoming'],
  numbers: ['episodes', 'specials', 'upcoming'],
  misread: ['episodes'],
  audio: ['audio'],
  subtitles: ['subtitles'],
  discs: ['subtitles'],
};
const NEW_FOR = 7 * 86400000;
const isNew = (f) => !!f.Since && Date.now() - new Date(f.Since) < NEW_FOR;
const partText = (p) =>
  p.Date ? new Date(p.Date).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : p.Text;
const web = (name, url) =>
  h(
    'a',
    {
      class: 'link',
      href: url,
      target: '_blank',
      rel: 'noopener',
      title: url,
      onClick: (e) => {
        e.preventDefault();
        outside(url);
      },
    },
    name,
  );
const ago = (when) => {
  const m = Math.round((Date.now() - new Date(when)) / 60000);
  return m < 1
    ? 'just now'
    : m < 60
      ? plural(m, 'minute') + ' ago'
      : m < 1440
        ? plural(Math.round(m / 60), 'hour') + ' ago'
        : plural(Math.round(m / 1440), 'day') + ' ago';
};
// The page is served over plain http, where browsers only allow this older way of copying.
function copy(text) {
  const box = document.createElement('textarea'),
    had = document.activeElement;
  box.value = text;
  box.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
  document.body.appendChild(box);
  box.select();
  const done = document.execCommand('copy');
  box.remove();
  if (had) had.focus();
  return done;
}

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

class Curator extends Component {
  constructor(props) {
    super(props);
    // What was open is kept by the app, so coming back from a title finds the page as it was left.
    this.state = { data: null, kind: null, wide: null, files: {}, error: null, ...props.was };
    this.list = createRef();
  }
  componentDidMount() {
    this.settle();
    this.look(true);
  }
  // Back to where it was scrolled to, once its rows are there.
  settle() {
    const { was } = this.props;
    if (was.top && this.list.current && this.state.data) {
      this.list.current.scrollTop = was.top;
      was.top = 0;
    }
  }
  componentWillUnmount() {
    this.gone = true;
    clearTimeout(this.timer);
    const { data, kind, wide, files, find, all } = this.state;
    Object.assign(this.props.was, { data, kind, wide, files, find, all, top: this.list.current ? this.list.current.scrollTop : 0 });
  }
  async look(open) {
    clearTimeout(this.timer);
    try {
      const data = await get('Lounge/Curator', { open: !!open }),
        was = this.state.data;
      if (this.gone) return;
      this.setState(
        (s) => {
          const shown = KINDS.map((k) => k[0]).filter((k) => data.Findings.some((f) => f.Kind === k && !f.Hidden));
          return {
            data,
            error: null,
            files: was && was.At !== data.At ? {} : s.files,
            kind: s.kind || (data.At && !data.Running ? shown[0] || KINDS[0][0] : null) || (data.Findings.length ? shown[0] : null),
          };
        },
        () => this.settle(),
      );
      if (data.Running || data.Scanning) this.timer = setTimeout(() => this.look(), data.Running ? 1000 : 4000);
    } catch (e) {
      if (this.gone) return;
      console.warn('Lounge could not read the Curator.', e);
      this.setState({ error: 'Could not reach the server.' });
      this.timer = setTimeout(() => this.look(), 5000);
    }
  }
  async again() {
    try {
      await send('POST', 'Lounge/Curator/Check');
      this.look();
    } catch (e) {
      this.props.say('Could not start the check.', e);
    }
  }
  async hide(f, hidden) {
    const set = (v) => {
      f.Hidden = v;
      this.setState({ wide: null });
    };
    set(hidden);
    try {
      await send('POST', 'Lounge/Curator/Hidden', { key: f.Key, hidden });
    } catch (e) {
      set(!hidden);
      this.props.say('Could not save that change.', e);
    }
  }
  async unfold(f) {
    if (this.state.wide === f.Key) {
      this.setState({ wide: null });
      return;
    }
    this.setState({ wide: f.Key });
    if (!f.Entries || this.state.files[f.Key]) return;
    try {
      const l = await get('Lounge/Curator/Entries', { key: f.Key });
      if (!this.gone) this.setState((s) => ({ files: { ...s.files, [f.Key]: l } }));
    } catch (e) {
      this.props.say('Could not load the files.', e);
    }
  }
  async choose(q) {
    try {
      await send('POST', 'Lounge/Curator/Sources', q);
      this.setState({ sources: false });
      this.look();
    } catch (e) {
      this.props.say('Could not save the sources. A check or scan may be running.', e);
    }
  }
  // Fills in what is missing and leaves what is there.
  async fetch(f) {
    try {
      await send('POST', 'Items/' + f.ItemId + '/Refresh', {
        Recursive: true,
        MetadataRefreshMode: 'FullRefresh',
        ImageRefreshMode: 'FullRefresh',
        ReplaceAllMetadata: false,
        ReplaceAllImages: false,
      });
      this.props.say('Fetching details for ' + f.Title + '. Check again in a few minutes.');
    } catch (e) {
      this.props.say('Could not fetch the details.', e);
    }
  }
  // The page as plain lines, to paste into a note or a message.
  copyAll(l) {
    const lines = l.map(
      (f) =>
        f.Title +
        ': ' +
        ((f.Parts || []).map((p) => [p.Label, partText(p)].filter(Boolean).join(' ')).join('; ') || f.Detail || plural(f.Count, 'file')),
    );
    this.props.say(copy(lines.join('\n')) ? 'List copied.' : 'Could not copy the list.');
  }
  path(p) {
    return h(
      'span',
      { class: 'path' },
      h('span', { class: 'where' }, p),
      h('button', { class: 'link', onClick: () => this.props.say(copy(p) ? 'Path copied.' : 'Could not copy the path.') }, 'Copy'),
    );
  }
  more(f) {
    const { titles, onOpen } = this.props,
      l = this.state.files[f.Key],
      most = this.state.all === f.Key ? Infinity : 100;
    return h(
      'div',
      { class: 'more' },
      f.Links &&
        f.Links.length > 0 &&
        h(
          'p',
          { class: 'refs' },
          f.Source ? 'Compared with ' : 'Look up: ',
          f.Links.map((l) => web(l.Name, l.Url)),
        ),
      f.Folders.length > 0 &&
        h(
          'div',
          { class: 'paths' },
          f.Folders.map((p) => h('div', { key: p }, this.path(p))),
        ),
      f.Entries > 0 &&
        (l
          ? h(
              'ul',
              null,
              l
                .slice(0, most)
                .map((e, n) => [
                  e.Under && (!n || l[n - 1].Under !== e.Under) && h('li', { key: 'u' + n, class: 'under' }, e.Under),
                  h(
                    'li',
                    { key: n },
                    h('span', null, e.Name),
                    e.Url && web(f.Source, e.Url),
                    e.Path && !f.Folders.includes(e.Path) && this.path(e.Path),
                  ),
                ]),
              l.length > most &&
                h('li', null, h('button', { class: 'link', onClick: () => this.setState({ all: f.Key }) }, 'Show all ' + l.length)),
            )
          : several(Math.min(3, f.Entries), (i) => pulse('text', i))),
      h(
        'div',
        { class: 'acts' },
        f.ItemId &&
          h(
            'button',
            {
              class: 'second glass hv',
              onClick: () => (titles.has(f.ItemId) ? onOpen(f.ItemId) : go('#/details?id=' + f.ItemId + '&serverId=' + api().serverId())),
            },
            'Open title',
          ),
        f.ItemId &&
          /^(match|details|artwork|unchecked)$/.test(f.Kind) &&
          h('button', { class: 'second glass hv', onClick: () => go('#/metadata?id=' + f.ItemId) }, 'Edit details'),
        f.ItemId &&
          /^(details|artwork)$/.test(f.Kind) &&
          h('button', { class: 'second glass hv', onClick: () => this.fetch(f) }, 'Fetch missing details'),
        h('button', { class: 'second glass hv', onClick: () => this.hide(f, !f.Hidden) }, f.Hidden ? 'Unhide' : 'Hide'),
      ),
    );
  }
  // What is missing or affected, readable without opening the row.
  parts(f, on) {
    const l = f.Parts || [],
      most = on ? 60 : 8,
      compared = COMPARED.test(f.Kind + '-' + f.Group);
    return (
      l.length > 0 &&
      h(
        'span',
        { class: 'parts' + (compared ? ' compared' : '') },
        l
          .slice(0, most)
          .map((p, n) =>
            h(
              'span',
              { key: n, class: 'part' + (p.Whole && f.Kind === 'episodes' ? ' whole' : '') },
              h('b', null, p.Label),
              (p.Text || p.Date) && h('span', null, partText(p)),
            ),
          ),
        l.length > most && h('span', { class: 'part rest' }, '+' + (l.length - most).toLocaleString() + ' more'),
      )
    );
  }
  tally(f) {
    const missing = /^(episodes|films|specials)$/.test(f.Kind),
      unit = UNITS[f.Kind + '-' + f.Group] || KIND.get(f.Kind)[2];
    if (missing)
      return h(
        'span',
        { class: 'tally' },
        h('b', null, f.Count.toLocaleString() + ' missing'),
        f.Total > 0 && h('span', null, 'Have ' + f.Have.toLocaleString() + ' of ' + f.Total.toLocaleString()),
        f.Total > 0 && h('span', { class: 'part-of' }, h('i', { style: { width: (100 * f.Have) / Math.max(1, f.Total) + '%' } })),
      );
    // Nothing to count for a single film.
    if (f.Count < 2 && !f.Total && !UNITS[f.Kind + '-' + f.Group]) return h('span', { class: 'tally' });
    if (f.Kind === 'details' && !f.Total) return h('span', { class: 'tally' });
    return h(
      'span',
      { class: 'tally' },
      h('b', null, plural(f.Count, unit)),
      f.Total > 0 && h('span', null, f.Total === f.Count ? 'All of them' : 'of ' + f.Total.toLocaleString()),
    );
  }
  row(f) {
    const t = this.props.titles.get(f.ItemId),
      on = this.state.wide === f.Key;
    return h(
      'div',
      { key: f.Key, class: 'found' + (on ? ' on' : '') },
      h(
        'button',
        { class: 'head hv', 'aria-expanded': String(on), onClick: () => this.unfold(f) },
        t ? h(Poster, { t, height: 120 }) : h('span', { class: 'poster' }),
        h(
          'span',
          { class: 'what' },
          h(
            'span',
            { class: 't' },
            f.Title,
            f.Library && h('small', null, f.Library),
            f.Unsure && h('small', { class: 'unsure', title: 'This could be a false alarm.' }, 'Unconfirmed'),
            isNew(f) && h('small', { class: 'unsure new', title: 'Found in the last 7 days.' }, 'New'),
          ),
          this.parts(f, on),
          f.Detail && h('span', { class: 'why' }, f.Detail),
        ),
        this.tally(f),
        icon('down', 20),
      ),
      on && this.more(f),
    );
  }
  // One list for each problem, so its heading says once what every row in it has in common.
  groups(l) {
    const of = (f) => {
      const k = KIND.get(f.Kind);
      return k[3][f.Group] || [k[1]];
    };
    const names = [];
    for (const k of KINDS) for (const g of Object.keys(k[3]).concat('')) names.push(k[0] + '-' + g);
    const sets = new Map();
    for (const f of l) {
      const k = KIND.get(f.Kind),
        id = f.Kind + '-' + (k[3][f.Group] ? f.Group : '');
      if (!sets.has(id)) sets.set(id, []);
      sets.get(id).push(f);
    }
    return names
      .filter((n) => sets.has(n))
      .map((n) => {
        const set = sets.get(n),
          [name, tip] = of(set[0]),
          bare = n.endsWith('-') && this.state.kind !== 'hidden';
        return h(
          'section',
          { key: n },
          !bare && h('h2', null, name, h('span', { class: 'n' }, set.length), tip && h('small', null, tip)),
          h(
            'div',
            { class: 'list glass' },
            set.map((f) => this.row(f)),
          ),
        );
      });
  }
  // Such as "214 episodes missing from 23 series".
  sum(k, l) {
    const n = l.reduce((s, f) => s + f.Count, 0),
      titles = new Set(l.map((f) => f.ItemId || f.Title)).size;
    if (k[0] === 'upcoming') return plural(titles, 'title') + '.';
    return /^(episodes|films|specials)$/.test(k[0])
      ? plural(n, k[2]) + ' missing from ' + (k[0] === 'films' ? plural(titles, 'collection') : titles.toLocaleString() + ' series') + '.'
      : plural(titles, 'title') + '.';
  }
  status() {
    const { data, error } = this.state;
    if (error) return error;
    if (!data) return '';
    if (data.Running) return data.Step + (data.Total ? ', ' + data.Done.toLocaleString() + ' of ' + data.Total.toLocaleString() : '');
    if (data.Scanning) return 'Waiting for the library scan to finish';
    return data.Error || (data.At ? 'Checked ' + ago(data.At) : '');
  }
  render(_, { data, kind, sources, find }) {
    const all = data ? data.Findings : [],
      open = all.filter((f) => !f.Hidden),
      away = all.length - open.length,
      by = new Map(KINDS.map((k) => [k[0], []]));
    for (const f of open) if (by.has(f.Kind)) by.get(f.Kind).push(f);
    const now = KIND.get(kind),
      words = (find || '').trim().toLowerCase(),
      l = (kind === 'hidden' ? all.filter((f) => f.Hidden) : by.get(kind) || []).filter(
        (f) => !words || f.Title.toLowerCase().includes(words),
      ),
      waiting = !data || (!data.At && !all.length);
    // Titles this list says nothing about, and trouble with the sources it is made from.
    const skipped = new Set(
        by
          .get('unchecked')
          .filter((f) => (SKIPPED[f.Group] || []).includes(kind))
          .map((f) => f.ItemId),
      ).size,
      notes = data && /^(episodes|films|specials|upcoming|unchecked)$/.test(kind) ? data.Notes : [];
    const show = (k) => {
      this.setState({ kind: k, wide: null });
      if (this.list.current) this.list.current.scrollTop = 0;
    };
    const tab = (k, name, n) =>
      h(
        'button',
        { key: k, class: 'row hv' + (k === kind ? ' on' : n ? '' : ' none'), 'aria-pressed': String(k === kind), onClick: () => show(k) },
        h('span', { class: 't' }, name),
        h('span', { class: 'n' }, n),
      );
    return [
      h(
        'header',
        { class: 'bar', key: 'bar' },
        h('h1', null, 'Curator'),
        h('span', { class: 'n', role: 'status' }, this.status()),
        h(
          'label',
          { class: 'seek glass' },
          icon('search', 18),
          h('input', {
            type: 'search',
            placeholder: 'Find a title',
            'aria-label': 'Find a title in Curator',
            value: find || '',
            onInput: (e) => this.setState({ find: e.target.value }),
          }),
        ),
        h(
          'div',
          { class: 'seg glass' },
          h('button', { disabled: !l.length, onClick: () => this.copyAll(l) }, 'Copy list'),
          h(
            'button',
            {
              class: sources ? 'on' : '',
              disabled: !data,
              'aria-pressed': String(!!sources),
              onClick: () => this.setState({ sources: !sources }),
            },
            'Sources',
          ),
        ),
        h(
          'div',
          { class: 'seg glass' },
          h('button', { disabled: !data || data.Running || data.Scanning, onClick: () => this.again() }, 'Check again'),
        ),
      ),
      h(
        'div',
        { class: 'curator', key: 'body' },
        h(
          'div',
          { class: 'kinds glass', role: 'group', 'aria-label': 'Problems' },
          KINDS.map((k) => tab(k[0], k[1], new Set(by.get(k[0]).map((f) => f.ItemId || f.Title)).size)),
          tab('hidden', 'Hidden', away),
        ),
        h(
          'div',
          { class: 'finds', ref: this.list },
          sources &&
            data &&
            h(Sources, {
              key: 'sources',
              now: data.Sources,
              busy: data.Running || data.Scanning,
              say: this.props.say,
              onKey: (k) =>
                send('POST', 'Lounge/Curator/Key', null, k).then((r) => (typeof r === 'string' ? JSON.parse(r) : r.json ? r.json() : r)),
              onSave: (q) => this.choose(q),
              onClose: () => this.setState({ sources: false }),
            }),
          waiting
            ? data && data.Error
              ? h('p', null, data.Error)
              : [h('p', { key: 'p' }, 'First check in progress. It continues if you leave this page.'), several(6, (i) => pulse('line', i))]
            : [
                notes.length > 0 &&
                  h(
                    'div',
                    { key: 'notes', class: 'notes glass', role: 'status' },
                    h('b', null, 'This list may be incomplete.'),
                    ' ' + notes.join(' ') + ' Use Check again to retry.',
                  ),
                h(
                  'p',
                  { key: 'about' },
                  kind === 'hidden' ? 'Hidden items stay hidden after new checks.' : l.length ? this.sum(now, l) : '',
                ),
                l.length
                  ? this.groups(l)
                  : h(
                      'p',
                      { key: 'none', class: 'none' },
                      words
                        ? 'No title here matches "' + find.trim() + '".'
                        : kind === 'hidden'
                          ? 'Nothing hidden.'
                          : kind === 'upcoming'
                            ? 'Nothing announced.'
                            : 'No problems found.',
                    ),
                skipped > 0 &&
                  h(
                    'p',
                    { key: 'skipped', class: 'skipped' },
                    plural(skipped, 'title') + ' could not be checked. ',
                    h('button', { class: 'link', onClick: () => show('unchecked') }, 'Show ' + (skipped === 1 ? 'it' : 'them')),
                  ),
              ],
        ),
      ),
    ];
  }
}
