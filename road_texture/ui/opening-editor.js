import {wallLabel,roomPlan} from './plan-model.js';
// DOM and placement adapter for hosted openings; design rules live in opening-model.js.
import * as THREE from 'three';
import { rectangleRoom,geometryError } from './room-geometry.js';
import { createOpening,addOpening,updateOpening,duplicateOpening,validateOpenings,wallBox,openingOffsetAtPoint,draggedOpeningOffset } from './opening-model.js';
const WALL_NAMES=['Front','Right','Back','Left'];
export function createOpeningEditor({state,pushUndo,changed,renderAll,renderMsg,cancelDrawing,hitAt,scene,controls,onPlane,baseOf,snapStation,clearArchitectureSelection}) {
  const $=s=>document.querySelector(s), preview=new THREE.Group(),guide=new THREE.Group(); scene.add(preview,guide);
  $('#bdLvBox').prepend($('#bdOpeningProperties'));
  let pendingFacing='left',feedback='',hoverHint='',placement=null,drag=null,lastDrag=0;
  const clearPreview=()=>{for(const child of preview.children){child.geometry.dispose();child.material.dispose();}preview.clear();};
  const current=()=>state().cur?.storeys[state().sel];
  const selected=()=>current()?.openings.find(o=>o.id===state().openingId);
  const clearGuide=()=>{for(const child of guide.children){child.geometry.dispose();child.material.dispose();}guide.clear();};
  function showProperties(){const toggle=document.querySelector('[data-dc-panel="inspector"]');if(toggle?.getAttribute('aria-expanded')==='false')toggle.click();$('#bdOpeningProperties').scrollIntoView({block:'start'});}
  function cancel(){clearPreview();clearGuide();if(drag)controls.enabled=drag.controlsEnabled;drag=null;placement=null;state().openingDragging=false;state().openingTool=null;hoverHint='';feedback='';}
  function boxPreview(wall,o,index,valid,group=preview,colour=null){const base=baseOf(state().cur.storeys,index),b=wallBox(wall,o.offset_m,o.offset_m+o.width_m,base+o.sill_m,base+o.sill_m+o.height_m,wall.thickness_m+.04),mesh=new THREE.Mesh(new THREE.BoxGeometry(b[1]-b[0],b[3]-b[2],b[5]-b[4]),new THREE.MeshBasicMaterial({color:colour??(valid?0x4fe08a:0xf36e67),wireframe:true,depthTest:false,transparent:true,opacity:.95}));mesh.position.set((b[0]+b[1])/2,(b[2]+b[3])/2,(b[4]+b[5])/2);mesh.renderOrder=20;group.add(mesh);
    if(group===preview&&o.kind){const dx=wall.end.x-wall.start.x,dz=wall.end.z-wall.start.z,n=Math.hypot(dx,dz),side=o.facing==='right'?-1:1,cx=wall.start.x+dx/n*(o.offset_m+o.width_m/2),cz=wall.start.z+dz/n*(o.offset_m+o.width_m/2),nx=-dz/n*side,nz=dx/n*side,tip=[cx+nx*.8,base+.08,cz+nz*.8],points=[[cx,base+.08,cz],tip,[tip[0]-nx*.25+dx/n*.15,base+.08,tip[2]-nz*.25+dz/n*.15],tip,[tip[0]-nx*.25-dx/n*.15,base+.08,tip[2]-nz*.25-dz/n*.15]];const arrow=new THREE.Line(new THREE.BufferGeometry().setFromPoints(points.map(p=>new THREE.Vector3(...p))),new THREE.LineBasicMaterial({color:valid?0x4fe08a:0xf36e67,depthTest:false}));arrow.renderOrder=21;group.add(arrow);}
  }
  function begin(kind,options={}){
    const s=current();if(!s||geometryError(state().cur)||!rectangleRoom(s)||state().exporting)return false;
    const old=options.moveId?s.openings.find(o=>o.id===options.moveId):null;
    if(options.moveId&&!old)return false;
    const w=options.wallId?s.walls.find(w=>w.id===options.wallId):null;
    if(options.wallId&&!w)return false;
    cancelDrawing();clearArchitectureSelection?.();state().openingTool=kind;state().openingId=old?.id||null;
    placement=options.wallId?{storeyId:s.id,wallId:w.id,shared:!!options.shared,moveId:old?.id,source:old?JSON.stringify(s):null}:null;
    if(w){boxPreview(w,{offset_m:0,width_m:Math.hypot(w.end.x-w.start.x,w.end.z-w.start.z),sill_m:0,height_m:s.height_m},state().sel,true,guide,0x64bdff);hoverHint='Click along the highlighted wall to choose the opening position.';}
    feedback='';renderAll();showProperties();return true;
  }
  function beginSharedDoor(wallId){try{const s=current();if(roomPlan(s).uses.get(wallId)?.length!==2)throw new Error('Select a shared wall first.');return begin('door',{wallId,shared:true});}catch(e){showError(e.message);return false;}}
  $('#btnDoor').addEventListener('click',()=>begin('door'));$('#btnWindow').addEventListener('click',()=>begin('window'));
  $('#btnOpeningMove').addEventListener('click',()=>{const o=selected();if(o)begin(o.kind,{wallId:o.wall_id,moveId:o.id});});
  function candidate(event){
    const B=state(),hit=hitAt(event);let index,storey,wall,p;
    if(placement){
      index=B.cur.storeys.findIndex(s=>s.id===placement.storeyId);storey=B.cur.storeys[index];wall=storey?.walls.find(w=>w.id===placement.wallId);
      if(!wall)throw new Error('The selected wall changed. Choose a wall again.');
      if(placement.source&&JSON.stringify(storey)!==placement.source)throw new Error('The floor changed during repositioning. Cancel and try again.');
      if(placement.shared&&roomPlan(storey).uses.get(wall.id)?.length!==2)throw new Error('Choose a shared wall again.');
      if(hit?.object.userData.level===index&&hit.object.userData.wall_id===wall.id)p=hit.point;
      else{p=onPlane(event,baseOf(B.cur.storeys,index));if(!p)throw new Error('Point at the highlighted wall.');const n=Math.hypot(wall.end.x-wall.start.x,wall.end.z-wall.start.z),distance=Math.abs((p.x-wall.start.x)*(wall.end.z-wall.start.z)-(p.z-wall.start.z)*(wall.end.x-wall.start.x))/n;if(distance>Math.max(.3,wall.thickness_m))throw new Error('Point at the highlighted wall to choose the position.');}
    }else{
      if(!hit)throw new Error('Point at a room wall.');index=hit.object.userData.level;storey=B.cur?.storeys[index];wall=storey?.walls.find(w=>w.id===hit.object.userData.wall_id);p=hit.point;
      if(!wall||!rectangleRoom(storey))throw new Error('Point at a room wall.');
    }
    const opening=placement?.moveId?structuredClone(storey.openings.find(o=>o.id===placement.moveId)):createOpening(B.openingTool,wall.id,0);if(!placement?.moveId){opening.id='op_preview';opening.facing=pendingFacing;}else if(placement.facing)opening.facing=placement.facing;
    opening.offset_m=openingOffsetAtPoint(wall,p,opening.width_m,v=>snapStation(v,event));return {storey,index,wall,opening};
  }
  function validated(c){const copy=structuredClone(c.storey);if(placement?.moveId)updateOpening(copy,c.opening.id,{offset_m:c.opening.offset_m,facing:c.opening.facing});else addOpening(copy,c.opening);return copy;}
  function pointerMove(event){
    if(!state().openingTool)return;clearPreview();
    try{const c=candidate(event);let valid=true;try{validated(c);hoverHint='Click to place here. Escape cancels.';}catch(e){valid=false;hoverHint=e.message;}boxPreview(c.wall,c.opening,c.index,valid);}catch(e){hoverHint=e.message;}
    $('#openingFeedback').textContent=hoverHint;renderMsg();
  }
  function place(event){
    if(!state().openingTool)return false;
    try{const c=candidate(event);if(!placement?.moveId)c.opening.id=createOpening(state().openingTool,c.wall.id,c.opening.offset_m).id;const copy=validated(c);pushUndo();state().cur.storeys[c.index]=copy;state().sel=c.index;state().openingId=c.opening.id;cancel();changed();showProperties();}
    catch(e){feedback=e.message;hoverHint=e.message;renderMsg();render();}return true;
  }
  function pointerDown(event){
    const B=state();if(event.button!==0||B.draw||B.exporting||B.wallTool||B.featureTool||B.stairTool||B.stairDragging||!event.target.matches('canvas'))return false;
    const hit=hitAt(event),id=hit?.object.userData.opening_id;if(!id)return false;const index=hit.object.userData.level,s=B.cur.storeys[index],o=s?.openings.find(o=>o.id===id),wall=s?.walls.find(w=>w.id===o?.wall_id);if(!wall)return false;
    if(event.ctrlKey||event.metaKey){event.preventDefault();B.press=null;cancel();pushUndo();s.openings=s.openings.filter(v=>v.id!==id);B.openingId=null;changed();return true;}
    if(B.openingTool)cancel();
    const p=onPlane(event,hit.point.y);if(!p)return false;event.preventDefault();event.stopPropagation();B.press=null;clearArchitectureSelection?.();B.sel=index;B.openingId=id;B.openingDragging=true;
    drag={storeyId:s.id,index,source:JSON.stringify(s),opening:structuredClone(o),wall,start:{x:p.x,z:p.z},plane:hit.point.y,client:[event.clientX,event.clientY],controlsEnabled:controls.enabled,draft:null};controls.enabled=false;feedback='Drag along the host wall to move this opening.';renderAll();return true;
  }
  function dragCandidate(event){if(!drag)return;clearPreview();const p=onPlane(event,drag.plane);if(!p)return;const o={...drag.opening,offset_m:draggedOpeningOffset(drag.wall,drag.opening,drag.start,p,v=>snapStation(v,event))};let valid=true;
    try{const s=state().cur.storeys[drag.index];if(s?.id!==drag.storeyId||JSON.stringify(s)!==drag.source)throw new Error('The floor changed while moving this opening. Try again.');const copy=structuredClone(s);updateOpening(copy,o.id,{offset_m:o.offset_m});drag.draft=copy;feedback='Release to move here.';}catch(e){valid=false;drag.draft=null;feedback=e.message;}
    boxPreview(drag.wall,o,drag.index,valid);$('#openingFeedback').textContent=feedback;
  }
  function dragMove(event){if(!drag)return false;const now=performance.now();if(now-lastDrag>32){lastDrag=now;dragCandidate(event);}return true;}
  function dragUp(event){if(!drag)return false;dragCandidate(event);const done=drag;drag=null;controls.enabled=done.controlsEnabled;state().openingDragging=false;clearPreview();
    if(Math.hypot(event.clientX-done.client[0],event.clientY-done.client[1])<4){feedback='';renderAll();showProperties();return true;}
    const s=state().cur.storeys[done.index];if(done.draft&&s?.id===done.storeyId&&JSON.stringify(s)===done.source){pushUndo();state().cur.storeys[done.index]=done.draft;feedback='';changed();showProperties();}else{showError(feedback);renderAll();}return true;
  }
  function selectHit(hit){
    const B=state();clearArchitectureSelection?.();B.sel=hit.object.userData.level;B.openingId=hit.object.userData.opening_id || null;const s=current(),wallId=hit.object.userData.wall_id;B.roomId=hit.object.userData.room_id || (s.rooms.find(r=>r.id===B.roomId&&r.boundary.some(e=>e.wall_id===wallId))||s.rooms.find(r=>r.boundary.some(e=>e.wall_id===wallId)))?.id || s.rooms[0]?.id;feedback='';
  }
  function mutate(action,checkpoint=true){
    const B=state(),s=current();if(!s || B.draw || B.exporting || B.openingTool || B.openingDragging)return;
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
    const locked=!!B.draw || !!B.openingDragging || B.exporting || !room;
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
    for(const id of ['btnOpeningMove','btnOpeningFlip','btnOpeningCopy','btnOpeningDelete'])$('#'+id).disabled=locked || !o || !!B.openingTool;
    $('#openingFeedback').textContent=feedback || (B.openingTool?(placement?'Click along the highlighted wall to choose the position. Green is valid; Escape cancels.':'Point at a wall: green preview is valid, red explains a conflict.'):o?(o.kind==='door'?'Drag the door frame along its wall, use Move opening, or edit Distance from wall start. Facing chooses its swing side.':'Window has a frame and a transparent glass pane.'):'Choose Door or Window, then click a room wall. Select frames or use this list to edit an opening.');
    $('#openingFeedback').classList.toggle('warn',!!feedback);
  }
  return {flipPending:()=>{if(placement?.moveId){const facing=placement.facing||current()?.openings.find(o=>o.id===placement.moveId)?.facing||'left';placement.facing=facing==='left'?'right':'left';}else pendingFacing=pendingFacing==='left'?'right':'left';},render,cancel,beginSharedDoor,pointerDown,dragMove,dragUp,pointerMove,place,selectHit,showError,leave:()=>{clearPreview();hoverHint='';renderMsg();},clearError:()=>{feedback='';},message:()=>state().openingTool?`${state().openingTool==='door'?'Door':'Window'} tool · ${hoverHint || 'Point at a wall; click to place. Escape cancels.'}`:feedback || null};
}
