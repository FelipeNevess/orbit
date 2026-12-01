// ORBIT ONE. Fully procedural smartphone. 1 unit = 1 cm, screen faces +Z.
//
// Nearly every surface is a `sweep`: a 2D perimeter curve (points with exact
// normals) times a profile polyline in (offset along normal, z). Creases are made
// by using separate polylines, so highlights stay clean and edges stay crisp.
import * as THREE from 'three';
import { createScreen } from './screen.js';
import {
  createBrushed, createKnurl, createTurned, createGrain, createCoatingRamp,
  createWordmark, WORDMARK_ASPECT,
} from './phone-textures.js';

const TAU = Math.PI * 2;

// ---------------------------------------------------------------- dimensions
const W = 7.2, H = 15.2, D = 0.79;
const HW = W / 2, HH = H / 2, HD = D / 2;
const CORNER_E = 1.6, CORNER_N = 2.5;       // superellipse corner, reads as r = 1.15
const BAND = 0.262;                          // half height of the brushed band
const CROWN = 0.02;                          // how much that band bulges
const LIP_D = -0.118, LIP_Z = 0.372;         // where the polished chamfer ends
const GAP_D = -0.134;                        // inner edge of the frame
const GLASS_D = -0.146;                      // outer edge of both glasses
const FACE_W = W + GLASS_D * 2, FACE_H = H + GLASS_D * 2;
const BEZEL = 0.16;
const PUNCH = { x: 0, y: 6.83, r: 0.175 };
const CAM = { x: 0, y: 4.22, r: 2.3 };       // on the back

// ------------------------------------------------------------ geometry buffer
/** Growable indexed geometry. Local frames are applied through `m`. */
class Builder {
  constructor() {
    this.p = []; this.n = []; this.t = []; this.uv = []; this.c = []; this.i = [];
    this.m = null;
    this._v = new THREE.Vector3(); this._nm = new THREE.Matrix3();
  }
  /** Sets the transform applied to everything added afterwards. */
  at(matrix) { this.m = matrix; if (matrix) this._nm.getNormalMatrix(matrix); return this; }
  get count() { return this.p.length / 3; }
  vert(x, y, z, nx, ny, nz, u, v, tx = 1, ty = 0, tz = 0, shade = 1) {
    const q = this._v;
    if (this.m) {
      q.set(x, y, z).applyMatrix4(this.m); this.p.push(q.x, q.y, q.z);
      q.set(nx, ny, nz).applyMatrix3(this._nm).normalize(); this.n.push(q.x, q.y, q.z);
      q.set(tx, ty, tz).transformDirection(this.m); this.t.push(q.x, q.y, q.z, 1);
    } else {
      const l = 1 / Math.hypot(nx, ny, nz);
      this.p.push(x, y, z); this.n.push(nx * l, ny * l, nz * l); this.t.push(tx, ty, tz, 1);
    }
    this.uv.push(u, v);
    if (shade.length) this.c.push(shade[0], shade[1], shade[2]); else this.c.push(shade, shade, shade);
    return this.count - 1;
  }
  tri(a, b, c) { this.i.push(a, b, c); }
  build({ tangents = false, colors = false } = {}) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (tangents) g.setAttribute('tangent', new THREE.Float32BufferAttribute(this.t, 4));
    if (colors) g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i);
    g.computeBoundingSphere();
    return g;
  }
}

// --------------------------------------------------------------------- curves
/**
 * Curve point: x, y, outward normal nx, ny and arc length s. Curves run CCW.
 * `closed` curves repeat the first point at the end.
 */
function withLength(pts) {
  let s = 0;
  for (let k = 0; k < pts.length; k++) {
    if (k) s += Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y);
    pts[k].s = s;
  }
  return pts;
}

/** One corner of the body, sampled between normal angles, curvature continuous. */
function cornerPoint(th, q) {
  const n = CORNER_N, c = Math.max(Math.cos(th), 0), s = Math.max(Math.sin(th), 0);
  const a = Math.pow(c, n / (n - 1)) + Math.pow(s, n / (n - 1));
  const k = CORNER_E / Math.pow(a, 1 / n);
  const x = HW - CORNER_E + k * Math.pow(c, 1 / (n - 1));
  const y = HH - CORNER_E + k * Math.pow(s, 1 / (n - 1));
  switch (q) {
    case 0: return { x, y, nx: c, ny: s };
    case 1: return { x: -y + (HH - HW), y: x + (HH - HW), nx: -s, ny: c };
    case 2: return { x: -x, y: -y, nx: -c, ny: -s };
    default: return { x: y - (HH - HW), y: -x - (HH - HW), nx: s, ny: -c };
  }
}

/** Denser sampling near the ends of the corner, where the superellipse stretches. */
function cornerCurve(q, segs) {
  const out = [];
  for (let k = 0; k <= segs; k++) {
    const t = k / segs;
    const e = t < 0.5 ? 0.5 * Math.pow(2 * t, 1.5) : 1 - 0.5 * Math.pow(2 - 2 * t, 1.5);
    out.push(cornerPoint(e * Math.PI / 2, q));
  }
  return out;
}

/** Full rounded-rect outline of the body as a closed CCW curve. */
export function roundedRectCurve(segsPerCorner = 32) {
  const pts = [];
  for (let q = 0; q < 4; q++) pts.push(...cornerCurve(q, segsPerCorner));
  pts.push({ ...pts[0] });
  return withLength(pts);
}

function circleCurve(segs, r = 0) {
  const pts = [];
  for (let k = 0; k <= segs; k++) {
    const a = (k / segs) * TAU, c = Math.cos(a), s = Math.sin(a);
    pts.push({ x: c * r, y: s * r, nx: c, ny: s, a: k / segs });
  }
  return withLength(pts);
}

/** Stadium, long axis X. */
function capsuleCurve(len, wid, segs) {
  const r = wid / 2, hx = len / 2 - r, pts = [];
  for (let side = 0; side < 2; side++) {
    for (let k = 0; k <= segs; k++) {
      const a = -Math.PI / 2 + (k / segs) * Math.PI + side * Math.PI;
      pts.push({ x: (side ? -hx : hx) + Math.cos(a) * r, y: Math.sin(a) * r, nx: Math.cos(a), ny: Math.sin(a) });
    }
  }
  pts.push({ ...pts[0] });
  return withLength(pts);
}

// -------------------------------------------------------------------- sweeping
/**
 * Sweeps profile `poly` ([[d, z, shade?], ...]) along `curve`. Surface faces the
 * side where +N lies when the profile climbs +Z (so inward steps face +Z).
 * `flat` gives every profile segment its own normal.
 */
function sweep(b, curve, poly, { flat = false, uFn = null, v0 = 0, normals = null } = {}) {
  if (flat) {
    for (let k = 0; k < poly.length - 1; k++) sweep(b, curve, [poly[k], poly[k + 1]], { uFn, v0 });
    return;
  }
  const n = poly.length;
  const vs = [0];
  for (let k = 1; k < n; k++) vs.push(vs[k - 1] + Math.hypot(poly[k][0] - poly[k - 1][0], poly[k][1] - poly[k - 1][1]));
  const nrm = normals || poly.map((_, k) => {
    const a = poly[Math.max(k - 1, 0)], c = poly[Math.min(k + 1, n - 1)], o = poly[k];
    // average of adjacent segment normals
    let nd = 0, nz = 0;
    for (const [s, e] of [[a, o], [o, c]]) {
      const dd = e[0] - s[0], dz = e[1] - s[1], l = Math.hypot(dd, dz);
      if (l > 1e-9) { nd += dz / l; nz -= dd / l; }
    }
    const l = Math.hypot(nd, nz) || 1;
    return [nd / l, nz / l];
  });
  const base = b.count;
  for (const q of curve) {
    const u = uFn ? uFn(q) : q.s;
    for (let k = 0; k < n; k++) {
      const [d, z, sh = 1] = poly[k];
      const [nd, nz] = nrm[k];
      b.vert(q.x + q.nx * d, q.y + q.ny * d, z, q.nx * nd, q.ny * nd, nz, u, vs[k] + v0, -q.ny, q.nx, 0, sh);
    }
  }
  for (let j = 0; j < curve.length - 1; j++) {
    for (let k = 0; k < n - 1; k++) {
      const a = base + j * n + k, c = a + n;
      b.tri(a, c, c + 1); b.tri(a, c + 1, a + 1);
    }
  }
}

/** Fan cap over a convex curve at offset d, facing +Z. */
function cap(b, curve, d, z, { uv = (x, y) => [x, y], shade = 1, crown = 0 } = {}) {
  let cx = 0, cy = 0;
  for (let k = 0; k < curve.length - 1; k++) { cx += curve[k].x; cy += curve[k].y; }
  cx /= curve.length - 1; cy /= curve.length - 1;
  const o = b.vert(cx, cy, z + crown, 0, 0, 1, ...uv(cx, cy), 1, 0, 0, shade);
  const base = b.count;
  for (const q of curve) {
    const x = q.x + q.nx * d, y = q.y + q.ny * d;
    b.vert(x, y, z, 0, 0, 1, ...uv(x, y), 1, 0, 0, shade);
  }
  for (let k = 0; k < curve.length - 1; k++) b.tri(o, base + k, base + k + 1);
}

/** Flat region with holes. `map(x, y)` returns vertex args for the Builder. */
function region(b, outline, holes, map) {
  const contour = outline.map((p) => new THREE.Vector2(p.x, p.y));
  const hs = holes.map((h) => h.map((p) => new THREE.Vector2(p.x, p.y)));
  const faces = THREE.ShapeUtils.triangulateShape(contour, hs);
  const base = b.count;
  for (const p of contour) b.vert(...map(p.x, p.y));
  for (const h of hs) for (const p of h) b.vert(...map(p.x, p.y));
  for (const [a, c, d] of faces) b.tri(base + a, base + c, base + d);
}

/** Open ring (no repeated endpoint) of curve offset by d, translated, for holes. */
function ringPoints(curve, d, ox = 0, oy = 0, cw = false) {
  const out = [];
  for (let k = 0; k < curve.length - 1; k++) {
    const q = curve[k], x = q.x + q.nx * d + ox, y = q.y + q.ny * d + oy;
    const last = out[out.length - 1];
    if (!last || Math.hypot(last.x - x, last.y - y) > 1e-6) out.push({ x, y });
  }
  const f = out[0], l = out[out.length - 1];
  if (Math.hypot(f.x - l.x, f.y - l.y) < 1e-6) out.pop();
  return cw ? out.reverse() : out;
}

/** Spherical-cap dome facing +Z: rim radius r, height h, rim at z. */
function dome(b, r, h, z, segs, rings, shade = 1) {
  const R = (r * r + h * h) / (2 * h);
  const poly = [], normals = [], max = Math.asin(Math.min(1, r / R));
  for (let k = 0; k <= rings; k++) {
    const a = max * (1 - k / rings);
    poly.push([R * Math.sin(a), z + h - R + R * Math.cos(a), shade]);
    normals.push([Math.sin(a), Math.cos(a)]);
  }
  const base = b.count;
  const n = poly.length;
  for (let j = 0; j <= segs; j++) {
    const t = (j / segs) * TAU, c = Math.cos(t), s = Math.sin(t);
    for (let k = 0; k < n; k++) {
      b.vert(c * poly[k][0], s * poly[k][0], poly[k][1], c * normals[k][0], s * normals[k][0], normals[k][1],
        j / segs, 1 - k / rings, -s, c, 0, shade);
    }
  }
  for (let j = 0; j < segs; j++) {
    for (let k = 0; k < n - 1; k++) {
      const a = base + j * n + k, d = a + n;
      b.tri(a, d, d + 1);
      if (k < n - 2) b.tri(a, d + 1, a + 1);
    }
  }
}

/** Polyline from a to c whose normal sweeps from angle t0 to t1 (a soft chamfer). */
function softChamfer([d0, z0], [d1, z1], t0, t1, steps) {
  const pts = [[0, 0]], nrm = [];
  const ang = (t) => t0 + (t1 - t0) * (0.5 + 0.5 * Math.sign(t - 0.5) * Math.pow(Math.abs(2 * t - 1), 2.2));
  for (let k = 0; k <= steps; k++) {
    const a = ang(k / steps);
    nrm.push([Math.cos(a), Math.sin(a)]);
    if (k < steps) {
      const m = ang((k + 0.5) / steps);
      const l = pts[k];
      pts.push([l[0] - Math.sin(m), l[1] + Math.cos(m)]);
    }
  }
  const e = pts[steps];
  const sx = (d1 - d0) / e[0], sz = (z1 - z0) / e[1];
  return { poly: pts.map(([x, y]) => [d0 + x * sx, z0 + y * sz]), normals: nrm };
}

// --------------------------------------------------------------- shader hooks
function patchBackGlass(mat, uniforms) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', /* glsl */`#include <common>
varying vec3 vObj;
uniform sampler2D tWord;
uniform sampler2D tGrain;
uniform vec4 uWord;
uniform vec2 uCam;
float oEtch, oSpark;
float oLine(float d, float w){ float f = fwidth(d); return smoothstep(w + f, w - f * .2, abs(d)) * min(1., w / max(f * .7, 1e-5)); }`)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
{
  vec2 bp = vec2(-vObj.x, vObj.y);
  vec2 wuv = (bp - uWord.xy) / uWord.zw + .5;
  float word = 0.;
  vec2 wdx = dFdx(wuv), wdy = dFdy(wuv);
  if (wuv.x > 0. && wuv.x < 1. && wuv.y > 0. && wuv.y < 1.) word = textureGrad(tWord, wuv, wdx, wdy).r;
  vec2 cp = bp - uCam;
  float r = length(cp);
  float arcs = 0.;
  arcs += oLine(r - 3.18, .010) * .75;
  arcs += oLine(r - 4.34, .009) * .65;
  arcs += oLine(r - 5.92, .009) * .55;
  arcs += oLine(r - 7.98, .008) * .46;
  arcs += oLine(r - 10.6, .008) * .38;
  // three small etched bodies resting on those orbits
  arcs = max(arcs, .85 * smoothstep(.046, .036, length(cp - 4.34 * vec2(cos(-2.32), sin(-2.32)))));
  arcs = max(arcs, .70 * smoothstep(.070, .058, length(cp - 7.98 * vec2(cos(-1.26), sin(-1.26)))));
  arcs = max(arcs, .60 * smoothstep(.034, .026, length(cp - 10.6 * vec2(cos(-1.82), sin(-1.82)))));
  oEtch = max(word, arcs * .55);
  oSpark = max(texture2D(tGrain, bp * .55).a, texture2D(tGrain, bp.yx * .83 + .37).a) * (1. - oEtch);
  diffuseColor.rgb *= 1. + (texture2D(tGrain, bp * .9).r - .5) * .28;
  diffuseColor.rgb *= 1. + .30 * word + .16 * arcs;
}`)
      .replace('#include <roughnessmap_fragment>', /* glsl */`#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, .19, oEtch);
roughnessFactor = mix(roughnessFactor, .12, min(oSpark * 1.4, 1.));`)
      .replace('#include <normal_fragment_maps>', /* glsl */`
{
  // analytic planar frame: the back is flat, so object X/Y are tangents
  vec2 g = texture2D(tGrain, vec2(-vObj.x, vObj.y) * .9).xy * 2. - 1.;
  g += (texture2D(tGrain, vec2(vObj.y, vObj.x) * .13).xy * 2. - 1.) * oSpark * 5.5;
  vec3 tx = normalize((viewMatrix * vec4(oTanX, 0.)).xyz);
  normal = normalize(normal + (tx * g.x + normalize(cross(normal, tx)) * g.y) * .22 * (1. - .9 * oEtch));
}`)
      .replace('void main() {', 'varying vec3 oTanX;\nvoid main() {');
    sh.vertexShader = sh.vertexShader
      .replace('void main() {', 'varying vec3 oTanX;\nvoid main() {')
      .replace('vObj = position;', 'vObj = position;\noTanX = (modelMatrix * vec4(1., 0., 0., 0.)).xyz;');
  };
  mat.customProgramCacheKey = () => 'orbit-back';
}

/** Camera deck: black glass with a titanium orbit hairline inlaid under it. */
function patchDeck(mat, orbitR) {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vObj;\nfloat oLn;`)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
{
  float r = length(vObj.xy);
  float d = abs(r - ${orbitR.toFixed(4)}), f = fwidth(r);
  oLn = smoothstep(.0105 + f, .0105 - f * .2, d) * min(1., .0105 / max(f * .6, 1e-5));
  float e = abs(r - 1.80), l2 = smoothstep(.004 + f, .004 - f * .2, e) * min(1., .004 / max(f * .6, 1e-5));
  oLn = max(oLn, l2 * .35);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.46, .47, .48), oLn);
}`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 1., oLn);\nroughnessFactor = mix(roughnessFactor, .3, oLn);');
  };
  mat.customProgramCacheKey = () => 'orbit-deck';
}

// ------------------------------------------------------------------ the phone
/**
 * @param {{renderer: THREE.WebGLRenderer, quality?: 'high'|'low'}} options
 */
export function createPhone({ renderer, quality = 'high' }) {
  const hi = quality === 'high';
  const group = new THREE.Group();
  group.name = 'orbit-one';
  const disposables = [];
  const keep = (x) => { disposables.push(x); return x; };
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const aniso = Math.min(hi ? 16 : 4, maxAniso);

  // segments
  const CS = hi ? 56 : 28;        // per body corner
  const RS = hi ? 160 : 72;       // around the camera plateau
  const LS = hi ? 112 : 56;       // around a lens
  const SS = hi ? 24 : 12;        // half circles on buttons

  // ---- textures
  const brushed = createBrushed(quality, aniso);
  const knurl = createKnurl(aniso), turned = createTurned(aniso);
  const grain = createGrain(quality, aniso);
  const coating = createCoatingRamp();
  const word = createWordmark(quality, aniso);
  [brushed.normal, brushed.roughness, knurl, turned, grain, coating, word].forEach(keep);

  const screen = createScreen({
    renderer, quality, face: { w: FACE_W, h: FACE_H }, bezel: BEZEL, corner: 1.18, punch: PUNCH,
  });

  // ---- materials
  const Phys = (o) => keep(new THREE.MeshPhysicalMaterial(o));
  const Std = (o) => keep(new THREE.MeshStandardMaterial(o));
  const TI = 0xc3c2c0, TI_POL = 0xcfd0d1;
  const M = {
    titanium: Phys({
      color: TI, metalness: 1, roughness: 0.42, envMapIntensity: 1.55,
      normalMap: brushed.normal, normalScale: new THREE.Vector2(0.45, 0.45), roughnessMap: brushed.roughness,
      anisotropy: 0.5, anisotropyRotation: Math.PI / 2,
    }),
    chamfer: Phys({ color: TI_POL, metalness: 1, roughness: 0.085, envMapIntensity: 1.15 }),
    turned: Phys({
      color: TI, metalness: 1, roughness: 0.28, envMapIntensity: 1.4, normalMap: turned, normalScale: new THREE.Vector2(0.85, 0.85),
      anisotropy: 0.35, anisotropyRotation: Math.PI / 2,
    }),
    knurl: Phys({ color: TI, metalness: 1, roughness: 0.2, normalMap: knurl }),
    antenna: Std({ color: 0x55565a, metalness: 0.1, roughness: 0.5 }),
    well: Std({ color: 0x08090a, metalness: 0.2, roughness: 0.6, envMapIntensity: 0.25, vertexColors: true }),
    frontGlass: Phys({
      color: 0x020203, metalness: 0, roughness: 0.05, ior: 1.5, clearcoat: hi ? 0.35 : 0, clearcoatRoughness: 0.02,
      emissive: 0xffffff, emissiveMap: screen.target.texture, emissiveIntensity: 1.2,
    }),
    backGlass: Phys({ color: 0x303338, metalness: 0, roughness: 0.45, ior: 1.52, envMapIntensity: 1.2, clearcoat: 0.12, clearcoatRoughness: 0.4 }),
    deck: Phys({ color: 0x030304, metalness: 0, roughness: 0.04, ior: 1.55, clearcoat: 0.3, clearcoatRoughness: 0.02 }),
    barrel: Phys({ color: 0xffffff, metalness: 1, roughness: 0.34, vertexColors: true, envMapIntensity: 0.9 }),
    cover: Phys({
      color: 0x000000, metalness: 0, roughness: 0.02, ior: 1.45, specularColor: new THREE.Color(0.55, 0.75, 1),
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    }),
    coated: Phys({
      color: 0x01050c, metalness: 0, roughness: 0.03, ior: 1.9, envMapIntensity: 1.8,
      iridescence: 1, iridescenceIOR: 1.75, iridescenceThicknessMinimum: 190, iridescenceThicknessMaximum: 430, iridescenceThicknessMap: coating,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    }),
    pupil: Phys({
      color: 0x030c2a, metalness: 0, roughness: 0.06, ior: 2.1, envMapIntensity: 1.9, specularColor: new THREE.Color(0.35, 0.5, 1),
      iridescence: 1, iridescenceIOR: 2.1, iridescenceThicknessMinimum: 330, iridescenceThicknessMaximum: 520, iridescenceThicknessMap: coating,
    }),
    flash: Phys({ color: 0xffffff, vertexColors: true, metalness: 0, roughness: 0.22, normalMap: turned, clearcoat: 1, clearcoatRoughness: 0.03 }),
    dot: Phys({ color: 0x0f3fd0, emissive: 0x2f6bff, emissiveIntensity: 0.4, roughness: 0.12, metalness: 0, clearcoat: 1 }),
    gold: Std({ color: 0xd8b878, metalness: 1, roughness: 0.3 }),
    selfie: Phys({
      color: 0x010103, metalness: 0, roughness: 0.04, ior: 1.9, iridescence: 1, iridescenceIOR: 1.8,
      iridescenceThicknessMinimum: 240, iridescenceThicknessMaximum: 420, iridescenceThicknessMap: coating,
    }),
  };
  patchBackGlass(M.backGlass, {
    tWord: { value: word }, tGrain: { value: grain },
    uWord: { value: new THREE.Vector4(0, -4.75, 3.3, 3.3 / WORDMARK_ASPECT) },
    uCam: { value: new THREE.Vector2(-CAM.x, CAM.y) },
  });
  const ORBIT_R = 1.06;
  patchDeck(M.deck, ORBIT_R);

  // ---- builders, one per material
  const B = {};
  for (const k of ['titanium', 'chamfer', 'turned', 'knurl', 'antenna', 'well', 'frontGlass', 'backGlass',
    'deck', 'barrel', 'cover', 'coated', 'pupil', 'flash', 'dot', 'gold', 'selfie']) B[k] = new Builder();
  const setFrame = (m) => { for (const k in B) B[k].at(m); };

  // ------------------------------------------------------------------- frame
  // brushed band: gentle circular crown; normals are linear in z by construction
  const bandN = hi ? 8 : 4, slope = 2 * CROWN / BAND;
  const bandZ = [];
  for (let k = 0; k <= bandN; k++) bandZ.push(-BAND + (2 * BAND * k) / bandN);
  const crownD = (z) => -CROWN * (z / BAND) ** 2;
  const crownN = (z) => { const s = slope * (z / BAND), l = Math.hypot(1, s); return [1 / l, s / l]; };
  const band = { poly: bandZ.map((z) => [crownD(z), z]), normals: bandZ.map(crownN) };
  const ch = softChamfer([-CROWN, BAND], [LIP_D, LIP_Z], 0.36, 1.2, hi ? 10 : 6);
  const flip = ({ poly, normals }) => ({
    poly: poly.map(([d, z]) => [d, -z]).reverse(), normals: normals.map(([a, c]) => [a, -c]).reverse(),
  });
  const chBack = flip(ch);
  const lipRound = 0.004;
  const lip = [[LIP_D, LIP_Z], [GAP_D + lipRound, LIP_Z + 0.0015], [GAP_D, LIP_Z - lipRound]];
  const lipBack = lip.map(([d, z]) => [d, -z]).reverse();

  // walk the perimeter; straights are split where antenna bands cross the frame
  const ANT = 0.062;
  const sides = [
    { name: 'right', a: [HW, -(HH - CORNER_E)], t: [0, 1], n: [1, 0], len: 2 * (HH - CORNER_E), bands: [-5.35, 5.35] },
    { name: 'top', a: [HW - CORNER_E, HH], t: [-1, 0], n: [0, 1], len: 2 * (HW - CORNER_E), bands: [-1.72] },
    { name: 'left', a: [-HW, HH - CORNER_E], t: [0, -1], n: [-1, 0], len: 2 * (HH - CORNER_E), bands: [-5.35, 5.35] },
    { name: 'bottom', a: [-(HW - CORNER_E), -HH], t: [1, 0], n: [0, -1], len: 2 * (HW - CORNER_E), bands: [-1.9] },
  ];
  const chamferSweeps = (b, curve) => {
    sweep(b, curve, ch.poly, { normals: ch.normals });
    sweep(b, curve, chBack.poly, { normals: chBack.normals });
    sweep(b, curve, lip);
    sweep(b, curve, lipBack);
  };

  // hole outlines per side, in panel space: x along the side tangent, y = z axis
  const wellHoles = { right: [], left: [], top: [], bottom: [] };
  const PWR = { y: 1.35, len: 1.62, wid: 0.235 }, VOL = { len: 1.08, wid: 0.235, ys: [2.55, 1.18] };
  const SHUT = { y: -2.95, len: 1.2, wid: 0.2 };
  const GAP = 0.02, BEV = 0.016;
  const hole = (side, x, z, curve, depth, opts = {}) => wellHoles[side].push({ x, z, curve, depth, ...opts });
  const btnHole = (side, x, len, wid) => hole(side, x, 0, capsuleCurve(len + GAP * 2, wid + GAP * 2, SS), 0.11, { button: { len, wid } });
  btnHole('right', PWR.y, PWR.len, PWR.wid);
  btnHole('right', SHUT.y, SHUT.len, SHUT.wid);
  VOL.ys.forEach((y) => btnHole('left', -y, VOL.len, VOL.wid));
  hole('bottom', 0, 0, capsuleCurve(0.9, 0.3, SS), 0.62, { usb: true, bev: 0.024 });
  const hs = circleCurve(hi ? 28 : 16, 0.052);
  for (let k = 0; k < 6; k++) {
    hole('bottom', 0.98 + k * 0.178, 0, hs, 0.14, { bev: 0.01 });
    if (k < 4) hole('bottom', -0.98 - k * 0.178, 0, hs, 0.14, { bev: 0.01 });
  }
  const sc = circleCurve(hi ? 32 : 18, 0.068);
  hole('bottom', 0.68, 0, sc, 0.06, { bev: 0.01, screw: true });
  hole('bottom', -0.68, 0, sc, 0.06, { bev: 0.01, screw: true });
  hole('top', 1.05, 0, circleCurve(24, 0.034), 0.12, { bev: 0.008 });
  hole('top', -0.95, 0, circleCurve(24, 0.034), 0.12, { bev: 0.008 });

  const panelFrames = {};
  let s0 = 0;
  for (let q = 0; q < 4; q++) {
    // straight that precedes corner q
    const sd = sides[q];
    const at = (x) => ({ x: sd.a[0] + sd.t[0] * (x + sd.len / 2), y: sd.a[1] + sd.t[1] * (x + sd.len / 2), nx: sd.n[0], ny: sd.n[1], s: s0 + x + sd.len / 2 });
    const cuts = [-sd.len / 2];
    for (const c of sd.bands) cuts.push(c - ANT / 2, c + ANT / 2);
    cuts.push(sd.len / 2);
    const holes = wellHoles[sd.name];
    for (let k = 0; k < cuts.length - 1; k++) {
      const x0 = cuts[k], x1 = cuts[k + 1], curve = [at(x0), at(x1)];
      if (k % 2) {                                            // antenna inlay
        sweep(B.antenna, curve, band.poly, { normals: band.normals });
        chamferSweeps(B.antenna, curve);
        continue;
      }
      chamferSweeps(B.chamfer, curve);
      const mine = holes.filter((h) => h.x > x0 && h.x < x1);
      if (!mine.length) { sweep(B.titanium, curve, band.poly, { normals: band.normals, v0: 0 }); continue; }
      const outline = [];
      for (const z of bandZ) outline.push({ x: x1, y: z });
      for (const z of [...bandZ].reverse()) outline.push({ x: x0, y: z });
      region(B.titanium, outline, mine.map((h) => ringPoints(h.curve, h.bev ?? BEV, h.x, h.z, true)), (x, z) => {
        const p = at(x), d = crownD(z), [nd, nz] = crownN(z);
        return [p.x + p.nx * d, p.y + p.ny * d, z, p.nx * nd, p.ny * nd, nz, p.s, z + BAND, sd.t[0], sd.t[1], 0];
      });
    }
    const o = at(0);
    const f = new THREE.Matrix4().makeBasis(
      new THREE.Vector3(sd.t[0], sd.t[1], 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(sd.n[0], sd.n[1], 0));
    f.setPosition(o.x, o.y, 0);
    panelFrames[sd.name] = f;
    s0 += sd.len;

    const cc = withLength(cornerCurve(q, CS));
    const sBase = s0;
    for (const p of cc) p.s += sBase;
    sweep(B.titanium, cc, band.poly, { normals: band.normals });
    chamferSweeps(B.chamfer, cc);
    s0 = cc[cc.length - 1].s;
  }
  const outline = roundedRectCurve(CS);
  // dark channel between frame and glass, front and back
  sweep(B.well, outline, [[GAP_D, LIP_Z - lipRound, 1], [GAP_D, 0.28, 0.3], [GLASS_D, 0.28, 0.3]], { flat: true });
  sweep(B.well, outline, [[GLASS_D, -0.28, 0.3], [GAP_D, -0.28, 0.3], [GAP_D, -LIP_Z + lipRound, 1]], { flat: true });

  // holes, wells, buttons. Local frame per hole: X along side, Y = phone z, Z = outward
  const local = new THREE.Matrix4(), shift = new THREE.Matrix4();
  for (const side of Object.keys(wellHoles)) {
    for (const h of wellHoles[side]) {
      local.copy(panelFrames[side]).multiply(shift.makeTranslation(h.x, h.z, 0));
      setFrame(local.clone());
      const bev = h.bev ?? BEV;
      // lip of the hole follows the crown: sweep it with per-point height
      const bevel = (b, d0, z0, d1, z1) => {
        const base = b.count;
        for (const q of h.curve) {
          const zo = crownD(Math.max(-BAND, Math.min(BAND, q.y + q.ny * d0)));
          b.vert(q.x + q.nx * d0, q.y + q.ny * d0, zo + z0, -q.nx * 0.25, -q.ny * 0.25, 1, q.s, 0, -q.ny, q.nx, 0);
          b.vert(q.x + q.nx * d1, q.y + q.ny * d1, zo + z1, -q.nx, -q.ny, 0.35, q.s, 0.02, -q.ny, q.nx, 0);
        }
        for (let j = 0; j < h.curve.length - 1; j++) {
          const a = base + j * 2; // outer, inner
          b.tri(a, a + 2, a + 3); b.tri(a, a + 3, a + 1);
        }
      };
      bevel(B.chamfer, bev, 0, 0, -bev);
      const dz = -h.depth;
      sweep(B.well, h.curve, [[0, -bev + 0.001, 2.2], [0, dz * 0.35, 1], [0, dz, 0.25]]);
      cap(B.well, h.curve, 0, dz, { shade: 0.25 });
      if (h.button) {
        const c = capsuleCurve(h.button.len, h.button.wid, SS);
        sweep(B.titanium, c, [[0, -0.1], [0, 0.012]]);
        const bc = softChamfer([0, 0.012], [-0.03, 0.034], 0.3, 1.25, 6);
        sweep(B.chamfer, c, bc.poly, { normals: bc.normals });
        cap(B.titanium, c, -0.03, 0.034, { uv: (x, y) => [x + h.x, y + 0.31] });
      }
      if (h.usb) {
        // metal shell lining, tongue and contacts
        sweep(B.barrel, h.curve, [[-0.012, -0.07, 0.2], [-0.012, -0.3, 0.08], [-0.012, -0.55, 0.015]]);
        const shell = capsuleCurve(0.9, 0.3, SS);
        sweep(B.barrel, shell, [[0, -0.035, 0.26], [-0.012, -0.042, 0.2], [-0.012, -0.07, 0.2]], { flat: true });
        const tong = capsuleCurve(0.64, 0.078, 8);
        sweep(B.barrel, tong, [[0, -0.6, 0.004], [0, -0.10, 0.03], [-0.012, -0.085, 0.045]]);
        cap(B.barrel, tong, -0.012, -0.085, { shade: 0.045 });
        for (let k = 0; k < 10; k++) {
          const x = (k - 4.5) * 0.052;
          for (const sgn of [1, -1]) {
            const y = sgn * 0.0405, g = B.gold, base = g.count;
            for (const [px, pz] of [[-0.013, -0.40], [0.013, -0.40], [0.013, -0.125], [-0.013, -0.125]]) g.vert(x + px, y, pz, 0, sgn, 0, 0, 0);
            if (sgn < 0) { g.tri(base, base + 1, base + 2); g.tri(base, base + 2, base + 3); }
            else { g.tri(base, base + 2, base + 1); g.tri(base, base + 3, base + 2); }
          }
        }
      }
      if (h.screw) {
        const c = circleCurve(hi ? 32 : 18, 0.06), hex = [];
        for (let k = 0; k <= 5 * 8; k++) {                    // five-lobed recess
          const a = (k / 40) * TAU, r = 0.026 + 0.006 * Math.cos(a * 5);
          hex.push({ x: Math.cos(a) * r, y: Math.sin(a) * r, nx: Math.cos(a), ny: Math.sin(a) });
        }
        withLength(hex);
        sweep(B.turned, c, [[0, -0.06], [0, -0.032], [-0.006, -0.026]]);
        region(B.turned, ringPoints(c, -0.006), [ringPoints(hex, 0, 0, 0, true)], (x, y) => [x, y, -0.026, 0, 0, 1, x, Math.hypot(x, y) * 1.2]);
        sweep(B.well, hex, [[0, -0.026, 1.5], [0, -0.06, 0.3]]);
      }
    }
  }
  setFrame(null);

  // ------------------------------------------------------------- glass, front
  const roundEdge = (w, z0, z1, steps) => {
    const poly = [], normals = [];
    for (let k = 0; k <= steps; k++) {
      const a = (k / steps) * Math.PI / 2, c = Math.cos(a), s = Math.sin(a);
      poly.push([GLASS_D - w + w * c, z0 + (z1 - z0) * s]);
      const nx = c / w, nz = s / (z1 - z0), l = Math.hypot(nx, nz);
      normals.push([nx / l, nz / l]);
    }
    return { poly, normals };
  };
  const planar = (b, from) => {
    for (let k = from; k < b.count; k++) {
      b.uv[k * 2] = b.p[k * 3] / FACE_W + 0.5;
      b.uv[k * 2 + 1] = b.p[k * 3 + 1] / FACE_H + 0.5;
    }
  };
  {
    const e = roundEdge(0.12, 0.352, HD, hi ? 12 : 7);
    sweep(B.frontGlass, outline, [[GLASS_D, 0.27], [GLASS_D, 0.352]]);
    sweep(B.frontGlass, outline, e.poly, { normals: e.normals });
    cap(B.frontGlass, outline, GLASS_D - 0.12, HD);
    planar(B.frontGlass, 0);
    // punch-hole camera: recessed-looking dome with a coated core
    B.selfie.at(new THREE.Matrix4().makeTranslation(PUNCH.x, PUNCH.y, HD + 0.0012));
    dome(B.selfie, 0.085, 0.006, 0, hi ? 48 : 24, 6);
    B.barrel.at(new THREE.Matrix4().makeTranslation(PUNCH.x, PUNCH.y, HD + 0.001));
    sweep(B.barrel, circleCurve(hi ? 64 : 32), [[0.112, 0, 0.02], [0.104, 0.0015, 0.06], [0.088, 0.0012, 0.012]]);
    B.barrel.at(null); B.selfie.at(null);
    // earpiece hairline
    const slot = capsuleCurve(1.25, 0.02, 8);
    B.well.at(new THREE.Matrix4().makeTranslation(0, 7.332, HD + 0.0008));
    cap(B.well, slot, 0, 0, { shade: 1.2 });
    B.well.at(null);
  }

  // -------------------------------------------------------------- glass, back
  const flipY = new THREE.Matrix4().makeRotationY(Math.PI);
  const CAM_HOLE = CAM.r + 0.014;
  {
    B.backGlass.at(flipY);
    const e = roundEdge(0.2, 0.345, HD, hi ? 14 : 8);
    sweep(B.backGlass, outline, [[GLASS_D, 0.27], [GLASS_D, 0.345]]);
    sweep(B.backGlass, outline, e.poly, { normals: e.normals });
    region(B.backGlass, ringPoints(outline, GLASS_D - 0.2), [ringPoints(circleCurve(RS, CAM_HOLE), 0, -CAM.x, CAM.y, true)],
      (x, y) => [x, y, HD, 0, 0, 1, x, y]);
    B.backGlass.at(null);
  }

  // ------------------------------------------------------------ camera module
  // local frame: +Z out of the back, +X to the viewer's right when seen from behind
  const camFrame = new THREE.Matrix4().makeTranslation(CAM.x, CAM.y, -HD).multiply(flipY);
  setFrame(camFrame);
  const ring = circleCurve(RS);
  const DECK_Z = 0.125, DECK_R = 1.952, TOP_Z = 0.178;
  {
    const R = CAM.r, teeth = 300;
    sweep(B.well, ring, [[CAM_HOLE, 0, 1.5], [CAM_HOLE, -0.05, 0.4], [R, -0.05, 0.4]], { flat: true });
    const c1 = softChamfer([R, 0.004], [R - 0.016, 0.026], 0.1, 1.2, 4);
    sweep(B.chamfer, ring, [[R, -0.05], [R, 0.004]]);
    sweep(B.chamfer, ring, c1.poly, { normals: c1.normals });
    sweep(B.knurl, ring, [[R - 0.016, 0.026], [R - 0.016, 0.112]], { uFn: (q) => q.a * teeth });
    const c2 = softChamfer([R - 0.012, 0.114], [R - 0.084, TOP_Z], 0.18, 1.3, hi ? 10 : 6);
    sweep(B.chamfer, ring, [[R - 0.016, 0.112], [R - 0.012, 0.114]]);
    sweep(B.chamfer, ring, c2.poly, { normals: c2.normals });
    // turned land, split by a polished groove
    sweep(B.turned, ring, [[R - 0.084, TOP_Z], [R - 0.205, TOP_Z + 0.002]], { uFn: (q) => q.a * 60 });
    sweep(B.chamfer, ring, [[R - 0.205, TOP_Z + 0.002], [R - 0.212, TOP_Z - 0.006], [R - 0.222, TOP_Z - 0.006], [R - 0.229, TOP_Z + 0.002]], { flat: true });
    sweep(B.turned, ring, [[R - 0.229, TOP_Z + 0.002], [R - 0.272, TOP_Z]], { uFn: (q) => q.a * 60, v0: 0.4 });
    const c3 = softChamfer([0, 0], [-0.06, 0.05], 0.3, 1.25, 8);   // mirrored inward
    sweep(B.chamfer, ring, c3.poly.map(([d, z]) => [R - 0.332 - d, TOP_Z - 0.05 + z]).reverse(),
      { normals: c3.normals.map(([a, z]) => [-a, z]).reverse() });
    sweep(B.well, ring, [[R - 0.332, TOP_Z - 0.05, 2], [R - 0.332, 0.05, 0.4], [DECK_R, 0.05, 0.4]], { flat: true });
  }

  // Three lenses on one shared orbit, angles measured in the viewer's frame.
  const deg = Math.PI / 180;
  const LENSES = [
    { r: 0.80, a: 148 * deg, deep: 1.0 },
    { r: 0.62, a: 250 * deg, deep: 0.9 },
    { r: 0.485, a: 47 * deg, deep: 0.86 },
  ].map((l) => ({ ...l, x: Math.cos(l.a) * ORBIT_R, y: Math.sin(l.a) * ORBIT_R }));
  const FLASH = { r: 0.15, a: 340 * deg }, SENSOR = { r: 0.085, a: 6 * deg }, DOT = { r: 0.04, a: 313 * deg };
  for (const o of [FLASH, SENSOR, DOT]) { o.x = Math.cos(o.a) * ORBIT_R; o.y = Math.sin(o.a) * ORBIT_R; }

  // deck glass, own local geometry so its shader can use object space radius
  const deckMatrix = camFrame.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, DECK_Z));
  B.deck.at(null);
  {
    const lh = LENSES.map((l) => ringPoints(circleCurve(LS, l.r + 0.012), 0, l.x, l.y, true));
    const fh = [FLASH, SENSOR].map((l) => ringPoints(circleCurve(48, l.r + 0.008), 0, l.x, l.y, true));
    region(B.deck, ringPoints(circleCurve(RS, DECK_R - 0.03), 0), [...lh, ...fh], (x, y) => [x, y, 0, 0, 0, 1, x, y]);
    const p = [], nn = [];
    for (let k = 0; k <= 6; k++) {
      const a = (k / 6) * Math.PI / 2;
      p.push([DECK_R - 0.03 + 0.03 * Math.cos(a), -0.02 + 0.02 * Math.sin(a)]);
      nn.push([Math.cos(a), Math.sin(a)]);
    }
    sweep(B.deck, ring, [[DECK_R, -0.08], [DECK_R, -0.02]]);
    sweep(B.deck, ring, p, { normals: nn });
  }

  for (const L of LENSES) {
    const f = deckMatrix.clone().multiply(new THREE.Matrix4().makeTranslation(L.x, L.y, 0));
    setFrame(f); B.deck.at(null);
    const c = circleCurve(LS), R = L.r, r0 = R - 0.135, k = L.deep;
    const uT = { uFn: (q) => q.a * 40 };
    // gap and bezel
    sweep(B.well, c, [[R + 0.012, 0, 1.4], [R + 0.012, -0.06, 0.3], [R, -0.06, 0.3]], { flat: true });
    sweep(B.turned, c, [[R, -0.06], [R, 0.05]], uT);
    const a1 = softChamfer([R, 0.05], [R - 0.034, 0.084], 0.25, 1.3, 6);
    sweep(B.chamfer, c, a1.poly, { normals: a1.normals });
    sweep(B.turned, c, [[R - 0.034, 0.084], [R - 0.088, 0.085]], { ...uT, v0: 0.13 });
    const a2 = softChamfer([0, 0], [-0.034, 0.05], 0.25, 1.25, 6);
    sweep(B.chamfer, c, a2.poly.map(([d, z]) => [R - 0.122 - d, 0.035 + z]).reverse(),
      { normals: a2.normals.map(([x, z]) => [-x, z]).reverse() });
    // black retaining ring
    sweep(B.barrel, c, [[R - 0.122, 0.035, 0.018], [R - 0.126, 0.02, 0.01], [r0 - 0.03, 0.016, 0.012], [r0 - 0.036, 0.010, 0.05], [r0 - 0.038, -0.01, 0.008]], { flat: true });
    // stepped barrel: [radius factor, depth] with darkening shades; polished tips catch light
    const steps = [[0.93, -0.01], [0.90, -0.075], [0.80, -0.085], [0.775, -0.15], [0.67, -0.162], [0.64, -0.225], [0.535, -0.24], [0.51, -0.30], [0.41, -0.315], [0.39, -0.40]];
    for (let s = 0; s < steps.length - 1; s++) {
      const [f0, z0] = steps[s], [f1, z1] = steps[s + 1];
      const fade = Math.pow(1 - s / steps.length, 1.2);
      if (s % 2 === 0) {
        sweep(B.barrel, c, [[r0 * f0, z0 * k, 0.026 * fade], [r0 * f1, z1 * k, 0.006 * fade]]);
      } else {
        const tip = r0 * f1 + 0.009;
        sweep(B.barrel, c, [[r0 * f0, z0 * k, 0.006 * fade], [(r0 * f0 + tip) / 2, (z0 + z1) / 2 * k, 0.016 * fade], [tip, z1 * k, 0.030 * fade]]);
        sweep(B.barrel, c, [[tip, z1 * k, 0.26 * fade], [r0 * f1, z1 * k - 0.006, 0.20 * fade]]);
      }
    }
    // glass stack, outermost last
    dome(B.pupil, r0 * 0.40, r0 * 0.11, -0.40 * k, LS >> 1, 10);
    dome(B.coated, r0 * 0.60, r0 * 0.17, -0.245 * k, LS >> 1, 12);
    dome(B.coated, r0 * 0.86, r0 * 0.13, -0.085 * k, LS, 14);
    dome(B.cover, r0 - 0.03, 0.02, 0.014, LS, 8);
  }

  // flash, sensor, blue satellite
  {
    let f = deckMatrix.clone().multiply(new THREE.Matrix4().makeTranslation(FLASH.x, FLASH.y, 0));
    setFrame(f); B.deck.at(null);
    let c = circleCurve(48);
    sweep(B.well, c, [[FLASH.r + 0.008, 0, 1.4], [FLASH.r + 0.008, -0.05, 0.3], [FLASH.r, -0.05, 0.3]], { flat: true });
    sweep(B.chamfer, c, [[FLASH.r, -0.05], [FLASH.r, 0.004], [FLASH.r - 0.012, 0.012], [FLASH.r - 0.024, 0.004]]);
    const warm = [0.34, 0.25, 0.10], pale = [0.20, 0.20, 0.19];
    sweep(B.flash, c, [[FLASH.r - 0.024, 0.004, [0.06, 0.06, 0.06]], [FLASH.r * 0.72, 0.005, pale], [FLASH.r * 0.5, 0.006, warm], [FLASH.r * 0.28, 0.0065, [0.46, 0.33, 0.08]], [0, 0.007, [0.50, 0.37, 0.10]]], { uFn: (q) => q.a * 8 });
    f = deckMatrix.clone().multiply(new THREE.Matrix4().makeTranslation(SENSOR.x, SENSOR.y, 0));
    setFrame(f); B.deck.at(null);
    sweep(B.chamfer, c, [[SENSOR.r + 0.008, 0], [SENSOR.r + 0.002, 0.006], [SENSOR.r - 0.008, 0.002]]);
    sweep(B.barrel, c, [[SENSOR.r - 0.008, 0.002, 0.06], [SENSOR.r - 0.012, -0.012, 0.02], [SENSOR.r * 0.7, -0.02, 0.006], [SENSOR.r * 0.6, -0.05, 0.003]]);
    dome(B.pupil, SENSOR.r * 0.72, 0.012, -0.026, 32, 6);
    f = deckMatrix.clone().multiply(new THREE.Matrix4().makeTranslation(DOT.x, DOT.y, 0));
    setFrame(f); B.deck.at(null);
    sweep(B.chamfer, circleCurve(40), [[DOT.r + 0.012, 0.0005], [DOT.r + 0.006, 0.006], [DOT.r, 0.004]]);
    dome(B.dot, DOT.r, 0.012, 0.003, 40, 6);
  }
  setFrame(null);

  // ---------------------------------------------------------------- assemble
  const needTan = new Set(['titanium', 'turned', 'knurl', 'flash']);
  const needCol = new Set(['well', 'barrel', 'flash']);
  const meshes = {};
  for (const k of Object.keys(B)) {
    const geo = keep(B[k].build({ tangents: needTan.has(k), colors: needCol.has(k) }));
    const m = new THREE.Mesh(geo, M[k]);
    m.name = k;
    m.castShadow = !['cover', 'coated', 'well'].includes(k);
    if (k === 'deck') { m.applyMatrix4(deckMatrix); }
    if (k === 'coated') m.renderOrder = 2;
    if (k === 'cover') m.renderOrder = 3;
    m.updateMatrix();
    m.matrixAutoUpdate = false;
    meshes[k] = m;
    group.add(m);
  }

  // ----------------------------------------------------------------- anchors
  const anchor = (x, y, z) => { const o = new THREE.Object3D(); o.position.set(x, y, z); group.add(o); return o; };
  const diag = cornerPoint(Math.PI / 4, 0);
  const camTop = -HD - DECK_Z - 0.08;
  const anchors = {
    frameTop: anchor(0, HH, 0),
    frameBottom: anchor(0, -HH, 0),
    rightEdgeFront: anchor(HW + LIP_D, 0, HD),
    rightEdgeBack: anchor(HW + LIP_D, 0, -HD),
    powerButton: anchor(HW + 0.034, PWR.y, 0),
    antenna: anchor(HW, 5.35, 0),
    cornerTR: anchor(diag.x, diag.y, 0),
    cameraCenter: anchor(CAM.x, CAM.y, camTop),
    usbc: anchor(0, -HH, 0),
    screenCenter: anchor(0, 0, HD),
  };

  return {
    group,
    size: { w: W, h: H, d: D },
    anchors,
    screen,
    materials: M,
    meshes,
    update(time) { screen.setTime(time); screen.render(); },
    dispose() {
      screen.dispose();
      for (const d of disposables) d.dispose();
      group.removeFromParent();
    },
  };
}
