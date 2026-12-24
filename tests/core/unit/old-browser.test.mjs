// Jellyfin Media Player 1.12 has a browser from 2020, Chromium 83. What it cannot read breaks the page there, and nowhere else.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { everything, names, read } from '../../support/scripts.mjs';

const files = (kind) => {
  const modules = names('modules/', 'isDirectory').map((m) => `modules/${m}/page/`);
  return ['core/page/', 'core/page/styles/', ...modules].flatMap((f) =>
    names(f)
      .filter((n) => n.endsWith(kind))
      .map((n) => f + n),
  );
};
const bare = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const CSS = {
  ':has()': /:has\(/,
  ':is() and :where()': /:(is|where)\(/,
  ':focus-visible': /:focus-visible/,
  'aspect-ratio': /[^-]aspect-ratio\s*:/,
  inset: /[\s;{]inset\s*:/,
  'container queries': /@container|container-type/,
  layers: /@layer/,
  'nested rules': /{[^{}]*&[\s.:]/,
  'dvh, svh and lvh': /\d[dsl]v[hw]\b/,
  'color-mix()': /color-mix\(/,
  'oklch()': /okl(ch|ab)\(/,
  'the translate, scale and rotate properties': /[\s;{](translate|scale|rotate)\s*:/,
  'text-wrap': /text-wrap\s*:/,
  'accent-color': /accent-color\s*:/,
};
for (const [name, found] of Object.entries(CSS))
  test('no ' + name + ' in the styles', () => {
    for (const file of files('.css')) assert.doesNotMatch(bare(read(file)), found, file);
  });

const JS = {
  '??=, ||= and &&=': /(\?\?|\|\||&&)=/,
  '.at()': /[\])\w]\.at\(-/,
  'replaceAll()': /\.replaceAll\(/,
  'findLast()': /\.findLast(Index)?\(/,
  'Promise.any()': /Promise\.any\(/,
  'Object.hasOwn()': /Object\.hasOwn\(/,
  'structuredClone()': /structuredClone\(/,
  'toSorted() and its like': /\.to(Sorted|Reversed|Spliced)\(/,
  'private and static members': /^\s+(#\w+|static\b)/m,
  'await outside a function': /^await\b/m,
  'replaceChildren()': /\.replaceChildren\(/,
  'the end of an animation as a promise': /\.finished\b/,
  'getAnimations() and commitStyles()': /\.(getAnimations|commitStyles)\(/,
  'crypto.randomUUID()': /randomUUID\(/,
};
for (const [name, found] of Object.entries(JS))
  test('no ' + name + ' in the scripts', () => {
    for (const file of [...files('.js'), ...everything()]) assert.doesNotMatch(bare(read(file)), found, file);
  });
