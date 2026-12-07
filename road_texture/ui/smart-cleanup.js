// Smart cleanup: the header button frees the disk space the workspace no longer needs
// (app/cleanup.py says what that is and what is never touched). It also runs on its own when the
// page reloads or closes; the server runs it at most every ten minutes and a minute after start.
(function () {
  'use strict';
  const doc = document;
  const size = b => b >= 1073741824 ? (b / 1073741824).toFixed(1) + ' GB' : b >= 1048576 ? Math.round(b / 1048576) + ' MB' : b > 0 ? Math.max(1, Math.round(b / 1024)) + ' KB' : '0 KB';
  const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));

  function mount() {
    const engine = doc.querySelector('.topbar .engine');
    if (!engine || doc.getElementById('cleanupBtn')) return;
    const wrap = doc.createElement('div'); wrap.className = 'rta-clean';
    wrap.innerHTML = `<button type="button" id="cleanupBtn" class="rta-clean-btn" aria-haspopup="dialog" aria-expanded="false"
        title="Frees disk space: old versions of imported scenes, leftovers of finished imports, unfinished uploads, objects of removed scenes, deleted scenes, deleted objects (session trash) and old generated road models. Saved scenes, library objects, buildings, HTML projects and Memory are never touched.">
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M10.5 1.5 14.5 5.5M12.5 3.5 8 8M8 8l-1.5-1.5L2 11c-.6.6-.6 1.4 0 2l1 1c.6.6 1.4.6 2 0l4.5-4.5Z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
        <span>Clean up</span></button>`;
    engine.after(wrap);
    // the result card lives on the page itself: the top bar is its own layer, below the panels
    const pop = doc.createElement('div'); pop.className = 'rta-clean-pop'; pop.id = 'cleanupResult';
    pop.setAttribute('role', 'status'); pop.setAttribute('aria-live', 'polite'); pop.hidden = true; doc.body.append(pop);
    const btn = wrap.querySelector('button'); btn.setAttribute('aria-controls', pop.id);
    let hideTimer = 0;
    const close = () => { pop.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
    const open = html => {
      clearTimeout(hideTimer); pop.innerHTML = html; pop.hidden = false; btn.setAttribute('aria-expanded', 'true');
      const r = btn.getBoundingClientRect(); pop.style.top = (r.bottom + 8) + 'px'; pop.style.right = Math.max(8, innerWidth - r.right) + 'px';
    };

    btn.addEventListener('click', async () => {
      if (btn.getAttribute('aria-busy') === 'true') return;
      btn.setAttribute('aria-busy', 'true'); btn.disabled = true;
      open('<b>Cleaning up…</b><span class="rta-clean-sub">Looking for files the workspace no longer needs.</span>');
      try {
        const res = await fetch('/api/cleanup', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({mode: 'manual'})});
        const out = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(out.detail || 'The server could not clean up.');
        if (out.busy) open('<b>Already cleaning up</b><span class="rta-clean-sub">A cleanup is running. Try again in a moment.</span>');
        else {
          const rows = Object.values(out.categories || {});
          open(rows.length
            ? `<b>Freed ${size(out.bytes)}</b><ul>${rows.map(r => `<li><span>${esc(r.label)}</span><em>${size(r.bytes)}</em></li>`).join('')}</ul>${out.errors?.length ? `<span class="rta-clean-sub">${out.errors.length} file(s) were in use and stay for now.</span>` : ''}`
            : '<b>Nothing to clean up</b><span class="rta-clean-sub">The workspace holds only files in use.</span>');
          window.dispatchEvent(new CustomEvent('rta-cleanup-done', {detail: out}));
        }
      } catch (error) {
        open(`<b>Cleanup failed</b><span class="rta-clean-sub">${esc(error.message || error)}</span>`);
      } finally {
        btn.removeAttribute('aria-busy'); btn.disabled = false;
        hideTimer = setTimeout(close, 9000);
      }
    });
    doc.addEventListener('pointerdown', e => { if (!pop.hidden && !wrap.contains(e.target) && !pop.contains(e.target)) close(); }, true);
    doc.addEventListener('keydown', e => { if (e.key === 'Escape' && !pop.hidden) close(); });
  }

  // reload or close: ask the server for a background cleanup (it answers at once and throttles)
  addEventListener('pagehide', () => {
    try { navigator.sendBeacon?.('/api/cleanup', JSON.stringify({mode: 'auto'})); } catch (_) {}
  });

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', mount); else mount();
  window.roadSmartCleanup = {size};
})();
