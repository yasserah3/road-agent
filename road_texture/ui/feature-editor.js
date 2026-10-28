import {createFeature,featureBoxes,editFeatures} from './feature-model.js';
import {roomPlan,wallLabel} from './plan-model.js';
import {geometryError} from './room-geometry.js';
import {getCatalog} from './style-model.js';
export function createFeatureEditor({state,pushUndo,changed,cancelDrawing,showError}){
 const $=s=>document.querySelector(s),panel=document.createElement('details');panel.id='bdFeatures';panel.className='panel';
 const field=(id,label,type='number',extra='')=>`<div class="field" data-feature-field="${id}"><label for="${id}">${label}</label><input id="${id}" type="${type}" ${extra}></div>`;
 panel.innerHTML=`<summary>Columns, cladding & balconies</summary><div class="panel-b">
 <div class="field"><label for="featureSelect">Selected addition</label><select id="featureSelect"></select></div>
 <div class="field"><label for="featureKind">Addition type</label><select id="featureKind"><option value="column">Interior column</option><option value="wall-column">Exterior wall column</option><option value="cladding">Exterior cladding</option><option value="balcony">Balcony</option></select></div>
 ${field('featureName','Addition name','text','maxlength="80"')}
 <div class="field" data-feature-field="featureWall"><label for="featureWall">Exterior host wall</label><select id="featureWall"></select></div>
 ${field('featureX','Column X (m)','number','step="0.1"')}${field('featureZ','Column Z (m)','number','step="0.1"')}
 ${field('featureOffset','Wall offset (m)','number','min="0" step="0.1"')}${field('featureWidth','Width (m)','number','min="0.1" step="0.1"')}${field('featureDepth','Depth / projection (m)','number','min="0.1" step="0.1"')}
 ${field('featureHeight','Height (m)','number','min="0.1" step="0.1" placeholder="Full storey height"')}${field('featureThickness','Cladding / slab thickness (m)','number','min="0.01" max="0.5" step="0.01"')}
 <div class="field"><label for="featureMaterial">Addition material</label><select id="featureMaterial"></select></div>
 <div data-feature-field="railing"><label><input id="featureRailing" type="checkbox"> Balcony railing</label>${field('featureRailHeight','Railing height (m)','number','min="0.4" max="2" step="0.1"')}<div class="field"><label for="featureRailMaterial">Railing material</label><select id="featureRailMaterial"></select></div></div>
 <button type="button" class="btn secondary" id="btnFeatureAdd">Add to selected floor</button><button type="button" class="btn secondary" id="btnFeatureApply">Apply changes</button><button type="button" class="btn secondary" id="btnFeatureDelete">Delete addition</button>
 <div class="note" id="featureFeedback" role="status"></div><div class="note">Coordinates use the floor's X/Z plan. Wall offset follows the host wall's start and direction; exterior column offset marks its centre. Cladding leaves openings clear. Balconies project outside this floor, with an open wall side; add an access door with the Door tool.</div></div>`;
 $('#bdLvBox').prepend(panel);
 const launcher=document.createElement('button');launcher.type='button';launcher.id='btnFeatures';launcher.className=$('#btnSite').className;launcher.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h18M4 19h16M6 5v14m4-14v14m4-14v14m4-14v14"/></svg><span>Architecture</span>';launcher.title='Columns, cladding and balconies';$('#btnSite').after(launcher);
 launcher.addEventListener('click',()=>{cancelDrawing();const toggle=document.querySelector('[data-dc-panel="inspector"]');if(toggle?.getAttribute('aria-expanded')==='false')toggle.click();panel.open=true;render();panel.scrollIntoView({block:'start'});});
 let selected=null,storeyId=null,draft=createFeature('column'),feedback='';
 const current=()=>state().cur?.storeys[state().sel];
 const fields={featureName:'name',featureX:'x',featureZ:'z',featureOffset:'offset_m',featureWidth:'width_m',featureDepth:'depth_m',featureHeight:'height_m',featureThickness:'thickness_m',featureRailHeight:'railing_height_m',featureMaterial:'material_id',featureRailMaterial:'railing_material_id',featureWall:'wall_id'};
 function fill(f){for(const [id,key] of Object.entries(fields)){const el=$('#'+id);if(['material_id','railing_material_id'].includes(key)&&f[key]&&![...el.options].some(o=>o.value===f[key]))el.add(new Option('Unavailable: '+f[key],f[key]));el.value=f[key]??'';}$('#featureRailing').checked=f.railing;$('#featureKind').value=f.kind;}
 function form(){const f=structuredClone(selected?current().features.find(f=>f.id===selected):draft);for(const [id,key] of Object.entries(fields)){const v=$('#'+id).value;f[key]=['name','material_id','railing_material_id','wall_id'].includes(key)?v||null:key==='height_m'&&v===''?null:Number(v);}f.name=(f.name||'Addition').trim()||'Addition';f.railing=$('#featureRailing').checked;if(f.kind==='column')f.wall_id=null;return f;}
 function commit(action){const B=state(),s=current();if(!s||B.exporting||B.draw||B.openingTool||B.wallTool)return;try{const copy=structuredClone(s);action(copy);featureBoxes(copy);pushUndo();B.cur.storeys[B.sel]=copy;feedback='';changed();}catch(e){feedback=e.message;showError(e.message);render(false);}}
 $('#featureKind').addEventListener('change',e=>{selected=null;draft=createFeature(e.target.value);prepareDraft();fill(draft);render(false);});
 $('#featureSelect').addEventListener('change',e=>{selected=e.target.value||null;feedback='';if(!selected){draft=createFeature($('#featureKind').value);prepareDraft();}render();});
 $('#btnFeatureAdd').addEventListener('click',()=>{const f=form();f.id=createFeature(f.kind).id;commit(s=>{editFeatures(s,fs=>fs.push(f));selected=f.id;});});
 $('#btnFeatureApply').addEventListener('click',()=>{const f=form();commit(s=>editFeatures(s,fs=>{const i=fs.findIndex(v=>v.id===selected);if(i<0)throw new Error('Select an addition first.');fs[i]=f;}));});
 $('#btnFeatureDelete').addEventListener('click',()=>commit(s=>{editFeatures(s,fs=>fs.splice(fs.findIndex(f=>f.id===selected),1));selected=null;}));
 for(const id of ['featureMaterial','featureRailMaterial']){$('#'+id).add(new Option('Default',''));getCatalog().materials.forEach(m=>$('#'+id).add(new Option(m.name,m.id)));}
 function prepareDraft(){const s=current();if(!s?.rooms.length)return;try{const p=roomPlan(s),w=s.walls.find(w=>p.uses.get(w.id).length===1);draft.wall_id=w?.id||null;if(w&&draft.kind!=='column'){const length=Math.hypot(w.end.x-w.start.x,w.end.z-w.start.z);draft.width_m=Math.min(draft.width_m,Math.max(.1,length-.4));draft.offset_m=draft.kind==='wall-column'?length/2:.2;}if(draft.kind==='column'){const r=p.regions.find(r=>r.room.id===state().roomId)||p.regions[0];draft.x=r.rect.x;draft.z=r.rect.z;}}catch{}}
 function render(refill=true){const B=state(),s=current(),supported=!!s?.rooms.length;panel.hidden=!supported;launcher.disabled=!supported||B.exporting;if(!supported)return;
  if(storeyId!==s.id){storeyId=s.id;selected=null;draft=createFeature('column');prepareDraft();refill=true;}
  if(selected&&!(s.features||[]).some(f=>f.id===selected)){selected=null;refill=true;}
  const lock=B.exporting||B.draw||B.openingTool||B.wallTool||!!geometryError(B.cur);
  for(const e of panel.querySelectorAll('input,select,button'))e.disabled=!!lock;
  $('#featureSelect').replaceChildren(new Option('New addition',''),...(s.features||[]).map(f=>new Option(f.name,f.id)));$('#featureSelect').value=selected||'';
  let p;try{p=roomPlan(s);}catch{return;}
  const prev=$('#featureWall').value;$('#featureWall').replaceChildren(...s.walls.filter(w=>p.uses.get(w.id).length===1).map(w=>new Option(wallLabel(s,w),w.id)));if(prev)$('#featureWall').value=prev;
  const f=selected?s.features.find(f=>f.id===selected):draft;if(refill)fill(f);
  const kind=f.kind;
  for(const [id,show] of [['featureX',kind==='column'],['featureZ',kind==='column'],['featureWall',kind!=='column'],['featureOffset',kind!=='column'],['featureDepth',kind!=='cladding'],['featureHeight',kind!=='balcony'],['featureThickness',['cladding','balcony'].includes(kind)],['railing',kind==='balcony']])panel.querySelector(`[data-feature-field="${id}"]`).hidden=!show;
  $('#featureKind').disabled=!!lock||!!selected;$('#btnFeatureApply').disabled=$('#btnFeatureDelete').disabled=!!lock||!selected;
  $('#featureFeedback').textContent=feedback||`${(s.features||[]).length} additions on this storey. Add, select, edit dimensions/materials, then Apply changes. Storey duplication and export include these additions.`;
 }
 function selectHit(hit){const id=hit.object.userData.feature_id;if(!id)return false;cancelDrawing();state().sel=hit.object.userData.level;storeyId=current().id;selected=id;panel.open=true;render();panel.scrollIntoView({block:'nearest'});return true;}
 return {render,selectHit};
}
