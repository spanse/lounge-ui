// What can be done with a whole collection or playlist: in the menu behind its three dots, or among the options on a phone.
class ListActions extends Component {
  constructor() {
    super();
    this.state = { asking: null, name: '' };
  }
  // may: what this account can do with it.
  render({ one, may, shut, cls = 'hv', onRename, onDelete }, { asking, name }) {
    const what = one.playlist ? 'playlist' : 'collection',
      row = (text, act, more) => h('button', { key: text, class: cls + (more ? ' ' + more : ''), onClick: act }, text),
      last = (act) => () => {
        shut();
        act();
      };
    if (asking === 'name')
      return [
        row('Back', () => this.setState({ asking: null }), 'up'),
        h(
          'div',
          { key: 'f', class: 'adder' },
          h(
            'form',
            {
              onSubmit: (e) => {
                e.preventDefault();
                if (!name.trim()) return;
                shut();
                onRename(name.trim());
              },
            },
            h('input', {
              'aria-label': 'Name of the ' + what,
              value: name,
              autocomplete: 'off',
              onInput: (e) => this.setState({ name: e.target.value }),
            }),
            h('button', { class: 'hv', type: 'submit', disabled: !name.trim() }, 'Rename'),
          ),
        ),
      ];
    if (asking === 'delete')
      return [
        h('p', { key: 'q' }, 'Delete the ' + what + ' "' + one.t + '"? What is in it stays in your library.'),
        row('Keep it', () => this.setState({ asking: null })),
        row('Delete the ' + what, last(onDelete), 'bad'),
      ];
    return [
      may.rename && row('Rename', () => this.setState({ asking: 'name', name: one.t })),
      row(
        'Open in Jellyfin',
        last(() => inJellyfin(one.id)),
      ),
      may.remove && row('Delete', () => this.setState({ asking: 'delete' }), 'bad'),
    ];
  }
}
