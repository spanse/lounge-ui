// Lounge's own settings. They are on a few short pages, so that everything has a place of its own. The bar at the top goes
// from one to another, and the panel under it always has the same size.
// Every choice says what it does on its own button, so no text comes or goes when another one is chosen.

/* ----------------------------------------------------------- its parts */
// One setting: its name, what it is for, and then what can be chosen.
const setting = (name, about, ...rest) => h('section', { key: name }, h('h2', null, name), about && h('p', { key: 'about' }, about), rest);
// Buttons to choose one of a few. list: for each its key, its name, what it does, and whether it is unavailable.
const choices = (label, list, now, onPick, off) =>
  h(
    'div',
    {
      class: 'l-choices l-by-' + (list.length % 3 ? 2 : 3) + (list.some((c) => c[1].length > 8 || c[2]) ? '' : ' l-brief'),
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
        h('span', { class: 'l-name' }, h('b', null, name), icon('check', 22)),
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
    // The pages of the settings.
    leaves() {
      const { admin, folk, guest } = this.state;
      return [
        ['Theme', () => this.themeLeaf()],
        ['Background', () => this.backgroundLeaf()],
        ['Layout', () => this.layoutLeaf()],
        ['Effects', () => this.effectsLeaf()],
        !guest && ownPlayer.choice() && ['Player', () => this.playerLeaf()],
        admin && folk && folk.length > 1 && ['Accounts', () => this.accountsLeaf()],
      ].filter(Boolean);
    }
    // The button lights up at once. What was there leaves to one side, and the next page comes in from the other.
    async leafTo(name) {
      const names = this.leaves().map(([n]) => n),
        way = names.indexOf(name) < names.indexOf(this.state.leaf) ? -1 : 1;
      if (name === this.state.leaf) return;
      this.turningTo = name;
      this.setState({ leaf: name });
      const box = () => this.mainBox.current && this.mainBox.current.querySelector('.l-leaf');
      if (this.lively() && box()) await moves.leafOut(box(), way);
      // Another one was chosen in the meantime, and brings itself in.
      if (this.gone || this.turningTo !== name) return;
      this.setState({ leafShown: name }, () => {
        const now = box();
        if (!now) return;
        now.closest('.scroll').scrollTop = 0;
        moves.leafIn(now, way, this.lively());
      });
    }
    prefs() {
      const { guest, leaf, leafShown, phone } = this.state,
        leaves = this.leaves(),
        // A page can stop being there, such as Player while someone else's settings are open.
        there = (name) => leaves.find(([n]) => n === name) || leaves[0],
        lit = there(leaf)[0],
        [name, draw] = there(leafShown);
      const bar = h(
        'div',
        { class: 'seg glass l-leaves l-by-' + (leaves.length === 4 ? 2 : 3), role: 'group', 'aria-label': 'Pages of the settings' },
        leaves.map(([n]) =>
          h('button', { key: n, class: n === lit ? 'on' : '', 'aria-pressed': String(n === lit), onClick: () => this.leafTo(n) }, n),
        ),
      );
      return [
        h(
          'header',
          { class: 'bar l-prefs', key: 'bar' },
          !phone && h('h1', null, guest ? 'Settings for ' + guest.name : 'Lounge settings'),
          bar,
        ),
        h(
          'div',
          { class: 'scroll tuning', key: 'tuning' },
          h(
            'div',
            { class: 'list glass' },
            guest &&
              h(
                'div',
                { class: 'l-guest', key: 'guest', role: 'status' },
                h(
                  'p',
                  null,
                  h('b', null, 'You are changing the choices of ' + guest.name + '. '),
                  guest.fresh
                    ? 'Nothing is set for them yet. Press a theme to set it, even the one already marked.'
                    : 'They see them the next time they open Lounge.',
                ),
                h('button', { class: 'hv plain', disabled: !!this.state.changing, onClick: () => this.become(null) }, 'Back to mine'),
              ),
            h('div', { class: 'l-leaf', key: name }, draw()),
          ),
        ),
      ];
    }
    themeLeaf() {
      const s = this.state;
      return [
        setting(
          'Theme',
          'A theme sets the colours, the background and the sounds. What you change on the other pages is remembered for each theme.',
          wardrobe(
            s,
            (id) => this.dress(id),
            () => this.give(),
          ),
        ),
        setting(
          'Your changes to this theme',
          'Goes back to the background, sounds and other choices that the theme came with.',
          s.undone && !this.differs()
            ? action('Bring my changes back', () => this.redo(), s.changing)
            : action('Undo my changes', () => this.undo(), s.changing || !this.differs()),
        ),
      ];
    }
    backgroundLeaf() {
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
        // Last, because it is only there for some backgrounds and would move whatever is under it.
        !s.plain && s.back === 'daily' && this.daily.settings(),
        !s.plain && s.back === 'film' && film && credited(film, true) && setting('About this background', credited(film, true)),
      ];
    }
    layoutLeaf() {
      const s = this.state;
      return [
        setting(
          'View',
          'How titles are shown. You can also change it at any time in the library itself.',
          choices(
            'View',
            VIEWS.map((v) => [v, v, SHOWS[v]]),
            s.view,
            (view) => this.setState({ view, shown: PAGE }),
          ),
        ),
        setting(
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
        ),
      ];
    }
    effectsLeaf() {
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
    playerLeaf() {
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
    // For administrators: whose settings the other pages show.
    accountsLeaf() {
      const { folk, guest, changing } = this.state;
      return setting(
        'Whose settings',
        'Choose a person, then use the other pages to set their theme and options. Your own come back when you leave the settings.',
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
