import {siteOf,siteBoxes,editSite,addDeck,addFence,groundRects} from './site-model.js';
import {getCatalog} from './style-model.js';
export function createSiteEditor({state,pushUndo,changed,cancelDrawing,showError}){
 const $=s=>document.querySelector(s);let deckId=null,fenceId=null,feedback='';
 const current=()=>state().cur;
 function commit(action){const b=current();if(!b||state().exporting||state().draw||state().openingTool||state().wallTool)return;try{const copy=structuredClone(b),selection=action(copy);siteBoxes(copy);pushUndo();b.site=copy.site;if(selection?.deck)deckId=selection.deck;if(selection?.fence)fenceId=selection.fence;feedback='';changed();}catch(error){feedback=error.message;showError(error.message);render();}}
 function open(){cancelDrawing();const toggle=document.querySelector('[data-dc-panel="inspector"]');if(toggle?.getAttribute('aria-expanded')==='false')toggle.click();$('#bdSiteProperties').open=true;$('#bdSiteProperties').scrollIntoView({block:'start'});render();}
 $('#btnSite').addEventListener('click',open);
 const settings={siteFoundation:'foundation_height_m',siteDeckElevation:'deck_elevation_m',siteDeckThickness:'deck_thickness_m',siteFenceHeight:'deck_fence_height_m',siteFenceSpacing:'deck_fence_spacing_m',siteEntryWidth:'entry_width_m'};
 for(const [id,key] of Object.entries(settings))$('#'+id).addEventListener('change',e=>commit(b=>editSite(b,s=>{s[key]=Number(e.target.value);})));
 const materials={siteFoundationMaterial:'foundation_material',siteDeckMaterial:'deck_material',siteFenceMaterial:'deck_fence_material'};
 for(const [id,key] of Object.entries(materials)){const el=$('#'+id);el.add(new Option('Default',''));getCatalog().materials.forEach(m=>el.add(new Option(m.name,m.id)));el.addEventListener('change',e=>commit(b=>editSite(b,s=>{s[key]=e.target.value||null;})));}
 for(const [id,key] of [['siteDeckSupports','deck_supports'],['siteDeckFence','deck_fence']])$('#'+id).addEventListener('change',e=>commit(b=>editSite(b,s=>{s[key]=e.target.checked;})));
 $('#siteEntrySide').addEventListener('change',e=>commit(b=>editSite(b,s=>{s.entry_side=e.target.value;})));
 $('#siteDeckSelect').addEventListener('change',e=>{deckId=e.target.value;feedback='';render();});
 $('#btnDeckAdd').addEventListener('click',()=>commit(b=>{
  const rs=groundRects(b);if(!rs.length)throw new Error('Draw the ground floor first.');
  const x0=Math.min(...rs.map(r=>r[0])),x1=Math.max(...rs.map(r=>r[1])),z0=Math.min(...rs.map(r=>r[2])),z1=Math.max(...rs.map(r=>r[3])),side=$('#siteDeckSide').value,depth=Number($('#siteDeckDepth').value);
  if(!Number.isFinite(depth)||depth<.5||depth>200)throw new Error('Deck depth must be 0.5 to 200 m.');
  const horizontal=['front','back'].includes(side),rect=horizontal?{x:(x0+x1)/2,z:side==='front'?z0-depth/2:z1+depth/2,w:x1-x0,l:depth}:{x:side==='left'?x0-depth/2:x1+depth/2,z:(z0+z1)/2,w:depth,l:z1-z0};
  return {deck:addDeck(b,rect)};
 }));
 const deckFields={siteDeckName:'name',siteDeckX:'x',siteDeckZ:'z',siteDeckW:'w',siteDeckL:'l'};
 for(const [id,key] of Object.entries(deckFields))$('#'+id).addEventListener('change',e=>commit(b=>editSite(b,s=>{const d=s.decks.find(d=>d.id===deckId);if(!d)throw new Error('Select a deck first.');if(key==='name')d.name=e.target.value.trim()||'Deck';else d.rect[key]=Number(e.target.value);})));
 $('#btnDeckDelete').addEventListener('click',()=>commit(b=>editSite(b,s=>{s.decks=s.decks.filter(d=>d.id!==deckId);})));
 const points=()=>$('#siteFencePoints').value.trim().split(/\n/).filter(Boolean).map(line=>{const a=line.trim().split(/[ ,]+/).map(Number);if(a.length!==2||a.some(v=>!Number.isFinite(v)))throw new Error('Use one X, Z coordinate pair per line.');return {x:a[0],z:a[1]};});
 $('#siteFenceSelect').addEventListener('change',e=>{fenceId=e.target.value;feedback='';render();});
 $('#btnFenceAdd').addEventListener('click',()=>commit(b=>{
  let ps=points();if(!ps.length){const rs=[...groundRects(b),...siteOf(b).decks.map(d=>[d.rect.x-d.rect.w/2,d.rect.x+d.rect.w/2,d.rect.z-d.rect.l/2,d.rect.z+d.rect.l/2])];if(!rs.length)throw new Error('Draw the ground floor or enter fence coordinates first.');const x0=Math.min(...rs.map(r=>r[0]))-2,x1=Math.max(...rs.map(r=>r[1]))+2,z0=Math.min(...rs.map(r=>r[2]))-2,z1=Math.max(...rs.map(r=>r[3]))+2;ps=[{x:x0,z:z0},{x:x1,z:z0},{x:x1,z:z1}];}
  return {fence:addFence(b,ps)};
 }));
 $('#btnFenceApply').addEventListener('click',()=>commit(b=>editSite(b,s=>{const f=s.fences.find(f=>f.id===fenceId);if(!f)throw new Error('Select a fence run first.');f.points=points();f.closed=$('#siteFenceClosed').checked;f.height_m=Number($('#siteRunHeight').value);f.base_m=Number($('#siteRunBase').value);f.post_spacing_m=Number($('#siteRunSpacing').value);f.name=$('#siteFenceName').value.trim()||'Fence';f.material_id=$('#siteRunMaterial').value||null;})));
 $('#btnFenceDelete').addEventListener('click',()=>commit(b=>editSite(b,s=>{s.fences=s.fences.filter(f=>f.id!==fenceId);})));
 getCatalog().materials.forEach(m=>$('#siteRunMaterial').add(new Option(m.name,m.id)));
 function set(id,value){const el=$('#'+id);if(document.activeElement!==el)el.value=value??'';}
 function selectMaterial(id,value){const el=$('#'+id);[...el.options].filter(o=>o.dataset.missing).forEach(o=>o.remove());if(value&&![...el.options].some(o=>o.value===value)){const option=new Option('Unavailable: '+value,value);option.dataset.missing='true';el.add(option);}el.value=value||'';}
 function render(){const b=current(),locked=!b||state().exporting||!!state().draw||!!state().openingTool||state().wallTool;
  $('#btnSite').disabled=!b||state().exporting;$('#bdSiteProperties').hidden=!b;if(!b)return;
  const s=siteOf(b);if(!s.decks.some(d=>d.id===deckId))deckId=s.decks[0]?.id||null;if(!s.fences.some(f=>f.id===fenceId))fenceId=s.fences[0]?.id||null;
  for(const el of $('#bdSiteProperties').querySelectorAll('input,select,textarea,button'))el.disabled=locked;
  for(const [id,key] of Object.entries(settings))set(id,s[key]);for(const [id,key] of Object.entries(materials))selectMaterial(id,s[key]);
  $('#siteDeckSupports').checked=s.deck_supports;$('#siteDeckFence').checked=s.deck_fence;$('#siteEntrySide').value=s.entry_side;
  const d=s.decks.find(d=>d.id===deckId),f=s.fences.find(f=>f.id===fenceId);
  for(const [id,items,selected] of [['siteDeckSelect',s.decks,deckId],['siteFenceSelect',s.fences,fenceId]]){const el=$('#'+id);el.replaceChildren(new Option(items.length?'Select':'None',''),...items.map(v=>new Option(v.name,v.id)));el.value=selected||'';}
  for(const [id,key] of Object.entries(deckFields)){set(id,d?(key==='name'?d.name:d.rect[key]):'');$('#'+id).disabled=locked||!d;}
  $('#btnDeckDelete').disabled=locked||!d;
  if(f){set('siteFencePoints',f.points.map(p=>`${p.x}, ${p.z}`).join('\n'));set('siteFenceName',f.name);set('siteRunHeight',f.height_m);set('siteRunBase',f.base_m);set('siteRunSpacing',f.post_spacing_m);$('#siteFenceClosed').checked=f.closed;selectMaterial('siteRunMaterial',f.material_id);}
  for(const id of ['btnFenceApply','btnFenceDelete'])$('#'+id).disabled=locked||!f;
  $('#siteFeedback').textContent=feedback||`${s.decks.length} deck outlines merge at touching edges. Fence runs stay independent of storeys. Site changes are included in object updates and GLB export.`;
  $('#siteFeedback').classList.toggle('warn',!!feedback);
 }
 function selectHit(hit){if(!hit.object.userData.site)return false;const b=current(),s=siteOf(b),p=hit.point,id=hit.object.userData.site_id;if(s.fences.some(f=>f.id===id))fenceId=id;else {const d=s.decks.find(d=>Math.abs(p.x-d.rect.x)<=d.rect.w/2+1e-6&&Math.abs(p.z-d.rect.z)<=d.rect.l/2+1e-6);if(d)deckId=d.id;}open();return true;}
 return {render,selectHit};
}
