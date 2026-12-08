// Tall floating Batch Renamer hover window (rsRenamer-inspired, styled in Road Agent UI).
// Opened via the Console "rename" command or window.openBatchRenamer().
(function () {
  'use strict';
  if (window.__rtaBatchRenamerInstalled) return;
  window.__rtaBatchRenamerInstalled = true;

  let stylesMounted = false;
  let winEl = null;

  function ensureStyles() {
    if (stylesMounted) return;
    stylesMounted = true;
    const st = document.createElement('style');
    st.id = 'rta-renamer-style';
    st.textContent = `
      .rta-rn-win {
        position: fixed;
        z-index: 12700;
        width: min(660px, calc(100vw - 24px));
        height: min(90vh, 840px);
        min-height: 500px;
        display: flex;
        flex-direction: column;
        background: rgba(12, 18, 29, 0.98);
        backdrop-filter: blur(16px);
        -webkit-backdrop-filter: blur(16px);
        border: 1px solid rgba(96, 165, 250, 0.48);
        border-radius: 12px;
        box-shadow: 0 26px 68px rgba(0, 0, 0, 0.72), 0 0 0 1px rgba(255,255,255,0.05) inset;
        color: #e6eef8;
        font-family: inherit;
        font-size: 12px;
        overflow: hidden;
      }
      .rta-rn-win .rta-reset-btn { display: none !important; }
      .rta-rn-hdr {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 10px 14px;
        background: linear-gradient(180deg, rgba(30, 41, 59, 0.88), rgba(15, 23, 42, 0.82));
        border-bottom: 1px solid rgba(148, 163, 184, 0.24);
        cursor: grab;
        user-select: none;
        flex-shrink: 0;
      }
      .rta-rn-hdr:active { cursor: grabbing; }
      .rta-rn-title-wrap {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
      }
      .rta-rn-ico {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 22px;
        height: 22px;
        border-radius: 6px;
        background: rgba(59, 130, 246, 0.24);
        border: 1px solid rgba(96, 165, 250, 0.48);
        color: #93c5fd;
        font-size: 12px;
        font-weight: 700;
      }
      .rta-rn-title {
        font-size: 13.5px;
        font-weight: 700;
        color: #f8fafc;
        letter-spacing: 0.01em;
      }
      .rta-rn-pill {
        font-family: 'IBM Plex Mono', monospace;
        font-size: 10.5px;
        color: #93c5fd;
        background: rgba(59, 130, 246, 0.14);
        border: 1px solid rgba(96, 165, 250, 0.32);
        border-radius: 999px;
        padding: 1px 8px;
      }
      .rta-rn-close {
        border: 1px solid transparent;
        background: transparent;
        color: #94a3b8;
        cursor: pointer;
        width: 26px;
        height: 26px;
        border-radius: 6px;
        font-size: 17px;
        line-height: 1;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
      .rta-rn-close:hover {
        background: rgba(239, 68, 68, 0.18);
        border-color: rgba(239, 68, 68, 0.4);
        color: #fecaca;
      }
      .rta-rn-controls {
        padding: 10px 12px 9px;
        display: flex;
        flex-direction: column;
        gap: 8px;
        overflow-y: auto;
        flex-shrink: 0;
        max-height: 60%;
        border-bottom: 1px solid rgba(148, 163, 184, 0.30);
      }
      .rta-rn-card {
        background: rgba(15, 23, 42, 0.76);
        border: 1px solid rgba(148, 163, 184, 0.28);
        border-radius: 8px;
        padding: 8px 10px;
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .rta-rn-sec-h {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        font-size: 11px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        color: #93c5fd;
      }
      .rta-rn-sec-h .rta-rn-hint {
        text-transform: none;
        letter-spacing: 0;
        font-weight: 400;
        font-size: 11px;
      }
      .rta-rn-row {
        display: flex;
        align-items: center;
        gap: 7px;
        flex-wrap: wrap;
      }
      .rta-rn-seg {
        display: inline-flex;
        background: rgba(2, 6, 23, 0.65);
        border: 1px solid rgba(148, 163, 184, 0.28);
        border-radius: 7px;
        padding: 2px;
        gap: 2px;
      }
      .rta-rn-seg-btn {
        border: none;
        background: transparent;
        color: #94a3b8;
        font-size: 11.5px;
        font-weight: 600;
        padding: 4px 11px;
        border-radius: 5px;
        cursor: pointer;
        transition: background 0.12s, color 0.12s;
      }
      .rta-rn-seg-btn:hover { color: #f8fafc; }
      .rta-rn-seg-btn.active {
        background: rgba(59, 130, 246, 0.28);
        color: #eff6ff;
        box-shadow: inset 0 0 0 1px rgba(96, 165, 250, 0.45);
      }
      .rta-rn-inp, .rta-rn-sel, .rta-rn-num {
        background: rgba(6, 11, 20, 0.88);
        border: 1px solid rgba(148, 163, 184, 0.30);
        border-radius: 5px;
        color: #f1f5f9;
        padding: 4px 7px;
        font-size: 12px;
        font-family: 'IBM Plex Mono', monospace;
        outline: none;
        box-sizing: border-box;
      }
      .rta-rn-inp { flex: 1; min-width: 90px; }
      .rta-rn-sel { font-family: inherit; }
      .rta-rn-num { width: 58px; text-align: center; }
      .rta-rn-inp:focus, .rta-rn-sel:focus, .rta-rn-num:focus {
        border-color: #60a5fa;
        box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.18);
      }
      .rta-rn-lbl {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        font-size: 11.5px;
        color: #cbd5e1;
        white-space: nowrap;
        cursor: pointer;
      }
      .rta-rn-lbl input[type="checkbox"], .rta-rn-lbl input[type="radio"] {
        accent-color: #3b82f6;
        margin: 0;
        cursor: pointer;
      }
      .rta-rn-hint {
        font-size: 10.5px;
        color: #94a3b8;
      }
      .rta-rn-mini-btn {
        border: 1px solid rgba(148, 163, 184, 0.28);
        background: rgba(30, 41, 59, 0.65);
        color: #cbd5e1;
        border-radius: 5px;
        padding: 3px 8px;
        font-size: 11px;
        font-weight: 600;
        cursor: pointer;
      }
      .rta-rn-mini-btn:hover {
        background: rgba(59, 130, 246, 0.22);
        border-color: rgba(96, 165, 250, 0.45);
        color: #fff;
      }
      .rta-rn-actions {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 8px 12px;
        background: rgba(15, 23, 42, 0.9);
        border-bottom: 1px solid rgba(148, 163, 184, 0.26);
        flex-shrink: 0;
      }
      .rta-rn-btn-primary {
        border: 1px solid rgba(96, 165, 250, 0.65);
        background: linear-gradient(180deg, #2563eb, #1d4ed8);
        color: #ffffff;
        font-weight: 700;
        font-size: 12.5px;
        padding: 6px 18px;
        border-radius: 6px;
        cursor: pointer;
        box-shadow: 0 4px 14px rgba(37, 99, 235, 0.32);
        transition: filter 0.12s, transform 0.08s;
      }
      .rta-rn-btn-primary:hover:not(:disabled) { filter: brightness(1.1); }
      .rta-rn-btn-primary:active:not(:disabled) { transform: scale(0.98); }
      .rta-rn-btn-primary:disabled { opacity: 0.45; cursor: default; box-shadow: none; }
      .rta-rn-grid-wrap {
        flex: 1;
        min-height: 180px;
        overflow-y: auto;
        background: #080d17;
        margin: 0 10px 8px;
        border: 1px solid rgba(148, 163, 184, 0.42);
        border-radius: 7px;
      }
      .rta-rn-table {
        width: 100%;
        border-collapse: collapse;
        table-layout: fixed;
        font-size: 12px;
      }
      .rta-rn-table thead th {
        position: sticky;
        top: 0;
        z-index: 2;
        background: #152238;
        color: #e2e8f0;
        font-size: 11px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        padding: 7px 9px;
        text-align: left;
        border-bottom: 2px solid rgba(96, 165, 250, 0.55);
        border-right: 1px solid rgba(148, 163, 184, 0.38);
      }
      .rta-rn-table thead th:last-child { border-right: none; }
      .rta-rn-table tbody tr {
        background: rgba(15, 23, 42, 0.55);
      }
      .rta-rn-table tbody tr:nth-child(even) {
        background: rgba(30, 41, 59, 0.50);
      }
      .rta-rn-table tbody tr.changed {
        background: rgba(37, 99, 235, 0.16);
      }
      .rta-rn-table tbody tr:hover {
        background: rgba(59, 130, 246, 0.24);
      }
      .rta-rn-table tbody td {
        padding: 6px 9px;
        border-bottom: 1px solid rgba(148, 163, 184, 0.36);
        border-right: 1px solid rgba(148, 163, 184, 0.36);
        vertical-align: middle;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .rta-rn-table tbody td:last-child { border-right: none; }
      .rta-rn-col-chk { width: 34px; text-align: center !important; }
      .rta-rn-col-arrow { width: 30px; text-align: center !important; color: #94a3b8; font-weight: 700; }
      .rta-rn-orig {
        font-family: 'IBM Plex Mono', monospace;
        color: #cbd5e1;
      }
      .rta-rn-type-tag {
        display: inline-block;
        font-size: 9.5px;
        font-family: inherit;
        font-weight: 600;
        color: #94a3b8;
        background: rgba(148, 163, 184, 0.14);
        border: 1px solid rgba(148, 163, 184, 0.26);
        border-radius: 3px;
        padding: 0 4px;
        margin-right: 5px;
        vertical-align: middle;
      }
      .rta-rn-new {
        font-family: 'IBM Plex Mono', monospace;
        color: #94a3b8;
      }
      .rta-rn-new.changed {
        color: #34d399;
        font-weight: 600;
      }
      .rta-rn-new.invalid {
        color: #f87171;
        font-weight: 600;
      }
      .rta-rn-foot {
        padding: 6px 12px;
        border-top: 1px solid rgba(148, 163, 184, 0.22);
        background: rgba(15, 23, 42, 0.85);
        color: #94a3b8;
        font-size: 11px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-shrink: 0;
      }
      .rta-rn-status.ok { color: #34d399; font-weight: 600; }
      .rta-rn-status.err { color: #f87171; font-weight: 600; }
    `;
    document.head.appendChild(st);
  }

  function applyCaseMode(str, mode) {
    if (!str || mode === 'keep') return str;
    if (mode === 'upper') return str.toUpperCase();
    if (mode === 'lower') return str.toLowerCase();
    if (mode === 'title') {
      return str.replace(/(^|[\s_-]+)([a-zA-Z])/g, (_, sep, ch) => sep + ch.toUpperCase());
    }
    return str;
  }

  function computeNewName(origName, opts, seqIndex) {
    let core = String(origName || '');

    // 1. Remove First / Remove Last characters
    const remFirst = Math.max(0, Math.floor(Number(opts.removeFirst) || 0));
    const remLast = Math.max(0, Math.floor(Number(opts.removeLast) || 0));
    if (remFirst > 0) core = core.slice(remFirst);
    if (remLast > 0) core = remLast >= core.length ? '' : core.slice(0, core.length - remLast);

    // 2. Search & Replace
    if (opts.find) {
      if (opts.useRegex) {
        try {
          const rx = new RegExp(opts.find, opts.ignoreCase ? 'gi' : 'g');
          core = core.replace(rx, opts.replace || '');
        } catch (_) { /* invalid regex ignored live */ }
      } else {
        const escaped = opts.find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const rx = new RegExp(escaped, opts.ignoreCase ? 'gi' : 'g');
        core = core.replace(rx, opts.replace || '');
      }
    }

    // 3. Base name override (if Base/Numbering enabled and baseName is non-empty)
    const numEnabled = !!opts.numEnabled;
    const baseName = String(opts.baseName || '');
    if (numEnabled && baseName !== '') {
      core = baseName;
    }

    // 4. Case transform on core
    core = applyCaseMode(core, opts.caseMode || 'keep');

    // 5. Prefix, Suffix, and Numbering Position (matching 3ds Max rsRenamer)
    const prefix = opts.prefixEnabled ? String(opts.prefix || '') : '';
    const suffix = opts.suffixEnabled ? String(opts.suffix || '') : '';
    let numStr = '';
    if (numEnabled && seqIndex >= 0) {
      const baseNum = Number.isFinite(Number(opts.numBase)) ? Math.floor(Number(opts.numBase)) : 1;
      const step = Number.isFinite(Number(opts.numStep)) ? Math.floor(Number(opts.numStep)) : 1;
      const pad = Math.max(0, Math.min(8, Math.floor(Number(opts.numPad) || 0)));
      const n = baseNum + seqIndex * step;
      const raw = n < 0 ? '-' + String(Math.abs(n)).padStart(pad, '0') : String(n).padStart(pad, '0');
      const sep = opts.numSep ?? '_';
      numStr = raw;
      const pos = opts.numPos || 'after_suffix';
      const join = (a, b) => (!a ? b : !b ? a : (sep && !a.endsWith(sep) && !b.startsWith(sep) ? a + sep + b : a + b));
      if (pos === 'before_prefix') {
        return join(numStr, prefix + core + suffix);
      }
      if (pos === 'after_prefix') {
        return prefix + join(numStr, core) + suffix;
      }
      if (pos === 'before_suffix') {
        return prefix + join(core, numStr) + suffix;
      }
      // after_suffix (default)
      return join(prefix + core + suffix, numStr);
    }

    return prefix + core + suffix;
  }

  function closeBatchRenamer() {
    if (winEl) {
      winEl.remove();
      winEl = null;
    }
  }

  function openBatchRenamer(initialMode = null) {
    const api = window.rtaSceneAPI;
    if (!api?.current) {
      throw new Error('No 3D scene is open. Open or import a 3D scene first.');
    }
    ensureStyles();
    closeBatchRenamer();

    const getAllSceneItems = () => {
      const items = [];
      for (const l of (api.layers || [])) {
        items.push({
          key: String(l.id),
          id: String(l.id),
          name: String(l.name || 'Object'),
          role: api.normType?.(l.role) || l.role || 'asset',
          group: String(l.object_group || ''),
          isFoliage: false,
        });
      }
      for (const f of (api.foliage || [])) {
        items.push({
          key: 'foliage:' + f.id,
          id: 'foliage:' + f.id,
          name: String(f.name || 'Foliage'),
          role: 'foliage',
          group: String(f.object_group || 'trees'),
          isFoliage: true,
        });
      }
      return items;
    };

    const getSelectedKeys = () => {
      const raw = api.selectedIds || [];
      const list = raw.length ? raw : (api.selected ? [api.selected] : []);
      return new Set(list.map(String));
    };

    const initialSel = getSelectedKeys();
    const state = {
      sourceMode: initialMode || (initialSel.size > 0 ? 'selected' : 'search'),
      searchQuery: '',
      typeFilter: 'all',
      checkedKeys: new Set(initialSel),
      sortAlpha: false,
      find: '',
      replace: '',
      ignoreCase: true,
      useRegex: false,
      numEnabled: false,
      baseName: '',
      numBase: 1,
      numStep: 1,
      numPad: 3,
      numSep: '_',
      numPos: 'after_suffix',
      prefixEnabled: false,
      prefix: '',
      removeFirst: 0,
      suffixEnabled: false,
      suffix: '',
      removeLast: 0,
      caseMode: 'keep',
    };

    const win = document.createElement('div');
    win.className = 'rta-rn-win';
    win.setAttribute('role', 'dialog');
    win.setAttribute('aria-label', 'Batch Renamer');
    win.innerHTML = `
      <div class="rta-rn-hdr" id="rnDragHdr">
        <span class="rta-rn-title-wrap">
          <span class="rta-rn-ico">Aa</span>
          <span class="rta-rn-title">Batch Renamer</span>
          <span class="rta-rn-pill" id="rnHeaderPill">0 items</span>
        </span>
        <button type="button" class="rta-rn-close" id="rnCloseBtn" title="Close (Esc)" aria-label="Close">×</button>
      </div>
      <div class="rta-rn-controls">
        <!-- Section 1: Source Selection (Selected Items vs Search & Pick) -->
        <div class="rta-rn-card">
          <div class="rta-rn-sec-h">
            <span>1. Target Items</span>
            <div class="rta-rn-seg" role="tablist" aria-label="Target mode">
              <button type="button" class="rta-rn-seg-btn" id="rnModeSelected" role="tab">Selected Items</button>
              <button type="button" class="rta-rn-seg-btn" id="rnModeSearch" role="tab">Search &amp; Pick</button>
            </div>
          </div>
          <div class="rta-rn-row" id="rnSelectedBar">
            <span class="rta-rn-hint" id="rnSelectedInfo" style="flex:1">Using currently selected 3D objects.</span>
            <button type="button" class="rta-rn-mini-btn" id="rnSyncSel">Refresh Selection</button>
          </div>
          <div class="rta-rn-row" id="rnSearchBar" hidden>
            <input type="search" class="rta-rn-inp" id="rnSearchInp" placeholder="Search objects by name or group…">
            <select class="rta-rn-sel" id="rnTypeFilter" aria-label="Filter by type">
              <option value="all">All Types</option>
              <option value="building">Buildings</option>
              <option value="layout">Layout</option>
              <option value="asset">Assets</option>
              <option value="foliage">Foliage</option>
            </select>
            <button type="button" class="rta-rn-mini-btn" id="rnCheckAll">All</button>
            <button type="button" class="rta-rn-mini-btn" id="rnCheckNone">None</button>
            <button type="button" class="rta-rn-mini-btn" id="rnCheckInvert">Invert</button>
          </div>
        </div>

        <!-- Section 2: Search & Replace -->
        <div class="rta-rn-card">
          <div class="rta-rn-sec-h">
            <span>2. Search &amp; Replace</span>
            <span class="rta-rn-row" style="gap:10px">
              <label class="rta-rn-lbl"><input type="checkbox" id="rnIgnoreCase" checked> Ignore case</label>
              <label class="rta-rn-lbl"><input type="checkbox" id="rnRegex"> Regex</label>
            </span>
          </div>
          <div class="rta-rn-row">
            <span class="rta-rn-hint">Find</span>
            <input type="text" class="rta-rn-inp" id="rnFind" placeholder="Text to find…">
            <span class="rta-rn-hint">To</span>
            <input type="text" class="rta-rn-inp" id="rnReplace" placeholder="Replacement…">
          </div>
        </div>

        <!-- Section 3: Base Name & Numbering -->
        <div class="rta-rn-card">
          <div class="rta-rn-sec-h">
            <label class="rta-rn-lbl" style="color:#93c5fd;font-weight:700"><input type="checkbox" id="rnNumEnable"> 3. Base Name &amp; Numbering</label>
            <span class="rta-rn-hint">Empty base name keeps original name + adds numbers</span>
          </div>
          <div class="rta-rn-row">
            <input type="text" class="rta-rn-inp" id="rnBaseName" placeholder="Base name (optional)…">
            <label class="rta-rn-lbl">Base <input type="number" class="rta-rn-num" id="rnNumBase" value="1" step="1"></label>
            <label class="rta-rn-lbl">Step <input type="number" class="rta-rn-num" id="rnNumStep" value="1" step="1"></label>
            <label class="rta-rn-lbl">Pad <input type="number" class="rta-rn-num" id="rnNumPad" value="3" min="0" max="8" step="1"></label>
            <select class="rta-rn-sel" id="rnNumSep" title="Number separator" aria-label="Number separator">
              <option value="_">Sep: _</option>
              <option value="-">Sep: -</option>
              <option value=" ">Sep: space</option>
              <option value="">Sep: none</option>
            </select>
          </div>
          <div class="rta-rn-row" style="gap:10px">
            <span class="rta-rn-hint">Position:</span>
            <label class="rta-rn-lbl"><input type="radio" name="rnNumPos" value="before_prefix"> Before Prefix</label>
            <label class="rta-rn-lbl"><input type="radio" name="rnNumPos" value="after_prefix"> After Prefix</label>
            <label class="rta-rn-lbl"><input type="radio" name="rnNumPos" value="before_suffix"> Before Suffix</label>
            <label class="rta-rn-lbl"><input type="radio" name="rnNumPos" value="after_suffix" checked> After Suffix</label>
          </div>
        </div>

        <!-- Section 4: Prefix, Suffix, Remove Chars & Case -->
        <div class="rta-rn-card">
          <div class="rta-rn-sec-h">
            <span>4. Prefix, Suffix &amp; Trim</span>
            <label class="rta-rn-lbl" style="text-transform:none;letter-spacing:0;font-weight:500">
              Case
              <select class="rta-rn-sel" id="rnCaseMode" style="padding:2px 6px;font-size:11px">
                <option value="keep">Keep</option>
                <option value="upper">UPPERCASE</option>
                <option value="lower">lowercase</option>
                <option value="title">Title Case</option>
              </select>
            </label>
          </div>
          <div class="rta-rn-row">
            <label class="rta-rn-lbl" style="width:62px"><input type="checkbox" id="rnPrefixOn"> Prefix</label>
            <input type="text" class="rta-rn-inp" id="rnPrefix" placeholder="Prefix…">
            <label class="rta-rn-lbl">Remove First <input type="number" class="rta-rn-num" id="rnRemFirst" value="0" min="0" max="64"> Chars</label>
          </div>
          <div class="rta-rn-row">
            <label class="rta-rn-lbl" style="width:62px"><input type="checkbox" id="rnSuffixOn"> Suffix</label>
            <input type="text" class="rta-rn-inp" id="rnSuffix" placeholder="Suffix…">
            <label class="rta-rn-lbl">Remove Last <input type="number" class="rta-rn-num" id="rnRemLast" value="0" min="0" max="64"> Chars</label>
          </div>
        </div>
      </div>

      <div class="rta-rn-actions">
        <label class="rta-rn-lbl"><input type="checkbox" id="rnSortAlpha"> Sort items alphabetically</label>
        <div class="rta-rn-row">
          <button type="button" class="rta-rn-mini-btn" id="rnResetBtn">Reset</button>
          <button type="button" class="rta-rn-btn-primary" id="rnApplyBtn">Rename</button>
        </div>
      </div>

      <div class="rta-rn-grid-wrap">
        <table class="rta-rn-table">
          <thead>
            <tr>
              <th class="rta-rn-col-chk"><input type="checkbox" id="rnMasterChk" title="Check / uncheck all visible rows"></th>
              <th>Current Object Name</th>
              <th class="rta-rn-col-arrow">→</th>
              <th>Renamed Preview</th>
            </tr>
          </thead>
          <tbody id="rnTableBody"></tbody>
        </table>
      </div>

      <div class="rta-rn-foot">
        <span class="rta-rn-status" id="rnStatus">Ready — edit any option above to preview live.</span>
        <span class="rta-rn-hint">Esc to close</span>
      </div>
    `;

    document.body.appendChild(win);
    // Center horizontally with slight right bias so viewport stays visible
    const wr = win.getBoundingClientRect();
    win.style.left = Math.max(12, Math.round((window.innerWidth - wr.width) / 2)) + 'px';
    win.style.top = Math.max(12, Math.round((window.innerHeight - wr.height) / 2)) + 'px';
    winEl = win;

    const q = id => win.querySelector('#' + id);
    const tbody = q('rnTableBody');
    const applyBtn = q('rnApplyBtn');
    const masterChk = q('rnMasterChk');
    const statusEl = q('rnStatus');
    const headerPill = q('rnHeaderPill');

    function getVisibleItems() {
      const all = getAllSceneItems();
      let list;
      if (state.sourceMode === 'selected') {
        const sel = getSelectedKeys();
        list = all.filter(it => sel.has(it.key));
      } else {
        const needle = state.searchQuery.trim().toLowerCase();
        list = all.filter(it => {
          if (state.typeFilter !== 'all' && it.role !== state.typeFilter) return false;
          if (needle && !it.name.toLowerCase().includes(needle) && !it.group.toLowerCase().includes(needle) && !it.role.toLowerCase().includes(needle)) return false;
          return true;
        });
      }
      if (state.sortAlpha) {
        list = [...list].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
      }
      return list;
    }

    let lastComputed = [];
    function renderGrid() {
      const isSelMode = state.sourceMode === 'selected';
      q('rnModeSelected').classList.toggle('active', isSelMode);
      q('rnModeSearch').classList.toggle('active', !isSelMode);
      q('rnSelectedBar').hidden = !isSelMode;
      q('rnSearchBar').hidden = isSelMode;

      const list = getVisibleItems();
      if (isSelMode) {
        q('rnSelectedInfo').textContent = list.length
          ? `${list.length} selected object(s) loaded from 3D viewport.`
          : 'No objects selected in 3D viewport — select objects or switch to "Search & Pick".';
      }

      tbody.replaceChildren();
      lastComputed = [];
      let seq = 0;
      let checkedCount = 0;
      let changeCount = 0;

      if (!list.length) {
        const tr = document.createElement('tr');
        const td = document.createElement('td');
        td.colSpan = 4;
        td.style.cssText = 'text-align:center;padding:24px 12px;color:#94a3b8;font-style:italic;';
        td.textContent = isSelMode
          ? 'No selected objects. Select objects in the 3D viewport (or click "Search & Pick" above).'
          : 'No scene objects match the current search filter.';
        tr.appendChild(td);
        tbody.appendChild(tr);
      } else {
        for (const it of list) {
          const isChecked = state.checkedKeys.has(it.key);
          if (isChecked) checkedCount++;
          const preview = isChecked ? computeNewName(it.name, state, seq++) : it.name;
          const isInvalid = isChecked && !preview.trim();
          const isChanged = isChecked && !isInvalid && preview !== it.name;
          if (isChanged) changeCount++;
          lastComputed.push({ item: it, checked: isChecked, nextName: preview, changed: isChanged, invalid: isInvalid });

          const tr = document.createElement('tr');
          if (isChanged) tr.classList.add('changed');

          const tdChk = document.createElement('td');
          tdChk.className = 'rta-rn-col-chk';
          const cb = document.createElement('input');
          cb.type = 'checkbox';
          cb.checked = isChecked;
          cb.style.accentColor = '#3b82f6';
          cb.onchange = () => {
            if (cb.checked) state.checkedKeys.add(it.key);
            else state.checkedKeys.delete(it.key);
            renderGrid();
          };
          tdChk.appendChild(cb);

          const tdOrig = document.createElement('td');
          tdOrig.className = 'rta-rn-orig';
          tdOrig.title = `${it.name} (${it.role}${it.group ? ' / ' + it.group : ''})`;
          const tag = document.createElement('span');
          tag.className = 'rta-rn-type-tag';
          const shortRole = { building: 'BLDG', layout: 'LYOT', asset: 'ASST', foliage: 'FOLI' };
          tag.textContent = shortRole[it.role] || it.role.slice(0, 4).toUpperCase();
          tdOrig.append(tag, document.createTextNode(it.name));

          const tdArr = document.createElement('td');
          tdArr.className = 'rta-rn-col-arrow';
          tdArr.textContent = isChanged ? '→' : '·';

          const tdNew = document.createElement('td');
          tdNew.className = 'rta-rn-new' + (isInvalid ? ' invalid' : isChanged ? ' changed' : '');
          tdNew.textContent = isInvalid ? '(empty name)' : preview;
          tdNew.title = isInvalid ? 'Resulting name cannot be empty' : preview;

          tr.append(tdChk, tdOrig, tdArr, tdNew);
          tbody.appendChild(tr);
        }
      }

      masterChk.checked = list.length > 0 && checkedCount === list.length;
      masterChk.indeterminate = checkedCount > 0 && checkedCount < list.length;
      headerPill.textContent = `${list.length} listed · ${changeCount} changing`;
      applyBtn.disabled = changeCount === 0;
      applyBtn.textContent = changeCount > 0 ? `Rename (${changeCount})` : 'Rename';
    }

    // Mode switching
    q('rnModeSelected').onclick = () => {
      state.sourceMode = 'selected';
      const sel = getSelectedKeys();
      for (const k of sel) state.checkedKeys.add(k);
      renderGrid();
    };
    q('rnModeSearch').onclick = () => {
      state.sourceMode = 'search';
      renderGrid();
      setTimeout(() => q('rnSearchInp')?.focus(), 10);
    };
    q('rnSyncSel').onclick = () => {
      state.checkedKeys = getSelectedKeys();
      renderGrid();
      statusEl.className = 'rta-rn-status';
      statusEl.textContent = `Synced ${state.checkedKeys.size} selected object(s) from viewport.`;
    };

    // Search & quick check buttons
    q('rnSearchInp').oninput = e => { state.searchQuery = e.target.value; renderGrid(); };
    q('rnTypeFilter').onchange = e => { state.typeFilter = e.target.value; renderGrid(); };
    q('rnCheckAll').onclick = () => { for (const it of getVisibleItems()) state.checkedKeys.add(it.key); renderGrid(); };
    q('rnCheckNone').onclick = () => { for (const it of getVisibleItems()) state.checkedKeys.delete(it.key); renderGrid(); };
    q('rnCheckInvert').onclick = () => {
      for (const it of getVisibleItems()) {
        if (state.checkedKeys.has(it.key)) state.checkedKeys.delete(it.key);
        else state.checkedKeys.add(it.key);
      }
      renderGrid();
    };
    masterChk.onchange = () => {
      for (const it of getVisibleItems()) {
        if (masterChk.checked) state.checkedKeys.add(it.key);
        else state.checkedKeys.delete(it.key);
      }
      renderGrid();
    };

    // Rename option bindings (auto-enable Prefix/Suffix/Numbering when typing in their inputs!)
    q('rnFind').oninput = e => { state.find = e.target.value; renderGrid(); };
    q('rnReplace').oninput = e => { state.replace = e.target.value; renderGrid(); };
    q('rnIgnoreCase').onchange = e => { state.ignoreCase = e.target.checked; renderGrid(); };
    q('rnRegex').onchange = e => { state.useRegex = e.target.checked; renderGrid(); };

    q('rnNumEnable').onchange = e => { state.numEnabled = e.target.checked; renderGrid(); };
    q('rnBaseName').oninput = e => {
      state.baseName = e.target.value;
      if (e.target.value && !state.numEnabled) { state.numEnabled = true; q('rnNumEnable').checked = true; }
      renderGrid();
    };
    q('rnNumBase').oninput = e => { state.numBase = Number(e.target.value); if (!state.numEnabled) { state.numEnabled = true; q('rnNumEnable').checked = true; } renderGrid(); };
    q('rnNumStep').oninput = e => { state.numStep = Number(e.target.value); if (!state.numEnabled) { state.numEnabled = true; q('rnNumEnable').checked = true; } renderGrid(); };
    q('rnNumPad').oninput = e => { state.numPad = Number(e.target.value); if (!state.numEnabled) { state.numEnabled = true; q('rnNumEnable').checked = true; } renderGrid(); };
    q('rnNumSep').onchange = e => { state.numSep = e.target.value; renderGrid(); };
    win.querySelectorAll('input[name="rnNumPos"]').forEach(r => {
      r.onchange = () => { if (r.checked) { state.numPos = r.value; renderGrid(); } };
    });

    q('rnPrefixOn').onchange = e => { state.prefixEnabled = e.target.checked; renderGrid(); };
    q('rnPrefix').oninput = e => {
      state.prefix = e.target.value;
      if (e.target.value && !state.prefixEnabled) { state.prefixEnabled = true; q('rnPrefixOn').checked = true; }
      renderGrid();
    };
    q('rnRemFirst').oninput = e => { state.removeFirst = Math.max(0, Number(e.target.value) || 0); renderGrid(); };

    q('rnSuffixOn').onchange = e => { state.suffixEnabled = e.target.checked; renderGrid(); };
    q('rnSuffix').oninput = e => {
      state.suffix = e.target.value;
      if (e.target.value && !state.suffixEnabled) { state.suffixEnabled = true; q('rnSuffixOn').checked = true; }
      renderGrid();
    };
    q('rnRemLast').oninput = e => { state.removeLast = Math.max(0, Number(e.target.value) || 0); renderGrid(); };
    q('rnCaseMode').onchange = e => { state.caseMode = e.target.value; renderGrid(); };
    q('rnSortAlpha').onchange = e => { state.sortAlpha = e.target.checked; renderGrid(); };

    // Reset options
    q('rnResetBtn').onclick = () => {
      Object.assign(state, {
        find: '', replace: '', ignoreCase: true, useRegex: false,
        numEnabled: false, baseName: '', numBase: 1, numStep: 1, numPad: 3, numSep: '_', numPos: 'after_suffix',
        prefixEnabled: false, prefix: '', removeFirst: 0,
        suffixEnabled: false, suffix: '', removeLast: 0, caseMode: 'keep',
      });
      q('rnFind').value = ''; q('rnReplace').value = '';
      q('rnIgnoreCase').checked = true; q('rnRegex').checked = false;
      q('rnNumEnable').checked = false; q('rnBaseName').value = '';
      q('rnNumBase').value = '1'; q('rnNumStep').value = '1'; q('rnNumPad').value = '3'; q('rnNumSep').value = '_';
      win.querySelector('input[name="rnNumPos"][value="after_suffix"]').checked = true;
      q('rnPrefixOn').checked = false; q('rnPrefix').value = ''; q('rnRemFirst').value = '0';
      q('rnSuffixOn').checked = false; q('rnSuffix').value = ''; q('rnRemLast').value = '0';
      q('rnCaseMode').value = 'keep';
      statusEl.className = 'rta-rn-status';
      statusEl.textContent = 'Options reset.';
      renderGrid();
    };

    // Apply Batch Rename
    applyBtn.onclick = async () => {
      const toRename = lastComputed.filter(r => r.changed && !r.invalid).map(r => ({
        id: r.item.id,
        name: r.nextName,
        isFoliage: r.item.isFoliage,
      }));
      if (!toRename.length) return;
      applyBtn.disabled = true;
      statusEl.className = 'rta-rn-status';
      statusEl.textContent = `Renaming ${toRename.length} object(s)…`;
      try {
        const count = await api.batchRename(toRename);
        statusEl.className = 'rta-rn-status ok';
        statusEl.textContent = `✓ Renamed ${count} object(s) successfully.`;
        window.rtaLog?.(`Batch renamed ${count} object(s).`, 'ok', 'Renamer');
        renderGrid();
      } catch (err) {
        statusEl.className = 'rta-rn-status err';
        statusEl.textContent = err?.message || 'Rename failed.';
        applyBtn.disabled = false;
      }
    };

    // Draggable header
    const hdr = q('rnDragHdr');
    let drag = null;
    const onMove = e => {
      if (!drag) return;
      const x = Math.max(8, Math.min(window.innerWidth - win.offsetWidth - 8, e.clientX - drag.dx));
      const y = Math.max(8, Math.min(window.innerHeight - win.offsetHeight - 8, e.clientY - drag.dy));
      win.style.left = x + 'px';
      win.style.top = y + 'px';
    };
    const onUp = () => {
      drag = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    hdr.addEventListener('pointerdown', e => {
      if (e.target.closest('button')) return;
      const r = win.getBoundingClientRect();
      drag = { dx: e.clientX - r.left, dy: e.clientY - r.top };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });

    q('rnCloseBtn').onclick = closeBatchRenamer;
    const onKey = e => {
      if (e.key === 'Escape' && winEl === win) {
        closeBatchRenamer();
        window.removeEventListener('keydown', onKey);
      }
    };
    window.addEventListener('keydown', onKey);

    renderGrid();
    return win;
  }

  window.openBatchRenamer = openBatchRenamer;
  window.closeBatchRenamer = closeBatchRenamer;
  window.rtaComputeRenamePreview = computeNewName;
})();
