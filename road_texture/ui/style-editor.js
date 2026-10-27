import {wallLabel} from './plan-model.js';
// Catalog interaction only. Stable design assignments live on walls and rooms.
import {getCatalog,getStyle,getMaterial,applyStyle,applyFinish} from './style-model.js';
import {rectangleRoom,geometryError} from './room-geometry.js';
export function createStyleEditor({state,pushUndo,changed,renderAll,cancelDrawing,showStyles}){
 const $=s=>document.querySelector(s);let target='all',lastStorey=null,feedback='';
 const current=()=>state().cur?.storeys[state().sel];
 const selected=s=>s?.rooms.find(r=>r.id===state().roomId)||s?.rooms[0];
 function supported(){const s=current();try{return s && !geometryError(state().cur) && rectangleRoom(s)?s:null;}catch(_){return null;}}
 function commit(action){
  const s=supported();if(!s || state().exporting || state().draw || state().openingTool||state().wallTool)return;
  const copy=structuredClone(s);
  try{action(copy);if(JSON.stringify(copy)===JSON.stringify(s))return;pushUndo();state().cur.storeys[state().sel]=copy;feedback='';changed();}
  catch(error){feedback=error.message;render();}
 }
 const cards=$('#dcStyleCards');
 for(const style of getCatalog().styles){
  const button=document.createElement('button');button.type='button';button.className='dc-style-card';button.dataset.style=style.id;button.setAttribute('aria-pressed','false');
  const outside=getMaterial(style.materials.exterior),inside=getMaterial(style.materials.interior),floor=getMaterial(style.materials.floor);
  button.innerHTML=`<div class="dc-style-preview"><span class="dc-style-outside"></span><span class="dc-style-inside"></span><span class="dc-style-floor"></span></div><b></b><small></small>`;
  button.querySelector('b').textContent=style.name;button.querySelector('small').textContent='Walls · corners · opening frames';
  for(const [key,m] of Object.entries({outside,inside,floor}))button.querySelector('.dc-style-'+key).style.backgroundImage=`url('/${m.image}')`;
  button.addEventListener('click',()=>commit(s=>applyStyle(s,style.id,selected(s).id)));cards.append(button);
 }
 for(const [id,role] of [['finishInterior','interior'],['finishExterior','exterior'],['finishFloor','floor']]){
  const el=$('#'+id);el.add(new Option('Default',''));for(const m of getCatalog().materials)if(m.roles.includes(role))el.add(new Option(m.name,m.id));
  el.addEventListener('change',()=>{if(el.value!=='__mixed')commit(s=>applyFinish(s,role,el.value || null,target,selected(s).id));});
 }
 $('#finishTarget').addEventListener('change',e=>{target=e.target.value;feedback='';render();});
 $('#btnFinishReset').addEventListener('click',()=>commit(s=>{selected(s).style_id=null;applyFinish(s,'floor',null,'all',selected(s).id);applyFinish(s,'interior',null,'all',selected(s).id);applyFinish(s,'exterior',null,'all',selected(s).id);}));
 $('#btnStyles').addEventListener('click',()=>{cancelDrawing();showStyles();$('#bdFinishProperties').scrollIntoView({block:'nearest'});renderAll();});
 function displayValue(el,value){
  [...el.options].filter(o=>o.dataset.temporary).forEach(o=>o.remove());
  if(value==='__mixed'){const option=new Option('Mixed finishes','__mixed');option.disabled=true;option.dataset.temporary='true';el.add(option);}
  else if(value && !getMaterial(value)){const option=new Option('Unavailable: '+value,value);option.dataset.temporary='true';el.add(option);}
  el.value=value || '';
 }
 function render(){
  const s=supported(),B=state(),locked=!s || B.exporting || !!B.draw || !!B.openingTool||B.wallTool;
  $('#btnStyles').disabled=!s || B.exporting;
  $('#bdFinishProperties').hidden=!s;
  for(const button of cards.children){button.disabled=locked;button.setAttribute('aria-pressed',String(selected(s)?.style_id===button.dataset.style));}
  if(!s)return;
  if(lastStorey!==s.id+selected(s).id){lastStorey=s.id+selected(s).id;target='all';}
  const select=$('#finishTarget'),signature=selected(s).id+':'+s.walls.map(w=>w.id).join('|')+':'+s.rooms.map(r=>r.name).join('|');
  if(select.dataset.signature!==signature){select.replaceChildren(new Option('All room walls','all'));rectangleRoom(s,selected(s).id).walls.forEach((w,i)=>select.add(new Option(s.rooms.length===1&&s.walls.length===4?['Front wall','Right wall','Back wall','Left wall'][i]:wallLabel(s,w),w.id)));select.dataset.signature=signature;}
  if(target!=='all' && !s.walls.some(w=>w.id===target))target='all';select.value=target;select.disabled=locked;
  const walls=s.walls.filter(w=>selected(s).boundary.some(e=>e.wall_id===w.id)&&(target==='all'||w.id===target));
  const value=side=>{const values=[...new Set(walls.filter(w=>side==='left'||s.rooms.filter(r=>r.boundary.some(e=>e.wall_id===w.id)).length===1).map(w=>w.materials[(side==='left')!==selected(s).boundary.find(e=>e.wall_id===w.id).reversed?'left':'right'] || ''))];return values.length===1?values[0]:'__mixed';};
  displayValue($('#finishInterior'),value('left'));displayValue($('#finishExterior'),value('right'));displayValue($('#finishFloor'),selected(s).materials.floor);
  for(const id of ['finishInterior','finishExterior','finishFloor','btnFinishReset'])$('#'+id).disabled=locked;
  const style=getStyle(selected(s).style_id);
  $('#finishStyleName').textContent=style?style.name+' · Starter architecture':selected(s).style_id?'Unavailable style: '+selected(s).style_id:'Custom finishes · no modular trim';
  const refs=s.walls.flatMap(w=>Object.values(w.materials)).concat(selected(s).materials.floor).filter(Boolean);
  const missing=refs.filter(id=>!getMaterial(id));
  $('#finishFeedback').textContent=feedback || (missing.length?'Unavailable finishes are preserved with neutral preview: '+[...new Set(missing)].join(', '):'Interior and floor apply to the selected room. Exterior skips shared partitions; select the neighboring room to finish the other side.');
 }
 return {render};
}
