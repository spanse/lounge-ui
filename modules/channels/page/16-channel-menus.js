// The menus of the buttons under a channel are Jellyfin's own. Here each one opens upward out of the button that was pressed, and so
// does a second menu that follows it, such as for secondary subtitles. Over a film they are higher, as the timeline is in between.
const upward = {
  button: null, // the one that was pressed last
  pressed(e) {
    const button = e.target.closest && e.target.closest('#videoOsdPage .buttons button');
    if (button) upward.button = button;
  },
  // Something was added to the page, and has not been seen yet.
  added() {
    const menu = [...document.querySelectorAll('.actionSheet:not(.l-upward)')].pop();
    if (!menu || !upward.button || !upward.button.offsetWidth) return;
    // Options is only on the way to the menu for the quality.
    if (document.documentElement.classList.contains('lounge-grading') && menu.querySelector('[data-id="quality"]')) return;
    menu.classList.add('l-upward');
    upward.place(menu);
    // Jellyfin waits for the end of an animation, so there always is one.
    menu.style.animationName = calm ? 'fadein' : 'l-upward';
    menu.style.animationDuration = '0.22s';
  },
  place(menu) {
    const set = (name, value) => menu.style.setProperty(name, value, 'important'),
      from = upward.button.getBoundingClientRect(),
      middle = from.left + from.width / 2,
      gap = 10;
    // On a phone it is as wide as the screen until now, so this comes before it is measured.
    set('left', '0');
    set('right', 'auto');
    const width = menu.offsetWidth,
      left = Math.max(10, Math.min(innerWidth - width - 10, middle - width / 2));
    set('left', left + 'px');
    set('bottom', innerHeight - from.top + gap + 'px');
    set('max-height', from.top - gap - (innerHeight < 500 ? 10 : 96) + 'px');
    menu.style.transformOrigin = middle - left + 'px calc(100% + ' + gap + 'px)';
  },
  // A phone was turned, or the window has another size: the open menu goes along with its button, once that is in its new place.
  resized() {
    requestAnimationFrame(() => {
      if (upward.button && upward.button.offsetWidth) document.querySelectorAll('.actionSheet.l-upward').forEach(upward.place);
    });
  },
  listen(on) {
    document[on ? 'addEventListener' : 'removeEventListener']('click', upward.pressed, true);
    window[on ? 'addEventListener' : 'removeEventListener']('resize', upward.resized);
    upward.button = null;
    if (upward.watcher) upward.watcher.disconnect();
    upward.watcher = on ? new MutationObserver(upward.added) : null;
    if (on) upward.watcher.observe(document.body, { childList: true });
  },
};
