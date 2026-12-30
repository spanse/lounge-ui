// All of a season at once. On the page of a series: choosing the one that is shown, and what can be done with it.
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

class Seasons extends Component {
  constructor() {
    super();
    this.state = { level: null };
  }
  // What is done to every episode in it. was: how they were before that was last done here.
  marks(season, was, act) {
    const { onMark, onPutBack } = this.props,
      u = season.UserData || {},
      row = (text, does) => h('button', { key: text, class: 'hv', onClick: act(does) }, text);
    return [
      !u.Played && row('Mark as watched', () => onMark(season, true)),
      (u.Played || u.PlayedPercentage > 0) && row('Mark as not watched', () => onMark(season, false)),
      was && was.lost && row('Put back as it was', () => onPutBack(season)),
    ];
  }
  more(season) {
    const { t, eps, was, userId, downloads, onShuffle, onLists, say, onError } = this.props,
      { level } = this.state,
      here = (eps || []).filter((e) => e.LocationType !== 'Virtual'),
      row = (text, act, off) => h('button', { key: text, class: 'hv', disabled: off, onClick: act }, text);
    return h(
      Menu,
      { key: 'more', name: 'More for this season', cls: 'round', label: icon('more'), onOpen: () => this.setState({ level: null }) },
      (shut) => {
        const last = (act) => () => {
            shut();
            act();
          },
          back = h('button', { key: 'b', class: 'hv up', onClick: () => this.setState({ level: null }) }, 'Back');
        if (level === 'playlist')
          return [
            back,
            h(AddTo, {
              key: 'to',
              what: 'playlist',
              t: { id: here.map((e) => e.Id).join() },
              userId,
              onError,
              onDone: (text) => {
                shut();
                say(text);
                onLists();
              },
            }),
          ];
        if (level === 'saving') return [back, h(Downloads, { key: 'files', t, season: season.Id, userId, onError, onDone: shut })];
        // What needs its episodes is dimmed while there are none, as they may still be on their way.
        return [
          this.marks(season, was[season.Id], last),
          row(
            'Shuffle',
            last(() => onShuffle(season)),
            here.length < 2,
          ),
          row('Add to playlist', () => this.setState({ level: 'playlist' }), !here.length),
          downloads && row('Download', () => this.setState({ level: 'saving' }), !here.length),
          row(
            'Open in Jellyfin',
            last(() => inJellyfin(season.Id)),
          ),
        ];
      },
    );
  }
  // The other version: a tick beside every season in the list. Pressed again, it puts back what was there.
  tick(season) {
    const { was, onMark, onPutBack } = this.props,
      on = !!(season.UserData || {}).Played,
      name = (on ? 'Mark as not watched: ' : 'Mark as watched: ') + season.Name;
    return h(
      'button',
      {
        class: 'tick' + (on ? ' on' : ''),
        'aria-pressed': String(on),
        'aria-label': name,
        title: on ? 'Watched' : 'Mark as watched',
        onClick: () => (was[season.Id] ? onPutBack(season) : onMark(season, !on)),
      },
      icon('check', 18),
    );
  }
  render({ seasons, season, ultra, onPick }) {
    const ticks = !ultra && trial.of('season') === 'ticks',
      now = seasons.find((x) => x.Id === season);
    return h(
      'div',
      { class: 'l-season' },
      h(Field, {
        name: 'Season',
        pic: 'series',
        strong: true,
        value: season,
        options: seasons.map((x) => ({ v: x.Id, t: x.Name, about: !ultra && reached(x), beside: ticks && this.tick(x) })),
        onPick,
      }),
      !ultra && !ticks && now && this.more(now),
    );
  }
}
