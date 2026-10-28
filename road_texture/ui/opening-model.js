import {featureBoxes} from './feature-model.js';
// Hosted opening edits and cuboid cuts. Geometry parity: app/opening_geometry.py.
import { entityId } from './building-model.js';
export const OPENING_GAP = 0.1;
const EPS=1e-6;
export function validateOpenings(storey) {
  const walls=new Map(storey.walls.map(w=>[w.id,w]));
  const groups=new Map();
  for(const o of storey.openings){
    const w=walls.get(o.wall_id);
    if(!w) throw new Error('Opening needs a wall on its own floor.');
    if(!['door','window'].includes(o.kind) || !['left','right'].includes(o.facing) || ![o.offset_m,o.width_m,o.height_m,o.sill_m].every(Number.isFinite) || o.width_m<0.5 || o.width_m>2000 || o.height_m<0.1 || o.height_m>100 || o.sill_m<0) throw new Error('Opening dimensions or facing are invalid.');
    const length=Math.hypot(w.end.x-w.start.x,w.end.z-w.start.z), margin=w.thickness_m/2+OPENING_GAP;
    if(o.offset_m < margin-EPS || o.offset_m+o.width_m > length-margin+EPS) throw new Error('Keep the opening at least 0.1 m clear of each inside corner.');
    if(o.kind==='door' && Math.abs(o.sill_m)>EPS) throw new Error('A door must start at floor level (sill 0 m).');
    if(o.kind==='window' && o.sill_m<OPENING_GAP-EPS) throw new Error('A window needs at least 0.1 m of wall below it.');
    if(o.sill_m+o.height_m > (w.height_m ?? storey.height_m)-OPENING_GAP+EPS) throw new Error('Keep at least 0.1 m of wall above the opening.');
    if(!groups.has(w.id)) groups.set(w.id,[]); groups.get(w.id).push(o);
  }
  for(const openings of groups.values()){
    openings.sort((a,b)=>a.offset_m-b.offset_m);
    for(let i=1;i<openings.length;i++) if(openings[i-1].offset_m+openings[i-1].width_m+OPENING_GAP > openings[i].offset_m+EPS) throw new Error('Openings on a wall need at least 0.1 m between them; stacked openings are not supported yet.');
  }
}
export function createOpening(kind,wall_id,offset_m) {
  return {id:entityId('op'),wall_id,kind,offset_m,width_m:kind==='door'?1:1.2,height_m:kind==='door'?2.1:1.2,sill_m:kind==='door'?0:0.9,facing:'left',asset_id:null};
}
export function openingOffsetAtPoint(wall,point,width,snap=v=>v){
 const n=Math.hypot(wall.end.x-wall.start.x,wall.end.z-wall.start.z);
 if(![point.x,point.z,width,n].every(Number.isFinite)||n<.001)throw new Error('Invalid opening placement coordinates.');
 return snap(((point.x-wall.start.x)*(wall.end.x-wall.start.x)+(point.z-wall.start.z)*(wall.end.z-wall.start.z))/n-width/2);
}
export function draggedOpeningOffset(wall,opening,start,end,snap=v=>v){
 return snap(opening.offset_m+(openingOffsetAtPoint(wall,end,0)-openingOffsetAtPoint(wall,start,0)));
}
export function addOpening(storey,opening) {
  if(storey.openings.length>=1000) throw new Error('This floor has reached its opening limit.');
  if(storey.openings.some(o=>o.id===opening.id)) throw new Error('Opening identity already exists.');
  validateOpenings({...storey,openings:[...storey.openings,opening]});
  featureBoxes({...storey,openings:[...storey.openings,opening]});
  storey.openings.push(structuredClone(opening)); return opening.id;
}
export function updateOpening(storey,id,patch) {
  const index=storey.openings.findIndex(o=>o.id===id); if(index<0) throw new Error('Select an opening first.');
  const next={...storey.openings[index],...patch,id};
  const openings=storey.openings.map((o,i)=>i===index?next:o);
  validateOpenings({...storey,openings}); featureBoxes({...storey,openings});storey.openings=openings; return next;
}
export function duplicateOpening(storey,id) {
  const original=storey.openings.find(o=>o.id===id); if(!original) throw new Error('Select an opening first.');
  const wall=storey.walls.find(w=>w.id===original.wall_id), margin=wall.thickness_m/2+OPENING_GAP;
  const candidates=[original.offset_m+original.width_m+OPENING_GAP,margin,...storey.openings.filter(o=>o.wall_id===wall.id).map(o=>o.offset_m+o.width_m+OPENING_GAP)];
  for(const offset of candidates){
    const copy={...original,id:entityId('op'),offset_m:Math.round(offset*1e6)/1e6};
    try{ validateOpenings({...storey,openings:[...storey.openings,copy]}); return addOpening(storey,copy); }catch(_){}
  }
  throw new Error('No free space on this wall for a duplicate. Choose another wall or resize the room.');
}
export function wallBox(wall,s0,s1,y0,y1,depth=wall.thickness_m,normalOffset=0) {
  const length=Math.hypot(wall.end.x-wall.start.x,wall.end.z-wall.start.z), dx=(wall.end.x-wall.start.x)/length,dz=(wall.end.z-wall.start.z)/length;
  const x0=wall.start.x+dx*s0-dz*normalOffset, x1=wall.start.x+dx*s1-dz*normalOffset;
  const z0=wall.start.z+dz*s0+dx*normalOffset, z1=wall.start.z+dz*s1+dx*normalOffset;
  return [Math.min(x0,x1)-Math.abs(dz)*depth/2,Math.max(x0,x1)+Math.abs(dz)*depth/2,y0,y1,Math.min(z0,z1)-Math.abs(dx)*depth/2,Math.max(z0,z1)+Math.abs(dx)*depth/2];
}
export function cutWallBoxes(wall,bounds,openings,base,style=null) {
  const holes=openings.filter(o=>o.wall_id===wall.id).sort((a,b)=>a.offset_m-b.offset_m);
  if(!holes.length) return [{id:wall.id,wall_id:wall.id,role:'wall',bounds}];
  const length=Math.hypot(wall.end.x-wall.start.x,wall.end.z-wall.start.z), dx=(wall.end.x-wall.start.x)/length,dz=(wall.end.z-wall.start.z)/length;
  const corners=[[bounds[0],bounds[4]],[bounds[0],bounds[5]],[bounds[1],bounds[4]],[bounds[1],bounds[5]]];
  const station=corners.map(([x,z])=>(x-wall.start.x)*dx+(z-wall.start.z)*dz);
  const cuts=[Math.min(...station),...holes.flatMap(o=>[o.offset_m,o.offset_m+o.width_m]),Math.max(...station)];
  const result=[];
  const emit=(id,role,box,opening_id=null,colour=null)=>result.push({id,role,wall_id:wall.id,opening_id,bounds:box,...(colour?{colour}:{})});
  for(let i=0;i<cuts.length-1;i++){
    const a=cuts[i],b=cuts[i+1]; if(b-a<EPS) continue;
    const hole=holes.find(o=>(a+b)/2>o.offset_m && (a+b)/2<o.offset_m+o.width_m);
    const spans=hole?[[base,base+hole.sill_m],[base+hole.sill_m+hole.height_m,bounds[3]]]:[[base,bounds[3]]];
    spans.forEach(([lo,hi],j)=>{if(hi-lo>EPS)emit(`${wall.id}_cut_${i}_${j}`,'wall',wallBox(wall,a,b,lo,hi));});
  }
  for(const o of holes){
    const a=o.offset_m,b=a+o.width_m,lo=base+o.sill_m,hi=lo+o.height_m;
    const slot=style?.slots[o.kind==='door'?'door_frame':'window_frame'];
    const f=Math.min(slot?.member_width_m ?? .06,o.width_m/8,o.height_m/8), depth=Math.min(wall.thickness_m,slot?.depth_m ?? .12),sign=o.facing==='left'?1:-1,face=sign*(wall.thickness_m-depth)/2;
    const frame=[ [a,a+f,lo,hi], [b-f,b,lo,hi], [a+f,b-f,hi-f,hi] ];
    if(o.kind==='window') frame.push([a+f,b-f,lo,lo+f]);
    frame.forEach(([s0,s1,y0,y1],i)=>emit(`${o.id}_frame_${i}`,'frame',wallBox(wall,s0,s1,y0,y1,depth,face),o.id,[.24,.28,.32,1]));
    if(o.kind==='window') emit(`${o.id}_glass`,'glass',wallBox(wall,a+f,b-f,lo+f,hi-f,Math.min(.012,wall.thickness_m/3),face),o.id,[.45,.7,.9,.3]);
    else{
      const width=o.width_m-2*f;
      emit(`${o.id}_leaf`,'door-leaf',wallBox(wall,a+f,a+f+.035,lo,hi-f,width,face+sign*width/2),o.id,[.40,.25,.13,1]);
    }
  }
  return result;
}
