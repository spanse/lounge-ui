// Who can see a playlist. others: how many it is shared with by name.
const seenBy = ({ open, others }) => (open ? 'Everyone' : others ? 'You and ' + plural(others, 'other') : 'Only you');

// What can be done with a whole collection or playlist: in the menu behind its three dots, or among the options on a phone.
class ListActions extends Component {
  constructor() {
    super();
    this.state = { asking: null, name: '' };
  }
  // may: what this account can do with it. open: whether everyone can see it, if this account may change that.
  render({ one, may, open, others, shut, cls = 'hv', onRename, onDelete, onShare }, { asking, name }) {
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
    if (asking === 'who')
      return [
        row('Back', () => this.setState({ asking: null }), 'up'),
        [true, false].map((all) =>
          h(
            'button',
            {
              key: String(all),
              class: cls + (all === open ? ' on' : ''),
              'aria-pressed': String(all === open),
              onClick: all === open ? shut : last(() => onShare(all)),
            },
            all ? 'Everyone on this server' : seenBy({ others }),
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
      open !== undefined && row('Who can see it', () => this.setState({ asking: 'who' })),
      row(
        'Open in Jellyfin',
        last(() => inJellyfin(one.id)),
      ),
      may.remove && row('Delete', () => this.setState({ asking: 'delete' }), 'bad'),
    ];
  }
}
