// How the server fetches a picture and a video, and prepares them with Jellyfin's own ffmpeg.
import { expect, test } from '@playwright/test';
import { ADMIN, URL, VIEWER, call, inContainer, must, signIn, until } from '../../../support/server.js';
import { FOLDER, SUBJECTS, stock } from './pictures.js';

let token;
// All on one server, as making what they need takes a while.
test.describe.configure({ mode: 'default' });
test.beforeAll(async () => {
  stock();
  ({ token } = await signIn(ADMIN));
});

async function ready(themes, skip = 0) {
  let now;
  await until('the picture of the day', async () => {
    now = await must(`/Lounge/Daily?themes=${themes}&skip=${skip}`, { token });
    if (now.Error) throw new Error(now.Error);
    return now.Ready;
  });
  return now;
}
const about = (file) =>
  JSON.parse(
    inContainer('/usr/lib/jellyfin-ffmpeg/ffprobe', '-v', 'error', '-show_streams', '-show_format', '-of', 'json', `${FOLDER}/${file}`),
  );

test('makes a video that every version of the app can play, without sound', async () => {
  const { Item } = await ready('jellyfish');
  expect(Item).toMatchObject({ Video: true, Title: 'A drifting jellyfish', By: 'Ada', Source: 'Wikimedia Commons' });
  const { streams, format } = about(Item.File);
  expect(streams).toHaveLength(1);
  expect(streams[0]).toMatchObject({ codec_name: 'vp9', width: 1920, height: 1080, pix_fmt: 'yuv420p' });
  // 8.4 seconds of the 9, less the 1.5 at the end that fade into the beginning.
  expect(+format.duration).toBeGreaterThan(6.7);
  expect(+format.duration).toBeLessThan(7.1);
  expect(about(Item.Still).streams[0]).toMatchObject({ codec_name: 'mjpeg', width: 640, height: 360 });
});

test('makes a large picture smaller', async () => {
  const { Item } = await ready('aquarium');
  expect(Item.Video).toBe(false);
  expect(about(Item.File).streams[0]).toMatchObject({ codec_name: 'mjpeg', width: 2560, height: 1440 });
});

test('sends its files to a page, in parts if asked', async () => {
  const film = (await ready('jellyfish')).Item,
    photo = (await ready('aquarium')).Item;
  const get = (name, headers) => fetch(`${URL}/Lounge/Daily/${name}`, { headers });
  const part = await get(film.File, { Range: 'bytes=0-99' });
  expect(part.status).toBe(206);
  expect(part.headers.get('content-type')).toBe('video/webm');
  expect(part.headers.get('cache-control')).toContain('immutable');
  expect((await part.arrayBuffer()).byteLength).toBe(100);
  expect((await get(photo.File)).headers.get('content-type')).toBe('image/jpeg');
});

test('says what the picture is only to someone who is signed in', async () => {
  expect((await call('/Lounge/Daily')).status).toBe(401);
  const viewer = await signIn(VIEWER);
  expect((await call('/Lounge/Daily?themes=jellyfish', { token: viewer.token })).status).toBe(200);
});

test('sends nothing else from its folder', async () => {
  await ready('jellyfish');
  for (const name of ['ready.json', 'seen.json', '..%2Fjellyfin.db', '%2e%2e%2fjellyfin.db', 'none.jpg'])
    expect((await call('/Lounge/Daily/' + name)).status, name).toBeGreaterThanOrEqual(400);
});

test('lists its subjects', async () => {
  const { Themes, HasKey } = await must('/Lounge/Daily?themes=jellyfish', { token });
  expect(Themes).toEqual(SUBJECTS.map(({ key, name }) => ({ Key: key, Name: name })));
  expect(HasKey).toBe(false);
});
