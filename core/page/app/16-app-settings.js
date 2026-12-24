// Lounge's own settings, all on one page: the theme over the whole width, and the rest in two columns where there is room.
// Every choice says what it does on its own button, so no text comes or goes when another one is chosen.

/* ----------------------------------------------------------- its parts */
// One setting: its name, what it is for, and then what can be chosen.
const setting = (name, about, ...rest) => h('section', { key: name }, h('h2', null, name), about && h('p', { key: 'about' }, about), rest);
// Buttons to choose one of a few. list: for each its key, its name, what it does, and whether it is unavailable.
const choices = (label, list, now, onPick, off) =>
  h(
    'div',
    {
      class: 'l-choices ' + (list.some((c) => c[2]) ? 'l-by-' + (list.length % 3 ? 2 : 3) : 'l-brief'),
      key: 'choices',
      role: 'group',
      'aria-label': label,
    },
    list.map(([k, name, about, never]) => {
      const id = about ? 'l-' + (label + '-' + k).toLowerCase().replace(/\W+/g, '-') : null;
      return h(
        'button',
        {
          key: k,
          class: 'l-choice' + (now === k ? ' on' : ''),
          disabled: !!(off || never),
          'aria-pressed': String(now === k),
          'aria-label': name,
          'aria-describedby': id,
          onClick: () => now !== k && onPick(k),
        },
        h('span', { class: 'l-name' }, h('b', null, name), icon('check', 20)),
        about && h('span', { class: 'l-does', id }, about),
      );
    }),
  );
const onOff = (label, now, onPick, off) =>
  choices(
    label,
    [
      [true, 'On'],
      [false, 'Off'],
    ],
    now,
    onPick,
    off,
  );
const action = (text, onClick, off) => h('button', { key: text, class: 'hv plain', disabled: !!off, onClick }, text);

// What each view is, for the settings.
const SHOWS = {
  Flow: 'One row of large posters that you spin through.',
  Grid: 'Rows of posters, to see many at once.',
  List: 'One title on each line, with its details beside it.',
  Bookshelf: 'Cases on shelves. The chosen one stands beside them.',
};

extend(
  App,
  class {
    prefs() {
      const { guest, phone, admin, folk } = this.state;
      return [
        // On a phone the bar above every page has the name.
        !phone && h('header', { class: 'bar', key: 'bar' }, h('h1', null, guest ? 'Settings for ' + guest.name : 'Lounge settings')),
        h(
          'div',
          { class: 'scroll tuning', key: 'tuning' },
          h(
            'div',
            { class: 'list glass' },
            admin && folk && folk.length > 1 && this.whose(),
            this.themeSettings(),
            h(
              'div',
              { class: 'l-cols', key: 'cols' },
              h('div', { class: 'l-col', key: 'looks' }, this.viewSettings(), this.backgroundSettings()),
              h(
                'div',
                { class: 'l-col', key: 'effects' },
                this.spacingSettings(),
                this.effectsSettings(),
                !guest && ownPlayer.choice() && this.playerSettings(),
              ),
            ),
          ),
        ),
      ];
    }
    themeSettings() {
      const s = this.state;
      return setting(
        'Theme',
        'Sets the colours, the background and the sounds. What you change below is remembered for each theme.',
        wardrobe(
          s,
          (id) => this.dress(id),
          () => this.give(),
        ),
        h(
          'div',
          { class: 'l-undo', key: 'undo' },
          s.undone && !this.differs()
            ? action('Bring my changes back', () => this.redo(), s.changing)
            : action('Undo my changes', () => this.undo(), s.changing || !this.differs()),
          h('p', null, 'Goes back to the background, sounds and other choices that this theme came with.'),
        ),
      );
    }
    backgroundSettings() {
      const s = this.state,
        film = this.footage(),
        flat = s.back === 'none',
        about = {
          film: 'The theme’s own, for each part of the library.',
          daily: 'A new picture or short video every day.',
          art: 'Changes with the title you choose.',
          none: 'A plain colour for each part of the library.',
        };
      return [
        setting(
          'Background',
          s.plain ? 'This device cannot show moving backgrounds.' : 'What is behind the page.',
          choices(
            'Background',
            BACKS.map((k) => [k, backName(k), about[k], s.plain && k !== 'art' && k !== 'none']),
            s.plain && !flat ? 'art' : s.back,
            (k) => this.setBack(k),
          ),
          action('Show only the background', () => this.watch('asked'), s.plain || flat || s.back === 'art'),
        ),
        setting(
          'Background detail',
          s.guest
            ? 'Each device has its own, so it cannot be set for someone else.'
            : 'Only for this device. Less detail is easier on a slow one.',
          choices(
            'Background detail',
            DETAIL.map(([k, does]) => [k, k, does]),
            s.detail,
            (detail) => this.setDetail(detail),
            s.plain || flat || s.guest,
          ),
        ),
        // Last in its column, because it is only there for some backgrounds and would move whatever is under it.
        !s.plain &&
          h(
            'div',
            { class: 'l-late', key: 'late' },
            s.back === 'daily' && this.daily.settings(),
            s.back === 'film' && film && credited(film, true) && setting('About this background', credited(film, true)),
          ),
      ];
    }
    viewSettings() {
      return setting(
        'View',
        'How titles are shown. You can also change it at any time in the library itself.',
        choices(
          'View',
          VIEWS.map((v) => [v, v, SHOWS[v]]),
          this.state.view,
          (view) => this.setState({ view, shown: PAGE }),
        ),
      );
    }
    spacingSettings() {
      const s = this.state;
      return setting(
        'Spacing',
        'How much empty space there is around titles. Text and buttons keep their size.',
        h(
          'div',
          { class: 'l-range', key: 'range' },
          h('span', null, 'Roomy'),
          slider({
            'aria-label': 'Spacing, from roomy to compact',
            max: ROOM,
            value: s.clutter,
            onInput: (e) => this.setState({ clutter: +e.target.value }),
          }),
          h('span', null, 'Compact'),
        ),
      );
    }
    effectsSettings() {
      const s = this.state,
        lively = this.lively();
      const brings = [
        look.clips.intro && 'while Lounge starts',
        look.clips.play && 'when something is played',
        look.clips.change && 'on the way to another category',
      ].filter(Boolean);
      return [
        setting(
          'Sounds',
          'For buttons, sliders and moving between pages.',
          choices(
            'Sounds',
            sounds.names.map((n) => [n, n]),
            s.sound,
            (sound) => {
              sounds.level = sound;
              this.setState({ sound });
              if (sound !== 'Off') sounds.say('open');
            },
          ),
        ),
        look.speaks &&
          setting(
            'Voice lines',
            s.sound === 'Off' ? 'What the theme says out loud. Turn on Sounds to hear it.' : 'What the theme says out loud.',
            onOff(
              'Voice lines',
              s.speech,
              (speech) => {
                sounds.speech = speech;
                this.setState({ speech });
              },
              s.sound === 'Off',
            ),
          ),
        setting(
          'Animations',
          'How Lounge goes from one page to the next.',
          choices(
            'Animations',
            [
              ['Full', 'Full', 'Pages and posters move smoothly.'],
              ['Reduced', 'Reduced', 'Pages change at once, without moving.'],
            ],
            s.motion,
            (motion) => {
              settle(motion);
              clips.prepare();
              this.setState({ motion });
            },
          ),
        ),
        setting(
          'Posters in Flow',
          'The look of the large posters in that view.',
          choices(
            'Posters in Flow',
            [
              ['Full', 'Full', 'With shaped edges, a shine and a gentle floating movement.'],
              ['Simple', 'Simple', 'Without those. Easier on a slow device.'],
            ],
            s.posters,
            (posters) => {
              trim(posters);
              this.setState({ posters });
            },
          ),
        ),
        brings.length > 0 &&
          setting(
            'Clips from the theme',
            lively
              ? 'Short videos ' + spoken(brings) + '. ' + (touched() ? 'A tap skips one.' : 'A click or a key skips one.')
              : 'Reduced animations leaves them out.',
            onOff(
              'Clips from the theme',
              s.clips,
              (on) => {
                clips.on = on;
                clips.prepare();
                this.setState({ clips: on });
              },
              !lively,
            ),
            look.clips.intro && action('Show the intro', () => clips.intro(), !s.clips || !lively),
          ),
      ];
    }
    playerSettings() {
      return setting(
        'Player',
        'What plays films in this app. Only for this device.',
        choices(
          'Player',
          [
            [
              'Web',
              'Web player',
              'Has Lounge’s controls. The server may have to convert more films, for example those in HEVC or with DTS sound, and a slow server can then stutter.',
            ],
            [
              'Native',
              'Native player',
              'Plays more films as they are, with less work for the server. Has the app’s own controls, without the theme.',
            ],
          ],
          this.state.player || ownPlayer.usual,
          (player) => {
            ownPlayer.mine = player;
            this.setState({ player });
          },
        ),
      );
    }
    // For administrators: whose settings the page shows.
    whose() {
      const { folk, guest, changing } = this.state;
      return setting(
        'Whose settings',
        !guest
          ? 'Choose a person to set their theme and options. Your own come back when you leave the settings.'
          : guest.fresh
            ? 'Nothing is set for ' + guest.name + ' yet. Press a theme to set it, even the one already marked.'
            : 'You are changing the choices of ' + guest.name + ', who sees them the next time they open Lounge.',
        choices(
          'Whose settings',
          [['', 'Mine']].concat(folk.filter((u) => u.id !== this.props.userId).map((u) => [u.id, u.name])),
          guest ? guest.id : '',
          (id) => this.become(folk.find((u) => u.id === id) || null),
          changing,
        ),
      );
    }
    // Whether anything that belongs to the theme is not as the theme has it.
    differs() {
      const s = this.state,
        its = untouched(look);
      return Object.keys(its).some((k) => JSON.stringify(its[k]) !== JSON.stringify(s[k]));
    }
    // Back to what the theme came with, and back again if that was a mistake.
    undo() {
      const s = this.state,
        its = untouched(look);
      this.wearOwn(its, { undone: Object.keys(its).reduce((all, k) => ({ ...all, [k]: s[k] }), {}) });
    }
    redo() {
      this.wearOwn(this.state.undone, { undone: null });
    }
    wearOwn(now, more) {
      this.heed({ ...this.state, ...now });
      this.setState({ ...now, ...more }, () => this.behind());
      sounds.say('open');
    }
  },
);
