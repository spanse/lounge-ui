// The scenes that a film can be started from: chapters, or a picture every few minutes when it has none.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { everything, run } from '../../support/scripts.mjs';

const MINUTE = 60 * 10000000;
const { scenesOf, inScenes, sheetsOf, onSheet } = run(
  everything(),
  'scenesOf inScenes sheetsOf onSheet',
  {},
  { getUrl: (path, query) => path + (query ? '?' + new URLSearchParams(query) : ''), accessToken: () => 'token' },
);
const size = (Width, more) => ({
  Width,
  Height: (Width * 9) / 16,
  TileWidth: 10,
  TileHeight: 10,
  ThumbnailCount: 720,
  Interval: 10000,
  ...more,
});
const film = (minutes, more) => ({ Id: 'film', RunTimeTicks: minutes * MINUTE, MediaSources: [{ Id: 'one' }], ...more });
const chapters = (...all) => all.map(([minute, Name, ImageTag]) => ({ StartPositionTicks: minute * MINUTE, Name, ImageTag }));
const brief = (scenes) => Array.from(scenes, (s) => [s.at / MINUTE, s.name, s.about].filter((x) => x !== undefined).join(' | '));

test('chapters are scenes, with their names or a number', () => {
  const scenes = scenesOf(film(120, { Chapters: chapters([0, 'Opening', 'tag'], [12, ''], [61, 'The bridge']) }));
  assert.deepEqual(brief(scenes), ['0 | Opening | The beginning', '12 | Chapter 2 | 12 min in', '61 | The bridge | 1 h 1 min in']);
  assert.match(scenes[0].pic, /Items\/film\/Images\/Chapter\/0/);
  assert.ok(!scenes[1].pic);
});

test('a film with one chapter or none has no scenes, unless there are pictures to choose by', () => {
  assert.equal(scenesOf(film(120)).length, 0);
  assert.equal(scenesOf(film(120, { Chapters: chapters([0, 'All of it']) })).length, 0);
  const Trickplay = { one: { 320: size(320) } };
  assert.deepEqual(brief(scenesOf(film(95, { Trickplay }))).slice(0, 3), ['0 | The beginning', '10 | 10 min in', '20 | 20 min in']);
  assert.equal(scenesOf(film(95, { Trickplay })).length, 10);
  assert.equal(scenesOf(film(24, { Trickplay })).length, 5, 'closer together in a short one');
  assert.equal(scenesOf(film(8, { Trickplay })).length, 0);
});

test('the scene where the film was stopped is marked, with how far it got', () => {
  const scenes = scenesOf(film(120, { Chapters: chapters([0], [30], [90]) })),
    here = (minute) => inScenes(scenes, 120 * MINUTE, minute * MINUTE).map((s) => s.here);
  assert.deepEqual(Array.from(here(60)), [false, 50, false]);
  assert.deepEqual(Array.from(here(105)), [false, false, 50]);
  assert.deepEqual(Array.from(here(0)), [false, false, false]);
});

test('takes the sheets of the version that plays first, in a size that is large enough', () => {
  const of = (Trickplay) => {
    const s = sheetsOf(film(120, { Trickplay }));
    return s && [s.source, s.Width].join(' ');
  };
  assert.equal(of({ two: { 320: size(320) }, one: { 640: size(640), 160: size(160), 320: size(320) } }), 'one 320');
  assert.equal(of({ one: { 160: size(160) } }), 'one 160');
  assert.equal(of({ two: { 320: size(320) } }), 'two 320');
  assert.equal(of({}), undefined);
  assert.equal(sheetsOf(film(120)), undefined);
});

test('finds the picture of a moment on its sheet', () => {
  const s = sheetsOf(film(120, { Trickplay: { one: { 320: size(320, { ThumbnailCount: 250 }) } } })),
    place = (seconds) => {
      const { url, x, y } = onSheet(s, seconds * 10000000);
      return [url.match(/320\/(\d+)\.jpg/)[1], x / 320, y / 180].join(' ');
    };
  assert.equal(place(0), '0 0 0');
  assert.equal(place(129), '0 2 1');
  assert.equal(place(1000), '1 0 0');
  assert.equal(place(99999), '2 9 4', 'the last one, for what is after it');
  assert.match(onSheet(s, 0).url, /MediaSourceId=one&ApiKey=token/);
});
