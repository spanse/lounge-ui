// Where the versions in 15-trial.js are chosen: a panel at the top of Lounge's settings. It goes away together with them.
GROUPS['Versions To Try'] = [
  'The same thing in two ways. Choose one, look around, and come back. Only this device changes. Ultra Simple has none of these.',
  'M4 5h7v14H4zM13 5h7v14h-7zM6.500 9h2M15.500 9h2',
];
extend(
  App,
  class {
    trialSettings() {
      const { phone, ultra } = this.state,
        // On a phone the filter is among the options of a list, in both versions.
        parts = Object.keys(TRIAL).filter((part) => !phone || part !== 'filter');
      return h(
        'div',
        { class: 'list glass', key: 'trial', role: 'region', 'aria-label': 'Versions To Try' },
        heading('Versions To Try'),
        parts.map((part) => {
          const { name, versions } = TRIAL[part];
          return setting(
            name,
            null,
            choices(
              name,
              Object.keys(versions).map((v) => [v, ...versions[v]]),
              trial.of(part),
              (v) => trial.choose(part, v),
              ultra,
            ),
          );
        }),
      );
    }
  },
);
