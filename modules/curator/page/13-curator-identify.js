// Looks for the right match for a film or series, the way Jellyfin's own Identify does. Nothing changes until one is used.
const ask = (path, body) =>
  api().ajax({ type: 'POST', url: api().getUrl(path), data: JSON.stringify(body), contentType: 'application/json', dataType: 'json' });
// What to look for: a name, or one title by a link to it or its number on IMDb. Null for a link to the other kind of title.
function sought(text, type) {
  const page = /themoviedb\.org\/(movie|tv)\/(\d+)/i.exec(text),
    imdb = /\btt\d{6,}/.exec(text);
  if (page) return (page[1].toLowerCase() === 'movie') === (type === 'Movie') ? { ProviderIds: { Tmdb: page[2] } } : null;
  return imdb ? { ProviderIds: { Imdb: imdb[0] } } : { Name: text.trim() };
}
class Identify extends Component {
  constructor(props) {
    super(props);
    const { Name, Year } = props.f.Named;
    this.state = { name: Name, year: Year ? String(Year) : '', found: null, picked: null, busy: false, wrong: '' };
  }
  componentDidMount() {
    this.search();
  }
  componentWillUnmount() {
    this.gone = true;
  }
  async search() {
    const { Type } = this.props.f.Named,
      { name, year } = this.state,
      about = sought(name, Type),
      turn = (this.turn = {});
    const look = (more) => ask('Items/RemoteSearch/' + Type, { SearchInfo: { ...about, ...more }, ItemId: this.props.f.ItemId });
    this.setState({ found: null, picked: null, wrong: '' });
    let found = [],
      wrong = '';
    try {
      if (!about) wrong = Type === 'Movie' ? 'That link is to a series.' : 'That link is to a film.';
      else {
        if (/^\d{4}$/.test(year)) found = await look({ Year: Number(year) });
        // The year in a name can be that of a release.
        if (!found.length) found = await look();
        if (!found.length) wrong = 'Nothing found. Try another name, or a link to its page on TMDb or IMDb.';
      }
    } catch (e) {
      console.warn('Lounge could not look for a match.', e);
      wrong = 'Could not look for a match. The server may not reach its sources.';
    }
    if (!this.gone && this.turn === turn) this.setState({ found, wrong });
  }
  async use() {
    const { f, say, onUsed, onClose } = this.props,
      { found, picked } = this.state,
      r = found[picked],
      name = r.Name + (r.ProductionYear ? ' (' + r.ProductionYear + ')' : '');
    this.setState({ busy: true });
    try {
      // Answered once everything about it has been fetched, which takes a while for a long series.
      await send('POST', 'Items/RemoteSearch/Apply/' + f.ItemId, { replaceAllImages: true }, r);
      // Then the name of the file is no longer held against this match.
      send('POST', 'Lounge/Curator/Picked', { id: f.ItemId }).catch((e) => console.warn('Lounge could not keep that choice.', e));
      onUsed(f, name);
      if (!this.gone) onClose();
    } catch (e) {
      say('Could not use that match.', e);
      if (!this.gone) this.setState({ busy: false });
    }
  }
  result(r, n) {
    const on = this.state.picked === n;
    return h(
      'button',
      {
        key: n,
        class: 'match hv' + (on ? ' on' : ''),
        role: 'radio',
        'aria-checked': String(on),
        disabled: this.state.busy,
        onClick: () => this.setState({ picked: n }),
      },
      h(
        'span',
        { class: 'poster' },
        r.ImageUrl &&
          h('img', {
            // The full size is far more than is needed here.
            src: r.ImageUrl.replace('/t/p/original/', '/t/p/w185/'),
            alt: '',
            loading: 'lazy',
            draggable: false,
            onError: (e) => (e.target.style.display = 'none'),
          }),
      ),
      h(
        'span',
        { class: 'what' },
        h('span', { class: 't' }, r.Name, r.ProductionYear && h('small', null, r.ProductionYear)),
        h('span', { class: 'why' }, r.Overview || 'No description.'),
      ),
    );
  }
  render({ f, onClose }, { name, year, found, picked, busy, wrong }) {
    const film = f.Named.Type === 'Movie';
    const field = (key, label, value) =>
      h(
        'label',
        { class: key },
        h('span', null, label),
        h('input', {
          type: 'text',
          value,
          autocomplete: 'off',
          spellcheck: false,
          enterkeyhint: 'search',
          disabled: busy,
          onInput: (e) => this.setState({ [key]: e.target.value }),
        }),
      );
    return h(
      Dialog,
      // On a phone the keyboard would cover what is found.
      { name: 'Identify ' + f.Title, cls: 'identify', first: handheld() ? '.acts .second' : 'input', onClose },
      f.Folders[0] && h('p', { class: 'where' }, f.Folders[0]),
      h(
        'form',
        {
          onSubmit: (e) => {
            e.preventDefault();
            this.search();
          },
        },
        field(
          'name',
          film ? 'Name of the film, or a link to it on TMDb or IMDb' : 'Name of the series, or a link to it on TMDb or IMDb',
          name,
        ),
        field('year', 'Year', year),
        h('button', { class: 'second hv', type: 'submit', disabled: busy || !name.trim() }, 'Search'),
      ),
      h(
        'div',
        { class: 'matches', role: 'radiogroup', 'aria-label': 'Matches', 'aria-busy': String(!found) },
        !found ? several(3, (i) => pulse('line', i)) : wrong ? h('p', { role: 'status' }, wrong) : found.map((r, n) => this.result(r, n)),
      ),
      h('p', { class: 'l-note' }, 'Its details and pictures are replaced by those of the match. The files stay as they are.'),
      h(
        'div',
        { class: 'acts' },
        h(
          'button',
          { class: 'play', disabled: picked === null || busy, onClick: () => this.use() },
          busy ? 'Fetching details' : 'Use this match',
        ),
        h('button', { class: 'second hv', onClick: onClose }, busy ? 'Close' : 'Cancel'),
      ),
    );
  }
}
