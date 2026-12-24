// The theme loader's own script, without a browser.
import { names, read, run } from '../../../support/scripts.mjs';

export { ROOT, read } from '../../../support/scripts.mjs';
export const folders = (path) => names(path, 'isDirectory');
// Notes that begin with // and a comma after the last value are allowed, as on the server.
export const theme = (path) =>
  JSON.parse(
    read(path + '/theme.json')
      .replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*/g, (_, text) => text || '')
      .replace(/("(?:\\.|[^"\\])*")|,(?=\s*[}\]])/g, (_, text) => text || ''),
  );

// The scripts in the order in which the plugin joins them, up to the last one the loader needs.
const SCRIPTS = [
  'core/page/sounds.js',
  'core/page/app/01-icons.js',
  'modules/themes/page/02-theme.js',
  'core/page/app/03-options.js',
  'core/page/app/04-helpers.js',
  'modules/themes/page/14-theme-picker.js',
  'core/page/app/15-memory.js',
];
const NAMES =
  'tailor shades lighting bright contrast isFile PLACES SHAPES HOVERS CORNERS TRAILS CLICKS LOADERS BUTTONS MOVEMENTS LINES TYPES VOICES SUBJECTS SEALS DARK BACKDROP VIVID PALE ICONS VIEWS ROOM BACKS USUAL MOVES account changed resumed credited';

export const page = () => run(SCRIPTS, NAMES);
