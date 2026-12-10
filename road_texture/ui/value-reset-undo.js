// Global reset-to-default icon buttons for all range sliders and numeric value inputs,
// plus unified Ctrl+Z undo for value edits (shared with window.__rtaUndo).
(function () {
  if (window.__rtaValueResetUndoInstalled) return;
  window.__rtaValueResetUndoInstalled = true;

  // --- Unified Ctrl+Z Undo Stack (shared with decals-3d.js and other modules) ---
  const stack = [];
  let isUndoing = false;

  if (!window.__rtaUndo) {
    window.__rtaUndo = {
      push(fn, meta) {
        if (typeof fn !== 'function' || isUndoing) return;
        if (meta && typeof meta === 'object') fn._rtaUndoMeta = meta;
        stack.push(fn);
        if (stack.length > 120) stack.shift();
      },
      pop() {
        return stack.pop();
      },
      remove(fn) {
        const i = stack.lastIndexOf(fn);
        if (i >= 0) stack.splice(i, 1);
      },
      clearTag(tag) {
        if (!tag) return;
        for (let i = stack.length - 1; i >= 0; i--) {
          if (stack[i]?._rtaUndoMeta?.tag === tag) stack.splice(i, 1);
        }
      },
      get size() {
        return stack.length;
      },
    };
  }
  window.addEventListener('rta-cleanup-done', () => {
    window.__rtaUndo?.clearTag?.('session-trash');
  });

  // --- Styles for compact Reset (↺) icon buttons ---
  const style = document.createElement('style');
  style.id = 'rta-reset-undo-style';
  style.textContent = `
    .rta-reset-btn {
      width: 20px;
      height: 20px;
      min-width: 20px;
      padding: 0 !important;
      margin: 0;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex: 0 0 20px;
      border-radius: 4px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--faint, #8ea3b5);
      font-size: 12px;
      line-height: 1;
      cursor: pointer;
      opacity: 0.34;
      transition: opacity 0.12s ease, color 0.12s ease, background 0.12s ease, border-color 0.12s ease;
    }
    .rta-reset-btn:hover:not(:disabled),
    .rta-reset-btn:focus-visible:not(:disabled) {
      opacity: 1;
      color: #ffffff;
      background: rgba(117, 201, 255, 0.16);
      border-color: rgba(117, 201, 255, 0.45);
    }
    .rta-reset-btn.is-dirty {
      opacity: 0.92;
      color: #75c9ff;
      background: rgba(117, 201, 255, 0.1);
      border-color: rgba(117, 201, 255, 0.32);
    }
    .rta-reset-btn:disabled {
      opacity: 0.16;
      cursor: default;
      pointer-events: none;
    }
    .field.rta-field-reset {
      grid-template-columns: 1fr minmax(80px, 114px) 22px !important;
    }
    .modal-card .field.rta-field-reset {
      grid-template-columns: 1fr minmax(140px, 204px) 22px !important;
    }
    .rta-ctrl-row {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      width: 100%;
      min-width: 0;
    }
    .rta-ctrl-row > input[type="range"],
    .rta-ctrl-row > input[type="number"] {
      flex: 1 1 auto;
      min-width: 0;
    }
  `;
  (document.head || document.documentElement).appendChild(style);

  // --- Helpers ---
  const isValueInput = el => {
    if (!el || el.tagName !== 'INPUT') return false;
    const t = (el.type || '').toLowerCase();
    if (t !== 'range' && t !== 'number') return false;
    if (el.hidden || el.dataset.noReset === 'true') return false;
    return true;
  };

  const numEq = (a, b) => {
    const na = Number(a), nb = Number(b);
    if (Number.isFinite(na) && Number.isFinite(nb)) return Math.abs(na - nb) <= 1e-6;
    return String(a) === String(b);
  };

  function setInputValue(el, val) {
    if (!el || !el.isConnected) return;
    isUndoing = true;
    try {
      el.value = val;
      el._rtaCommittedVal = el.value;
      el._rtaPrevVal = el.value;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    } finally {
      isUndoing = false;
    }
    syncButton(el);
  }

  function syncButton(el) {
    const btn = el._rtaResetBtn;
    if (!btn) return;
    const def = el.dataset.rtaDefault ?? '';
    const dirty = !numEq(el.value, def);
    btn.classList.toggle('is-dirty', dirty);
    if (btn.disabled !== !!el.disabled) btn.disabled = !!el.disabled;   // only changes are written
    const title = dirty ? `Reset to default (${def})` : `Default value (${def})`;
    if (btn.title !== title) btn.title = title;
  }

  function commitUndo(el) {
    if (isUndoing || !el) return;
    const before = el._rtaPrevVal;
    const after = el.value;
    if (before === undefined || numEq(before, after)) {
      el._rtaPrevVal = after;
      el._rtaCommittedVal = after;
      return;
    }
    el._rtaPrevVal = after;
    el._rtaCommittedVal = after;
    const target = el;
    window.__rtaUndo.push(() => {
      if (target.isConnected) setInputValue(target, before);
    });
  }

  function attachInput(el) {
    if (!isValueInput(el) || el.dataset.rtaResetInit === '1') return;
    el.dataset.rtaResetInit = '1';

    const defVal = el.dataset.default !== undefined
      ? el.dataset.default
      : (el.getAttribute('value') !== null ? el.getAttribute('value') : el.value);
    el.dataset.rtaDefault = String(defVal ?? '');
    el._rtaPrevVal = el.value;
    el._rtaCommittedVal = el.value;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'rta-reset-btn';
    btn.textContent = '↺';
    btn.setAttribute('aria-label', 'Reset to default');
    btn.tabIndex = -1;
    el._rtaResetBtn = btn;

    btn.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      if (el.disabled) return;
      const def = el.dataset.rtaDefault ?? '';
      if (numEq(el.value, def)) return;
      const before = el.value;
      window.__rtaUndo.push(() => {
        if (el.isConnected) setInputValue(el, before);
      });
      setInputValue(el, def);
    });

    // Place the reset button cleanly without breaking existing CSS grid layouts
    const parent = el.parentElement;
    if (parent && parent.classList.contains('field') && parent.querySelectorAll(':scope > input[type="range"], :scope > input[type="number"]').length === 1) {
      parent.classList.add('rta-field-reset');
      el.insertAdjacentElement('afterend', btn);
    } else if (parent) {
      const wrap = document.createElement('span');
      wrap.className = 'rta-ctrl-row';
      parent.insertBefore(wrap, el);
      wrap.append(el, btn);
    }

    // Track edit gestures for Ctrl+Z undo
    let typeTimer = null;
    const captureStart = () => {
      if (isUndoing) return;
      if (el._rtaPrevVal === undefined || numEq(el._rtaPrevVal, el._rtaCommittedVal)) {
        el._rtaPrevVal = el.value;
      }
    };
    el.addEventListener('pointerdown', captureStart);
    el.addEventListener('focus', captureStart);
    el.addEventListener('input', () => {
      syncButton(el);
      if (isUndoing) return;
      if (el.type === 'number') {
        clearTimeout(typeTimer);
        typeTimer = setTimeout(() => commitUndo(el), 650);
      }
    });
    el.addEventListener('change', () => {
      clearTimeout(typeTimer);
      syncButton(el);
      commitUndo(el);
    });
    el.addEventListener('blur', () => {
      clearTimeout(typeTimer);
      syncButton(el);
      commitUndo(el);
    });

    syncButton(el);
  }

  function scan(root) {
    if (!root || root.nodeType !== 1) return;
    if (isValueInput(root)) attachInput(root);
    const inputs = root.querySelectorAll('input[type="range"], input[type="number"]');
    for (let i = 0; i < inputs.length; i++) attachInput(inputs[i]);
  }

  // Periodic lightweight sync for programmatic value/disabled changes (e.g. localStorage restore or checkbox toggling sliders)
  function syncAllButtons() {
    const inputs = document.querySelectorAll('input[data-rta-reset-init="1"]');
    for (let i = 0; i < inputs.length; i++) {
      const el = inputs[i];
      syncButton(el);
      if (document.activeElement !== el && !el.matches(':active')) {
        el._rtaPrevVal = el.value;
        el._rtaCommittedVal = el.value;
      }
    }
  }

  // --- Ctrl+Z for checkboxes, radio buttons, drop-downs and colour pickers ---
  // The value before a change is taken when the control is pressed or focused; a change by the
  // user (not by code) adds a step that puts it back and tells the page, as the user would have.
  const isToggleInput = el => !!el && ((el.tagName === 'INPUT' && /^(checkbox|radio|color)$/.test(el.type)) || el.tagName === 'SELECT');
  const radioGroup = el => !el.name ? [el] : [...document.querySelectorAll('input[type="radio"]')].filter(r => r.name === el.name && r.form === el.form);
  const stateOf = el => el.type === 'checkbox' ? el.checked : el.type === 'radio' ? (radioGroup(el).find(r => r.checked) || null) : el.value;
  const controlOf = t => (t?.tagName === 'LABEL' ? t.control : t?.closest?.('label')?.control) || t;
  const remember = e => {
    const el = controlOf(e.target);
    if (isToggleInput(el) && el.type !== 'checkbox' && !isUndoing) el._rtaBefore = stateOf(el);
  };
  document.addEventListener('pointerdown', remember, true);
  document.addEventListener('focusin', remember, true);
  document.addEventListener('keydown', remember, true);
  function restoreToggle(el, before) {
    if (!el.isConnected) return;
    const target = el.type === 'radio' ? (before && before.isConnected ? before : el) : el;
    isUndoing = true;
    try {
      if (el.type === 'checkbox') el.checked = before;
      else if (el.type === 'radio') { if (before && before.isConnected) before.checked = true; else el.checked = false; }
      else el.value = before;
      target.dispatchEvent(new Event('input', { bubbles: true }));
      target.dispatchEvent(new Event('change', { bubbles: true }));
    } finally {
      isUndoing = false;
    }
    if (target.type !== 'checkbox') target._rtaBefore = stateOf(target);
  }
  document.addEventListener('change', e => {
    const el = e.target;
    if (!e.isTrusted || isUndoing || !isToggleInput(el) || el.disabled || el.closest('[data-no-undo]')) return;
    let before;
    if (el.type === 'checkbox') before = !el.checked;
    else {
      before = el._rtaBefore;
      el._rtaBefore = stateOf(el);
      if (before === undefined || before === el._rtaBefore) return;
    }
    window.__rtaUndo.push(() => restoreToggle(el, before));
  }, true);

  // Capture-phase Ctrl+Z listener:
  // 1. If focused on a range/number input with an uncommitted edit, undo back to its pre-edit value immediately.
  // 2. Otherwise (not in a text/textarea/contenteditable box), pop from unified window.__rtaUndo stack.
  window.addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || e.shiftKey) return;
    const t = e.target;
    if (isValueInput(t)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (t._rtaPrevVal !== undefined && !numEq(t._rtaPrevVal, t.value)) {
        setInputValue(t, t._rtaPrevVal);
        return;
      }
      const fn = window.__rtaUndo.pop?.() || stack.pop();
      if (fn) fn();
      return;
    }
    if (t && (t.tagName === 'TEXTAREA' || t.isContentEditable || (t.tagName === 'INPUT' && !isValueInput(t) && !isToggleInput(t)))) {
      return;
    }
    const isPaneOpen = id => {
      const p = document.getElementById(id);
      return !!(p && !p.hidden && (p.offsetParent !== null || getComputedStyle(p).display === 'contents'));
    };
    if (isPaneOpen('pane-videoedit') || isPaneOpen('pane-create') || isPaneOpen('pane-imageedit')) {
      return;
    }
    const fn = window.__rtaUndo.pop?.() || stack.pop();
    if (fn) {
      e.preventDefault();
      fn();
    }
  }, true);

  function start() {
    scan(document.body);
    // Re-sync after initial scripts restore localStorage values
    setTimeout(syncAllButtons, 300);
    setTimeout(syncAllButtons, 1200);
    const mo = new MutationObserver(mutations => {
      for (const m of mutations) {
        if (m.type === 'childList') {
          for (const node of m.addedNodes) {
            if (node.nodeType === 1) scan(node);
          }
        } else if (m.type === 'attributes' && isValueInput(m.target)) {
          syncButton(m.target);
        }
      }
    });
    mo.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['disabled', 'value'],
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
})();
