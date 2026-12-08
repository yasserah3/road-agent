const TYPE_ORDER = ['building', 'layout', 'foliage', 'asset'];
const roleNames = {building: 'Building', layout: 'Layout', foliage: 'Foliage', asset: 'Assets', street: 'Layout'};
const OBJECT_GROUPS = {
 building: [['main_building', 'Main Building'], ['surrounding', 'Surrounding']],
 layout: [['street', 'Street'], ['paving', 'Paving']],
 foliage: [['palm', 'Palm'], ['trees', 'Trees'], ['bushes', 'Bushes']],
 asset: [['street_lamps', 'Street Lamps'], ['streets_assets', 'Streets Assets'], ['traffic_signs', 'Traffic Signs'], ['environment', 'Environment'], ['cars', 'Cars']],
};

const normRole = role => role === 'street' ? 'layout' : (OBJECT_GROUPS[role] ? role : 'asset');
const defaultGroup = role => (OBJECT_GROUPS[normRole(role)] || [])[0]?.[0] || '';
const groupLabel = (role, gid) => (OBJECT_GROUPS[normRole(role)] || []).find(([id]) => id === gid)?.[1] || gid || '';
const normGroup = (role, gid) => {
 const r = normRole(role);
 return (OBJECT_GROUPS[r] || []).some(([id]) => id === gid) ? gid : defaultGroup(r);
};

export function filterSceneLayers(layers, query = '', role = '') {
 const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
 return layers.filter(layer => {
  const roleOk = !role || (role === 'layout' ? (layer.role === 'layout' || layer.role === 'street') : layer.role === role);
  if (!roleOk) return false;
  const hay = (layer.name + ' ' + (roleNames[layer.role] || layer.role) + ' ' + (layer.role || '') + ' ' + groupLabel(layer.role, layer.object_group) + ' ' + (layer.object_group || '')).toLocaleLowerCase();
  return terms.every(term => hay.includes(term));
 });
}

export function createSceneLayerWindow({onSelect, onDeselect, onFrame, onVisibility, onFoliageVisibility, onFoliageOptimize, renderInspector, renderFoliageInspector, renderMultiInspector, onSelectionChange}) {
 const host = document.createElement('section');host.id = 'sceneLayerWindow';host.hidden = true;
 host.setAttribute('role', 'dialog');host.setAttribute('aria-label', 'Scene layer explorer');
 host.innerHTML = `<header><strong>Scene layers</strong><div class="sl-hbtns"><button data-maximize aria-label="Maximize scene layers" title="Maximize / restore">⛶</button><button data-close aria-label="Close scene layers" title="Close">×</button></div></header><div class="sl-tools"><input data-search type="search" placeholder="Search objects or groups…" aria-label="Search scene layers"><select data-role aria-label="Filter object type"><option value="">All types</option></select><button data-collapse-all title="Collapse all groups">Collapse</button><button data-expand-all title="Expand all groups">Expand</button></div><div class="sl-columns"><span>Visible</span><span>Object / layer</span><span>Group</span><span>Frame</span></div><div data-rows role="tree" aria-label="Scene objects"></div><footer><button data-prev>Previous</button><span data-count role="status"></span><button data-next>Next</button></footer><div data-inspector class="sl-inspector"></div><p data-error role="alert"></p>`;
 const style = document.createElement('style');style.textContent = `
 #sceneLayerWindow .sl-inspector .btn{width:auto;flex:1 1 140px;font-size:12px}
 #sceneLayerWindow{position:fixed;z-index:150;top:90px;left:320px;width:680px;max-width:94vw;height:75vh;max-height:85vh;min-width:320px;min-height:300px;resize:both;overflow:auto;box-sizing:border-box;background:var(--panel,#262b30);color:var(--ink,#e4e7ea);border:1px solid #607c91;border-radius:9px;box-shadow:0 12px 50px #0009;padding:12px;display:flex;flex-direction:column;gap:8px}
 #sceneLayerWindow.sl-max{top:12px!important;left:12px!important;width:calc(100vw - 24px)!important;height:calc(100vh - 24px)!important;max-width:none!important;max-height:none!important;resize:none}
 #sceneLayerWindow[hidden]{display:none}#sceneLayerWindow header{display:flex;justify-content:space-between;align-items:center;cursor:move;touch-action:none;user-select:none}#sceneLayerWindow .sl-hbtns{display:flex;gap:5px}#sceneLayerWindow button{cursor:pointer;background:#314959;color:inherit;border:1px solid #607c91;border-radius:4px;padding:5px 8px}#sceneLayerWindow button:disabled{opacity:.5;cursor:default}#sceneLayerWindow .sl-tools{display:flex;gap:6px;flex-wrap:wrap}#sceneLayerWindow input:not([type=checkbox]),#sceneLayerWindow select{background:#18242d;color:inherit;border:1px solid #607c91;border-radius:4px;padding:6px;box-sizing:border-box;min-width:0}#sceneLayerWindow [data-search]{flex:1;min-width:140px}#sceneLayerWindow [data-rows]{min-height:120px;flex:1;overflow:auto;border:1px solid #455561;border-radius:4px}#sceneLayerWindow .sl-row,#sceneLayerWindow .sl-columns,#sceneLayerWindow .sl-type-hdr,#sceneLayerWindow .sl-sub-hdr{display:grid;grid-template-columns:48px minmax(100px,1fr) 115px 60px;gap:5px;align-items:center;font-size:12px;padding:5px}#sceneLayerWindow .sl-type-hdr{background:#1d3140;border-bottom:1px solid #455561;font-weight:700;cursor:pointer;user-select:none}#sceneLayerWindow .sl-type-hdr:hover{background:#233b4d}#sceneLayerWindow .sl-sub-hdr{background:#192833;border-bottom:1px solid #384955;font-weight:600;cursor:pointer;user-select:none}#sceneLayerWindow .sl-sub-hdr:hover{background:#203342}#sceneLayerWindow .sl-sub-hdr .sl-grp-title{padding-left:14px}#sceneLayerWindow .sl-row .sl-name{padding-left:28px}#sceneLayerWindow .sl-grp-title{display:flex;align-items:center;gap:6px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left;background:transparent;border:0;padding:0;font:inherit;color:inherit}#sceneLayerWindow .sl-grp-cnt{font-size:11px;font-weight:400;opacity:.7}#sceneLayerWindow .sl-row:nth-child(even){background:#ffffff08}#sceneLayerWindow .sl-row[aria-selected=true]{background:#17618b}#sceneLayerWindow .sl-row input,#sceneLayerWindow .sl-type-hdr input,#sceneLayerWindow .sl-sub-hdr input{justify-self:center}#sceneLayerWindow .sl-name{text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;background:transparent;border:0}#sceneLayerWindow footer{display:flex;align-items:center;justify-content:space-between;font-size:12px}#sceneLayerWindow .sl-inspector{max-height:42%;overflow:auto}#sceneLayerWindow .sl-inspector label{display:block;font-size:12px;margin:6px 0}#sceneLayerWindow .scene-field{width:100%}#sceneLayerWindow .scene-transform{display:grid;grid-template-columns:1fr 1fr;gap:6px}#sceneLayerWindow .btn-row{display:flex;flex-wrap:wrap;gap:6px}#sceneLayerWindow [data-error]{margin:0;color:#ffbca3;font-size:12px}@media(max-width:800px){#sceneLayerWindow{left:3vw;width:94vw}}
 `;
 document.head.append(style);document.body.append(host);
 const $ = selector => host.querySelector(selector);
 $('[data-role]').append(...TYPE_ORDER.map(id => new Option(roleNames[id], id)));
 let layers = [], foliage = [], selectedIds = new Set(), selected = null, page = 0, busy = false, maximized = false;
 const collapsedTypes = new Set(), collapsedGroups = new Set();
 const pageSize = 250;

 function allEntries() {
  const folEntries = foliage.map(g => ({
   id: 'foliage:' + g.id,
   foliageId: g.id,
   isFoliage: true,
   raw: g,
   name: `${g.name} (${(g.count || 0).toLocaleString('en-US')} copies)`,
   role: 'foliage',
   object_group: normGroup('foliage', g.object_group),
   visible: g.visible !== false,
  }));
  return [...layers, ...folEntries];
 }

 function toggleVisibilityBulk(items, visible) {
  return (async () => {
   $('[data-error]').textContent = '';
   try {
    for (const item of items) {
     if (item.visible === visible) continue;
     if (item.isFoliage) await onFoliageVisibility?.(item.foliageId, visible);
     else await onVisibility(item.id, visible);
    }
   } catch (error) {
    $('[data-error]').textContent = error.message;
    paint();
   }
  })();
 }

 function makeGroupCheckbox(items, label) {
  const cb = document.createElement('input');
  cb.type = 'checkbox';
  cb.disabled = busy;
  const visCount = items.filter(i => i.visible).length;
  cb.checked = visCount > 0 && visCount === items.length;
  cb.indeterminate = visCount > 0 && visCount < items.length;
  cb.setAttribute('aria-label', 'Toggle visibility for ' + label);
  cb.onclick = e => e.stopPropagation();
  cb.onchange = () => toggleVisibilityBulk(items, cb.checked);
  return cb;
 }

 function paint() {
  const combined = allEntries();
  const filtered = filterSceneLayers(combined, $('[data-search]').value, $('[data-role]').value);
  page = Math.min(page, Math.max(0, Math.ceil(filtered.length / pageSize) - 1));
  const slice = filtered.slice(page * pageSize, (page + 1) * pageSize);
  const rowsHost = $('[data-rows]');
  rowsHost.replaceChildren();

  // Group into Main Type -> Object Group
  const byType = new Map();
  for (const t of TYPE_ORDER) byType.set(t, new Map(OBJECT_GROUPS[t].map(([gid]) => [gid, []])));
  for (const item of slice) {
   const r = normRole(item.role);
   const g = normGroup(r, item.object_group);
   if (!byType.has(r)) byType.set(r, new Map());
   const gMap = byType.get(r);
   if (!gMap.has(g)) gMap.set(g, []);
   gMap.get(g).push(item);
  }

  for (const typeId of TYPE_ORDER) {
   const gMap = byType.get(typeId);
   const typeItems = [...gMap.values()].flat();
   if (!typeItems.length) continue;

   const typeCollapsed = collapsedTypes.has(typeId);
   const typeHdr = document.createElement('div');
   typeHdr.className = 'sl-type-hdr';
   typeHdr.setAttribute('role', 'treeitem');
   typeHdr.setAttribute('aria-expanded', String(!typeCollapsed));
   const typeCb = makeGroupCheckbox(typeItems, roleNames[typeId]);
   const typeBtn = document.createElement('button');
   typeBtn.type = 'button';
   typeBtn.className = 'sl-grp-title';
   typeBtn.innerHTML = `<span>${typeCollapsed ? '▸' : '▾'}</span><span>${roleNames[typeId]}</span><span class="sl-grp-cnt">(${typeItems.length})</span>`;
   const toggleType = () => {
    if (collapsedTypes.has(typeId)) collapsedTypes.delete(typeId);
    else collapsedTypes.add(typeId);
    paint();
   };
   typeBtn.onclick = toggleType;
   typeHdr.onclick = e => { if (e.target === typeHdr) toggleType(); };
   const typeTag = document.createElement('span');typeTag.textContent = roleNames[typeId];typeTag.style.opacity = '.65';
   const typeSpacer = document.createElement('span');
   typeHdr.append(typeCb, typeBtn, typeTag, typeSpacer);
   rowsHost.append(typeHdr);

   if (typeCollapsed) continue;

   for (const [gid, items] of gMap.entries()) {
    if (!items.length) continue;
    const gKey = typeId + ':' + gid;
    const gCollapsed = collapsedGroups.has(gKey);
    const gName = groupLabel(typeId, gid);

    const subHdr = document.createElement('div');
    subHdr.className = 'sl-sub-hdr';
    subHdr.setAttribute('role', 'treeitem');
    subHdr.setAttribute('aria-expanded', String(!gCollapsed));
    const subCb = makeGroupCheckbox(items, gName);
    const subBtn = document.createElement('button');
    subBtn.type = 'button';
    subBtn.className = 'sl-grp-title';
    subBtn.innerHTML = `<span>${gCollapsed ? '▸' : '▾'}</span><span>${gName}</span><span class="sl-grp-cnt">(${items.length})</span>`;
    const toggleSub = () => {
     if (collapsedGroups.has(gKey)) collapsedGroups.delete(gKey);
     else collapsedGroups.add(gKey);
     paint();
    };
    subBtn.onclick = toggleSub;
    subHdr.onclick = e => { if (e.target === subHdr) toggleSub(); };
    const subTag = document.createElement('span');subTag.textContent = gName;subTag.style.opacity = '.65';
    const subSpacer = document.createElement('span');
    subHdr.append(subCb, subBtn, subTag, subSpacer);
    rowsHost.append(subHdr);

    if (gCollapsed) continue;

    for (const layer of items) {
     const row = document.createElement('div');row.className = 'sl-row';row.dataset.layer = layer.id;row.setAttribute('role', 'treeitem');row.setAttribute('aria-selected', String(selectedIds.has(layer.id)));
     const visible = document.createElement('input');visible.type = 'checkbox';visible.checked = layer.visible;visible.disabled = busy;visible.setAttribute('aria-label', 'Show ' + layer.name);
     visible.onchange = async () => {
      try {
       $('[data-error]').textContent = '';
       if (layer.isFoliage) await onFoliageVisibility?.(layer.foliageId, visible.checked);
       else await onVisibility(layer.id, visible.checked);
      } catch (error) {
       $('[data-error]').textContent = error.message;
       visible.checked = layer.visible;
      }
     };
     const name = document.createElement('button');name.className = 'sl-name';name.textContent = layer.name;name.title = `${layer.name} (Click to select · Shift+click to add · Alt+click to deselect)`;name.disabled = busy;
     const handleDeselect = () => {
      if (typeof onDeselect === 'function') onDeselect(layer.id);
      else { selectedIds.delete(layer.id); if (!selectedIds.has(selected)) selected = [...selectedIds].at(-1) ?? null; paint(); onSelectionChange?.([...selectedIds].filter(x => !String(x).startsWith('foliage:'))); }
     };
     name.onclick = e => {
      if (e.altKey) { e.preventDefault(); e.stopPropagation(); handleDeselect(); return; }
      onSelect(layer.id, !layer.isFoliage && e.shiftKey);
     };
     row.onclick = e => {
      if (!e.altKey || e.target === visible || e.target === action || e.target === name) return;
      e.preventDefault(); e.stopPropagation(); handleDeselect();
     };
     if (!layer.isFoliage) name.ondblclick = () => onFrame(layer.id);
     const type = document.createElement('span');type.textContent = gName;
     const action = document.createElement('button');
     if (layer.isFoliage) {
      action.textContent = 'LOD…';action.disabled = busy;action.setAttribute('aria-label', 'Optimise ' + layer.name);action.onclick = () => onFoliageOptimize?.(layer.raw);
     } else {
      action.textContent = 'Frame';action.disabled = busy;action.setAttribute('aria-label', 'Frame ' + layer.name);action.onclick = () => onFrame(layer.id);
     }
     row.append(visible, name, type, action);rowsHost.append(row);
    }
   }
  }

  $('[data-count]').textContent = `${filtered.length ? page * pageSize + 1 : 0}–${Math.min(filtered.length, (page + 1) * pageSize)} of ${filtered.length} · ${combined.length} total${selectedIds.size > 1 ? ` · ${selectedIds.size} selected` : ''}`;
  $('[data-prev]').disabled = page === 0;$('[data-next]').disabled = (page + 1) * pageSize >= filtered.length;
  const inspector = $('[data-inspector]');inspector.replaceChildren();
  const activeEntries = combined.filter(entry => selectedIds.has(entry.id));
  const activeLayers = activeEntries.filter(e => !e.isFoliage);
  const activeFoliage = activeEntries.filter(e => e.isFoliage);
  if (activeLayers.length > 1 && renderMultiInspector) renderMultiInspector(activeLayers, inspector);
  else if (activeLayers.length === 1) renderInspector(activeLayers[0], inspector);
  else if (activeFoliage.length === 1 && renderFoliageInspector) renderFoliageInspector(activeFoliage[0].raw, inspector);
  if (busy) inspector.querySelectorAll('button,input,select').forEach(node => node.disabled = true);
 }

 $('[data-search]').oninput = $('[data-role]').onchange = () => {page = 0;paint();};
 $('[data-prev]').onclick = () => {page--;paint();};$('[data-next]').onclick = () => {page++;paint();};
 $('[data-collapse-all]').onclick = () => {
  for (const t of TYPE_ORDER) {
   collapsedTypes.add(t);
   for (const [gid] of OBJECT_GROUPS[t]) collapsedGroups.add(t + ':' + gid);
  }
  paint();
 };
 $('[data-expand-all]').onclick = () => {collapsedTypes.clear();collapsedGroups.clear();paint();};
 $('[data-maximize]').onclick = () => {
  maximized = !maximized;
  host.classList.toggle('sl-max', maximized);
  $('[data-maximize]').textContent = maximized ? '🗗' : '⛶';
  $('[data-maximize]').setAttribute('aria-label', maximized ? 'Restore scene layers size' : 'Maximize scene layers');
 };
 $('[data-close]').onclick = () => host.hidden = true;
 host.addEventListener('keydown', e => {if (e.key === 'Escape') {host.hidden = true;e.stopPropagation();}});
 const header = host.querySelector('header');let drag;
 header.onpointerdown = e => {if(maximized||e.target.closest('button'))return;const r=host.getBoundingClientRect();drag={x:e.clientX,y:e.clientY,left:r.left,top:r.top};header.setPointerCapture(e.pointerId);};
 header.onpointermove = e => {if(!drag)return;host.style.left=Math.max(0,Math.min(innerWidth-host.offsetWidth,drag.left+e.clientX-drag.x))+'px';host.style.top=Math.max(0,Math.min(innerHeight-50,drag.top+e.clientY-drag.y))+'px';};
 header.onpointerup = header.onpointercancel = () => drag = null;
 function revealTarget(targetId) {
  if (!targetId) return;
  const all = allEntries();
  const target = all.find(l => l.id === targetId);
  if (!target) return;
  const r = normRole(target.role), g = normGroup(r, target.object_group);
  collapsedTypes.delete(r);
  collapsedGroups.delete(r + ':' + g);
  const searchEl = $('[data-search]');
  const roleEl = $('[data-role]');
  let filtered = filterSceneLayers(all, searchEl.value, roleEl.value);
  let index = filtered.findIndex(l => l.id === targetId);
  // If an active search/type filter hides the selected object, clear the blocking filter so it is visible
  if (index < 0 && (searchEl.value || roleEl.value)) {
   if (roleEl.value) roleEl.value = '';
   filtered = filterSceneLayers(all, searchEl.value, roleEl.value);
   index = filtered.findIndex(l => l.id === targetId);
   if (index < 0 && searchEl.value) {
    searchEl.value = '';
    filtered = filterSceneLayers(all, '', '');
    index = filtered.findIndex(l => l.id === targetId);
   }
  }
  if (index >= 0) page = Math.floor(index / pageSize);
 }

 function scrollRowIntoView(targetId) {
  if (host.hidden || !targetId) return;
  const row = host.querySelector(`.sl-row[data-layer="${CSS.escape(String(targetId))}"]`);
  row?.scrollIntoView?.({ block: 'nearest' });
 }

 return {
  open(){host.hidden=false;if(selected)revealTarget(selected);paint();if(selected)scrollRowIntoView(selected);$('[data-search]').focus();},
  setLayers(value){
   layers=value||[];
   const valid=new Set(allEntries().map(l=>l.id));
   for(const id of [...selectedIds])if(!valid.has(id))selectedIds.delete(id);
   if(!valid.has(selected))selected=[...selectedIds][0]??null;
   paint();
   onSelectionChange?.([...selectedIds].filter(id=>!String(id).startsWith('foliage:')));
  },
  setFoliage(value){
   foliage=Array.isArray(value)?value:[];
   const valid=new Set(allEntries().map(l=>l.id));
   for(const id of [...selectedIds])if(!valid.has(id))selectedIds.delete(id);
   if(!valid.has(selected))selected=[...selectedIds][0]??null;
   paint();
  },
  updateRow(id,patch={}){
   const target=layers.find(l=>l.id===id);if(target)Object.assign(target,patch);
   if(patch.role!==undefined||patch.object_group!==undefined||patch.visible!==undefined){
    paint();
    return;
   }
   const row=host.querySelector(`.sl-row[data-layer="${CSS.escape(String(id))}"]`);
   if(row){
    const nm=row.querySelector('.sl-name');
    if(nm&&patch.name!==undefined){nm.textContent=patch.name;nm.title=patch.name;}
   }
   const inspectorChk=host.querySelector(`[data-inspector] details[data-layer="${CSS.escape(String(id))}"] [data-layer-visible]`);
   if(inspectorChk&&patch.visible!==undefined&&inspectorChk.checked!==!!patch.visible)inspectorChk.checked=!!patch.visible;
  },
  select(id,{shift=false}={}){
   if(shift){
    if(selectedIds.has(id))selectedIds.delete(id);
    else{selectedIds.add(id);selected=id;}
    if(!selectedIds.has(selected))selected=[...selectedIds].at(-1)??null;
   }else{
    selectedIds.clear();
    if(id!=null){selectedIds.add(id);selected=id;}else selected=null;
   }
   const focusId = selected ?? id;
   revealTarget(focusId);
   paint();
   scrollRowIntoView(focusId);
   onSelectionChange?.([...selectedIds].filter(x=>!String(x).startsWith('foliage:')));
  },
  deselect(id){
   if(id==null||!selectedIds.has(id))return false;
   selectedIds.delete(id);
   if(!selectedIds.has(selected))selected=[...selectedIds].at(-1)??null;
   paint();
   onSelectionChange?.([...selectedIds].filter(x=>!String(x).startsWith('foliage:')));
   return true;
  },
  deselectMany(ids=[]){
   let changed=false;
   for(const id of ids){
    if(selectedIds.delete(id))changed=true;
   }
   if(!changed)return false;
   if(!selectedIds.has(selected))selected=[...selectedIds].at(-1)??null;
   paint();
   onSelectionChange?.([...selectedIds].filter(x=>!String(x).startsWith('foliage:')));
   return true;
  },
  setSelection(ids=[]){
   const valid=new Set(allEntries().map(l=>l.id));
   selectedIds.clear();
   for(const id of ids)if(valid.has(id))selectedIds.add(id);
   selected=[...selectedIds].at(-1)??null;
   if(selected)revealTarget(selected);
   paint();
   if(selected)scrollRowIntoView(selected);
   onSelectionChange?.([...selectedIds].filter(x=>!String(x).startsWith('foliage:')));
  },
  batchUpdateVisibility(layerVisMap=null,folVisMap=null){
   if(layerVisMap)for(const l of layers)if(layerVisMap.has(l.id))l.visible=!!layerVisMap.get(l.id);
   if(folVisMap)for(const f of foliage)if(folVisMap.has(f.id))f.visible=!!folVisMap.get(f.id);
   if(!host.hidden)paint();
  },
  clearSelection(){selectedIds.clear();selected=null;paint();onSelectionChange?.([]);},
  getSelectedIds(){return [...selectedIds];},
  selectedId(){return selected;},
  setBusy(value){busy=value;host.querySelectorAll('button,input,select').forEach(n=>n.disabled=value);$('[data-close]').disabled=false;$('[data-maximize]').disabled=false;if(!value)paint();}
 };
}
