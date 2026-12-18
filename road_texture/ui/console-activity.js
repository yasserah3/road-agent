// Global activity & process logger for the Console window (#log).
// Automatically records user actions (tabs, buttons, settings, files, shortcuts, windows),
// live status/progress messages across all editors, and backend API processes.
(function () {
  'use strict';
  if (window.__rtaConsoleActivityInstalled) return;
  window.__rtaConsoleActivityInstalled = true;

  const emit = (msg, kind = '', source = '', opts = null) => {
    if (typeof window.rtaLog === 'function') {
      return window.rtaLog(msg, kind, source, opts);
    }
    window.dispatchEvent(new CustomEvent('rta-log', { detail: { msg, kind, source, opts } }));
    return null;
  };

  const cleanText = s => String(s || '').replace(/\s+/g, ' ').trim();
  const clip = (s, max = 140) => {
    const t = cleanText(s);
    return t.length > max ? t.slice(0, max - 1) + '…' : t;
  };
  const fmtBytes = b => {
    if (!Number.isFinite(b) || b <= 0) return '0 B';
    if (b >= 1073741824) return (b / 1073741824).toFixed(2) + ' GB';
    if (b >= 1048576) return (b / 1048576).toFixed(1) + ' MB';
    if (b >= 1024) return Math.round(b / 1024) + ' KB';
    return b + ' B';
  };
  const fmtDur = ms => (ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${Math.round(ms)}ms`);

  function activeTabLabel() {
    const t = document.querySelector('.tab[aria-selected="true"]');
    return cleanText(t?.textContent) || 'App';
  }

  function contextLabel(el) {
    if (!el || !el.closest) return activeTabLabel();
    const modal = el.closest('dialog, .rs-modal, .rs-pop, .modal-card, .ce-modal');
    if (modal) {
      const h = modal.querySelector('.rs-m-title, h1, h2, h3, header, .panel-h');
      const t = cleanText(h?.textContent);
      if (t) return clip(t, 28);
    }
    const panel = el.closest('section.panel, .rs-sub, .ve-pane, .ie-pane');
    if (panel) {
      const h = panel.querySelector(':scope > .panel-h, :scope > summary, :scope > .ve-pane-hdr, :scope > .ie-pane-hdr');
      const t = cleanText(h?.childNodes?.[0]?.textContent || h?.textContent);
      if (t) return clip(t, 28);
    }
    const pane = el.closest('[id^="pane-"]');
    if (pane) {
      const id = pane.id.replace('pane-', '');
      const map = { view3d: '3D', videoedit: 'Video Edit', imageedit: 'Image Edit', agent: 'Agent', generate: 'Generate', train: 'Train', create: 'Buildings', layout: 'Layout', memory: 'Memory' };
      if (map[id]) return map[id];
    }
    return activeTabLabel();
  }

  function controlLabel(el) {
    if (!el) return '';
    if (el.id) {
      const lbl = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (lbl) {
        const clone = lbl.cloneNode(true);
        clone.querySelectorAll('span.mono, input, select, button').forEach(n => n.remove());
        const t = cleanText(clone.textContent);
        if (t) return clip(t, 48);
      }
    }
    const wrap = el.closest('label');
    if (wrap) {
      const clone = wrap.cloneNode(true);
      clone.querySelectorAll('input, select, textarea, button, span.mono').forEach(n => n.remove());
      const t = cleanText(clone.textContent);
      if (t) return clip(t, 48);
    }
    return clip(el.getAttribute('aria-label') || el.title || el.name || el.id || '', 48);
  }

  function buttonLabel(btn) {
    if (!btn) return '';
    const txt = cleanText(btn.textContent);
    if (txt && txt !== '×' && txt !== '✕' && txt !== '↺' && txt !== '▾' && txt !== '▸') {
      return clip(txt, 54);
    }
    const tip = cleanText(btn.getAttribute('aria-label') || btn.title);
    if (tip) return clip(tip, 54);
    return txt || btn.id || '';
  }

  function classifyMessage(text) {
    const t = text.toLowerCase();
    if (/\b(fail|failed|error|could not|cannot|unable|missing|refused|not enough|invalid|fatal)\b/.test(t)) return 'bad';
    if (/^[✓✔]|\b(done|completed|finished|saved|restored|freed|exported|ready|imported|applied|updated|linked|undone)\b/.test(t)) return 'ok';
    if (/\b(deleted|removed|cancelled|canceled|paused|stopped|warning)\b/.test(t)) return 'warn';
    if (/[…\.]{1,3}$|\b(loading|rendering|converting|uploading|importing|exporting|baking|building|packing|encoding|enhancing|cleaning|processing|starting|recording|preparing|generating|saving|calculating)\b/.test(t)) return 'proc';
    return '';
  }

  // ---------- 1. User Actions: Tabs, Buttons, Form Controls, Files, Shortcuts
  document.addEventListener('click', e => {
    const target = e.target;
    if (!target || !target.closest) return;
    if (target.closest('#btnClearConsole, section.console, .rta-cmd-help-pop, .rta-rn-win')) return;

    const tab = target.closest('.tab[data-tab]');
    if (tab) {
      emit(`Switched to ${cleanText(tab.textContent) || tab.dataset.tab} tab`, 'hi', 'Tab');
      return;
    }

    const btn = target.closest('button, [role="button"], input[type="submit"]');
    if (!btn || btn.disabled) return;
    if (btn.classList.contains('rta-reset-btn')) {
      const row = btn.closest('.field, label, .rta-ctrl-row');
      const inp = row?.querySelector('input');
      const lbl = controlLabel(inp) || 'value';
      emit(`Reset ${lbl} to default`, '', contextLabel(btn));
      return;
    }
    const label = buttonLabel(btn);
    if (!label) return;
    emit(`Clicked "${label}"`, '', contextLabel(btn));
  }, true);

  document.addEventListener('change', e => {
    const el = e.target;
    if (!el || el.nodeType !== 1) return;
    if (el.closest?.('section.console, .rta-cmd-help-pop, .rta-rn-win')) return;
    const tag = el.tagName;
    if (tag !== 'INPUT' && tag !== 'SELECT' && tag !== 'TEXTAREA') return;

    const ctx = contextLabel(el);
    if (tag === 'INPUT' && el.type === 'file') {
      const files = [...(el.files || [])];
      if (!files.length) return;
      if (files.length === 1) {
        emit(`Selected file "${files[0].name}" (${fmtBytes(files[0].size)})`, 'hi', 'File');
      } else {
        const total = files.reduce((s, f) => s + (f.size || 0), 0);
        emit(`Selected ${files.length} files (${fmtBytes(total)} total)`, 'hi', 'File');
      }
      return;
    }

    // what is typed in a password field (an API key) is never written to the console
    if (tag === 'INPUT' && el.type === 'password') return;
    const lbl = controlLabel(el);
    if (tag === 'SELECT') {
      const opt = cleanText(el.selectedOptions?.[0]?.textContent || el.value);
      emit(`${lbl ? lbl + ': ' : ''}${clip(opt, 64)}`, '', ctx);
      return;
    }
    if (tag === 'INPUT' && el.type === 'checkbox') {
      emit(`${lbl || el.id || 'Option'}: ${el.checked ? 'ON' : 'OFF'}`, '', ctx);
      return;
    }
    if (tag === 'INPUT' && el.type === 'radio') {
      if (!el.checked) return;
      emit(`${lbl || el.name || 'Mode'}: ${cleanText(el.value)}`, '', ctx);
      return;
    }
    if (tag === 'INPUT' && (el.type === 'range' || el.type === 'number' || el.type === 'color')) {
      emit(`${lbl || el.id || 'Value'}: ${el.value}`, '', ctx);
      return;
    }
    if (lbl && el.value) {
      emit(`Updated ${lbl}: "${clip(el.value, 60)}"`, '', ctx);
    }
  }, true);

  window.addEventListener('keydown', e => {
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    const key = (e.key || '').toLowerCase();
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      if (key === 'z' && !e.shiftKey) emit('Shortcut: Ctrl+Z (Undo)', 'hi', activeTabLabel());
      else if (key === 'y' || (key === 'z' && e.shiftKey)) emit('Shortcut: Redo', 'hi', activeTabLabel());
    } else if (e.key === 'Delete') {
      emit('Shortcut: Delete', 'warn', activeTabLabel());
    }
  }, false);

  // ---------- 2. Live Status / Progress Elements Across All Panels & Modals
  const STATUS_SELECTOR = [
    '[role="status"]',
    '[role="alert"]',
    '#photoNote',
    '#importedSceneStatus',
    '#bakeNote',
    '#desktopBakeNote',
    '#scene3dNote',
    '#cleanupResult',
    '#status',
    '[data-status]',
    '[data-load-note]',
    '[data-ve-status]',
    '[data-ie-status]',
  ].join(',');

  const liveLines = new WeakMap();
  const lastStatusText = new WeakMap();

  window.addEventListener('rta-console-cleared', () => {
    // WeakMap entries whose <li> was removed will be replaced automatically because parentElement !== ul
  });

  function stagePrefix(text) {
    // Strip trailing percentages, sample counters, and elapsed/remaining timers to detect same-stage ticks
    return text
      .replace(/\b\d+(\.\d+)?\s*(%|s|ms|min|h|MB|KB|GB)\b/gi, '#')
      .replace(/\babout\b.*?\bleft\b/gi, '#')
      .replace(/\b\d+\s*\/\s*\d+\b/g, '#/#')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60);
  }

  function recordStatusEl(el) {
    if (!el || el.closest?.('section.console') || el.closest?.('[data-no-console]')) return;
    const text = cleanText(el.textContent);
    if (!text || text.length < 2) return;
    if (text === 'Ready.' || text === 'Loading Render Studio…') return;
    if (lastStatusText.get(el) === text) return;
    lastStatusText.set(el, text);

    const hasLiveCounter = /\b(left|so far|avg)\b|\b\d+\s*\/\s*\d+\b/i.test(text);
    const kind = el.getAttribute('role') === 'alert' ? 'bad' : (hasLiveCounter ? 'proc' : classifyMessage(text));
    // Skip static multi-sentence help/hint paragraphs that are not an error, completion, warning, or active process
    if (!kind && text.length > 160) return;
    const ctx = el.id === 'cleanupResult' ? 'Clean up' : contextLabel(el);
    const prev = liveLines.get(el);
    const sig = stagePrefix(text);

    if ((kind === 'proc' || hasLiveCounter) && prev && prev.sig === sig && prev.li?.isConnected) {
      emit(text, kind, ctx, { replaceEl: prev.li });
      return;
    }
    const li = emit(text, kind, ctx);
    if ((kind === 'proc' || hasLiveCounter) && li) {
      liveLines.set(el, { li, sig });
    } else {
      liveLines.delete(el);
    }
  }

  function startObservers() {
    const mo = new MutationObserver(mutations => {
      const touched = new Set();
      for (const m of mutations) {
        if (m.type === 'characterData') {
          const parent = m.target.parentElement?.closest?.(STATUS_SELECTOR);
          if (parent) touched.add(parent);
        } else if (m.type === 'childList') {
          const parent = m.target.nodeType === 1 ? m.target.closest?.(STATUS_SELECTOR) : null;
          if (parent) touched.add(parent);
          for (const node of m.addedNodes) {
            if (node.nodeType !== 1) continue;
            // Detect newly opened modal windows
            if (node.classList?.contains('rs-backdrop') || node.classList?.contains('rs-modal') || node.classList?.contains('rs-pop')) {
              const title = cleanText(node.querySelector('.rs-m-title, .rs-pop-hdr, h2, h3')?.textContent);
              if (title) emit(`Opened window: ${clip(title, 60)}`, 'hi', 'Window');
            }
            if (node.matches?.(STATUS_SELECTOR)) touched.add(node);
          }
        } else if (m.type === 'attributes' && m.attributeName === 'open' && m.target.tagName === 'DIALOG') {
          if (m.target.open) {
            const title = cleanText(m.target.querySelector('h1, h2, h3')?.textContent);
            if (title) emit(`Opened dialog: ${clip(title, 60)}`, 'hi', 'Window');
          }
        }
      }
      touched.forEach(recordStatusEl);
    });

    mo.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['open'],
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startObservers, { once: true });
  } else {
    startObservers();
  }

  // ---------- 3. Backend API Process Tracking (transparent fetch wrapper)
  const lastJobMsg = new Map();

  function describeApi(method, path) {
    const m = (method || 'GET').toUpperCase();
    // Skip noisy background polls
    if (m === 'GET') {
      if (/^\/api\/(progress|health|neural_render\/status|session-trash|media|objects$|skies$|looks$|packages$|buildings$|decals$|pairs$|imported-scenes$|html-projects$|exported-materials$)/.test(path)) {
        return null;
      }
      if (/\/imports\/jobs\//.test(path)) return { poll: true, label: 'Import job' };
      if (/\/(plants|unit-context|materials\/model)/.test(path)) return null;
      if (/^\/api\/imported-scenes\/[^/]+$/.test(path)) return { label: 'Load imported scene' };
      if (/^\/api\/html-projects\/[^/]+$/.test(path)) return { label: 'Open HTML project' };
      return null;
    }

    if (/\/imports\/start/.test(path)) return { label: 'Start 3D / Datasmith import' };
    if (/\/imports\/[^/]+\/apply-buildings/.test(path)) return { label: 'Apply imported buildings & floors' };
    if (/\/imports\/[^/]+\/apply/.test(path)) return { label: 'Apply reviewed imported objects' };
    if (/\/imports\/[^/]+\/split/.test(path)) return { label: 'Split imported geometry' };
    if (/\/layers\/restore/.test(path)) return { label: 'Restore deleted scene object' };
    if (/\/layers\/[^/]+\/delete/.test(path)) return { label: 'Delete scene object' };
    if (/\/layers\/[^/]+/.test(path)) return { label: 'Save scene layer changes', quietStart: true };
    if (/\/foliage\//.test(path)) return { label: 'Update scene foliage' };
    if (/\/levels\/[^/]+\/delete/.test(path)) return { label: 'Delete project level' };
    if (/\/levels/.test(path)) return { label: 'Update project level' };
    if (/\/imported-scenes\/[^/]+\/delete/.test(path)) return { label: 'Delete imported scene' };
    if (/\/imported-scenes\/[^/]+\/restore/.test(path)) return { label: 'Restore imported scene' };
    if (/^\/api\/imported-scenes$/.test(path)) return { label: 'Create imported scene' };
    if (/^\/api\/model-uploads/.test(path)) return m === 'DELETE' ? { label: 'Cancel model upload' } : { label: 'Upload 3D model chunk', quietStart: true, quietDone: true };
    if (/^\/api\/cleanup/.test(path)) return { label: 'Clean up workspace' };
    if (/^\/api\/session-trash\/undo/.test(path)) return { label: 'Restore from session trash' };
    if (/^\/api\/session-trash\/clear/.test(path)) return { label: 'Empty session trash' };
    if (/^\/api\/neural_render/.test(path)) return { label: 'Neural Render (Color + Depth)' };
    if (/^\/api\/media/.test(path)) return m === 'DELETE' ? { label: 'Delete saved media' } : { label: 'Save media to system' };
    if (/^\/api\/exported-materials/.test(path)) return { label: 'Update exported materials library' };
    if (/^\/api\/html-projects/.test(path)) return m === 'DELETE' ? { label: 'Delete HTML project' } : { label: 'Save / update HTML project' };
    if (/^\/api\/objects\/[^/]+\/foliage-lod/.test(path)) return { label: 'Optimize foliage LOD' };
    if (/^\/api\/objects/.test(path)) return m === 'DELETE' ? { label: 'Delete library object' } : { label: 'Update object' };
    if (/^\/api\/buildings\/[^/]+\/object/.test(path)) return { label: 'Build 3D object from building' };
    if (/^\/api\/buildings/.test(path)) return m === 'DELETE' ? { label: 'Delete building' } : { label: 'Save building', quietStart: true };
    if (/^\/api\/(generate|train|bake|export|layout|skies|looks|decals|scatter|traffic)/.test(path)) {
      const seg = path.split('/')[2] || 'process';
      return { label: `${m} ${seg}` };
    }
    return { label: `${m} ${path}` };
  }

  if (typeof window.fetch === 'function') {
    const origFetch = window.fetch.bind(window);
    window.fetch = function (input, init) {
      let urlStr = '';
      let method = (init && init.method) || 'GET';
      try {
        if (typeof input === 'string') urlStr = input;
        else if (input instanceof URL) urlStr = input.href;
        else if (input && typeof input.url === 'string') {
          urlStr = input.url;
          if (!init?.method && input.method) method = input.method;
        }
      } catch (_) {}

      let path = '';
      try {
        const u = new URL(urlStr, window.location.origin);
        if (u.origin === window.location.origin) path = u.pathname;
      } catch (_) {}

      const info = path.startsWith('/api/') ? describeApi(method, path) : null;
      if (!info) return origFetch(input, init);

      const t0 = performance.now();
      if (!info.poll && !info.quietStart) {
        emit(`${info.label}…`, 'proc', 'Process');
      }

      const promise = origFetch(input, init);
      promise.then(
        res => {
          const dt = fmtDur(performance.now() - t0);
          if (info.poll) {
            res.clone().json().then(job => {
              if (!job || !job.id) return;
              const msg = cleanText(job.message);
              const sig = `${job.state}:${msg}`;
              if (lastJobMsg.get(job.id) === sig) return;
              lastJobMsg.set(job.id, sig);
              if (job.state === 'error') emit(`Import failed: ${clip(msg, 220)}`, 'bad', 'Import');
              else if (job.state === 'ready') emit(`Import ready: ${msg || 'Ready to review.'}`, 'ok', 'Import');
              else if (msg) emit(msg, 'proc', 'Import');
            }).catch(() => {});
            return;
          }
          if (!res.ok) {
            res.clone().json().then(body => {
              const detail = cleanText(body?.detail || body?.error || res.statusText);
              emit(`${info.label} failed (${res.status}): ${clip(detail, 220)}`, 'bad', 'Process');
            }).catch(() => {
              emit(`${info.label} failed (HTTP ${res.status}) in ${dt}`, 'bad', 'Process');
            });
          } else if (!info.quietDone) {
            emit(`${info.label} — done (${dt})`, 'ok', 'Process');
          }
        },
        err => {
          if (!info.poll && err?.name !== 'AbortError') {
            emit(`${info.label} error: ${clip(err?.message || err, 180)}`, 'bad', 'Process');
          }
        }
      );
      return promise;
    };
  }

  // ---------- 4. Unhandled JS Errors
  window.addEventListener('error', e => {
    if (e?.message) emit(`Runtime error: ${clip(e.message, 200)}`, 'bad', 'Error');
  });
  window.addEventListener('unhandledrejection', e => {
    const msg = e?.reason?.message || String(e?.reason || '');
    if (msg) emit(`Unhandled error: ${clip(msg, 200)}`, 'bad', 'Error');
  });
})();
