// Shared system-wide 3D transform preferences:
// - space: 'world' (global axes) | 'local' (object's own local axes)
// - pivot: 'group' (transform selection / array as a whole) | 'individual' (each object around its own local origin)

const SPACE_KEY = 'rta.transform.space';
const PIVOT_KEY = 'rta.transform.pivot';

let _space = 'world';
let _pivot = 'group';
try {
  const s = localStorage.getItem(SPACE_KEY);
  if (s === 'world' || s === 'local') _space = s;
  const p = localStorage.getItem(PIVOT_KEY);
  if (p === 'group' || p === 'individual') _pivot = p;
} catch {}

const listeners = new Set();

function emit() {
  const detail = { space: _space, pivot: _pivot };
  for (const fn of listeners) {
    try { fn(detail); } catch {}
  }
  try {
    window.dispatchEvent(new CustomEvent('rta-transform-settings', { detail }));
  } catch {}
}

export const transformSettings = {
  get space() { return _space; },
  get pivot() { return _pivot; },
  setSpace(next) {
    const val = next === 'local' ? 'local' : 'world';
    if (val === _space) return _space;
    _space = val;
    try { localStorage.setItem(SPACE_KEY, _space); } catch {}
    emit();
    return _space;
  },
  setPivot(next) {
    const val = next === 'individual' ? 'individual' : 'group';
    if (val === _pivot) return _pivot;
    _pivot = val;
    try { localStorage.setItem(PIVOT_KEY, _pivot); } catch {}
    emit();
    return _pivot;
  },
  toggleSpace() { return this.setSpace(_space === 'local' ? 'world' : 'local'); },
  togglePivot() { return this.setPivot(_pivot === 'individual' ? 'group' : 'individual'); },
  subscribe(fn) {
    if (typeof fn !== 'function') return () => {};
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};

if (typeof window !== 'undefined') {
  window.rtaTransformSettings = transformSettings;
}

// Gimbal-free Y-axis yaw extraction from a Three.js Quaternion (-PI..+PI)
export function getQuatYawRad(q) {
  return Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.x * q.x));
}

export function unwrapAngleStep(cur, prev) {
  let step = cur - prev;
  if (step > Math.PI) step -= Math.PI * 2;
  if (step < -Math.PI) step += Math.PI * 2;
  return step;
}

// Rotate point (x, z) around (cx, cz) by +rad radians CCW around +Y (Three.js right-handed Y-up)
export function rotateXZ(x, z, cx, cz, rad) {
  const cos = Math.cos(rad), sin = Math.sin(rad);
  const rx = x - cx, rz = z - cz;
  return [cx + rx * cos + rz * sin, cz - rx * sin + rz * cos];
}

// Convert a local (lx, lz) offset (object rotated by yawRad around +Y) to world (wx, wz)
export function localToWorldXZ(lx, lz, yawRad) {
  const cos = Math.cos(yawRad), sin = Math.sin(yawRad);
  return [lx * cos + lz * sin, -lx * sin + lz * cos];
}

// Convert a world (wx, wz) offset into an object's local (lx, lz) basis (rotated by yawRad around +Y)
export function worldToLocalXZ(wx, wz, yawRad) {
  const cos = Math.cos(yawRad), sin = Math.sin(yawRad);
  return [wx * cos - wz * sin, wx * sin + wz * cos];
}

let styleInjected = false;
function ensureWidgetStyles() {
  if (styleInjected || typeof document === 'undefined') return;
  styleInjected = true;
  const st = document.createElement('style');
  st.id = 'rtaTransformSettingsStyle';
  st.textContent = `
    .rta-xf-wrap{display:inline-flex;align-items:center;gap:5px;flex-wrap:wrap}
    .rta-xf-seg{display:inline-flex;align-items:center;border:1px solid rgba(148,163,184,.28);border-radius:6px;overflow:hidden;background:rgba(15,23,42,.55)}
    .rta-xf-btn{appearance:none;border:0;background:transparent;color:#cbd5e1;font:600 10.5px/1 system-ui,sans-serif;padding:5px 7px;cursor:pointer;white-space:nowrap;transition:background .12s,color .12s}
    .rta-xf-btn:hover{background:rgba(59,130,246,.22);color:#fff}
    .rta-xf-btn.active{background:#2563eb;color:#fff}
    .rta-xf-wrap.compact .rta-xf-btn{padding:4px 6px;font-size:10px}
  `;
  document.head.appendChild(st);
}

// Builds a synchronized [World | Local] + [Whole | Individual] control pill group.
export function createTransformModeWidget({ compact = false } = {}) {
  ensureWidgetStyles();
  const wrap = document.createElement('div');
  wrap.className = 'rta-xf-wrap' + (compact ? ' compact' : '');
  wrap.setAttribute('role', 'group');
  wrap.setAttribute('aria-label', 'Transform coordinate space and pivot mode');
  wrap.innerHTML = `
    <div class="rta-xf-seg" title="Coordinate space: World (global axes) or Local (object's own rotated axes)">
      <button type="button" class="rta-xf-btn" data-xf-space="world" title="World / Relative global axes">World</button>
      <button type="button" class="rta-xf-btn" data-xf-space="local" title="Local object axes">Local</button>
    </div>
    <div class="rta-xf-seg" title="Multi-object & array pivot: Whole (transform together around shared center) or Individual (each object around its own local origin)">
      <button type="button" class="rta-xf-btn" data-xf-pivot="group" title="Transform all selected objects / array together as a whole">Whole</button>
      <button type="button" class="rta-xf-btn" data-xf-pivot="individual" title="Transform each object / array copy individually around its own local origin">Individual</button>
    </div>
  `;

  const sync = () => {
    wrap.querySelectorAll('[data-xf-space]').forEach(b => {
      const on = b.dataset.xfSpace === transformSettings.space;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    wrap.querySelectorAll('[data-xf-pivot]').forEach(b => {
      const on = b.dataset.xfPivot === transformSettings.pivot;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
  };

  wrap.querySelectorAll('[data-xf-space]').forEach(b => {
    b.onclick = e => { e.stopPropagation(); transformSettings.setSpace(b.dataset.xfSpace); };
  });
  wrap.querySelectorAll('[data-xf-pivot]').forEach(b => {
    b.onclick = e => { e.stopPropagation(); transformSettings.setPivot(b.dataset.xfPivot); };
  });

  sync();
  const unsub = transformSettings.subscribe(sync);
  wrap._unsubTransformSettings = unsub;
  return wrap;
}
