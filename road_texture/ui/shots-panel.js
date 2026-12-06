// The 3D tab's Views section: camera views saved by name (where the camera stands, what it looks
// at, its lens), flown to with one click, exported with the scene (the HTML's Views button) and
// joined into a fly-through video. Kept per scene in this browser.

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const round = v => Math.round(v * 1000) / 1000;

export function cleanShots(list) {
  return (Array.isArray(list) ? list : []).filter(s => s && Array.isArray(s.position) && s.position.length === 3 && s.position.every(Number.isFinite)
    && Array.isArray(s.target) && s.target.length === 3 && s.target.every(Number.isFinite))
    .slice(0, 60).map((s, i) => ({name: String(s.name || 'View ' + (i + 1)).slice(0, 60), position: s.position.map(round), target: s.target.map(round),
      fov: Number.isFinite(s.fov) ? Math.min(120, Math.max(5, s.fov)) : 45}));
}

// api: {camera(), target(), sceneKey(), fly(shot), video({seconds}), stopVideo(), busy()}
export function setupShotsPanel({after, host, mirrorHost = null, api}) {
  if (!after && !host) return null;
  const panel = document.createElement('section'); panel.className = 'panel'; panel.id = 'shotsPanel';
  panel.innerHTML = `<div class="panel-h">Views <small>saved camera views</small></div><div class="panel-b">
    <ol class="sh-list" aria-label="Saved views"></ol>
    <button type="button" class="btn secondary" id="btnShotAdd" title="Save where the camera is now and what it looks at, by name. Views go out with the HTML export: visitors jump between them with its Views button">Save this view</button>
    <div class="field" style="margin-top:10px"><label for="shotSeconds">Seconds per view</label><select id="shotSeconds" class="select-full" title="How long the camera takes from one view to the next in the video (a longer way takes a little more)"><option value="3">3 s</option><option value="5" selected>5 s</option><option value="8">8 s</option><option value="12">12 s</option></select></div>
    <div class="field"><label for="shotVideoSize">Video size</label><select id="shotVideoSize" class="select-full" title="The video's size in pixels"><option value="1280x720">1280 × 720</option><option value="1920x1080" selected>1920 × 1080</option><option value="3840x2160">3840 × 2160 (4K)</option></select></div>
    <button type="button" class="btn secondary" id="btnShotVideo" title="A fly-through video: the camera glides through the saved views in order, drawn frame by frame (30 a second) with the live light and the Look, saved as a WebM file">Make fly-through video</button>
    <div class="note" id="shotNote" role="status"></div></div>`;
  const style = document.createElement('style');
  style.textContent = `#shotsPanel .sh-list,#rsViewsSub .sh-list{list-style:none;margin:0 0 8px;padding:0;counter-reset:shot}
#shotsPanel .sh-list:empty,#rsViewsSub .sh-list:empty{display:none}
#shotsPanel .sh-row,#rsViewsSub .sh-row{display:grid;grid-template-columns:1fr auto auto auto auto;gap:4px;align-items:center;margin-bottom:4px}
#shotsPanel .sh-row input,#rsViewsSub .sh-row input{min-width:0;background:var(--field);border:1px solid var(--line);border-radius:6px;padding:5px 7px;color:var(--ink);font:inherit;font-size:12.5px}
#shotsPanel .sh-row button,#rsViewsSub .sh-row button{font:inherit;font-size:12px;min-width:26px;height:28px;padding:0 8px;border-radius:6px;border:1px solid var(--line);background:var(--panel-2);color:var(--ink);cursor:pointer}
#shotsPanel .sh-row button:hover:not(:disabled),#rsViewsSub .sh-row button:hover:not(:disabled){border-color:var(--sel-line)}
#shotsPanel .sh-row button:focus-visible,#shotsPanel .sh-row input:focus-visible,#rsViewsSub .sh-row button:focus-visible,#rsViewsSub .sh-row input:focus-visible{outline:2px solid var(--sel-line);outline-offset:1px}
#shotsPanel .sh-row button:disabled,#rsViewsSub .sh-row button:disabled{opacity:.45;cursor:default}
#shotsPanel .sh-row .sh-go,#rsViewsSub .sh-row .sh-go{color:var(--blue-ink)}`;
  document.head.append(style);
  if (after) after.after(panel); else host.append(panel);

  let mirrorList = null;
  if (mirrorHost) {
    const sub = document.createElement('details');
    sub.className = 'rs-sub';
    sub.id = 'rsViewsSub';
    sub.innerHTML = `<summary>Views</summary><div class="rs-sub-body">
      <ol class="sh-list" aria-label="Saved views"></ol>
      <button type="button" class="btn secondary" data-shot-add style="width:100%" title="Save current camera view">Save this view</button>
    </div>`;
    mirrorHost.replaceChildren(sub);
    mirrorList = sub.querySelector('.sh-list');
  }

  const $ = s => panel.querySelector(s), list = $('.sh-list'), note = $('#shotNote');
  let key = null, shots = [];
  const storeKey = () => 'rta.view3d.shots.' + (api.sceneKey() || 'scene');
  const load = () => { key = storeKey(); try { shots = cleanShots(JSON.parse(localStorage.getItem(key) || '[]')); } catch { shots = []; } render(); };
  const save = () => { try { localStorage.setItem(key, JSON.stringify(shots)); } catch {} };

  function buildRows() {
    return shots.map((s, i) => {
      const li = document.createElement('li'); li.className = 'sh-row';
      li.innerHTML = `<input aria-label="View name" value="${esc(s.name)}" maxlength="60"><button type="button" class="sh-go" title="Fly to this view">Go</button><button type="button" title="Earlier in the video" aria-label="Move ${esc(s.name)} earlier"${i ? '' : ' disabled'}>↑</button><button type="button" title="Later in the video" aria-label="Move ${esc(s.name)} later"${i < shots.length - 1 ? '' : ' disabled'}>↓</button><button type="button" title="Delete this view" aria-label="Delete ${esc(s.name)}">×</button>`;
      const [name] = li.querySelectorAll('input'), [go, up, down, del] = li.querySelectorAll('button');
      name.onchange = () => { s.name = name.value.trim().slice(0, 60) || 'View ' + (i + 1); save(); render(); };
      go.onclick = () => api.fly(s);
      up.onclick = () => { shots.splice(i - 1, 0, shots.splice(i, 1)[0]); save(); render(); };
      down.onclick = () => { shots.splice(i + 1, 0, shots.splice(i, 1)[0]); save(); render(); };
      del.onclick = () => { shots.splice(i, 1); save(); render(); };
      return li;
    });
  }

  function render() {
    list.replaceChildren(...buildRows());
    if (mirrorList) mirrorList.replaceChildren(...buildRows());
    $('#btnShotVideo').disabled = shots.length < 2;
    $('#btnShotVideo').title = shots.length < 2 ? 'Save at least two views first' : 'A fly-through video: the camera glides through the saved views in order, drawn frame by frame (30 a second) with the live light and the Look, saved as a WebM file';
  }

  function addCurrentView(focusTargetList) {
    const c = api.camera(), t = api.target();
    if (!c) return;
    shots.push({name: 'View ' + (shots.length + 1), position: c.position.toArray().map(round), target: t.toArray().map(round), fov: round(c.fov)});
    save(); render(); note.textContent = 'Saved as View ' + shots.length + '. Rename it in the list.';
    focusTargetList?.lastElementChild?.querySelector('input')?.focus();
  }

  $('#btnShotAdd').onclick = () => addCurrentView(list);
  mirrorHost?.querySelector('[data-shot-add]')?.addEventListener('click', () => addCurrentView(mirrorList));

  $('#btnShotVideo').onclick = async () => {
    const button = $('#btnShotVideo');
    if (api.busy()) { api.stopVideo(); return; }
    const [w, h] = $('#shotVideoSize').value.split('x').map(Number);
    button.textContent = 'Stop video';
    try {
      const name = await api.video({shots, seconds: +$('#shotSeconds').value || 5, width: w, height: h, progress: (i, n) => { note.textContent = `Recording the fly-through: frame ${i} of ${n}…`; }});
      note.textContent = name ? 'Saved ' + name + '.' : 'Video stopped.';
    } catch (e) { note.textContent = 'The video could not be made: ' + e.message; }
    button.textContent = 'Make fly-through video';
  };
  window.addEventListener('rta-scene-shown', () => { if (storeKey() !== key) load(); });
  load();
  return {list: () => cleanShots(shots), reload: load, element: panel};
}
