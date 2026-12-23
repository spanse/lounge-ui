// How Lounge moves from one page to the next. The page being left is copied, and the copy moves away while the new page
// arrives underneath. Only positions, sizes and transparency change, so the graphics card does the work.
window.LoungeMoves = (function () {
  'use strict';
  const SOFT = 'cubic-bezier(.2,.8,.2,1)';
  let box = null,
    busyUntil = 0,
    iris = null;
  const animate = (el, frames, o) => {
    busyUntil = Math.max(busyUntil, performance.now() + o.duration + (o.delay || 0) + 60);
    return el.animate(frames, { easing: SOFT, fill: 'backwards', ...o });
  };
  const onScreen = (r) => r.width > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
  const middle = (r) => [r.left + r.width / 2, r.top + r.height / 2];
  // A case on the Bookshelf may lean, and keeps doing so while it moves.
  const leaning = (el) => (el.style.transform ? ' ' + el.style.transform : '');
  const byId = (root, id) =>
    Array.from(root.querySelectorAll('[data-id="' + id + '"]'))
      .map((el) => el.querySelector('.poster'))
      .find((p) => p && onScreen(p.getBoundingClientRect()));
  // Where one box must be moved to, and how much it must grow, to cover another.
  const cover = (r, to) => {
    if (!r.width || !to.width) return 'none';
    const a = middle(r),
      b = middle(to);
    return 'translate(' + (b[0] - a[0]) + 'px,' + (b[1] - a[1]) + 'px) scale(' + to.width / r.width + ')';
  };

  const api = {
    mount(el) {
      box = el;
    },
    get running() {
      return performance.now() < busyUntil;
    },
    // How much of an element can be seen while things move, so the glass behind it fades along with it.
    seen(el) {
      if (!api.running) return 1;
      let all = 1;
      for (let e = el; e && e.id !== 'lounge'; e = e.parentElement) all *= +getComputedStyle(e).opacity;
      return all;
    },
    // A copy of the page as it is now, and where the poster of the title concerned is on it.
    copy(main, id) {
      const page = main.cloneNode(true),
        a = main.querySelectorAll('img'),
        b = page.querySelectorAll('img');
      page.classList.add('leaving');
      page.setAttribute('aria-hidden', 'true');
      page.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
      a.forEach((img, i) => {
        if (onScreen(img.getBoundingClientRect())) {
          b[i].decoding = 'sync';
          b[i].loading = 'eager';
        } else b[i].remove();
      });
      const parts = '.scroll,.title,.rail,.finds,.kinds',
        to = page.querySelectorAll(parts),
        scrolls = Array.from(main.querySelectorAll(parts), (el, i) => [to[i], el.scrollTop, el.scrollLeft]);
      const poster = id && byId(main, id),
        img = poster && poster.querySelector('img');
      return {
        page,
        scrolls,
        from: poster && poster.getBoundingClientRect(),
        twin: poster && page.querySelectorAll('.poster')[Array.from(main.querySelectorAll('.poster')).indexOf(poster)],
        src: img && (img.currentSrc || img.src),
      };
    },
    place(copy) {
      copy.page.querySelectorAll('.bar').forEach((el) => {
        el.style.visibility = 'hidden';
      });
      box.querySelectorAll('.leaving').forEach((el) => el.remove());
      box.appendChild(copy.page);
      copy.scrolls.forEach(([el, top, left]) => {
        el.scrollTop = top;
        el.scrollLeft = left;
      });
    },
    away(copy, frames, duration) {
      animate(copy.page, frames, { duration, fill: 'both', easing: 'ease-out' });
      setTimeout(() => copy.page.remove(), duration + 30);
    },
    // From one part of the library to another. way: 1 when the new one is further down the menu, -1 when further up.
    turn(copy, main, way) {
      copy.page.querySelectorAll('.seg,.letters,.arrow').forEach((el) => {
        el.style.visibility = 'hidden';
      });
      api.place(copy);
      api.away(
        copy,
        [
          { opacity: 1, transform: 'none' },
          { opacity: 0, transform: 'translateY(' + -way * 70 + 'px)' },
        ],
        180,
      );
      main.querySelectorAll('.bar h1,.msg').forEach((el) =>
        animate(
          el,
          [
            { opacity: 0, transform: 'translateY(' + way * 34 + 'px)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 420 },
        ),
      );
    },
    // The posters of a new page arrive one after another.
    deal(real, way) {
      const cards = real.querySelectorAll('.slide'),
        wide = innerWidth,
        still = [];
      if (cards.length) {
        const row = middle(real.getBoundingClientRect())[0];
        cards.forEach((c) => {
          const r = c.getBoundingClientRect();
          if (onScreen(r)) still.push([c.querySelector('.poster'), (middle(r)[0] - row) / c.offsetWidth]);
        });
        still.forEach(([p, d]) =>
          animate(
            p,
            [
              { opacity: 0, transform: 'translate(' + -d * 34 + '%,' + way * 9 + '%) scale(.8)' },
              { opacity: 1, transform: 'none' },
            ],
            { duration: 520, delay: Math.abs(d) * 42 },
          ),
        );
        const cap = real.querySelector('.cap');
        if (cap)
          animate(
            cap,
            [
              { opacity: 0, transform: 'translateY(' + way * 22 + 'px)' },
              { opacity: 1, transform: 'none' },
            ],
            { duration: 440, delay: 60 },
          );
        return;
      }
      real.querySelectorAll('.tile,.line,.l-spine').forEach((el) => {
        const r = el.getBoundingClientRect();
        if (onScreen(r)) still.push([el, r]);
      });
      still.forEach(([el, r]) =>
        animate(
          el,
          [
            {
              opacity: 0,
              transform: (el.classList.contains('line') ? 'translateX(30px)' : 'translateY(' + way * 46 + 'px) scale(.94)') + leaning(el),
            },
            { opacity: 1, transform: leaning(el) || 'none' },
          ],
          { duration: 420, delay: (r.top / innerHeight) * 190 + (r.left / wide) * 90 },
        ),
      );
    },
    // Into a title: its poster travels from where it was picked to its place on the title's own page.
    open(copy, main) {
      const poster = main.querySelector('.title>.poster'),
        panel = main.querySelector('.panel');
      if (copy.twin) copy.twin.style.visibility = 'hidden';
      api.place(copy);
      api.away(
        copy,
        [
          { opacity: 1, transform: 'none' },
          { opacity: 0, transform: 'scale(1.05)' },
        ],
        260,
      );
      if (panel)
        animate(
          panel,
          [
            { opacity: 0, transform: 'translateX(70px)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 480, delay: 70 },
        );
      if (!poster) return;
      // It floats in place once it is there. The browser only lets the graphics card move an
      // element that has one movement at a time, and with both the poster stops whenever the page is busy.
      poster.style.animation = 'none';
      const land = (e) => {
        e.target.cancel();
        poster.style.zIndex = '';
        poster.style.animation = '';
      };
      if (!copy.from) {
        animate(
          poster,
          [
            { opacity: 0, transform: 'translateX(-40px)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 440 },
        ).onfinish = land;
        return;
      }
      // The small picture is already here, so it stands in until the large one has loaded.
      if (copy.src) {
        poster.style.backgroundImage = 'url("' + copy.src + '")';
        poster.style.backgroundSize = 'cover';
      }
      poster.style.zIndex = 5;
      animate(poster, [{ transform: cover(poster.getBoundingClientRect(), copy.from) }, { transform: 'translateY(-5px)' }], {
        duration: 540,
        easing: 'cubic-bezier(.3,.85,.25,1)',
      }).onfinish = land;
    },
    // And back again.
    shut(copy, main, id) {
      api.place(copy);
      const poster = copy.page.querySelector('.title>.poster'),
        panel = copy.page.querySelector('.panel'),
        home = byId(main, id);
      if (!poster || !panel || !home) {
        api.away(
          copy,
          [
            { opacity: 1, transform: 'none' },
            { opacity: 0, transform: 'translateX(50px)' },
          ],
          240,
        );
        return;
      }
      const long = 440;
      animate(
        panel,
        [
          { opacity: 1, transform: 'none' },
          { opacity: 0, transform: 'translateX(70px)' },
        ],
        { duration: 230, fill: 'both', easing: 'ease-out' },
      );
      animate(poster, [{ transform: 'none' }, { transform: cover(poster.getBoundingClientRect(), home.getBoundingClientRect()) }], {
        duration: long,
        fill: 'both',
        easing: 'cubic-bezier(.3,.85,.25,1)',
      });
      animate(home, [{ opacity: 0 }, { opacity: 0, offset: 0.99 }, { opacity: 1 }], { duration: long, easing: 'linear' });
      setTimeout(() => copy.page.remove(), long + 20);
    },
    // To a page beside this one, such as Curator or the settings, and back.
    slide(copy, main, way) {
      api.place(copy);
      api.away(
        copy,
        [
          { opacity: 1, transform: 'none' },
          { opacity: 0, transform: 'translateX(' + -way * 90 + 'px)' },
        ],
        240,
      );
      animate(
        main,
        [
          { opacity: 0, transform: 'translateX(' + way * 90 + 'px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 440 },
      );
    },
    // Where every poster that can be seen is, and then its way to where a new order puts it.
    places(main) {
      const all = new Map();
      main.querySelectorAll('.tile,.line,.l-spine').forEach((el) => {
        const r = el.getBoundingClientRect();
        if (onScreen(r)) all.set(el, r);
      });
      return all;
    },
    sort(main, places) {
      const now = Array.from(main.querySelectorAll('.tile,.line,.l-spine'), (el) => [el, el.getBoundingClientRect()]);
      now.forEach(([el, r]) => {
        const was = places.get(el);
        if (!was && !onScreen(r)) return;
        // Long distances are shortened, so a poster never crosses more than a screen.
        const x = was && was.left - r.left,
          y = was && Math.max(-innerHeight, Math.min(innerHeight, was.top - r.top));
        if (was && !x && !y) return;
        animate(
          el,
          was
            ? [{ transform: 'translate(' + x + 'px,' + y + 'px)' + leaning(el) }, { transform: leaning(el) || 'none' }]
            : [{ opacity: 0 }, { opacity: 1 }],
          {
            duration: 620,
            easing: 'cubic-bezier(.4,0,.15,1)',
          },
        );
      });
    },
    // Another season's episodes slide in where the last ones were.
    swap(row) {
      animate(
        row,
        [
          { opacity: 0, transform: 'translateX(60px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 420 },
      );
    },
    // An episode's picture travels from the row to its larger place underneath.
    lift(pic, row) {
      animate(pic, [{ transform: cover(pic.getBoundingClientRect(), row.getBoundingClientRect()) }, { transform: 'none' }], {
        duration: 520,
        easing: 'cubic-bezier(.3,.85,.25,1)',
      }).onfinish = (e) => e.target.cancel();
    },
    // Scrolls a page, with whatever else has to keep step with it. Turning the wheel takes over from it.
    glide(page, to, duration, each, done) {
      const from = page.scrollTop,
        began = performance.now(),
        turn = (page.gliding = {});
      let mine = true;
      const wheel = () => {
        mine = false;
      };
      page.addEventListener('wheel', wheel, { passive: true });
      busyUntil = Math.max(busyUntil, began + duration + 60);
      const step = (now) => {
        const t = Math.max(0, Math.min(1, (now - began) / duration)),
          part = 1 - Math.pow(1 - t, 3);
        if (mine && page.gliding === turn) page.scrollTop = from + (to - from) * part;
        if (each) each(part);
        if (t < 1) {
          requestAnimationFrame(step);
          return;
        }
        page.removeEventListener('wheel', wheel);
        if (done) done();
      };
      requestAnimationFrame(step);
    },
    // And back to its place in the row. A copy does the travelling, so another episode can open meanwhile. The page scrolls
    // back up by the same clock, so the picture goes straight to where the row will be.
    putBack(spot, ghost, row, last) {
      const was = spot.firstElementChild;
      if (!was) return;
      const copy = was.cloneNode(true),
        pic = copy.querySelector('.pic'),
        words = copy.querySelector('.l-story'),
        acts = copy.querySelector('.acts'),
        page = spot.closest('.title'),
        home = row && row.getBoundingClientRect(),
        img = row && row.querySelector('img'),
        away = [{ opacity: 1 }, { opacity: 0 }];
      copy.setAttribute('aria-hidden', 'true');
      // The space stays until the page has scrolled back up, so that nothing jumps.
      const held = (spot.held = last ? {} : null);
      spot.style.minHeight = last ? was.offsetHeight + 'px' : '';
      ghost.appendChild(copy);
      if (words) {
        words.style.animation = 'none';
        animate(words, away, { duration: 180, fill: 'both' });
      }
      animate(acts, away, { duration: 180, fill: 'both' });
      let each = null;
      if (home && home.width && onScreen(home)) {
        const r = pic.getBoundingClientRect(),
          a = middle(r),
          b = middle(home);
        pic.style.willChange = 'transform';
        if (img) img.style.opacity = 0.2;
        each = (part) => {
          pic.style.transform =
            'translate(' +
            (b[0] - a[0]) * part +
            'px,' +
            (b[1] - a[1]) * part +
            'px) scale(' +
            (1 + (home.width / r.width - 1) * part) +
            ')';
        };
      } else animate(pic, away, { duration: 180, fill: 'both' });
      api.glide(page, last ? 0 : page.scrollTop, 460, each, () => {
        copy.remove();
        if (img) img.style.opacity = '';
        if (held && spot.held === held) spot.style.minHeight = '';
      });
    },
    // Playing something: the page darkens outwards from the button that was pressed.
    dark(x, y, name) {
      api.light(true);
      iris = document.createElement('div');
      iris.className = 'iris';
      const p = document.createElement('p');
      p.textContent = name || '';
      iris.appendChild(p);
      box.appendChild(iris);
      const at = ' at ' + x + 'px ' + y + 'px)',
        full = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
      iris.shapes = ['circle(' + full + 'px' + at, 'circle(0px' + at];
      animate(iris, [{ clipPath: iris.shapes[1] }, { clipPath: iris.shapes[0] }], { duration: 620, easing: 'cubic-bezier(.6,0,.3,1)' });
      animate(
        p,
        [
          { opacity: 0, transform: 'scale(.94)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 600, delay: 260 },
      );
    },
    // Fades the page back in after playback.
    light(now) {
      const el = iris;
      iris = null;
      if (!el) return;
      if (now) {
        el.remove();
        return;
      }
      el.firstChild.style.opacity = 0;
      animate(el, [{ clipPath: el.shapes[0] }, { clipPath: el.shapes[1] }], {
        duration: 460,
        fill: 'both',
        easing: 'cubic-bezier(.4,0,.3,1)',
      });
      setTimeout(() => el.remove(), 480);
    },
  };
  return api;
})();
