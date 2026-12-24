const WEB_PLAYER =
  'has Lounge’s controls. The server may have to convert more films, for example those in HEVC or with DTS sound, and a slow server can then stutter.';
const NATIVE_PLAYER = 'plays more films as they are, with less work for the server. It has the app’s own controls, without the theme.';
// Lounge's own settings.
extend(
  App,
  class {
    prefs() {
      const s = this.state,
        film = this.footage();
      const backs = BACKS.map((k) => [k, backName(k)]);
      const options = (label, list, now, onPick, off) =>
        h(
          'div',
          { class: 'seg' + (off ? ' off' : ''), role: 'group', 'aria-label': label },
          list.map(([k, name]) =>
            h(
              'button',
              { key: k, class: now === k ? 'on' : '', disabled: off, 'aria-pressed': String(now === k), onClick: () => onPick(k) },
              name,
            ),
          ),
        );
      const onOff = (label, now, onPick, off) =>
        options(
          label,
          [
            [true, 'On'],
            [false, 'Off'],
          ],
          now,
          onPick,
          off,
        );
      const brings = [
        look.clips.intro && 'One while Lounge starts.',
        look.clips.play && 'One when something is played.',
        look.clips.change && 'One on the way to another category.',
      ].filter(Boolean);
      const { guest, folk } = s;
      return [
        !s.phone && h('header', { class: 'bar', key: 'bar' }, h('h1', null, guest ? 'Settings for ' + guest.name : 'Lounge settings')),
        h(
          'div',
          { class: 'scroll tuning', key: 'tuning' },
          h(
            'div',
            { class: 'list glass' },
            s.admin &&
              folk &&
              folk.length > 1 &&
              h(
                'section',
                { key: 'whose' },
                h('h2', null, 'Whose settings'),
                h(
                  'div',
                  { class: 'themes l-folk', role: 'group', 'aria-label': 'Whose settings' },
                  [{ id: null, name: 'Mine' }].concat(folk.filter((u) => u.id !== this.props.userId)).map((u) =>
                    h(
                      'button',
                      {
                        key: u.id || 'mine',
                        class: 'hv' + ((guest ? guest.id : null) === u.id ? ' on' : ''),
                        'aria-pressed': String((guest ? guest.id : null) === u.id),
                        disabled: !!s.changing,
                        onClick: () => (guest ? guest.id : null) !== u.id && this.become(u.id ? u : null),
                      },
                      u.name,
                    ),
                  ),
                ),
                h(
                  'p',
                  null,
                  guest && guest.fresh
                    ? 'Nothing is set for ' + guest.name + ' yet. Press a theme to set it, even the one already marked.'
                    : guest
                      ? 'Everything below is saved for ' +
                        guest.name +
                        ', who sees it the next time Lounge opens there. Your own settings come back when you leave this page.'
                      : 'Choose a person to set their theme and options.',
                ),
              ),
            h(
              'section',
              { key: 'looks', class: 'l-looks' },
              h('h2', null, 'Theme'),
              wardrobe(
                s,
                (id) => this.dress(id),
                () => this.give(),
              ),
            ),
            h(
              'section',
              null,
              h('h2', null, 'Background'),
              s.plain
                ? [
                    h('p', { key: 'plain' }, 'This device cannot show moving backgrounds.'),
                    options(
                      'Background',
                      backs.filter(([k]) => k === 'art' || k === 'none'),
                      s.back === 'none' ? 'none' : 'art',
                      (k) => this.setBack(k),
                    ),
                  ]
                : [
                    options('Background', backs, s.back, (k) => this.setBack(k)),
                    s.back === 'film' &&
                      h(
                        'p',
                        { key: 'film' },
                        film
                          ? credited(film, true) + 'Each part of the library has its own.'
                          : 'Slowly moving light. Each part of the library has its own colours.',
                      ),
                    s.back === 'art' && h('p', { key: 'art' }, 'The background changes with the title you choose.'),
                    s.back === 'none' && h('p', { key: 'none' }, 'A plain colour gradient. Each part of the library has its own colour.'),
                    s.back !== 'art' &&
                      s.back !== 'none' &&
                      h('button', { key: 'only', class: 'hv plain', onClick: () => this.watch('asked') }, 'Show only the background'),
                  ],
            ),
            !s.plain && s.back === 'daily' && this.daily.settings(),
            h(
              'section',
              null,
              h('h2', null, 'Clutter'),
              h(
                'div',
                { class: 'l-range' },
                h('span', null, 'Less'),
                slider({
                  'aria-label': 'Clutter',
                  max: ROOM,
                  value: s.clutter,
                  onInput: (e) => this.setState({ clutter: +e.target.value }),
                }),
                h('span', null, 'More'),
              ),
              h(
                'p',
                null,
                'Less leaves more empty space and shows fewer titles at once. On the Bookshelf, the cases also lean to the side. Text and buttons keep their size.',
              ),
            ),
            h(
              'section',
              null,
              h('h2', null, 'Performance'),
              h('p', null, 'Background detail'),
              options(
                'Background detail',
                DETAIL.map(([k]) => [k, k]),
                s.detail,
                (detail) => this.setDetail(detail),
                s.plain || s.back === 'none' || !!guest,
              ),
              h(
                'p',
                null,
                guest
                  ? 'Set on each computer by itself.'
                  : s.back === 'none'
                    ? 'There is no background to lighten.'
                    : DETAIL.find(([k]) => k === s.detail)[1],
              ),
              h('p', null, 'Posters in Flow'),
              options(
                'Posters in Flow',
                [
                  ['Full', 'Full'],
                  ['Simple', 'Simple'],
                ],
                s.posters,
                (posters) => {
                  trim(posters);
                  this.setState({ posters });
                },
              ),
              h('p', null, 'Simple leaves out the shaped edges, the shine and the floating.'),
            ),
            !guest &&
              ownPlayer.choice() &&
              h(
                'section',
                { key: 'player' },
                h('h2', null, 'Player'),
                options(
                  'Player',
                  [
                    ['Web', 'Web player'],
                    ['Native', 'Native player'],
                  ],
                  s.player || ownPlayer.usual,
                  (player) => {
                    ownPlayer.mine = player;
                    this.setState({ player });
                  },
                ),
                h('p', null, h('b', null, 'Web player: '), WEB_PLAYER),
                h('p', null, h('b', null, 'Native player: '), NATIVE_PLAYER),
              ),
            h(
              'section',
              null,
              h('h2', null, 'Sounds'),
              options(
                'Sounds',
                sounds.names.map((n) => [n, n]),
                s.sound,
                (sound) => {
                  sounds.level = sound;
                  this.setState({ sound });
                  if (sound !== 'Off') sounds.say('open');
                },
              ),
              look.speaks && h('p', { key: 'lines' }, 'Voice lines'),
              look.speaks &&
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
            h(
              'section',
              null,
              h('h2', null, 'Animations'),
              options(
                'Animations',
                [
                  ['Full', 'Full'],
                  ['Reduced', 'Reduced'],
                ],
                s.motion,
                (motion) => {
                  settle(motion);
                  clips.prepare();
                  this.setState({ motion });
                },
              ),
              brings.length > 0 && h('p', { key: 'clips' }, 'Clips from the theme'),
              brings.length > 0 &&
                onOff(
                  'Clips from the theme',
                  s.clips,
                  (on) => {
                    clips.on = on;
                    clips.prepare();
                    this.setState({ clips: on });
                  },
                  !this.lively(),
                ),
              brings.length > 0 &&
                h(
                  'p',
                  { key: 'which' },
                  this.lively()
                    ? brings.join(' ') + (touched() ? ' A tap skips a clip.' : ' A click or a key skips a clip.')
                    : 'Reduced animations leaves them out.',
                ),
              look.clips.intro &&
                h(
                  'button',
                  { key: 'intro', class: 'hv plain', disabled: !s.clips || !this.lively(), onClick: () => clips.intro() },
                  'Show the intro',
                ),
            ),
          ),
        ),
      ];
    }
  },
);
