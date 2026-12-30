// Where the row of Flow is when it gets a new list. The library is read again now and then, also while the row turns.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { everything, run } from '../../support/scripts.mjs';

const { Flow } = run(everything(), 'Flow');
const titles = (names) => names.split('').map((id) => ({ id, t: id }));

// A row of titles with one letter each. It last stood still at the first, is at pos, and heads for another.
function turning(pos, to, names = 'abcdefgh') {
  const props = { list: titles(names), choice: 'everything', sel: names[0] },
    row = new Flow(props);
  row.props = props;
  row.box.current = { children: [], classList: { remove() {} } };
  Object.assign(row, { pos, goal: names.indexOf(to), speed: 4 });
  return row;
}
// Where it is and where it heads for, once it has the new list.
function given(row, names, more) {
  const next = { ...row.props, list: titles(names), ...more };
  assert.equal(row.shouldComponentUpdate(next), true);
  row.props = next;
  return [+row.pos.toFixed(3), row.goal, row.speed];
}

test('goes on turning when the same titles are read again', () => {
  const row = turning(2.4, 'f'),
    path = { at: [2.4, 5], speed: [4, 0], goal: 5 };
  // The compositor keeps what it is moving.
  Object.assign(row, { path, movers: [{ startTime: 0, currentTime: 0 }] });
  assert.deepEqual(given(row, 'abcdefgh'), [2.4, 5, 4]);
  assert.equal(row.path, path);
});

test('goes on to the same title when others were added or left out before it', () => {
  assert.deepEqual(given(turning(2.4, 'f'), 'Xabcdefgh'), [3.4, 6, 4]);
  assert.deepEqual(given(turning(2.4, 'f'), 'acdefgh'), [1.4, 4, 4]);
  // Never to where there is nothing.
  assert.deepEqual(given(turning(2.4, 'f'), 'fabcdegh'), [0, 0, 4]);
});

test('keeps the title that it stands still at', () => {
  const row = turning(0, 'a');
  row.speed = 0;
  assert.deepEqual(given(row, 'Xabcdefgh'), [1, 1, 0]);
  assert.deepEqual(given(row, 'abcdefgh'), [0, 0, 0]);
});

test('stays under the hand that drags it', () => {
  const row = turning(2.4, 'd');
  row.grip = { pos: 2, to: 2.6 };
  assert.deepEqual(given(row, 'Xabcdefgh'), [3.4, 4, 4]);
  assert.deepEqual(row.grip, { pos: 3, to: 3.6 });
});

test('goes to the chosen title at once when something else is listed, or what it was heading for is gone', () => {
  for (const [names, more] of [
    ['bcadef', { choice: 'films' }],
    ['bcadeh', {}],
  ])
    assert.deepEqual(given(turning(2.4, 'f'), names, more), [2, 2, 0]);
  assert.deepEqual(given(turning(2.4, 'f'), 'abcdefgh', { sel: 'd' }), [3, 3, 0]);
});
