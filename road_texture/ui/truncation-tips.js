// Text cut short (an ellipsis, or a note clamped to a few lines) shows all of itself in a tooltip
// after the pointer has rested on it for a second. Text that fits shows nothing, and nothing
// grows or moves on hover. One tooltip for the whole app; it uses the help tooltip's look.
(function () {
  'use strict';
  const doc = document, DELAY = 1000;
  let timer = 0, tip = null, shownFor = null, pending = null;

  // cut short: clamped to lines and taller than shown, or one line with an ellipsis and wider
  function cutShort(el) {
    const cs = getComputedStyle(el);
    const clamp = cs.webkitLineClamp && cs.webkitLineClamp !== 'none' && cs.webkitLineClamp !== '0';
    if (clamp) return el.scrollHeight > el.clientHeight + 1;
    if (cs.textOverflow === 'ellipsis') return el.scrollWidth > el.clientWidth + 1;
    return false;
  }
  // the cut-short element under the pointer: the target or a near ancestor (the pointer is often
  // on a span inside it). Controls keep their own help tooltips.
  function find(start) {
    for (let n = start, depth = 0; n && n.nodeType === 1 && n !== doc.body && depth < 4; n = n.parentElement, depth++) {
      if (n.matches('input,select,textarea,button,[contenteditable],.rta-tip,.rta-tip *')) return null;
      if (cutShort(n)) return n.hasAttribute('title') ? null : n;
    }
    return null;
  }
  function text(el) { return (el.innerText || el.textContent || '').replace(/\s+\n/g, '\n').replace(/[ \t]+/g, ' ').trim(); }

  function hostForTip(el) {
    const dlg = el?.closest?.('dialog');
    if (dlg?.open) {
      try { if (dlg.matches(':modal')) return dlg; } catch { return dlg; }
    }
    return doc.body;
  }

  function show(el) {
    const full = text(el); if (!full) return;
    if (!tip) {
      tip = doc.createElement('div'); tip.className = 'rta-tip rta-trunc'; tip.setAttribute('role', 'tooltip'); tip.id = 'rtaTruncTip';
      if (typeof tip.showPopover === 'function') tip.setAttribute('popover', 'manual');
    }
    const host = hostForTip(el);
    if (tip.parentNode !== host) host.append(tip);
    if (typeof tip.showPopover === 'function') {
      try { if (!tip.matches(':popover-open')) tip.showPopover(); } catch { /* ignore */ }
    }
    tip.textContent = full; shownFor = el;
    el.setAttribute('aria-describedby', tip.id);
    const r = el.getBoundingClientRect(), margin = 8;
    tip.style.left = '0px'; tip.style.top = '0px'; tip.classList.add('show');
    const w = tip.offsetWidth, h = tip.offsetHeight;
    let left = Math.min(Math.max(margin, r.left), innerWidth - w - margin);
    let top = r.bottom + 6; if (top + h > innerHeight - margin) top = Math.max(margin, r.top - h - 6);
    tip.style.left = left + 'px'; tip.style.top = top + 'px';
  }
  function hide() {
    clearTimeout(timer); timer = 0; pending = null;
    if (shownFor) { if (shownFor.getAttribute('aria-describedby') === 'rtaTruncTip') shownFor.removeAttribute('aria-describedby'); shownFor = null; }
    if (tip) {
      tip.classList.remove('show');
      if (typeof tip.hidePopover === 'function') {
        try { if (tip.matches(':popover-open')) tip.hidePopover(); } catch { /* ignore */ }
      }
      if (tip.parentNode && tip.parentNode !== doc.body) doc.body.append(tip);
    }
  }

  doc.addEventListener('pointerover', e => {
    if (e.pointerType === 'touch') return;
    const el = find(e.target);
    if (el === shownFor || el === pending) return;
    hide();
    if (!el) return;
    pending = el;
    timer = setTimeout(() => { if (pending === el && el.isConnected && el.matches(':hover') && cutShort(el)) show(el); }, DELAY);
  }, true);
  doc.addEventListener('pointerout', e => {
    const to = e.relatedTarget;
    const el = shownFor || pending;
    if (el && (!to || !el.contains(to))) hide();
  }, true);
  for (const type of ['pointerdown', 'wheel', 'keydown']) doc.addEventListener(type, hide, true);
  // only a scroll that moves the hovered text cancels it (the console scrolling on its own does not)
  addEventListener('scroll', e => { const el = shownFor || pending; if (el && (e.target === doc || e.target === doc.documentElement || (e.target.contains && e.target.contains(el)))) hide(); }, true);
  addEventListener('blur', hide);

  window.roadTruncationTips = {cutShort, find};
})();
