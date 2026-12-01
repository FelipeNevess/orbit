// Pointer, cursor, CTA, chapter nav, counter and explore mode.
import { CHAPTER_AT, CHAPTER_REST } from './animations.js';

const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
const $ = (s) => document.querySelector(s);

export function createInteractions({ gsap, stage, lenis, getTrigger, reduced }) {
  const { user } = stage;
  const root = document.documentElement;

  /* ---------- pointer parallax ---------- */
  if (fine && !reduced) {
    addEventListener('pointermove', (e) => {
      user.px = (e.clientX / innerWidth) * 2 - 1;
      user.py = (e.clientY / innerHeight) * 2 - 1;
    }, { passive: true });
    document.addEventListener('pointerleave', () => { user.px = user.py = 0; });
  }

  /* ---------- cursor ---------- */
  const cursor = $('.cursor');
  if (fine && cursor) {
    const move = gsap.quickSetter(cursor, 'css');
    const pos = { x: -100, y: -100, tx: -100, ty: -100 };
    let seen = false;
    addEventListener('pointermove', (e) => {
      pos.tx = e.clientX; pos.ty = e.clientY;
      if (!seen) { seen = true; pos.x = pos.tx; pos.y = pos.ty; root.classList.add('has-cursor'); }
      cursor.classList.toggle('is-active', !!e.target.closest?.('a,button'));
    }, { passive: true });
    addEventListener('pointerdown', () => cursor.classList.add('is-down'));
    addEventListener('pointerup', () => cursor.classList.remove('is-down'));
    gsap.ticker.add(() => {
      if (!seen) return;
      const k = reduced ? 1 : 0.32;
      pos.x += (pos.tx - pos.x) * k; pos.y += (pos.ty - pos.y) * k;
      move({ x: pos.x, y: pos.y });
    });
  }

  /* ---------- scroll helpers ---------- */
  const yOf = (t) => {
    const st = getTrigger();
    return st ? st.start + (st.end - st.start) * (t / 100) : 0;
  };
  const go = (index) => {
    const y = yOf(CHAPTER_REST[index]);
    if (lenis) {
      const dist = Math.abs(y - scrollY) / innerHeight;
      lenis.scrollTo(y, { duration: Math.min(5.5, 1.4 + dist * 0.75), easing: (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2) });
    } else scrollTo(0, y);
  };

  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('a[href^="#"]');
    if (!a) return;
    const i = [...document.querySelectorAll('.chapter')].findIndex((c) => `#${c.id}` === a.getAttribute('href'));
    if (i < 0 || root.classList.contains('no-webgl')) return;
    e.preventDefault();
    leave({ focus: false });
    history.replaceState(null, '', a.getAttribute('href'));
    // Keyboard and screen reader users land in the chapter, not just the camera.
    document.querySelector(`${a.getAttribute('href')} :is(h1, h2)`)?.focus({ preventScroll: true });
    go(i);
  });

  /* ---------- counter + narrative progress ---------- */
  const digit = $('#scene-current');
  const links = [...document.querySelectorAll('[data-nav]')];
  const path = $('#orbit-progress');
  const dot = $('#orbit-dot');
  const bar = $('#orbit-bar');
  const total = path ? path.getTotalLength() : 0;
  let current = -1;

  function setChapter(i) {
    if (i === current) return;
    const dir = i > current ? 1 : -1;
    const first = current < 0;
    current = i;
    links.forEach((l) => (Number(l.dataset.nav) === i ? l.setAttribute('aria-current', 'true') : l.removeAttribute('aria-current')));
    root.dataset.chapter = i;
    if (!digit) return;
    const label = `0${i + 1}`;
    if (first || reduced) { digit.textContent = label; return; }
    gsap.killTweensOf(digit);
    gsap.timeline()
      .to(digit, { yPercent: -110 * dir, duration: 0.22, ease: 'power2.in' })
      .add(() => { digit.textContent = label; })
      .fromTo(digit, { yPercent: 110 * dir }, { yPercent: 0, duration: 0.4, ease: 'power3.out', immediateRender: false });
  }

  function onProgress(p) {
    const t = p * 100;
    let i = 0;
    while (i < 4 && t >= CHAPTER_AT[i + 1]) i++;
    setChapter(i);
    // The stops are evenly spaced on the arc, chapters are not: remap piecewise.
    const s = [0, CHAPTER_REST[1], CHAPTER_REST[2], CHAPTER_REST[3], 100];
    let k = 0; while (k < 3 && t > s[k + 1]) k++;
    const arc = (k + Math.max(0, Math.min(1, (t - s[k]) / (s[k + 1] - s[k])))) / 4;
    if (path) {
      path.style.strokeDashoffset = 1 - arc;
      if (dot) { const pt = path.getPointAtLength(total * arc); dot.setAttribute('cx', pt.x); dot.setAttribute('cy', pt.y); }
    }
    if (bar) bar.style.transform = `scaleX(${arc})`;
  }
  if (path) path.style.strokeDasharray = 1;

  /* ---------- CTA ---------- */
  const cta = $('#cta');
  if (cta && fine && !reduced) {
    const toX = gsap.quickTo(cta, 'x', { duration: 0.6, ease: 'power3.out' });
    const toY = gsap.quickTo(cta, 'y', { duration: 0.6, ease: 'power3.out' });
    cta.addEventListener('pointermove', (e) => {
      const r = cta.getBoundingClientRect();
      const x = e.clientX - r.left; const y = e.clientY - r.top;
      cta.style.setProperty('--mx', `${x}px`); cta.style.setProperty('--my', `${y}px`);
      toX((x - r.width / 2) * 0.16); toY((y - r.height / 2) * 0.22);
    });
    cta.addEventListener('pointerleave', () => { toX(0); toY(0); });
  }

  /* ---------- explore mode: the visitor holds the phone ---------- */
  const barEl = $('#explore-bar');
  const exit = $('#explore-exit');
  const canvas = stage.renderer.domElement;
  const spin = { vx: 0, vy: 0, id: null, x: 0, y: 0, sx: 0, sy: 0, t: 0, active: false, left: 0 };
  const cleanup = [];
  const listen = (target, type, fn, options) => {
    target.addEventListener(type, fn, options);
    cleanup.push(() => target.removeEventListener(type, fn, options));
  };

  function enter() {
    // The exit and entry buttons overlap on phones: a double tap must not bounce back in.
    if (spin.active || performance.now() - spin.left < 450) return;
    spin.active = true;
    gsap.killTweensOf(user);
    lenis?.stop();
    root.classList.add('is-exploring');
    barEl?.removeAttribute('hidden');
    gsap.to(user, { explore: 1, duration: reduced ? 0 : 1.2, ease: 'power2.inOut' });
    if (!reduced) gsap.to(user, { ty: user.ty + Math.PI * 2, duration: 2.6, ease: 'power3.inOut' });
    exit?.focus({ preventScroll: true });
  }
  function leave({ focus = true } = {}) {
    if (!spin.active) return;
    spin.active = false;
    spin.id = null;
    spin.vx = spin.vy = 0;
    spin.left = performance.now();
    gsap.killTweensOf(user);
    root.classList.remove('is-exploring', 'is-grabbing');
    // unwind to the nearest whole turn so it never spins back through many laps
    user.ry -= Math.round(user.ry / (Math.PI * 2)) * Math.PI * 2;
    user.ty = user.ry;
    gsap.to(user, {
      tx: 0, ty: 0, explore: 0, duration: reduced ? 0 : 1.1, ease: 'power3.inOut',
      onComplete: () => { if (!spin.active) barEl?.setAttribute('hidden', ''); },
    });
    lenis?.start();
    if (focus) cta?.focus({ preventScroll: true });
  }
  if (cta) listen(cta, 'click', enter);
  if (exit) listen(exit, 'click', () => leave());
  // Tabbing to the button from anywhere brings its chapter on screen first.
  if (cta) listen(cta, 'focus', () => {
    if (spin.active || (current === 4 && getComputedStyle(cta).pointerEvents === 'auto')) return;
    const y = yOf(100);
    if (lenis) { lenis.resize(); lenis.scrollTo(y, { immediate: true, force: true }); } else scrollTo(0, y);
    requestAnimationFrame(() => getTrigger()?.getTween?.()?.progress?.(1));
  });
  listen(window, 'keydown', (e) => {
    if (!spin.active || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'Escape') { e.preventDefault(); leave(); return; }
    const onButton = !!e.target.closest?.('button,a');
    const arrow = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
    if (arrow) {
      gsap.killTweensOf(user, 'tx,ty');
      user.tx = Math.max(-1, Math.min(1, user.tx + arrow[0] * 0.28));
      user.ty += arrow[1] * 0.28;
    } else if (!(['PageDown', 'PageUp', 'Home', 'End'].includes(e.key) || (e.key === ' ' && !onButton))) return;
    e.preventDefault();
  });
  // Native scrolling is blocked too (Lenis may be absent under reduced motion).
  const block = (e) => { if (spin.active) e.preventDefault(); };
  listen(window, 'wheel', block, { passive: false });
  listen(window, 'touchmove', block, { passive: false });

  listen(canvas, 'pointerdown', (e) => {
    if (!spin.active || spin.id !== null) return;
    gsap.killTweensOf(user, 'tx,ty');
    spin.id = e.pointerId; spin.x = e.clientX; spin.y = e.clientY; spin.t = e.timeStamp;
    spin.sx = e.clientX; spin.sy = e.clientY;
    spin.vx = spin.vy = 0;
    canvas.setPointerCapture(e.pointerId);
    root.classList.add('is-grabbing');
  });
  listen(canvas, 'pointermove', (e) => {
    if (e.pointerId !== spin.id) return;
    const dx = e.clientX - spin.x; const dy = e.clientY - spin.y;
    spin.x = e.clientX; spin.y = e.clientY; spin.t = e.timeStamp;
    spin.vx = dx * 0.0085; spin.vy = dy * 0.006;
    user.ty += spin.vx;
    user.tx = Math.max(-1, Math.min(1, user.tx + spin.vy));
  });
  const release = (e) => {
    if (e.pointerId !== spin.id) return;
    // A plain tap turns the phone too, so dragging is never required.
    if (e.type === 'pointerup' && Math.hypot(e.clientX - spin.sx, e.clientY - spin.sy) < 6) {
      user.ty += (e.clientX < innerWidth / 2 ? -1 : 1) * 0.5;
      spin.vx = spin.vy = 0;
    }
    if (e.timeStamp - spin.t > 80) spin.vx = spin.vy = 0; // held still: no fling
    spin.id = null;
    root.classList.remove('is-grabbing');
  };
  listen(canvas, 'pointerup', release);
  listen(canvas, 'pointercancel', release);

  function update(dt) {
    if (!spin.active || spin.id !== null) return;
    if (Math.abs(spin.vx) > 1e-4) { user.ty += spin.vx * dt * 60; spin.vx *= Math.exp(-dt * 2.4); }
  }

  function destroy() {
    leave({ focus: false });
    cleanup.forEach((off) => off());
    barEl?.setAttribute('hidden', '');
  }

  return { onProgress, update, go, enter, leave, destroy };
}
