// Runs parts of the page's own script without a browser. Only what they need before a page is drawn is given to them.
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

export const ROOT = new URL('../../', import.meta.url);
export const read = (path) => readFileSync(new URL(path, ROOT), 'utf8');
export const names = (path, kind = 'isFile') =>
  readdirSync(new URL(path, ROOT), { withFileTypes: true })
    .filter((d) => d[kind]())
    .map((d) => d.name);

/** Every part of the interface's script, in the order in which the plugin joins them. */
export function everything() {
  const folders = ['core/page/app/', ...names('modules/', 'isDirectory').map((m) => `modules/${m}/page/`)],
    parts = folders.flatMap((folder) =>
      names(folder)
        .filter((n) => n.endsWith('.js'))
        .map((n) => [n.slice(0, -3), folder + n]),
    );
  return parts.sort(([a], [b]) => (a < b ? -1 : 1)).map(([, path]) => path);
}

/** Joins the scripts in the given order, as the plugin does, and hands back what is named. client: Jellyfin's own, if it is needed.
 * kept: what the browser remembers. */
export function run(scripts, wanted, preact, client, kept = {}) {
  const nothing = () => {};
  const window = {
    preact: { h: nothing, render: nothing, Component: class {}, createRef: () => ({ current: null }), ...preact },
    ApiClient: { getUrl: (path) => 'http://server/' + path, ...client },
    addEventListener: nothing,
    matchMedia: () => ({ matches: false, addEventListener: nothing }),
  };
  const document = {
    currentScript: { src: 'http://server/Lounge/files/lounge.js' },
    documentElement: { classList: { contains: () => false, add: nothing, remove: nothing, toggle: nothing } },
    addEventListener: nothing,
  };
  const storage = {
    getItem: (k) => (k in kept ? kept[k] : null),
    setItem: (k, v) => (kept[k] = v),
    removeItem: (k) => delete kept[k],
  };
  const context = vm.createContext({
    ...window,
    window,
    document,
    localStorage: storage,
    sessionStorage: storage,
    console,
    setTimeout,
    clearTimeout,
  });
  return vm.runInContext(scripts.map(read).join('\n') + `\n;({ ${wanted.split(' ').join(', ')} })`, context, { filename: 'lounge.js' });
}
