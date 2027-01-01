// All of a season at once. On the page of a series: choosing the one that is shown, and marking any of them as watched.
// How far it has got, for the list of seasons.
const reached = ({ UserData: u, LocationType }) => {
  if (!u || u.UnplayedItemCount === undefined || LocationType === 'Virtual') return '';
  if (u.Played) return 'Watched';
  return u.PlayedPercentage ? u.UnplayedItemCount + ' left' : plural(u.UnplayedItemCount, 'episode');
};
// The same, when every episode of it is marked at once.
const marked = (u, played, n) => ({ ...u, Played: played, PlayedPercentage: played ? 100 : 0, UnplayedItemCount: played ? 0 : n });
// Whether marking an episode takes something away: that it was watched, when, or where it was stopped.
const begun = (u) => !!(u.Played || u.PlaybackPositionTicks || u.PlayCount || u.LastPlayedDate);
// Gives an episode back what it had. Only marking it as not watched takes the date with it.
const restore = async (userId, { id, u }) => {
  const { Played, PlaybackPositionTicks, PlayCount, LastPlayedDate } = u;
  if (!LastPlayedDate) await api().markUnplayed(userId, id);
  if (begun(u))
    await send('POST', 'UserItems/' + id + '/UserData', { userId }, { Played, PlaybackPositionTicks, PlayCount, LastPlayedDate });
};
// Does something with everything in a list, a few at a time, so that the page can still ask for something else. After one has
// failed, no more are begun.
const fewAtOnce = async (list, act) => {
  const todo = list.slice(),
    work = async () => {
      while (todo.length) await act(todo.shift());
    },
    ends = await Promise.allSettled([1, 2, 3, 4].map(() => work().catch((e) => ((todo.length = 0), Promise.reject(e))))),
    failed = ends.find((end) => end.status === 'rejected');
  if (failed) throw failed.reason;
};

// The list of seasons, with a tick beside each for every episode in it. It stays open, so that several can be marked in a row.
const Seasons = ({ seasons, season, was, basic, onPick, onMark, onPutBack }) => {
  // Pressed again, it puts back what was there. was: how the episodes were before that was done here.
  const tick = (x) => {
    const on = !!(x.UserData || {}).Played,
      past = was[x.Id];
    return h(
      'button',
      {
        class: 'tick' + (on ? ' on' : ''),
        'aria-pressed': String(on),
        'aria-label': (past ? 'Put back as it was: ' : on ? 'Mark as not watched: ' : 'Mark as watched: ') + x.Name,
        title: past ? 'Put back as it was' : on ? 'Watched' : 'Mark as watched',
        onClick: () => (past ? onPutBack(x) : onMark(x, !on)),
      },
      icon('check', 18),
    );
  };
  return h(
    'div',
    { class: 'l-season' },
    h(Field, {
      name: 'Season',
      pic: 'series',
      strong: true,
      value: season,
      options: seasons.map((x) => ({
        v: x.Id,
        t: x.Name,
        ...(basic ? {} : { about: reached(x), beside: x.LocationType !== 'Virtual' && tick(x) }),
      })),
      onPick,
    }),
  );
};
