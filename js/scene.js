// Stage: renderer, lights, phone and effects, all driven by one plain `rig` object.
// animations.js writes the rig; this file is the only place that reads it.
import * as THREE from 'three';
import { createStudioEnvironment } from './environment.js';
import { createPhone } from './phone.js';
import { createEffects } from './effects.js';
import { createPost } from './post.js';

// Hue-preserving ceiling on reflected light. Hairline chamfers catching a softbox
// would otherwise resolve to crawling, beaded highlights even with MSAA.
THREE.ShaderChunk.opaque_fragment = `
  { float peak = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
    outgoingLight *= min(1.0, 2.1 / max(peak, 1e-4)); }
` + THREE.ShaderChunk.opaque_fragment;

const MAX_PIXELS = { high: 4.2e6, low: 1.5e6 };
const DPR_CAP = { high: 2, low: 1.75 };

// Same breakpoint as the stacked layout in style.css (copy under the phone).
export const STACKED = '(max-width: 899px) and (min-height: 541px), (max-aspect-ratio: 1/1)';

// Phones held sideways: copy beside the phone.
export const SHORT = '(max-height: 540px) and (min-aspect-ratio: 1/1)';

export function detectQuality() {
  const coarse = matchMedia('(pointer: coarse)').matches;
  const cores = navigator.hardwareConcurrency || 4;
  const mem = navigator.deviceMemory || 8;
  return coarse || cores <= 4 || mem <= 4 || Math.min(innerWidth, innerHeight) < 560 ? 'low' : 'high';
}

export function createRig() {
  return {
    phone: { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, s: 1 },
    cam: { dist: 58, az: 0, el: 0, roll: 0, fov: 24, tx: 0, ty: 0, tz: 0 },
    frame: { x: 0, y: 0 }, // lens shift in NDC: moves the composition, not the perspective
    light: { env: 0.1, envY: 0, envX: 0, key: 0, keyAz: 0.6, keyEl: 0.5, rim: 0 },
    fx: {
      halo: 0, corona: 0, split: 0, stretch: 1, flare: 0, dust: 0, warm: 0, drift: 0,
      word: 0, part: 0, orbits: 0, spin: 0, floor: 0, dof: 0, focus: 0, vignette: 0.55, bloom: 0.35, exposure: 1,
      orbitScale: 1,
    },
    reveal: { a: 0, b: 0, c: 0 },
    screen: { power: 0, gain: 1 },
    hud: { a: 0, b: 0, c: 0 },
    tone: { a: new THREE.Color('#dbe6ff'), b: new THREE.Color('#2f6bff') },
    intro: { v: 0, letters: 0, light: 0 }, // time-based opening, blended over the scroll rig
  };
}

export function createStage({ canvas, quality, reduced }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.setClearColor(0x000000, 1);
  renderer.toneMapping = THREE.NoToneMapping; // graded in post
  renderer.info.autoReset = false;

  const scene = new THREE.Scene();
  scene.environment = createStudioEnvironment(renderer);
  const camera = new THREE.PerspectiveCamera(24, 1, 1, 260);

  const key = new THREE.DirectionalLight('#ffffff', 0);
  const rimL = new THREE.DirectionalLight('#9dbcff', 0);
  const rimR = new THREE.DirectionalLight('#ffffff', 0);
  rimL.position.set(-9, 5, -10);
  rimR.position.set(10, 3, -9);
  scene.add(key, rimL, rimR);

  const phone = createPhone({ renderer, quality });
  const pivot = new THREE.Group();
  pivot.add(phone.group);
  scene.add(pivot);

  const fx = createEffects({ scene, quality });
  fx.floor.position.y = -9.1;
  fx.word.group.position.z = -13;

  const post = createPost({ renderer, scene, camera, quality });
  const rig = createRig();

  // Interaction layer, added on top of the directed motion.
  const user = { rx: 0, ry: 0, tx: 0, ty: 0, px: 0, py: 0, cx: 0, cy: 0, explore: 0 };

  const stacked = matchMedia(STACKED);
  const short = matchMedia(SHORT);
  const size = { w: 1, h: 1, dpr: 1, tall: false, short: false, scale: 1 };
  function resize() {
    const w = canvas.clientWidth || innerWidth;
    const h = canvas.clientHeight || innerHeight;
    // 1x desktop screens get mild supersampling: thin chamfer highlights need it.
    let dpr = Math.min(Math.max(window.devicePixelRatio || 1, quality === 'high' ? 1.5 : 1), DPR_CAP[quality]);
    dpr = Math.min(dpr, Math.sqrt(MAX_PIXELS[quality] / (w * h))) * size.scale;
    size.tall = stacked.matches; size.short = short.matches;
    if (w === size.w && h === size.h && dpr === size.dpr) return; // mobile URL bar
    size.w = w; size.h = h; size.dpr = dpr;
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    post.resize(w, h, dpr);
    camera.aspect = w / h;
    fx.dust.uniforms.uPx.value = h * dpr;
    fx.orbits.setPx(h * dpr);
  }
  resize();

  const target = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  let lastRy = null;
  let motion = 0;

  function applyCamera(time) {
    const c = rig.cam;
    const az = c.az + user.cx * 0.05 * (1 - user.explore);
    const el = c.el + user.cy * 0.035 * (1 - user.explore);
    target.set(c.tx, c.ty, c.tz);
    camera.position.set(
      target.x + Math.sin(az) * Math.cos(el) * c.dist,
      target.y + Math.sin(el) * c.dist,
      target.z + Math.cos(az) * Math.cos(el) * c.dist,
    );
    camera.up.set(Math.sin(c.roll), Math.cos(c.roll), 0);
    camera.lookAt(target);
    camera.fov = c.fov;
    camera.updateProjectionMatrix();
    camera.projectionMatrix.elements[8] = -rig.frame.x * (1 - user.explore);
    camera.projectionMatrix.elements[9] = -rig.frame.y * (1 - user.explore * 0.4);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.updateMatrixWorld();
  }

  function applyPhone(time) {
    const p = rig.phone;
    const i = rig.intro.v;
    const back = 1 - i;
    const idle = reduced ? 0 : 1;
    pivot.position.set(
      p.x,
      p.y - back * 2.2 + Math.sin(time * 0.55) * 0.1 * idle,
      p.z - back * 34,
    );
    pivot.rotation.set(
      p.rx + back * 0.35 + user.rx + Math.sin(time * 0.42) * 0.008 * idle - user.cy * 0.03,
      p.ry - back * 1.1 + user.ry + Math.sin(time * 0.31) * 0.02 * idle + user.cx * 0.05,
      p.rz - back * 0.12,
      'ZXY', // turntable first, then tilt, then lean
    );
    pivot.scale.setScalar(p.s);
    pivot.updateMatrixWorld(true);
  }

  function applyLight() {
    const l = rig.light;
    const m = rig.intro.light;
    // Mirror-polished up close; satin from afar, where a mirror chamfer is thinner than a pixel.
    phone.materials.chamfer.roughness = THREE.MathUtils.lerp(0.1, 0.4, THREE.MathUtils.smoothstep(rig.cam.dist, 24, 42));
    scene.environmentIntensity = l.env * m;
    scene.environmentRotation.set(l.envX, l.envY, 0);
    key.intensity = l.key * m;
    key.position.set(Math.sin(l.keyAz) * Math.cos(l.keyEl), Math.sin(l.keyEl), Math.cos(l.keyAz) * Math.cos(l.keyEl)).multiplyScalar(20);
    rimL.intensity = l.rim * m;
    rimR.intensity = l.rim * 0.75 * m;
  }

  function applyEffects(time) {
    const f = rig.fx;
    const m = rig.intro.light;
    // halo sits behind the device and always faces the lens
    const hu = fx.halo.uniforms;
    tmp.copy(pivot.position).sub(camera.position).normalize();
    fx.halo.mesh.position.copy(pivot.position).addScaledVector(tmp, 7);
    fx.halo.mesh.quaternion.copy(camera.quaternion);
    hu.uPower.value = f.halo * m; hu.uCorona.value = f.corona; hu.uSplit.value = f.split;
    hu.uStretch.value = f.stretch; hu.uTime.value = reduced ? 0 : time;
    // the silhouette narrows as the phone turns edge-on, and the light with it
    hu.uFace.value = Math.abs(Math.cos(pivot.rotation.y - Math.atan2(camera.position.x - pivot.position.x, camera.position.z - pivot.position.z)));
    hu.uA.value.copy(rig.tone.a); hu.uB.value.copy(rig.tone.b);
    fx.halo.mesh.visible = hu.uPower.value > 0.002;

    fx.flare.uniforms.uPower.value = f.flare;
    fx.flare.mesh.visible = f.flare > 0.002;
    fx.flare.mesh.position.copy(pivot.position);
    fx.flare.mesh.quaternion.copy(camera.quaternion);

    const du = fx.dust.uniforms;
    du.uTime.value = reduced ? 0 : time; du.uOpacity.value = f.dust * m; du.uDrift.value = f.drift;
    du.uFocus.value = rig.cam.dist; du.uWarm.value = f.warm;
    fx.dust.points.visible = du.uOpacity.value > 0.003;

    // wordmark: sized to the lens so it fills the frame at any aspect
    const depth = rig.cam.dist + 13;
    const visH = 2 * depth * Math.tan((rig.cam.fov * Math.PI) / 360);
    const visW = visH * camera.aspect;
    const cap = size.tall ? (visW * 0.84) / fx.word.width : Math.min(visW * 0.105, visH * 0.3);
    const part = size.tall ? 0 : f.part * rig.intro.v;
    fx.word.group.scale.setScalar(cap);
    fx.word.group.position.x = size.tall ? 0 : 0.15 * cap * Math.min(part, 1);
    fx.word.group.position.y = size.tall ? visH * 0.262 - rig.frame.y * visH * 0.5 + f.part * 3 : 0;
    const L = fx.word.letters;
    for (let i = 0; i < L.length; i++) L[i].alpha = THREE.MathUtils.smoothstep(rig.intro.letters, i * 0.14, i * 0.14 + 0.44);
    fx.word.layout(part * (4.9 / Math.max(cap, 0.01)) * 1.28, f.word, 0.74);
    fx.word.group.visible = f.word > 0.003;

    const o = fx.orbits;
    o.group.visible = f.orbits > 0.003;
    if (o.group.visible) {
      o.group.position.copy(pivot.position);
      o.group.scale.setScalar(f.orbitScale);
      const tSpin = reduced ? 0 : time;
      const rv = rig.reveal; const r = [rv.a, rv.b, rv.c];
      for (let i = 0; i < 3; i++) {
        const u = o.orbits[i].u;
        u.uOpacity.value = f.orbits; u.uReveal.value = r[i];
        u.uHead.value = (f.spin * (1 - i * 0.17) + tSpin * (0.035 - i * 0.007) + i * 0.31) % 1;
      }
      o.band.opacity = f.orbits * rv.b;
    }

    const fu = fx.floor.material.uniforms;
    fu.uOpacity.value = f.floor;
    fu.uCenter.value.set(pivot.position.x, pivot.position.z);
    fx.floor.visible = f.floor > 0.004;
  }

  function applyScreen(time) {
    phone.screen.setPower(rig.screen.power);
    phone.screen.setTime(reduced ? 12 : time);
    phone.screen.render();
    const g = phone.materials.frontGlass;
    if (g) g.emissiveIntensity = rig.screen.gain * emissiveBase;
  }
  const emissiveBase = phone.materials.frontGlass ? phone.materials.frontGlass.emissiveIntensity || 1 : 1;

  function applyPost(time, dt) {
    const u = post.uniforms;
    const f = rig.fx;
    const ry = pivot.rotation.y;
    if (lastRy === null) lastRy = ry;
    const visW = 2 * rig.cam.dist * Math.tan((rig.cam.fov * Math.PI) / 360) * camera.aspect;
    const v = ((ry - lastRy) * 3.6) / visW * Math.min(1, 0.0167 / Math.max(dt, 0.001));
    lastRy = ry;
    motion += (THREE.MathUtils.clamp(v * 0.9, -0.011, 0.011) - motion) * 0.35;
    u.uMotion.value.set(reduced || Math.abs(motion) < 4e-4 ? 0 : motion, 0);
    u.uFocus.value = rig.cam.dist + f.focus;
    u.uDof.value = f.dof * (1 - user.explore);
    u.uTime.value = reduced ? 0 : time % 10;
    u.uVignette.value = f.vignette;
    u.uExposure.value = f.exposure;
    post.bloom.strength = f.bloom;
    post.bloom.enabled = f.bloom > 0.01;
  }

  function update(time, dt) {
    const k = 1 - Math.exp(-dt * 3.2);
    user.cx += (user.px - user.cx) * k;
    user.cy += (user.py - user.cy) * k;
    const kr = 1 - Math.exp(-dt * 7);
    user.rx += (user.tx - user.rx) * kr;
    user.ry += (user.ty - user.ry) * kr;
    applyPhone(time);
    applyCamera(time);
    applyLight();
    applyEffects(time);
    applyScreen(time);
    applyPost(time, dt);
  }

  // Project a world point to CSS pixels.
  function project(v, out) {
    tmp.copy(v).project(camera);
    out.x = (tmp.x * 0.5 + 0.5) * size.w;
    out.y = (-tmp.y * 0.5 + 0.5) * size.h;
    out.z = tmp.z;
    return out;
  }

  return {
    renderer, scene, camera, phone, pivot, fx, post, rig, user, size, resize, update, project,
    render() { renderer.info.reset(); post.render(); },
    // Adaptive resolution. The caller applies the resize at the start of a frame.
    degrade() { if (size.scale > 0.6) { size.scale *= 0.84; return true; } return false; },
    upgrade() { size.scale = Math.min(1, size.scale / 0.84); },
    async compile() {
      try {
        // Same target as the real pass, otherwise the warmed programs are the wrong variants.
        renderer.setRenderTarget(post.composer.readBuffer);
        const hidden = [];
        scene.traverse((o) => { if (!o.visible) { hidden.push(o); o.visible = true; } });
        const job = renderer.compileAsync(scene, camera);
        hidden.forEach((o) => { o.visible = false; });
        renderer.setRenderTarget(null);
        await job;
      } catch { renderer.setRenderTarget(null); /* compiled lazily instead */ }
    },
  };
}
