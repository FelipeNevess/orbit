// Procedural textures for the phone. Everything is generated once on the CPU.
// All data textures tile, and UVs across the phone are expressed in centimetres,
// so `texture.repeat` is simply 1 / tileSizeInCm.
import * as THREE from 'three';

const TAU = Math.PI * 2;

/** Deterministic PRNG so every load produces the same phone. */
function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function dataTexture(data, w, h, { repeat, anisotropy = 1 } = {}) {
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = anisotropy;
  if (repeat) tex.repeat.set(repeat[0], repeat[1]);
  tex.needsUpdate = true;
  return tex;
}

/** Writes a tangent-space normal map from a tileable height field. */
function normalFromHeight(height, w, h, kx, ky) {
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const y0 = ((y + h - 1) % h) * w, y1 = ((y + 1) % h) * w;
    for (let x = 0; x < w; x++) {
      const x0 = (x + w - 1) % w, x1 = (x + 1) % w;
      const nx = (height[y * w + x0] - height[y * w + x1]) * kx;
      const ny = (height[y0 + x] - height[y1 + x]) * ky;
      const l = 1 / Math.hypot(nx, ny, 1);
      const i = (y * w + x) * 4;
      out[i] = (nx * l * 0.5 + 0.5) * 255 + 0.5;
      out[i + 1] = (ny * l * 0.5 + 0.5) * 255 + 0.5;
      out[i + 2] = (l * 0.5 + 0.5) * 255 + 0.5;
      out[i + 3] = 255;
    }
  }
  return out;
}

/** Adds a tileable value-noise octave with independent cell counts per axis. */
function addOctave(field, w, h, cx, cy, amp, rnd) {
  const grid = new Float32Array(cx * cy);
  for (let i = 0; i < grid.length; i++) grid[i] = rnd() * 2 - 1;
  const ix0 = new Uint32Array(w), ix1 = new Uint32Array(w), fx = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    const g = (x / w) * cx;
    const f = Math.floor(g);
    ix0[x] = f % cx; ix1[x] = (f + 1) % cx;
    const t = g - f;
    fx[x] = t * t * (3 - 2 * t);
  }
  for (let y = 0; y < h; y++) {
    const g = (y / h) * cy;
    const f = Math.floor(g);
    const r0 = (f % cy) * cx, r1 = ((f + 1) % cy) * cx;
    let t = g - f;
    t = t * t * (3 - 2 * t);
    for (let x = 0; x < w; x++) {
      const a = grid[r0 + ix0[x]] + (grid[r0 + ix1[x]] - grid[r0 + ix0[x]]) * fx[x];
      const b = grid[r1 + ix0[x]] + (grid[r1 + ix1[x]] - grid[r1 + ix0[x]]) * fx[x];
      field[y * w + x] += (a + (b - a) * t) * amp;
    }
  }
}

/**
 * Brushed titanium: streaks running along U. Returns a normal map and a
 * roughness map (G channel) that share the same height field.
 */
export function createBrushed(quality, anisotropy) {
  const hi = quality === 'high';
  const w = hi ? 1024 : 512, h = hi ? 1024 : 512;
  const rnd = mulberry(7);
  const f = new Float32Array(w * h);
  addOctave(f, w, h, 6, h / 2, 0.5, rnd);
  addOctave(f, w, h, 8, h / 4, 0.5, rnd);
  addOctave(f, w, h, 5, h / 8, 0.45, rnd);
  addOctave(f, w, h, 30, h / 2, 0.12, rnd);
  addOctave(f, w, h, 3, h / 32, 0.35, rnd);
  // A few individual, deeper brush strokes.
  for (let n = 0; n < (hi ? 420 : 160); n++) {
    const y = (rnd() * h) | 0, x0 = (rnd() * w) | 0, len = (0.05 + rnd() * 0.3) * w, a = -0.25 - rnd() * 0.75;
    for (let k = 0; k < len; k++) {
      const e = Math.sin((k / len) * Math.PI);
      f[y * w + ((x0 + k) % w)] += a * e;
    }
  }
  const normal = dataTexture(normalFromHeight(f, w, h, 0.03, 0.14), w, h, { repeat: [1 / 5, 1 / 0.9], anisotropy });
  const r = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const v = Math.max(0, Math.min(1, 0.82 + f[i] * 0.1));
    r[i * 4] = r[i * 4 + 1] = r[i * 4 + 2] = v * 255;
    r[i * 4 + 3] = 255;
  }
  return { normal, roughness: dataTexture(r, w, h, { repeat: [1 / 5, 1 / 0.9], anisotropy }) };
}

/** One coin-edge tooth. V spans the band, U spans exactly one tooth. */
export function createKnurl(anisotropy) {
  const w = 64, h = 64;
  const f = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const groove = Math.pow(0.5 + 0.5 * Math.cos(u * TAU), 2.2);
      f[y * w + x] = -groove;
    }
  }
  return dataTexture(normalFromHeight(f, w, h, 6.5, 0), w, h, { anisotropy });
}

/** Lathe-turned micro grooves: lines of constant V, so they run around a ring. */
export function createTurned(anisotropy) {
  const w = 8, h = 512;
  const rnd = mulberry(21);
  const f = new Float32Array(w * h);
  let drift = 0;
  for (let y = 0; y < h; y++) {
    drift = drift * 0.6 + (rnd() - 0.5) * 0.35;
    const v = 0.55 * Math.sin((y / h) * TAU * 32) + drift + (rnd() - 0.5) * 0.3;
    for (let x = 0; x < w; x++) f[y * w + x] = v;
  }
  return dataTexture(normalFromHeight(f, w, h, 0, 0.16), w, h, { anisotropy });
}

/** Etched glass grain: RG = micro facet tilt (normal map), A = sparkle id. */
export function createGrain(quality, anisotropy) {
  const s = quality === 'high' ? 512 : 256;
  const rnd = mulberry(99);
  const f = new Float32Array(s * s);
  addOctave(f, s, s, s / 2, s / 2, 0.6, rnd);
  addOctave(f, s, s, s / 4, s / 4, 0.8, rnd);
  addOctave(f, s, s, s / 16, s / 16, 0.6, rnd);
  const d = normalFromHeight(f, s, s, 0.16, 0.16);
  for (let i = 0; i < s * s; i++) d[i * 4 + 3] = Math.min(1, Math.pow(rnd(), 90) * 1.6) * 255;
  return dataTexture(d, s, s, { anisotropy });
}

/** Radial film-thickness ramp for lens coatings (V = centre to edge, G channel). */
export function createCoatingRamp() {
  const h = 128, d = new Uint8Array(h * 4);
  for (let y = 0; y < h; y++) {
    const t = y / (h - 1);
    const v = 0.5 + 0.35 * Math.sin(t * 5.2 - 0.6) + 0.15 * t;
    d[y * 4] = d[y * 4 + 1] = d[y * 4 + 2] = Math.max(0, Math.min(1, v)) * 255;
    d[y * 4 + 3] = 255;
  }
  const tex = dataTexture(d, 1, h);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export const WORDMARK_ASPECT = 6;

/**
 * ORBIT wordmark drawn with geometry rather than a font. The O is a ring with a
 * small gap at upper right that holds its satellite.
 */
export function createWordmark(quality, anisotropy) {
  const h = quality === 'high' ? 384 : 192, w = h * WORDMARK_ASPECT;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, w, h);
  const cap = h * 0.6, top = (h - cap) / 2, bot = top + cap, mid = top + cap * 0.52;
  const lw = cap * 0.082, half = lw / 2;
  g.strokeStyle = g.fillStyle = '#fff';
  g.lineWidth = lw; g.lineCap = 'butt'; g.lineJoin = 'miter';
  const wide = cap * 1.2, gap = cap * 0.62;
  const total = cap + wide * 0.9 + wide * 0.9 + lw + wide + gap * 4;
  let x = (w - total) / 2;

  // O: ring, gap and satellite
  const cx = x + cap / 2, cy = h / 2, rad = cap / 2 - half, at = -Math.PI * 0.27, open = 0.3;
  g.beginPath(); g.arc(cx, cy, rad, at + open, at - open + TAU); g.stroke();
  g.beginPath(); g.arc(cx + Math.cos(at) * rad, cy + Math.sin(at) * rad, lw * 0.72, 0, TAU); g.fill();
  x += cap + gap;

  // R
  let lwide = wide * 0.9, br = cap * 0.26;
  g.beginPath();
  g.moveTo(x + half, bot); g.lineTo(x + half, top + half);
  g.lineTo(x + lwide - br, top + half);
  g.arc(x + lwide - br - half, top + half + br, br, -Math.PI / 2, Math.PI / 2);
  g.lineTo(x + half, top + half + br * 2);
  g.stroke();
  g.beginPath(); g.moveTo(x + lwide * 0.52, top + br * 2 + half); g.lineTo(x + lwide - half, bot); g.stroke();
  x += lwide + gap;

  // B
  const b1 = (mid - top) / 2 - half / 2, b2 = (bot - mid) / 2 - half / 2;
  g.beginPath();
  g.moveTo(x + half, mid); g.lineTo(x + half, top + half); g.lineTo(x + lwide * 0.9 - b1, top + half);
  g.arc(x + lwide * 0.9 - b1 - half, top + half + b1, b1, -Math.PI / 2, Math.PI / 2);
  g.lineTo(x + half, top + half + b1 * 2);
  g.stroke();
  g.beginPath();
  const my = top + half + b1 * 2, r2 = (bot - half - my) / 2;
  g.moveTo(x + half, my - half); g.lineTo(x + half, bot - half); g.lineTo(x + lwide - r2, bot - half);
  g.arc(x + lwide - r2 - half, my + r2, r2, Math.PI / 2, -Math.PI / 2, true);
  g.stroke();
  x += lwide + gap;

  // I
  g.fillRect(x, top, lw, cap);
  x += lw + gap;

  // T
  g.fillRect(x, top, wide, lw);
  g.fillRect(x + wide / 2 - half, top, lw, cap);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = anisotropy;
  return tex;
}
