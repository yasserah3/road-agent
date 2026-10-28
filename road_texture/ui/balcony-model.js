// Recessed balconies are actual room-plan edits, so walls, openings and floors stay semantic.
import {roomPlan,carveRoom,mergeRoomsAtWall} from './plan-model.js';
import {featureBoxes} from './feature-model.js';
import {exteriorFaces,station} from './feature-drawing.js';
const E=1e-5,near=(a,b)=>Math.abs(a-b)<E;
function frame(s,f){const face=exteriorFaces(s).find(v=>v.wall.id===f.wall_id);if(!face)throw new Error('Choose an exterior balcony wall.');return face;}
const world=(v,u,d=0)=>({x:v.wall.start.x+v.dx*u+v.nx*d,z:v.wall.start.z+v.dz*u+v.nz*d});
const normal=(v,p)=>(p.x-v.wall.start.x)*v.nx+(p.z-v.wall.start.z)*v.nz;
const sameLine=(w,v)=>near(normal(v,w.start),0)&&near(normal(v,w.end),0);
const materials=(w,v)=>((w.end.x-w.start.x)*v.dx+(w.end.z-w.start.z)*v.dz>0)?structuredClone(w.materials):{left:w.materials.right,right:w.materials.left};
function openingOn(s,o,v){const w=s.walls.find(w=>w.id===o.wall_id),n=Math.hypot(w.end.x-w.start.x,w.end.z-w.start.z),p={x:w.start.x+(w.end.x-w.start.x)*o.offset_m/n,z:w.start.z+(w.end.z-w.start.z)*o.offset_m/n};return {o:structuredClone(o),u:station(v,p)-(((w.end.x-w.start.x)*v.dx+(w.end.z-w.start.z)*v.dz>0)?0:o.width_m),same:(w.end.x-w.start.x)*v.dx+(w.end.z-w.start.z)*v.dz>0};}
function hostOpening(s,item,v,a,wall){const same=(wall.end.x-wall.start.x)*v.dx+(wall.end.z-wall.start.z)*v.dz>0,p=world(v,a+item.u),n=Math.hypot(wall.end.x-wall.start.x,wall.end.z-wall.start.z),u=((p.x-wall.start.x)*(wall.end.x-wall.start.x)+(p.z-wall.start.z)*(wall.end.z-wall.start.z))/n;return {...item.o,wall_id:wall.id,offset_m:same?u:u-item.o.width_m,facing:same===item.same?item.o.facing:item.o.facing==='left'?'right':'left'};}
// Collapse obsolete collinear split points on this one room side, retaining opening/feature positions.
function sideWall(s,roomId,v,a,b){
 const room=s.rooms.find(r=>r.id===roomId),plan=roomPlan(s),onSide=s.walls.filter(w=>sameLine(w,v)&&plan.uses.get(w.id)?.length===1&&plan.uses.get(w.id)[0].room.id===roomId).map(w=>({w,lo:Math.min(station(v,w.start),station(v,w.end)),hi:Math.max(station(v,w.start),station(v,w.end))})).sort((x,y)=>x.lo-y.lo);
 let component=[],groups=[];for(const w of onSide){if(component.length&&!near(component.at(-1).hi,w.lo)){groups.push(component);component=[];}component.push(w);}if(component.length)groups.push(component);
 const group=groups.find(g=>g[0].lo<=a+E&&g.at(-1).hi>=b-E);if(!group)throw new Error('Keep the balcony along one exterior room side.');
 if(group.length===1)return group[0].w;
 const removed=new Set(group.map(x=>x.w.id)),lo=group[0].lo,hi=group.at(-1).hi;
 for(const edge of group.slice(0,-1)){const p=world(v,edge.hi);if(s.walls.some(w=>!removed.has(w.id)&&[w.start,w.end].some(q=>near(q.x,p.x)&&near(q.z,p.z))))throw new Error('The balcony spans another wall junction. Draw within one façade segment.');}
 const wall={...structuredClone(group[0].w),start:world(v,lo),end:world(v,hi)},oldOpenings=s.openings.filter(o=>removed.has(o.wall_id)).map(o=>openingOn(s,o,v));
 s.openings=s.openings.filter(o=>!removed.has(o.wall_id));for(const item of oldOpenings)s.openings.push(hostOpening(s,item,v,0,wall));
 for(const f of s.features||[]){if(!removed.has(f.wall_id))continue;const old=s.walls.find(w=>w.id===f.wall_id),sign=(old.end.x-old.start.x)*v.dx+(old.end.z-old.start.z)*v.dz>0?1:-1,u=station(v,old.start)+sign*f.offset_m;f.wall_id=wall.id;f.offset_m=u-lo-(sign<0&&f.kind!=='wall-column'?f.width_m:0);}
 const entries=room.boundary.filter(e=>removed.has(e.wall_id)),first=s.walls.find(w=>w.id===entries[0].wall_id),reversed=((first.end.x-first.start.x)*v.dx+(first.end.z-first.start.z)*v.dz>0)?entries[0].reversed:!entries[0].reversed;
 let inserted=false;room.boundary=room.boundary.flatMap(e=>{if(!removed.has(e.wall_id))return[e];if(inserted)return[];inserted=true;return[{wall_id:wall.id,reversed}];});
 s.walls=s.walls.filter(w=>!removed.has(w.id)).concat(wall);roomPlan(s);return wall;
}
function heal(s,f){
 const child=s.rooms.find(r=>r.id===f.balcony_room_id),parent=s.rooms.find(r=>r.id===f.balcony_parent_id);if(!child||!parent)throw new Error('The recessed balcony room needs its original neighboring room.');
 const v=frame(s,f),plan=roomPlan(s),boundary=new Set(child.boundary.map(e=>e.wall_id)),shared=child.boundary.filter(e=>plan.uses.get(e.wall_id).some(r=>r.room.id===parent.id)).map(e=>e.wall_id),carry=[];
 for(const o of s.openings.filter(o=>boundary.has(o.wall_id))){const w=s.walls.find(w=>w.id===o.wall_id);if(Math.abs((w.end.x-w.start.x)*v.nx+(w.end.z-w.start.z)*v.nz)>E)throw new Error('Move or remove openings in the balcony side walls before changing its footprint.');const item=openingOn(s,o,v);item.u-=f.offset_m;carry.push(item);}
 s.openings=s.openings.filter(o=>!boundary.has(o.wall_id));s.features=(s.features||[]).filter(x=>x.id!==f.id);
 if(!shared.length)throw new Error('The balcony no longer adjoins its parent room.');mergeRoomsAtWall(s,shared[0],parent.id);
 const back=child.boundary.map(e=>plan.regions.flatMap(r=>r.walls).find(w=>w.id===e.wall_id)).find(w=>w&&near(normal(v,w.start),-f.depth_m)&&near(normal(v,w.end),-f.depth_m));
 return {v,carry,parentId:parent.id,room:child,materials:back?materials(back,v):structuredClone(v.wall.materials)};
}
export function setBalcony(s,proposal,{remove=false}={}){
 const copy=structuredClone(s),old=(copy.features||[]).find(x=>x.id===proposal.id),original=old?.balcony_type==='interior'&&old.balcony_room_id,source=frame(copy,proposal),a=proposal.offset_m,b=a+proposal.width_m,anchorA=world(source,a),anchorB=world(source,b);
 if(!remove&&original&&proposal.balcony_type==='interior'&&proposal.wall_id===old.wall_id&&['offset_m','width_m','depth_m'].every(k=>near(proposal[k],old[k]))){const f={...structuredClone(proposal),balcony_room_id:old.balcony_room_id,balcony_parent_id:old.balcony_parent_id};copy.features=copy.features.map(v=>v.id===f.id?f:v);const room=copy.rooms.find(r=>r.id===f.balcony_room_id);room.name=f.name;room.materials.floor=f.material_id;featureBoxes(copy);Object.assign(s,copy);return;}
 let healed=original?heal(copy,old):null;if(!original)copy.features=(copy.features||[]).filter(f=>f.id!==proposal.id);
 if(remove){if(healed){const wall=sideWall(copy,healed.parentId,healed.v,old.offset_m,old.offset_m+old.width_m);wall.materials=materials({...wall,materials:healed.materials},healed.v);copy.openings.push(...healed.carry.map(item=>hostOpening(copy,item,healed.v,old.offset_m,wall)));}else copy.features=(copy.features||[]).filter(f=>f.id!==proposal.id);featureBoxes(copy);Object.assign(s,copy);return;}
 const f=structuredClone(proposal);delete f.balcony_room_id;delete f.balcony_parent_id;
 if(f.balcony_type!=='interior'){
  if(healed){const wall=sideWall(copy,healed.parentId,source,a,b);wall.materials=materials({...wall,materials:healed.materials},source);f.wall_id=wall.id;f.offset_m=station({wall,dx:source.dx,dz:source.dz},anchorA);copy.openings.push(...healed.carry.map(item=>hostOpening(copy,item,source,a,wall)));}
  copy.features=(copy.features||[]).filter(v=>v.id!==f.id).concat(f);featureBoxes(copy);Object.assign(s,copy);return;
 }
 const p=roomPlan(copy),d=f.depth_m,points=[anchorA,anchorB,world(source,b,-d),world(source,a,-d)],xs=points.map(p=>p.x),zs=points.map(p=>p.z),rect={x:(Math.min(...xs)+Math.max(...xs))/2,z:(Math.min(...zs)+Math.max(...zs))/2,w:Math.max(...xs)-Math.min(...xs),l:Math.max(...zs)-Math.min(...zs)};
 const excluded=new Set((copy.features||[]).filter(v=>v.balcony_type==='interior').map(v=>v.balcony_room_id));
 let result=null,parentId=null,error=null;
 for(const r of p.regions.filter(r=>!excluded.has(r.room.id))){const candidate=structuredClone(copy);try{const split=carveRoom(candidate,r.room.id,rect);result={storey:candidate,split};parentId=r.room.id;break;}catch(e){error=e;}}
 if(!result)throw error||new Error('Drag the interior balcony into one connected room.');
 Object.assign(copy,result.storey);let child=copy.rooms.find(r=>r.id===result.split.room_ids[1]);
 if(healed){const newId=child.id;child.id=healed.room.id;child.name=healed.room.name;child.style_id=healed.room.style_id;child.materials=structuredClone(healed.room.materials);for(const v of copy.features||[]){if(v.balcony_room_id===newId)v.balcony_room_id=child.id;}}
 child.name=f.name;child.materials.floor=f.material_id;
 const front=sideWall(copy,child.id,source,a,b),frontFrame={...source,wall:front},frontOpenings=copy.openings.filter(o=>o.wall_id===front.id).map(o=>{const v=openingOn(copy,o,source);v.u-=a;return v;});copy.openings=copy.openings.filter(o=>o.wall_id!==front.id);
 const back=copy.walls.find(w=>child.boundary.some(e=>e.wall_id===w.id)&&near(normal(source,w.start),-d)&&near(normal(source,w.end),-d));if(!back)throw new Error('The balcony back wall could not be constructed.');
 back.materials=materials({...back,materials:healed?.materials||materials(source.wall,source)},source);
 const backFrame={...source,wall:{start:world(source,0,-d)}};copy.openings.push(...frontOpenings.concat(healed?.carry||[]).map(item=>hostOpening(copy,item,backFrame,a,back)));
 f.wall_id=front.id;f.offset_m=0;f.balcony_room_id=child.id;f.balcony_parent_id=parentId;
 copy.features=(copy.features||[]).filter(v=>v.id!==f.id).concat(f);roomPlan(copy);featureBoxes(copy);Object.assign(s,copy);
}
export const balconyRooms=s=>new Set((s.features||[]).filter(f=>f.kind==='balcony'&&f.balcony_type==='interior').map(f=>f.balcony_room_id));
