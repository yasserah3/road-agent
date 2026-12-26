// Popup modal for "Import objects…" in the 3D tab:
// Lets the user choose between "Import from PC" (GLB/OBJ/FBX) or "Import from System"
// (displays all saved objects in the Global System Object Library with thumbnails, materials,
// coordinates, collider & simulation badges, and imports them directly into the 3D scene).

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function ensureModalStyles() {
  if (document.getElementById('rtaSysObjModalCss')) return;
  const st = document.createElement('style');
  st.id = 'rtaSysObjModalCss';
  st.textContent = `
    .sysobj-backdrop{position:fixed;inset:0;z-index:10050;background:rgba(6,10,16,.72);backdrop-filter:blur(5px);display:flex;align-items:center;justify-content:center;padding:18px}
    .sysobj-modal{width:min(760px,94vw);max-height:86vh;background:#121922;border:1px solid #2b3b4e;border-radius:12px;box-shadow:0 24px 64px rgba(0,0,0,.6);display:flex;flex-direction:column;overflow:hidden;color:#e8f1fa}
    .sysobj-head{display:flex;align-items:center;justify-content:space-between;padding:12px 16px;background:#16202b;border-bottom:1px solid #243344}
    .sysobj-head h3{margin:0;font-size:14.5px;font-weight:650}
    .sysobj-x{background:transparent;border:1px solid #2d3e52;color:#b8cbe0;border-radius:6px;width:28px;height:28px;cursor:pointer;font-size:16px}
    .sysobj-x:hover{background:#243344;color:#fff}
    .sysobj-body{padding:16px;overflow-y:auto;flex:1}
    .sysobj-choice-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}
    .sysobj-choice{display:flex;flex-direction:column;align-items:flex-start;gap:8px;padding:18px;border-radius:10px;border:1px solid #2a3a4d;background:#17212d;color:#e8f1fa;cursor:pointer;text-align:left;transition:all .15s}
    .sysobj-choice:hover{border-color:#3b82f6;background:#1c2a3a;transform:translateY(-2px)}
    .sysobj-choice-ico{font-size:28px}
    .sysobj-choice-t{font-size:14.5px;font-weight:650}
    .sysobj-choice-d{font-size:12px;color:#8fa8c2;line-height:1.4}
    .sysobj-toolbar{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:12px}
    .sysobj-search{flex:1;padding:7px 10px;border-radius:7px;border:1px solid #2b3b4e;background:#0d131a;color:#fff;font-size:12.5px}
    .sysobj-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(205px,1fr));gap:10px}
    .sysobj-card{border:1px solid #253445;border-radius:9px;background:#161f2a;overflow:hidden;display:flex;flex-direction:column}
    .sysobj-card:hover{border-color:#3b82f6}
    .sysobj-thumb{height:112px;background:#0b1118;display:flex;align-items:center;justify-content:center;overflow:hidden;position:relative}
    .sysobj-thumb img{width:100%;height:100%;object-fit:cover}
    .sysobj-meta{padding:9px 10px;display:flex;flex-direction:column;gap:5px;flex:1}
    .sysobj-name{font-weight:650;font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .sysobj-tags{display:flex;flex-wrap:wrap;gap:4px}
    .sysobj-tag{font-size:10px;padding:2px 6px;border-radius:99px;background:#1e3a5f;color:#93c5fd;font-weight:600}
    .sysobj-tag.sim{background:#14532d;color:#86efac}
    .sysobj-card-act{display:flex;gap:5px;margin-top:auto;padding-top:4px}
    .sysobj-btn{padding:5px 9px;border-radius:6px;border:1px solid #2d3e52;background:#1c2836;color:#e6f0fa;font-size:11.5px;cursor:pointer;font-weight:500}
    .sysobj-btn.primary{background:#2563eb;border-color:#3b82f6;color:#fff;flex:1}
    .sysobj-btn.primary:hover{background:#1d4ed8}
    .sysobj-btn.danger{background:#7f1d1d;border-color:#ef4444;color:#fee2e2}
  `;
  document.head.appendChild(st);
}

export function openImportSourceModal({ onImportPC, onImportSystemObject }) {
  ensureModalStyles();
  document.querySelector('.sysobj-backdrop')?.remove();

  const backdrop = document.createElement('div');
  backdrop.className = 'sysobj-backdrop';
  backdrop.innerHTML = `
    <div class="sysobj-modal" role="dialog" aria-modal="true" aria-label="Import Object">
      <div class="sysobj-head">
        <h3 id="sysobjModalTitle">Import Object</h3>
        <button type="button" class="sysobj-x" id="sysobjClose" aria-label="Close">×</button>
      </div>
      <div class="sysobj-body" id="sysobjBody"></div>
    </div>
  `;
  document.body.appendChild(backdrop);

  const close = () => backdrop.remove();
  backdrop.querySelector('#sysobjClose').onclick = close;
  backdrop.addEventListener('click', e => { if (e.target === backdrop) close(); });

  const body = backdrop.querySelector('#sysobjBody');
  const title = backdrop.querySelector('#sysobjModalTitle');

  function showChoice() {
    title.textContent = 'Import Object into 3D Scene';
    body.innerHTML = `
      <div class="sysobj-choice-grid">
        <button type="button" class="sysobj-choice" id="sysobjPickPC">
          <div class="sysobj-choice-ico">💻</div>
          <div class="sysobj-choice-t">Import from PC</div>
          <div class="sysobj-choice-d">Upload a 3D model file (.GLB, .GLTF, .OBJ, .FBX) directly from your computer into the scene.</div>
        </button>
        <button type="button" class="sysobj-choice" id="sysobjPickSystem">
          <div class="sysobj-choice-ico">🏛</div>
          <div class="sysobj-choice-t">Import from System</div>
          <div class="sysobj-choice-d">Browse the Global System Library — all saved objects with their textures, materials, coordinates, colliders &amp; VFX simulations.</div>
        </button>
      </div>
    `;
    body.querySelector('#sysobjPickPC').onclick = () => {
      close();
      onImportPC?.();
    };
    body.querySelector('#sysobjPickSystem').onclick = () => showSystemLibrary();
  }

  async function showSystemLibrary() {
    title.textContent = 'System Object Library (Global)';
    body.innerHTML = `<div style="padding:20px;text-align:center;color:#8fa8c2">Loading saved System Objects…</div>`;
    let items = [];
    try {
      const res = await fetch('/api/system-objects');
      const data = await res.json();
      items = Array.isArray(data?.objects) ? data.objects : [];
    } catch (e) {
      body.innerHTML = `<div style="padding:18px;color:#fca5a5">Failed to load System Objects: ${esc(e.message)}</div>`;
      return;
    }

    const renderList = (query = '') => {
      const q = query.trim().toLowerCase();
      const filtered = q ? items.filter(it => (it.name + ' ' + it.category + ' ' + it.simSummary).toLowerCase().includes(q)) : items;
      const gridHtml = filtered.length
        ? `<div class="sysobj-grid">${filtered.map(it => `
            <div class="sysobj-card" data-sid="${esc(it.id)}">
              <div class="sysobj-thumb">
                ${it.thumb ? `<img src="${esc(it.thumb)}" alt="${esc(it.name)}">` : `<span style="font-size:32px;opacity:.55">${it.hasSimulation ? '✨' : '📦'}</span>`}
              </div>
              <div class="sysobj-meta">
                <div class="sysobj-name" title="${esc(it.name)}">${esc(it.name)}</div>
                <div class="sysobj-tags">
                  <span class="sysobj-tag">${esc(it.category || 'Object')}</span>
                  ${it.hasSimulation ? `<span class="sysobj-tag sim">✨ ${esc(it.simType || 'Simulated')}</span>` : ''}
                  ${it.materialsCount ? `<span class="sysobj-tag">${it.materialsCount} mat</span>` : ''}
                  ${it.hasCollider ? `<span class="sysobj-tag">🛡️ Collider</span>` : ''}
                </div>
                ${it.simSummary ? `<div style="font-size:10.5px;color:#8aa4be;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(it.simSummary)}</div>` : ''}
                <div class="sysobj-card-act">
                  <button type="button" class="sysobj-btn primary" data-import-sid="${esc(it.id)}">Import to 3D</button>
                  <button type="button" class="sysobj-btn danger" data-del-sid="${esc(it.id)}" title="Delete from System Library">🗑</button>
                </div>
              </div>
            </div>`).join('')}</div>`
        : `<div style="padding:28px;text-align:center;color:#7e96ae;border:1px dashed #263547;border-radius:8px">No saved System Objects yet.<br><small>Use "Save to System" in the Simulations &amp; VFX tab or inside any Object Editor.</small></div>`;

      const container = body.querySelector('#sysobjListHost');
      if (container) container.innerHTML = gridHtml;

      body.querySelectorAll('[data-import-sid]').forEach(btn => {
        btn.onclick = async () => {
          btn.disabled = true;
          btn.textContent = 'Importing…';
          try {
            const full = await (await fetch(`/api/system-objects/${encodeURIComponent(btn.dataset.importSid)}`)).json();
            close();
            await onImportSystemObject?.(full);
          } catch (err) {
            btn.disabled = false;
            btn.textContent = 'Import to 3D';
            alert('Import failed: ' + err.message);
          }
        };
      });
      body.querySelectorAll('[data-del-sid]').forEach(btn => {
        btn.onclick = async () => {
          const sid = btn.dataset.delSid;
          await fetch(`/api/system-objects/${encodeURIComponent(sid)}`, { method: 'DELETE' });
          items = items.filter(x => x.id !== sid);
          renderList(body.querySelector('#sysobjSearch')?.value || '');
        };
      });
    };

    body.innerHTML = `
      <div class="sysobj-toolbar">
        <button type="button" class="sysobj-btn" id="sysobjBack">← Back</button>
        <input type="search" class="sysobj-search" id="sysobjSearch" placeholder="Search saved system objects…">
        <span style="font-size:11.5px;color:#8fa8c2">${items.length} saved</span>
      </div>
      <div id="sysobjListHost"></div>
    `;
    body.querySelector('#sysobjBack').onclick = showChoice;
    body.querySelector('#sysobjSearch').oninput = e => renderList(e.target.value);
    renderList('');
  }

  showChoice();
}
