// Small helpers: words, numbers, addresses and calls to the server.
const minutes = (ticks) => Math.max(1, Math.round(ticks / TICKS / 60));
const length = (ticks) => {
  if (!ticks) return '';
  const m = minutes(ticks);
  return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : '');
};
const plural = (n, word) => n.toLocaleString() + ' ' + (n === 1 ? word : /[^aeiou]y$/.test(word) ? word.slice(0, -1) + 'ies' : word + 's');
// "a", "a and b", or "a, b and c".
const spoken = (parts) => parts.join(', ').replace(/, ([^,]*)$/, ' and $1');
const joined = (parts) => parts.filter(Boolean).join('  ·  ');
// The same, where a new line can start between two parts but not within one.
const whole = (text) =>
  text.split('  ·  ').map((part, i, all) => h('span', { key: i, class: 'l-part' }, part + (i < all.length - 1 ? '  ·  ' : '')));
const image = (id, type, tag, size) => api().getUrl('Items/' + id + '/Images/' + type, { ...size, quality: 90, tag });
const get = (path, query) => api().getJSON(api().getUrl(path, query));
// Follows a mouse button that is held down, or a finger, until it is let go. After a tap, browsers also send
// simulated mouse events, which are ignored. Returns a function that stops following, or nothing for a simulated press.
let fingered = -1e6;
const follow = (e, move, end) => {
  const finger = e.type === 'pointerdown';
  if (e.button !== 0 || (finger ? e.pointerType === 'mouse' || !e.isPrimary : performance.now() - fingered < 1000)) return null;
  const names = finger ? ['pointermove', 'pointerup', 'pointercancel'] : ['mousemove', 'mouseup'];
  const stop = () => {
    if (finger) fingered = performance.now();
    names.forEach((n, i) => removeEventListener(n, i ? end : move, true));
  };
  if (finger) fingered = performance.now();
  names.forEach((n, i) => addEventListener(n, i ? end : move, true));
  return stop;
};
const go = (path) => {
  location.hash = path;
};
// Jellyfin's own page about something. It has what Lounge does not.
const inJellyfin = (id) => go('#/details?id=' + id + '&serverId=' + api().serverId());
const epCode = (e) =>
  'S' + (e.ParentIndexNumber != null ? e.ParentIndexNumber : '?') + ' E' + (e.IndexNumber != null ? e.IndexNumber : '?');
// A link to another site, opened outside the app.
const web = (name, url) =>
  h(
    'a',
    {
      class: 'link',
      href: url,
      target: '_blank',
      rel: 'noopener',
      title: url,
      onClick: (e) => {
        e.preventDefault();
        outside(url);
      },
    },
    name,
  );
