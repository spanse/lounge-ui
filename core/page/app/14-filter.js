// The filter: what the library can be narrowed to, besides its own libraries and genres. How it is shown is in 16-app-filter.js.
// of: which choice of that group a title belongs to, if any. all: its choices, when they are always the same ones. one: only one
// of them at a time.
const FILTERS = {
  seen: {
    name: 'Show only',
    one: true,
    all: ['Unwatched', 'Watched'],
    of: (t) => ((t.eps ? !t.eps.left : t.watched) ? 'Watched' : 'Unwatched'),
  },
  quality: { name: 'Picture', all: QUALITIES, of: (t) => t.quality },
  decade: { name: 'Decade', of: (t) => (!t.y ? null : t.y < 1950 ? 'Older' : t.y - (t.y % 10) + 's') },
  age: { name: 'Age rating', of: (t) => t.cert },
};
const SIEVE = Object.keys(FILTERS); // the groups, in their order

// Whether the filter lets a title through: with several choices of one group, any of them will do. but: a group to pass over.
const passes = (t, filters, but) => SIEVE.every((k) => k === but || !filters[k] || filters[k].includes(FILTERS[k].of(t)));

// Every choice of a group that is in the library, whatever is listed now, so that none comes or goes while others are tried.
// ages: how old one has to be for each age rating, if the server knows.
function choicesIn(k, titles, ages) {
  const { all, of } = FILTERS[k];
  if (all) return all;
  const found = Array.from(new Set(titles.map(of).filter(Boolean))).sort(order.compare);
  if (k === 'decade')
    return found
      .filter((v) => v !== 'Older')
      .reverse()
      .concat(found.filter((v) => v === 'Older'));
  const old = (name) => (name in ages ? ages[name] : /\d/.test(name) ? +/\d+/.exec(name)[0] : 99);
  return found.sort((a, b) => old(a) - old(b));
}
