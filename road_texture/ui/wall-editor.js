import * as THREE from 'three';
import {roomPlan,mergeRoomsAtWall} from './plan-model.js';
import {partitionFromStroke,roomDragFromStroke,applyPartition} from './wall-model.js';
import {siteBoxes} from './site-model.js';
import {geometryError} from './room-geometry.js';
export function createWallEditor({state,pushUndo,changed,renderAll,renderMsg,cancelDrawing,scene,camera,controls,canvas,onPlane,hitAt,baseOf,snapOptions,showError}){
 const $=s=>document.querySelector(s),preview=new THREE.Group();scene.add(preview);
 $('#bdLvBox').prepend($('#bdWallProperties'));
 let view=null,stroke=null,feedback='',lastMove=0,viewMode='top',freePose=null;
 const current=()=>state().cur?.storeys[state().sel];
 function clear(){for(const child of preview.children){child.geometry.dispose();child.material.dispose();}preview.clear();}
 function stopStroke(){if(stroke)controls.enabled=stroke.controlsEnabled;stroke=null;clear();}
 function restoreView(keep=false){if(!view)return;const saved=view;camera.position.copy(view.position);camera.up.copy(view.up);Object.assign(camera,{near:view.near,far:view.far,fov:view.fov});camera.updateProjectionMatrix();controls.target.copy(view.target);Object.assign(controls,view.controls);state().storeyVisibility=view.visibility;if(scene.fog&&view.fog)Object.assign(scene.fog,view.fog);$('#dcViewMode').textContent=view.label;document.querySelector('.dc-viewport-hint').textContent=view.hint;view=keep?saved:null;controls.update();}
 function cancel(render=true){stopStroke();state().wallTool=false;restoreView();if(render)renderAll();}
 function topView(){
  if(viewMode==='free')freePose={position:camera.position.clone(),up:camera.up.clone(),target:controls.target.clone(),fov:camera.fov};
  const B=state(),r=current().footprint.rect,base=baseOf(B.cur.storeys,B.sel),distance=Math.max(12,Math.max(r.w,r.l)*1.65)*Math.tan(THREE.MathUtils.degToRad(view.fov/2))/Math.tan(THREE.MathUtils.degToRad(2.5));camera.fov=5;if(scene.fog)Object.assign(scene.fog,{near:distance*2,far:distance*4});
  B.storeyVisibility='active';Object.assign(controls,{enableDamping:false,enableRotate:false,minPolarAngle:0,maxPolarAngle:.001,maxDistance:Math.max(400,distance*4)});controls.target.set(r.x,base,r.z);camera.up.set(0,1,0);camera.position.set(r.x,base+distance,r.z+.001);camera.near=.02;camera.far=Math.max(6000,distance*6);camera.updateProjectionMatrix();controls.update();viewMode='top';$('#dcViewMode').textContent='Plan · walls · front up';document.querySelector('.dc-viewport-hint').textContent='Click two points or drag · Escape: cancel · Wheel: zoom';
 }
 function freeView(){restoreView(true);if(freePose){camera.position.copy(freePose.position);camera.up.copy(freePose.up);camera.fov=freePose.fov;camera.updateProjectionMatrix();controls.target.copy(freePose.target);controls.update();}state().storeyVisibility='active';controls.enableRotate=true;viewMode='free';$('#dcViewMode').textContent='Free view · walls';document.querySelector('.dc-viewport-hint').textContent='Drag empty space: orbit · Drag floor or wall: draw · Right-drag: pan';}
 $('#btnWallView').addEventListener('click',()=>{if(!state().wallTool||stroke)return;if(viewMode==='top')freeView();else topView();renderAll();});

 function begin(){
  const B=state(),s=current();if(B.exporting||!s||geometryError(B.cur))return;
  try{roomPlan(s);}catch(error){showError(error.message);return;}
  cancelDrawing();feedback='';B.openingId=null;B.wallTool=true;
  view={position:camera.position.clone(),up:camera.up.clone(),near:camera.near,far:camera.far,fov:camera.fov,fog:scene.fog?{near:scene.fog.near,far:scene.fog.far}:null,target:controls.target.clone(),visibility:B.storeyVisibility,label:$('#dcViewMode').textContent,hint:document.querySelector('.dc-viewport-hint').textContent,controls:{enableRotate:controls.enableRotate,enableDamping:controls.enableDamping,minPolarAngle:controls.minPolarAngle,maxPolarAngle:controls.maxPolarAngle,maxDistance:controls.maxDistance}};
  viewMode='top';freePose=null;topView();
  const toggle=document.querySelector('[data-dc-panel="inspector"]');if(toggle?.getAttribute('aria-expanded')==='false')toggle.click();
  renderAll();$('#bdWallProperties').scrollIntoView({block:'nearest'});
 }
 $('#wallDrawingMode').addEventListener('change',()=>{stopStroke();feedback='';render();});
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
  if(stroke?.waiting){e.preventDefault();e.stopPropagation();stroke.waiting=false;stroke.finishing=true;return true;}
  const hit=viewMode==='free'?hitAt(e):null;if(viewMode==='free'&&(!hit||hit.object.userData.level!==B.sel))return false;
  e.preventDefault();e.stopPropagation();B.press=null;clear();
  const p=hit?.object.userData.wall_id?hit.point:onPlane(e,baseOf(B.cur.storeys,B.sel));if(!p)return true;
  stroke={controlsEnabled:controls.enabled,start:{x:p.x,z:p.z},storey_id:current().id,source:JSON.stringify(current()),snapshot:structuredClone(current()),draft:null,request:null,client:[e.clientX,e.clientY],waiting:false,finishing:false};controls.enabled=false;feedback=$('#wallDrawingMode').value==='room'?'Drag diagonally from the wall or corner into the floor.':'Drag horizontally or vertically. The preview extends to the room walls.';renderMsg();return true;
 }
 function candidate(e){
  if(!stroke)return;
  clear();const B=state(),p=onPlane(e,baseOf(B.cur.storeys,B.sel));if(!p)return;
  let request=null,valid=true;
  try{request=(e.shiftKey||$('#wallDrawingMode').value==='room'?roomDragFromStroke:partitionFromStroke)(stroke.snapshot,stroke.start,{x:p.x,z:p.z},{roomId:B.roomId,...snapOptions(e)});stroke.request=request;const draft=structuredClone(stroke.snapshot),result=applyPartition(draft,request);siteBoxes({...B.cur,storeys:B.cur.storeys.map(s=>s.id===draft.id?draft:s)});stroke.draft={storey:draft,result};feedback=`Release to add ${request.new_wall_count||1} wall${request.new_wall_count===1?'':'s'} and a separate room floor.`;}
  catch(error){valid=false;stroke.draft=null;feedback=error.message;}
  if(request){const t=request.thickness,base=baseOf(B.cur.storeys,B.sel),s=stroke.snapshot,height=s.height_m;
   for(const edge of request.segments||[request]){
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(Math.abs(edge.end.x-edge.start.x)||t,height,Math.abs(edge.end.z-edge.start.z)||t),new THREE.MeshBasicMaterial({color:valid?0x4fe08a:0xf36e67,transparent:true,opacity:.55,depthTest:false,depthWrite:false}));mesh.position.set((edge.start.x+edge.end.x)/2,base+height/2,(edge.start.z+edge.end.z)/2);mesh.renderOrder=30;preview.add(mesh);
   }
   if(request.rect){const r=request.rect,mesh=new THREE.Mesh(new THREE.BoxGeometry(Math.max(.001,r.w),.025,Math.max(.001,r.l)),new THREE.MeshBasicMaterial({color:valid?0x4fe08a:0xf36e67,transparent:true,opacity:.24,depthTest:false,depthWrite:false}));mesh.position.set(r.x,base+.02,r.z);mesh.renderOrder=29;preview.add(mesh);}

  }renderMsg();$('#wallDrawingFeedback').textContent=feedback;
 }
 function pointerMove(e){if(!state().wallTool||!stroke)return false;const now=performance.now();if(now-lastMove>32){lastMove=now;candidate(e);}return true;}
 function pointerUp(e){
  const B=state();if(!B.wallTool||!stroke)return false;
  if(!stroke.finishing&&Math.hypot(e.clientX-stroke.client[0],e.clientY-stroke.client[1])<4){stroke.waiting=true;feedback='Move the pointer to preview, then click to finish. Press Escape to cancel.';renderMsg();$('#wallDrawingFeedback').textContent=feedback;return true;}
  candidate(e);const drawn=stroke;controls.enabled=drawn.controlsEnabled;stroke=null;clear();
  if(current()?.id!==drawn.storey_id||JSON.stringify(current())!==drawn.source){feedback='The floor changed during drawing. Draw the wall again.';render();renderMsg();return true;}
  if(drawn.draft){pushUndo();B.cur.storeys[B.sel]=drawn.draft.storey;B.roomId=drawn.draft.result.room_ids[1];B.openingId=null;feedback='Room divided. Drag another room, or finish drawing to choose each room’s floor finish.';changed();}
  else{showError(feedback);render();renderMsg();}
  return true;
 }
 function render(){const B=state(),s=current(),supported=!!s?.rooms.length&&!geometryError(B.cur),locked=B.exporting||!!B.draw||!!B.openingTool;
  $('#btnWalls').disabled=!supported||locked;$('#btnWalls').setAttribute('aria-pressed',String(!!B.wallTool));$('#bdWallProperties').hidden=!supported;
  $('#btnWallStart').hidden=!!B.wallTool;$('#btnWallDone').hidden=!B.wallTool;$('#btnWallStart').disabled=locked;$('#btnWallDone').disabled=B.exporting;
  $('#btnWallView').hidden=!B.wallTool;$('#btnWallView').disabled=B.exporting||!!stroke;$('#btnWallView').textContent=viewMode==='top'?'Free view':'Top view';
  $('#wallDrawingFeedback').textContent=feedback||($('#wallDrawingMode').value==='room'?'Drag from a corner: two walls. Drag from a wall: three walls. Release inside the floor to create a room with its own finish.':'Drag inside a rectangular room to add a straight partition.');
  $('#btnPartitionRemove').disabled=locked||B.wallTool||!$('#sharedWallSelect').value;
  if(stroke&&(s?.id!==stroke.storey_id||JSON.stringify(s)!==stroke.source)){stopStroke();}
 }
 return {render,cancel,pointerDown,pointerMove,pointerUp,clearFeedback:()=>{feedback='';},message:()=>feedback||'Room drawing: drag from a corner or wall into the floor. Green is valid; red explains a conflict. Escape restores the previous view.'};
}
