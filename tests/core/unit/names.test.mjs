// Modules share one page, so a class that two of them give a look to gets both: the one that comes last wins.
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import test from 'node:test';

const root = new URL('../../../', import.meta.url).pathname;

test('no two modules give the same class a look', () => {
  const by = new Map();
  for (const file of globSync('modules/*/page/**/*.css', { cwd: root })) {
    const module = file.split(/[\\/]/)[1],
      css = readFileSync(root + file, 'utf8').replace(/\/\*[^]*?\*\//g, '');
    for (const [, selectors] of css.matchAll(/([^{}]+)\{/g))
      for (const selector of selectors.split(',')) {
        // Such as #lounge .l-song, and not what is only about one place, such as #lounge .l-queue .l-song.
        const [, name] = selector.trim().match(/^#lounge \.([\w-]+)$/) || [];
        if (name) by.set(name, (by.get(name) || new Set()).add(module));
      }
  }
  assert.ok(by.size > 40, 'it reads the stylesheets');
  assert.deepEqual(
    [...by].filter(([, modules]) => modules.size > 1).map(([name, modules]) => name + ': ' + [...modules].join(', ')),
    [],
  );
});
