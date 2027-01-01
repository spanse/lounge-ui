// Small menus, and scrolling with the mouse wheel.
let closeMenu = null; // the open menu, so Escape and clicks elsewhere can close it
// The mouse wheel in the desktop app, where the page would otherwise jump a step at a time: each step glides into the next.
// Browsers do this themselves, unless Windows is set to show fewer animations.
const jumpy = !!window.jmpInfo || matchMedia('(prefers-reduced-motion: reduce)').matches;
let gliding = null;
function glide(e) {
  if (e.defaultPrevented || e.ctrlKey || e.shiftKey || !e.deltaY || calm) return;
  let box = e.target;
  while (
    box &&
    !(
      box.matches('.scroll,.title,.menu,.finds,.kinds,.found ul,.matches,.pop,.info,.l-guide,.l-queue-rows') &&
      box.scrollHeight > box.clientHeight + 1
    )
  )
    box = box.id === 'lounge' ? null : box.parentElement;
  if (!box) return;
  e.preventDefault();
  const g = gliding && gliding.box === box ? gliding : { box, at: box.scrollTop, to: box.scrollTop, set: box.scrollTop };
  const end = () => box.scrollHeight - box.clientHeight;
  g.to = Math.max(0, Math.min(end(), g.to + e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? box.clientHeight : 1)));
  if (g === gliding) return;
  gliding = g;
  let last = performance.now();
  const move = (now) => {
    if (gliding !== g) return;
    // Something else has moved it, such as the scroll bar or a letter. Continue from there.
    if (Math.abs(box.scrollTop - g.set) > 2 || !box.isConnected) {
      gliding = null;
      return;
    }
    g.at += (g.to - g.at) * (1 - Math.exp(-Math.min(50, Math.max(1, now - last)) / 65));
    last = now;
    if (Math.abs(g.to - g.at) < 0.5) {
      box.scrollTop = g.to;
      gliding = null;
      return;
    }
    box.scrollTop = g.at;
    g.set = box.scrollTop;
    requestAnimationFrame(move);
  };
  requestAnimationFrame(move);
}

// A slider. Its handle is held like a button, and sounds like one: when it is taken, at every step, and when it is let go.
const filled = (el) => el.style.setProperty('--at', el.value / Math.max(1, el.max));
const slider = ({ value, max, onInput, ref, ...more }) =>
  h('input', {
    type: 'range',
    ref,
    min: 0,
    max,
    value,
    style: { '--at': value / Math.max(1, max) },
    onPointerDown: () => sounds.tap(),
    onPointerUp: () => sounds.tap(),
    onInput: (e) => {
      filled(e.target);
      sounds.step();
      onInput(e);
    },
    ...more,
  });

// On a phone a menu is outside the page that it was opened from, where nothing can cut it off or be drawn over it.
class Sheet extends Component {
  constructor() {
    super();
    this.draw = () => render(this.props.children, this.at);
  }
  componentDidMount() {
    this.at = document.createElement('div');
    this.at.className = 'l-sheet';
    document.querySelector('#lounge .l-phone').appendChild(this.at);
    this.draw();
  }
  componentDidUpdate() {
    this.draw();
  }
  componentWillUnmount() {
    render(null, this.at);
    this.at.remove();
  }
  render() {
    return null;
  }
}

class Menu extends Component {
  constructor() {
    super();
    this.state = { on: false };
    this.box = createRef();
    this.shut = () => {
      this.setState({ on: false });
      if (closeMenu === this.shut) closeMenu = null;
      removeEventListener('mousedown', this.away, true);
      removeEventListener('resize', this.place);
    };
    this.place = () => this.componentDidUpdate();
    this.away = (e) => {
      if (e.target.closest && e.target.closest('.l-sheet')) return;
      if (!this.box.current || !this.box.current.contains(e.target)) this.shut();
    };
  }
  componentWillUnmount() {
    if (this.state.on) this.shut();
  }
  componentDidUpdate() {
    const pop = this.state.on && this.box.current.querySelector('.pop');
    if (!pop) return;
    // Keep the menu on screen in smaller windows.
    pop.style.marginLeft = pop.style.maxHeight = '';
    // On a phone it slides up from the bottom, in the same place whichever button opened it.
    if (handheld()) return;
    const box = this.box.current.getBoundingClientRect();
    if (this.props.beside) {
      // As high as its button, where there is room for all of it below the bar at the top.
      const least = 88,
        most = window.innerHeight - 16;
      pop.style.left = this.box.current.closest('.side').getBoundingClientRect().right + 14 + 'px';
      pop.style.maxHeight = most - least + 'px';
      pop.style.top = Math.max(least, Math.min(box.top, most - pop.offsetHeight)) + 'px';
      return;
    }
    // The page of a title scrolls, and a menu that went past its edge would make it scroll sideways too.
    const page = this.box.current.closest('.title'),
      edge = page ? page.getBoundingClientRect().left + page.clientWidth : window.innerWidth - 16,
      // It is still growing as it opens, so this goes by the size that it will have.
      over = box.left + pop.offsetLeft + pop.offsetWidth - edge,
      room = this.props.up ? box.top - 22 : window.innerHeight - box.top - pop.offsetTop - 16;
    if (over > 0) pop.style.marginLeft = -over + 'px';
    // Seven rows, or as many as fit.
    pop.style.maxHeight = Math.max(140, Math.min(this.props.tall ? 760 : 344, room)) + 'px';
  }
  flip() {
    if (this.state.on) {
      this.shut();
      return;
    }
    if (closeMenu) closeMenu();
    closeMenu = this.shut;
    addEventListener('mousedown', this.away, true);
    addEventListener('resize', this.place);
    if (this.props.onOpen) this.props.onOpen();
    this.setState({ on: true });
  }
  // up: it opens upward, for a button with nothing but the edge of the window below it. beside: next to the menu on the left, for a
  // button in there.
  render({ label, name, cls, children, off, up, beside }, { on }) {
    return h(
      'div',
      { class: 'drop', ref: this.box },
      h(
        'button',
        {
          class: 'second hv ' + (cls || ''),
          'aria-label': name,
          title: name,
          'aria-haspopup': 'true',
          'aria-expanded': String(on),
          disabled: off,
          onClick: () => this.flip(),
        },
        label,
      ),
      on &&
        (handheld()
          ? h(Sheet, null, [
              h('div', { key: 'dim', class: 'l-dim', onClick: this.shut }),
              h(
                'div',
                { key: 'pop', class: 'pop', role: 'group', 'aria-label': name },
                h('p', { class: 'l-asks' }, name.split(': ')[0]),
                children(this.shut),
              ),
            ])
          : h(
              'div',
              { class: 'pop' + (up ? ' l-up' : beside ? ' l-beside' : ''), role: 'group', 'aria-label': name },
              children(this.shut),
            )),
    );
  }
}
// about: what else is said of an option, at the end of its row. beside: a button of its own, next to it.
const Choice = ({ name, value, options, onPick, strong }) => {
  const now = options.find((o) => o.v === value) || options[0];
  return h(
    Menu,
    { name: name + ': ' + now.t, cls: 'pick' + (strong ? ' l-strong' : ''), label: [h('span', null, now.t), icon('down', 18)] },
    (shut) =>
      options.map((o) => {
        const row = h(
          'button',
          {
            key: o.v,
            class: 'hv' + (o.about ? ' l-said' : '') + (o === now ? ' on' : ''),
            'aria-pressed': String(o === now),
            onClick: () => {
              shut();
              onPick(o.v);
            },
          },
          o.about ? [h('span', null, o.t), h('span', { class: 'n' }, o.about)] : o.t,
        );
        return o.beside ? h('div', { key: o.v, class: 'l-with' }, row, o.beside) : row;
      }),
  );
};

// A choice with its name beside it, so that it is clear what is being chosen. It is a button even with one thing to choose.
const Field = ({ name, pic, ...choice }) =>
  h('div', { class: 'l-field' }, h('span', { class: 'l-name' }, pic && icon(pic, 18), name), h(Choice, { name, ...choice }));
