// Unreal-style Project Levels panel for the 3D tab:
// - Main level (created with the project, cannot be deleted) + instanced sub-levels
// - Create level dialog prompting which objects/foliage to instance from the current level
// - Level settings dialog (name, disable Physical times of day & HDRIs, level statistics)

const ALL_TIMES = [
  ['dawn', 'Dawn'],
  ['golden', 'Golden hour'],
  ['day', 'Day'],
  ['night', 'Night'],
];

const TYPE_LABELS = {
  building: 'Building',
  layout: 'Layout',
  foliage: 'Foliage',
  asset: 'Assets',
  street: 'Layout',
};

const normRole = r => (r === 'street' ? 'layout' : TYPE_LABELS[r] ? r : 'asset');
const fmtNum = n => Number(n || 0).toLocaleString('en-US');

export function createProjectLevelsPanel({
  insertAfter,
  request,
  getScene,
  getSkies,
  onDocUpdated,
  onLevelRules,
  onStatus = () => {},
}) {
  const style = document.createElement('style');
  style.textContent = `
    #projectLevelsPanel .lvl-list{display:flex;flex-direction:column;gap:5px;margin:8px 0}
    #projectLevelsPanel .lvl-row{display:flex;align-items:center;gap:6px;padding:6px 8px;border:1px solid var(--line,#364656);border-radius:6px;background:var(--field,#15202b);cursor:pointer;font-size:12px}
    #projectLevelsPanel .lvl-row:hover{border-color:#6487a8}
    #projectLevelsPanel .lvl-row.active{border-color:#5bb8f5;background:#163248}
    #projectLevelsPanel .lvl-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}
    #projectLevelsPanel .lvl-badge{font-size:10px;padding:1px 6px;border-radius:999px;background:#2a4860;color:#cbe9ff;flex:none}
    #projectLevelsPanel .lvl-cnt{font-size:11px;color:var(--faint,#9cb0c2);flex:none}
    #projectLevelsPanel .lvl-gear{width:26px;height:26px;padding:0;display:inline-flex;align-items:center;justify-content:center;flex:none;border-radius:5px;border:1px solid var(--line,#455a6e);background:transparent;color:inherit;cursor:pointer;font-size:13px}
    #projectLevelsPanel .lvl-gear:hover{background:#294156;border-color:#75c9ff}
    dialog.rta-level-dlg{width:540px;max-width:94vw;max-height:86vh;overflow:auto;background:#1e2934;color:#e7f0f6;border:1px solid #5c7a93;border-radius:12px;padding:18px;box-sizing:border-box}
    dialog.rta-level-dlg::backdrop{background:#000a}
    dialog.rta-level-dlg h2{margin:0 0 8px;font-size:17px}
    dialog.rta-level-dlg h3{margin:14px 0 6px;font-size:13px;color:#b8d4e8}
    dialog.rta-level-dlg label.lvl-field{display:block;font-size:12px;margin:8px 0}
    dialog.rta-level-dlg input[type=text]{display:block;width:100%;box-sizing:border-box;margin-top:4px;padding:7px 9px;background:#121c26;color:#fff;border:1px solid #4e6980;border-radius:6px;font:inherit}
    dialog.rta-level-dlg .lvl-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:10px 0}
    dialog.rta-level-dlg .lvl-stat{background:#14202c;border:1px solid #354b5e;border-radius:8px;padding:8px 10px}
    dialog.rta-level-dlg .lvl-stat small{display:block;font-size:11px;color:#9bb6ca}
    dialog.rta-level-dlg .lvl-stat b{font-size:14px;color:#fff}
    dialog.rta-level-dlg .lvl-checks{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:6px 0}
    dialog.rta-level-dlg .lvl-check{display:flex;align-items:center;gap:7px;padding:6px 8px;background:#14202c;border:1px solid #354b5e;border-radius:6px;font-size:12px;cursor:pointer}
    dialog.rta-level-dlg .lvl-pick-list{max-height:240px;overflow:auto;border:1px solid #354b5e;border-radius:6px;padding:6px;background:#131d27;display:flex;flex-direction:column;gap:4px}
    dialog.rta-level-dlg .lvl-pick-group{font-size:11px;font-weight:700;color:#8cc8f0;margin-top:6px;padding-bottom:2px;border-bottom:1px solid #2b3f52}
    dialog.rta-level-dlg .lvl-pick-item{display:flex;align-items:center;gap:7px;font-size:12px;padding:2px 4px;cursor:pointer}
    dialog.rta-level-dlg .lvl-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:16px;flex-wrap:wrap}
  `;
  document.head.append(style);

  const panel = document.createElement('section');
  panel.className = 'panel';
  panel.id = 'projectLevelsPanel';
  panel.hidden = true;
  panel.innerHTML = `
    <div class="panel-h">Project levels <small>instanced</small></div>
    <div class="panel-b">
      <div class="lvl-list" data-list></div>
      <div class="btn-row">
        <button type="button" class="btn secondary" data-create>+ Create level…</button>
      </div>
      <p class="note" data-note>Main is always the master level. Sub-levels hold lightweight instances that inherit edits from Main unless overridden.</p>
    </div>
  `;
  if (insertAfter && insertAfter.parentElement) insertAfter.after(panel);
  else document.querySelector('#pane-view3d .left')?.prepend(panel);

  const post = (url, data) =>
    request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });

  let busy = false;
  const setNote = text => { const el = panel.querySelector('[data-note]'); if (el && text) el.textContent = text; };
  const setBusy = v => {
    busy = !!v;
    panel.querySelectorAll('button').forEach(b => { b.disabled = busy; });
  };

  async function activateLevel(lvId) {
    const scene = getScene();
    if (!scene?.id || busy) return;
    if (scene.active_level === lvId) {
      await onDocUpdated(scene);
      return;
    }
    setBusy(true);
    setNote('Switching level…');
    try {
      const next = await post(`/api/imported-scenes/${scene.id}/levels/${lvId}/activate`, {});
      await onDocUpdated(next);
      const lvName = next.levels?.find(x => x.id === next.active_level)?.name || lvId;
      setNote(`Active level: ${lvName}.`);
      onStatus(`Switched to level “${lvName}”.`);
    } catch (e) {
      setNote(`Could not switch level: ${e.message}`);
      onStatus(e.message);
    } finally {
      setBusy(false);
    }
  }

  function openCreateDialog() {
    const scene = getScene();
    if (!scene?.id || busy) return;
    const dlg = document.createElement('dialog');
    dlg.className = 'rta-level-dlg';
    dlg.innerHTML = `
      <h2>Create new level</h2>
      <p class="note">Choose which objects and foliage from the current level to bring into this new level as <b>lightweight instances</b> (shared geometry, no extra file size).</p>
      <label class="lvl-field">Level name<input type="text" data-name maxlength="80" value="Level ${(scene.levels?.length || 1)}"></label>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px">
        <h3 style="margin:0">Objects to instance from current level</h3>
        <span style="display:flex;gap:6px">
          <button type="button" class="btn secondary" data-all style="padding:3px 8px;font-size:11px">Select all</button>
          <button type="button" class="btn secondary" data-none style="padding:3px 8px;font-size:11px">None</button>
        </span>
      </div>
      <div class="lvl-pick-list" data-picks></div>
      <div class="lvl-actions">
        <button type="button" class="btn secondary" data-cancel>Cancel</button>
        <button type="button" class="btn" data-go>Create level</button>
      </div>
    `;
    const picks = dlg.querySelector('[data-picks]');
    const byRole = { building: [], layout: [], foliage: [], asset: [] };
    for (const l of scene.layers || []) byRole[normRole(l.role)].push({ kind: 'layer', id: l.id, name: l.name, group: l.object_group || '' });
    for (const f of scene.foliage || []) byRole.foliage.push({ kind: 'foliage', id: f.id, name: `${f.name} (${fmtNum(f.count)} copies)`, group: f.object_group || '' });

    for (const roleKey of ['building', 'layout', 'foliage', 'asset']) {
      const list = byRole[roleKey];
      if (!list.length) continue;
      const hdr = document.createElement('div');
      hdr.className = 'lvl-pick-group';
      hdr.textContent = `${TYPE_LABELS[roleKey]} (${list.length})`;
      picks.append(hdr);
      for (const item of list) {
        const lbl = document.createElement('label');
        lbl.className = 'lvl-pick-item';
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = true;
        cb.dataset.kind = item.kind;
        cb.value = item.id;
        lbl.append(cb, document.createTextNode(item.name));
        picks.append(lbl);
      }
    }
    if (!picks.childElementCount) {
      picks.innerHTML = '<p class="note" style="margin:6px">No objects in the current level yet.</p>';
    }

    const close = () => { dlg.close(); dlg.remove(); };
    dlg.querySelector('[data-all]').onclick = () => picks.querySelectorAll('input[type=checkbox]').forEach(c => { c.checked = true; });
    dlg.querySelector('[data-none]').onclick = () => picks.querySelectorAll('input[type=checkbox]').forEach(c => { c.checked = false; });
    dlg.querySelector('[data-cancel]').onclick = close;
    dlg.addEventListener('cancel', e => { e.preventDefault(); close(); });
    dlg.querySelector('[data-go]').onclick = async () => {
      const name = dlg.querySelector('[data-name]').value.trim() || `Level ${scene.levels?.length || 1}`;
      const source_layer_ids = [...picks.querySelectorAll('input[data-kind="layer"]:checked')].map(c => c.value);
      const source_foliage_ids = [...picks.querySelectorAll('input[data-kind="foliage"]:checked')].map(c => c.value);
      close();
      setBusy(true);
      try {
        const next = await post(`/api/imported-scenes/${scene.id}/levels`, {
          revision: scene.revision,
          name,
          source_layer_ids,
          source_foliage_ids,
        });
        await onDocUpdated(next);
        onStatus(`Created level “${name}” with ${source_layer_ids.length} instanced objects and ${source_foliage_ids.length} foliage groups.`);
      } catch (e) {
        onStatus(e.message);
      } finally {
        setBusy(false);
      }
    };
    document.body.append(dlg);
    dlg.showModal();
  }

  function openSettingsDialog(lv) {
    const scene = getScene();
    if (!scene?.id || busy) return;
    const skies = (getSkies?.() || []).filter(s => s && s.id && s.id !== 'physical');
    const allowedTimes = new Set(lv.lighting?.times || ALL_TIMES.map(t => t[0]));
    const allowedHdris = lv.lighting?.hdris === null || lv.lighting?.hdris === undefined
      ? null
      : new Set(lv.lighting.hdris);
    const stats = lv.stats || { size_mb: 0, triangles: 0, counts: { building: 0, layout: 0, foliage: 0, asset: 0, total: 0 } };
    const c = stats.counts || {};

    const dlg = document.createElement('dialog');
    dlg.className = 'rta-level-dlg';
    dlg.innerHTML = `
      <h2>Level settings${lv.is_main ? ' · Main' : ''}</h2>
      <label class="lvl-field">Level name<input type="text" data-name maxlength="80"></label>
      <h3>Level statistics</h3>
      <div class="lvl-stats">
        <div class="lvl-stat"><small>Size (shared)</small><b>${(stats.size_mb ?? 0).toFixed(2)} MB</b></div>
        <div class="lvl-stat"><small>Polygons</small><b>${fmtNum(stats.triangles)}</b></div>
        <div class="lvl-stat"><small>Total objects</small><b>${fmtNum(c.total)}</b></div>
        <div class="lvl-stat"><small>Building</small><b>${fmtNum(c.building)}</b></div>
        <div class="lvl-stat"><small>Foliage</small><b>${fmtNum(c.foliage)}</b></div>
        <div class="lvl-stat"><small>Layout / Assets</small><b>${fmtNum(c.layout)} / ${fmtNum(c.asset)}</b></div>
      </div>
      <h3>Physical light · Time of day (uncheck to disable for this level)</h3>
      <div class="lvl-checks" data-times></div>
      <h3>HDRIs (uncheck to disable and exclude from this level &amp; export)</h3>
      <div class="lvl-checks" data-hdris></div>
      <p class="note" data-err style="color:#ffb4a2" hidden></p>
      <div class="lvl-actions">
        ${lv.is_main ? '' : '<button type="button" class="btn secondary" data-delete style="margin-right:auto;color:#ffb4a2">Delete level</button>'}
        <button type="button" class="btn secondary" data-cancel>Cancel</button>
        <button type="button" class="btn" data-save>Save settings</button>
      </div>
    `;
    dlg.querySelector('[data-name]').value = lv.name || 'Level';

    const timesBox = dlg.querySelector('[data-times]');
    for (const [id, label] of ALL_TIMES) {
      const lbl = document.createElement('label');
      lbl.className = 'lvl-check';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.value = id;
      cb.checked = allowedTimes.has(id);
      lbl.append(cb, document.createTextNode(label));
      timesBox.append(lbl);
    }

    const hdrisBox = dlg.querySelector('[data-hdris]');
    if (!skies.length) {
      hdrisBox.innerHTML = '<p class="note" style="grid-column:1/-1;margin:2px 0">No HDRIs in workspace.</p>';
    } else {
      for (const s of skies) {
        const lbl = document.createElement('label');
        lbl.className = 'lvl-check';
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.value = s.id;
        cb.checked = allowedHdris === null ? true : allowedHdris.has(s.id);
        lbl.append(cb, document.createTextNode(s.name || s.id));
        hdrisBox.append(lbl);
      }
    }

    const close = () => { dlg.close(); dlg.remove(); };
    dlg.querySelector('[data-cancel]').onclick = close;
    dlg.addEventListener('cancel', e => { e.preventDefault(); close(); });

    const delBtn = dlg.querySelector('[data-delete]');
    if (delBtn) {
      delBtn.onclick = async () => {
        close();
        setBusy(true);
        try {
          const next = await post(`/api/imported-scenes/${scene.id}/levels/${lv.id}/delete`, { revision: scene.revision });
          await onDocUpdated(next);
          onStatus(`Deleted level “${lv.name}”.`);
        } catch (e) {
          onStatus(e.message);
        } finally {
          setBusy(false);
        }
      };
    }

    dlg.querySelector('[data-save]').onclick = async () => {
      const name = dlg.querySelector('[data-name]').value.trim() || lv.name;
      const times = [...timesBox.querySelectorAll('input:checked')].map(c => c.value);
      const checkedHdris = [...hdrisBox.querySelectorAll('input:checked')].map(c => c.value);
      const hdris = skies.length ? checkedHdris : null;
      if (!times.length && (!hdris || !hdris.length)) {
        const err = dlg.querySelector('[data-err]');
        err.textContent = 'Keep at least one Time of day or one HDRI enabled for this level.';
        err.hidden = false;
        return;
      }
      close();
      setBusy(true);
      try {
        const next = await post(`/api/imported-scenes/${scene.id}/levels/${lv.id}/settings`, {
          revision: scene.revision,
          name,
          lighting: { times, hdris },
        });
        await onDocUpdated(next);
        onStatus(`Saved settings for level “${name}”.`);
      } catch (e) {
        onStatus(e.message);
      } finally {
        setBusy(false);
      }
    };

    document.body.append(dlg);
    dlg.showModal();
  }

  panel.querySelector('[data-create]').onclick = openCreateDialog;

  function render() {
    const scene = getScene();
    const list = panel.querySelector('[data-list]');
    if (!scene?.id || !Array.isArray(scene.levels) || !scene.levels.length) {
      panel.hidden = true;
      list.replaceChildren();
      onLevelRules?.(null);
      return;
    }
    panel.hidden = false;
    const activeId = scene.active_level || 'main';
    list.replaceChildren(...scene.levels.map(lv => {
      const row = document.createElement('div');
      row.className = 'lvl-row' + (lv.id === activeId ? ' active' : '');
      row.onclick = () => activateLevel(lv.id);
      const nm = document.createElement('span');
      nm.className = 'lvl-name';
      nm.textContent = lv.name || 'Level';
      nm.title = lv.name || 'Level';
      const cnt = document.createElement('span');
      cnt.className = 'lvl-cnt';
      cnt.textContent = `${lv.stats?.counts?.total ?? 0} obj`;
      const gear = document.createElement('button');
      gear.type = 'button';
      gear.className = 'lvl-gear';
      gear.textContent = '⚙';
      gear.title = 'Level settings, lighting & statistics';
      gear.setAttribute('aria-label', `Settings for ${lv.name}`);
      gear.onclick = e => { e.stopPropagation(); openSettingsDialog(lv); };
      if (lv.is_main) {
        const badge = document.createElement('span');
        badge.className = 'lvl-badge';
        badge.textContent = 'Main';
        row.append(nm, badge, cnt, gear);
      } else {
        row.append(nm, cnt, gear);
      }
      return row;
    }));
    const activeLv = scene.levels.find(lv => lv.id === activeId) || scene.levels[0];
    onLevelRules?.(activeLv?.lighting || null);
  }

  return { render, setBusy };
}
