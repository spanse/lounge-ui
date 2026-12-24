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

  // Sorting. Everything here moves what is on the page itself, and nothing on it changes until it has left.
  const OUT = 520,
    IN = 640,
    LEAVE = 'cubic-bezier(.45,0,.8,.55)';
  let sorting = [];
  const titles = (pane) => Array.from(pane.querySelectorAll('.tile,.line,.l-spine'));
  const meets = (r, room) => r.width > 0 && r.bottom > room.top && r.top < room.bottom && r.right > room.left && r.left < room.right;
  // Resolves at the end of a movement. Animation.finished would do the same, but Jellyfin Media Player does not have it.
  const ended = (a) =>
    new Promise((done, stopped) => {
      a.onfinish = done;
      a.oncancel = stopped;
    });
  const shuffle = (a) => {
    sorting.push(a);
    return a;
  };
  // Always the same for the same title, from -1 to 1.
  const whim = (el) => {
    let n = 7;
    for (const c of el.dataset.id || el.getAttribute('aria-label') || el.textContent) n = (n * 31 + c.charCodeAt(0)) % 9973;
    return (n % 201) / 100 - 1;
  };
  // When each line of the list starts: one after the other from the edge inwards, sooner and sooner after the one before.
  const inTurn = (lines, edge) => {
    const order = lines.map(([el, r]) => [el, Math.abs(edge - middle(r)[1])]).sort((a, b) => a[1] - b[1]),
      last = order.length - 1,
      long = Math.min(340, last * 100);
    return new Map(order.map(([el], n) => [el, last ? long * (1 - Math.pow(1 - n / last, 2)) : 0]));
  };
  // Where a title goes to be out of sight, past the nearest edge, each in a direction of its own. Lines of the list go
  // straight up or down instead. What sticks out of a title, such as its shadow, has to be out of sight as well.
  const beyond = (all, room) => {
    const half = (room.top + room.bottom) / 2,
      wide = room.right - room.left,
      up = all.filter(([, r]) => middle(r)[1] < half),
      down = all.filter(([, r]) => middle(r)[1] >= half),
      far = [room.top - Math.max(...up.map(([, r]) => r.bottom)) - 90, room.bottom - Math.min(...down.map(([, r]) => r.top)) + 90],
      turns = [inTurn(up, room.top), inTurn(down, room.bottom)];
    return all.map(([el, r]) => {
      const lower = down.some(([x]) => x === el),
        line = el.classList.contains('line'),
        turn = line ? 0 : whim(el),
        side = line ? 0 : ((middle(r)[0] - room.left) / wide - 0.5) * 260 + turn * 110,
        lean = turn * 9,
        // Leaning, its corners reach further.
        more = (r.width / 2) * Math.sin((Math.abs(lean) * Math.PI) / 180) * (lower ? 1 : -1);
      return {
        el,
        to: 'translate(' + side.toFixed(1) + 'px,' + (far[+lower] + more).toFixed(1) + 'px) rotate(' + lean.toFixed(2) + 'deg)',
        // Those nearest to the edge go first, so that nobody is in the way.
        wait: line
          ? turns[+lower].get(el)
          : Math.min(90, (Math.abs((lower ? room.bottom : room.top) - middle(r)[1]) / (room.bottom - room.top)) * 160),
      };
    });
  };
  const now = (el) => {
    const t = getComputedStyle(el).transform;
    return t === 'none' ? 'none' : t;
  };
  // In Flow: each poster that can be seen, and how far up it has to go. Those further back are smaller, so they have further
  // to go in their own size.
  const cards = (flow, top) =>
    Array.from(flow.querySelectorAll('.slide'), (el) => ({ el, r: el.getBoundingClientRect(), poster: el.querySelector('.poster') }))
      .filter((c) => c.poster && onScreen(c.r))
      .map((c) => ({ el: c.poster, up: 'translateY(' + -Math.ceil(((c.r.bottom - top) * c.el.offsetHeight) / c.r.height + 90) + 'px)' }));
  const stopSorting = () => {
    sorting.forEach((a) => a.cancel());
    sorting = [];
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
      api.name(main, way);
    },
    // The name of a list, and what is said when there is nothing in it.
    name(main, way, what = '.bar h1,.msg') {
      main.querySelectorAll(what).forEach((el) =>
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
    // Another order or another list, first half: titles for which there will be no room leave. stays: which ones are still in
    // sight afterwards.
    // Resolves once all of them are gone.
    sortOut(main, stays) {
      const flow = main.querySelector('.stage .flow'),
        pane = main.querySelector('.scroll'),
        leave = (el, to, wait) => [el, now(el), to, wait];
      let all = [];
      if (flow) all = cards(flow, main.getBoundingClientRect().top).map((c) => leave(c.el, c.up, 0));
      else if (pane) {
        const room = pane.getBoundingClientRect(),
          seen = titles(pane)
            .map((el) => [el, el.getBoundingClientRect()])
            .filter(([el, r]) => meets(r, room) && !stays(el));
        all = beyond(seen, room).map((t) => leave(t.el, t.to + leaning(t.el), t.wait));
        api.trim(pane);
      }
      stopSorting();
      const words = main.querySelector('.msg');
      return Promise.all(
        (words ? [ended(shuffle(animate(words, [{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'both' })))] : []).concat(
          all.map(([el, from, to, delay]) =>
            ended(shuffle(animate(el, [{ transform: from }, { transform: to }], { duration: OUT, delay, fill: 'both', easing: LEAVE }))),
          ),
        ),
      );
    },
    // Where the titles that stay are, just before the page changes.
    places(main) {
      const pane = main.querySelector('.scroll'),
        all = new Map();
      if (!pane) return all;
      const room = pane.getBoundingClientRect();
      titles(pane).forEach((el) => {
        const r = el.getBoundingClientRect();
        if (meets(r, room)) all.set(el, r);
      });
      return all;
    },
    // Second half: those that stayed go to their new places, and the others come in from past the nearest edge.
    sortIn(main, places) {
      stopSorting();
      const flow = main.querySelector('.stage .flow'),
        pane = main.querySelector('.scroll');
      api.name(main, 1, '.msg');
      if (flow)
        cards(flow, main.getBoundingClientRect().top).forEach((c) =>
          shuffle(animate(c.el, [{ transform: c.up }, { transform: 'none' }], { duration: IN + 60 })),
        );
      if (flow || !pane) return;
      const room = pane.getBoundingClientRect(),
        seen = titles(pane)
          .map((el) => [el, el.getBoundingClientRect()])
          .filter(([, r]) => meets(r, room)),
        rest = (el) => leaning(el).trim() || 'none';
      api.trim(pane);
      const coming = beyond(
          seen.filter(([el]) => !places.has(el)),
          room,
        ),
        // The other way round: those nearest to the edge come last.
        last = Math.max(0, ...coming.map((t) => t.wait));
      coming.forEach((t) =>
        shuffle(
          animate(t.el, [{ transform: t.to + leaning(t.el) }, { transform: 'translate(0,0) rotate(0deg)' + leaning(t.el) }], {
            duration: IN,
            delay: last - t.wait,
          }),
        ),
      );
      seen.forEach(([el, r]) => {
        const was = places.get(el);
        if (!was || (was.left === r.left && was.top === r.top)) return;
        const from = 'translate(' + (was.left - r.left) + 'px,' + (was.top - r.top) + 'px)' + leaning(el);
        shuffle(animate(el, [{ transform: from }, { transform: rest(el) }], { duration: IN, easing: 'cubic-bezier(.4,0,.15,1)' }));
      });
    },
    // The list has a gap above the names of its columns, which stays empty while titles pass behind them.
    trim(pane) {
      const list = pane.querySelector('.l-heads') && pane.querySelector('.list');
      if (!list) return;
      const mine = (pane.trimmed = {}),
        gap = list.getBoundingClientRect().top - pane.getBoundingClientRect().top;
      pane.style.clipPath = 'inset(' + Math.max(0, gap) + 'px 0 0 0)';
      setTimeout(() => {
        if (pane.trimmed === mine) pane.style.clipPath = '';
      }, 1500);
    },
    stopSorting,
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
    // From one page of the settings to another, inside a panel that stays. way: 1 to the next one, -1 to one before.
    leafOut(leaf, way) {
      if (leaf.going) leaf.going.cancel();
      leaf.going = animate(
        leaf,
        [
          { opacity: 1, transform: 'none' },
          { opacity: 0, transform: 'translateX(' + -way * 50 + 'px)' },
        ],
        { duration: 150, fill: 'both', easing: 'ease-in' },
      );
      return ended(leaf.going).catch(() => {});
    },
    leafIn(leaf, way, lively) {
      // The same page again, if it was chosen back before it had left.
      if (leaf.going) leaf.going.cancel();
      if (!lively) return;
      animate(
        leaf,
        [
          { opacity: 0, transform: 'translateX(' + way * 50 + 'px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 320 },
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
    // back: what its Back button does. It is drawn where the page's own one is, which is covered now.
    dark(x, y, name, back) {
      api.light(true);
      iris = document.createElement('div');
      iris.className = 'iris';
      const p = document.createElement('p');
      p.textContent = name || '';
      iris.appendChild(p);
      const own = box.parentNode.querySelector('.l-back');
      if (own) {
        const at = own.getBoundingClientRect(),
          button = own.cloneNode(true);
        button.disabled = false;
        button.classList.add('on');
        Object.assign(button.style, { position: 'absolute', left: at.left + 'px', top: at.top + 'px', margin: 0 });
        button.addEventListener('click', back);
        iris.appendChild(button);
      }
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
