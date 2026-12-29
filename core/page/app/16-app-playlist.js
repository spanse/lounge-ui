// What the page of a playlist asks of the rest.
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
        ultra: s.ultra,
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
        onRename: async (name) => {
          try {
            await send('POST', 'Playlists/' + queue.list.id, null, { Name: name });
            queue.list.t = name;
            this.setState((x) => (x.only && x.only.set === queue.list ? { only: { ...x.only, name } } : null));
            this.refresh();
          } catch (e) {
            this.say('Could not rename it.', e);
          }
        },
        onDelete: async () => {
          const { id, t } = queue.list;
          try {
            await queue.work;
            await send('DELETE', 'Items/' + id);
            this.state.data.playlists.delete(id);
            this.touch();
            this.leavePlaylist(id);
            this.say(t + ' was deleted.');
          } catch (e) {
            this.say('Could not delete it.', e);
          }
        },
        onLost: (e) => {
          this.leavePlaylist(queue.list.id);
          this.say('Could not read that playlist again.', e);
        },
      });
    }
    listActions(one, shut, cls) {
      return h(ListActions, { one, may: {}, shut, cls });
    }
    // The menu and the cards count along with what is changed.
    counts(queue) {
      const list = this.state.data.playlists.get(queue.list.id);
      if (!list) return;
      list.count = queue.count();
      list.ticks = queue.ticks();
    }
    leavePlaylist(id) {
      const { only, data } = this.state;
      if (!only || !only.set || only.set.id !== id) return;
      // The last one takes its place in the menu with it.
      if (data.playlists.size) this.leave();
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
