// Versions of some parts, to compare them until one of each is chosen. Then this file, 16-app-trial.js and what asks them go away.
// Every part starts with its first version. What was chosen is kept on this device.
const TRIAL = {
  filter: {
    name: 'Filter',
    versions: {
      under: ['Under Search', 'Unwatched takes one press, and Filter has the rest. Both are always in sight.'],
      beside: ['Beside Search', 'One small button for all of it, so the menu starts higher.'],
    },
  },
  devices: {
    name: 'Devices And Together',
    versions: {
      menu: ['In the menu', 'At its foot, on every page. It also controls what a device is playing already.'],
      title: ['Beside Play', 'One round button on the page of a title. A device is chosen for one film at a time.'],
    },
  },
  scenes: {
    name: 'Scenes Of A Film',
    versions: {
      tab: ['Behind More...', 'Out of the way until they are wanted.'],
      first: ['Always shown', 'The first thing on the page of a film that has them, before the cast.'],
    },
  },
  season: {
    name: 'A Whole Season',
    versions: {
      dots: ['Three dots beside it', 'Says in words what it does. It can also shuffle and download the season.'],
      ticks: ['Ticks in the list', 'Shows at a glance what was watched, and marks several seasons in a row.'],
    },
  },
};
const TRIED = 'lounge-trial';
const trial = {
  now: (() => {
    try {
      return JSON.parse(localStorage.getItem(TRIED)) || {};
    } catch (e) {
      return {};
    }
  })(),
  // Which version of a part is shown.
  of: (part) => (TRIAL[part].versions[trial.now[part]] ? trial.now[part] : Object.keys(TRIAL[part].versions)[0]),
  choose(part, version) {
    if (trial.of(part) === version) return;
    // The other version could not take it back.
    if (part === 'devices') remote.choose(null);
    trial.now = { ...trial.now, [part]: version };
    localStorage.setItem(TRIED, JSON.stringify(trial.now));
    if (app) app.setState((s) => ({ tried: (s.tried || 0) + 1 }));
  },
};
