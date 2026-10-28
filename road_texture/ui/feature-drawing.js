// Pointer-independent architecture drawing and movement; all units are metres.
import {roomPlan} from './plan-model.js';
export function exteriorFaces(s){const plan=roomPlan(s),outdoor=new Set((s.features||[]).filter(f=>f.balcony_type==='interior').map(f=>f.balcony_room_id));return s.walls.flatMap(w=>{const all=plan.uses.get(w.id),inside=all.filter(v=>!outdoor.has(v.room.id)),refs=inside.length?inside:all;if(refs.length!==1)return [];const length=Math.hypot(w.end.x-w.start.x,w.end.z-w.start.z),dx=(w.end.x-w.start.x)/length,dz=(w.end.z-w.start.z)/length,sign=refs[0].reversed?-1:1;return [{wall:w,length,dx,dz,nx:sign*dz,nz:-sign*dx,t:w.thickness_m/2}];});}
export function station(face,p){return (p.x-face.wall.start.x)*face.dx+(p.z-face.wall.start.z)*face.dz;}
export function nearestFace(s,p,reach=.4){
 const hits=exteriorFaces(s).map(f=>{const u=Math.max(0,Math.min(f.length,station(f,p))),x=f.wall.start.x+f.dx*u+f.nx*f.t,z=f.wall.start.z+f.dz*u+f.nz*f.t;return {...f,u,x,z,distance:Math.hypot(p.x-x,p.z-z)};}).sort((a,b)=>a.distance-b.distance);
 if(!hits.length||hits[0].distance>reach)throw new Error('Start on an exterior wall face, then drag outward.');return hits[0];
}
export function drawnFeature(template,start,end,{step=.1,face=null,base=0}={}){
 const f=structuredClone(template),snap=v=>Math.round(v/step)*step;
 if(f.kind==='balcony'&&f.balcony_type==='interior'&&face?.fromEnd){const swap=start;start=end;end=swap;}
 if(f.kind==='column'){
  const x0=snap(start.x),z0=snap(start.z),x1=snap(end.x),z1=snap(end.z);Object.assign(f,{x:(x0+x1)/2,z:(z0+z1)/2,width_m:Math.abs(x1-x0),depth_m:Math.abs(z1-z0),height_m:null,wall_id:null});return f;
 }
 if(!face)throw new Error('Draw from an exterior wall.');
 const u0=snap(station(face,start)),u1=snap(station(face,end));f.wall_id=face.wall.id;f.width_m=Math.abs(u1-u0);f.offset_m=Math.min(u0,u1)+(f.kind==='wall-column'?f.width_m/2:0);
 if(f.kind==='cladding'){const y0=snap(Math.max(0,start.y-base)),y1=snap(Math.max(0,end.y-base));f.base_m=Math.min(y0,y1);f.height_m=Math.abs(y1-y0);}
 else {const interior=f.kind==='balcony'&&f.balcony_type==='interior';f.depth_m=snap(interior?-((end.x-face.wall.start.x)*face.nx+(end.z-face.wall.start.z)*face.nz):(end.x-start.x)*face.nx+(end.z-start.z)*face.nz);if(f.depth_m<=0)throw new Error(interior?'Drag inward into the floor from the exterior wall.':'Drag outward from the exterior wall face.');f.height_m=null;}
 return f;
}
export function movedFeature(s,original,start,end,{step=.1,face=null}={}){
 const f=structuredClone(original),snap=v=>Math.round(v/step)*step;
 if(f.kind==='column'){f.x=snap(f.x+end.x-start.x);f.z=snap(f.z+end.z-start.z);f.height_m=null;return f;}
 if(f.kind==='cladding'){if(!face)throw new Error('Choose the cladding wall.');f.offset_m=snap(f.offset_m+station(face,end)-station(face,start));f.base_m=snap((f.base_m||0)+end.y-start.y);return f;}
 const old=exteriorFaces(s).find(v=>v.wall.id===f.wall_id);if(!old)throw new Error('Choose an exterior wall.');
 const centre=f.kind==='wall-column'?f.offset_m:f.offset_m+f.width_m/2,p={x:old.wall.start.x+old.dx*centre+old.nx*old.t+end.x-start.x,z:old.wall.start.z+old.dz*centre+old.nz*old.t+end.z-start.z},next=nearestFace(s,p,.65);
 f.wall_id=next.wall.id;f.offset_m=snap(next.u-(f.kind==='wall-column'?0:f.width_m/2));f.height_m=null;return f;
}
