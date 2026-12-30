// The Curator page. The server finds the problems, 13-curator-words.js says what they are.
// The rows drawn of a list at first, as thousands at once would hold up the page. Fewer where every list is shown.
const MOST = 100;
const FEW = 20;
const LIST = 'group:'; // in front of the name of a whole list, where a finding has its key
const countTitles = (l) => new Set(l.map((f) => f.ItemId || f.Title)).size;
const byTitle = (a, b) => {
  const x = a.Title.toUpperCase(),
    y = b.Title.toUpperCase();
  return x < y ? -1 : x > y ? 1 : 0;
};
// What a search looks through. Seasons are in nearly every finding, so they are left out.
const textOf = (f) =>
  [f.Title, f.Library, f.Detail]
    .concat(
      f.Folders,
      f.Parts.filter((p) => !/^(Seasons?|S) ?\d/.test(p.Label)).map((p) => p.Label + ' ' + p.Text),
    )
    .join('\n')
    .toLowerCase();
// Nothing that was only left in its place because its list was open.
const tidied = ({ data }) => ({
  data: data && { ...data, Findings: data.Findings.filter((f) => !f.Solved) },
  everywhere: false,
  wide: null,
  kept: {},
  named: {},
  whole: {},
});
class Curator extends Component {
  constructor(props) {
    super(props);
    // What was open is kept by the app, so coming back from a title finds the page as it was left.
    // everywhere: a search looks through every list, until one is chosen. wide: the finding that is open. kept: what was hidden
    // or shown again since a list was opened, and stays in its place there. named: what a title was identified as. whole: the
    // lists that are drawn to their end.
    this.state = { kind: null, files: {}, error: null, find: '', ...tidied({ data: null }), ...props.was };
    this.list = createRef();
    this.tabs = createRef();
  }
  componentDidMount() {
    this.settle();
    this.look(true);
  }
  // What scrolls: the list, or on a phone and in a small window everything below the bar.
  box() {
    const l = this.list.current;
    return l && getComputedStyle(l).overflowY === 'visible' ? l.parentElement : l;
  }
  // Back to where it was scrolled to, once its rows are there.
  settle() {
    const { was } = this.props;
    if (was.top && this.state.data) {
      this.box().scrollTop = was.top;
      was.top = 0;
    }
  }
  componentWillUnmount() {
    this.gone = true;
    clearTimeout(this.timer);
    const { data, kind, wide, files, find, all, everywhere, kept, named, whole } = this.state,
      box = this.box();
    Object.assign(this.props.was, { data, kind, wide, files, find, all, everywhere, kept, named, whole, top: box ? box.scrollTop : 0 });
  }

  /* what the server knows */
  async look(open) {
    clearTimeout(this.timer);
    const had = this.state.data;
    try {
      const data = await get('Lounge/Curator', { open: !!open, seen: had ? had.Edition : '' });
      if (this.gone) return;
      this.setState(
        (s) => this.take(data, s),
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
  take(data, s) {
    const was = s.data,
      again = !!was && was.At !== data.At;
    // The server leaves them out when it sent the same ones before.
    if (!data.Findings) data.Findings = was ? was.Findings : [];
    else {
      // Before the page is loaded again after an update, there can be kinds that it does not know.
      data.Findings = data.Findings.filter((f) => LISTS.includes(listOf(f)));
      // Nothing moves while it is looked at, so what is solved stays in its place until another list is opened. After other
      // options were chosen, what is gone was not solved.
      const now = new Set(data.Findings.map((f) => f.Key)),
        left = !was || (again && this.chosen) ? [] : again ? this.listed(s) : was.Findings.filter((f) => f.Solved),
        solved = left.filter((f) => !now.has(f.Key)).map((f) => ({ ...f, Solved: true }));
      if (solved.length) data.Findings = data.Findings.concat(solved).sort(byTitle);
      if (again) this.chosen = false;
    }
    return { data, error: null, files: again ? {} : s.files, kind: s.kind || (data.At ? this.first(data) : null) };
  }
  // Where the page opens: at what is new, or else at the first list that has something in it.
  first(data) {
    const open = data.Findings.filter((f) => !this.away(f, data));
    return open.some(isNew) ? 'new' : (KINDS.find((k) => open.some((f) => f.Kind === k[0])) || KINDS[0])[0];
  }
  away(f, data) {
    return f.Hidden || data.HiddenGroups.includes(listOf(f));
  }
  // Whether a finding has all the words that are searched for.
  fits(find) {
    const words = find.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return (f) => {
      if (words.length && !f.text) f.text = textOf(f);
      return words.every((w) => f.text.includes(w));
    };
  }
  listed({ data, kind, find, everywhere, kept }) {
    const has = this.fits(find);
    return data.Findings.filter((f) => {
      const shown = !f.Hidden || kept[f.Key],
        list = !data.HiddenGroups.includes(listOf(f));
      return (
        has(f) &&
        (everywhere
          ? shown && list
          : kind === 'hidden'
            ? f.Hidden || kept[f.Key]
            : kind === 'new'
              ? isNew(f) && shown && list
              : f.Kind === kind && shown && (list || kept[LIST + listOf(f)]))
      );
    });
  }
  // What was looked for: what the last check says, or the options before the first one.
  wanted() {
    const { data } = this.state,
      names = (l) => (l || []).map((t) => t.Name),
      { Audio, Subtitles, Lines } = (data && data.Settings) || {};
    return data && data.At ? data : { Audio: names(Audio), Subtitles: names(Subtitles), Lines };
  }

  /* what can be done */
  show(kind) {
    // On a phone the kinds are in a row that scrolls.
    this.setState(
      (s) => ({ kind, ...tidied(s) }),
      () => {
        const on = this.tabs.current && this.tabs.current.querySelector('.on');
        if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      },
    );
    if (this.list.current) this.box().scrollTop = 0;
  }
  // A new search looks through every list. One that a list was chosen for stays there.
  search(find) {
    this.setState((s) => ({ find, wide: null, everywhere: !!find.trim() && (s.everywhere || !s.find.trim()) }));
    if (this.tabs.current) this.tabs.current.scrollLeft = 0;
  }
  async do(path, key, said, failed) {
    try {
      await send('POST', 'Lounge/Curator/' + path, key && { key });
      if (said) this.props.say(said);
      this.look();
    } catch (e) {
      this.props.say(failed, e);
    }
  }
  // Hides a finding or a whole list, or brings it back. It stays where it is for now, so the same button can undo it.
  async hide(key, hidden) {
    const list = key.startsWith(LIST) && key.slice(LIST.length);
    const set = (on) =>
      this.setState(({ data, kept }) => ({
        kept: { ...kept, [key]: true },
        data: {
          ...data,
          HiddenGroups: list ? data.HiddenGroups.filter((g) => g !== list).concat(on ? list : []) : data.HiddenGroups,
          Findings: list ? data.Findings : data.Findings.map((f) => (f.Key === key ? { ...f, Hidden: on } : f)),
        },
      }));
    set(hidden);
    try {
      await send('POST', 'Lounge/Curator/Hidden', { key, hidden });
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
  async choose(options) {
    try {
      await send('POST', 'Lounge/Curator/Settings', null, options);
      this.chosen = true;
      this.setState({ options: false });
      this.look();
    } catch (e) {
      this.props.say('Could not save the options.', e);
    }
  }
  used(f, name) {
    this.props.say(f.Title + ' is now ' + name + '.');
    if (this.gone) return;
    this.setState(({ named }) => ({ named: { ...named, [f.Key]: name } }));
    this.look(true);
  }
  // The findings of each list, in the order of the lists.
  sets(l) {
    const sets = new Map(LISTS.map((id) => [id, []]));
    for (const f of l) sets.get(listOf(f)).push(f);
    // The most to gain comes first.
    for (const [id, set] of sets) if (/^duplicates-/.test(id)) set.sort((a, b) => b.Spare - a.Spare);
    return Array.from(sets).filter(([, set]) => set.length);
  }
  // The page as plain text, to paste into a note or a message.
  lines(l) {
    const line = (f) =>
      f.Title +
      ': ' +
      (f.Parts.map((p) => [p.Label, partText(p)].filter(Boolean).join(' ')).join('; ') || f.Detail || plural(f.Count, 'file'));
    return this.sets(l)
      .map(([, set]) => [this.heading(set[0])[0]].concat(set.map(line)).join('\n'))
      .join('\n\n');
  }

  /* what is drawn */
  heading({ Kind, Group }) {
    return KIND.get(Kind)[3][Group].map((text) => worded(text, this.wanted()));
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
      most = this.state.all === f.Key ? Infinity : 100,
      id = listOf(f),
      button = (name, act, title) => h('button', { key: name, class: 'second hv', title, onClick: act }, name);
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
        !f.Solved &&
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
          button('Open title', () =>
            titles.has(f.ItemId) ? onOpen(f.ItemId) : go('#/details?id=' + f.ItemId + '&serverId=' + api().serverId()),
          ),
        !f.Solved && [
          f.ItemId && f.Named && IDENTIFY.test(id) && button('Identify', () => this.setState({ picking: f })),
          f.ItemId && EDIT.test(id) && button('Edit details', () => go('#/metadata?id=' + f.ItemId)),
          f.Fetches &&
            button(
              f.Kind === 'artwork' ? 'Fetch artwork' : 'Fetch details',
              () => this.do('Fetch', f.Key, 'Fetching for ' + f.Title + '.', 'Could not fetch anything.'),
              REPLACED[id] || 'Fills in what is missing.',
            ),
          f.Scans &&
            SCAN.test(id) &&
            button(
              'Scan ' + f.Scans,
              () => this.do('Scan', f.Key, 'Scanning ' + (f.Scans === 'files' ? f.Title : f.Library) + '.', 'Could not start a scan.'),
              'Looks for files that were added, renamed or removed in ' + (f.Scans === 'files' ? f.Title : f.Library) + '.',
            ),
          button(f.Hidden ? 'Unhide' : 'Hide', () => this.hide(f.Key, !f.Hidden)),
        ],
      ),
    );
  }
  // What is missing or affected, readable without opening the row.
  parts(f, on) {
    const most = on ? 60 : 8,
      l = f.Parts;
    return (
      l.length > 0 &&
      h(
        'span',
        { class: 'parts' + (COMPARED.test(listOf(f)) ? ' compared' : '') },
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
      unit = UNITS[listOf(f)] || KIND.get(f.Kind)[2];
    if (missing)
      return h(
        'span',
        { class: 'tally' },
        h('b', null, f.Count.toLocaleString() + ' missing'),
        f.Total > 0 && h('span', null, 'Have ' + f.Have.toLocaleString() + ' of ' + f.Total.toLocaleString()),
        f.Total > 0 && h('span', { class: 'part-of' }, h('i', { style: { width: (100 * f.Have) / Math.max(1, f.Total) + '%' } })),
      );
    // Nothing to count for a single film.
    if (f.Count < 2 && !f.Total && !UNITS[listOf(f)]) return h('span', { class: 'tally' });
    if (f.Kind === 'details' && !f.Total) return h('span', { class: 'tally' });
    return h(
      'span',
      { class: 'tally' },
      h('b', null, plural(f.Count, unit)),
      f.Total > 0 && h('span', null, f.Total === f.Count ? 'All of them' : 'of ' + f.Total.toLocaleString()),
    );
  }
  row(f) {
    const { wide, named, kind, everywhere } = this.state,
      t = this.props.titles.get(f.ItemId),
      on = wide === f.Key,
      over = f.Solved ? 'Solved' : f.Hidden && (kind !== 'hidden' || everywhere) ? 'Hidden' : '',
      chip = (text, title, cls) => h('small', { class: 'unsure' + (cls ? ' ' + cls : ''), title }, text);
    return h(
      'div',
      { key: f.Key, class: 'found' + (on ? ' on' : '') + (over || (kind === 'hidden' && !everywhere && !f.Hidden) ? ' past' : '') },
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
            f.Unsure && chip('Unconfirmed', 'This could be a false alarm.'),
            isNew(f) && (kind !== 'new' || everywhere) && chip('New', 'Found ' + ago(f.Since) + '.', 'new'),
            f.Tried && !over && chip('Nothing found', 'Fetched ' + ago(f.Tried) + ', and it is still missing.'),
            named[f.Key] && chip('Now ' + named[f.Key], 'Check again to see what is left.'),
            over && chip(over, over === 'Solved' ? 'It is gone since the last check.' : 'It is in the Hidden list from now on.'),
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
  // One list for each problem, so its heading says once what every row in it has in common. Where several kinds are together,
  // it also says of which kind it is.
  groups(l, mixed) {
    const { data, whole } = this.state;
    return this.sets(l).map(([id, set]) => {
      const [name, tip] = this.heading(set[0]),
        about = mixed ? kindName(KIND.get(set[0].Kind), this.wanted()) : tip,
        away = data.HiddenGroups.includes(id),
        most = whole[id] ? set.length : mixed ? FEW : MOST;
      return h(
        'section',
        { key: id, class: away ? 'past' : '' },
        h(
          'div',
          { class: 'l-topic' },
          h('h2', null, h('b', null, name), h('span', { class: 'n' }, set.length.toLocaleString()), about && h('small', null, about)),
          !mixed && [
            set.length > 1 &&
              set.some((f) => f.Fetches) &&
              h('button', { key: 'fetch', class: 'second hv', onClick: () => this.setState({ asking: set }) }, 'Fetch all'),
            h(
              'button',
              { key: 'hide', class: 'second hv', onClick: () => this.hide(LIST + id, !away) },
              away ? 'Unhide list' : 'Hide list',
            ),
          ],
        ),
        h(
          'div',
          { class: 'list glass' },
          set.slice(0, most).map((f) => this.row(f)),
        ),
        set.length > most &&
          this.aside('rest', 'These are the first ' + most + ' of ' + set.length.toLocaleString() + '.', 'Show all', () =>
            this.setState({ whole: { ...whole, [id]: true } }),
          ),
      );
    });
  }
  // The lists that were hidden as a whole.
  hiddenLists() {
    const { data, kept } = this.state,
      ids = LISTS.filter((id) => data.HiddenGroups.includes(id) || kept[LIST + id]);
    return (
      ids.length > 0 &&
      h(
        'section',
        { key: 'lists' },
        h('div', { class: 'l-topic' }, h('h2', null, h('b', null, 'Hidden lists'), h('span', { class: 'n' }, ids.length))),
        h(
          'div',
          { class: 'list glass' },
          ids.map((id) => {
            const [Kind, Group] = id.split('-'),
              away = data.HiddenGroups.includes(id),
              n = countTitles(data.Findings.filter((f) => listOf(f) === id));
            return h(
              'div',
              { key: id, class: 'l-unlisted' + (away ? '' : ' past') },
              h(
                'span',
                { class: 'what' },
                h('span', { class: 't' }, this.heading({ Kind, Group })[0], h('small', null, kindName(KIND.get(Kind), this.wanted()))),
              ),
              h('span', { class: 'tally' }, h('b', null, plural(n, 'title'))),
              h('button', { class: 'second hv', onClick: () => this.hide(LIST + id, !away) }, away ? 'Unhide list' : 'Hide list'),
            );
          }),
        ),
      )
    );
  }
  // A remark with something that can be done about it.
  aside(key, text, name, act) {
    return h('p', { key, class: 'skipped' }, text + ' ', h('button', { class: 'link', onClick: act }, name));
  }
  // Such as "214 episodes missing from 23 series".
  sum(l) {
    const { kind, everywhere } = this.state,
      n = l.reduce((s, f) => s + f.Count, 0),
      titles = countTitles(l),
      few = plural(titles, 'title') + '.';
    if (everywhere) return plural(titles, 'title') + ' found.';
    if (kind === 'hidden') return 'Hidden items stay hidden after new checks.';
    if (kind === 'new') return few + ' Found in the last 7 days.';
    const [, , unit, , about] = KIND.get(kind);
    if (/^(episodes|films|specials)$/.test(kind))
      return (
        plural(n, unit) + ' missing from ' + (kind === 'films' ? plural(titles, 'collection') : titles.toLocaleString() + ' series') + '.'
      );
    const spare = l.reduce((s, f) => s + f.Spare, 0);
    if (kind === 'duplicates' && spare > 0) return few + ' Keeping only the largest file of each would free ' + size(spare) + '.';
    return few + (about ? ' ' + about : '');
  }
  status() {
    const { data, error } = this.state;
    if (error) return error;
    if (!data) return '';
    if (data.Running) return data.Step + (data.Total ? ', ' + data.Done.toLocaleString() + ' of ' + data.Total.toLocaleString() : '');
    if (data.Scanning) return 'Waiting for the library scan to finish';
    return data.Error || (data.At ? 'Checked ' + ago(data.At) + (data.Changed ? '. The library has changed since' : '') : '');
  }
  none() {
    const { kind, find, everywhere } = this.state;
    return find.trim()
      ? 'Nothing ' + (everywhere ? '' : 'here ') + 'matches "' + find.trim() + '".'
      : kind === 'hidden'
        ? 'Nothing hidden.'
        : kind === 'new'
          ? 'Nothing new in the last 7 days.'
          : kind === 'upcoming'
            ? 'Nothing announced.'
            : 'No problems found.';
  }
  render({ say }, { data, kind, options, find, everywhere, picking, asking }) {
    const all = data ? data.Findings.filter((f) => !f.Solved) : [],
      wanted = this.wanted(),
      found = all.filter(this.fits(find)),
      open = found.filter((f) => !this.away(f, data)),
      of = (k) => open.filter((f) => f.Kind === k),
      l = data && kind ? this.listed(this.state) : [],
      mixed = everywhere || kind === 'new' || kind === 'hidden',
      waiting = !data || (!data.At && !all.length);
    // Titles this list says nothing about, lists that were hidden, and trouble with the sources it is made from.
    const skipped = mixed
        ? 0
        : countTitles(all.filter((f) => f.Kind === 'unchecked' && SKIPPED[f.Group] && SKIPPED[f.Group].includes(kind))),
      hidden = data && !mixed ? data.HiddenGroups.filter((id) => id.startsWith(kind + '-') && !this.state.kept[LIST + id]).length : 0,
      notes = data && !mixed && /^(episodes|films|specials|upcoming|unchecked)$/.test(kind) ? data.Notes : [],
      lists = kind === 'hidden' && !everywhere && data && !find.trim() && this.hiddenLists();
    const tab = (k, name, n) => {
      const on = k === kind && !everywhere;
      return h(
        'button',
        { key: k, class: 'row hv' + (on ? ' on' : n ? '' : ' none'), 'aria-pressed': String(on), onClick: () => this.show(k) },
        h('span', { class: 't' }, name),
        h('span', { class: 'n' }, n.toLocaleString()),
      );
    };
    return [
      h(
        'header',
        { class: 'bar l-curating', key: 'bar' },
        h('h1', null, 'Curator'),
        h('span', { class: 'n', role: 'status', title: this.status() }, this.status()),
        h(
          'label',
          { class: 'seek glass' },
          icon('search', 18),
          h('input', {
            type: 'search',
            placeholder: 'Find a title or folder',
            'aria-label': 'Find a title or folder in Curator',
            value: find,
            onInput: (e) => this.search(e.target.value),
          }),
        ),
        h(
          'div',
          { class: 'seg glass' },
          h(
            'button',
            { disabled: !l.length, onClick: () => say(copy(this.lines(l)) ? 'List copied.' : 'Could not copy the list.') },
            'Copy list',
          ),
          h(
            'button',
            {
              class: options ? 'on' : '',
              disabled: !data,
              'aria-pressed': String(!!options),
              onClick: () => this.setState({ options: !options }),
            },
            'Options',
          ),
        ),
        h(
          'div',
          { class: 'seg glass' },
          h(
            'button',
            {
              disabled: !data || data.Running || data.Scanning,
              onClick: () => this.do('Check', null, '', 'Could not start the check.'),
            },
            'Check again',
          ),
        ),
      ),
      h(
        'div',
        { class: 'curator', key: 'body' },
        h(
          'div',
          { class: 'kinds glass', ref: this.tabs, role: 'group', 'aria-label': 'Problems' },
          tab('new', 'New', countTitles(open.filter(isNew))),
          KINDS.map((k) => tab(k[0], kindName(k, wanted), countTitles(of(k[0])))),
          tab('hidden', 'Hidden', countTitles(found.filter((f) => f.Hidden)) + (data ? data.HiddenGroups.length : 0)),
        ),
        h(
          'div',
          { class: 'finds', ref: this.list },
          h('p', { key: 'status', class: 'l-status' }, this.status()),
          options &&
            data &&
            h(CuratorOptions, {
              key: 'options',
              now: data.Settings,
              say,
              onSave: (o) => this.choose(o),
              onClose: () => this.setState({ options: false }),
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
                h('p', { key: 'about' }, l.length || lists ? this.sum(l) : ''),
                lists,
                l.length ? this.groups(l, mixed) : !lists && h('p', { key: 'none', class: 'none' }, this.none()),
                find.trim() &&
                  !everywhere &&
                  this.aside('every', 'Only this list was searched.', 'Search all lists', () =>
                    this.setState({ everywhere: true, wide: null }),
                  ),
                skipped > 0 &&
                  this.aside(
                    'skipped',
                    plural(skipped, 'title') + ' could not be checked.',
                    'Show ' + (skipped === 1 ? 'it' : 'them'),
                    () => this.show('unchecked'),
                  ),
                hidden > 0 &&
                  this.aside(
                    'hidden',
                    plural(hidden, 'list') + ' of this kind ' + (hidden === 1 ? 'is' : 'are') + ' hidden.',
                    'Show hidden',
                    () => this.show('hidden'),
                  ),
              ],
        ),
      ),
      picking &&
        h(Identify, {
          key: 'identify',
          f: picking,
          say,
          onUsed: (f, name) => this.used(f, name),
          onClose: () => this.setState({ picking: null }),
        }),
      asking &&
        h(
          Dialog,
          {
            key: 'ask',
            name: 'Fetch ' + (asking[0].Kind === 'artwork' ? 'artwork' : 'details') + ' for ' + plural(asking.length, 'title') + '?',
            asks: true,
            onClose: () => this.setState({ asking: null }),
          },
          h(
            'p',
            null,
            (REPLACED[listOf(asking[0])] || 'Only what is missing is filled in.') +
              ' Jellyfin does this one after the other, which can take a while, and goes on if you leave this page.',
          ),
          h(
            'div',
            { class: 'acts' },
            h(
              'button',
              {
                class: 'play',
                onClick: () => {
                  this.setState({ asking: null });
                  this.do('Fetch', LIST + listOf(asking[0]), '', 'Could not fetch anything.');
                },
              },
              'Fetch',
            ),
            h('button', { class: 'second hv', onClick: () => this.setState({ asking: null }) }, 'Cancel'),
          ),
        ),
    ];
  }
}
