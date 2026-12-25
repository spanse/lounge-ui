// A playlist's own page: what is in it, in its order, and changing that.
// What is in one playlist, and what was done to it here. App keeps it while a title that was opened from it is showing.
class Queue {
  constructor(list, userId) {
    this.list = list;
    this.userId = userId;
    this.items = [];
    this.can = false; // whether this account may change it
    this.editing = false;
    this.chosen = null; // the row that the buttons for changing are about
    this.shown = PAGE;
    this.work = Promise.resolve();
  }
  async read() {
    const [items, may] = await Promise.all([
      playlistItems(this.userId, this.list.id),
      // Someone it was not shared with is not found, which is an answer too.
      get('Playlists/' + this.list.id + '/Users/' + this.userId).catch(() => ({})),
    ]);
    // The same film can be in it twice, so its id is not enough to tell two rows apart.
    const seen = new Map();
    this.items = items.map((i) => {
      const n = seen.get(i.Id) || 0;
      seen.set(i.Id, n + 1);
      return { ...i, key: i.Id + '-' + n };
    });
    this.can = !!may.CanEdit;
    this.chosen = null;
  }
  // Removed rows stay where they are until the page is left, so that they can be put back.
  live() {
    return this.items.filter((i) => !i.removed);
  }
  count() {
    return this.live().length;
  }
  ticks() {
    return this.live().reduce((n, i) => n + (i.RunTimeTicks || 0), 0);
  }
  spots(id) {
    return this.live().reduce((all, i, n) => (i.Id === id ? all.concat(n) : all), []);
  }
  // Where a row would go: one up or down, or to either end. Rows that were removed are passed over. -1: nowhere.
  goal(item, way) {
    const all = this.items,
      at = all.indexOf(item),
      open = all.map((i, n) => (i.removed || n === at ? -1 : n)).filter((n) => n >= 0),
      before = open.filter((n) => n < at),
      after = open.filter((n) => n > at);
    if (item.removed) return -1;
    const to = { first: before[0], up: before[before.length - 1], down: after[0], last: after[after.length - 1] }[way];
    return to === undefined ? -1 : to;
  }
  move(item, way) {
    const to = this.goal(item, way);
    if (to < 0) return null;
    return this.change(item, () => {
      this.items.splice(this.items.indexOf(item), 1);
      this.items.splice(to, 0, item);
    });
  }
  remove(item, removed) {
    return this.change(item, () => (item.removed = removed));
  }
  // Changes it here at once, and then on the server, one change after the other.
  change(item, act) {
    const id = item.Id,
      path = 'Playlists/' + this.list.id + '/Items',
      before = this.spots(id).length;
    act();
    const spots = this.spots(id);
    const done = this.work.then(async () => {
      if (before === 1 && spots.length === 1) {
        await send('POST', path + '/' + item.PlaylistItemId + '/Move/' + spots[0]);
        return;
      }
      // Jellyfin cannot tell two copies of a film apart, and takes both out. What should stay is then put in again.
      if (before) await send('DELETE', path, { entryIds: item.PlaylistItemId });
      for (const position of spots) await send('POST', path, { ids: id, userId: this.userId, position });
    });
    this.work = done.catch(() => {});
    return done;
  }
}

class Playlist extends Component {
  constructor() {
    super();
    this.state = { asking: null, name: '' };
    this.rows = createRef();
  }
  componentDidUpdate(prev) {
    // Something in it was played, or the library changed. While it is being changed here, it stays as it is.
    if (prev.stamp !== this.props.stamp && !this.props.queue.editing) this.again();
  }
  componentWillUnmount() {
    this.gone = true;
    if (this.props.queue.editing) this.props.onEdited();
  }
  async again() {
    const { queue, onLost } = this.props;
    try {
      await queue.work;
      await queue.read();
      if (!this.gone) this.forceUpdate();
    } catch (e) {
      if (!this.gone) onLost(e);
    }
  }
  row(key) {
    return this.rows.current && this.rows.current.querySelector('[data-key="' + key + '"]');
  }
  edit(editing) {
    const { queue, onEdited } = this.props;
    queue.editing = editing;
    if (!editing) {
      queue.items = queue.live();
      queue.chosen = null;
      onEdited();
    }
    this.forceUpdate();
  }
  choose(item) {
    this.props.queue.chosen = item.key;
    this.forceUpdate();
  }
  async act(item, work) {
    const { queue, onChange, onError, pane } = this.props,
      was = new Map(),
      box = pane.current;
    this.rows.current.querySelectorAll('[data-key]').forEach((el) => was.set(el, el.getBoundingClientRect().top));
    const done = work();
    if (!done) return;
    queue.shown = Math.max(queue.shown, queue.items.indexOf(item) + 20);
    onChange();
    this.setState({}, () => {
      const el = this.row(item.key);
      if (!el || !box) return;
      const room = box.getBoundingClientRect(),
        r = el.getBoundingClientRect();
      // The row that is moved stays in sight, with one more beyond it.
      if (r.top < room.top + r.height) box.scrollTop += r.top - room.top - r.height - 20;
      else if (r.bottom > room.bottom - r.height) box.scrollTop += r.bottom - room.bottom + r.height + 20;
      if (calm) return;
      was.forEach((top, one) => {
        const now = one.getBoundingClientRect().top,
          by = top - now;
        if (by && now < room.bottom && now > room.top - r.height)
          one.animate([{ transform: 'translateY(' + Math.max(-600, Math.min(600, by)) + 'px)' }, { transform: 'none' }], {
            duration: 240,
            easing: 'cubic-bezier(.3,.85,.25,1)',
          });
      });
    });
    try {
      await done;
    } catch (e) {
      onError('Could not save that change. The playlist is shown as it is on the server.', e);
      await this.again();
      if (!this.gone) onChange();
    }
  }
  picture(i) {
    if (i.MediaType === 'Audio') return songPicture(i, 160);
    const { titles } = this.props,
      t = titles.get(i.Id),
      size = { fillWidth: 320, fillHeight: 180 };
    if (t && t.backdrop) return image(t.id, 'Backdrop/0', t.backdrop, size);
    const tag = i.ImageTags && i.ImageTags.Primary;
    return tag ? image(i.Id, 'Primary', tag, size) : null;
  }
  item(i, place) {
    const { queue, titles, onPlay, onOpen, onAlbum } = this.props,
      u = i.UserData || {},
      at = u.PlaybackPositionTicks || 0,
      pic = this.picture(i),
      owner = titles.get(i.SeriesId || i.Id),
      song = i.MediaType === 'Audio',
      name = song
        ? joined([singers(i), i.Album])
        : i.Type === 'Episode'
          ? joined([i.SeriesName, epCode(i)])
          : joined([i.Type === 'Movie' && 'Film', i.ProductionYear]),
      lasts =
        at && i.RunTimeTicks
          ? length(i.RunTimeTicks - at) + ' left'
          : song
            ? time(i.RunTimeTicks)
            : u.Played
              ? 'Watched'
              : length(i.RunTimeTicks);
    const said = [
      h('span', { key: 'n', class: 'l-place' }, i.removed ? '\u2013' : place),
      h(
        'span',
        { key: 'p', class: 'l-pic' + (song ? ' l-disc' : '') },
        pic ? h(Pic, { src: pic, lazy: true }) : icon(song ? 'note' : i.Type === 'Episode' ? 'series' : 'film', 28),
        at > 0 && i.RunTimeTicks && h('span', { class: 'track' }, h('i', { style: { width: (at / i.RunTimeTicks) * 100 + '%' } })),
      ),
      h(
        'span',
        { key: 'w', class: 'l-item-words' },
        h('span', { class: 't' }, i.Name),
        h('span', { class: 's' }, name),
        h('span', { class: 's' }, i.removed ? 'Removed' : lasts),
      ),
    ];
    if (queue.editing) {
      const on = queue.chosen === i.key;
      return h(
        'button',
        {
          key: i.key + 'e',
          'data-key': i.key,
          class: 'l-item l-pick hv' + (on ? ' on' : '') + (i.removed ? ' l-removed' : ''),
          'aria-pressed': String(on),
          onClick: () => this.choose(i),
        },
        said,
      );
    }
    return h(
      'div',
      { key: i.key, 'data-key': i.key, class: 'l-item' },
      said,
      h(
        'span',
        { key: 'b', class: 'l-item-acts' },
        h(
          'button',
          {
            class: 'second hv',
            'aria-label': (at ? 'Resume ' : 'Play ') + i.Name + ', and what follows it',
            title: 'Play this, and what follows it',
            onClick: () => onPlay(queue.items.indexOf(i), i.Name),
          },
          icon('play', 18),
          h('span', null, at ? 'Resume' : 'Play'),
        ),
        h(
          'button',
          {
            class: 'second hv',
            'aria-label': song ? 'Open the album ' + (i.Album || '') : 'Open ' + (i.SeriesName || i.Name),
            disabled: song ? !i.AlbumId : !owner,
            onClick: () => (song ? onAlbum(i.AlbumId) : onOpen(owner.id)),
          },
          song ? 'Album' : 'Open',
        ),
      ),
    );
  }
  // What is done to the row that is chosen. These stay in one place, so that they can be pressed again and again.
  tools() {
    const { queue } = this.props,
      item = queue.items.find((i) => i.key === queue.chosen),
      tool = (text, way, pic) =>
        h(
          'button',
          {
            key: way,
            class: 'second hv',
            disabled: !item || queue.goal(item, way) < 0,
            onClick: () => this.act(item, () => queue.move(item, way)),
          },
          pic && icon(pic, 18),
          h('span', null, text),
        );
    return h(
      'div',
      { class: 'l-tools', role: 'group', 'aria-label': item ? 'Change ' + item.Name : 'Choose something in the playlist first' },
      tool('First', 'first'),
      tool('Up', 'up', 'up'),
      tool('Down', 'down', 'down'),
      tool('Last', 'last'),
      h(
        'button',
        {
          key: 'remove',
          class: 'second hv l-take',
          disabled: !item,
          onClick: () => this.act(item, () => queue.remove(item, !item.removed)),
        },
        item && item.removed ? 'Put back' : 'Remove',
      ),
    );
  }
  more() {
    const { queue, onRename, onDelete } = this.props,
      { asking, name } = this.state,
      back = h('button', { key: 'b', class: 'hv up', onClick: () => this.setState({ asking: null }) }, 'Back');
    return h(
      Menu,
      { name: 'More for this playlist', cls: 'round', label: icon('more'), onOpen: () => this.setState({ asking: null }) },
      (shut) => {
        if (asking === 'name')
          return [
            back,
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
                  'aria-label': 'Name of the playlist',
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
            h('p', { key: 'q' }, 'Delete the playlist "' + queue.list.t + '"? What is in it stays in your library.'),
            h('button', { key: 'k', class: 'hv', onClick: () => this.setState({ asking: null }) }, 'Keep it'),
            h(
              'button',
              {
                key: 'd',
                class: 'hv bad',
                onClick: () => {
                  shut();
                  onDelete();
                },
              },
              'Delete the playlist',
            ),
          ];
        return [
          h('button', { key: 'r', class: 'hv', onClick: () => this.setState({ asking: 'name', name: queue.list.t }) }, 'Rename'),
          h('button', { key: 'x', class: 'hv bad', onClick: () => this.setState({ asking: 'delete' }) }, 'Delete'),
        ];
      },
    );
  }
  render({ queue, ultra, pane, onPlay, onShuffle }) {
    const { editing, can } = queue,
      changing = editing && can && !ultra,
      n = queue.count(),
      last = queue.items.slice(0, queue.shown);
    let place = 0;
    return h(
      'div',
      { class: 'l-playlist' + (changing ? ' l-changing' : '') },
      h(
        'div',
        { class: 'l-playlist-top' },
        h(
          'div',
          { class: 'acts' },
          h('button', { class: 'play', disabled: !n, onClick: () => onPlay(0) }, icon('play'), h('span', null, 'Play all')),
          can &&
            !ultra &&
            h(
              'button',
              {
                class: 'second hv l-edit' + (changing ? ' on' : ''),
                'aria-pressed': String(changing),
                onClick: () => this.edit(!changing),
              },
              changing ? 'Done' : 'Edit',
            ),
          !changing &&
            !ultra &&
            h(
              'button',
              { key: 's', class: 'second hv l-mix', disabled: n < 2, onClick: onShuffle },
              icon('shuffle', 20),
              h('span', null, 'Shuffle'),
            ),
          changing && this.tools(),
          changing && this.more(),
        ),
        h(
          'p',
          { class: 'l-total' },
          changing
            ? queue.chosen
              ? 'Changes are saved at once'
              : 'Choose what to move or remove'
            : length(queue.ticks()) && length(queue.ticks()) + ' in all',
        ),
      ),
      h(
        'div',
        {
          class: 'scroll',
          ref: pane,
          onScroll: (e) => {
            const b = e.currentTarget;
            if (b.scrollTop + b.clientHeight * 3 > b.scrollHeight && queue.shown < queue.items.length) {
              queue.shown += PAGE / 3;
              this.forceUpdate();
            }
          },
        },
        queue.items.length
          ? h(
              'div',
              { class: 'l-items', ref: this.rows },
              last.map((i) => this.item(i, i.removed ? 0 : ++place)),
            )
          : h('p', { class: 'l-nothing' }, 'Nothing in it yet. Open a title, or some music, and choose Add to playlist.'),
      ),
    );
  }
}
