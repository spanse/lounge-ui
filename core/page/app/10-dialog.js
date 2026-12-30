// A window over everything else, such as a question. Tab stays in it, and Escape, Back or a click beside it closes it.
class Dialog extends Component {
  constructor() {
    super();
    this.box = createRef();
    this.shut = () => this.props.onClose();
    this.hold = (e) => {
      if (e.key !== 'Tab') return;
      const all = Array.from(this.box.current.querySelectorAll('button:not(:disabled),input,a')),
        at = all.indexOf(document.activeElement);
      if (at >= 0 && at !== (e.shiftKey ? 0 : all.length - 1)) return;
      all[e.shiftKey ? all.length - 1 : 0].focus();
      e.preventDefault();
    };
  }
  componentDidMount() {
    this.had = document.activeElement;
    if (closeMenu) closeMenu();
    closeMenu = this.shut;
    addEventListener('keydown', this.hold, true);
    this.box.current.querySelector(this.props.first || 'button').focus();
  }
  componentWillUnmount() {
    if (closeMenu === this.shut) closeMenu = null;
    removeEventListener('keydown', this.hold, true);
    if (this.had && this.had.isConnected) this.had.focus();
  }
  // asks: whether it is a question, which has to be answered.
  render({ name, asks, cls, children }) {
    return h(
      'div',
      {
        class: 'l-ask',
        // Not when text is selected from the inside out.
        onMouseDown: (e) => (this.beside = e.target === e.currentTarget),
        onClick: (e) => this.beside && e.target === e.currentTarget && this.shut(),
      },
      h(
        'div',
        {
          class: 'l-box' + (cls ? ' ' + cls : ''),
          ref: this.box,
          role: asks ? 'alertdialog' : 'dialog',
          'aria-modal': 'true',
          'aria-labelledby': 'l-ask',
        },
        h('h2', { id: 'l-ask' }, name),
        children,
      ),
    );
  }
}
