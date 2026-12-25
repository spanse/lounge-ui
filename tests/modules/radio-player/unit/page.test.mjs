// How a station is played, and what is tried when it cannot be.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { everything, run } from '../../../support/scripts.mjs';

const plain = (value) => JSON.parse(JSON.stringify(value));
const make = (kept) =>
  run(
    ['core/page/sounds.js', ...everything()],
    'waysTo waysToSong tuner habits distance',
    {},
    {
      accessToken: () => 'key',
      deviceId: () => 'device',
      ajax: async () => ({}),
      getUrl: (path, q) => path + '?' + new URLSearchParams(q),
    },
    kept,
  );
const { waysTo } = make();
const feed = (Id, more) => ({ Id, Url: 'http://radio/' + Id, Hls: false, ...more });

test('plays directly first, and then through the server', () => {
  assert.deepEqual(plain(waysTo({ Feeds: [feed('a'), feed('b')] }, false, false)), [
    { url: 'http://radio/a' },
    { through: 'a' },
    { url: 'http://radio/b' },
    { through: 'b' },
  ]);
});

test('asks for https on a page that is on https', () => {
  assert.deepEqual(plain(waysTo({ Feeds: [feed('a')] }, true, false))[0], { url: 'https://radio/a' });
});

test('leaves lists of files to the server, unless the browser can play them', () => {
  const station = { Feeds: [feed('a', { Hls: true })] };
  assert.deepEqual(plain(waysTo(station, false, false)), [{ through: 'a' }]);
  assert.deepEqual(plain(waysTo(station, false, true)), [{ url: 'http://radio/a' }, { through: 'a' }]);
});

test('joins a song of the library where it is now, as it is or made for this app', () => {
  const { waysToSong } = make(),
    [file, made] = waysToSong({ Id: 'a', Start: 1000 }, 61000);
  assert.match(file.url, /^Audio\/a\/stream\?.*static=true#t=60$/);
  assert.match(made.url, /^Audio\/a\/stream\.mp3\?.*startTimeTicks=600000000&/);
  // The next one is heard in full.
  assert.doesNotMatch(waysToSong({ Id: 'b', Start: 1000 }, 0)[0].url, /#/);
});

test('says how far away a station is as people there do', () => {
  const { distance } = make();
  assert.equal(distance(90, 'en-US'), '56 mi');
  assert.equal(distance(90, 'en-CA'), '90 km');
  assert.equal(distance(90, 'de'), '90 km');
});

test('does not go on for ever', () => {
  assert.equal(waysTo({ Feeds: ['a', 'b', 'c', 'd', 'e'].map((id) => feed(id)) }, false, false).length, 6);
});

test('keeps the volume within its bounds', () => {
  const kept = {},
    { tuner } = make(kept);
  assert.equal(tuner.volume, 20);
  tuner.volume = 7;
  assert.equal(tuner.volume, 7);
  for (const odd of ['-1', '900', 'loud', '']) {
    kept['lounge-radio-volume'] = odd;
    assert.equal(tuner.volume, 20, odd);
  }
});

test('remembers a town only when it can be looked up again', () => {
  const { habits } = make(),
    town = { Name: 'Springfield', Region: 'Illinois', Country: 'United States', Code: 'US', Lat: 39.8, Lon: -89.6 };
  assert.deepEqual(plain(habits({ town })).town, town);
  for (const odd of [null, 'Springfield', {}, { ...town, Lat: '52' }, { ...town, Code: null }])
    assert.equal(habits({ town: odd }).town, null);
});
