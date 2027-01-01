// Choosing a theme: what the settings show, and what happens to someone's own choices when the theme changes.

/* ------------------------------------------------------------- its type */
// Shown on each theme. A theme cannot replace these icons, and cannot call itself official: the server knows by its folder.
const SEALS = {
  official: ['Official', 'M12 3a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM8.500 14.200L7 21l5-2.500 5 2.500-1.500-6.800'],
  standard: ['Standard', 'M12 3l7 2.500v6c0 4.500-3 7.700-7 9.500-4-1.800-7-5-7-9.500v-6zM8.800 11.800l2.400 2.400 4.200-4.600'],
  'non-standard': ['Non-standard', 'M8 7l-5 5 5 5M16 7l5 5-5 5M13.500 5l-3 14'],
};
function seal(type, size = 20) {
  const [name, path] = SEALS[type];
  return h(
    'svg',
    { width: size, height: size, viewBox: '0 0 24 24', class: 'l-seal', role: 'img', 'aria-label': name },
    h('title', null, name),
    h('path', { d: path }),
  );
}

/* ------------------------------------------------- choices that change */
// Moves from one theme to another. The view and similar choices carry over, unless either theme sets them. What someone changed
// is kept for the old theme, and comes back when they return to it.
function changed(from, to, id, s) {
  const themed = Object.keys(untouched(from)),
    looks = { ...s.looks, [s.theme]: themed.reduce((all, k) => ({ ...all, [k]: s[k] }), {}) };
  return { looks, now: { ...fitting(s), ...untouched(to), ...fitting(looks[id] || {}) } };
}
// The choices that belong to a theme, as it came.
function untouched(theme) {
  const { back, themes, sound, clips, speech } = USUAL;
  return { back, themes, sound, clips, speech, ...theme.settings };
}
// Goes back to what an account has kept.
const resumed = (to, kept) => ({
  looks: kept.looks || {},
  now: { ...USUAL, ...to.settings, ...fitting({ ...kept, themes: kept.subjects }) },
});

/* --------------------------------------------------- theme backgrounds */
// How much of its light a theme's picture or video can keep, so that white words over it can be read. 1 for most.
const BRIGHTEST = 0.52;
function calmed(el) {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 18;
  const x = c.getContext('2d', { willReadFrequently: true }); // read back at once, so it is not worth sending to the graphics card
  x.drawImage(el, 0, 0, 32, 18);
  const { data } = x.getImageData(0, 0, 32, 18);
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) sum += 0.21 * data[i] + 0.72 * data[i + 1] + 0.07 * data[i + 2];
  return Math.min(1, BRIGHTEST / Math.max(0.01, sum / (32 * 18 * 255)));
}
// Who made a video or picture of a theme.
function credited(film, name) {
  const { title, place, by, licence } = film.credit,
    made = [by, licence].filter(Boolean).join(', ');
  const says = [name && title, place, made && (film.video ? 'Video: ' : 'Picture: ') + made].filter((v) => typeof v === 'string' && v);
  return says.length ? says.join('. ') + '. ' : '';
}

/* -------------------------------------------------------- the settings */
// The themes to choose from. Each button shows the theme's own picture, or its colours.
// s: the page's state. choose and give: what a press does, the second for someone else's theme that is already marked.
function wardrobe(s, choose, give) {
  const all = s.wardrobe && s.wardrobe.Themes;
  const own = all && all.some((t) => !t.Official),
    wrong = all && s.admin ? all.filter((t) => t.Problems.length) : [];
  return [
    h(
      'div',
      { class: 'l-themes', key: 'themes', role: 'group', 'aria-label': 'Theme' },
      !all
        ? several(2, (i) => pulse('l-card', i))
        : all.map((t) => {
            const on = s.theme === t.Id,
              bad = !t.Theme,
              its = tailor(t.Id, t.Version, t.Theme);
            return h(
              'button',
              {
                key: t.Id,
                class: 'l-card' + (on ? ' on' : '') + (s.changing === t.Id ? ' busy' : ''),
                disabled: bad || !!s.changing,
                'aria-pressed': String(on),
                // Pressed again after its files have changed, a theme is read anew.
                onClick: () => {
                  if (!on || t.Version !== look.version) choose(t.Id);
                  else if (s.guest) give();
                },
              },
              h(
                'span',
                { class: 'l-shot', style: { background: its.vars['--floor'] } },
                its.preview
                  ? h('img', { src: its.preview, alt: '', draggable: false })
                  : PLACES.map((p) => h('i', { key: p, style: { background: its.parts[p].colours.button } })),
              ),
              h('span', { class: 'l-called' }, seal(t.Official ? 'official' : its.type), h('b', null, its.name), on && icon('check', 20)),
            );
          }),
    ),
    // The chosen theme, and what the badges mean, each in a panel that keeps its place.
    all &&
      h(
        'div',
        { class: 'l-theme-facts', key: 'facts' },
        h(
          'div',
          { class: 'l-fact', key: 'about' },
          h('h4', null, look.name),
          h('p', null, [look.about, own && look.author && 'By ' + look.author + '.'].filter(Boolean).join(' ')),
        ),
        h(
          'div',
          { class: 'l-fact l-types', key: 'types' },
          h('h4', null, 'Theme Badges'),
          h('p', null, seal('official'), h('span', null, h('b', null, 'Official'), ' comes with Lounge')),
          h('p', null, seal('standard'), h('span', null, h('b', null, 'Standard'), ' is checked by Lounge')),
          h('p', null, seal('non-standard'), h('span', null, h('b', null, 'Non-standard'), ' has its own styling, not checked')),
        ),
      ),
    // What is wrong with each is on the plugin's page.
    wrong.length > 0 &&
      h(
        'div',
        { key: 'wrong', class: 'l-wrong' },
        h(
          'p',
          null,
          (wrong.length === 1 ? 'A theme has something to correct: ' : 'Some themes have something to correct: ') +
            wrong.map((t) => (t.Theme && t.Theme.name) || t.Id).join(', ') +
            '.',
        ),
        h('button', { class: 'hv plain', onClick: () => go('#/configurationpage?name=Lounge') }, 'Open the plugin’s settings'),
      ),
  ];
}
