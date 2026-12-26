// The demo library, and putting back what a test changed in it.
import { ADMIN, call, must, signIn } from './server.js';

/** Every film and series by name, with its id. */
export async function library() {
  const { token, id } = await signIn(ADMIN),
    { Items } = await must(`/Items?userId=${id}&recursive=true&includeItemTypes=Movie,Series,Episode&sortBy=SortName`, { token });
  const find = (name) => Items.find((i) => i.Name.startsWith(name));
  return { token, user: id, items: Items, find, episodes: Items.filter((i) => i.Type === 'Episode') };
}

/** Nothing watched, begun, rated or marked. */
export async function unwatched() {
  const { token, user, items } = await library();
  for (const i of items) {
    const { Played, PlayCount, PlaybackPositionTicks, IsFavorite, Rating, LastPlayedDate } = i.UserData;
    if (!Played && !PlayCount && !PlaybackPositionTicks && !IsFavorite && Rating === undefined && !LastPlayedDate) continue;
    // Takes the date with it, so that a series is not still being watched.
    await must(`/UserPlayedItems/${i.Id}?userId=${user}`, { token, method: 'DELETE' });
    await must(`/UserItems/${i.Id}/UserData?userId=${user}`, {
      token,
      method: 'POST',
      body: { Played: false, PlaybackPositionTicks: 0, IsFavorite: false },
    });
    await call(`/UserItems/${i.Id}/Rating?userId=${user}`, { token, method: 'DELETE' });
  }
}

export const data = async (item) => {
  const { token, id } = await signIn(ADMIN);
  return (await must(`/Items/${item.Id}?userId=${id}`, { token })).UserData;
};
export const change = async (item, body) => {
  const { token, id } = await signIn(ADMIN);
  return must(`/UserItems/${item.Id}/UserData?userId=${id}`, { token, method: 'POST', body });
};

// The demo episodes have no description, so the server's answer about one is given a long one.
export const longStory = async (page, { Id }) => {
  const story = 'The keeper finds another door behind the slate, and it is open. '.repeat(14).trim();
  await page.route(new RegExp(`/Items/${Id}\\?`), async (route) => {
    const answer = await route.fetch();
    await route.fulfill({ response: answer, json: { ...(await answer.json()), Overview: story } });
  });
  return story;
};

// An episode about which there is a lot to say: a long name and description, many people, and two versions.
export const muchToSay = async (page, { Id }) =>
  page.route(new RegExp(`/Items/${Id}\\?`), async (route) => {
    const answer = await route.fetch(),
      item = await answer.json(),
      some = (Type, n) => Array.from({ length: n }, (_, i) => ({ Id: Type + i, Type, Name: `Somebody Longname ${i}` })),
      [file] = item.MediaSources;
    await route.fulfill({
      response: answer,
      json: {
        ...item,
        Overview: 'The keeper finds another door behind the slate, and it is open. '.repeat(14).trim(),
        People: [...some('Director', 3), ...some('Writer', 5), ...some('GuestStar', 5)],
        MediaSources: [file, { ...file, Id: 'another', Name: 'Another version' }],
      },
    });
  });

// How large a title's own page is, how far it is scrolled and where its episodes are, at every moment until stop is called.
export const watchPage = async (page) => {
  await page.evaluate(() => {
    const seen = (window.seen = { height: new Set(), top: new Set(), row: new Set() }),
      look = () => {
        const title = document.querySelector('#lounge .title');
        seen.height.add(title.scrollHeight);
        seen.top.add(Math.round(title.scrollTop));
        seen.row.add(Math.round(title.querySelector('.rail').getBoundingClientRect().top));
        seen.next = requestAnimationFrame(look);
      };
    look();
  });
  return () =>
    page.evaluate(() => {
      const { height, top, row, next } = window.seen;
      cancelAnimationFrame(next);
      return { height: [...height], top: [...top], row: [...row] };
    });
};
