import * as THREE from 'three';
import {getCatalog} from './style-model.js';
import {paintTargets,paintSurfaces} from './surface-paint-model.js';
export function createSurfacePainter({state,scene,canvas,controls,hitAt,cancelDrawing,pushUndo,changed,renderAll,baseOf}){
 let material=getCatalog().materials[0]?.id,stroke=null;const overlay=new THREE.Group();scene.add(overlay);
 const clear=()=>{overlay.traverse(n=>{n.geometry?.dispose();n.material?.dispose();});overlay.clear();};
 const current=()=>state().cur?.storeys[state().sel];
 function cancel(){if(stroke)controls.enabled=stroke.enabled;stroke=null;state().paintDragging=false;state().paintTool=false;clear();}
 function begin(id=material){cancelDrawing();material=id;state().paintTool=true;renderAll();}
 function targetAt(e){const hit=hitAt(e),info=hit?.object.userData,s=current();if(!hit||info.level!==state().sel||!hit.face||!s)return null;
  if(info.role==='slab'&&info.room_id&&hit.face.normal.y>.5)return {kind:'floor',id:info.room_id};
  if(info.role!=='wall'||!info.wall_id)return null;const w=s.walls.find(w=>w.id===info.wall_id);if(!w)return null;const dx=w.end.x-w.start.x,dz=w.end.z-w.start.z,dot=-dz*hit.face.normal.x+dx*hit.face.normal.z;if(Math.abs(dot)<.1)return null;
  return {kind:'wall',id:w.id,side:dot>0?'left':'right'};
 }
 function show(targets,erase=false){clear();const s=current(),y=baseOf(state().cur.storeys,state().sel);
  for(const t of targets){if(t.kind!=='wall')continue;const w=s.walls.find(w=>w.id===t.id),dx=w.end.x-w.start.x,dz=w.end.z-w.start.z,n=Math.hypot(dx,dz),side=t.side==='left'?1:-1,ox=-dz/n*(w.thickness_m/2+.015)*side,oz=dx/n*(w.thickness_m/2+.015)*side;
   const points=[[w.start.x+ox,y,w.start.z+oz],[w.end.x+ox,y,w.end.z+oz],[w.end.x+ox,y+s.height_m,w.end.z+oz],[w.start.x+ox,y+s.height_m,w.start.z+oz],[w.start.x+ox,y,w.start.z+oz]];
   const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints(points.map(p=>new THREE.Vector3(...p))),new THREE.LineBasicMaterial({color:erase?0xff776b:0x61df9b,depthTest:false}));line.renderOrder=55;overlay.add(line);
  }
 }
 function collect(e){const target=targetAt(e);if(!target)return [];return paintTargets(current(),target,{run:e.shiftKey,connected:e.shiftKey&&e.altKey});}
 function pointerDown(e){if(!state().paintTool||state().exporting||e.button!==0||e.target!==canvas)return false;const targets=collect(e);if(!targets.length){state().press=null;return true;}e.preventDefault();state().press=null;stroke={id:current().id,source:JSON.stringify(current()),enabled:controls.enabled,targets:new Map(),erase:e.ctrlKey||e.metaKey};controls.enabled=false;state().paintDragging=true;add(targets);return true;}
 function add(targets){for(const t of targets)stroke.targets.set(JSON.stringify(t),t);show([...stroke.targets.values()],stroke.erase);document.getElementById('dcGestureHelp').textContent=`${stroke.erase?'Reset':'Paint'} ${stroke.targets.size} surface${stroke.targets.size===1?'':'s'} · one undo step`;}
 function pointerMove(e){if(!state().paintTool)return false;if(stroke){add(collect(e));return true;}show(collect(e),e.ctrlKey||e.metaKey);return false;}
 function pointerUp(){if(!stroke)return false;const done=stroke;stroke=null;state().paintDragging=false;controls.enabled=done.enabled;clear();if(current()?.id!==done.id||JSON.stringify(current())!==done.source)return true;const next=paintSurfaces(current(),[...done.targets.values()],done.erase?null:material);if(JSON.stringify(next)!==done.source){pushUndo();state().cur.storeys[state().sel]=next;changed();}return true;}
 canvas.addEventListener('pointerleave',()=>{if(!stroke)clear();});
 return {begin,cancel,pointerDown,pointerMove,pointerUp,get material(){return material;}};
}
