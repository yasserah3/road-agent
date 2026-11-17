import {getMaterial} from './style-model.js';
const wallNormal=(w,side)=>{const dx=w.end.x-w.start.x,dz=w.end.z-w.start.z,n=Math.hypot(dx,dz),s=side==='left'?1:-1;return {x:-dz/n*s,z:dx/n*s};};
export function paintTargets(storey,target,{run=false,connected=false}={}){
 if(target.kind==='floor'){if(!storey.rooms.some(r=>r.id===target.id))return [];return [target];}
 const wall=storey.walls.find(w=>w.id===target.id);if(!wall||!['left','right'].includes(target.side))return [];
 const owner=storey.rooms.find(r=>r.boundary.some(e=>e.wall_id===wall.id&&e.reversed===(target.side==='right')));
 if(connected){
  if(owner)return owner.boundary.map(e=>({kind:'wall',id:e.wall_id,side:e.reversed?'right':'left'}));
  return storey.walls.flatMap(w=>{const rooms=storey.rooms.filter(r=>r.boundary.some(e=>e.wall_id===w.id));if(rooms.length!==1)return [];const edge=rooms[0].boundary.find(e=>e.wall_id===w.id);return [{kind:'wall',id:w.id,side:edge.reversed?'left':'right'}];});
 }
 if(!run)return [target];
 const normal=wallNormal(wall,target.side),dx=wall.end.x-wall.start.x,dz=wall.end.z-wall.start.z;
 const candidates=storey.walls.filter(w=>[w.start,w.end].every(p=>Math.abs((p.x-wall.start.x)*dz-(p.z-wall.start.z)*dx)<1e-5));
 const found=new Set([wall.id]);let more=true;while(more){more=false;for(const w of candidates)if(!found.has(w.id)&&candidates.some(a=>found.has(a.id)&&[a.start,a.end].some(p=>[w.start,w.end].some(q=>Math.hypot(p.x-q.x,p.z-q.z)<1e-5)))){found.add(w.id);more=true;}}
 return candidates.filter(w=>found.has(w.id)).map(w=>({kind:'wall',id:w.id,side:wallNormal(w,'left').x*normal.x+wallNormal(w,'left').z*normal.z>0?'left':'right'}));
}
export function paintSurfaces(storey,targets,materialId){
 if(materialId!==null&&!getMaterial(materialId))throw new Error('Choose an available material swatch.');
 const copy=structuredClone(storey);for(const t of targets){if(t.kind==='floor'){const r=copy.rooms.find(r=>r.id===t.id);if(!r)throw new Error('The room is no longer available.');r.materials.floor=materialId;}else {const w=copy.walls.find(w=>w.id===t.id);if(!w||!['left','right'].includes(t.side))throw new Error('The wall face is no longer available.');w.materials[t.side]=materialId;}}
 return copy;
}
