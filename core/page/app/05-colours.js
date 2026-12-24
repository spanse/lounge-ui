// Colours taken from the artwork, and artwork blurred into a background.
const DEFAULT = { dk: 'hsl(226,60%,11%)', hi: 'hsl(26,100%,76%)' };
const palettes = new Map();
function palette(id, url) {
  if (!url) return Promise.resolve(DEFAULT);
  if (!palettes.has(id))
    palettes.set(
      id,
      new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onerror = () => resolve(DEFAULT);
        img.onload = () => {
          try {
            const c = document.createElement('canvas');
            c.width = 24;
            c.height = 36;
            const x = c.getContext('2d', { willReadFrequently: true }); // read back at once, so it is not worth sending to the graphics card
            x.drawImage(img, 0, 0, 24, 36);
            resolve(mix(x.getImageData(0, 0, 24, 36).data));
          } catch (e) {
            resolve(DEFAULT);
          }
        };
        img.src = url;
      }),
    );
  return palettes.get(id);
}
function mix(px) {
  // Weigh each hue by how vivid it is. The main one tints the page, and the brightest contrasting one colours the buttons.
  const deep = new Array(12).fill(0),
    light = new Array(12).fill(0);
  let colour = 0;
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i] / 255,
      g = px[i + 1] / 255,
      b = px[i + 2] / 255;
    const max = Math.max(r, g, b),
      min = Math.min(r, g, b),
      d = max - min;
    if (d < 0.08) continue;
    const hue = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    const slot = Math.round(hue * 2) % 12;
    colour += d;
    deep[slot] += d * (1.2 - max);
    light[slot] += d * max * max;
  }
  if (colour < 12) return { dk: 'hsl(230,14%,11%)', hi: 'hsl(30,30%,84%)' };
  const main = deep.indexOf(Math.max(...deep));
  const away = (i) => Math.min((i - main + 12) % 12, (main - i + 12) % 12);
  const score = light.map((v, i) => v * (away(i) > 1 ? 1.8 : 1));
  const accent = score.indexOf(Math.max(...score));
  return { dk: 'hsl(' + main * 30 + ',58%,12%)', hi: 'hsl(' + accent * 30 + ',95%,78%)' };
}

// The same colours as numbers, for the WebGL background.
function numbers(hsl) {
  const [a, b, c] = hsl.match(/[\d.]+/g).map(Number),
    k = (n) => (n + a / 30) % 12,
    m = (b / 100) * Math.min(c / 100, 1 - c / 100);
  return [0, 8, 4].map((n) => c / 100 - m * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)));
}

// Fallback without WebGL: this paints the page background for a title: its artwork blurred, then shaded so text stays readable.
const picture = (url) =>
  new Promise((resolve) => {
    if (!url) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
// A picture of the theme's as a still background, darkened for the words over it as the moving one is.
function painted(img, shade) {
  const c = document.createElement('canvas'),
    x = c.getContext('2d');
  c.width = Math.min(1920, img.naturalWidth);
  c.height = Math.round((c.width * img.naturalHeight) / img.naturalWidth);
  c.className = 'l-whole';
  x.drawImage(img, 0, 0, c.width, c.height);
  const kept = (look.standard ? calmed(c) : 1) * (1 - 0.4 * Math.max(0.3, shade)),
    edge = x.createRadialGradient(c.width / 2, c.height / 2, c.height * 0.42, c.width / 2, c.height / 2, c.width * 0.6);
  x.fillStyle = 'rgba(0,0,0,' + (1 - kept) + ')';
  x.fillRect(0, 0, c.width, c.height);
  edge.addColorStop(0, 'rgba(0,0,0,0)');
  edge.addColorStop(1, 'rgba(0,0,0,0.55)');
  x.fillStyle = edge;
  x.fillRect(0, 0, c.width, c.height);
  return c;
}
// With WebGL the text sits on glass panels, so the artwork can be larger, sharper and brighter.
function paint(img, dk, large) {
  const c = document.createElement('canvas'),
    W = (c.width = large ? 960 : 192),
    H = (c.height = large ? 540 : 120),
    x = c.getContext('2d');
  x.fillStyle = dk;
  x.fillRect(0, 0, W, H);
  if (img) {
    const w = W * 1.16,
      h2 = H * (large ? 1.16 : 0.9),
      k = Math.max(w / img.naturalWidth, h2 / img.naturalHeight),
      iw = img.naturalWidth * k,
      ih = img.naturalHeight * k;
    x.save();
    x.filter = large ? 'blur(9px) saturate(1.3)' : 'blur(6px) saturate(1.2)';
    x.beginPath();
    x.rect(-W * 0.08, -H * 0.08, w, h2);
    x.clip();
    x.drawImage(img, -W * 0.08 + (w - iw) / 2, -H * 0.08 + (h2 - ih) / 2, iw, ih);
    x.restore();
  }
  const shade = (gradient, stops) => {
    stops.forEach(([at, alpha]) => gradient.addColorStop(at, dk.replace('hsl(', 'hsla(').replace(')', ',' + alpha + ')')));
    x.fillStyle = gradient;
    x.fillRect(0, 0, W, H);
  };
  if (large) {
    shade(x.createLinearGradient(0, 0, 0, H), [
      [0, 0.42],
      [0.16, 0.1],
      [0.5, 0.12],
      [0.72, 0.62],
      [1, 0.86],
    ]);
    return c;
  }
  shade(x.createLinearGradient(0, 0, 0, H), [
    [0, 0.72],
    [0.3, 0.45],
    [0.48, 0.56],
    [0.66, 0.96],
    [1, 1],
  ]);
  shade(x.createLinearGradient(0, 0, W, 0), [
    [0, 0.8],
    [0.45, 0],
  ]);
  return c;
}
