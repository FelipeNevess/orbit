// Technical drawing overlay: dimension and leader lines pinned to 3D anchors.
import * as THREE from 'three';

const NS = 'http://www.w3.org/2000/svg';
const ITEMS = [
  { group: 'a', kind: 'dim', from: 'rightEdgeFront', to: 'rightEdgeBack', at: [0, 0.6], dx: 0, dy: 0, value: '7.9 mm', note: 'Rim to rim', side: 1 },
  { group: 'a', kind: 'leader', from: 'powerButton', at: [0.3, 1], dx: 118, dy: -86, value: 'Grade 5 titanium', note: 'Brushed along the grain' },
  { group: 'b', kind: 'ring', from: 'cameraCenter', at: [0, 0.6], dx: 96, dy: 290, value: 'Three lenses, one orbit', note: '14, 28 and 85 mm' },
  { group: 'b', kind: 'leader', from: 'cornerTR', at: [0.35, 1], dx: -70, dy: 46, value: '11.5 mm', note: 'Corner radius' },
];

export function createHud({ stage, svg, labels }) {
  const el = (n, cls, parent = svg) => {
    const e = document.createElementNS(NS, n);
    if (cls) e.setAttribute('class', cls);
    parent.appendChild(e);
    return e;
  };
  const items = ITEMS.filter((i) => stage.phone.anchors[i.from]).map((spec) => {
    const g = el('g');
    const line = el('path', 'hud-line', g);
    line.setAttribute('pathLength', '1');
    const dot = el('circle', 'hud-dot', g);
    dot.setAttribute('r', '2.5');
    const label = document.createElement('div');
    label.className = 'hud-label';
    label.innerHTML = `<strong>${spec.value}</strong><span>${spec.note}</span>`;
    labels.appendChild(label);
    g.style.visibility = label.style.visibility = 'hidden';
    return { ...spec, g, line, dot, label, shown: false, lw: 0 };
  });

  const w = new THREE.Vector3();
  const a = { x: 0, y: 0, z: 0 };
  const b = { x: 0, y: 0, z: 0 };
  const at = (name, out) => {
    stage.phone.anchors[name].getWorldPosition(w);
    return stage.project(w, out);
  };

  function update() {
    const { hud } = stage.rig;
    const { w: W, h: H, tall, short } = stage.size;
    const k = tall ? 0.5 : Math.min(1, W / 1440) ;
    for (const it of items) {
      const raw = hud[it.group] * (1 - stage.user.explore);
      const p = Math.max(0, Math.min(1, (raw - it.at[0]) / (it.at[1] - it.at[0])));
      const on = p > 0.001 && !((tall || short) && it.kind === 'leader') && !(short && it.kind === 'ring');
      if (on !== it.shown) {
        it.shown = on;
        it.g.style.visibility = it.label.style.visibility = on ? 'visible' : 'hidden';
        if (on) it.lw = it.label.offsetWidth;
      }
      if (!on) continue;
      at(it.from, a);
      let lx; let ly; let d; let ex0 = 0; let ey0 = 0;
      if (it.kind === 'dim') {
        at(it.to, b);
        const dx = b.x - a.x; const dy = b.y - a.y; const len = Math.hypot(dx, dy) || 1;
        // extension lines run along the edge, away from the body
        const nx = -dy / len; const ny = dx / len;
        const off = 26 * k; const sgn = ny < 0 ? -1 : 1;
        const ox = nx * off * sgn; const oy = ny * off * sgn;
        const e = 34 * k;
        const ux = dx / len; const uy = dy / len;
        d = `M${a.x - ux * e} ${a.y - uy * e}L${b.x + ux * (e * 2.2)} ${b.y + uy * (e * 2.2)}`
          + `M${a.x - ox * 0.4} ${a.y - oy * 0.4}L${a.x + ox * 0.4} ${a.y + oy * 0.4}`
          + `M${b.x - ox * 0.4} ${b.y - oy * 0.4}L${b.x + ox * 0.4} ${b.y + oy * 0.4}`;
        const right = b.x > a.x;
        const tip = right ? b : a; const s = right ? 1 : -1;
        lx = tip.x + ux * s * (e * 2.2) + 12; ly = tip.y + uy * s * (e * 2.2) - 10;
        if (!right) { d = d.replace(/^M[^L]+L[^M]+/, `M${b.x + ux * e} ${b.y + uy * e}L${a.x - ux * e * 2.2} ${a.y - uy * e * 2.2}`); }
        it.dot.setAttribute('cx', tip.x); it.dot.setAttribute('cy', tip.y);
      } else {
        const ex = a.x + it.dx * k; const ey = a.y + it.dy * k;
        ex0 = ex; ey0 = ey;
        const run = Math.sign(it.dx) * 46 * k;
        d = `M${a.x} ${a.y}L${ex} ${ey}h${run}`;
        lx = ex + run + (it.dx > 0 ? 12 : -12 - it.lw); ly = ey - 10;
        it.dot.setAttribute('cx', a.x); it.dot.setAttribute('cy', a.y);
      }
      if (tall && it.kind === 'ring') { d = `M${a.x} ${a.y}L${ex0} ${ey0}`; lx = ex0 - it.lw / 2; ly = ey0 + 8; }
      lx = Math.max(16, Math.min(W - it.lw - 16, lx));
      ly = Math.max(76, Math.min(H - 60, ly));
      it.line.setAttribute('d', d);
      it.line.style.strokeDasharray = 1;
      it.line.style.strokeDashoffset = 1 - Math.min(1, p * 1.35);
      it.dot.style.opacity = Math.min(1, p * 4);
      const t = Math.max(0, Math.min(1, (p - 0.45) / 0.55));
      it.label.style.opacity = t;
      it.label.style.transform = `translate3d(${lx.toFixed(1)}px,${(ly + (1 - t) * 8).toFixed(1)}px,0)`;
    }
  }
  return { update };
}
