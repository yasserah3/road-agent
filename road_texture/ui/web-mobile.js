// The phone and tablet version of the exported viewer (road-scene-mobile.html).
// The same scene and the same viewer as the desktop file; this module adds, for touch screens:
//   * Touch: one finger orbits (or looks, when walking), pinch zooms towards the fingers,
//     two fingers pan. A tap still selects a building.
//   * Walking: a joystick (bottom left) and up/down buttons (bottom right). They press the same
//     W/A/S/D and Q/E keys the desktop viewer and the floor walk-through already read.
//   * Layout: a scrollable toolbar along the bottom, panels as bottom sheets, 44 px+ targets,
//     the status line at the top (it fades after a few seconds), safe areas of notched phones.
//   * Smoothness: a quality level (Low, Medium, High: pixel ratio, shadows, plant distance,
//     colour grade), resolution that adapts to the frame rate, and no redrawing while nothing
//     moves (battery and heat). If the phone runs out of graphics memory, a message offers to
//     reload at Low.
// Pure browser code without imports: it is embedded in the export like the other viewer modules.

export const MOBILE_CSS = `
html,body{height:100%;overscroll-behavior:none;-webkit-tap-highlight-color:transparent}
body{font-size:15px;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;touch-action:none}
#viewport{height:100dvh}
header{top:auto!important;left:0!important;right:0!important;bottom:0;padding:0 0 env(safe-area-inset-bottom);gap:0!important;z-index:30}
header .brand{display:none!important}
header nav{margin:0!important;width:100%!important;border-radius:18px 18px 0 0;flex-wrap:nowrap!important;overflow-x:auto;justify-content:flex-start!important;padding:6px 8px!important;gap:4px;scrollbar-width:none;-webkit-overflow-scrolling:touch;touch-action:pan-x}
header nav::-webkit-scrollbar{display:none}
header nav button{flex:0 0 auto;min-height:52px;min-width:62px;padding:5px 9px!important;font-size:11px!important;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;line-height:1.1}
header nav button[data-icon]::before{content:attr(data-icon);font-size:19px;line-height:1}
button:hover{background:transparent;border-color:transparent}
button:active,button[aria-pressed=true],button[aria-expanded=true]{background:#ffffff26;border-color:#ffffff40}
.rta-sheet-panel,#buildingSearchPanel,#buildingInfoPanel,body #buildingInfoPanel,#lightingPanel,#clipPanel,#floorExplorer{position:fixed!important;left:0!important;right:0!important;top:auto!important;bottom:calc(64px + env(safe-area-inset-bottom))!important;width:auto!important;max-width:none!important;height:auto!important;max-height:min(56vh,calc(100dvh - 140px))!important;border-radius:18px 18px 0 0!important;padding:14px 16px 18px!important;overflow:auto!important;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;touch-action:pan-y;-webkit-user-select:text;user-select:text;z-index:25}
.rta-sheet-panel::before,#buildingSearchPanel::before,#buildingInfoPanel::before,#lightingPanel::before,#clipPanel::before,#floorExplorer::before{content:"";display:block;width:42px;height:5px;border-radius:3px;background:#ffffff55;margin:-4px auto 10px}
aside button[id$=Close],#floorExplorerClose{min-width:44px;min-height:44px;font-size:22px;padding:0}
aside button{min-height:44px}
input,select,textarea{font-size:16px!important}
input[type=range]{height:32px;touch-action:pan-x}
#lightingPanel .presets button{min-height:44px}
footer{top:calc(8px + env(safe-area-inset-top))!important;bottom:auto!important;left:8px!important;right:8px!important;transform:none!important;width:auto!important;max-width:none!important;padding:8px 12px!important;border-radius:14px;font-size:12px;gap:8px!important;transition:opacity .4s;z-index:20}
footer label:has(#scrollSpeed){display:none!important}
body:not(.rta-walk) footer label:has(#speed){display:none!important}
footer label:has(#speed){flex:1 1 100%;justify-content:center}
footer #speed{width:150px;height:30px}
body.rta-quiet footer{opacity:0;pointer-events:none}
#loading{top:40%!important;font-size:15px}
#floorHover{display:none!important}
#unitGalleryDialog{max-width:100vw;max-height:100dvh;margin:auto}
#unitGalleryFull{max-width:94vw;max-height:80dvh}
#floorMiniView{touch-action:none}
#rtaStick{position:fixed;left:calc(18px + env(safe-area-inset-left));bottom:calc(86px + env(safe-area-inset-bottom));width:132px;height:132px;border-radius:50%;background:#15212c99;border:1px solid #ffffff45;-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);touch-action:none;z-index:22}
#rtaStick span{position:absolute;left:50%;top:50%;width:56px;height:56px;margin:-28px;border-radius:50%;background:#ffffffd0;box-shadow:0 4px 14px #0006;pointer-events:none}
#rtaLift{position:fixed;right:calc(18px + env(safe-area-inset-right));bottom:calc(86px + env(safe-area-inset-bottom));display:flex;flex-direction:column;gap:12px;z-index:22}
#rtaLift button{width:60px;height:60px;border-radius:50%;font-size:20px;background:#15212cbb;border:1px solid #ffffff45;touch-action:none;padding:0}
body:not(.rta-walk) #rtaStick,body:not(.rta-walk) #rtaLift,body.rta-sheet #rtaStick,body.rta-sheet #rtaLift{display:none}
#rtaQualityPanel label{display:flex;gap:12px;align-items:flex-start;margin:10px 0;white-space:normal;font-size:14px}
#rtaQualityPanel input{width:22px;height:22px;flex:0 0 auto;margin-top:1px}
#rtaQualityPanel small{display:block;color:#b3c6d8;font-size:12px;margin-top:3px}
#rtaQualityPanel h2{font-size:16px;margin:0 30px 8px 0}
#rtaQualityClose{position:absolute;right:8px;top:8px}
#rtaQualityPanel p{font-size:12px;color:#b3c6d8;line-height:1.5}
#rtaQualityApply{width:100%;background:#1688ba;margin-top:6px}
/* Android Chrome can flash the entire page when a live WebGL canvas is sampled by fixed backdrop-filter layers. Keep mobile controls on ordinary opaque compositor layers instead. */
.glass{-webkit-backdrop-filter:none!important;backdrop-filter:none!important;background:#15212cf2}
#rtaStick{-webkit-backdrop-filter:none!important;backdrop-filter:none!important;background:#15212cdb}
`;

// Low, Medium and High: what each costs the phone.
export const MOBILE_QUALITY = {
  low: {label: 'Low', dpr: 0.75, minDpr: 0.5, shadows: 0, mapSize: 0, plants: 0.45, cullDistance: 900, look: false, help: 'Smoothest and coolest: no shadows, plants simplified sooner, reduced resolution.'},
  medium: {label: 'Medium', dpr: 1.0, minDpr: 0.6, shadows: 2, mapSize: 1024, plants: 0.7, cullDistance: 1400, look: true, help: 'Balanced: soft shadows near you, the exported colour look.'},
  high: {label: 'High', dpr: 1.5, minDpr: 0.75, shadows: 3, mapSize: 2048, plants: 1.0, cullDistance: 2200, look: true, help: 'Closest to the desktop file. For recent phones and tablets.'},
};
const KEY = 'roadAgentMobileQuality';

// The level to start with: ?quality=… or #quality=… in the address, else the one chosen before,
// else a guess from the device (memory and cores).
export function mobileQuality(nav = globalThis.navigator, storage = null, search = globalThis.location?.search || '', hash = globalThis.location?.hash || '') {
  const asked = new URLSearchParams(search).get('quality') || new URLSearchParams(String(hash).replace(/^#/, '')).get('quality');
  if (MOBILE_QUALITY[asked]) return asked;
  try { const saved = (storage || globalThis.localStorage)?.getItem(KEY); if (MOBILE_QUALITY[saved]) return saved; } catch (_) {}
  const memory = Number(nav?.deviceMemory) || 0, cores = Number(nav?.hardwareConcurrency) || 0;
  if ((memory && memory <= 3) || (cores && cores <= 4)) return 'low';
  if (memory >= 8 && cores >= 8) return 'high';
  return 'medium';
}

// Pinch: the zoom step (the viewer's wheel units) for fingers going from `before` to `after` apart.
export function pinchDelta(before, after, scrollSpeed = 1) {
  if (!(before > 0 && after > 0)) return 0;
  const notches = Math.log(before / after) / Math.log(0.82);                // 0.82 a notch, as the wheel
  return -100 * notches / (scrollSpeed || 1);
}

// The joystick's keys for a stick offset (x right, y down, each -1..1).
export function stickKeys(x, y, dead = 0.35) {
  const keys = new Set();
  if (y < -dead) keys.add('w'); if (y > dead) keys.add('s');
  if (x > dead) keys.add('d'); if (x < -dead) keys.add('a');
  return keys;
}

// Resolution that follows the frame rate: down a step when frames are slow, up when there is room.
export function nextPixelRatio(current, averageMs, {min = 0.5, max = 1.5} = {}) {
  if (averageMs > 30) return Math.max(min, +(current - 0.15).toFixed(2));
  if (averageMs < 17 && current < max) return Math.min(max, +(current + 0.1).toFixed(2));
  return current;
}

export function setupMobileViewer({THREE, renderer, camera, controls, navigation, isFree, setFree, quality = 'medium', storage = null, onQualityChange = async () => {}}) {
  const $ = id => document.getElementById(id), body = document.body, canvas = renderer.domElement;
  let currentQuality = MOBILE_QUALITY[quality] ? quality : 'medium';
  let Q = MOBILE_QUALITY[currentQuality];
  const store = () => { try { return storage || globalThis.localStorage; } catch (_) { return null; } };
  const listeners = [];
  const listen = (target, type, fn, options) => { target.addEventListener(type, fn, options); listeners.push(() => target.removeEventListener(type, fn, options)); };
  body.classList.add('rta-mobile');
  controls.touches = {ONE: null, TWO: null};                 // the viewer's own gestures, below

  // toolbar icons
  const icons = {mode: '🚶', home: '⌂', buildingSearchToggle: '🔍', buildingInfoToggle: 'ℹ', lightingToggle: '☀', trafficToggle: '🚗', trafficLanesToggle: '↔', clipToggle: '✂', fullscreen: '⛶'};
  const labels = {buildingSearchToggle: 'Buildings', buildingInfoToggle: 'Info', lightingToggle: 'Light', trafficLanesToggle: 'Lanes', clipToggle: 'Clip', home: 'Reset', fullscreen: 'Full'};
  for (const [id, icon] of Object.entries(icons)) { const b = $(id); if (!b) continue; b.dataset.icon = icon; if (labels[id]) b.textContent = labels[id]; }
  const fullscreen = $('fullscreen');
  if (fullscreen && !document.documentElement.requestFullscreen) fullscreen.hidden = true;    // iPhone Safari

  // ---- activity: what the idle throttle and the status fade go by
  let activeAt = performance.now();
  const poke = () => { activeAt = performance.now(); };
  for (const type of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'input', 'change']) listen(window, type, poke, {capture: true, passive: true});
  for (const type of ['road-package-progress', 'road-package-ready', 'road-viewer-updated']) listen(window, type, poke);

  // ---- two-finger gestures, ahead of the viewer's one-finger handlers
  const touches = new Map(); let gesture = null;
  const spread = () => { const [a, b] = [...touches.values()]; return {d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2}; };
  const right = new THREE.Vector3(), ahead = new THREE.Vector3(), shift = new THREE.Vector3();
  listen(canvas, 'pointerdown', e => {
    if (e.pointerType !== 'touch') return;
    touches.set(e.pointerId, {x: e.clientX, y: e.clientY});
    if (touches.size >= 2) { gesture = spread(); e.stopImmediatePropagation(); }
  }, {capture: true});
  listen(canvas, 'pointermove', e => {
    if (e.pointerType !== 'touch' || !touches.has(e.pointerId)) return;
    touches.get(e.pointerId).x = e.clientX; touches.get(e.pointerId).y = e.clientY;
    if (!gesture) return;
    e.stopImmediatePropagation();
    if (touches.size < 2) return;                          // one finger left of a pinch: wait for it to lift
    const now = spread(), rect = canvas.getBoundingClientRect();
    const dy = pinchDelta(gesture.d, now.d, navigation.scrollSpeed);
    if (Math.abs(dy) > 0.5) navigation.zoom(dy, 0, now.x, now.y, rect, isFree());
    // pan: the scene follows the fingers across the ground
    const px = now.x - gesture.x, py = now.y - gesture.y;
    if (px || py) {
      const dist = Math.max(2, camera.position.distanceTo(controls.target));
      const perPixel = 2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / Math.max(1, rect.height);
      camera.getWorldDirection(ahead); ahead.y = 0; if (ahead.lengthSq() < 1e-8) ahead.set(0, 0, -1); ahead.normalize();
      right.crossVectors(ahead, camera.up).normalize();
      shift.copy(right).multiplyScalar(-px * perPixel).addScaledVector(ahead, py * perPixel);
      navigation.translate(shift);
    }
    gesture = now;
  }, {capture: true});
  const lift = e => {
    if (e.pointerType !== 'touch') return;
    touches.delete(e.pointerId);
    if (gesture) { e.stopImmediatePropagation(); if (!touches.size) gesture = null; }     // no tap after a pinch
  };
  listen(canvas, 'pointerup', lift, {capture: true});
  listen(canvas, 'pointercancel', lift, {capture: true});

  // ---- walking: joystick and up/down, as keys
  const stick = document.createElement('div'); stick.id = 'rtaStick'; stick.setAttribute('aria-label', 'Walk: drag to move');
  const knob = document.createElement('span'); stick.append(knob);
  const liftBox = document.createElement('div'); liftBox.id = 'rtaLift';
  liftBox.innerHTML = '<button id="rtaUp" aria-label="Move up">▲</button><button id="rtaDown" aria-label="Move down">▼</button>';
  body.append(stick, liftBox);
  const held = new Set();
  const press = (key, down) => {
    if (down === held.has(key)) return;
    down ? held.add(key) : held.delete(key);
    body.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', {key, bubbles: true}));
  };
  const setStick = keys => { for (const k of ['w', 'a', 's', 'd']) press(k, keys.has(k)); };
  let stickId = null;
  const moveStick = e => {
    const r = stick.getBoundingClientRect(), radius = r.width / 2;
    let x = (e.clientX - r.left - radius) / radius, y = (e.clientY - r.top - radius) / radius;
    const len = Math.hypot(x, y); if (len > 1) { x /= len; y /= len; }
    knob.style.transform = `translate(${x * radius * 0.6}px,${y * radius * 0.6}px)`;
    setStick(stickKeys(x, y));
  };
  const endStick = () => { stickId = null; knob.style.transform = ''; setStick(new Set()); };
  listen(stick, 'pointerdown', e => { e.preventDefault(); stickId = e.pointerId; stick.setPointerCapture(e.pointerId); moveStick(e); });
  listen(stick, 'pointermove', e => { if (e.pointerId === stickId) moveStick(e); });
  listen(stick, 'pointerup', endStick); listen(stick, 'pointercancel', endStick); listen(stick, 'lostpointercapture', endStick);
  for (const [id, key] of [['rtaUp', 'e'], ['rtaDown', 'q']]) {
    const b = $(id);
    listen(b, 'pointerdown', e => { e.preventDefault(); b.setPointerCapture(e.pointerId); press(key, true); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) listen(b, t, () => press(key, false));
  }
  const releaseAll = () => { for (const k of [...held]) press(k, false); knob.style.transform = ''; };
  listen(window, 'blur', releaseAll);
  listen(document, 'visibilitychange', releaseAll);

  // ---- quality sheet
  const qButton = document.createElement('button'); qButton.id = 'rtaQualityToggle'; qButton.dataset.icon = '⚙'; qButton.textContent = 'Quality';
  qButton.setAttribute('aria-expanded', 'false');
  document.querySelector('header nav')?.append(qButton);
  const sheet = document.createElement('aside'); sheet.id = 'rtaQualityPanel'; sheet.className = 'glass rta-sheet-panel'; sheet.hidden = true;
  sheet.setAttribute('aria-label', 'Display quality');
  sheet.innerHTML = '<button id="rtaQualityClose" aria-label="Close quality">×</button><h2>Display quality</h2>' +
    Object.entries(MOBILE_QUALITY).map(([key, q]) => `<label><input type="radio" name="rtaQuality" value="${key}"${key === currentQuality ? ' checked' : ''}><span>${q.label}<small>${q.help}</small></span></label>`).join('') +
    '<p id="rtaQualityNow"></p><button id="rtaQualityApply">Apply</button>';
  body.append(sheet);
  const showSheet = open => { sheet.hidden = !open; qButton.setAttribute('aria-expanded', String(open)); };
  qButton.onclick = () => { showSheet(sheet.hidden); qButton.blur(); };
  $('rtaQualityClose').onclick = () => showSheet(false);
  $('rtaQualityApply').onclick = async () => {
    const chosen = sheet.querySelector('input[name=rtaQuality]:checked')?.value || currentQuality;
    const apply = $('rtaQualityApply'); apply.disabled = true; apply.textContent = 'Applying…';
    try {
      await onQualityChange(chosen, MOBILE_QUALITY[chosen]);
      currentQuality = chosen; Q = MOBILE_QUALITY[chosen];
      maxDpr = Math.min(globalThis.devicePixelRatio || 1, Q.dpr);
      dpr = Math.min(globalThis.devicePixelRatio || 1, Q.dpr);
      renderer.setPixelRatio(dpr); renderer.setSize(innerWidth, innerHeight);
      try { store()?.setItem(KEY, chosen); } catch (_) {}
      for (const radio of sheet.querySelectorAll('input[name=rtaQuality]')) radio.checked = radio.value === chosen;
      $('rtaQualityNow').textContent = 'Active quality: ' + Q.label; showSheet(false); poke();
    } catch (error) { $('rtaQualityNow').textContent = 'Could not apply quality: ' + (error?.message || error); }
    finally { apply.disabled = false; apply.textContent = 'Apply'; }
  };

  // ---- graphics memory ran out: explain recovery without trying to reopen an Android content:// URL
  listen(canvas, 'webglcontextlost', e => {
    e.preventDefault();
    const box = $('loading'); box.hidden = false;
    box.textContent = 'The phone ran out of graphics memory. Close this tab and reopen the exported HTML from Files, then choose Low quality before loading a large scene.';
    try { store()?.setItem(KEY, 'low'); } catch (_) {}
  });

  // ---- the status line fades a few seconds after it changes
  const status = $('status'); let quietTimer = 0;
  const wake = () => { body.classList.remove('rta-quiet'); clearTimeout(quietTimer); quietTimer = setTimeout(() => { if (!body.classList.contains('rta-walk')) body.classList.add('rta-quiet'); }, 4500); };
  const observer = status ? new MutationObserver(wake) : null; observer?.observe(status, {childList: true, characterData: true, subtree: true}); wake();

  // ---- per frame: idle throttle, resolution, walk/sheet state
  const sheets = ['buildingSearchPanel', 'buildingInfoPanel', 'lightingPanel', 'clipPanel', 'floorExplorer', 'rtaQualityPanel'].map($).filter(Boolean);
  const unitExit = $('unitExitAction');
  let dpr = Math.min(globalThis.devicePixelRatio || 1, Q.dpr), times = [], lastFrame = 0, lastDraw = 0;
  let maxDpr = Math.min(globalThis.devicePixelRatio || 1, Q.dpr);
  renderer.setPixelRatio(dpr);
  const lastPose = new THREE.Matrix4(), lastTarget = new THREE.Vector3();
  let walkWas = null;
  const state = () => {
    const walk = !!isFree() || (unitExit && !unitExit.hidden);
    if (walk !== walkWas) { walkWas = walk; body.classList.toggle('rta-walk', walk); if (!walk) releaseAll(); wake(); }
    body.classList.toggle('rta-sheet', sheets.some(s => !s.hidden));
  };
  return {
    get quality() { return currentQuality; }, get settings() { return Q; },
    get pixelRatio() { return dpr; },
    // whether to draw this frame: always while something moves or was touched in the last
    // 1.5 s; else a few frames a second for animated water, one a second otherwise (for
    // patches and textures that arrive later)
    wantsFrame(now, {dynamic = false, animated = false} = {}) {
      state();
      camera.updateMatrixWorld();
      const moved = !lastPose.equals(camera.matrixWorld) || !lastTarget.equals(controls.target) || held.size > 0;
      lastPose.copy(camera.matrixWorld); lastTarget.copy(controls.target);
      const busy = dynamic || moved || now - activeAt < 1500;
      const draw = busy || now - lastDraw > (animated ? 66 : 1000);
      if (draw) lastDraw = now;
      if (!busy) { times = []; lastFrame = 0; }
      return draw;
    },
    // after a drawn frame: frame times, and the resolution they call for (only while drawing continuously)
    frame(now) {
      if (lastFrame && now - lastFrame < 250) times.push(now - lastFrame);
      lastFrame = now;
      if (times.length >= 60) {
        const average = times.reduce((a, b) => a + b, 0) / times.length; times = [];
        const next = nextPixelRatio(dpr, average, {min: Q.minDpr, max: maxDpr});
        if (next !== dpr) { dpr = next; renderer.setPixelRatio(dpr); renderer.setSize(innerWidth, innerHeight); }
      }
    },
    dispose() { observer?.disconnect(); clearTimeout(quietTimer); releaseAll(); listeners.splice(0).forEach(off => off()); stick.remove(); liftBox.remove(); sheet.remove(); qButton.remove(); body.classList.remove('rta-mobile', 'rta-walk', 'rta-sheet', 'rta-quiet'); },
  };
}
