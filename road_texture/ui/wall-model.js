// A drawn stroke partitions one existing rectangular room, never adds external footprint.
import {roomPlan,splitRoom} from './plan-model.js';
export function partitionFromStroke(storey,start,end,{roomId=null,step=.5,reach=.18}={}){
 if(![start.x,start.z,end.x,end.z,step,reach].every(Number.isFinite)||step<=0||reach<0)throw new Error('Invalid wall drawing coordinates.');
 const plan=roomPlan(storey),t=plan.thickness;
 const candidates=plan.regions.filter(r=>start.x>r.bounds[0]+t/2-1e-6&&start.x<r.bounds[1]-t/2+1e-6&&start.z>r.bounds[2]+t/2-1e-6&&start.z<r.bounds[3]-t/2+1e-6);
 const r=candidates.find(r=>r.room.id===roomId)||candidates[0];if(!r)throw new Error('Start the drag inside a room floor, clear of the walls.');
 const dx=end.x-start.x,dz=end.z-start.z;if(Math.hypot(dx,dz)<.3)throw new Error('Drag at least 0.3 m to choose the wall direction.');
 const axis=Math.abs(dx)>=Math.abs(dz)?'z':'x',raw=start[axis];
 const nodes=storey.walls.flatMap(w=>[w.start[axis],w.end[axis]]).filter(v=>Math.abs(v-raw)<=reach).sort((a,b)=>Math.abs(a-raw)-Math.abs(b-raw));
 const coordinate=nodes[0]??Math.round(raw/step)*step,[x0,x1,z0,z1]=r.bounds;
 return {room_id:r.room.id,axis,coordinate,thickness:t,start:axis==='x'?{x:coordinate,z:z0}:{x:x0,z:coordinate},end:axis==='x'?{x:coordinate,z:z1}:{x:x1,z:coordinate}};
}
export function applyPartition(storey,request){return splitRoom(storey,request.room_id,request.axis,request.coordinate);}
