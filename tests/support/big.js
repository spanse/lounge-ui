// A library of 2,000 titles, made up in the browser: the demo library is too small to show what is slow.
const FILMS = 1400,
  SERIES = 600,
  EPISODES = 20; // of each series
const GENRES = [
  'Action',
  'Adventure',
  'Animation',
  'Comedy',
  'Crime',
  'Documentary',
  'Drama',
  'Family',
  'Fantasy',
  'Horror',
  'Mystery',
  'Romance',
];
const id = (kind, n) => kind + String(n).padStart(31, '0');
const ABOUT = 'Someone finds something that was lost, and has to decide what to do with it before the others arrive. '.repeat(4);

const title = (kind, n) => {
  const name = `${String.fromCharCode(65 + (n % 26))} title with number ${n}`;
  return {
    Id: id(kind, n),
    Name: name,
    SortName: name.toLowerCase(),
    Type: kind === 'a' ? 'Movie' : 'Series',
    ProductionYear: 1960 + (n % 64),
    Genres: [GENRES[n % 12], GENRES[(n * 7) % 12]],
    Overview: ABOUT,
    CommunityRating: 5 + (n % 50) / 10,
    DateCreated: new Date(1.6e12 + n * 3.6e6).toISOString(),
    RunTimeTicks: (80 + (n % 60)) * 6e8,
    ImageTags: { Primary: 'p' + n },
    BackdropImageTags: ['b' + n],
    UserData: { Played: n % 3 === 0, IsFavorite: n % 40 === 0, PlaybackPositionTicks: 0 },
  };
};
const many = (n, make) => Array.from({ length: n }, (_, i) => make(i));
const films = many(FILMS, (n) => title('a', n)),
  series = many(SERIES, (n) => title('b', n)),
  seasons = many(SERIES * 2, (n) => ({
    Id: id('c', n),
    SeriesId: id('b', n >> 1),
    IndexNumber: 1 + (n % 2),
    Type: 'Season',
    Name: 'Season',
  })),
  episodes = many(SERIES * EPISODES, (n) => ({
    Id: id('d', n),
    SeriesId: id('b', Math.floor(n / EPISODES)),
    SeasonId: id('c', Math.floor(n / (EPISODES / 2))),
    ParentIndexNumber: 1 + Math.floor((n % EPISODES) / (EPISODES / 2)),
    IndexNumber: 1 + (n % (EPISODES / 2)),
    Type: 'Episode',
    Name: 'Episode ' + n,
    RunTimeTicks: 45 * 6e8,
    UserData: { Played: false, PlaybackPositionTicks: 0 },
  }));

// Drawn once for each size, and kept for the next test.
const pictures = new Map();

/** Answers in place of the server, for the library only. Every poster is a real JPEG of the size that was asked for.
    favourites: how many there are, if not one in forty. */
export async function big(page, { favourites } = {}) {
  const liked = (list) =>
    favourites === undefined
      ? list
      : list.map((t, n) => ({ ...t, UserData: { ...t.UserData, IsFavorite: t.Type === 'Movie' && n >= 700 && n < 700 + favourites } }));
  const views = [
    { Id: 'films', Name: 'Films', CollectionType: 'movies' },
    { Id: 'shows', Name: 'Shows', CollectionType: 'tvshows' },
  ];
  const picture = async (w, h) => {
    const key = w + 'x' + h;
    if (!pictures.has(key)) pictures.set(key, draw(page, w, h));
    return pictures.get(key);
  };
  const json = (route, Items) => route.fulfill({ json: { Items, TotalRecordCount: Items.length, StartIndex: 0 } });
  await page.route(/\/UserViews\?/, (route) => json(route, views));
  await page.route(/\/UserItems\/Resume\?|\/Shows\/NextUp\?/, (route) => json(route, []));
  await page.route(/\/Items\?/, (route) => {
    const q = new globalThis.URL(route.request().url()).searchParams,
      types = q.get('IncludeItemTypes') || '',
      parent = q.get('ParentId');
    if (types === 'Movie,Series') return json(route, liked(parent === 'films' ? films : series));
    if (types === 'Season') return json(route, parent ? seasons.filter((s) => s.SeriesId === parent) : seasons);
    if (types === 'Episode') return json(route, parent ? episodes.filter((e) => e.SeriesId === parent) : episodes);
    return json(route, []);
  });
  await page.route(/\/Shows\/[a-f0-9]+\/(Seasons|Episodes)\?/, (route) => {
    const [, of, kind] = route
      .request()
      .url()
      .match(/Shows\/([a-f0-9]+)\/(\w+)/);
    return json(
      route,
      (kind === 'Seasons' ? seasons : episodes).filter((x) => x.SeriesId === of),
    );
  });
  await page.route(/\/Items\/[abcd]0\w+\/Similar/, (route) => json(route, films.slice(0, 12)));
  await page.route(/\/Items\/[abcd]0\w+(\?|$)/, (route) => {
    const want = route
      .request()
      .url()
      .match(/Items\/(\w+)/)[1];
    route.fulfill({ json: [...films, ...series, ...seasons, ...episodes].find((x) => x.Id === want) });
  });
  await page.route(/\/Items\/[abcd]0\w+\/Images\//, async (route) => {
    const url = route.request().url(),
      tall = +(url.match(/(?:max|fill)?height=(\d+)/i) || [])[1] || 480;
    const body = await (/Backdrop/.test(url) ? picture(1280, 720) : picture(Math.round((tall * 2) / 3), tall));
    // The test may be over by now.
    await route.fulfill({ contentType: 'image/jpeg', headers: { 'cache-control': 'max-age=86400' }, body }).catch(() => {});
  });
}

async function draw(page, w, h) {
  // Somewhere else, so that a test that ends meanwhile does not take it along.
  const other = await page.context().browser().newPage();
  const data = await other.evaluate(
    ([w, h]) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const x = c.getContext('2d');
      for (let i = 0; i < 400; i++) {
        x.fillStyle = `hsl(${(i * 47) % 360},60%,${20 + (i % 50)}%)`;
        x.fillRect((i * 97) % w, (i * 61) % h, w / 8, h / 9);
      }
      return c.toDataURL('image/jpeg', 0.85).split(',')[1];
    },
    [w, h],
  );
  await other.close();
  return Buffer.from(data, 'base64');
}
