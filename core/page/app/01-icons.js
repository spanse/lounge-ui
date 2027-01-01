// Shared names and the icons used on buttons.
const { h, render, Component, createRef } = window.preact;
const TICKS = 10000000;
const HERE = document.currentScript.src.replace(/[^/]*$/, '');
let look = null; // the theme in use, see 02-theme.js
const PAGE = 90; // tiles added each time the grid or list is scrolled to its end
const api = () => window.ApiClient;

const ICONS = {
  all: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  resume: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4l3 2',
  film: 'M4 5h16v14H4zM8 5v14M16 5v14M4 12h16',
  series: 'M3 7h18v12H3zM8 3l4 4 4-4',
  saved: 'M12 20l-7-7a4.6 4.6 0 0 1 7-6 4.6 4.6 0 0 1 7 6z',
  folder: 'M3 6h7l2 3h9v10H3z',
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5L21 21',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5',
  dashboard: 'M4 13h6V4H4zM14 20h6V4h-6zM4 20h6v-3H4z',
  sound: 'M4 9.5v5h3.5L12 18.500v-13L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a7.500 7.500 0 0 1 0 11',
  subs: 'M3 5h18v14H3zM6.500 15h7M16 15h1.500M6.500 11.500H9M11.500 11.500h6',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  play: 'M7 4l13 8-13 8z',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  restart: 'M5 5v5h5M5.5 10a7.5 7.5 0 1 1-1 5',
  shuffle: 'M3 7h4l9 10h5M3 17h4l2.5-2.8M13 9.8L16 7h5M18 4l3 3-3 3M18 14l3 3-3 3',
  sets: 'M4 8h16v12H4zM6 5h12M8 2h8',
  lists: 'M4 6h16M4 12h9M4 18h9M16 11.5l5 3.500-5 3.500z',
  curator: 'M5 4h14v17H5zM9 2.5h6v3H9zM8.5 13l2.5 2.5 4.5-5',
  bell: 'M6 17V11a6 6 0 0 1 12 0v6l2 2H4zM10 21.5h4',
  channels: 'M3 5h18v14H3zM3 10h18M8.5 10v9M8.5 14.5H21M15 10v4.5',
  note: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-3-3 3 3 0 0 1 3 3zM20 16a3 3 0 1 1-3-3 3 3 0 0 1 3 3z',
  repeat: 'M4 11V8a2 2 0 0 1 2-2h13M16 3l3 3-3 3M20 13v3a2 2 0 0 1-2 2H5M8 21l-3-3 3-3',
  once: 'M4 11V8a2 2 0 0 1 2-2h13M16 3l3 3-3 3M20 13v3a2 2 0 0 1-2 2H5M8 21l-3-3 3-3M11 10.500l1.500-1v5.500',
  person: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21a8 8 0 0 1 16 0',
  close: 'M6 6l12 12M18 6L6 18',
  radio: 'M3 9h18v11H3zM6 9l12-6M8 12a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM14 12.500h4M14 16.500h4',
  down: 'M5 9l7 7 7-7',
  up: 'M5 15l7-7 7 7',
  rise: 'M12 20V5M6 11l6-6 6 6',
  // in the player
  pause: 'M8 5v14M16 5v14',
  stop: 'M6 6h12v12H6z',
  previous: 'M6 5v14M19 5l-10 7 10 7z',
  next: 'M18 5v14M5 5l10 7-10 7z',
  rewind: 'M12 5l-8 7 8 7zM21 5l-8 7 8 7z',
  forward: 'M3 5l8 7-8 7zM12 5l8 7-8 7z',
  muted: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5',
  full: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  window: 'M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5',
  popout: 'M3 5h18v14H3zM12 12h6.500v4.500H12z',
  record: 'M12 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12z',
  cast: 'M3 9V5h18v14h-7M3 13a6 6 0 0 1 6 6M3 17a2 2 0 0 1 2 2M3 9a10 10 0 0 1 10 10',
  together: 'M9 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM3 19a6 6 0 0 1 12 0M16 5.500a3 3 0 0 1 0 5.500M18 14a6 6 0 0 1 3 5',
  tune: 'M4 6h16M7 12h10M10 18h4',
  filter: 'M4 5h16l-6.500 7.500V19l-3-1.500v-5z',
  edit: 'M4 20l1-5L16 4l4 4L9 19zM13 7l4 4',
  menu: 'M4 6h16M4 12h16M4 18h16',
  star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z',
  away: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  laptop: 'M5 5h14v10H5zM2.500 19h19',
  phone: 'M8 3h8v18H8zM11.500 18h1',
};
const several = (n, make) => Array.from({ length: n }, (_, i) => make(i));
const icon = (name, size = 22) => {
  const own = look && look.buttons[name];
  return h('svg', {
    width: size,
    height: size,
    viewBox: own ? own.box : '0 0 24 24',
    'aria-hidden': 'true',
    class: own ? 'l-own' : name === 'play' ? 'solid' : null,
    dangerouslySetInnerHTML: { __html: own ? own.flat : '<path d="' + ICONS[name] + '"/>' },
  });
};
