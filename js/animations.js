// Choreography. One master timeline, 100 units long, scrubbed by scroll.
// Chapter boundaries: arrival 0-16, design 16-40, display 40-64, performance 64-86, final 86-100.
export const CHAPTER_AT = [0, 14, 41, 64, 87]; // where the counter rolls
export const CHAPTER_REST = [0, 25.5, 60, 78, 100]; // where a chapter link lands

const PI = Math.PI;

export function buildTimeline({ gsap, stage, tall, short }) {
  const { rig } = stage;
  const { phone, cam, frame, light, fx, reveal, screen, hud, tone } = rig;
  const pick = (wide, narrow) => (tall ? narrow : wide);

  // ---------- opening state
  Object.assign(phone, { x: 0, y: 0, z: 0, rx: 0.05, ry: -0.46, rz: 0.0, s: 1 });
  Object.assign(cam, { dist: pick(58, 74), az: 0, el: 0, roll: 0, fov: 24, tx: 0, ty: 0, tz: 0 });
  Object.assign(frame, { x: 0, y: pick(0.06, 0.1) });
  Object.assign(light, { env: 2.1, envY: -0.96, envX: 0, key: 0, keyAz: 1.2, keyEl: 0.4, rim: 0.9 });
  Object.assign(fx, {
    halo: 1, corona: 0.8, split: 0, stretch: 1, flare: 0, dust: 0.8, warm: 0, drift: 0, word: 1, part: 1,
    orbits: 0, spin: 0, floor: 0, dof: 0, focus: 0, vignette: 0.5, bloom: 0.4, exposure: 1, orbitScale: pick(short ? 0.8 : 1, 0.56),
  });
  Object.assign(reveal, { a: 0, b: 0, c: 0 });
  Object.assign(screen, { power: 0, gain: 1 });
  Object.assign(hud, { a: 0, b: 0, c: 0 });
  tone.a.set('#e9eef8'); tone.b.set('#5d6f92');

  const tl = gsap.timeline({ defaults: { ease: 'sine.inOut' }, paused: true });
  const to = (obj, at, end, vars, ease) => tl.to(obj, { ...vars, duration: end - at, ...(ease ? { ease } : {}) }, at);

  // ---------- 1 to 2: out of eclipse, into the metal
  to(phone, 0, 16, { ry: -0.98, rx: 0.02, rz: 0.05 }, 'sine.in');
  to(cam, 0, 15, { dist: pick(47, 64) }, 'sine.in');
  to(fx, 1, 13, { part: 1.9 }, 'power1.in');
  to(fx, 3.5, 11, { word: 0 });
  to(fx, 4, 18, { halo: 0.25, corona: 0.1 });
  to(fx, 0, 100, { drift: 46 }, 'none');

  to(phone, 15, 25.5, { ry: -1.86, rz: 0.26, rx: 0.06 }, 'sine.out');
  to(cam, 14, 25.5, { dist: pick(27, 45), az: 0.16, el: 0.07, ty: 0.6 }, 'power2.inOut');
  to(frame, 13, 25, { x: pick(0.38, 0), y: pick(0, 0.44) }, 'power2.inOut');
  to(light, 10, 20, { env: 1.55, rim: 0.12, key: 0 });
  // the light rakes: this is the orbit of the key around the device
  to(light, 0, 15, { envY: -1.52 }, 'sine.in');
  to(light, 15, 27, { envY: -2.5 }, 'sine.out');
  to(fx, 17, 24, { dof: 0.7, focus: -3.2, vignette: 0.62 });
  to(fx, 16, 24, { dust: 0.45 });
  to(hud, 21.5, 25, { a: 1 }, 'none');
  to(hud, 27.2, 29, { a: 0 }, 'none');

  // ---------- 2b: along the edge, around to the optics
  to(phone, 26, 35, { ry: -2.7, rz: 0.1, rx: -0.08 });
  to(cam, 26.5, 35.5, { dist: pick(21, 33), az: 0.1, el: 0.16, ty: pick(3.5, 3.7), tx: 0.0 });
  to(light, 28, 39, { envY: -4.1, env: 2.3, key: 0.12, keyAz: 0.9 });
  to(fx, 27, 34, { focus: -1.0, dof: 0.75, bloom: 0.24 });
  to(hud, 33, 35.5, { b: 1 }, 'none');
  to(hud, 37.4, 39, { b: 0 }, 'none');
  to(phone, 35, 40, { ry: -2.95, rz: 0.04 }, 'none');
  to(cam, 35.5, 39.5, { dist: pick(19.5, 31) }, 'none');

  // ---------- 2 to 3: the lights go down while the phone turns through its own edge
  to(light, 38, 44.5, { env: 0.05, key: 0, rim: 1.1, envY: -4.9 });
  to(light, 45, 49, { rim: 0.16, env: 0.07 });
  to(phone, 40, 49, { ry: -2 * PI, rz: 0, rx: 0 }, 'power2.inOut');
  to(cam, 39, 49, { dist: pick(45, 68), az: 0, el: 0, ty: 0 }, 'power2.inOut');
  to(frame, 40, 50, { x: pick(-0.3, 0), y: pick(0, 0.3) }, 'power2.inOut');
  to(fx, 39, 46, { dof: 0, focus: 0, bloom: 0.4, halo: 0, corona: 0, dust: 0.06, vignette: 0.7 });

  // ---------- 3: ignition. The screen is the only light in the room.
  tl.set(tone.a, { r: 0.35, g: 0.78, b: 1 }, 48).set(tone.b, { r: 0.04, g: 0.2, b: 0.95 }, 48);
  to(screen, 47.5, 60, { power: 1 }, 'power1.inOut');
  to(fx, 51.2, 53.2, { flare: 1 }, 'power3.in');
  to(fx, 53.2, 58, { flare: 0 }, 'power2.out');
  to(fx, 50, 56, { halo: 1.0, split: 1, stretch: 1.5 }, 'power2.inOut');
  to(fx, 52, 58, { dust: 1, warm: 1, bloom: 0.45 });
  to(light, 52, 59, { env: 0.22, envY: -5.4, rim: 0.4 });
  to(cam, 49, 64, { dist: pick(39, 70), az: -0.12, el: -0.03 }, 'sine.inOut');
  to(phone, 51, 64, { ry: -2 * PI + 0.26, rx: -0.03 }, 'sine.inOut');

  // ---------- 4: light breaks into three orbits
  to(cam, 64, 74, { dist: pick(60, 96), az: 0.1, el: 0.13 }, 'power2.inOut');
  to(frame, 63, 73, { x: short ? 0.46 : 0, y: pick(0, 0.3) }, 'power2.inOut');
  to(phone, 64, 76, { ry: -2 * PI - 2.4, rz: -0.14, rx: 0.1 }, 'sine.inOut');
  to(phone, 76, 87, { ry: -3 * PI - 0.28, rz: 0.1, rx: -0.04 }, 'sine.out');
  to(light, 64, 72, { env: 2.3, rim: 0.5, key: 0 });
  to(light, 64, 82, { envY: -7.3 }, 'sine.inOut');
  to(fx, 64, 70, { halo: 0.42, split: 0.2, stretch: 2.2, warm: 0, bloom: 0.3, dust: 0.9, vignette: 0.5 });
  to(screen, 64, 70, { gain: 0.7 });
  to(fx, 66, 70, { orbits: 1 });
  to(reveal, 66, 73, { a: 1 }, 'power1.inOut');
  to(reveal, 69, 77, { b: 1 }, 'power1.inOut');
  to(reveal, 73, 81, { c: 1 }, 'power1.inOut');
  to(fx, 64, 92, { spin: 1.35 }, 'none');
  tl.to(tone.a, { r: 0.8, g: 0.85, b: 0.95, duration: 6 }, 64).to(tone.b, { r: 0.12, g: 0.16, b: 0.25, duration: 6 }, 64);

  // ---------- 5: everything settles
  to(fx, 85, 91, { orbits: 0 });
  to(fx, 84, 93, { orbitScale: pick(1.35, 0.8) }, 'power1.in');
  to(phone, 87, 97, { ry: -4 * PI - 0.3, rz: 0, rx: 0 }, 'power2.inOut');
  to(phone, 97, 100, { ry: -4 * PI - 0.24 }, 'sine.out');
  to(cam, 85, 97, { dist: pick(55.5, 78), az: 0, el: 0.045, ty: 0 }, 'power2.inOut');
  to(frame, 86, 96, { x: short ? 0.3 : 0, y: pick(0.1, 0.36) }, 'power2.inOut');
  to(light, 87, 97, { env: 2.1, envY: -7.2, rim: 0.5, key: 0 }, 'sine.inOut');
  to(fx, 87, 96, { halo: 0.62, corona: 0.35, split: 0, stretch: 2.0, dust: 0.22, bloom: 0.38, vignette: 0.62, floor: 1 });
  to(screen, 88, 97, { gain: 0.85 });
  tl.to({}, { duration: 0.001 }, 99.999);

  buildCopy({ gsap, tl, tall });
  return tl;
}

// Opacity only, never visibility: hidden chapters stay in the accessibility tree and in tab order.
function buildCopy({ gsap, tl }) {
  const q = (s) => gsap.utils.toArray(s);
  const show = (sel, at) => tl.set(sel, { opacity: 1 }, at);
  const hide = (sel, at) => tl.set(sel, { opacity: 0 }, at);

  const linesIn = (sel, at, dur = 3.4, stagger = 0.7) => tl.fromTo(q(`${sel} .line-inner`),
    { yPercent: 112 }, { yPercent: 0, duration: dur, stagger, ease: 'power3.out', immediateRender: true }, at);
  const linesOut = (sel, at, dur = 2.2, stagger = 0.35) => tl.to(q(`${sel} .line-inner`),
    { yPercent: -112, duration: dur, stagger, ease: 'power2.in' }, at);
  const fadeIn = (els, at, dur = 2.4, stagger = 0.5) => tl.fromTo(els,
    { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: dur, stagger, ease: 'power2.out', immediateRender: true }, at);
  const fadeOut = (els, at, dur = 1.8) => tl.to(els, { opacity: 0, y: -14, duration: dur, ease: 'power1.in' }, at);

  // 1
  // (the container itself belongs to the time-based intro; only children are scrubbed)
  tl.fromTo('.copy--arrival .tagline', { y: 0, opacity: 1 }, { y: -40, opacity: 0, duration: 7, ease: 'power1.in' }, 2.2);
  tl.fromTo('.copy--arrival .scroll-hint', { opacity: 1 }, { opacity: 0, duration: 2.6, ease: 'none' }, 0.4);

  // 2
  show('.copy--design', 17);
  linesIn('.copy--design', 17.2);
  fadeIn(q('.copy--design p[data-anim]'), 20.4);
  fadeOut(q('.copy--design p[data-anim]'), 36.4);
  linesOut('.copy--design', 36.6);
  hide('.copy--design', 40.5);

  // 3
  show('.copy--display', 54.5);
  linesIn('.copy--display', 55);
  fadeIn(q('.copy--display p[data-anim]'), 57.6);
  fadeOut(q('.copy--display p[data-anim]'), 63);
  linesOut('.copy--display', 63);
  hide('.copy--display', 66.8);

  // 4
  show('.copy--performance', 67.6);
  linesIn('.copy--performance', 68, 3.2, 1.2);
  tl.fromTo('.features', { opacity: 0 }, { opacity: 1, duration: 2 }, 70.2);
  q('.features li').forEach((li, i) => fadeIn(li, 70.4 + i * 2.9, 2.4, 0));
  q('.features li').forEach((li, i) => fadeOut(li, 84.6 + i * 0.25, 1.6));
  linesOut('.copy--performance', 85);
  hide('.copy--performance', 88.6);

  // 5
  show('.copy--final', 91);
  linesIn('.copy--final', 92, 4.2, 0.9);
  fadeIn(q('.copy--final [data-anim]:not(.line-inner)'), 95.4, 2.6, 0.6);
  tl.set('#cta', { pointerEvents: 'auto' }, 95.4);
}

// ---------- time-based opening (plays once, on top of the scroll rig)
export function playIntro({ gsap, rig, reduced, skip }) {
  const { intro } = rig;
  const header = '.site-header, .orbit-nav';
  if (skip || reduced) {
    Object.assign(intro, { v: 1, letters: 1, light: 1 });
    gsap.set(header, { opacity: 1 });
    gsap.set('.copy--arrival', { opacity: 1 });
    return null;
  }
  const tl = gsap.timeline();
  tl.fromTo(intro, { letters: 0 }, { letters: 1, duration: 1.8, ease: 'sine.inOut' }, 0.7)
    .fromTo(intro, { light: 0 }, { light: 1, duration: 3.6, ease: 'power2.inOut' }, 1.5)
    .fromTo(intro, { v: 0 }, { v: 1, duration: 4.4, ease: 'power3.inOut' }, 1.5)
    .fromTo(header, { opacity: 0 }, { opacity: 1, duration: 1.4, ease: 'sine.out' }, 4.0)
    .fromTo('.copy--arrival', { opacity: 0 }, { opacity: 1, duration: 1.8, ease: 'sine.out' }, 3.9);
  return tl;
}
