// The display: one fragment shader rendered into an HDR target that the front
// glass uses as its emissive map. Every frame is a pure function of (power, time).
import * as THREE from 'three';

const UI_W = 1080;

const VERT = /* glsl */`
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;

const FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform float uTime, uPower, uGain, uBezel, uCorner;
uniform vec2 uFace;     // glass size in cm
uniform vec3 uPunch;    // x, y, radius in cm
uniform sampler2D tUI;

#define TAU 6.28318530718
#define sat(x) clamp(x, 0., 1.)

mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

float hash(vec2 p){
  vec3 p3 = fract(vec3(p.xyx) * .1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f*f*f*(f*(f*6. - 15.) + 10.);
  return mix(mix(hash(i), hash(i + vec2(1,0)), u.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), u.x), u.y) * 2. - 1.;
}
const mat2 M = mat2(1.6, 1.2, -1.2, 1.6);
float fbm(vec2 p){
  float a = .5, s = 0.;
  for (int i = 0; i < OCTAVES; i++){ s += a * noise(p); p = M * p; a *= .5; }
  return s;
}

float fbm2(vec2 p){ return .62 * noise(p) + .30 * noise(M * p); }

const float DISC = .245;
const vec2 ORBIT = vec2(.395, .105);
const float TILT = .42;

// One folded sheet of light: razor-sharp leading edge, long liquid tail.
// x = tail body, y = hot crest, z = fine filaments
vec3 sheet(float h, float along, float soft, float px){
  float e = smoothstep(-px * 1.5, px * 1.5, h);
  float tail = exp(-max(h, 0.) * soft) * e;
  float crest = exp(-abs(h) * 120.) + .5 * exp(-abs(h) * 34.);
  float n = fbm2(vec2(along * 1.1, h * 6.));
  float k = h * 88. + n * 4.2 + along * 1.4;
  float f = pow(.5 + .5 * cos(k), 14.);
  float f2 = pow(.5 + .5 * cos(k * .41 + 1.7 - along * 2.2), 26.);
  float f3 = pow(.5 + .5 * cos(k * 2.7 + n * 3.), 5.) * .22;
  return vec3(tail, crest, (f * .60 + f2 * 1.15 + f3) * tail);
}

vec3 wallpaper(vec2 q, float t, float calm){
  float d = length(q);
  // Space bends around the planet.
  vec2 r = rot(-.95 * exp(-d * 2.6) + .06 * sin(t * .11)) * q;
  r *= 1. - .10 * exp(-d * d * 9.);
  vec2 w = r;
  vec2 n1 = vec2(fbm2(w * 1.05 + vec2(2.3, t * .045)), fbm2(w * 1.05 + vec2(7.1, -t * .038)));
  w += .36 * n1;
  w += .060 * vec2(noise(w * 2.9 + vec2(t * .05, 4.)), noise(w * 2.9 + vec2(9., -t * .05)));
  w += .010 * vec2(noise(w * 9. + 4.), noise(w * 9. - 7.));

  vec3 col = vec3(.0012, .0022, .0055);
  float px = 1.6 / 840.;

  for (int i = 0; i < 6; i++){
    float fi = float(i);
    vec2 l = rot(.62 + .23 * sin(fi * 2.4 + 1.) ) * w;
    float bow = .17 * sin(l.x * (1.9 + .33 * fi) + fi * 1.9 + t * (.10 + .016 * fi));
    float h = l.y + bow + (fi - 2.55) * .255;
    if (mod(fi, 2.) > .5) h = -h;
    vec3 s = sheet(h, l.x + fi * 3., 6.5 + 2.2 * sin(fi * 3.3), px);

    // Light travels along each ribbon, so it never reads as a flat stripe.
    float flow = .5 + .5 * sin(l.x * (2.6 + fi * .4) - t * (.22 + .03 * fi) + fi * 2.7 + n1.x * 3.);
    flow = mix(.10, 1., flow * flow);

    vec3 body, hot;
    if (i == 0)      { body = vec3(.010, .075, .62); hot = vec3(.22, .62, 1.25); }
    else if (i == 1) { body = vec3(1.0, .125, .016); hot = vec3(1.7, .56, .16); }
    else if (i == 2) { body = vec3(.012, .16, .95); hot = vec3(.70, 1.10, 1.50); }
    else if (i == 3) { body = vec3(.000, .40, .72); hot = vec3(.30, 1.25, 1.55); }
    else if (i == 4) { body = vec3(1.05, .21, .035); hot = vec3(1.8, .85, .34); }
    else             { body = vec3(.010, .060, .50); hot = vec3(.25, .75, 1.35); }

    col *= 1. - .90 * s.x;                                 // sheets occlude what lies behind
    col += body * s.x * (.10 + .62 * flow) * (.35 + .65 * s.x);
    col += hot * s.z * flow * .55;
    col += hot * s.y * flow * flow * 1.15;
  }

  // Deep shadow pools keep the contrast, and leave air for the interface.
  float pool = fbm(q * 1.4 + 11. + t * .02) * .5 + .5;
  col *= mix(.25, 1.15, smoothstep(.18, .72, pool + .18 * (1. - d)));
  col *= mix(1., .30, calm * smoothstep(.26, .74, q.y));
  col *= mix(1., .34, calm * smoothstep(.52, .95, -q.y));
  col += col * col * .22;

  // Eclipse: dark planet, light arriving from upper right.
  float a = atan(q.y, q.x);
  float lit = .5 + .5 * cos(a - 1.02 - .05 * sin(t * .13));
  float key = pow(lit, 4.), back = pow(1. - lit, 5.);
  float o = d - DISC;
  float outside = smoothstep(-.0015, .0015, o);
  col *= mix(1., 1. - .80 * exp(-max(o, 0.) * 16.) , .85);
  col *= outside;
  float lim = fbm(q * 7. + vec2(t * .03, 2.)) * .5 + .5;
  vec3 disc = vec3(.0008, .0012, .0022);
  disc += vec3(.05, .16, .42) * key * exp(o * 34.) * (.5 + .7 * lim);
  disc += vec3(.34, .07, .02) * back * exp(o * 46.) * .55;
  col += disc * (1. - outside);
  float haze = exp(-max(o, 0.) * 11.) * outside;
  col *= 1. - .7 * haze * key;
  col += vec3(.03, .27, .95) * haze * key * .95;
  col += vec3(.10, .40, .75) * haze * lit * lit * .12;
  col += vec3(.95, .20, .05) * exp(-max(o, 0.) * 22.) * outside * back * .40;
  float rim = exp(-abs(o - .001) * 330.);
  col += vec3(1.5, 1.9, 2.3) * rim * (key * 1.7 + pow(lit, 24.) * 1.9);
  col += vec3(1.5, .48, .16) * rim * back * 1.1;
  // Diamond flare on the rim.
  vec2 fp = q - DISC * vec2(cos(1.02), sin(1.02));
  float fl = length(fp);
  col += vec3(.60, 1.0, 1.5) * (exp(-fl * 24.) * .8 * mix(.16, 1., outside) + .9 / (1. + fl * fl * 30000.));
  // coral over blue must never drift into violet
  col.r -= .8 * max(0., min(col.r, col.b) - col.g);
  return min(col, vec3(2.4));
}

// Spiral-born orbit line. Returns line coverage (x) and soft glow (y).
vec2 orbitTrace(vec2 q, float head){
  vec2 e = rot(TILT) * q / ORBIT;
  float m = length(e);
  float th = atan(e.y, e.x); if (th < 0.) th += TAU;
  vec2 acc = vec2(0.);
  float g = m / max(length(e / ORBIT) , 1e-3);             // metric to distance
  for (int i = 0; i < 2; i++){
    float phi = th + float(i) * TAU;
    float behind = head - phi;
    if (behind < 0.) continue;
    float rho = smoothstep(0., 2.4, phi);
    float dist = abs(m - rho) * g;
    float tail = exp(-behind * .62);
    acc += vec2(exp(-dist * dist * 300000.) + .35 * exp(-dist * 420.), exp(-dist * 34.)) * tail;
  }
  return acc;
}

void main(){
  if (uPower <= 0.){ gl_FragColor = vec4(0., 0., 0., 1.); return; }
  vec2 p = (vUv - .5) * uFace;
  vec2 q = p / (uFace.y * .5);
  float t = uTime;
  vec3 col = vec3(0.);

  float kPoint = sat(uPower / .12);
  float kTrace = sat((uPower - .12) / .23);
  float kShock = sat((uPower - .35) / .35);
  float kUI    = sat((uPower - .70) / .30);

  const vec3 BLUE = vec3(.028, .147, 1.);                  // #2f6bff, linear

  // 1. ignition ------------------------------------------------------------
  float d = length(q);
  float traceE = kTrace * kTrace * (3. - 2. * kTrace);
  float head = traceE * (TAU + 2.9);
  float rhoH = smoothstep(0., 2.4, head);
  vec2 hp = transpose(rot(TILT)) * (vec2(cos(head), sin(head)) * ORBIT * rhoH);
  float alive = 1. - smoothstep(0., .22, kShock);
  if (alive > 0.){
    float dh = length(q - hp);
    float ig = smoothstep(0., 1., kPoint);
    float pop = 1. + 1.3 * exp(-pow((kPoint - .55) * 4.2, 2.));
    float rad = mix(.0012, .0060, ig);
    float core = smoothstep(rad * 1.5, rad * .45, dh);
    vec3 pt = mix(BLUE * 1.6, vec3(1.1, 1.5, 2.2), .25 + .75 * kTrace) * core * ig * 2.2;
    pt += BLUE * exp(-dh * 52.) * 1.15 * ig * pop;
    pt += BLUE * exp(-dh * 11.) * .16 * ig * pop;
    pt += BLUE * .55 * ig * exp(-abs(q.y - hp.y) * 900.) * exp(-abs(q.x - hp.x) * 14.);
    col += pt * alive * (1. - .75 * smoothstep(.8, 1., kTrace));

    // 2. orbit line --------------------------------------------------------
    if (kTrace > 0.){
      vec2 tr = orbitTrace(q, head);
      float charge = smoothstep(.72, 1., kTrace);
      col += (mix(BLUE * 2.0, vec3(.9, 1.4, 2.1), sat(tr.x * tr.x * .8)) * tr.x * 1.35 + BLUE * tr.y * .30) * alive;
      vec2 e = rot(TILT) * q / ORBIT;
      float m = length(e);
      float ds = abs(m - 1.) * m / max(length(e / ORBIT), 1e-3);
      col += (vec3(.7, 1.15, 1.9) * exp(-ds * ds * 160000.) * 1.6 + BLUE * exp(-ds * 26.) * .55) * charge * alive;
    }
  }

  // 3. shockwave -----------------------------------------------------------
  if (kShock > 0.){
    float grow = kShock * kShock * (1.9 - .9 * kShock);
    vec2 ab = mix(ORBIT, vec2(.30), smoothstep(0., .55, kShock));
    vec2 e = rot(TILT * (1. - smoothstep(0., .6, kShock))) * q / ab;
    float m = length(e);
    float g = m / max(length(e / ab), 1e-3);
    float F = mix(1., 4.9, grow);
    float ripple = (noise(normalize(q + 1e-4) * 1.7 + t * .05) * .035) * smoothstep(0., .5, kShock);
    float sd = (m - F) * g + ripple;
    float life = 1. - smoothstep(.86, 1., kShock);
    float open = smoothstep(0., .10, kShock);

    float reveal = smoothstep(.012, -.012, sd) * open;
    if (reveal > 0.){
      float lens = exp(-pow((sd + .055) / .075, 2.)) * life;
      vec2 dir = q / max(d, 1e-4);
      vec2 q2 = q - dir * lens * .050 * smoothstep(.15, .5, kShock);
      q2 *= 1. + .16 * (1. - smoothstep(0., 1., kShock)) ;
      float young = exp(min(sd, 0.) * 5.5);
      vec3 wp = wallpaper(q2, t, smoothstep(0., 1., kUI));
      float settle = 1. + life * young * 1.1;
      // Exposure blooms open after the front passes, then settles.
      float expo = mix(.55, 1., smoothstep(0., .75, kShock));
      col += wp * reveal * settle * expo;
      col += (vec3(.0, .16, .55) * young * young * .30 + vec3(.0, .55, .85) * exp(min(sd, 0.) * 20.) * .40) * reveal * life;
    }
    float ahead = max(sd, 0.), edge = abs(sd);
    vec3 hot = vec3(1.5, 1.95, 2.5) * exp(-edge * edge * 26000.) * 1.5;
    hot += vec3(.35, .85, 1.7) * exp(-edge * 75.) * 1.1;
    hot += BLUE * exp(-ahead * 13.) * .60 * step(0., sd);
    col += hot * life * open;
  }

  // 4. interface -----------------------------------------------------------
  if (kUI > 0.){
    float ease = 1. - pow(1. - kUI, 3.);
    // orbital dial: passes behind the planet, then in front of it
    vec2 e = rot(TILT) * q / ORBIT;
    float m = length(e);
    float th = atan(e.y, e.x);
    float ds = abs(m - 1.) * m / max(length(e / ORBIT), 1e-3);
    float hide = 1. - smoothstep(DISC + .004, DISC - .004, d) * step(0., e.y);
    float sweep = smoothstep(0., .12, ease * (TAU + .2) - mod(th + 1.9, TAU));
    float px = 1.3 / 1554. * 2.;
    float line = smoothstep(px * 1.15, px * .2, ds);
    col = mix(col, vec3(.86, .93, 1.), line * hide * sweep * .62);
    float da = -1.9 + .9 * TAU * ease + t * .12;
    vec2 dp = transpose(rot(TILT)) * (vec2(cos(da), sin(da)) * ORBIT);
    float front = 1. - smoothstep(DISC + .004, DISC - .004, length(dp)) * step(0., sin(da));
    float dd = length(q - dp);
    float da1 = smoothstep(0., .25, kUI) * front;
    col = mix(col, vec3(0.), smoothstep(.0185, .0165, dd) * da1 * .55);
    col = mix(col, BLUE * 1.05 + vec3(.0, .02, .0), smoothstep(.0118, .0102, dd) * da1);
    col += BLUE * exp(-dd * 70.) * .35 * da1;

    vec2 uv = vUv;
    float own = sat(kUI * 2.1 - (1. - vUv.y) * .9);
    own = own * own * (3. - 2. * own);
    uv = (uv - .5) * mix(.955, 1., own) + .5;
    uv.y += (1. - own) * .010;
    vec4 ui = textureLod(tUI, uv, (1. - own) * 4.5);
    float txt = ui.r * own;
    col = mix(col, vec3(.97, .985, 1.), sat(txt));
    col += vec3(.05, .12, .4) * textureLod(tUI, uv, 4.5).r * own * .10;
  }

  // glass mask -------------------------------------------------------------
  vec2 b = uFace * .5 - uBezel;
  vec2 k = max(abs(p) - b + uCorner, 0.);
  float sdf = pow(pow(k.x, 2.5) + pow(k.y, 2.5), .4) - uCorner;
  float aa = uFace.x / 720.;
  float mask = smoothstep(aa, -aa, sdf);
  mask *= smoothstep(-aa, aa, length(p - uPunch.xy) - uPunch.z);
  col *= mask * uGain;
  col += (hash(gl_FragCoord.xy + fract(t)) - .5) * .0012 * mask;   // dither
  gl_FragColor = vec4(max(col, 0.), 1.);
}`;

/** Paints the static interface (white coverage in R on black). */
function paintUI(canvas) {
  const g = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height, u = w / 1080;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#000';
  g.fillRect(0, 0, w, h);
  g.fillStyle = g.strokeStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  const fam = '"Zalando Sans Expanded", "Zalando Sans", "Helvetica Neue", Arial, sans-serif';
  const cx = w / 2;

  g.font = `200 ${Math.round(232 * u)}px ${fam}`;
  if ('letterSpacing' in g) g.letterSpacing = `${-6 * u}px`;
  g.fillText('04:12', cx, h * 0.208);
  if ('letterSpacing' in g) g.letterSpacing = '0px';
  g.font = `300 ${Math.round(36 * u)}px ${fam}`;
  g.globalAlpha = 0.86;
  g.fillText('Thursday, orbit 01', cx, h * 0.208 + 78 * u);
  g.globalAlpha = 1;

  // status: carrier and battery, barely there
  const sy = 92 * u;
  g.font = `400 ${Math.round(27 * u)}px ${fam}`;
  g.globalAlpha = 0.8;
  g.lineWidth = 3 * u;
  g.lineCap = 'round';
  const bx = w - 150 * u;
  g.beginPath(); g.roundRect(bx, sy - 13 * u, 52 * u, 26 * u, 9 * u); g.stroke();
  g.beginPath(); g.roundRect(bx + 6 * u, sy - 7 * u, 30 * u, 14 * u, 4 * u); g.fill();
  g.textAlign = 'left';
  g.fillText('Orbit', 104 * u, sy + 9 * u);
  g.textAlign = 'center';
  g.globalAlpha = 1;

  // four glyph buttons
  const y = h * 0.872, r = 72 * u, step = 222 * u;
  g.lineWidth = 3.6 * u;
  for (let i = 0; i < 4; i++) {
    const x = cx + (i - 1.5) * step;
    g.globalAlpha = 0.32;
    g.lineWidth = 2.4 * u;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke();
    g.globalAlpha = 1;
    g.lineWidth = 4 * u;
    const s = 25 * u;
    g.beginPath();
    if (i === 0) {                                   // two overlapping orbits
      g.ellipse(x, y, s * 1.15, s * 0.5, -0.5, 0, 7); g.stroke();
      g.beginPath(); g.arc(x, y, 5.5 * u, 0, 7); g.fill();
    } else if (i === 1) {                            // rising waves
      for (let k = -1; k <= 1; k++) {
        const hh = (k === 0 ? 1 : 0.5) * s;
        g.moveTo(x + k * s * 0.72, y - hh); g.lineTo(x + k * s * 0.72, y + hh);
      }
      g.stroke();
    } else if (i === 2) {                            // crescent
      g.arc(x, y, s, 0.6, 0.6 + Math.PI * 1.42); g.stroke();
      g.beginPath(); g.arc(x + s * 0.62, y - s * 0.2, 6 * u, 0, 7); g.fill();
    } else {                                         // aperture
      g.arc(x, y, s, 0, 7); g.stroke();
      g.beginPath(); g.arc(x, y, s * 0.36, 0, 7); g.stroke();
    }
  }
  g.globalAlpha = 0.9;
  g.beginPath(); g.roundRect(cx - 148 * u, h * 0.972 - 4.5 * u, 296 * u, 9 * u, 4.5 * u); g.fill();
  g.globalAlpha = 1;
}

/**
 * @param {{renderer:THREE.WebGLRenderer, quality:'high'|'low', face:{w:number,h:number}, bezel:number, corner:number, punch:{x:number,y:number,r:number}}} o
 */
export function createScreen({ renderer, quality, face, bezel, corner, punch }) {
  const hi = quality === 'high';
  const W = hi ? 840 : 420, H = Math.round(W * face.h / face.w);
  const target = new THREE.WebGLRenderTarget(W, H, {
    type: THREE.HalfFloatType,
    depthBuffer: false,
    stencilBuffer: false,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    anisotropy: Math.min(hi ? 16 : 4, renderer.capabilities.getMaxAnisotropy()),
  });
  target.texture.name = 'orbit-screen';

  const canvas = document.createElement('canvas');
  canvas.width = hi ? UI_W : UI_W / 2;
  canvas.height = Math.round(canvas.width * face.h / face.w);
  paintUI(canvas);
  const ui = new THREE.CanvasTexture(canvas);
  ui.colorSpace = THREE.NoColorSpace;
  ui.minFilter = THREE.LinearMipmapLinearFilter;

  const uniforms = {
    uTime: { value: 0 }, uPower: { value: 0 }, uGain: { value: 1 },
    uFace: { value: new THREE.Vector2(face.w, face.h) },
    uBezel: { value: bezel }, uCorner: { value: corner },
    uPunch: { value: new THREE.Vector3(punch.x, punch.y, punch.r) },
    tUI: { value: ui },
  };
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader: VERT, fragmentShader: FRAG,
    defines: { OCTAVES: hi ? 4 : 3 }, depthTest: false, depthWrite: false, toneMapped: false,
  });
  // A full-screen triangle, so nothing depends on an addon here.
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(mesh);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  let dirty = true;
  return {
    uniforms, target,
    /** Pure function of p, safe to scrub in either direction. */
    setPower(p) {
      const v = p <= 0.0005 ? 0 : p > 1 ? 1 : p;
      if (v !== uniforms.uPower.value) { uniforms.uPower.value = v; dirty = true; }
    },
    setTime(s) {
      if (s === uniforms.uTime.value) return;
      uniforms.uTime.value = s;
      if (uniforms.uPower.value > 0) dirty = true;
    },
    invalidate() { dirty = true; },
    /** Re-rasterises the target only when something visible changed. */
    render() {
      if (!dirty) return false;
      dirty = false;
      const prev = renderer.getRenderTarget();
      const xr = renderer.xr.enabled, auto = renderer.shadowMap.autoUpdate;
      renderer.xr.enabled = false;
      renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(prev);
      renderer.xr.enabled = xr;
      renderer.shadowMap.autoUpdate = auto;
      return true;
    },
    redrawUI() { paintUI(canvas); ui.needsUpdate = true; dirty = true; },
    dispose() { target.dispose(); ui.dispose(); material.dispose(); geometry.dispose(); },
  };
}
