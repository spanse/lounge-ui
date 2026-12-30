// Watching together: everyone in a group sees the same at the same moment, each on a device of their own. Jellyfin's own player
// keeps them together, and follows what the server tells the group. Lounge only opens, joins and leaves groups.
const together = {
  group: null, // the one that this device is in: its id, its name and who is in it
  say() {
    if (app) app.setState((s) => ({ near: (s.near || 0) + 1 }));
  },
  // What the server tells about the group. It tells this to whoever is in it.
  hear({ Data: { Type, Data } = {} } = {}) {
    const { group } = together;
    if (Type === 'GroupJoined') together.group = { id: Data.GroupId, name: Data.GroupName, people: Data.Participants.slice() };
    else if (Type === 'GroupLeft' || Type === 'NotInGroup') together.group = null;
    else if (Type === 'UserJoined' && group) group.people.push(Data);
    else if (Type === 'UserLeft' && group) {
      const at = group.people.indexOf(Data);
      if (at >= 0) group.people.splice(at, 1);
    } else return;
    together.say();
  },
  // Without a line to the server, it takes this device out of the group.
  lost() {
    if (!together.group) return;
    together.group = null;
    together.say();
  },
  list: () => get('SyncPlay/List'),
  open: (name) => send('POST', 'SyncPlay/New', null, { GroupName: name }),
  join: (id) => send('POST', 'SyncPlay/Join', null, { GroupId: id }),
  leave: () => send('POST', 'SyncPlay/Leave'),
  // What the button says.
  said: () => (together.group ? plural(together.group.people.length, 'person').replace('persons', 'people') : 'Together'),
};

// may: whether this account can open groups, or only join them.
class Groups extends Component {
  constructor() {
    super();
    this.state = { list: null };
  }
  componentDidMount() {
    this.read();
    this.timer = setInterval(() => this.read(), 3000);
  }
  componentWillUnmount() {
    this.gone = true;
    clearInterval(this.timer);
  }
  async read() {
    if (together.group) return;
    try {
      const list = await together.list();
      if (!this.gone) this.setState((s) => ({ list: inPlace(s.list, list, 'GroupId') }));
    } catch (e) {
      console.warn('Lounge could not ask for groups.', e);
      if (!this.gone) this.setState((s) => ({ list: s.list || [] }));
    }
  }
  async act(work, done, failed) {
    const { shut, say } = this.props;
    shut();
    try {
      await work();
      if (done) say(done);
    } catch (e) {
      say(failed, e);
    }
  }
  join(g) {
    remote.choose(null);
    this.act(() => together.join(g.GroupId), 'You are in ' + g.GroupName + '.', 'Could not join that group.');
  }
  open() {
    remote.choose(null);
    this.act(
      async () => together.open((await api().getCurrentUser()).Name + '\u2019s group'),
      'Your group is open. Others can join it under Together.',
      'Could not open a group.',
    );
  }
  render({ may, brief }, { list }) {
    const { group } = together;
    if (group)
      return [
        h('p', { key: 'n' }, h('b', null, group.name), h('br'), spoken(group.people)),
        h('p', { key: 'p' }, 'What anyone in the group plays starts for everyone, and so do pauses and jumps.'),
        h(
          'button',
          { key: 'l', class: 'hv', onClick: () => this.act(together.leave, 'You left ' + group.name + '.', 'Could not leave the group.') },
          'Leave the group',
        ),
      ];
    const canOpen = may !== 'JoinGroups';
    return [
      !brief && h('p', { key: 'p' }, 'Everyone in a group sees the same at the same moment, each on a device of their own.'),
      list
        ? list.map((g) =>
            h(
              'button',
              { key: g.GroupId, class: 'hv l-place-to', disabled: g.left, onClick: () => this.join(g) },
              icon('together', 26),
              h('span', null, h('b', null, 'Join ' + g.GroupName), h('span', null, g.left ? 'No longer open' : spoken(g.Participants))),
            ),
          )
        : h('p', { key: 'g', class: 'l-place-to' }, pulse('text', 0)),
      list && free(1 - list.length, 'No group is open now.'),
      canOpen && h('button', { key: 'o', class: 'hv', onClick: () => this.open() }, 'Open a group'),
    ];
  }
}
