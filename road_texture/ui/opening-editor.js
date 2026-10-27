import {wallLabel} from './plan-model.js';
// DOM and placement adapter for hosted openings; design rules live in opening-model.js.
import * as THREE from 'three';
import { rectangleRoom,geometryError } from './room-geometry.js';
import { createOpening,addOpening,updateOpening,duplicateOpening,validateOpenings,wallBox } from './opening-model.js';
const WALL_NAMES=['Front','Right','Back','Left'];
export function createOpeningEditor({state,pushUndo,changed,renderAll,renderMsg,cancelDrawing,hitAt,scene,baseOf,snapStation}) {
  const $=s=>document.querySelector(s), preview=new THREE.Group(); scene.add(preview);
  $('#bdLvBox').prepend($('#bdOpeningProperties'));
  let feedback='',hoverHint='';
  const clearPreview=()=>{for(const child of preview.children){child.geometry.dispose();child.material.dispose();}preview.clear();};
  const current=()=>state().cur?.storeys[state().sel];
  const selected=()=>current()?.openings.find(o=>o.id===state().openingId);
  function cancel(){clearPreview();state().openingTool=null;hoverHint='';feedback='';}
  function begin(kind){
    const s=current(); if(!s || geometryError(state().cur) || !rectangleRoom(s) || state().exporting) return;
    cancelDrawing();state().openingTool=kind;state().openingId=null;feedback='';hoverHint='';renderAll();
  }
  $('#btnDoor').addEventListener('click',()=>begin('door'));
  $('#btnWindow').addEventListener('click',()=>begin('window'));
  function candidate(event){
    const hit=hitAt(event);if(!hit)throw new Error('Point at a room wall.');
    const i=hit.object.userData.level,s=state().cur?.storeys[i],wall=s?.walls.find(w=>w.id===hit.object.userData.wall_id);
    if(!wall || !rectangleRoom(s))throw new Error('Point at a room wall.');
    const length=Math.hypot(wall.end.x-wall.start.x,wall.end.z-wall.start.z),dx=(wall.end.x-wall.start.x)/length,dz=(wall.end.z-wall.start.z)/length;
    const o=createOpening(state().openingTool,wall.id,0);o.id='op_preview';
    o.offset_m=snapStation((hit.point.x-wall.start.x)*dx+(hit.point.z-wall.start.z)*dz-o.width_m/2,event);
    return {storey:s,index:i,wall,opening:o};
  }
  function pointerMove(event){
    if(!state().openingTool)return;
    clearPreview();
    try{
      const c=candidate(event);let valid=true;
      try{validateOpenings({...c.storey,openings:[...c.storey.openings,c.opening]});hoverHint='Click to place. Escape cancels.';}catch(error){valid=false;hoverHint=error.message;}
      const bounds=wallBox(c.wall,c.opening.offset_m,c.opening.offset_m+c.opening.width_m,baseOf(state().cur.storeys,c.index)+c.opening.sill_m,baseOf(state().cur.storeys,c.index)+c.opening.sill_m+c.opening.height_m,c.wall.thickness_m+.04);
      const [x0,x1,y0,y1,z0,z1]=bounds;
      const mesh=new THREE.Mesh(new THREE.BoxGeometry(x1-x0,y1-y0,z1-z0),new THREE.MeshBasicMaterial({color:valid?0x4fe08a:0xf36e67,wireframe:true,depthTest:false,transparent:true,opacity:.95}));
      mesh.position.set((x0+x1)/2,(y0+y1)/2,(z0+z1)/2);mesh.renderOrder=20;preview.add(mesh);
    }catch(error){hoverHint=error.message;}
    renderMsg();
  }
  function place(event){
    if(!state().openingTool)return false;
    try{
      const c=candidate(event),o={...c.opening,id:createOpening(state().openingTool,c.wall.id,c.opening.offset_m).id};
      validateOpenings({...c.storey,openings:[...c.storey.openings,o]});
      pushUndo();addOpening(c.storey,o);state().sel=c.index;state().openingId=o.id;cancel();changed();
    }catch(error){feedback=error.message;hoverHint=error.message;renderMsg();render();}
    return true;
  }
  function selectHit(hit){
    const B=state();B.sel=hit.object.userData.level;B.openingId=hit.object.userData.opening_id || null;const s=current(),wallId=hit.object.userData.wall_id;B.roomId=hit.object.userData.room_id || (s.rooms.find(r=>r.id===B.roomId&&r.boundary.some(e=>e.wall_id===wallId))||s.rooms.find(r=>r.boundary.some(e=>e.wall_id===wallId)))?.id || s.rooms[0]?.id;feedback='';
  }
  function mutate(action,checkpoint=true){
    const B=state(),s=current();if(!s || B.draw || B.exporting || B.openingTool)return;
    const copy=structuredClone(s);
    try{
      const id=action(copy);validateOpenings(copy);
      if(checkpoint)pushUndo();B.cur.storeys[B.sel]=copy;if(id!==undefined)B.openingId=id;
      feedback='';changed();
    }catch(error){showError(error.message);}
  }
  function showError(message){feedback=message;renderMsg();render();}
  const fields={openingOffset:'offset_m',openingWidth:'width_m',openingHeight:'height_m',openingSill:'sill_m'};
  for(const [id,key] of Object.entries(fields)){
    const el=$('#'+id);el.addEventListener('focus',pushUndo);
    el.addEventListener('input',()=>{const v=parseFloat(el.value);if(Number.isFinite(v))mutate(s=>{updateOpening(s,state().openingId,{[key]:v});},false);});
    el.addEventListener('blur',render);
  }
  for(const [id,key] of [['openingWall','wall_id'],['openingFacing','facing']])$('#'+id).addEventListener('change',event=>mutate(s=>{updateOpening(s,state().openingId,{[key]:event.target.value});}));
  $('#openingSelect').addEventListener('change',event=>{cancel();state().openingId=event.target.value || null;renderAll();});
  $('#btnOpeningFlip').addEventListener('click',()=>mutate(s=>{const o=selected();if(o)updateOpening(s,o.id,{facing:o.facing==='left'?'right':'left'});}));
  $('#btnOpeningCopy').addEventListener('click',()=>mutate(s=>duplicateOpening(s,state().openingId)));
  $('#btnOpeningDelete').addEventListener('click',()=>mutate(s=>{s.openings=s.openings.filter(o=>o.id!==state().openingId);return null;}));
  function render(){
    const B=state(),s=current();let room=null;
    try{room=s && !geometryError(B.cur)?rectangleRoom(s):null;}catch(_){}
    const locked=!!B.draw || B.exporting || !room;
    for(const kind of ['door','window']){
      const button=$('#btn'+kind[0].toUpperCase()+kind.slice(1));button.disabled=locked;button.setAttribute('aria-pressed',String(B.openingTool===kind));
    }
    $('#bdOpeningProperties').hidden=!room;
    if(!room){if(B.openingTool)cancel();return;}
    const o=selected();if(!o)B.openingId=null;
    $('#openingDetails').hidden=!o;
    const picker=$('#openingSelect');
    const signature=s.rooms.map(r=>r.name).join('|')+s.openings.map(o=>`${o.id}:${o.kind}:${o.wall_id}:${o.offset_m}`).join('|');
    if(picker.dataset.signature!==signature){
      picker.replaceChildren(new Option('Select an opening',''));
      s.openings.forEach((o,i)=>picker.add(new Option(`${i+1}. ${o.kind==='door'?'Door':'Window'} · ${wallLabel(s,s.walls.find(w=>w.id===o.wall_id))} · ${+o.offset_m.toFixed(2)} m`,o.id)));
      picker.dataset.signature=signature;
    }
    picker.value=o?.id || '';picker.disabled=locked || !!B.openingTool;
    const wallPicker=$('#openingWall'),wallSignature=s.walls.map(w=>w.id).join('|');
    if(wallPicker.dataset.signature!==wallSignature+':'+s.rooms.map(r=>r.name).join('|')){wallPicker.replaceChildren();s.walls.forEach((wall,i)=>wallPicker.add(new Option(wallLabel(s,wall),wall.id)));wallPicker.dataset.signature=wallSignature+':'+s.rooms.map(r=>r.name).join('|');}
    wallPicker.value=o?.wall_id || '';wallPicker.disabled=locked || !o || !!B.openingTool;
    for(const [id,key] of Object.entries(fields)){
      const el=$('#'+id);el.disabled=locked || !o || !!B.openingTool || (key==='sill_m' && o.kind==='door');
      if(document.activeElement!==el)el.value=o?o[key]:'';
    }
    $('#openingFacing').value=o?.facing || 'left';$('#openingFacing').disabled=locked || !o || !!B.openingTool;
    for(const id of ['btnOpeningFlip','btnOpeningCopy','btnOpeningDelete'])$('#'+id).disabled=locked || !o || !!B.openingTool;
    $('#openingFeedback').textContent=feedback || (B.openingTool?'Point at a wall: green preview is valid, red explains a conflict.':o?(o.kind==='door'?'Door is shown open at 90°. Facing chooses the side it opens toward.':'Window has a frame and a transparent glass pane.'):'Choose Door or Window, then click a room wall. Select frames or use this list to edit an opening.');
    $('#openingFeedback').classList.toggle('warn',!!feedback);
  }
  return {render,cancel,pointerMove,place,selectHit,showError,leave:()=>{clearPreview();hoverHint='';renderMsg();},clearError:()=>{feedback='';},message:()=>state().openingTool?`${state().openingTool==='door'?'Door':'Window'} tool · ${hoverHint || 'Point at a wall; click to place. Escape cancels.'}`:feedback || null};
}
