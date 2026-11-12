import {featureBoxes} from './feature-model.js';
// Native construction adapters preserve room topology and semantic identities.
import {setFootprint} from './building-model.js';
import {roomPlan} from './plan-model.js';
import {geometryError} from './room-geometry.js';
export function nativeItems(s){if(!s)return [];const rect=r=>[{x:r.x-r.w/2,z:r.z-r.l/2},{x:r.x+r.w/2,z:r.z-r.l/2},{x:r.x+r.w/2,z:r.z+r.l/2},{x:r.x-r.w/2,z:r.z+r.l/2}];return [
 ...s.walls.map((w,i)=>({id:w.id,name:'Wall '+(i+1),kind:'wall',native:'wall',asset_id:w.kit_asset_id||null,points:[w.start,w.end],thickness_m:w.thickness_m,x:0,z:0})),
 ...(s.features||[]).filter(f=>f.kind==='column').map(f=>({id:f.id,name:f.name,kind:'column',native:'column',points:rect({x:f.x,z:f.z,w:f.width_m,l:f.depth_m}),x:f.x,z:f.z})),
 ...(s.features||[]).filter(f=>f.kind!=='column').map(f=>{const pieces=featureBoxes(s).filter(p=>p.feature_id===f.id&&p.role!=='railing'),xs=pieces.flatMap(p=>[p.bounds[0],p.bounds[1]]),zs=pieces.flatMap(p=>[p.bounds[4],p.bounds[5]]);return {id:f.id,name:f.name,kind:'column',native:'feature',points:rect({x:(Math.min(...xs)+Math.max(...xs))/2,z:(Math.min(...zs)+Math.max(...zs))/2,w:Math.max(...xs)-Math.min(...xs),l:Math.max(...zs)-Math.min(...zs)}),x:0,z:0};}),
 ...(s.footprint&&(!s.free_build||s.rooms.length)?[{id:s.footprint.id,name:s.rooms.length?'Room floor / footprint':'Floor block',kind:'slab',native:'footprint',points:rect(s.footprint.rect),x:s.footprint.rect.x,z:s.footprint.rect.z}]:[])];}
export function editNative(model,index,record){const copy=structuredClone(model),s=copy.storeys[index],old=structuredClone(nativeItems(s).find(i=>i.id===record.id));if(!old)throw new Error('Select an existing construction element.');
 if(record.native==='wall'){
  // Moving a grid line carries every incident endpoint, retaining closed rooms and shared walls.
  for(const axis of ['x','z']){const moves=new Map();old.points.forEach((p,i)=>{const to=record.points[i][axis];if(Math.abs(to-p[axis])>1e-6){if(moves.has(p[axis])&&Math.abs(moves.get(p[axis])-to)>1e-6)throw new Error('Normal walls stay orthogonal. Move the complete wall line or use Free build for angled walls.');moves.set(p[axis],to);}});for(const p of new Set(s.walls.flatMap(w=>[w.start,w.end]))){const move=[...moves].find(([from])=>Math.abs(p[axis]-from)<1e-6);if(move)p[axis]=move[1];}}
  const wall=s.walls.find(w=>w.id===record.id);if(record.asset_id!==undefined)wall.kit_asset_id=record.asset_id;if(record.thickness_m!==old.thickness_m)for(const w of s.walls)w.thickness_m=record.thickness_m;
  const ps=s.walls.flatMap(w=>[w.start,w.end]),xs=ps.map(p=>p.x),zs=ps.map(p=>p.z),t=wall.thickness_m;setFootprint(s,{x:(Math.min(...xs)+Math.max(...xs))/2,z:(Math.min(...zs)+Math.max(...zs))/2,w:Math.max(...xs)-Math.min(...xs)+t,l:Math.max(...zs)-Math.min(...zs)+t});roomPlan(s);
 }else{const xs=record.points.map(p=>p.x),zs=record.points.map(p=>p.z),r={x:(Math.min(...xs)+Math.max(...xs))/2,z:(Math.min(...zs)+Math.max(...zs))/2,w:Math.max(...xs)-Math.min(...xs),l:Math.max(...zs)-Math.min(...zs)};
  if(record.native==='feature'){const f=s.features.find(f=>f.id===record.id),w=s.walls.find(w=>w.id===f.wall_id),length=Math.hypot(w.end.x-w.start.x,w.end.z-w.start.z),dx=(w.end.x-w.start.x)/length,dz=(w.end.z-w.start.z)/length;const us=record.points.map(p=>(p.x-w.start.x)*dx+(p.z-w.start.z)*dz),ds=record.points.map(p=>-(p.x-w.start.x)*dz+(p.z-w.start.z)*dx);f.width_m=Math.max(...us)-Math.min(...us);f.offset_m=f.kind==='wall-column'?(Math.min(...us)+Math.max(...us))/2:Math.min(...us);if(f.kind==='cladding')f.thickness_m=Math.max(...ds)-Math.min(...ds);else f.depth_m=Math.max(...ds)-Math.min(...ds);f.name=record.name;}
  else if(record.native==='column'){const f=s.features.find(f=>f.id===record.id);Object.assign(f,{name:record.name,x:r.x,z:r.z,width_m:r.w,depth_m:r.l});}
  else{const before=s.footprint.rect;if(s.walls.length){for(const p of new Set(s.walls.flatMap(w=>[w.start,w.end]))){p.x=r.x+(p.x-before.x)*(r.w-s.walls[0].thickness_m)/(before.w-s.walls[0].thickness_m);p.z=r.z+(p.z-before.z)*(r.l-s.walls[0].thickness_m)/(before.l-s.walls[0].thickness_m);}}setFootprint(s,r);}
 }
 const error=geometryError(copy);if(error)throw new Error(error);return copy;
}
