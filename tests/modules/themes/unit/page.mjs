// Runs the theme loader's own script without a browser. Only what it needs before a page is drawn is given to it.
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

export const ROOT = new URL('../../../../', import.meta.url);
export const read = (path) => readFileSync(new URL(path, ROOT), 'utf8');
export const folders = (path) =>
  readdirSync(new URL(path, ROOT), { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name);
// Notes that begin with // and a comma after the last value are allowed, as on the server.
export const theme = (path) =>
  JSON.parse(
    read(path + '/theme.json')
      .replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*/g, (_, text) => text || '')
      .replace(/("(?:\\.|[^"\\])*")|,(?=\s*[}\]])/g, (_, text) => text || ''),
  );

// The scripts in the order in which the plugin joins them, up to the last one the loader needs.
const SCRIPTS = [
  'skin/sounds.js',
  'skin/app/01-icons.js',
  'modules/themes/loader/02-theme.js',
  'skin/app/03-options.js',
  'skin/app/04-helpers.js',
  'modules/themes/loader/14-theme-picker.js',
  'skin/app/15-memory.js',
];
const NAMES =
  'tailor shades lighting bright contrast isFile PLACES SHAPES HOVERS CORNERS TRAILS CLICKS LOADERS BUTTONS MOVEMENTS LINES TYPES VOICES SUBJECTS SEALS DARK BACKDROP VIVID PALE ICONS VIEWS ROOM BACKS USUAL MOVES account changed resumed credited';

export function page() {
  const nothing = () => {};
  const window = {
    preact: { h: nothing, render: nothing, Component: class {}, createRef: nothing },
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
  const all = SCRIPTS.map(read).join('\n') + `\n;({ ${NAMES.split(' ').join(', ')} })`;
  return vm.runInContext(all, context, { filename: 'lounge.js' });
}
