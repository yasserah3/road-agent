const roleNames = {building: 'Buildings', street: 'Streets', layout: 'Layout surfaces', asset: 'Assets'};

export function filterSceneLayers(layers, query = '', role = '') {
 const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
 return layers.filter(layer => (!role || layer.role === role) && terms.every(term => (layer.name + ' ' + (roleNames[layer.role] || layer.role)).toLocaleLowerCase().includes(term)));
}

export function createSceneLayerWindow({onSelect, onFrame, onVisibility, renderInspector, renderMultiInspector, onSelectionChange}) {
 const host = document.createElement('section');host.id = 'sceneLayerWindow';host.hidden = true;
 host.setAttribute('role', 'dialog');host.setAttribute('aria-label', 'Scene layer explorer');
 host.innerHTML = `<header><strong>Scene layers</strong><button data-close aria-label="Close scene layers">×</button></header><div class="sl-tools"><input data-search type="search" placeholder="Search objects…" aria-label="Search scene layers"><select data-role aria-label="Filter object type"><option value="">All types</option></select></div><div class="sl-columns"><span>Visible</span><span>Object / layer</span><span>Type</span><span>Frame</span></div><div data-rows role="listbox" aria-label="Scene objects"></div><footer><button data-prev>Previous</button><span data-count role="status"></span><button data-next>Next</button></footer><div data-inspector class="sl-inspector"></div><p data-error role="alert"></p>`;
 const style = document.createElement('style');style.textContent = `
 #sceneLayerWindow .sl-inspector .btn{width:auto;flex:1 1 140px;font-size:12px}
 #sceneLayerWindow{position:fixed;z-index:150;top:90px;left:320px;width:650px;max-width:94vw;height:75vh;max-height:85vh;min-width:300px;min-height:300px;resize:both;overflow:auto;box-sizing:border-box;background:var(--panel,#262b30);color:var(--ink,#e4e7ea);border:1px solid #607c91;border-radius:9px;box-shadow:0 12px 50px #0009;padding:12px;display:flex;flex-direction:column;gap:8px}
 #sceneLayerWindow[hidden]{display:none}#sceneLayerWindow header{display:flex;justify-content:space-between;align-items:center;cursor:move;touch-action:none;user-select:none}#sceneLayerWindow button{cursor:pointer;background:#314959;color:inherit;border:1px solid #607c91;border-radius:4px;padding:5px 8px}#sceneLayerWindow button:disabled{opacity:.5;cursor:default}#sceneLayerWindow .sl-tools{display:flex;gap:8px}#sceneLayerWindow input:not([type=checkbox]),#sceneLayerWindow select{background:#18242d;color:inherit;border:1px solid #607c91;border-radius:4px;padding:6px;box-sizing:border-box;min-width:0}#sceneLayerWindow [data-search]{flex:1}#sceneLayerWindow [data-rows]{min-height:120px;flex:1;overflow:auto;border:1px solid #455561}#sceneLayerWindow .sl-row,#sceneLayerWindow .sl-columns{display:grid;grid-template-columns:48px minmax(100px,1fr) 95px 54px;gap:5px;align-items:center;font-size:12px;padding:5px}#sceneLayerWindow .sl-row:nth-child(even){background:#ffffff08}#sceneLayerWindow .sl-row[aria-selected=true]{background:#17618b}#sceneLayerWindow .sl-row input{justify-self:center}#sceneLayerWindow .sl-name{text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;background:transparent;border:0}#sceneLayerWindow footer{display:flex;align-items:center;justify-content:space-between;font-size:12px}#sceneLayerWindow .sl-inspector{max-height:40%;overflow:auto}#sceneLayerWindow .sl-inspector label{display:block;font-size:12px;margin:6px 0}#sceneLayerWindow .scene-field{width:100%}#sceneLayerWindow .scene-transform{display:grid;grid-template-columns:1fr 1fr;gap:6px}#sceneLayerWindow .btn-row{display:flex;flex-wrap:wrap;gap:6px}#sceneLayerWindow [data-error]{margin:0;color:#ffbca3;font-size:12px}@media(max-width:800px){#sceneLayerWindow{left:3vw;width:94vw}}
 `;
 document.head.append(style);document.body.append(host);
 const $ = selector => host.querySelector(selector);
 $('[data-role]').append(...Object.entries(roleNames).map(([id, name]) => new Option(name, id)));
 let layers = [], selectedIds = new Set(), selected = null, page = 0, busy = false;
 const pageSize = 100;
 function paint() {
  const filtered = filterSceneLayers(layers, $('[data-search]').value, $('[data-role]').value);
  page = Math.min(page, Math.max(0, Math.ceil(filtered.length / pageSize) - 1));
  $('[data-rows]').replaceChildren();
  for (const layer of filtered.slice(page * pageSize, (page + 1) * pageSize)) {
   const row = document.createElement('div');row.className = 'sl-row';row.dataset.layer = layer.id;row.setAttribute('role', 'option');row.setAttribute('aria-selected', String(selectedIds.has(layer.id)));
   const visible = document.createElement('input');visible.type = 'checkbox';visible.checked = layer.visible;visible.disabled = busy;visible.setAttribute('aria-label', 'Show ' + layer.name);
   visible.onchange = async () => {try {$('[data-error]').textContent = '';await onVisibility(layer.id, visible.checked);} catch (error) {$('[data-error]').textContent = error.message;visible.checked = layer.visible;}};
   const name = document.createElement('button');name.className = 'sl-name';name.textContent = layer.name;name.title = layer.name;name.disabled = busy;name.onclick = e => onSelect(layer.id, e.shiftKey);name.ondblclick = () => onFrame(layer.id);
   const type = document.createElement('span');type.textContent = roleNames[layer.role] || layer.role;
   const frame = document.createElement('button');frame.textContent = 'Frame';frame.disabled = busy;frame.setAttribute('aria-label', 'Frame ' + layer.name);frame.onclick = () => onFrame(layer.id);
   row.append(visible, name, type, frame);$('[data-rows]').append(row);
  }
  $('[data-count]').textContent = `${filtered.length ? page * pageSize + 1 : 0}–${Math.min(filtered.length, (page + 1) * pageSize)} of ${filtered.length} · ${layers.length} total${selectedIds.size > 1 ? ` · ${selectedIds.size} selected` : ''}`;
  $('[data-prev]').disabled = page === 0;$('[data-next]').disabled = (page + 1) * pageSize >= filtered.length;
  const inspector = $('[data-inspector]');inspector.replaceChildren();
  const activeList = layers.filter(layer => selectedIds.has(layer.id));
  if (activeList.length > 1 && renderMultiInspector) renderMultiInspector(activeList, inspector);
  else if (activeList.length === 1) renderInspector(activeList[0], inspector);
  if(busy)inspector.querySelectorAll('button,input,select').forEach(node=>node.disabled=true);
 }
 $('[data-search]').oninput = $('[data-role]').onchange = () => {page = 0;paint();};
 $('[data-prev]').onclick = () => {page--;paint();};$('[data-next]').onclick = () => {page++;paint();};
 $('[data-close]').onclick = () => host.hidden = true;
 host.addEventListener('keydown', e => {if (e.key === 'Escape') {host.hidden = true;e.stopPropagation();}});
 const header = host.querySelector('header');let drag;
 header.onpointerdown = e => {if(e.target.closest('button'))return;const r=host.getBoundingClientRect();drag={x:e.clientX,y:e.clientY,left:r.left,top:r.top};header.setPointerCapture(e.pointerId);};
 header.onpointermove = e => {if(!drag)return;host.style.left=Math.max(0,Math.min(innerWidth-host.offsetWidth,drag.left+e.clientX-drag.x))+'px';host.style.top=Math.max(0,Math.min(innerHeight-50,drag.top+e.clientY-drag.y))+'px';};
 header.onpointerup = header.onpointercancel = () => drag = null;
 return {
  open(){host.hidden=false;paint();$('[data-search]').focus();},
  setLayers(value){
   layers=value;
   const valid=new Set(layers.map(l=>l.id));
   for(const id of [...selectedIds])if(!valid.has(id))selectedIds.delete(id);
   if(!valid.has(selected))selected=[...selectedIds][0]??null;
   paint();
   onSelectionChange?.([...selectedIds]);
  },
  updateRow(id,patch={}){
   const target=layers.find(l=>l.id===id);if(target)Object.assign(target,patch);
   const row=host.querySelector(`.sl-row[data-layer="${CSS.escape(String(id))}"]`);
   if(row){
    const cb=row.querySelector('input[type="checkbox"]'),nm=row.querySelector('.sl-name'),tp=row.querySelector('span');
    if(cb&&patch.visible!==undefined)cb.checked=!!patch.visible;
    if(nm&&patch.name!==undefined){nm.textContent=patch.name;nm.title=patch.name;}
    if(tp&&patch.role!==undefined)tp.textContent=roleNames[patch.role]||patch.role;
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
   const filtered=filterSceneLayers(layers,$('[data-search]').value,$('[data-role]').value),index=filtered.findIndex(l=>l.id===(selected??id));if(index>=0)page=Math.floor(index/pageSize);
   paint();
   onSelectionChange?.([...selectedIds]);
  },
  clearSelection(){selectedIds.clear();selected=null;paint();onSelectionChange?.([]);},
  getSelectedIds(){return [...selectedIds];},
  selectedId(){return selected;},
  setBusy(value){busy=value;host.querySelectorAll('button,input,select').forEach(n=>n.disabled=value);$('[data-close]').disabled=false;if(!value)paint();}
 };
}
