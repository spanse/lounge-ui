// What the page of a playlist asks of the rest, and what can be done with a whole playlist or collection.
extend(
  App,
  class {
    playlist(s) {
      const { queue } = this,
        { userId } = this.props;
      return h(Playlist, {
        key: 'playlist' + queue.list.id,
        queue,
        titles: s.data.titles,
        stamp: s.stamp,
        basic: s.mode === 'basic',
        advanced: s.mode === 'advanced',
        brief: s.phone || s.wide <= 1160,
        pane: this.pane,
        onError: (m, e) => this.say(m, e),
        onOpen: (id) => this.setState({ sel: id, open: id }),
        // n: the row to start with. What follows it is played after it.
        onAlbum: (id) => this.goMusic({ k: 'album', id }),
        onPlay: (n, name) =>
          queue.list.music
            ? queue.work.then(() => music.start(queue.live(), queue.live().indexOf(queue.items[n])))
            : this.start(async () => {
                // In case it was changed elsewhere since, or here just now.
                await queue.work;
                return playFrom(queue.live(), n);
              }, name || queue.list.t),
        onShuffle: () =>
          queue.list.music
            ? queue.work.then(() => music.start(queue.live(), 0, true))
            : this.start(async () => {
                await queue.work;
                const { id } = playFrom(mixed(queue.live()), 0);
                return { id, at: 0 };
              }, queue.list.t),
        onChange: () => {
          this.counts(queue);
          this.touch();
        },
        onEdited: () => {
          const { data } = this.state,
            list = data.playlists.get(queue.list.id);
          this.setState((x) =>
            x.only && x.only.set === queue.list ? { only: { ...x.only, ids: titlesIn(queue.items, data.titles) } } : null,
          );
          if (list)
            queue.work
              .then(() => loadPlaylist(userId, data, list))
              .then(
                () => this.touch(),
                (e) => console.warn('Lounge could not read the pictures of that playlist.', e),
              );
        },
        ...this.changes(queue.list, queue),
        onShare: async (open) => {
          const was = queue.open;
          queue.open = open;
          this.touch();
          try {
            await send('POST', 'Playlists/' + queue.list.id, null, { IsPublic: open });
          } catch (e) {
            queue.open = was;
            this.touch();
            this.say('Could not save that change.', e);
          }
        },
        onLost: (e) => {
          this.leaveList(queue.list);
          this.say('Could not read that playlist again.', e);
        },
      });
    }
    // The collection that is open, if this account can change it here.
    editable(s) {
      const set = s.mode === 'advanced' && !s.q.trim() && !this.inPlaylist(s) && s.only && s.only.set;
      return set && (s.admin || s.curate) ? set : null;
    }
    // Edit has a row of its own under the name of the collection, where it is on the page of a playlist. The bar above it is only
    // about how the list looks.
    setRow(s) {
      const set = this.editable(s),
        { admin, curate } = s;
      return (
        set &&
        h(
          'div',
          // It leaves as soon as something else is chosen, like the name above it.
          { class: 'l-set' + (this.editable(this.chosen()) ? '' : ' l-away'), key: 'set' },
          h(Menu, { name: 'Edit this collection', label: 'Edit', tall: true }, (shut) =>
            h(ListActions, { one: set, may: { rename: admin, remove: curate }, shut, ...this.changes(set) }),
          ),
        )
      );
    }
    // Whether there is a row between the bar and the list: that one, or what a search found on a phone.
    topped() {
      const s = bare(this.state);
      return (s.phone && this.shared()) || !!this.editable(s);
    }
    // Renaming and deleting. queue: what is being saved in it, if it is a playlist that is open.
    changes(list, queue) {
      const { userId } = this.props,
        path = (list.playlist ? 'Playlists/' : 'Items/') + list.id;
      return {
        onRename: async (name) => {
          try {
            // Of a collection the server wants to hear everything again, and forgets what is left out.
            await send('POST', path, null, list.playlist ? { Name: name } : { ...(await get(path, { userId })), Name: name });
            list.t = name;
            this.setState((x) => (x.only && x.only.set === list ? { only: { ...x.only, name } } : null));
            this.refresh();
          } catch (e) {
            this.say('Could not rename it.', e);
          }
        },
        onDelete: async () => {
          try {
            if (queue) await queue.work;
            await send('DELETE', 'Items/' + list.id);
            this.drop(list.id);
            this.leaveList(list);
            this.say(list.t + ' was deleted.');
          } catch (e) {
            this.say('Could not delete it.', e);
          }
        },
      };
    }
    // The menu and the cards count along with what is changed.
    counts(queue) {
      const list = this.state.data.playlists.get(queue.list.id);
      if (!list) return;
      list.count = queue.count();
      list.ticks = queue.ticks();
    }
    leaveList({ id, playlist }) {
      const { only, data } = this.state;
      if (!only || !only.set || only.set.id !== id) return;
      // The last one takes its place in the menu with it.
      if ((playlist ? data.playlists : data.sets).size) this.leave();
      else this.filter({ kind: 'all' });
    }
  },
);
// The same, in a random order.
function mixed(list) {
  const all = list.slice();
  for (let i = all.length - 1; i > 0; i--) {
    const n = Math.floor(Math.random() * (i + 1));
    [all[i], all[n]] = [all[n], all[i]];
  }
  return all;
}
