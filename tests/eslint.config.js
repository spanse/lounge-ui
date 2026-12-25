// Mistakes that show in the code itself: names that do not exist, values that are never used, and tests that do not wait.
import { readFileSync, readdirSync } from 'node:fs';
import js from '@eslint/js';
import playwright from 'eslint-plugin-playwright';
import { parse } from 'espree';
import globals from 'globals';

const root = new URL('../', import.meta.url),
  modules = readdirSync(new URL('modules/', root)).map((m) => `modules/${m}/page/`),
  parts = ['core/page/app/', ...modules].flatMap((folder) =>
    readdirSync(new URL(folder, root))
      .filter((f) => f.endsWith('.js'))
      .map((f) => folder + f),
  );
// The parts of the interface's script are joined into one, so each can use what the others define.
const named = (id) => (id.type === 'ObjectPattern' ? id.properties.flatMap((p) => named(p.value)) : [id.name]);
const shared = parts.flatMap((f) =>
  parse(readFileSync(new URL(f, root), 'utf8'), { ecmaVersion: 'latest' }).body.flatMap((d) =>
    d.type === 'VariableDeclaration' ? d.declarations.flatMap((x) => named(x.id)) : d.id ? [d.id.name] : [],
  ),
);

export default [
  { ignores: ['core/page/vendor/', '**/bin/', '**/obj/', 'tests/.server/', 'tests/playwright-report/', 'tests/test-results/'] },
  js.configs.recommended,
  {
    rules: {
      'no-unused-vars': ['error', { caughtErrors: 'none', ignoreRestSiblings: true }],
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },
  {
    files: ['core/page/**/*.js', 'modules/*/page/*.js'],
    languageOptions: { sourceType: 'script', globals: globals.browser },
  },
  {
    files: parts,
    languageOptions: { globals: Object.fromEntries(shared.map((name) => [name, 'writable'])) },
    // A part cannot see that another one uses what it defines.
    rules: { 'no-unused-vars': ['error', { vars: 'local', caughtErrors: 'none', ignoreRestSiblings: true }], 'no-redeclare': 'off' },
  },
  { files: ['tests/**/*.{js,mjs}'], languageOptions: { globals: { ...globals.node, ...globals.browser } } },
  {
    ...playwright.configs['flat/recommended'],
    files: ['tests/**/*.spec.js'],
    rules: {
      ...playwright.configs['flat/recommended'].rules,
      'playwright/no-wait-for-timeout': 'error',
      'playwright/expect-expect': ['error', { assertFunctionNames: ['until', 'smooth', 'stayAway', 'limit', 'time'] }],
      'playwright/no-conditional-in-test': 'off',
      'playwright/consistent-spacing-between-blocks': 'off',
    },
  },
];
