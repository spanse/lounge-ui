// Runs parts of the page's own script without a browser. Only what they need before a page is drawn is given to them.
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

export const ROOT = new URL('../../', import.meta.url);
export const read = (path) => readFileSync(new URL(path, ROOT), 'utf8');
export const names = (path, kind = 'isFile') =>
  readdirSync(new URL(path, ROOT), { withFileTypes: true })
    .filter((d) => d[kind]())
    .map((d) => d.name);

/** Joins the scripts in the given order, as the plugin does, and hands back what is named. */
export function run(scripts, wanted, preact) {
  const nothing = () => {};
  const window = {
    preact: { h: nothing, render: nothing, Component: class {}, createRef: () => ({ current: null }), ...preact },
    ApiClient: { getUrl: (path) => 'http://server/' + path },
    addEventListener: nothing,
    matchMedia: () => ({ matches: false, addEventListener: nothing }),
  };
  const document = {
    currentScript: { src: 'http://server/Lounge/files/lounge.js' },
    documentElement: { classList: { contains: () => false, add: nothing, remove: nothing, toggle: nothing } },
    addEventListener: nothing,
  };
  const storage = { getItem: () => null, setItem: nothing, removeItem: nothing };
  const context = vm.createContext({ window, document, localStorage: storage, sessionStorage: storage, console, setTimeout, clearTimeout });
  return vm.runInContext(scripts.map(read).join('\n') + `\n;({ ${wanted.split(' ').join(', ')} })`, context, { filename: 'lounge.js' });
}
