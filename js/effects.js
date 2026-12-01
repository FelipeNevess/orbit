// Everything around the phone: dust, eclipse halo, 3D wordmark, orbits, wet floor.
// All objects are created once; animation only touches uniforms and transforms.
import * as THREE from 'three';
import { Reflector } from 'three/addons';

const ADD = {
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
};

/* ---------- dust ---------- */
function createDust(count) {
  const pos = new Float32Array(count * 3);
  const rnd = new Float32Array(count * 2);
  let s = 7;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (r() - 0.5) * 110;
    pos[i * 3 + 1] = (r() - 0.5) * 60;
    pos[i * 3 + 2] = -60 + r() * 100;
    rnd[i * 2] = r();
    rnd[i * 2 + 1] = r();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aRnd', new THREE.BufferAttribute(rnd, 2));
  const uniforms = {
    uTime: { value: 0 }, uOpacity: { value: 0 }, uDrift: { value: 0 }, uPx: { value: 900 },
    uFocus: { value: 55 }, uTint: { value: new THREE.Color(0.75, 0.82, 1) }, uWarm: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    ...ADD, uniforms,
    vertexShader: /* glsl */ `
      attribute vec2 aRnd; uniform float uTime, uDrift, uPx, uFocus; varying float vA; varying float vR;
      void main(){
        vec3 p = position;
        p.y = mod(p.y + uDrift * (0.5 + aRnd.x) + uTime * (0.10 + aRnd.y * 0.22) + 30.0, 60.0) - 30.0;
        p.x += sin(uTime * 0.11 + aRnd.x * 40.0) * 1.4;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float d = -mv.z;
        float defocus = clamp(abs(d - uFocus) / uFocus, 0.0, 1.0);
        float size = mix(0.045, 0.19, defocus) * (0.5 + aRnd.y);
        gl_PointSize = max(size * uPx * 2.35 / max(d, 1.0), 1.0);
        vA = mix(1.0, 0.14, defocus) * smoothstep(3.0, 16.0, d) * (0.45 + 0.55 * sin(uTime * (0.3 + aRnd.x) + aRnd.y * 30.0));
        vR = aRnd.x;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uOpacity, uWarm; uniform vec3 uTint; varying float vA; varying float vR;
      void main(){
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.12, d) * vA * uOpacity;
        vec3 c = mix(uTint, vec3(1.0, 0.55, 0.32), uWarm * step(0.62, vR));
        gl_FragColor = vec4(c * a * 0.85, 1.0);
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return { points, uniforms };
}

/* ---------- eclipse halo ---------- */
function createHalo() {
  const uniforms = {
    uPower: { value: 0 }, uCorona: { value: 0 }, uA: { value: new THREE.Color('#dbe6ff') },
    uB: { value: new THREE.Color('#2f6bff') }, uSplit: { value: 0 }, uStretch: { value: 1 }, uTime: { value: 0 }, uFace: { value: 1 },
  };
  const mat = new THREE.ShaderMaterial({
    ...ADD, uniforms, depthTest: true,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform float uPower, uCorona, uSplit, uStretch, uTime, uFace; uniform vec3 uA, uB; varying vec2 vUv;
      // distance to the phone silhouette, so the light leaks around its outline
      float box(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
      void main(){
        vec2 p = vUv * vec2(60.0, 60.0);
        float d = max(box(p, vec2(mix(0.15, 2.6, uFace), 6.6), mix(0.15, 2.0, uFace)), 0.0);
        float ang = atan(p.y, p.x);
        float breathe = 1.0 + 0.08 * sin(ang * 3.0 + uTime * 0.4) + 0.05 * sin(ang * 7.0 - uTime * 0.27);
        float core = exp(-d * 0.62 * breathe) * uCorona;
        float mid  = exp(-d * 0.19) * 0.10;
        float wide = exp(-length(p * vec2(1.0 / uStretch, 1.25)) * 0.085) * 0.06;
        float side = smoothstep(-22.0, 22.0, p.x * 0.8 - p.y * 0.6);
        vec3 tint = mix(uB, uA, mix(core, side, uSplit));
        float edge = smoothstep(1.0, 0.45, length(vUv));
        vec3 c = (mix(tint, uA, core * 0.7) * (core + mid) + mix(uB, tint, uSplit) * wide) * uPower * edge;
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), mat);
  mesh.renderOrder = -5;
  return { mesh, uniforms };
}

/* ---------- ignition flare: one anamorphic line when the screen wakes ---------- */
function createFlare() {
  const uniforms = { uPower: { value: 0 } };
  const mat = new THREE.ShaderMaterial({
    ...ADD, uniforms, depthTest: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform float uPower; varying vec2 vUv;
      void main(){
        float x = abs(vUv.x), y = abs(vUv.y);
        float l = exp(-y * 34.0) * pow(1.0 - x, 3.0);
        float g = exp(-length(vUv * vec2(9.0, 2.2)) * 5.0);
        gl_FragColor = vec4((vec3(0.16, 0.38, 1.0) * l * 0.9 + vec3(0.55, 0.72, 1.0) * g * 0.6) * uPower, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(70, 9), mat);
  mesh.renderOrder = 20;
  return { mesh, uniforms };
}

/* ---------- 3D wordmark ---------- */
// Stroke letterforms on a 100-unit cap height: the same drawing as the header logo.
const LETTERS = {
  O: { w: 100, draw(g) { g.arc(50, 50, 45, -0.98, Math.PI * 2 - 1.45); }, dot: [50 + 45 * Math.cos(-1.215), 50 + 45 * Math.sin(-1.215)] },
  R: { w: 78, draw(g) { g.moveTo(5, 100); g.lineTo(5, 5); g.lineTo(45, 5); g.arc(45, 31, 26, -Math.PI / 2, Math.PI / 2); g.lineTo(5, 57); g.moveTo(44, 57); g.lineTo(74, 99); } },
  B: { w: 80, draw(g) { g.moveTo(5, 5); g.lineTo(46, 5); g.arc(46, 26.5, 21.5, -Math.PI / 2, Math.PI / 2); g.lineTo(5, 48); g.moveTo(46, 48); g.arc(50, 71.5, 23.5, -Math.PI / 2, Math.PI / 2); g.lineTo(5, 95); g.moveTo(5, 0.9); g.lineTo(5, 99.1); } },
  I: { w: 10, draw(g) { g.moveTo(5, 0); g.lineTo(5, 100); } },
  T: { w: 84, draw(g) { g.moveTo(0, 5); g.lineTo(84, 5); g.moveTo(42, 5); g.lineTo(42, 100); } },
};
const WORD = ['O', 'R', 'B', 'I', 'T'];
const GAP = 34;

function letterTexture(key) {
  const L = LETTERS[key];
  const k = 3; const pad = 14;
  const c = document.createElement('canvas');
  c.width = (L.w + pad * 2) * k; c.height = (100 + pad * 2) * k;
  const g = c.getContext('2d');
  g.scale(k, k); g.translate(pad, pad);
  g.strokeStyle = '#fff'; g.lineWidth = 8.2; g.lineJoin = 'round'; g.lineCap = 'butt';
  g.beginPath(); L.draw(g); g.stroke();
  if (L.dot) { g.fillStyle = '#3a74ff'; g.beginPath(); g.arc(L.dot[0], L.dot[1], 6.6, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return { tex: t, w: (L.w + pad * 2) / 100, h: (100 + pad * 2) / 100 };
}

function createWordmark() {
  const group = new THREE.Group();
  const total = WORD.reduce((a, l) => a + LETTERS[l].w, 0) + GAP * (WORD.length - 1);
  let x = -total / 2;
  const letters = WORD.map((key, i) => {
    const { tex, w, h } = letterTexture(key);
    const mat = new THREE.MeshBasicMaterial({ map: tex, ...ADD });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    const cx = (x + LETTERS[key].w / 2) / 100;
    x += LETTERS[key].w + GAP;
    m.renderOrder = -4;
    group.add(m);
    return { mesh: m, mat, cx, side: i < 2 ? -1 : 1, alpha: 0 };
  });
  return {
    group, letters, width: total / 100,
    // part: extra distance opened between OR and BIT, in cap heights
    layout(part, opacity, level) {
      for (const l of letters) {
        l.mesh.position.x = l.cx + l.side * part;
        const a = l.alpha * opacity;
        l.mat.color.setScalar(a * level);
        l.mesh.visible = a > 0.003;
      }
    },
  };
}

/* ---------- three orbits ---------- */
function createOrbits(quality) {
  const group = new THREE.Group();
  const high = quality === 'high';
  const trailFrag = /* glsl */ `
    uniform float uHead, uReveal, uOpacity, uTail, uBase; uniform vec3 uColor; varying float vT;
    void main(){
      float drawn = step(vT, uReveal);
      float behind = fract(uHead - vT);
      float tail = pow(1.0 - behind, uTail);
      float hot = smoothstep(0.985, 1.0, 1.0 - behind);
      gl_FragColor = vec4((uColor * (uBase + tail * 1.25) + vec3(1.0) * hot * 2.4) * drawn * uOpacity, 1.0);
    }`;
  const mk = (extra) => ({
    uHead: { value: 0 }, uReveal: { value: 0 }, uOpacity: { value: 0 }, uTail: { value: 5 },
    uBase: { value: 0.05 }, uColor: { value: new THREE.Color('#cfdcff') }, ...extra,
  });
  const orbits = [];

  // 1. 120 ticks: one per frame, in one second of the display.
  {
    const R = 8.8; const n = 120;
    const geo = new THREE.InstancedBufferGeometry();
    const box = new THREE.BoxGeometry(0.03, 0.03, 0.5);
    geo.index = box.index; geo.attributes.position = box.attributes.position;
    const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = i / n;
    geo.setAttribute('aT', new THREE.InstancedBufferAttribute(a, 1));
    geo.instanceCount = n;
    const u = mk({ uR: { value: R }, uBase: { value: 0.14 }, uTail: { value: 7 } });
    const mat = new THREE.ShaderMaterial({
      ...ADD, uniforms: u,
      vertexShader: /* glsl */ `
        attribute float aT; uniform float uR, uHead; varying float vT;
        void main(){
          vT = aT; float behind = fract(uHead - aT);
          vec3 p = position; p.z *= 1.0 + 1.5 * pow(1.0 - behind, 9.0);
          float a = aT * 6.28318; float c = cos(a), s = sin(a);
          float rr = uR + p.z;
          vec3 w = vec3(c * rr - s * p.x, p.y, s * rr + c * p.x);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(w, 1.0);
        }`,
      fragmentShader: trailFrag,
    });
    const m = new THREE.Mesh(geo, mat); m.frustumCulled = false;
    const g = new THREE.Group(); g.add(m); g.rotation.set(0.34, 0, -0.16); group.add(g);
    orbits.push({ g, u, R });
  }
  // 2. Titanium: one thin machined ring carrying a trail of light.
  let band;
  {
    const R = 10.8;
    const geo = new THREE.TorusGeometry(R, 0.03, 6, high ? 320 : 180);
    geo.rotateX(Math.PI / 2);
    const u = mk({ uTail: { value: 4 }, uBase: { value: 0.0 }, uColor: { value: new THREE.Color('#eef3ff') } });
    const mat = new THREE.ShaderMaterial({
      ...ADD, uniforms: u,
      vertexShader: 'varying float vT; void main(){ vT = fract(atan(position.z, position.x) / 6.28318 + 1.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: trailFrag,
    });
    const bandGeo = new THREE.CylinderGeometry(R - 0.12, R - 0.12, 0.26, high ? 220 : 140, 1, true);
    band = new THREE.MeshStandardMaterial({
      color: '#a9adb3', metalness: 1, roughness: 0.4, side: THREE.DoubleSide, transparent: true, opacity: 0,
    });
    const g = new THREE.Group();
    g.add(new THREE.Mesh(bandGeo, band), new THREE.Mesh(geo, mat));
    g.rotation.set(0.12, 0, 0.42); group.add(g);
    orbits.push({ g, u, R });
  }
  // 3. Neural: a band of nodes with short links, firing as the head passes.
  {
    const R = 12.2; const n = high ? 260 : 130;
    let s = 11; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const P = [];
    for (let i = 0; i < n; i++) {
      const t = i / n + (r() - 0.5) / n; const a = t * Math.PI * 2;
      const rr = R + (r() - 0.5) * 1.3;
      P.push([Math.cos(a) * rr, (r() - 0.5) * 1.0, Math.sin(a) * rr, (t + 1) % 1]);
    }
    const pos = new Float32Array(n * 3); const tt = new Float32Array(n);
    P.forEach((p, i) => { pos.set(p.slice(0, 3), i * 3); tt[i] = p[3]; });
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    pg.setAttribute('aT', new THREE.BufferAttribute(tt, 1));
    const lp = []; const lt = [];
    for (let i = 0; i < n; i++) for (let j = i + 1; j < Math.min(n, i + 6); j++) {
      const a = P[i]; const b = P[j];
      if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1.0) { lp.push(a[0], a[1], a[2], b[0], b[1], b[2]); lt.push(a[3], b[3]); }
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
    lg.setAttribute('aT', new THREE.Float32BufferAttribute(lt, 1));
    const u = mk({ uTail: { value: 6 }, uBase: { value: 0.07 }, uColor: { value: new THREE.Color('#6f9bff') }, uPx: { value: 900 } });
    const vs = /* glsl */ `
      attribute float aT; uniform float uPx, uHead; varying float vT;
      void main(){ vT = aT; vec4 mv = modelViewMatrix * vec4(position, 1.0); float b = pow(1.0 - fract(uHead - aT), 8.0);
        gl_PointSize = (0.1 + 0.14 * b) * uPx * 2.35 / -mv.z; gl_Position = projectionMatrix * mv; }`;
    const dotFrag = trailFrag.replace('void main(){', 'void main(){ float dd = length(gl_PointCoord - 0.5); if (dd > 0.5) discard;');
    const g = new THREE.Group();
    const pts = new THREE.Points(pg, new THREE.ShaderMaterial({ ...ADD, uniforms: u, vertexShader: vs, fragmentShader: dotFrag }));
    const lines = new THREE.LineSegments(lg, new THREE.ShaderMaterial({ ...ADD, uniforms: u, vertexShader: vs, fragmentShader: trailFrag }));
    pts.frustumCulled = lines.frustumCulled = false;
    g.add(lines, pts); g.rotation.set(0.16, 0, -0.3); group.add(g);
    orbits.push({ g, u, R });
  }

  return {
    group, orbits, band,
    setPx(px) { orbits[2].u.uPx.value = px; },
    // world position of an orbit's light head
    headPosition(i, out) {
      const o = orbits[i]; const a = o.u.uHead.value * Math.PI * 2;
      out.set(Math.cos(a) * o.R, 0, Math.sin(a) * o.R);
      return o.g.localToWorld(out);
    },
  };
}

/* ---------- wet-black floor ---------- */
function createFloor(quality) {
  const res = quality === 'high' ? 1024 : 512;
  const floor = new Reflector(new THREE.PlaneGeometry(220, 160), {
    textureWidth: res, textureHeight: res, clipBias: 0.001, multisample: quality === 'high' ? 4 : 0,
    shader: {
      name: 'WetFloor',
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uOpacity: { value: 0 }, uCenter: { value: new THREE.Vector2() } },
      vertexShader: /* glsl */ `
        uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW;
        void main(){ vUv = textureMatrix * vec4(position, 1.0); vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse; uniform float uOpacity; uniform vec2 uCenter; varying vec4 vUv; varying vec3 vW;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){
          vec2 uv = vUv.xy / vUv.w;
          float n = h(gl_FragCoord.xy);
          vec3 c = vec3(0.0); float w = 0.0;
          float spread = 0.0022 + 0.00035 * length(vW.xz - uCenter);
          for (int i = 0; i < 9; i++) {
            float a = (float(i) + n) * 2.39996; float r = sqrt((float(i) + 0.5) / 9.0) * spread;
            c += min(texture2D(tDiffuse, uv + vec2(cos(a) * 0.7, sin(a) * 2.6) * r).rgb, vec3(4.0)); w += 1.0;
          }
          c /= w;
          float fall = exp(-length((vW.xz - uCenter) * vec2(0.045, 0.035)));
          gl_FragColor = vec4(c * 0.3 * fall * uOpacity, 1.0);
        }`,
    },
  });
  floor.material.transparent = true;
  floor.material.blending = THREE.AdditiveBlending;
  floor.material.depthWrite = false;
  floor.rotation.x = -Math.PI / 2;
  floor.visible = false;
  return floor;
}

export function createEffects({ scene, quality }) {
  const dust = createDust(quality === 'high' ? 700 : 240);
  const halo = createHalo();
  const flare = createFlare();
  const word = createWordmark();
  const orbits = createOrbits(quality);
  const floor = createFloor(quality);
  scene.add(dust.points, halo.mesh, flare.mesh, word.group, orbits.group, floor);
  return { dust, halo, flare, word, orbits, floor };
}
