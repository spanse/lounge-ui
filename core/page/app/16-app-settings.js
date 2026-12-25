// Lounge's own settings, all on one page, one under the other.
// Every choice says what it does on its own button, so no text comes or goes when another one is chosen.

/* ----------------------------------------------------------- its parts */
// One setting: its name, what it is for, and then what can be chosen.
const setting = (name, about, ...rest) => h('section', { key: name }, h('h2', null, name), about && h('p', { key: 'about' }, about), rest);
// Buttons to choose one of a few. list: for each its key, its name, what it does, and whether it is unavailable.
const choices = (label, list, now, onPick, off) =>
  h(
    'div',
    {
      class:
        'l-choices ' +
        (list.some((c) => c[2]) ? 'l-by-' + (list.length % 3 ? 2 : 3) : list.every((c) => c[1].length < 7) ? 'l-brief l-short' : 'l-brief'),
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

// Whether something is there, is not, or is not known. A theme cannot replace these.
const MARKS = { yes: 'M5 12.5l4.5 4.5L19 7.5', no: 'M6.5 6.5l11 11M17.5 6.5l-11 11', unknown: 'M5 12h.01M12 12h.01M19 12h.01' };
const availability = (name) =>
  h('svg', { width: 22, height: 22, viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d: MARKS[name] }));

// The page's panel. When something at its end goes away it keeps the height that is in sight, because a browser scrolls a
// page that gets shorter.
class Panel extends Component {
  constructor(props) {
    super(props);
    this.el = createRef();
  }
  getSnapshotBeforeUpdate() {
    const el = this.el.current,
      { top, bottom } = el.getBoundingClientRect();
    el.style.minHeight = Math.max(0, Math.min(bottom, el.parentNode.getBoundingClientRect().bottom) - top) + 'px';
    return null;
  }
  componentDidUpdate() {}
  render({ children }) {
    return h('div', { class: 'list glass', ref: this.el }, children);
  }
}

extend(
  App,
  class {
    prefs() {
      const { guest, phone, admin, folk } = this.state;
      return [
        // On a phone the bar above every page has the name.
        !phone &&
          h(
            'header',
            { class: 'bar l-named', key: 'bar' },
            h('h1', null, guest ? 'Settings for ' + guest.name : 'Lounge settings'),
            this.badge(),
          ),
        h(
          'div',
          { class: 'scroll tuning', key: 'tuning' },
          h(
            Panel,
            null,
            phone && h('div', { class: 'l-top', key: 'badge' }, this.badge()),
            admin && folk && folk.length > 1 && this.whose(),
            this.themeSettings(),
            this.ultraSettings(),
            this.viewSettings(),
            this.effectsSettings(),
            this.clickSettings(),
            !guest && ownPlayer.choice() && this.playerSettings(),
            this.accelerationSettings(),
            this.backgroundSettings(),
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
            ? action('Bring My Changes Back', () => this.redo(), s.changing)
            : action('Revert To Defaults', () => this.undo(), s.changing || !this.differs()),
          h('p', null, 'The background, sounds and other choices that this theme came with.'),
        ),
      );
    }
    ultraSettings() {
      return setting(
        'Ultra Simple',
        'Only what is needed to find something and play it. No libraries, genres, sorting or details, and fewer buttons beside Play.',
        onOff('Ultra Simple', this.state.ultra, (ultra) => this.setState({ ultra })),
      );
    }
    // Whether this device, or for someone else their last connected one, can show moving backgrounds.
    accelerated() {
      const { guest } = this.state,
        device = guest ? guest.device : null,
        own = acceleration(),
        { accelerated, renderer } = guest
          ? { accelerated: device && device.Accelerated, renderer: device && device.Renderer }
          : own || NO_WEBGL,
        gpu = gpuName(renderer);
      if (!guest && !own) tank.learn().then(() => this.gone || this.forceUpdate());
      const from = device && [device.Client, device.Name].filter(Boolean).join(' on ');
      const says =
        guest && !device
          ? ['unknown', 'Not known yet', 'The next device that opens Lounge as ' + guest.name + ' reports it to the server.']
          : !guest && !own
            ? ['unknown', 'Checking', 'Asking the browser what renders WebGL 2.']
            : accelerated
              ? ['yes', 'Available', 'WebGL 2 is rendered by the GPU' + (gpu ? ': ' + gpu : '') + '.']
              : [
                  'no',
                  'Not available',
                  (gpu
                    ? 'WebGL 2 is rendered in software, on the CPU: ' + gpu + '. '
                    : 'The browser offers no hardware-accelerated WebGL 2. ') +
                    'Lounge shows a still background in place of a moving one. ' +
                    (guest
                      ? ''
                      : 'If this device has a GPU, turn on hardware acceleration in the browser or app, and check the graphics driver.'),
                ];
      return { guest, own, device, from, accelerated, says };
    }
    // The same in short, at the top of the page. Not a button, so it does not look like one.
    badge() {
      const { accelerated, says } = this.accelerated();
      return h(
        'span',
        { class: 'l-badge' + (accelerated ? ' l-has' : ''), key: 'badge' },
        availability(says[0]),
        h('span', null, 'Hardware Acceleration: ', h('b', null, says[1])),
      );
    }
    accelerationSettings() {
      const { guest, own, device, from, accelerated, says } = this.accelerated();
      return setting(
        'Hardware Acceleration',
        'Moving backgrounds need WebGL 2 with hardware acceleration: a GPU, and a browser or app that uses it.',
        h(
          'div',
          { class: 'l-fact l-gpu' + (accelerated ? ' l-has' : ''), key: 'gpu', role: 'status', 'aria-label': 'Hardware Acceleration' },
          availability(says[0]),
          h(
            'div',
            null,
            h(
              'h3',
              null,
              says[1] + (guest ? (device ? ' on the last connected device of ' + guest.name : '') : own ? ' on this device' : ''),
            ),
            h('p', null, says[2]),
            device &&
              h(
                'p',
                null,
                'Last connected: ' + joined([from, new Date(device.Seen).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })]),
              ),
          ),
        ),
      );
    }
    backgroundSettings() {
      const s = this.state,
        film = this.footage(),
        flat = s.back === 'none',
        // What this device cannot show can still be chosen for someone else.
        plain = s.plain && !s.guest,
        still = Object.values(look.parts).some((p) => p.film && p.film.picture),
        shows = !plain || s.back === 'none' || (s.back === 'film' && still) ? s.back : 'art';
      return [
        setting(
          'Background',
          plain && 'Only still backgrounds are available, because this device has no hardware-accelerated WebGL 2.',
          choices(
            'Background',
            BACKS.map((k) => [k, backName(k), null, plain && (k === 'daily' || (k === 'film' && !still))]),
            shows,
            (k) => this.setBack(k),
          ),
        ),
        setting(
          'Background Detail',
          s.guest
            ? 'Each device has its own, so it cannot be set for someone else.'
            : 'Reduce background video resolution or set to a still picture, improves performance when there is no hardware acceleration.',
          choices('Background Detail', DETAIL, s.detail, (detail) => this.setDetail(detail), s.plain || flat || s.guest),
        ),
        // Last on the page, because it is only there for some backgrounds and would move whatever is under it.
        !s.plain &&
          h(
            'div',
            { class: 'l-late', key: 'late' },
            s.back === 'daily' && this.daily.settings(),
            s.back === 'film' && film && credited(film, true) && setting('About This Background', credited(film, true)),
          ),
      ];
    }
    viewSettings() {
      const { view, posters } = this.state;
      return [
        setting(
          'Library View',
          null,
          choices(
            'Library View',
            VIEWS.map((v) => [v, v]),
            view,
            (v) => this.setState({ view: v, shown: PAGE }),
          ),
        ),
        setting(
          'Title Posters',
          null,
          choices(
            'Title Posters',
            [
              ['Full', 'Detailed'],
              ['Simple', 'Simple'],
            ],
            posters,
            (kind) => {
              trim(kind);
              this.setState({ posters: kind });
            },
          ),
        ),
        this.spacingSettings(),
      ];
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
          null,
          choices(
            'Sounds',
            // The loudest first.
            sounds.names.map((n) => [n, n]).reverse(),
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
            'Voice Lines',
            s.sound === 'Off' ? 'What the theme says out loud. Turn on Sounds to hear it.' : 'What the theme says out loud.',
            onOff(
              'Voice Lines',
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
          null,
          choices(
            'Animations',
            [
              ['Full', 'Full', 'Smooth movements, easy on the eyes'],
              ['Reduced', 'Reduced', 'Instant movements, fast responses'],
            ],
            s.motion,
            (motion) => {
              settle(motion);
              clips.prepare();
              this.setState({ motion });
            },
          ),
        ),
        brings.length > 0 &&
          setting(
            'Clips From The Theme',
            lively
              ? 'Short videos ' + spoken(brings) + '. ' + (touched() ? 'A tap skips one.' : 'A click or a key skips one.')
              : 'Reduced animations leaves them out.',
            onOff(
              'Clips From The Theme',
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
    clickSettings() {
      const { single, wait } = this.state,
        seconds = (wait / 1000).toFixed(1);
      return setting(
        'Double Click Protection',
        'For anyone who clicks twice out of habit. Everything in Lounge takes one click, and this ignores the second.',
        onOff('Double Click Protection', single, (on) => this.setState({ single: on })),
        h(
          'div',
          { class: 'l-range l-wait' + (single ? '' : ' l-unused'), key: 'range' },
          h('span', null, 'Ignore for'),
          slider({
            'aria-label': 'How long a second click is ignored',
            'aria-valuetext': seconds + ' seconds',
            max: (WAIT.most - WAIT.least) / WAIT.step,
            value: (wait - WAIT.least) / WAIT.step,
            disabled: !single,
            onInput: (e) => this.setState({ wait: WAIT.least + WAIT.step * e.target.value }),
          }),
          h('span', { class: 'l-seconds' }, seconds + ' seconds'),
        ),
      );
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
        'Change Settings For...',
        !guest
          ? 'Choose a person to set their theme and options. Your own come back when you leave the settings.'
          : guest.fresh
            ? 'Nothing is set for ' + guest.name + ' yet. Press a theme to set it, even the one already marked.'
            : 'You are changing the choices of ' + guest.name + ', who sees them the next time they open Lounge.',
        choices(
          'Change Settings For...',
          [['', 'Me']].concat(folk.filter((u) => u.id !== this.props.userId).map((u) => [u.id, u.name])),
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
