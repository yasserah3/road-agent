// System-wide Panel & Window Resizer for Road Texture Agent
// Adds interactive border resize handles with custom Road-Agent UI SVG cursors
// to sidebars, Video Edit docks & bottom section, Image Edit sidebars, and floating windows.

const SVG_CUR_H = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'%3E%3Crect x='2' y='7' width='20' height='10' rx='5' fill='%230b1120' fill-opacity='0.88' stroke='%23818cf8' stroke-width='1.4'/%3E%3Cpath d='M8 9.5L5.2 12L8 14.5M16 9.5L18.8 12L16 14.5M6 12H18' fill='none' stroke='%2322d3ee' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") 12 12, col-resize`;
const SVG_CUR_V = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'%3E%3Crect x='7' y='2' width='10' height='20' rx='5' fill='%230b1120' fill-opacity='0.88' stroke='%23818cf8' stroke-width='1.4'/%3E%3Cpath d='M9.5 8L12 5.2L14.5 8M9.5 16L12 18.8L14.5 16M12 6V18' fill='none' stroke='%2322d3ee' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") 12 12, row-resize`;
const SVG_CUR_D = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'%3E%3Ccircle cx='12' cy='12' r='9' fill='%230b1120' fill-opacity='0.88' stroke='%23818cf8' stroke-width='1.4'/%3E%3Cpath d='M8 12V8H12M16 12V16H12M8.5 8.5L15.5 15.5' fill='none' stroke='%2322d3ee' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") 12 12, nwse-resize`;

function injectResizerStyles() {
  if (document.getElementById('rta-resizer-css')) return;
  const st = document.createElement('style');
  st.id = 'rta-resizer-css';
  st.textContent = `
    .rta-rsz-host { position: relative; }
    .rta-rsz {
      position: absolute; z-index: 35; transition: background 140ms ease, box-shadow 140ms ease;
    }
    .rta-rsz.rta-rsz-fixed {
      position: fixed; z-index: 60;
    }
    .rta-rsz-r { top: 0; bottom: 0; right: -3px; width: 7px; cursor: ${SVG_CUR_H}; }
    .rta-rsz-l { top: 0; bottom: 0; left: -3px; width: 7px; cursor: ${SVG_CUR_H}; }
    .rta-rsz-t { left: 0; right: 0; top: -3px; height: 7px; cursor: ${SVG_CUR_V}; }
    .rta-rsz-b { left: 0; right: 0; bottom: -3px; height: 7px; cursor: ${SVG_CUR_V}; }
    .rta-rsz-br { right: -2px; bottom: -2px; width: 14px; height: 14px; cursor: ${SVG_CUR_D}; border-radius: 0 0 10px 0; }
    .rta-rsz:hover, .rta-rsz.active {
      background: linear-gradient(135deg, rgba(99,102,241,.55), rgba(34,211,238,.65));
      box-shadow: 0 0 10px rgba(34,211,238,.4);
    }
    body.rta-resizing-h, body.rta-resizing-h * { cursor: ${SVG_CUR_H} !important; user-select: none !important; }
    body.rta-resizing-v, body.rta-resizing-v * { cursor: ${SVG_CUR_V} !important; user-select: none !important; }
    body.rta-resizing-d, body.rta-resizing-d * { cursor: ${SVG_CUR_D} !important; user-select: none !important; }
  `;
  document.head.appendChild(st);
}

const FIXED_SYNCERS = new Set();
let FIXED_OBSERVERS_READY = false;
let FIXED_RAF = 0;

function scheduleSyncAllFixed() {
  if (FIXED_RAF) return;
  FIXED_RAF = requestAnimationFrame(() => {
    FIXED_RAF = 0;
    for (const fn of FIXED_SYNCERS) fn();
  });
}

function ensureFixedObservers() {
  if (FIXED_OBSERVERS_READY) return;
  FIXED_OBSERVERS_READY = true;
  window.addEventListener('resize', scheduleSyncAllFixed);
  window.addEventListener('scroll', scheduleSyncAllFixed, true);
  // Changes that cannot move a panel are left out: text replaced inside an element (readouts,
  // counters) and the handles' own positions. Panel size changes come through the ResizeObserver.
  const moves = r => !r.target.classList?.contains('rta-rsz')
    && (r.type !== 'childList' || [...r.addedNodes, ...r.removedNodes].some(n => n.nodeType === 1));
  const mo = new MutationObserver(records => { if (records.some(moves)) scheduleSyncAllFixed(); });
  mo.observe(document.body, {
    attributes: true,
    attributeFilter: ['hidden', 'style', 'class'],
    subtree: true,
    childList: true,
  });
}

export function attachResizeHandle(el, edge, { min = 180, max = 720, onResize = null, gridTarget = null, gridProp = null, gridIndex = 0, fixed = false } = {}) {
  if (!el) return;
  if (!fixed && el.querySelector(`:scope > .rta-rsz-${edge}`)) return;
  if (fixed && el.dataset[`rtaRsz_${edge}`]) return;
  injectResizerStyles();

  const h = document.createElement('div');
  h.className = `rta-rsz rta-rsz-${edge}${fixed ? ' rta-rsz-fixed' : ''}`;
  h.title = 'Drag border to resize';

  if (fixed) {
    el.dataset[`rtaRsz_${edge}`] = '1';
    document.body.appendChild(h);
    const syncFixedPos = () => {
      if (!el.isConnected) {
        FIXED_SYNCERS.delete(syncFixedPos);
        ro.disconnect();
        h.remove();
        return;
      }
      if (el.closest('[hidden]') || getComputedStyle(el).display === 'none') {
        h.style.display = 'none';
        return;
      }
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) {
        h.style.display = 'none';
        return;
      }
      h.style.display = 'block';
      if (edge === 'r') {
        h.style.left = `${Math.round(r.right - 2)}px`;
        h.style.top = `${Math.round(r.top)}px`;
        h.style.width = '8px';
        h.style.height = `${Math.round(r.height)}px`;
      } else if (edge === 'l') {
        h.style.left = `${Math.round(r.left - 6)}px`;
        h.style.top = `${Math.round(r.top)}px`;
        h.style.width = '8px';
        h.style.height = `${Math.round(r.height)}px`;
      } else if (edge === 't') {
        h.style.left = `${Math.round(r.left)}px`;
        h.style.top = `${Math.round(r.top - 6)}px`;
        h.style.width = `${Math.round(r.width)}px`;
        h.style.height = '8px';
      } else if (edge === 'b') {
        h.style.left = `${Math.round(r.left)}px`;
        h.style.top = `${Math.round(r.bottom - 2)}px`;
        h.style.width = `${Math.round(r.width)}px`;
        h.style.height = '8px';
      }
    };
    const ro = new ResizeObserver(scheduleSyncAllFixed);
    ro.observe(el);
    if (gridTarget) ro.observe(gridTarget);
    FIXED_SYNCERS.add(syncFixedPos);
    ensureFixedObservers();
    syncFixedPos();
  } else {
    if (getComputedStyle(el).position === 'static') el.classList.add('rta-rsz-host');
    el.appendChild(h);
  }

  h.addEventListener('pointerdown', e => {
    e.preventDefault();
    e.stopPropagation();
    const rect = el.getBoundingClientRect();
    const x0 = e.clientX, y0 = e.clientY;
    const w0 = rect.width, h0 = rect.height;
    const cls = edge === 'br' ? 'rta-resizing-d' : (edge === 't' || edge === 'b' ? 'rta-resizing-v' : 'rta-resizing-h');
    h.classList.add('active');
    document.body.classList.add(cls);
    h.setPointerCapture?.(e.pointerId);

    // Capture initial CSS Grid tracks if resizing a CSS Grid panel (e.g. .workspace sidebars / console)
    let initTracks = null;
    if (gridTarget && gridProp) {
      const cs = getComputedStyle(gridTarget);
      const raw = gridProp === 'cols' ? cs.gridTemplateColumns : cs.gridTemplateRows;
      initTracks = raw.split(/\s+/).filter(Boolean);
    }

    let rafResize = 0;
    const notifyResize = () => {
      scheduleSyncAllFixed();
      if (rafResize) return;
      rafResize = requestAnimationFrame(() => {
        rafResize = 0;
        window.dispatchEvent(new Event('resize'));
        if (onResize) onResize();
      });
    };

    const applyGridTrack = pxVal => {
      if (!gridTarget || !initTracks || initTracks.length <= gridIndex) return false;
      const tracks = initTracks.slice();
      // Keep the flexible center track as `1fr` so the viewport expands & shrinks smoothly!
      if (gridProp === 'cols' && tracks.length === 3) {
        tracks[1] = '1fr';
      } else if (gridProp === 'rows' && tracks.length === 2) {
        tracks[0] = '1fr';
      }
      tracks[gridIndex] = `${Math.round(pxVal)}px`;
      if (gridProp === 'cols') gridTarget.style.gridTemplateColumns = tracks.join(' ');
      else gridTarget.style.gridTemplateRows = tracks.join(' ');
      el.style.width = '';
      el.style.height = '';
      el.style.maxHeight = '';
      return true;
    };

    const onMove = ev => {
      const dx = ev.clientX - x0, dy = ev.clientY - y0;
      if (edge === 'r') {
        const nw = Math.max(min, Math.min(max, w0 + dx));
        if (!applyGridTrack(nw)) {
          el.style.width = nw + 'px';
          el.style.flexBasis = nw + 'px';
        }
      } else if (edge === 'l') {
        const nw = Math.max(min, Math.min(max, w0 - dx));
        if (!applyGridTrack(nw)) {
          el.style.width = nw + 'px';
          el.style.flexBasis = nw + 'px';
        }
      } else if (edge === 't') {
        const nh = Math.max(min, Math.min(max, h0 - dy));
        if (!applyGridTrack(nh)) {
          el.style.height = nh + 'px';
          el.style.maxHeight = nh + 'px';
          el.style.flex = `0 0 ${nh}px`;
        }
      } else if (edge === 'b') {
        const nh = Math.max(min, Math.min(max, h0 + dy));
        if (!applyGridTrack(nh)) {
          el.style.height = nh + 'px';
          el.style.maxHeight = nh + 'px';
        }
      } else if (edge === 'br') {
        el.style.width = Math.max(min, Math.min(window.innerWidth - 24, w0 + dx)) + 'px';
        el.style.height = Math.max(180, Math.min(window.innerHeight - 24, h0 + dy)) + 'px';
      }
      notifyResize();
    };
    const onUp = () => {
      h.classList.remove('active');
      document.body.classList.remove(cls);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (rafResize) { cancelAnimationFrame(rafResize); rafResize = 0; }
      scheduleSyncAllFixed();
      window.dispatchEvent(new Event('resize'));
      if (onResize) onResize();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  });
}

function wireSystemResizers() {
  injectResizerStyles();
  const ws = document.querySelector('.workspace');
  // Main app left & right sidebars across Train, Generate, 3D, Dynamic Creation, Layout
  // Use fixed viewport-aligned border handles so scrolling inside a tall sidebar never hides the resizer!
  document.querySelectorAll('.tabpane > aside.left').forEach(aside => {
    attachResizeHandle(aside, 'r', { min: 220, max: 620, gridTarget: ws, gridProp: 'cols', gridIndex: 0, fixed: true });
  });
  document.querySelectorAll('.tabpane > aside.right').forEach(aside => {
    attachResizeHandle(aside, 'l', { min: 220, max: 620, gridTarget: ws, gridProp: 'cols', gridIndex: 2, fixed: true });
  });
  const bottomBar = document.querySelector('.workspace > .bottom');
  if (bottomBar) {
    attachResizeHandle(bottomBar, 't', { min: 110, max: 420, gridTarget: ws, gridProp: 'rows', gridIndex: 1, fixed: true });
  }

  // Video Edit docks & bottom section
  const veLeft = document.querySelector('#pane-videoedit [data-zone="left"]');
  const veRight = document.querySelector('#pane-videoedit [data-zone="right"]');
  const veBottom = document.querySelector('#pane-videoedit [data-zone="bottom"]');
  if (veLeft) attachResizeHandle(veLeft, 'r', { min: 200, max: 520, fixed: true });
  if (veRight) attachResizeHandle(veRight, 'l', { min: 200, max: 520, fixed: true });
  if (veBottom) attachResizeHandle(veBottom, 't', { min: 190, max: 560, fixed: true });

  // Image Edit sidebars
  const ieSides = document.querySelectorAll('#pane-imageedit .ie-side');
  if (ieSides[0]) attachResizeHandle(ieSides[0], 'r', { min: 190, max: 460, fixed: true });
  if (ieSides[1]) attachResizeHandle(ieSides[1], 'l', { min: 190, max: 460, fixed: true });

  // Observe dynamically created floating windows (.rs-float-win, .rs-pop)
  const obs = new MutationObserver(muts => {
    for (const m of muts) {
      for (const n of m.addedNodes) {
        if (!(n instanceof HTMLElement)) continue;
        if (n.matches?.('.rs-float-win, .rs-pop')) {
          attachResizeHandle(n, 'br', { min: 260, max: 1200 });
          attachResizeHandle(n, 'r', { min: 260, max: 1200 });
          attachResizeHandle(n, 'b', { min: 200, max: 900 });
        }
      }
    }
  });
  obs.observe(document.body, { childList: true });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(wireSystemResizers, 150));
else setTimeout(wireSystemResizers, 150);
