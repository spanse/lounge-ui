// Modules share one page with Lounge itself, so a class that one of them gives a look to gets it everywhere.
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import test from 'node:test';

const root = new URL('../../../', import.meta.url).pathname,
  read = (pattern) => globSync(pattern, { cwd: root }).map((file) => [file.split(/[\\/]/), readFileSync(root + file, 'utf8')]);

// Which classes have a look of their own, such as #lounge .l-song, and where that is written. What is only about one place, such as
// #lounge .l-queue .l-song, does not count.
const looks = new Map();
for (const [[top, module], css] of [...read('core/page/**/*.css'), ...read('modules/*/page/**/*.css')])
  for (const [, selectors] of css.replace(/\/\*[^]*?\*\//g, '').matchAll(/([^{}]+)\{/g))
    for (const selector of selectors.split(',')) {
      const [, name] = selector.trim().match(/^#lounge \.([\w-]+)$/) || [];
      if (name) looks.set(name, (looks.get(name) || new Set()).add(top === 'core' ? 'core' : module));
    }
const modulesOf = (name) => [...looks.get(name)].filter((where) => where !== 'core');

test('no two modules give the same class a look', () => {
  assert.ok(looks.size > 100, 'it reads the stylesheets');
  assert.deepEqual(
    [...looks.keys()].filter((name) => modulesOf(name).length > 1).map((name) => name + ': ' + modulesOf(name).join(', ')),
    [],
  );
});

test('no module gives a look to a class of Lounge itself that has none there', () => {
  const used = new Set();
  for (const [, js] of read('core/page/**/*.js'))
    for (const [, value] of js.matchAll(/\bclass: ([^\n,}]*)/g))
      for (const [, one, other] of value.matchAll(/'([^']*)'|`([^`]*)`/g))
        for (const name of (one || other || '').split(/[^\w-]+/)) used.add(name);
  assert.ok(used.has('l-desk') && used.size > 100, 'it reads the scripts');
  assert.deepEqual(
    [...looks.keys()]
      .filter((name) => used.has(name) && !looks.get(name).has('core'))
      .map((name) => name + ': ' + modulesOf(name).join(', ')),
    [],
  );
});
