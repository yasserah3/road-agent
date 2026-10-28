// Draw inside existing rooms without adding external footprint.
import {roomPlan,splitRoom,carveRoom} from './plan-model.js';
import {contains,paddedContains} from './orthogonal.js';
export function partitionFromStroke(storey,start,end,{roomId=null,step=.5,reach=.18}={}){
 if(![start.x,start.z,end.x,end.z,step,reach].every(Number.isFinite)||step<=0||reach<0)throw new Error('Invalid wall drawing coordinates.');
 const plan=roomPlan(storey),t=plan.thickness;
 const candidates=plan.regions.filter(r=>paddedContains(r.points,start.x,start.z,-t/2));
 const r=candidates.find(r=>r.room.id===roomId)||candidates[0];if(!r)throw new Error('Start the drag inside a room floor, clear of the walls.');
 const dx=end.x-start.x,dz=end.z-start.z;if(Math.hypot(dx,dz)<.3)throw new Error('Drag at least 0.3 m to choose the wall direction.');
 const axis=Math.abs(dx)>=Math.abs(dz)?'z':'x',raw=start[axis];
 const nodes=storey.walls.flatMap(w=>[w.start[axis],w.end[axis]]).filter(v=>Math.abs(v-raw)<=reach).sort((a,b)=>Math.abs(a-raw)-Math.abs(b-raw));
 const coordinate=nodes[0]??Math.round(raw/step)*step,[x0,x1,z0,z1]=r.bounds;
 return {room_id:r.room.id,axis,coordinate,thickness:t,start:axis==='x'?{x:coordinate,z:z0}:{x:x0,z:coordinate},end:axis==='x'?{x:coordinate,z:z1}:{x:x1,z:coordinate}};
}
export function applyPartition(storey,request){return request.kind==='room'?carveRoom(storey,request.room_id,request.rect):splitRoom(storey,request.room_id,request.axis,request.coordinate);}

// Start on an existing boundary; the diagonal endpoint determines the rectangular room.
export function roomDragFromStroke(storey,start,end,{roomId=null,step=.5,reach=.3}={}){
 if(![start.x,start.z,end.x,end.z,step,reach].every(Number.isFinite)||step<=0||reach<0)throw new Error('Invalid room drawing coordinates.');
 const plan=roomPlan(storey),t=plan.thickness,candidates=[];
 for(const r of plan.regions){
  const corners=r.points.map(([x,z])=>({x,z})),corner=corners.filter(p=>Math.hypot(p.x-start.x,p.z-start.z)<=Math.max(reach,t)).sort((a,b)=>Math.hypot(a.x-start.x,a.z-start.z)-Math.hypot(b.x-start.x,b.z-start.z))[0];
  const anchors=corner?[corner]:r.walls.map(w=>{const horizontal=Math.abs(w.end.z-w.start.z)<1e-6;return horizontal?{x:Math.max(Math.min(w.start.x,w.end.x),Math.min(Math.max(w.start.x,w.end.x),start.x)),z:w.start.z}:{x:w.start.x,z:Math.max(Math.min(w.start.z,w.end.z),Math.min(Math.max(w.start.z,w.end.z),start.z))};}).filter(p=>Math.hypot(p.x-start.x,p.z-start.z)<=Math.max(reach,t));
  for(const raw of anchors){
   const anchor={...raw};if(!corner){const axis=r.walls.some(w=>Math.abs(w.start.z-raw.z)<1e-6&&Math.abs(w.end.z-raw.z)<1e-6)?'x':'z';anchor[axis]=Math.round(anchor[axis]/step)*step;}
   const snapped={...end};for(const axis of ['x','z']){const nodes=storey.walls.flatMap(w=>[w.start[axis],w.end[axis]]).filter(v=>Math.abs(v-end[axis])<=reach).sort((a,b)=>Math.abs(a-end[axis])-Math.abs(b-end[axis]));snapped[axis]=nodes[0]??Math.round(end[axis]/step)*step;}
   const rect={x:(anchor.x+snapped.x)/2,z:(anchor.z+snapped.z)/2,w:Math.abs(snapped.x-anchor.x),l:Math.abs(snapped.z-anchor.z)};
   if(!contains(r.points,rect.x,rect.z))continue;
   const ps=[[Math.min(anchor.x,snapped.x),Math.min(anchor.z,snapped.z)],[Math.max(anchor.x,snapped.x),Math.min(anchor.z,snapped.z)],[Math.max(anchor.x,snapped.x),Math.max(anchor.z,snapped.z)],[Math.min(anchor.x,snapped.x),Math.max(anchor.z,snapped.z)]];
   const on=(p,w)=>Math.abs((p[0]-w.start.x)*(w.end.z-w.start.z)-(p[1]-w.start.z)*(w.end.x-w.start.x))<1e-6&&p[0]>=Math.min(w.start.x,w.end.x)-1e-6&&p[0]<=Math.max(w.start.x,w.end.x)+1e-6&&p[1]>=Math.min(w.start.z,w.end.z)-1e-6&&p[1]<=Math.max(w.start.z,w.end.z)+1e-6;
   const segments=ps.map((a,i)=>[a,ps[(i+1)%4]]).filter(([a,b])=>!r.points.some((p,i)=>on(a,{start:{x:p[0],z:p[1]},end:{x:r.points[(i+1)%r.points.length][0],z:r.points[(i+1)%r.points.length][1]}})&&on(b,{start:{x:p[0],z:p[1]},end:{x:r.points[(i+1)%r.points.length][0],z:r.points[(i+1)%r.points.length][1]}}))).map(([a,b])=>({start:{x:a[0],z:a[1]},end:{x:b[0],z:b[1]}}));
   candidates.push({kind:'room',room_id:r.room.id,rect,anchor,thickness:t,start:anchor,end:snapped,segments,new_wall_count:segments.length});
  }
 }
 const sorted=candidates.sort((a,b)=>Number(b.room_id===roomId)-Number(a.room_id===roomId));
 if(!sorted.length)throw new Error('Start on a room corner or wall, then drag diagonally into its floor.');
 // Shared walls can face two rooms. Choose the side that can actually contain the drag.
 for(const request of sorted){try{carveRoom(structuredClone(storey),request.room_id,request.rect);return request;}catch{}}
 return sorted[0];
}
