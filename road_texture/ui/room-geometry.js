import {validateRoof,roofGeometry} from './roof-model.js';
import {stairsForStorey,stairOpenings} from './stair-model.js';
import {trimUnderSlabs,subtractVolumes} from './storey-geometry.js';
import {featureBoxes} from './feature-model.js';
// Rectangular room authoring and geometry contract, mirrored in app/room_geometry.py.
import { entityId, setFootprint, rectOf, elevation } from './building-model.js';
import { validateOpenings, cutWallBoxes } from './opening-model.js';
import { getStyle,cornerBoxes } from './style-model.js';
import {roomPlan,outerRect,joinedWallBounds,planSlabs} from './plan-model.js';
import {foundationHeight,siteBoxes} from './site-model.js';

export const structural = storey => !!storey && ['walls', 'rooms', 'openings'].some(key => storey[key].length);
const close = (a, b) => Math.abs(a-b) <= 1e-6;
export function rectangleRoom(storey,roomId=null) {
  if (!structural(storey)) return null;
  if((storey.rooms.length>1 || storey.walls.length>4 || storey.rooms[0]?.boundary.some(e=>e.reversed))){const plan=roomPlan(storey),r=plan.regions.find(r=>r.room.id===roomId)||plan.regions[0];return {...r,rect:outerRect(r)};}
  const unsupported = () => { throw new Error('Structural geometry supports one rectangular room with four equal-thickness walls per floor. This design is preserved but cannot be generated yet.'); };
  const r = rectOf(storey);
  if (storey.kind !== 'floor' || !r || storey.walls.length !== 4 || storey.rooms.length !== 1) unsupported();
  const room = storey.rooms[0];
  if (room.boundary.length !== 4 || room.boundary.some(edge => edge.reversed)) unsupported();
  const walls = room.boundary.map(edge => storey.walls.find(wall => wall.id === edge.wall_id));
  if (walls.some(wall => !wall)) unsupported();
  const t = walls[0].thickness_m;
  if (Math.min(r.w, r.l) - 2*t < 0.5 - 1e-6) throw new Error('Room needs at least 0.5 m clear interior width and length.');
  const x0 = r.x-r.w/2, x1 = r.x+r.w/2, z0 = r.z-r.l/2, z1 = r.z+r.l/2;
  const points = [[x0+t/2,z0+t/2], [x1-t/2,z0+t/2], [x1-t/2,z1-t/2], [x0+t/2,z1-t/2]];
  walls.forEach((wall,i) => {
    if (!close(wall.thickness_m,t) || (wall.height_m !== null && !close(wall.height_m,storey.height_m))) unsupported();
    if (![wall.start.x,wall.start.z,wall.end.x,wall.end.z].every((v,k) => close(v,[...points[i],...points[(i+1)%4]][k]))) unsupported();
  });
  validateOpenings(storey);
  return { room, walls, thickness:t, bounds:[x0,x1,z0,z1],rect:{...r} };
}

export function setRectangleRoom(storey, rect, thickness = 0.2) {
  // Validate before mutation; resizing never replaces semantic identities/materials.
  if (storey.kind !== 'floor') throw new Error('Rooms belong to floor storeys.');
  const old = rectangleRoom(storey);
  if((storey.rooms.length>1 || storey.walls.length>4 || storey.rooms[0]?.boundary.some(e=>e.reversed)))throw new Error('Joined room dimensions are fixed here. Add or remove joined rooms; edit storey height or duplicate the floor.');
  if (![rect.x,rect.z,rect.w,rect.l,thickness].every(Number.isFinite) || thickness < 0.02 || thickness > 5 || Math.min(rect.w,rect.l) - 2*thickness < 0.5-1e-6) throw new Error('Room needs at least 0.5 m clear interior width and length.');
  const points = [[rect.x-rect.w/2+thickness/2,rect.z-rect.l/2+thickness/2], [rect.x+rect.w/2-thickness/2,rect.z-rect.l/2+thickness/2], [rect.x+rect.w/2-thickness/2,rect.z+rect.l/2-thickness/2], [rect.x-rect.w/2+thickness/2,rect.z+rect.l/2-thickness/2]];
  if (rect.w > 2000 || rect.l > 2000 || points.flat().some(v => Math.abs(v) > 5000)) throw new Error('Room exceeds the supported building coordinate range.');
  const walls = points.map(([x,z],i) => ({ ...(old?.walls[i] || {id:entityId('wall'),height_m:null,materials:{left:null,right:null}}), start:{x,z}, end:{x:points[(i+1)%4][0],z:points[(i+1)%4][1]}, thickness_m:thickness }));
  const room = old?.room || { id:entityId('room'), name:'Room', materials:{floor:null,ceiling:null},style_id:null };
  validateOpenings({...storey,walls});
  featureBoxes({...storey,walls,rooms:[{...room,boundary:walls.map(w=>({wall_id:w.id,reversed:false}))}],footprint:{rect}});
  setFootprint(storey,rect);
  storey.walls = walls;
  storey.rooms = [{...room,boundary:walls.map(wall => ({wall_id:wall.id,reversed:false}))}];
}

export function setRoomHeight(storey,height) {
  if(!Number.isFinite(height) || height<0.1 || height>100) throw new Error('Wall height must be between 0.1 and 100 m.');
  const walls=storey.walls.map(w=>({...w,height_m:null}));
  validateOpenings({...storey,height_m:height,walls});
  featureBoxes({...storey,height_m:height,walls});
  storey.height_m=height; storey.walls=walls;
}

function roomBaseBoxes(storey, base, slab) {
  if((storey.rooms.length>1 || storey.walls.length>4 || storey.rooms[0]?.boundary.some(e=>e.reversed))){
    const plan=roomPlan(storey);
    return [...storey.walls.flatMap(w=>{const owner=plan.uses.get(w.id)[0].room;return cutWallBoxes(w,joinedWallBounds(storey,w,base),storey.openings,base,getStyle(owner.style_id));}),...cornerBoxes(storey,base),...planSlabs(storey,base,slab)];
  }
  const layout = rectangleRoom(storey);
  if (!layout) return [];
  const [x0,x1,z0,z1] = layout.bounds, t = layout.thickness, top = base+storey.height_m;
  const bounds = [[x0,x1,base,top,z0,z0+t], [x1-t,x1,base,top,z0+t,z1-t], [x0,x1,base,top,z1-t,z1], [x0,x0+t,base,top,z0+t,z1-t]];
  return [...layout.walls.flatMap((wall,i) => cutWallBoxes(wall,bounds[i],storey.openings,base,getStyle(layout.room.style_id))), ...cornerBoxes(storey,base), {id:layout.room.id+'_floor',role:'slab',bounds:[x0,x1,base-slab,base,z0,z1]}];
}

export function roomBoxes(storey,base,slab){const recesses=(storey.features||[]).filter(f=>f.kind==='balcony'&&f.balcony_type==='interior');return [...roomBaseBoxes(storey,base,slab).filter(p=>!recesses.some(f=>p.wall_id===f.wall_id&&p.role==='wall'||p.role==='slab'&&p.id.startsWith(f.balcony_room_id+'_floor'))),...featureBoxes(storey,base)];}

export function storeyRoomBoxes(model,index,base=foundationHeight(model)+elevation(model.storeys,index)){
 const s=model.storeys[index],slab=model.defaults.slab_thickness_m,above=model.storeys[index+1];
 const cut=(pieces,holes,y)=>subtractVolumes(pieces,holes.map(b=>[b[0],b[1],y-slab,y,b[2],b[3]]),['slab'],'cut_stair');
 let pieces=cut(roomBoxes(s,base,slab),stairOpenings(model,index),base);
 if(above&&structural(above)){
  const y=base+s.height_m,slabs=cut(roomBoxes(above,y,slab),stairOpenings(model,index+1),y).filter(p=>['slab','balcony'].includes(p.role));
  pieces=trimUnderSlabs(pieces,slabs);
 }
 return [...pieces,...stairsForStorey(model,index,base)];
}

export function geometryError(model) {
  try { model?.storeys.forEach(s=>{rectangleRoom(s);featureBoxes(s);validateRoof(s);});if(model)siteBoxes(model); return null; } catch (error) { return error.message; }
}
export function buildingBoxes(model) {
  const result=siteBoxes(model);
  model.storeys.forEach((storey,i) => {
    const base=foundationHeight(model)+elevation(model.storeys,i), r=rectOf(storey);
    if(storey.roof&&r){const roof=roofGeometry(storey,base);result.push({id:storey.id,storey_id:storey.id,role:'roof',bounds:roof.bounds});}
    else if (structural(storey)) result.push(...storeyRoomBoxes(model,i,base).map(box=>({...box,storey_id:storey.id})));
    else if (r&&!storey.free_build) result.push({id:storey.footprint.id,storey_id:storey.id,role:'block',bounds:[r.x-r.w/2,r.x+r.w/2,base,base+storey.height_m,r.z-r.l/2,r.z+r.l/2]});
  });
  return result;
}
