import { createStage, detectQuality, STACKED, SHORT } from './scene.js';
import { buildTimeline, playIntro, CHAPTER_REST } from './animations.js';
import { createInteractions } from './interactions.js';
import { createHud } from './hud.js';

const { gsap, ScrollTrigger, Lenis } = window;
const root = document.documentElement;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Undo hooks collected during boot, so a failure at any point leaves a clean static page.
const undo = [];

function fallback(reason) {
  while (undo.length) { try { undo.pop()(); } catch { /* best effort */ } }
  root.classList.add('no-webgl', 'is-ready');
  root.classList.remove('js', 'is-exploring', 'has-cursor');
  console.info('ORBIT fallback:', reason);
}

function unsupported() {
  if (!gsap || !ScrollTrigger || !Lenis) return 'A library did not load';
  if (!CSS.supports('selector(&)')) return 'CSS nesting is not available';
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return 'WebGL 2 is not available';
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return 'HDR targets are not available';
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    return 'WebGL 2 is not available';
  }
  return '';
}

async function boot() {
  const why = unsupported();
  if (why) return fallback(why);

  gsap.registerPlugin(ScrollTrigger);
  ScrollTrigger.config({ ignoreMobileResize: true });

  const canvas = document.querySelector('#stage');
  const quality = new URLSearchParams(location.search).get('quality') === 'low' ? 'low'
    : new URLSearchParams(location.search).get('quality') === 'high' ? 'high' : detectQuality();
  const stage = createStage({ canvas, quality, reduced });
  root.dataset.quality = quality;

  /* ---------- smooth scroll ---------- */
  const lenis = reduced ? null : new Lenis({ lerp: 0.085, wheelMultiplier: 0.85, syncTouch: false });
  if (lenis) {
    const tick = (t) => lenis.raf(t * 1000);
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add(tick);
    undo.push(() => { gsap.ticker.remove(tick); lenis.destroy(); });
  }
  gsap.ticker.lagSmoothing(reduced ? 500 : 0);
  const jump = (y) => {
    if (!lenis) { scrollTo(0, y); return; }
    lenis.resize(); // its own measurement is debounced and would clamp to the old length
    lenis.scrollTo(y, { immediate: true, force: true });
  };

  /* ---------- choreography ---------- */
  let trigger = null;
  let timeline = null;
  let progress = 0;
  let booted = false;
  let pending = null; // progress to restore after a layout switch
  const yOf = (p) => trigger.start + (trigger.end - trigger.start) * p;
  const ui = createInteractions({ gsap, stage, lenis, getTrigger: () => trigger, reduced });
  undo.push(() => ui.destroy());

  const isTall = matchMedia(STACKED);
  const isShort = matchMedia(SHORT);
  const mm = gsap.matchMedia();
  undo.push(() => mm.revert());
  mm.add({ tall: STACKED, short: SHORT, all: 'all' }, (ctx) => {
    // Rotating the device must not skip chapters. Both queries may flip, so this can run twice.
    if (booted && pending === null) pending = progress;
    const held = pending ?? progress;
    const { tall, short } = ctx.conditions;
    timeline = buildTimeline({ gsap, stage, tall, short });
    const onMove = (self) => {
      // Mid-rotation the document has shrunk but the timeline is still the old one.
      if (self !== trigger || pending !== null || isTall.matches !== !!tall || isShort.matches !== !!short) return;
      progress = self.progress;
      ui.onProgress(progress);
    };
    trigger = ScrollTrigger.create({
      trigger: '#story', start: 'top top', end: 'bottom bottom',
      animation: timeline, scrub: reduced ? true : 0.9, onUpdate: onMove,
    });
    if (booted) {
      const mine = trigger;
      requestAnimationFrame(() => {
        if (mine !== trigger) return;
        ScrollTrigger.refresh();
        jump(yOf(held));
        requestAnimationFrame(() => { if (mine === trigger) pending = null; });
      });
    }
    ui.onProgress(held);
    return () => { trigger = null; };
  });

  const hud = createHud({ stage, svg: document.querySelector('#hud'), labels: document.querySelector('#hud-labels') });

  /* ---------- frame ---------- */
  let last = 0;
  let acc = 0;
  let frames = 0;
  let settle = 0;
  let needsResize = false;
  let before = 0; // average frame time before the latest quality step
  let adapting = true;
  const frame = () => {
    const now = performance.now();
    const raw = (now - last) / 1000;
    last = now;
    const dt = Math.min(raw, 0.1);
    // Resizing clears the canvas, so it must happen in the same frame that redraws it.
    if (needsResize) { needsResize = false; stage.resize(); }
    stage.update(now / 1000, dt);
    ui.update(dt);
    stage.render();
    hud.update();
    if (!adapting || raw > 0.25 || now < settle) return;
    acc += raw; frames++;
    if (frames < 45) return;
    const avg = acc / frames;
    acc = frames = 0;
    if (before && avg > before * 0.9) {
      // The last step bought nothing: the display is capped (battery saver), not the GPU.
      stage.upgrade(); needsResize = true; adapting = false;
      return;
    }
    before = 0;
    if (avg > 0.0235) {
      if (stage.degrade()) { before = avg; needsResize = true; settle = now + 1500; } else adapting = false;
    }
  };

  let raf = 0;
  let running = false;
  let dead = false;
  const loop = () => { frame(); raf = requestAnimationFrame(loop); };
  const start = () => {
    cancelAnimationFrame(raf);
    if (!running || dead || document.hidden) return;
    last = performance.now();
    raf = requestAnimationFrame(loop);
  };
  const onVisible = () => (document.hidden ? cancelAnimationFrame(raf) : start());
  const onResize = () => { needsResize = true; };
  document.addEventListener('visibilitychange', onVisible);
  addEventListener('resize', onResize);
  undo.push(() => {
    dead = true;
    cancelAnimationFrame(raf);
    document.removeEventListener('visibilitychange', onVisible);
    removeEventListener('resize', onResize);
  });
  canvas.addEventListener('webglcontextlost', () => { if (!dead) fallback('The graphics context was lost'); });

  /* ---------- go ---------- */
  const timeout = (ms) => new Promise((r) => { setTimeout(r, ms); });
  await Promise.race([
    Promise.all([
      document.fonts.load('200 40px "Zalando Sans Expanded"'),
      document.fonts.load('400 16px "Zalando Sans"'),
    ]).catch(() => {}),
    timeout(1500),
  ]);
  stage.phone.screen.redrawUI?.();
  await stage.compile();
  if (dead) return;

  ScrollTrigger.refresh();
  // A shared link such as #display opens on that chapter's composed frame.
  const linked = [...document.querySelectorAll('.chapter')].findIndex((c) => `#${c.id}` === location.hash);
  const nav = performance.getEntriesByType('navigation')[0]?.type;
  if (linked > 0 && nav === 'navigate') jump(yOf(CHAPTER_REST[linked] / 100));
  else if (!linked && nav === 'navigate') jump(0);
  booted = true;

  const skip = scrollY > innerHeight * 0.4;
  if (!skip && !reduced) gsap.set('.copy--arrival, .site-header, .orbit-nav', { opacity: 0 });
  // First full frame under the loader: uploads textures and warms the post chain.
  stage.update(performance.now() / 1000, 0.016);
  stage.render();
  root.classList.add('is-ready');
  running = true;
  settle = performance.now() + 6000;
  requestAnimationFrame(() => {
    if (dead) return;
    const intro = playIntro({ gsap, rig: stage.rig, reduced, skip });
    // A visitor who scrolls right away should not wait for the opening.
    if (intro) ScrollTrigger.create({ start: 40, end: 41, onEnter: () => intro.timeScale(3.2) });
    start();
  });

  if (lenis) window.__lenis = lenis;
  window.__orbit = { stage, get timeline() { return timeline; }, ui };
}

boot().catch((err) => {
  console.error(err);
  fallback('The experience could not start');
});
