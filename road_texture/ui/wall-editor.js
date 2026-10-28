import * as THREE from 'three';
import {roomPlan,mergeRoomsAtWall} from './plan-model.js';
import {partitionFromStroke,applyPartition} from './wall-model.js';
import {siteBoxes} from './site-model.js';
import {geometryError} from './room-geometry.js';
export function createWallEditor({state,pushUndo,changed,renderAll,renderMsg,cancelDrawing,scene,camera,controls,canvas,onPlane,baseOf,snapOptions,showError}){
 const $=s=>document.querySelector(s),preview=new THREE.Group();scene.add(preview);
 $('#bdLvBox').prepend($('#bdWallProperties'));
 let view=null,stroke=null,feedback='',lastMove=0;
 const current=()=>state().cur?.storeys[state().sel];
 function clear(){for(const child of preview.children){child.geometry.dispose();child.material.dispose();}preview.clear();}
 function cancel(render=true){clear();stroke=null;state().wallTool=false;if(view){camera.position.copy(view.position);camera.up.copy(view.up);camera.near=view.near;camera.far=view.far;camera.fov=view.fov;camera.updateProjectionMatrix();controls.target.copy(view.target);Object.assign(controls,view.controls);state().storeyVisibility=view.visibility;if(scene.fog&&view.fog){scene.fog.near=view.fog.near;scene.fog.far=view.fog.far;}$('#dcViewMode').textContent=view.label;document.querySelector('.dc-viewport-hint').textContent=view.hint;view=null;controls.update();}if(render)renderAll();}
 function begin(){
  const B=state(),s=current();if(B.exporting||!s||geometryError(B.cur))return;
  try{roomPlan(s);}catch(error){showError(error.message);return;}
  cancelDrawing();feedback='';B.openingId=null;B.wallTool=true;
  view={position:camera.position.clone(),up:camera.up.clone(),near:camera.near,far:camera.far,fov:camera.fov,fog:scene.fog?{near:scene.fog.near,far:scene.fog.far}:null,target:controls.target.clone(),visibility:B.storeyVisibility,label:$('#dcViewMode').textContent,hint:document.querySelector('.dc-viewport-hint').textContent,controls:{enableRotate:controls.enableRotate,enableDamping:controls.enableDamping,minPolarAngle:controls.minPolarAngle,maxPolarAngle:controls.maxPolarAngle,maxDistance:controls.maxDistance}};
  $('#dcViewMode').textContent='Plan · metres · front up';document.querySelector('.dc-viewport-hint').textContent='Drag: divide room · Right-drag: pan · Wheel: zoom';
  const r=s.footprint.rect,base=baseOf(B.cur.storeys,B.sel),distance=Math.max(12,Math.max(r.w,r.l)*1.65)*Math.tan(THREE.MathUtils.degToRad(camera.fov/2))/Math.tan(THREE.MathUtils.degToRad(2.5));camera.fov=5;if(scene.fog){scene.fog.near=distance*2;scene.fog.far=distance*4;}
  B.storeyVisibility='active';controls.enableDamping=false;controls.enableRotate=false;controls.minPolarAngle=0;controls.maxPolarAngle=.001;controls.maxDistance=Math.max(400,distance*4);
  controls.target.set(r.x,base,r.z);camera.up.set(0,1,0);camera.position.set(r.x,base+distance,r.z+.001);camera.near=.02;camera.far=Math.max(6000,distance*6);camera.updateProjectionMatrix();controls.update();
  const toggle=document.querySelector('[data-dc-panel="inspector"]');if(toggle?.getAttribute('aria-expanded')==='false')toggle.click();
  renderAll();$('#bdWallProperties').scrollIntoView({block:'nearest'});
 }
 $('#btnWalls').addEventListener('click',()=>state().wallTool?cancel():begin());
 $('#btnWallStart').addEventListener('click',begin);$('#btnWallDone').addEventListener('click',()=>cancel());
 $('#btnPartitionRemove').addEventListener('click',()=>{
  const B=state();if(!B.cur||B.exporting||B.draw||B.openingTool||B.wallTool)return;
  const copy=structuredClone(B.cur);
  try{const id=mergeRoomsAtWall(copy.storeys[B.sel],$('#sharedWallSelect').value,B.roomId);siteBoxes(copy);pushUndo();B.cur.storeys=copy.storeys;B.roomId=id;B.openingId=null;feedback='Partition removed. The selected room keeps its floor finish.';changed();}
  catch(error){feedback=error.message;showError(error.message);render();}
 });
 function pointerDown(e){
  const B=state();if(!B.wallTool||e.button!==0||e.target!==canvas)return false;
  e.preventDefault();e.stopPropagation();B.press=null;clear();
  const p=onPlane(e,baseOf(B.cur.storeys,B.sel));if(!p)return true;
  stroke={start:{x:p.x,z:p.z},storey_id:current().id,source:JSON.stringify(current()),snapshot:structuredClone(current()),draft:null,request:null};feedback='Drag horizontally or vertically. The preview extends to the room walls.';renderMsg();return true;
 }
 function candidate(e){
  if(!stroke)return;
  clear();const B=state(),p=onPlane(e,baseOf(B.cur.storeys,B.sel));if(!p)return;
  let request=null,valid=true;
  try{request=partitionFromStroke(stroke.snapshot,stroke.start,{x:p.x,z:p.z},{roomId:B.roomId,...snapOptions(e)});stroke.request=request;const draft=structuredClone(stroke.snapshot),result=applyPartition(draft,request);siteBoxes({...B.cur,storeys:B.cur.storeys.map(s=>s.id===draft.id?draft:s)});stroke.draft={storey:draft,result};feedback='Release to divide the room and its floor. Both rooms get independent floor finishes.';}
  catch(error){valid=false;stroke.draft=null;feedback=error.message;}
  if(request){const t=request.thickness,base=baseOf(B.cur.storeys,B.sel),s=stroke.snapshot,height=s.height_m;
   const mesh=new THREE.Mesh(new THREE.BoxGeometry(Math.abs(request.end.x-request.start.x)||t,height,Math.abs(request.end.z-request.start.z)||t),new THREE.MeshBasicMaterial({color:valid?0x4fe08a:0xf36e67,transparent:true,opacity:.55,depthTest:false,depthWrite:false}));mesh.position.set((request.start.x+request.end.x)/2,base+height/2,(request.start.z+request.end.z)/2);mesh.renderOrder=30;preview.add(mesh);
  }renderMsg();$('#wallDrawingFeedback').textContent=feedback;
 }
 function pointerMove(e){if(!state().wallTool||!stroke)return false;const now=performance.now();if(now-lastMove>32){lastMove=now;candidate(e);}return true;}
 function pointerUp(e){
  const B=state();if(!B.wallTool||!stroke)return false;
  candidate(e);const drawn=stroke;stroke=null;clear();
  if(current()?.id!==drawn.storey_id||JSON.stringify(current())!==drawn.source){feedback='The floor changed during drawing. Draw the wall again.';render();renderMsg();return true;}
  if(drawn.draft){pushUndo();B.cur.storeys[B.sel]=drawn.draft.storey;B.roomId=drawn.draft.result.room_ids[1];B.openingId=null;feedback='Room divided. Draw another wall, or finish drawing to choose each room’s floor finish.';changed();}
  else{showError(feedback);render();renderMsg();}
  return true;
 }
 function render(){const B=state(),s=current(),supported=!!s?.rooms.length&&!geometryError(B.cur),locked=B.exporting||!!B.draw||!!B.openingTool;
  $('#btnWalls').disabled=!supported||locked;$('#btnWalls').setAttribute('aria-pressed',String(!!B.wallTool));$('#bdWallProperties').hidden=!supported;
  $('#btnWallStart').hidden=!!B.wallTool;$('#btnWallDone').hidden=!B.wallTool;$('#btnWallStart').disabled=locked;$('#btnWallDone').disabled=B.exporting;
  $('#wallDrawingFeedback').textContent=feedback||'Draw inside a room to split it with a horizontal or vertical wall. Every resulting room has its own floor material.';
  $('#btnPartitionRemove').disabled=locked||B.wallTool||!$('#sharedWallSelect').value;
  if(stroke&&(s?.id!==stroke.storey_id||JSON.stringify(s)!==stroke.source)){stroke=null;clear();}
 }
 return {render,cancel,pointerDown,pointerMove,pointerUp,clearFeedback:()=>{feedback='';},message:()=>feedback||'Wall tool: drag inside a floor. Green is valid; red explains a conflict. Escape restores the previous view.'};
}
