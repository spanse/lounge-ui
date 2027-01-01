// What is known of another device and of a group, between two answers of the server and when one of them is gone.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { everything, run } from '../../../support/scripts.mjs';

const S = 1e7; // a second, as the server counts
const kept = {};
const said = []; // what the page told the viewer
const asked = []; // what the device was asked
// As text and back, as an object of the page is not equal to one that is made here.
const ask = (...what) => void asked.push(JSON.parse(JSON.stringify(what)));
let drawn = 0;
let user = 'me';
let sessions = async () => [];
const { remote, together, listed, inPlace, App, letAppBe, setNow, letLoungeShow } = run(
  everything(),
  'remote together listed inPlace App letAppBe:(to)=>(app=to) setNow:(to)=>(Date.now=()=>to) ' +
    'letLoungeShow:()=>(document.documentElement.classList.contains=()=>true)',
  {},
  {
    getCurrentUserId: () => user,
    deviceId: () => 'here',
    getSessions: (query) => sessions(query),
    sendPlayCommand: async (id, what) => ask('Play', what),
    sendPlayStateCommand: async (id, what, more = {}) => ask(what, more),
    sendCommand: async (id, { Name, Arguments }) => ask(Name, Arguments),
  },
  kept,
);
letLoungeShow();
const film = (Id, more) => ({ Id, Name: Id, Type: 'Movie', RunTimeTicks: 6000 * S, ...more });
const tv = (NowPlayingItem, at = 0, more) => ({
  Id: 'tv',
  DeviceId: 'tv-device',
  DeviceName: 'TV',
  UserId: 'me',
  NowPlayingItem,
  PlayState: { PositionTicks: at * S, IsPaused: false, CanSeek: true, VolumeLevel: 50, ...more },
});
const seconds = () => remote.position() / S;
// What the page does with them, without the page.
const page = Object.assign(Object.create(App.prototype), { say: (text) => said.push(text) });
const there = () => page.there();

beforeEach(() => {
  letAppBe({ setState: () => drawn++, say: (text) => said.push(text), refresh() {} });
  setNow(1e12);
  user = 'me';
  sessions = async () => [tv()];
  remote.choose(null);
  clearTimeout(remote.timer);
  together.group = null;
  said.length = asked.length = drawn = 0;
});
// Polling would keep the tests running.
test.afterEach(() => clearTimeout(remote.timer));

test('the place goes on between two answers, and stays where it is while paused', () => {
  remote.choose(tv(film('a'), 60));
  setNow(1e12 + 5000);
  assert.equal(seconds(), 65);
  remote.hear(tv(film('a'), 65, { IsPaused: true }));
  setNow(1e12 + 60000);
  assert.equal(seconds(), 65);
  assert.equal(remote.status, 'paused');
  // Not past the end, however long there was no answer.
  remote.hear(tv(film('a'), 5999));
  setNow(1e12 + 600000);
  assert.equal(seconds(), 6000);
});

test('an answer without anything new draws nothing', () => {
  remote.choose(tv(film('a'), 60));
  drawn = 0;
  for (let i = 1; i < 5; i++) remote.hear(tv(film('a'), 60 + 2 * i));
  assert.equal(drawn, 0);
  remote.hear(tv(film('a'), 70, { VolumeLevel: 20 }));
  remote.hear(tv(film('b'), 0, { VolumeLevel: 20 }));
  assert.equal(drawn, 2);
});

test('a button shows what it did before the server knows', () => {
  remote.choose(tv(film('a'), 60));
  remote.toggle();
  remote.skip(-10);
  assert.deepEqual(asked, [
    ['Pause', {}],
    ['Seek', { SeekPositionTicks: 50 * S }],
  ]);
  // This answer is from before that.
  remote.hear(tv(film('a'), 60));
  assert.deepEqual([remote.status, seconds()], ['paused', 50]);
  setNow(1e12 + 2000);
  remote.hear(tv(film('a'), 50, { IsPaused: true }));
  assert.deepEqual([remote.status, seconds()], ['paused', 50]);
  remote.skip(-600);
  assert.equal(seconds(), 0, 'not to before the beginning');
});

test('what was asked for is waited for, also while the device still says what it played before', async () => {
  remote.choose(tv(film('a'), 60));
  await remote.play({ id: 'b', at: 30 * S, AudioStreamIndex: 2 }, { name: 'B' });
  assert.equal(remote.status, 'wait');
  assert.deepEqual(asked.pop(), ['Play', { ItemIds: 'b', PlayCommand: 'PlayNow', StartPositionTicks: 30 * S, AudioStreamIndex: 2 }]);
  remote.hear(tv(film('a'), 61));
  assert.equal(remote.status, 'wait');
  remote.hear(tv(film('b'), 30));
  assert.deepEqual([remote.status, seconds(), remote.goal], ['on', 30, null]);
});

test('a device that was chosen for one film is let go when it does not start, and is named', async () => {
  remote.choose(tv(), true);
  await remote.play({ id: 'b' }, { name: 'B' });
  setNow(1e12 + 26000);
  remote.hear(tv());
  assert.deepEqual(said, ['This did not start on TV. Please try again.']);
  assert.equal(remote.at, null);
});

test('and when the film ends, but not one that was chosen to stay', async () => {
  for (const once of [true, false]) {
    remote.choose(tv(), once);
    await remote.play({ id: 'b' }, { name: 'B' });
    remote.hear(tv(film('b')));
    remote.hear(tv());
    assert.equal(remote.status, 'off');
    assert.equal(!!remote.at, !once);
  }
});

test('a device that was chosen for one film gets it, also when it was playing something else', async () => {
  remote.choose(tv(film('a'), 60), true);
  assert.equal(there().name, 'TV');
  await remote.play({ id: 'b' }, { name: 'B' });
  assert.equal(there(), null, 'what is played after it starts here again');
  remote.hear(tv(film('a'), 61));
  assert.equal(remote.status, 'wait');
  remote.hear(tv(film('b')));
  assert.equal(remote.status, 'on');
  assert.equal(there(), null);
});

test('it is still only for that film when the page is loaded again, and let go if that has ended since', async () => {
  const again = async (now) => {
    remote.choose(tv(), true);
    await remote.play({ id: 'b' }, { name: 'B' });
    // As it is in a new page.
    Object.assign(remote, { status: 'off', now: null, goal: null });
    sessions = async () => [tv(now)];
    remote.wake();
    await new Promise((done) => setImmediate(done));
  };
  await again(film('b'));
  assert.equal(remote.status, 'on');
  assert.equal(there(), null);
  await again();
  assert.equal(remote.at, null);
});

test('only Advanced has one for everything: without it, a device goes on with what it plays and no longer', async () => {
  remote.choose(tv());
  page.letGo();
  assert.equal(remote.at, null, 'nothing played there');
  assert.equal(said.length, 1);

  remote.choose(tv(film('a'), 60));
  page.letGo();
  assert.equal(there(), null);
  assert.ok(page.afar(), 'its bar stays');
  // Also when the page is loaded again after Advanced was chosen once more.
  remote.wake();
  assert.equal(there(), null);
  remote.hear(tv());
  assert.equal(remote.at, null);

  remote.choose(tv(), true);
  said.length = 0;
  page.letGo();
  assert.ok(remote.at, 'one for a single film is in the other modes too');
  assert.deepEqual(said, []);
});

test('one that was for everything is not any more when Lounge is opened in another mode', () => {
  remote.choose(tv(film('a'), 60));
  remote.wake(true);
  assert.equal(there(), null);
  assert.equal(remote.at.name, 'TV');
});

test('one for a single film takes the place of the one for everything, for everything', () => {
  const other = { ...tv(), Id: 'tablet', DeviceId: 'tablet-device', DeviceName: 'Tablet' };
  page.goThere(tv(), true);
  assert.equal(remote.at.once, 'next');
  remote.choose(null);
  page.goThere(tv());
  page.goThere(other, true);
  assert.equal(there().name, 'Tablet');
  assert.ok(!remote.at.once);
  assert.deepEqual(said, ['What you play now starts on TV.', 'What you play now starts on Tablet.']);
});

test('the device is remembered for this window, and for the account that chose it', () => {
  remote.choose(tv());
  remote.wake();
  assert.equal(remote.at.name, 'TV');
  user = 'someone else';
  remote.wake();
  assert.equal(remote.at, null);
});

test('a device that is gone gives Play back to this one, but not for one lost answer', async () => {
  remote.choose(tv(film('a')));
  sessions = async () => [];
  for (let i = 0; i < 2; i++) await remote.look();
  assert.ok(remote.at);
  sessions = async () => [tv(film('a'))];
  await remote.look();
  sessions = async () => [];
  for (let i = 0; i < 3; i++) await remote.look();
  assert.equal(remote.at, null);
  assert.deepEqual(said, ['TV is no longer there. Lounge plays on this device again.']);
});

test('nobody is asked while Lounge is not chosen to play elsewhere', async () => {
  let times = 0;
  sessions = async () => (times++, []);
  await remote.look();
  assert.equal(times, 0);
});

test('devices are listed with a TV first, whichever was used last, and keep their places while the list is open', () => {
  const one = (Id, DeviceName, Client) => ({ Id, DeviceName, Client }),
    all = [one('1', 'Work', 'Jellyfin Web'), one('2', 'Pixel', 'Jellyfin Mobile'), one('3', 'Living Room', 'Jellyfin Android TV')],
    names = (list) => list.map((d) => d.DeviceName + (d.left ? ' (gone)' : '')).join(', ');
  assert.equal(names(listed(all.slice())), 'Living Room, Pixel, Work');
  assert.equal(names(listed(all.slice().reverse())), 'Living Room, Pixel, Work');
  const open = listed(all.slice()),
    next = listed([all[0], all[2], one('4', 'Bedroom', 'Kodi')]);
  assert.equal(names(inPlace(open, next, 'Id')), 'Living Room, Pixel (gone), Work, Bedroom');
  assert.equal(names(inPlace(null, next, 'Id')), 'Bedroom, Living Room, Work');
});

test('Play goes to the other device', () => {
  assert.equal(there(), null);
  remote.choose(tv());
  assert.equal(there().name, 'TV');
});

test('who is in the group is known from what the server tells', () => {
  const tell = (Type, Data) => together.hear({ Data: { Type, Data } });
  assert.equal(together.said(), 'Together');
  tell('UserJoined', 'Jon');
  assert.equal(together.group, null);
  tell('GroupJoined', { GroupId: 'g', GroupName: 'Film night', Participants: ['Ada'] });
  assert.equal(together.said(), '1 person');
  tell('UserJoined', 'Jon');
  tell('PlayQueue', {});
  assert.deepEqual([together.said(), together.group.people.join()], ['2 people', 'Ada,Jon']);
  tell('UserLeft', 'Ada');
  assert.equal(together.group.people.join(), 'Jon');
  tell('GroupLeft', 'g');
  assert.equal(together.group, null);
});

test('without a line to the server, this device is no longer in the group', () => {
  together.hear({ Data: { Type: 'GroupJoined', Data: { GroupId: 'g', GroupName: 'Film night', Participants: ['Ada'] } } });
  together.lost();
  assert.equal(together.group, null);
});
