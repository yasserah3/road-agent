import {createBuilding,createStorey,setFootprint} from './building-model.js';
import {setRectangleRoom} from './room-geometry.js';
import {joinRoom} from './plan-model.js';
import {addOpening,createOpening} from './opening-model.js';
export function createUnitBuilding(name='Apartment building'){
 const model=createBuilding(name,'apartments');model.properties={units:[]};
 for(let i=0;i<3;i++){
  const s=createStorey('floor',3);setRectangleRoom(s,{x:-3,z:-3,w:6,l:6},.2);
  const a=s.rooms[0].id,b=joinRoom(s,a,'right',6),c=joinRoom(s,a,'back',6),d=joinRoom(s,b,'back',6);
  [[a,'Living room A'],[b,'Living room B'],[c,'Bedroom A'],[d,'Bedroom B']].forEach(([id,name])=>s.rooms.find(r=>r.id===id).name=name);
  for(const pair of [[a,c],[b,d]]){
   const wall=s.walls.find(w=>pair.every(id=>s.rooms.find(r=>r.id===id).boundary.some(e=>e.wall_id===w.id)));
   if(wall){const length=Math.hypot(wall.end.x-wall.start.x,wall.end.z-wall.start.z);addOpening(s,createOpening('door',wall.id,(length-1)/2));}
  }
  for(const id of [a,b]){const room=s.rooms.find(r=>r.id===id),wall=s.walls.find(w=>room.boundary.some(e=>e.wall_id===w.id)&&Math.abs(w.start.z-w.end.z)<.001&&w.start.z< -5);
   if(wall){const length=Math.hypot(wall.end.x-wall.start.x,wall.end.z-wall.start.z);addOpening(s,createOpening('door',wall.id,(length-1)/2));}}
  model.storeys.push(s);
  [[a,c],[b,d]].forEach((ids,j)=>model.properties.units.push({id:'unit_'+(i+1)+'_'+(j+1),number:String((i+1)*100+j+1),floor:i+1,floor_id:s.id,room_ids:ids,status:i===1&&j===1?'unavailable':'available',gallery:[],plan_image:'',pano_enabled:false,pano_image:''}));
 }
 const roof=createStorey('roof',.2);setFootprint(roof,{...model.storeys[0].footprint.rect});model.storeys.push(roof);return model;
}
