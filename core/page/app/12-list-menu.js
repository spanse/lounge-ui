// Who a playlist is shared with. open: whether everyone can see it. others: how many it was given to by name, which only other apps can do.
const sharedWith = ({ open, others }) => (open ? 'Shared with everyone' : others ? 'Shared with ' + plural(others, 'other') : 'Private');

// What can be done with a whole collection or playlist, in a menu of its own: its name, who it is shared with, and deleting it.
class ListActions extends Component {
  constructor({ one }) {
    super();
    this.state = { name: one.t, sure: false };
  }
  // may: what this account can do with it. open: whether everyone can see it, if this account may change that here.
  render({ one, may, open, others, shut, onRename, onDelete, onShare }, { name, sure }) {
    const what = one.playlist ? 'playlist' : 'collection',
      now = name.trim(),
      row = (text, act, more = '') => h('button', { key: text, class: 'hv ' + more, onClick: act }, text),
      last = (act) => () => {
        shut();
        act();
      },
      share = (all, text, who) =>
        h(
          'button',
          {
            key: text,
            class: 'hv l-said' + (all === open ? ' on' : ''),
            'aria-pressed': String(all === open),
            onClick: () => all !== open && onShare(all),
          },
          h('span', null, text),
          h('span', { class: 'n' }, who),
        );
    return [
      may.rename &&
        h(
          'div',
          { key: 'name', class: 'adder' },
          h(
            'form',
            {
              onSubmit: (e) => {
                e.preventDefault();
                if (now && now !== one.t) last(() => onRename(now))();
              },
            },
            h('input', {
              'aria-label': 'Name of the ' + what,
              value: name,
              autocomplete: 'off',
              onInput: (e) => this.setState({ name: e.target.value }),
            }),
            h('button', { class: 'hv', type: 'submit', disabled: !now || now === one.t }, 'Rename'),
          ),
        ),
      open !== undefined && [
        h('h3', { key: 'h' }, 'Sharing'),
        share(false, 'Private', others ? 'You and ' + plural(others, 'other') : 'Only you'),
        share(true, 'Shared', 'Everyone on this server'),
      ],
      may.leave &&
        row(
          'Open in Jellyfin',
          last(() => inJellyfin(one.id)),
        ),
      // Pressed twice by mistake, it takes itself back: Keep it is where it was pressed, and what really deletes is beside that.
      may.remove &&
        h('div', { key: 'end', class: 'l-sure' }, [
          row(sure ? 'Keep it' : 'Delete the ' + what, () => this.setState({ sure: !sure }), sure ? '' : 'bad'),
          sure && h('p', { key: 'q' }, 'Delete "' + one.t + '"? What is in it stays in your library.'),
          sure && row('Delete it', last(onDelete), 'bad'),
        ]),
    ];
  }
}
