// Versions of some parts, to compare them until one of each is chosen. Then this file and what asks it go away again.
// Every part starts with its first version. What was chosen is kept on this device.
const TRIAL = {
  devices: { name: 'Devices and Together', versions: { menu: 'In the menu', title: 'Beside Play' } },
  filter: { name: 'Filter', versions: { under: 'Under Search', beside: 'Beside Search' } },
  season: { name: 'A whole season', versions: { dots: 'Three dots beside it', ticks: 'Ticks in the list' } },
  scenes: { name: 'Scenes of a film', versions: { tab: 'Behind More...', first: 'Always shown' } },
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
    trial.now = { ...trial.now, [part]: version };
    localStorage.setItem(TRIED, JSON.stringify(trial.now));
    if (app) app.setState((s) => ({ tried: (s.tried || 0) + 1 }));
  },
};
