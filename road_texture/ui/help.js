// Help without clutter (loaded last; touches no element's id, handlers or state).
//  * Tooltips: hovering (or focusing) a control with a description shows its first sentence in a
//    small tooltip with a "!" button. The control's own title is lent to the tooltip while it
//    shows and given back after, so code that reads or sets titles keeps working.
//  * "!" opens a pop-up with the full description and, where there is one, a picture of what it
//    does (help/catalog.json: element id -> {img, caption, text}).
//  * Panels: their long explanatory notes are folded into one "!" on the panel's header (the
//    pop-up shows the notes of what is on screen). Only plain text notes fold: anything with an
//    id, data attributes, a role, a live region or a control in it stays, and a folded note whose
//    text changes later (a status written by the code) comes back by itself.
(function(){
  'use strict';
  const doc = document;
  let catalog = {}, bySelector = [];
  // entries keyed by element id, by 'tab:<name>', or by 'sel:<css selector>' for controls with no id
  fetch(new URL('help/catalog.json', doc.baseURI)).then(r => r.ok ? r.json() : {}).then(c => {
    catalog = c || {};
    bySelector = Object.keys(catalog).filter(k => k.startsWith('sel:')).map(k => [k.slice(4), catalog[k]])
      .filter(([sel]) => { try { doc.querySelector(sel); return true; } catch (_) { return false; } });
  }).catch(() => {});
  const entryOf = el => catalog[keyOf(el)] || (bySelector.find(([sel]) => el.matches(sel)) || [])[1] || null;

  // ------------------------------------------------------------------ the pop-up
  const sheet = doc.createElement('div');
  sheet.className = 'rta-help'; sheet.hidden = true;
  sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true'); sheet.setAttribute('aria-labelledby', 'rtaHelpTitle');
  sheet.innerHTML = '<div class="rta-help-card"><button type="button" class="rta-help-x" aria-label="Close help">×</button><h2 id="rtaHelpTitle"></h2><figure hidden><img alt=""><figcaption></figcaption></figure><div class="rta-help-body"></div></div>';
  let opener = null;
  const closeHelp = () => { sheet.hidden = true; if (opener && opener.isConnected) opener.focus({preventScroll: true}); opener = null; };
  sheet.addEventListener('click', e => { if (e.target === sheet || e.target.closest('.rta-help-x')) closeHelp(); });
  doc.addEventListener('keydown', e => { if (e.key === 'Escape' && !sheet.hidden) { e.stopPropagation(); closeHelp(); } }, true);
  const mount = () => { if (!sheet.isConnected) doc.body.append(sheet); };

  function showHelp(title, paragraphs, entry, from) {
    mount(); opener = from || doc.activeElement;
    sheet.querySelector('h2').textContent = title || 'Help';
    const fig = sheet.querySelector('figure'), img = fig.querySelector('img');
    if (entry && entry.img) {
      img.src = new URL('help/' + entry.img, doc.baseURI).href; img.alt = entry.caption || title || '';
      fig.querySelector('figcaption').textContent = entry.caption || ''; fig.hidden = false;
    } else fig.hidden = true;
    const body = sheet.querySelector('.rta-help-body'); body.replaceChildren();
    const key = t => Array.isArray(t) ? t.join('|') : t;
    const texts = [...(entry && entry.text ? [entry.text] : []), ...paragraphs].filter((t, i, a) => t && a.findIndex(x => key(x) === key(t)) === i);
    for (const t of texts.length ? texts : ['No further description.']) {
      const p = doc.createElement('p');
      if (Array.isArray(t)) { const b = doc.createElement('b'); b.textContent = t[0]; p.append(b, ' · ' + t[1]); } else p.textContent = t;
      body.append(p);
    }
    sheet.hidden = false;
    sheet.querySelector('.rta-help-x').focus({preventScroll: true});
  }

  // ------------------------------------------------------------------ tooltips
  const tip = doc.createElement('div');
  tip.className = 'rta-tip'; tip.setAttribute('role', 'tooltip'); tip.id = 'rtaTip';
  tip.innerHTML = '<span></span><button type="button" class="rta-bang" aria-label="More about this" tabindex="-1">!</button>';
  let target = null, lent = null, showTimer = 0, hideTimer = 0;
  const firstSentence = text => {
    const t = text.replace(/\s+/g, ' ').trim(), m = t.match(/^(.{12,}?[.!?:;])(\s|$)/);
    let s = m ? m[1] : t;
    if (s.endsWith(':') || s.endsWith(';')) s = s.slice(0, -1) + '.';
    if (s.length <= 170) return s;
    const cut = s.slice(0, 168), at = Math.max(cut.lastIndexOf(', '), cut.lastIndexOf('; '), cut.lastIndexOf(' ('));
    return (at > 60 ? cut.slice(0, at) : cut.replace(/\s+\S*$/, '')).replace(/[\s,;:(]+$/, '') + '…';
  };
  const nameOf = el => (el.getAttribute('aria-label') || el.textContent || el.value || el.id || '').replace(/\s+/g, ' ').trim().slice(0, 70)
    || (el.labels && el.labels[0] ? el.labels[0].textContent.trim() : '');
  const keyOf = el => el.id || (el.dataset && el.dataset.tab ? 'tab:' + el.dataset.tab : '');
  // why a button is off: the status its panel shows ('#id') or a fixed reason; only while nothing runs
  const WHY = {
    btnGenerate: '#genNote', btnGenJunctions: '#genNote', btnUpdate2d: '#genNote', btn3d: '#genNote',
    btnAccept: '#reviewNote', btnFlag: '#reviewNote', btnNext: '#reviewNote',
    btnPrime: '#primeNote', btnTrain: '#trainNote',
    btnScene3dUpdate: 'Build a scene first: Generate 3D scene.',
    btnExportWeb: 'Show a scene in the 3D view first.', btnPhoto: 'Show a scene in the 3D view first.',
    btnSaveImg: 'Show a scene in the 3D view first.', btnBake: 'Show a scene in the 3D view first.',
    btnPlaceDecals: 'Generate texture first, with at least one decal.',
    btnIslandsTex: 'Generate texture first: it finds the islands.',
  };
  const whyOff = el => {
    if (el && !el.disabled && el.dataset && el.dataset.rtaWhy) return el.dataset.rtaWhy;     // a main action not ready yet (polish.js)
    if (!el || !el.disabled || !WHY[el.id] || el.classList.contains('rta-busy') || doc.body.classList.contains('rta-working')) return '';
    const w = WHY[el.id];
    if (w[0] !== '#') return w;
    const n = doc.querySelector(w), t = n ? n.textContent.replace(/\s+/g, ' ').trim() : '';
    return t && t.length <= 160 ? t : '';
  };
  const helpOf = el => {
    const own = el.getAttribute('title') || (el === target ? lent : null) || '';
    const entry = entryOf(el);
    const text = own || (entry && entry.text) || '', why = whyOff(el);
    return text || why ? {text: text || why, entry, why} : null;
  };
  function giveBack() {
    if (target && lent != null && !target.hasAttribute('title')) target.setAttribute('title', lent);
    if (target) target.removeAttribute('aria-describedby');
    lent = null;
  }
  const hostForTip = el => {
    const dlg = el?.closest?.('dialog');
    if (dlg?.open) {
      try { if (dlg.matches(':modal')) return dlg; } catch { return dlg; }
    }
    return doc.body;
  };
  const supportsPopover = typeof tip.showPopover === 'function';
  if (supportsPopover) tip.setAttribute('popover', 'manual');
  const openTipLayer = el => {
    const host = hostForTip(el);
    if (tip.parentNode !== host) host.append(tip);
    if (supportsPopover) {
      try { if (!tip.matches(':popover-open')) tip.showPopover(); } catch { /* ignore */ }
    }
  };
  const closeTipLayer = () => {
    if (supportsPopover) {
      try { if (tip.matches(':popover-open')) tip.hidePopover(); } catch { /* ignore */ }
    }
    if (tip.parentNode && tip.parentNode !== doc.body) doc.body.append(tip);
  };
  function hideTip(now) {
    clearTimeout(showTimer); clearTimeout(hideTimer);
    const go = () => { tip.classList.remove('show'); tip.querySelector('.rta-bang').tabIndex = -1; closeTipLayer(); giveBack(); target = null; };
    if (now) go(); else hideTimer = setTimeout(go, 180);
  }
  function placeTip(el) {
    const r = el.getBoundingClientRect(), t = tip.getBoundingClientRect(), pad = 8;
    let x = r.left + r.width / 2 - t.width / 2, y = r.top - t.height - 8;
    if (y < pad) y = r.bottom + 8;
    // in a side column: beside the column, over the viewer, so it hides no neighbouring control
    const col = el.closest('.left,.right');
    if (col) {
      const c = col.getBoundingClientRect();
      y = r.top + r.height / 2 - t.height / 2;
      x = col.matches('.left') ? c.right + 10 : c.left - t.width - 10;
      if (x < pad || x + t.width > innerWidth - pad) { x = r.left + r.width / 2 - t.width / 2; y = r.top - t.height - 8; if (y < pad) y = r.bottom + 8; }
    }
    x = Math.max(pad, Math.min(innerWidth - t.width - pad, x));
    y = Math.max(pad, Math.min(innerHeight - t.height - pad, y));
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  }
  function showTip(el) {
    const h = helpOf(el); if (!h) return;
    if (target && target !== el) { tip.classList.remove('show'); giveBack(); }
    target = el;
    // the browser's own tooltip would show too: lend the title to ours while it shows
    if (el.hasAttribute('title')) { lent = el.getAttribute('title'); el.removeAttribute('title'); }
    openTipLayer(el);
    const line = tip.querySelector('span');
    line.textContent = h.why && h.text !== h.why ? firstSentence(h.text) : (h.why ? '' : firstSentence(h.text));
    if (h.why) { const w = doc.createElement('em'); w.className = 'rta-why'; w.textContent = h.why; line.prepend(w); }
    const more = h.text.replace(/\s+/g, ' ').trim().length > firstSentence(h.text).replace(/…$/, '').length + 2 || (h.entry && h.entry.img);
    tip.querySelector('.rta-bang').hidden = !more; tip.querySelector('.rta-bang').tabIndex = 0;
    el.setAttribute('aria-describedby', 'rtaTip');
    tip.style.left = '-9999px'; tip.style.top = '0px'; tip.classList.add('show');
    placeTip(el);
  }
  const helpTarget = n => n && n.closest && n.closest('button[title],input[title],select[title],label[title],a[title],[role="button"][title],.btn[title],.tab[title],[data-help-id]')
    || (n && n.closest && (() => { const b = n.closest('button,input,select'); return b && (entryOf(b) || whyOff(b)) ? b : null; })());
  // a control just pressed shows no tooltip until the pointer leaves it (a click is not a question)
  let quiet = null;
  doc.addEventListener('pointerover', e => {
    if (e.pointerType === 'touch' || tip.contains(e.target)) { clearTimeout(hideTimer); return; }
    const el = helpTarget(e.target);
    if (el && el === quiet) return;
    if (!el || el.closest('.rta-help')) { if (target && !tip.matches(':hover')) hideTip(); return; }
    if (el === target) { clearTimeout(hideTimer); return; }
    clearTimeout(showTimer); clearTimeout(hideTimer);
    showTimer = setTimeout(() => showTip(el), target ? 60 : 380);
  });
  doc.addEventListener('pointerout', e => {
    if (quiet && !(e.relatedTarget && quiet.contains(e.relatedTarget))) quiet = null;
    if (!target) { clearTimeout(showTimer); return; }
    const to = e.relatedTarget;
    if (to && (tip.contains(to) || target.contains(to))) return;
    hideTip();
  });
  tip.addEventListener('pointerleave', () => hideTip());
  doc.addEventListener('focusin', e => { const el = helpTarget(e.target); if (el && e.target.matches(':focus-visible')) { clearTimeout(showTimer); showTip(el); } });
  doc.addEventListener('focusout', e => { if (target && e.target === target && !tip.contains(e.relatedTarget)) hideTip(true); });
  doc.addEventListener('pointerdown', e => {
    if (tip.contains(e.target)) return;
    clearTimeout(showTimer); quiet = helpTarget(e.target) || null;
    if (target) hideTip(true);
  }, true);
  addEventListener('scroll', () => { if (target) hideTip(true); }, true);
  doc.addEventListener('keydown', e => {
    if (!target) return;
    if (e.key === 'Escape') hideTip(true);
    if ((e.key === 'F1' || (e.key === '?' && e.shiftKey)) && !e.target.matches('input[type=text],input[type=search],textarea,[contenteditable]')) { e.preventDefault(); tip.querySelector('.rta-bang').click(); }
  });
  tip.querySelector('.rta-bang').addEventListener('click', e => {
    e.preventDefault(); e.stopPropagation();
    const el = target; if (!el) return;
    const h = helpOf(el) || {text: '', entry: null};
    const parts = h.text.replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+(?=[A-Z0-9“"(])/);
    hideTip(true);
    showHelp(nameOf(el), [parts.join(' ')], h.entry, el);
  });

  // ------------------------------------------------------------------ folding panel notes
  const plain = n => !n.id && !n.getAttribute('role') && !n.hasAttribute('aria-live') && ![...n.attributes].some(a => a.name.startsWith('data-'))
    && !n.querySelector('input,select,textarea,button,a,canvas,svg,img,[id]') && (n.textContent || '').trim().length > 0;
  const watched = new WeakMap();
  const keepWatch = new MutationObserver(list => {
    for (const m of list) {
      const n = m.target.nodeType === 1 ? m.target.closest('.rta-folded') : m.target.parentElement && m.target.parentElement.closest('.rta-folded');
      if (n && watched.get(n) !== n.textContent) { n.classList.remove('rta-folded'); n.dataset.rtaKeep = '1'; refreshPanel(n.closest('.panel')); }
    }
  });
  function panelTitle(panel) {
    const h = panel.querySelector(':scope > .panel-h');
    if (!h) return 'About this panel';
    const c = h.cloneNode(true); c.querySelectorAll('small,button,.rta-bang').forEach(x => x.remove());
    return c.textContent.replace(/\s+/g, ' ').trim() || 'About this panel';
  }
  // what a folded note is about: the field, subheading or button just before it (or before its box)
  const clean = el => { const c = el.cloneNode(true); c.querySelectorAll('input,select,textarea,.mono,small,.rta-bang,[id$="Val"]').forEach(x => x.remove()); return c.textContent.replace(/\s+/g, ' ').trim(); };
  function subjectOf(note) {
    if (note.matches('.panel-h > small')) return '';
    // a note inside a titled box (the road marking guide, island materials) is about the box
    const box = note.closest('.rm-box,.isl-box');
    if (box) { const h = box.querySelector('.rm-h,.isl-h'); const t = h && (h.firstElementChild || h).firstChild?.textContent?.trim(); if (t) return t; }
    for (let el = note, up = 0; el && up < 3; el = el.parentElement, up++) {
      for (let p = el.previousElementSibling, i = 0; p && i < 3; p = p.previousElementSibling, i++) {
        if (p.classList.contains('rta-folded') || p.matches('input[type=hidden]')) continue;
        if (p.matches('.field')) { const l = p.querySelector('label'); const t = l ? clean(l) : ''; if (t) return t; }
        if (p.matches('.rta-subhead,.rta-sub-h,.isl-h,.web-export-section,.rm-h,.rta-list-h')) { const t = clean(p); if (t) return t; }
        if (p.matches('button.btn,a.btn')) { const t = clean(p); if (t && t.length < 40) return t; }
        if (p.matches('.btn-row,.rm-row,.lanes-bar')) { const f = p.querySelector('button'); const t = f ? clean(f) : ''; if (t && t.length < 40) return t; }
        if (p.matches('label')) { const t = clean(p); if (t && t.length < 40) return t; }
        if (p.matches('.panel-h,.panel-b')) break;
      }
      if (el.parentElement && el.parentElement.matches('.panel-b,.panel')) break;
    }
    return '';
  }
  function refreshPanel(panel) {
    if (!panel) return;
    const folded = [...panel.querySelectorAll('.rta-folded')];
    let bang = panel.querySelector(':scope > .panel-h > .rta-bang, :scope > .rta-bang.inline');
    if (!folded.length) { if (bang) bang.remove(); return; }
    if (bang) return;
    bang = doc.createElement('button'); bang.type = 'button'; bang.className = 'rta-bang'; bang.textContent = '!';
    bang.setAttribute('aria-label', 'About ' + panelTitle(panel));
    bang.addEventListener('click', e => {
      e.stopPropagation();
      // the notes of what is on screen now (a hidden section's notes are not about it)
      const shown = [...panel.querySelectorAll('.rta-folded')].filter(n => n.parentElement && n.parentElement.getClientRects().length)
        .map(n => { const t = n.textContent.replace(/\s+/g, ' ').trim(), s = subjectOf(n); return s ? [s, t] : t; });
      const subtitle = panel.querySelector(':scope > .panel-h small.rta-folded');
      showHelp(panelTitle(panel) + (subtitle ? ' · ' + subtitle.textContent.trim() : ''), shown, panel.id && catalog['panel:' + panel.id] || null, bang);
    });
    const h = panel.querySelector(':scope > .panel-h');
    if (h) {
      // beside the title: after its first piece of text
      const first = [...h.childNodes].find(n => !(n.nodeType === 1 && n.classList.contains('rta-bang')) && (n.textContent || '').trim());
      h.insertBefore(bang, first ? first.nextSibling : null);
    } else { bang.classList.add('inline'); panel.prepend(bang); }
  }
  function fold(root) {
    const panels = new Set();
    root.querySelectorAll('.panel .note, .panel .panel-h > small').forEach(n => {
      if (n.classList.contains('rta-folded') || n.dataset.rtaKeep || !plain(n) || n.closest('.rta-help,.rta-tip,dialog,label')) return;
      n.classList.add('rta-folded'); watched.set(n, n.textContent);
      keepWatch.observe(n, {childList: true, characterData: true, subtree: true});
      panels.add(n.closest('.panel'));
    });
    panels.forEach(refreshPanel);
  }
  let pending = 0;
  const later = () => { if (!pending) pending = requestAnimationFrame(() => { pending = 0; fold(doc); }); };
  const start = () => { fold(doc); new MutationObserver(later).observe(doc.body, {childList: true, subtree: true}); };
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start); else start();
  window.roadHelp = {show: showHelp, fold: () => fold(doc)};
})();
