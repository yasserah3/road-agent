// The Agent's character: a blob of paint that lives on the chat bar. Drawn as an SVG soft body (16 points on
// springs round a circle, joined by a smooth curve) and animated with the old rules of hand-drawn cartoons:
// squash and stretch (its area kept), anticipation before a jump or a dash, follow-through (the drip under it
// swings behind, the body wobbles after a stop), slow in and slow out (springs), arcs (jumps), smear frames and
// speed lines when it runs fast, paint splats where it steps, secondary action (eyes, brows, a waving arm).
// Moods: idle (breathes, blinks, looks at the mouse, now and then wanders off), listening (you type), thinking,
// working (it runs along the bar), happy, confused, sad, wave. Clicking it: a splash of paint, a spin, a new
// colour, melting into a puddle and back, a giggle or a jump. It can be dragged and thrown along the bar.
// It draws only while the Agent tab shows and the page is visible; with reduced motion it only blinks and
// changes its face.

const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, parent = null) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (parent) parent.append(e); return e; };
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const lerp = (a, b, t) => a + (b - a) * t;
const N = 16, R = 21, H = 112, GROUND = 92;

export function createBlob(host, opt = {}) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wrap = document.createElement('div'); wrap.className = 'ag-blob-track'; wrap.setAttribute('aria-hidden', 'true');
  const svg = el('svg', { class: 'ag-blob-svg', height: H });
  wrap.append(svg);
  const bubble = document.createElement('div'); bubble.className = 'ag-blob-say'; bubble.hidden = true; wrap.append(bubble);
  host.append(wrap);
  const uid = 'b' + Math.random().toString(36).slice(2, 7);
  const defs = el('defs', {}, svg);
  const grad = el('radialGradient', { id: uid + 'g', cx: '38%', cy: '30%', r: '75%' }, defs);
  const stops = [el('stop', { offset: '0%' }, grad), el('stop', { offset: '55%' }, grad), el('stop', { offset: '100%' }, grad)];
  const gSplats = el('g', {}, svg), gGhost = el('g', {}, svg), lines = el('path', { class: 'ag-blob-lines', fill: 'none', 'stroke-linecap': 'round' }, svg);
  const shadow = el('ellipse', { class: 'ag-blob-shadow' }, svg);
  const gParts = el('g', {}, svg);
  const g = el('g', {}, svg);
  const drip = el('path', {}, g), arm = el('path', { fill: 'none', 'stroke-linecap': 'round', 'stroke-width': 5 }, g);
  const body = el('path', { fill: `url(#${uid}g)`, class: 'ag-blob-body' }, g);
  const shine = el('ellipse', { fill: '#fff', opacity: 0.55 }, g);
  const face = el('g', {}, g);
  const eyes = [0, 1].map(() => { const e = el('g', {}, face); return { g: e, white: el('ellipse', { fill: '#fff' }, e), pupil: el('circle', { fill: '#111827' }, e), glint: el('circle', { fill: '#fff' }, e), lid: el('path', { fill: 'none', stroke: '#111827', 'stroke-width': 2.2, 'stroke-linecap': 'round' }, e) }; });
  const brows = [0, 1].map(() => el('path', { fill: 'none', stroke: '#1f2937', 'stroke-width': 2.2, 'stroke-linecap': 'round' }, face));
  const mouth = el('path', { fill: '#7f1d1d', stroke: '#1f2937', 'stroke-width': 2, 'stroke-linejoin': 'round' }, face);
  const cheeks = [0, 1].map(() => el('ellipse', { fill: '#fb7185', opacity: 0 }, face));
  const above = el('g', {}, svg);
  const dots = [0, 1, 2].map(() => el('circle', { r: 2.6, class: 'ag-blob-dot' }, above));
  const mark = el('text', { class: 'ag-blob-mark', 'text-anchor': 'middle' }, above);

  // ---------------------------------------------------------------- state
  let W = 600, hue = opt.hue ?? 268, hueTo = hue;
  const S = {
    x: 70, vx: 0, y: 0, vy: 0, tx: 70, vmax: 140, onGround: true,
    s: 1, sv: 0, lean: 0, lv: 0, spin: 0, spinV: 0, melt: 0, meltV: 0, meltTo: 0,
    pts: new Float32Array(N), pv: new Float32Array(N),
    drip: 0, dripV: 0, dripLen: 7, face: 1, faceTo: 1,
    look: { x: 0, y: 0 }, lookTo: { x: 0, y: 0 }, mouse: null,
    blink: 0, nextBlink: 2, mood: 'idle', moodUntil: 0, base: 'idle', armT: 0,
    wanderAt: 4, phase: 0, lastStep: 0, giggle: 0, t: 0, drag: null, hist: [],
    anticip: 0, pendingJump: 0,
  };
  const splats = [], parts = [];
  const setHue = h => { stops[0].setAttribute('stop-color', `hsl(${h} 95% 78%)`); stops[1].setAttribute('stop-color', `hsl(${h} 80% 58%)`); stops[2].setAttribute('stop-color', `hsl(${h} 72% 40%)`); drip.setAttribute('fill', `hsl(${h} 78% 52%)`); arm.setAttribute('stroke', `hsl(${h} 78% 52%)`); };
  setHue(hue);
  const paint = (l = 52) => `hsl(${hue} 80% ${l}%)`;

  // ---------------------------------------------------------------- shape
  function bodyPath(cx, cy, sx, sy, rot, wob = true, extra = 0) {
    const P = [];
    for (let i = 0; i < N; i++) {
      const a = i / N * Math.PI * 2 - Math.PI / 2;
      // a drop of paint: a little heavier at the bottom, flat where it sits
      let r = R * (1 + (wob ? S.pts[i] : 0) + extra);
      const bottom = Math.max(0, Math.sin(a));
      r *= 1 + 0.08 * bottom;
      let px = Math.cos(a) * r, py = Math.sin(a) * r;
      if (py > R * 0.72) py = R * 0.72 + (py - R * 0.72) * 0.35;
      px *= sx; py *= sy;
      const c = Math.cos(rot), s = Math.sin(rot);
      P.push([cx + px * c - py * s, cy + px * s + py * c]);
    }
    let d = `M${P[0][0].toFixed(1)},${P[0][1].toFixed(1)}`;
    for (let i = 0; i < N; i++) {
      const p0 = P[(i - 1 + N) % N], p1 = P[i], p2 = P[(i + 1) % N], p3 = P[(i + 2) % N];
      d += ` C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)},${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)},${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
    }
    return d + 'Z';
  }
  function poke(dirX, dirY, k) {
    // a push on the side facing (dirX, dirY): those points squash in, the others bulge
    for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2 - Math.PI / 2; const d = Math.cos(a) * dirX + Math.sin(a) * dirY; S.pv[i] += (d > 0 ? -d : d * 0.4) * k; }
  }

  // ---------------------------------------------------------------- behaviour
  function setMood(m, ms = 0) {
    if (ms) { S.mood = m; S.moodUntil = S.t + ms / 1000; }
    else { S.base = m; if (!S.moodUntil || S.t > S.moodUntil) S.mood = m; }
    if (m === 'happy' && !reduced) jump(0.8);
    if (m === 'confused') { S.spinV += 0.8; }
    if (m === 'wave') S.armT = 1.6;
    render();
  }
  function jump(power = 1) { if (reduced) return; S.anticip = 0.12; S.pendingJump = power; S.sv -= 1.2; }
  function say(text, ms = 2600) {
    if (!text) { bubble.hidden = true; return; }
    bubble.textContent = text; bubble.hidden = false;
    clearTimeout(say.t); say.t = setTimeout(() => { bubble.hidden = true; }, ms);
  }
  function splash(n = 18) {
    if (reduced) return;
    const cy = GROUND - R * 0.9 + S.y;
    for (let i = 0; i < n; i++) {
      const a = -Math.PI * (0.1 + 0.8 * Math.random()), sp = 160 + Math.random() * 260;
      parts.push({ x: S.x, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: 2 + Math.random() * 3.5, life: 2.5, h: (hue + (Math.random() - 0.5) * 90 + 360) % 360, el: el('circle', {}, gParts) });
    }
  }
  const REACTIONS = ['splash', 'spin', 'colour', 'melt', 'giggle', 'jump'];
  let reactI = Math.floor(Math.random() * REACTIONS.length);
  function react(kind = REACTIONS[reactI++ % REACTIONS.length]) {
    if (reduced) { hueTo = (hue + 70) % 360; setHue(hueTo); hue = hueTo; setMood('happy', 900); return kind; }
    if (kind === 'splash') { S.sv -= 2.4; poke(0, 1, 0.35); splash(22); setMood('happy', 1100); say(['Splash!', 'Wheee!', 'Paint everywhere!'][Math.floor(Math.random() * 3)], 1400); }
    else if (kind === 'spin') { S.anticip = 0.14; S.sv -= 1.4; S.spinV = 22; setMood('happy', 1300); say('Wheee!', 1200); }
    else if (kind === 'colour') { hueTo = (hue + 60 + Math.random() * 180) % 360; poke(0, -1, 0.3); S.sv += 1.2; splash(8); say('New coat!', 1300); setMood('happy', 1000); }
    else if (kind === 'melt') { S.meltTo = 1; setMood('sad', 900); say('Melting…', 1000); setTimeout(() => { S.meltTo = 0; S.meltV -= 6; setMood('happy', 1100); say('Ta-da!', 1100); }, 950); }
    else if (kind === 'giggle') { S.giggle = 1.1; setMood('happy', 1300); say('Hehe, that tickles!', 1500); }
    else if (kind === 'jump') { jump(1.25); setMood('happy', 1300); say('Hop!', 900); }
    opt.onReact?.(kind);
    return kind;
  }
  let working = false;
  function work(on) {
    working = !!on;
    if (on) { S.anticip = 0.1; S.tx = S.x < W / 2 ? W - 40 : 40; setMood('working'); }
    else { S.tx = clamp(S.x, 40, W - 40); setMood('idle'); }
  }

  // ---------------------------------------------------------------- input
  svg.addEventListener('pointerdown', e => {
    const r = svg.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (Math.abs(x - S.x) > R * 1.6 || Math.abs(y - (GROUND - R + S.y)) > R * 1.8) return;
    e.preventDefault();
    S.drag = { id: e.pointerId, ox: x - S.x, x0: x, t0: performance.now(), moved: false, hist: [[x, performance.now()]] };
    svg.setPointerCapture(e.pointerId);
    S.sv -= 0.6;
  });
  svg.addEventListener('pointermove', e => {
    const r = svg.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    S.mouse = { x, y };
    if (!S.drag) { svg.style.cursor = Math.abs(x - S.x) < R * 1.6 && Math.abs(y - (GROUND - R)) < R * 1.8 ? 'grab' : ''; return; }
    if (Math.abs(x - S.drag.x0) > 4) S.drag.moved = true;
    S.drag.hist.push([x, performance.now()]); if (S.drag.hist.length > 6) S.drag.hist.shift();
    const nx = clamp(x - S.drag.ox, R, W - R);
    S.vx = (nx - S.x) / Math.max(1 / 120, S.dt || 1 / 60);
    S.x = nx; S.tx = nx;
  });
  const up = e => {
    const r = svg.getBoundingClientRect();
    if (!S.drag) return;
    const d = S.drag; S.drag = null;
    if (!d.moved) { react(); opt.onClick?.(); return; }
    const h = d.hist, a = h[0], b = h[h.length - 1], dt = Math.max(0.016, (b[1] - a[1]) / 1000);
    S.vx = clamp((b[0] - a[0]) / dt, -1400, 1400); S.thrown = true; S.tx = null;
    say(Math.abs(S.vx) > 500 ? 'Woooah!' : '', 900);
  };
  svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up);
  svg.addEventListener('pointerleave', () => { S.mouse = null; });
  const onDocMove = e => { const r = svg.getBoundingClientRect(); S.docMouse = { x: e.clientX - r.left, y: e.clientY - r.top }; };
  document.addEventListener('pointermove', onDocMove, { passive: true });

  // ---------------------------------------------------------------- the frame
  let raf = 0, last = 0, active = false;
  function frame(now) {
    raf = 0;
    if (!active) return;
    const dt = Math.min(0.05, (now - (last || now)) / 1000) || 1 / 60; last = now; S.dt = dt; S.t += dt;
    step(dt);
    render();
    raf = requestAnimationFrame(frame);
  }
  function step(dt) {
    if (S.moodUntil && S.t > S.moodUntil) { S.moodUntil = 0; S.mood = S.base; }
    hue = hueTo === hue ? hue : lerp(hue, hueTo, Math.min(1, dt * 4)); if (Math.abs(hue - hueTo) < 0.5) hue = hueTo; setHue(hue);
    // blinking
    S.nextBlink -= dt; if (S.nextBlink <= 0) { S.blink = 0.14; S.nextBlink = 1.8 + Math.random() * 4.5 + (Math.random() < 0.2 ? -1.6 : 0); }
    S.blink = Math.max(0, S.blink - dt);
    if (reduced) return;
    // where to go
    const ax0 = S.vx;
    if (!S.drag) {
      if (S.anticip > 0) { S.anticip -= dt; S.s = lerp(S.s, 0.78, Math.min(1, dt * 20)); if (S.anticip <= 0 && S.pendingJump) { S.vy = -330 * S.pendingJump; S.onGround = false; S.sv += 2.2; S.pendingJump = 0; } }
      else if (S.thrown) {
        S.vx *= Math.pow(0.18, dt);
        if (S.x < R + 2 && S.vx < 0 || S.x > W - R - 2 && S.vx > 0) { poke(Math.sign(S.vx), 0, Math.min(0.9, Math.abs(S.vx) / 900)); S.sv += Math.min(2.5, Math.abs(S.vx) / 400); S.vx *= -0.55; say(Math.abs(S.vx) > 200 ? 'Oof!' : '', 700); }
        if (Math.abs(S.vx) < 25) { S.thrown = false; S.tx = S.x; }
      } else {
        if (working) { if (S.tx == null || Math.abs(S.tx - S.x) < 8) { S.tx = S.x < W / 2 ? W - 40 - Math.random() * 40 : 40 + Math.random() * 40; S.anticip = 0.08; poke(Math.sign(S.tx - S.x), 0, -0.2); } S.vmax = 470; }
        else if (S.mood === 'listening') { S.vmax = 160; S.tx = clamp(S.tx ?? S.x, 40, W * 0.45); }
        else {
          S.vmax = 120;
          S.wanderAt -= dt;
          if (S.wanderAt <= 0) { S.wanderAt = 7 + Math.random() * 10; if (Math.random() < 0.7) { S.tx = clamp(S.x + (Math.random() - 0.5) * W * 0.5, 40, W - 40); } else jump(0.55); }
        }
        if (S.tx != null) {
          const want = clamp((S.tx - S.x) * 3.2, -S.vmax, S.vmax);
          S.vx += (want - S.vx) * Math.min(1, dt * (working ? 6 : 4));
        }
      }
      S.x += S.vx * dt;
      S.x = clamp(S.x, R, W - R);
    }
    const accel = (S.vx - ax0) / dt;
    if (Math.abs(accel) > 900) poke(Math.sign(accel), 0, Math.min(0.25, Math.abs(accel) / 40000));
    // facing and hops while moving
    const speed = Math.abs(S.vx);
    if (speed > 30) S.faceTo = Math.sign(S.vx);
    S.face = lerp(S.face, S.faceTo, Math.min(1, dt * 10));
    if (S.onGround && speed > 60 && !S.drag && !S.thrown) {
      S.phase += dt * (4 + speed / 90);
      const hop = Math.abs(Math.sin(S.phase)) * Math.min(10, speed / 40);
      S.y = -hop;
      if (Math.floor(S.phase / Math.PI) !== S.lastStep) { S.lastStep = Math.floor(S.phase / Math.PI); S.sv += 0.5 * Math.min(1, speed / 300); if (speed > 220) addSplat(S.x - S.face * 6, 0.5 + Math.random() * 0.5); }
    } else if (S.onGround) { S.y = lerp(S.y, 0, Math.min(1, dt * 12)); }
    // jumping (an arc)
    if (!S.onGround) {
      S.vy += 980 * dt; S.y += S.vy * dt;
      if (S.y >= 0) { S.y = 0; S.onGround = true; S.sv += Math.min(4, S.vy / 120); poke(0, 1, Math.min(0.5, S.vy / 900)); if (S.vy > 250) addSplat(S.x, 0.9); S.vy = 0; }
    }
    // squash: a spring to 1 (a stretch while rising)
    const sTo = S.onGround ? 1 : 1 + clamp(-S.vy / 1400, -0.25, 0.3);
    S.sv += (-(S.s - sTo) * 170 - S.sv * 11) * dt; S.s += S.sv * dt; S.s = clamp(S.s, 0.45, 1.6);
    if (S.giggle > 0) { S.giggle -= dt; S.s = 1 + Math.sin(S.t * 42) * 0.07 * S.giggle; }
    // lean into the motion
    const lTo = clamp(S.vx / 1500, -0.3, 0.3);
    S.lv += (-(S.lean - lTo) * 120 - S.lv * 14) * dt; S.lean += S.lv * dt;
    // spin
    if (S.spinV) { S.spin += S.spinV * dt; S.spinV *= Math.pow(0.08, dt); if (Math.abs(S.spinV) < 0.4) { S.spinV = 0; S.spin = 0; } }
    if (S.spinV === 0 && S.spin) S.spin = 0;
    // melt
    S.meltV += (-(S.melt - S.meltTo) * 60 - S.meltV * 9) * dt; S.melt = clamp(S.melt + S.meltV * dt, -0.3, 1.1);
    // soft body points
    const breath = Math.sin(S.t * 2.1) * 0.012;
    for (let i = 0; i < N; i++) { S.pv[i] += (-(S.pts[i] - breath) * 260 - S.pv[i] * 9) * dt; S.pts[i] += S.pv[i] * dt; S.pts[i] = clamp(S.pts[i], -0.35, 0.35); }
    // the drip swings behind (follow-through)
    const dTo = clamp(-S.vx / 900, -0.9, 0.9);
    S.dripV += (-(S.drip - dTo) * 60 - S.dripV * 4) * dt; S.drip += S.dripV * dt;
    S.dripLen = lerp(S.dripLen, 6 + Math.min(8, speed / 60) + (working ? 3 : 0), Math.min(1, dt * 3));
    if (working && speed > 300 && Math.random() < dt * 2.2) { parts.push({ x: S.x - S.face * 8, y: GROUND - 6, vx: -S.vx * 0.25, vy: -60 - Math.random() * 80, r: 2.4, life: 1.5, h: hue, el: el('circle', {}, gParts) }); }
    // eyes: the mouse, else where it goes
    const m = S.mouse || S.docMouse;
    if (m && S.mood !== 'thinking') { const dx = m.x - S.x, dy = m.y - (GROUND - R); const d = Math.hypot(dx, dy) || 1; S.lookTo = { x: dx / d * Math.min(1, d / 120), y: dy / d * Math.min(1, d / 120) }; }
    else if (S.mood === 'thinking') S.lookTo = { x: -0.6 + Math.sin(S.t * 0.9) * 0.15, y: -0.8 };
    else S.lookTo = { x: S.face * 0.6, y: 0.1 };
    S.look.x = lerp(S.look.x, S.lookTo.x, Math.min(1, dt * 9)); S.look.y = lerp(S.look.y, S.lookTo.y, Math.min(1, dt * 9));
    S.armT = Math.max(0, S.armT - dt);
    // history for smear frames
    S.hist.unshift({ x: S.x, y: S.y, s: S.s, lean: S.lean }); if (S.hist.length > 9) S.hist.pop();
    // particles and splats
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]; p.vy += 900 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
      if (p.y >= GROUND) { addSplat(p.x, p.r / 4, p.h); p.el.remove(); parts.splice(i, 1); continue; }
      if (p.life <= 0 || p.x < -20 || p.x > W + 20) { p.el.remove(); parts.splice(i, 1); }
    }
    for (let i = splats.length - 1; i >= 0; i--) { const s = splats[i]; s.life -= dt; s.el.setAttribute('opacity', clamp(s.life / 2.5, 0, 0.55).toFixed(3)); if (s.life <= 0) { s.el.remove(); splats.splice(i, 1); } }
  }
  function addSplat(x, k = 1, h = hue) {
    if (splats.length > 40) { splats[0].el.remove(); splats.shift(); }
    const e = el('ellipse', { cx: x.toFixed(1), cy: GROUND + 1, rx: (5 + 6 * k).toFixed(1), ry: (1.6 + 1.4 * k).toFixed(1), fill: `hsl(${h} 75% 55%)` }, gSplats);
    splats.push({ el: e, life: 2.5 });
  }

  // ---------------------------------------------------------------- drawing
  function render() {
    const mood = S.mood, melt = Math.max(0, S.melt);
    const speed = Math.abs(S.vx);
    const st = 1 + Math.min(0.42, speed / 1100);              // stretch along the run
    const sx = (st / S.s) * (1 + melt * 1.3), sy = (S.s / st) * (1 - melt * 0.72);
    const cx = S.x, cy = GROUND - R * 0.72 * sy - (1 - sy) * 2 + S.y;
    const rot = S.lean + S.spin;
    body.setAttribute('d', bodyPath(cx, cy, sx, sy, rot));
    // shadow
    const air = clamp(-S.y / 60, 0, 1);
    shadow.setAttribute('cx', cx.toFixed(1)); shadow.setAttribute('cy', GROUND + 2); shadow.setAttribute('rx', (R * sx * (1 - air * 0.4)).toFixed(1)); shadow.setAttribute('ry', (3.2 * (1 - air * 0.5)).toFixed(1));
    // smear frames and speed lines
    gGhost.replaceChildren();
    if (!reduced && speed > 240 && S.hist.length > 6) {
      for (const [k, op] of [[3, 0.22], [5, 0.13], [7, 0.07]]) {
        const h = S.hist[k]; if (!h) continue;
        el('path', { d: bodyPath(h.x, GROUND - R * 0.72 * (h.s / st) + h.y, st * 1.15 / h.s, h.s / st * 0.92, h.lean, false), fill: paint(60), opacity: op }, gGhost);
      }
      let d = '';
      for (let i = 0; i < 3; i++) { const y = cy - 8 + i * 8, x0 = cx - S.face * (R * sx + 6 + i * 3), len = Math.min(70, speed / 9) * (1 - i * 0.2); d += `M${x0.toFixed(1)},${y.toFixed(1)} h${(-S.face * len).toFixed(1)} `; }
      lines.setAttribute('d', d); lines.setAttribute('stroke', paint(70)); lines.setAttribute('stroke-width', 2.2); lines.setAttribute('opacity', clamp((speed - 240) / 300, 0, 0.7).toFixed(2));
    } else lines.setAttribute('d', '');
    // shine
    shine.setAttribute('cx', (cx - 7 * sx - S.face * 1).toFixed(1)); shine.setAttribute('cy', (cy - 9 * sy).toFixed(1)); shine.setAttribute('rx', (5.2 * sx).toFixed(1)); shine.setAttribute('ry', (3.4 * sy).toFixed(1));
    shine.setAttribute('transform', `rotate(${(-25 + rot * 57).toFixed(1)} ${(cx - 7 * sx).toFixed(1)} ${(cy - 9 * sy).toFixed(1)})`);
    // the drip: a teardrop under the back that swings behind
    const bx = cx - S.face * 6 * sx, by = GROUND - 1 + S.y * 0.2, a = S.drip, L = S.dripLen * (1 - melt);
    const tipX = bx + Math.sin(a) * L, tipY = by + Math.cos(a) * L * 0.6;
    drip.setAttribute('d', L > 1 ? `M${(bx - 4).toFixed(1)},${(by - 4).toFixed(1)} Q${(bx - 3).toFixed(1)},${(by + 2).toFixed(1)} ${tipX.toFixed(1)},${tipY.toFixed(1)} Q${(bx + 3).toFixed(1)},${(by + 2).toFixed(1)} ${(bx + 4).toFixed(1)},${(by - 4).toFixed(1)}Z` : '');
    drip.setAttribute('opacity', S.y < -4 ? 0.0 : 1);
    // the waving arm
    if (S.armT > 0 || mood === 'wave') {
      const t = S.t * 9, ax = cx + R * sx * 0.75 * S.face, ay = cy - 2;
      arm.setAttribute('d', `M${ax.toFixed(1)},${ay.toFixed(1)} q${(S.face * 10).toFixed(1)},${(-8 + Math.sin(t) * 6).toFixed(1)} ${(S.face * 12 + Math.cos(t) * 3).toFixed(1)},${(-20 + Math.sin(t) * 5).toFixed(1)}`);
    } else arm.setAttribute('d', '');
    // face
    const fx = cx + S.face * 3.5 * sx + S.look.x * 2, fy = cy - 3 * sy + S.look.y * 1.5;
    const gap = 7.2 * Math.min(1.4, sx), eyeH = (mood === 'happy' ? 0 : 5.6) * Math.min(1.25, sy) * (S.blink > 0 ? 0.12 : 1) * (1 - melt * 0.5);
    eyes.forEach((e, i) => {
      const ex = fx + (i ? gap : -gap) * 0.75 + S.face * (i ? -0.8 : 0.8), ey = fy - 1;
      const big = mood === 'listening' || mood === 'confused' && i === 1 ? 1.15 : 1;
      e.white.setAttribute('cx', ex.toFixed(1)); e.white.setAttribute('cy', ey.toFixed(1)); e.white.setAttribute('rx', (4.1 * big).toFixed(1)); e.white.setAttribute('ry', Math.max(0.6, eyeH * big).toFixed(1));
      const happyEye = mood === 'happy' || S.blink > 0;
      const px = ex + S.look.x * 1.9, py = ey + S.look.y * 1.8;
      e.pupil.setAttribute('cx', px.toFixed(1)); e.pupil.setAttribute('cy', py.toFixed(1)); e.pupil.setAttribute('r', happyEye ? 0 : (mood === 'sad' ? 2.1 : 2.4) * big);
      e.glint.setAttribute('cx', (px - 0.9).toFixed(1)); e.glint.setAttribute('cy', (py - 1).toFixed(1)); e.glint.setAttribute('r', happyEye ? 0 : 0.8);
      e.white.setAttribute('opacity', mood === 'happy' ? 0 : 1);
      e.lid.setAttribute('d', mood === 'happy' ? `M${(ex - 3.6).toFixed(1)},${(ey + 1).toFixed(1)} Q${ex.toFixed(1)},${(ey - 4).toFixed(1)} ${(ex + 3.6).toFixed(1)},${(ey + 1).toFixed(1)}` : S.blink > 0 ? `M${(ex - 3.6).toFixed(1)},${ey.toFixed(1)} L${(ex + 3.6).toFixed(1)},${ey.toFixed(1)}` : '');
      // brows (a secondary action)
      const bh = mood === 'working' ? (i ? 1.5 : -1.5) * S.face : mood === 'confused' ? (i ? -3 : 1) : mood === 'sad' ? (i ? 2 : -2) * -1 : mood === 'thinking' ? (i ? -1.5 : 0) : 0;
      const by2 = ey - 7.2 - (mood === 'listening' ? 1.5 : 0) - (mood === 'confused' && i === 1 ? 2 : 0);
      brows[i].setAttribute('d', ['working', 'confused', 'sad', 'thinking', 'listening'].includes(mood) ? `M${(ex - 3.4).toFixed(1)},${(by2 + (i ? bh : -bh) * 0.5).toFixed(1)} L${(ex + 3.4).toFixed(1)},${(by2 - (i ? bh : -bh) * 0.5).toFixed(1)}` : '');
    });
    const mx = fx + S.face * 0.5, my = fy + 7.2 * Math.min(1.2, sy);
    let md = '';
    if (mood === 'happy') md = `M${(mx - 5.5).toFixed(1)},${(my - 1).toFixed(1)} Q${mx.toFixed(1)},${(my + 7 + Math.sin(S.t * 20) * (S.giggle > 0 ? 1.5 : 0)).toFixed(1)} ${(mx + 5.5).toFixed(1)},${(my - 1).toFixed(1)} Z`;
    else if (mood === 'thinking') md = `M${(mx - 1.7).toFixed(1)},${my.toFixed(1)} a1.7,1.9 0 1,0 3.4,0 a1.7,1.9 0 1,0 -3.4,0`;
    else if (mood === 'working') md = `M${(mx - 4).toFixed(1)},${(my + 0.5).toFixed(1)} Q${mx.toFixed(1)},${(my + 3.5).toFixed(1)} ${(mx + 4).toFixed(1)},${(my - 0.5).toFixed(1)} Q${mx.toFixed(1)},${(my + 1.2).toFixed(1)} ${(mx - 4).toFixed(1)},${(my + 0.5).toFixed(1)}Z`;
    else if (mood === 'confused') md = `M${(mx - 4.5).toFixed(1)},${(my + 1).toFixed(1)} q2,-2 3,0 t3,0 t3,0`;
    else if (mood === 'sad') md = `M${(mx - 4).toFixed(1)},${(my + 2.5).toFixed(1)} Q${mx.toFixed(1)},${(my - 2).toFixed(1)} ${(mx + 4).toFixed(1)},${(my + 2.5).toFixed(1)}`;
    else if (mood === 'listening') md = `M${(mx - 2.5).toFixed(1)},${(my + 0.5).toFixed(1)} Q${mx.toFixed(1)},${(my + 3.6).toFixed(1)} ${(mx + 2.5).toFixed(1)},${(my + 0.5).toFixed(1)} Z`;
    else md = `M${(mx - 3.8).toFixed(1)},${(my + 0.2).toFixed(1)} Q${mx.toFixed(1)},${(my + 3.8).toFixed(1)} ${(mx + 3.8).toFixed(1)},${(my + 0.2).toFixed(1)}`;
    mouth.setAttribute('d', md);
    mouth.setAttribute('fill', ['happy', 'working', 'thinking', 'listening'].includes(mood) ? '#7f1d1d' : 'none');
    cheeks.forEach((c, i) => { c.setAttribute('cx', (fx + (i ? gap : -gap) * 1.15).toFixed(1)); c.setAttribute('cy', (fy + 4.2).toFixed(1)); c.setAttribute('rx', 2.6); c.setAttribute('ry', 1.5); c.setAttribute('opacity', mood === 'happy' || S.giggle > 0 ? 0.55 : 0.12); });
    face.setAttribute('transform', `rotate(${(rot * 57.3).toFixed(1)} ${cx.toFixed(1)} ${cy.toFixed(1)})`);
    face.setAttribute('opacity', melt > 0.6 ? (1 - (melt - 0.6) * 2.5).toFixed(2) : 1);
    // above the head: thinking dots, ? or !
    const topY = cy - R * sy - 10;
    dots.forEach((d, i) => { d.setAttribute('cx', (cx - 8 + i * 8).toFixed(1)); d.setAttribute('cy', (topY - Math.max(0, Math.sin(S.t * 6 - i * 0.9)) * 5).toFixed(1)); d.setAttribute('opacity', mood === 'thinking' ? 0.9 : 0); d.setAttribute('fill', paint(70)); });
    mark.setAttribute('x', (cx + S.face * 14).toFixed(1)); mark.setAttribute('y', (topY + 2).toFixed(1));
    mark.textContent = mood === 'confused' ? '?' : mood === 'working' && speed > 300 ? '' : '';
    // particles
    for (const p of parts) { p.el.setAttribute('cx', p.x.toFixed(1)); p.el.setAttribute('cy', p.y.toFixed(1)); p.el.setAttribute('r', p.r.toFixed(1)); p.el.setAttribute('fill', `hsl(${p.h} 85% 58%)`); }
    // the speech bubble follows
    if (!bubble.hidden) { bubble.style.left = clamp(cx, 70, W - 70) + 'px'; bubble.style.top = Math.max(0, topY - 34) + 'px'; }
  }

  function resize() { W = Math.max(160, wrap.clientWidth || 600); svg.setAttribute('width', W); svg.setAttribute('viewBox', `0 0 ${W} ${H}`); S.x = clamp(S.x, R, W - R); if (S.tx != null) S.tx = clamp(S.tx, R, W - R); render(); }
  const ro = new ResizeObserver(resize); ro.observe(wrap);
  resize();
  function setActive(on) {
    active = !!on && !document.hidden;
    if (active && !raf) { last = 0; raf = requestAnimationFrame(frame); }
    if (!active && raf) { cancelAnimationFrame(raf); raf = 0; }
  }
  const vis = () => setActive(wantActive);
  let wantActive = false;
  document.addEventListener('visibilitychange', vis);
  render();
  return {
    el: wrap, setMood, say, react, work, jump, splash,
    get mood() { return S.mood; },
    setActive(on) { wantActive = !!on; setActive(on); },
    setHue(h) { hueTo = ((+h % 360) + 360) % 360; },
    get hue() { return hueTo; },
    destroy() { setActive(false); ro.disconnect(); document.removeEventListener('visibilitychange', vis); document.removeEventListener('pointermove', onDocMove); wrap.remove(); },
  };
}

// a small still blob (the chat's avatar), same colours
export function blobAvatar(hue = 268, mood = 'idle') {
  const s = el('svg', { viewBox: '0 0 40 40', width: 28, height: 28, class: 'ag-ava', 'aria-hidden': 'true' });
  const id = 'a' + Math.random().toString(36).slice(2, 7), d = el('defs', {}, s), gr = el('radialGradient', { id, cx: '38%', cy: '30%', r: '75%' }, d);
  el('stop', { offset: '0%', 'stop-color': `hsl(${hue} 95% 78%)` }, gr); el('stop', { offset: '55%', 'stop-color': `hsl(${hue} 80% 58%)` }, gr); el('stop', { offset: '100%', 'stop-color': `hsl(${hue} 72% 40%)` }, gr);
  el('path', { d: 'M20 5 C29 5 35 12 35 21 C35 29 30 34 20 34 C10 34 5 29 5 21 C5 12 11 5 20 5Z', fill: `url(#${id})` }, s);
  el('ellipse', { cx: 14, cy: 13, rx: 4, ry: 2.6, fill: '#fff', opacity: 0.5, transform: 'rotate(-25 14 13)' }, s);
  for (const x of [15.5, 24.5]) { el('ellipse', { cx: x, cy: 20, rx: 2.9, ry: mood === 'happy' ? 0.01 : 3.6, fill: '#fff' }, s); el('circle', { cx: x + 0.6, cy: 20.4, r: mood === 'happy' ? 0 : 1.7, fill: '#111827' }, s); }
  el('path', { d: mood === 'confused' ? 'M16 28 q2 -2 3 0 t3 0 t3 0' : 'M16.2 27 Q20 30.5 23.8 27', fill: 'none', stroke: '#1f2937', 'stroke-width': 1.6, 'stroke-linecap': 'round' }, s);
  return s;
}
