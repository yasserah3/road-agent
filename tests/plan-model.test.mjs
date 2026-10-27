import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createBuilding,createStorey,snapshot,restore,readBuilding} from '../road_texture/ui/building-model.js';
import {setRectangleRoom,roomBoxes,geometryError} from '../road_texture/ui/room-geometry.js';
import {roomPlan,joinRoom,deleteRoom,duplicateStorey,roomRegion} from '../road_texture/ui/plan-model.js';
import {createOpening,addOpening} from '../road_texture/ui/opening-model.js';
import {configureCatalog,applyStyle,applyFinish,surfaceFaces} from '../road_texture/ui/style-model.js';
configureCatalog(JSON.parse(await readFile(new URL('../road_texture/ui/building-catalog.json',import.meta.url))));
let count=0;const test=(name,fn)=>{fn();count++;console.log('PASS '+name);};
function sample(){const b=createBuilding('Joined house','room'),s=createStorey();b.storeys=[s];setRectangleRoom(s,{x:0,z:0,w:8,l:6},.2);applyStyle(s,'brick-townhouse');return b;}
test('full-side join owns one partition and opposite room references',()=>{
 const b=sample(),s=b.storeys[0],rid=s.rooms[0].id,oldIds=s.walls.map(w=>w.id);joinRoom(s,rid,'right');const p=roomPlan(s);
 assert.equal(s.rooms.length,2);assert.equal(s.walls.length,7);assert.equal([...p.uses.values()].filter(v=>v.length===2).length,1);assert(oldIds.every(id=>s.walls.some(w=>w.id===id)));assert.equal(geometryError(b),null);
});
test('partial joins split T junctions, preserve opening world positions and side finishes',()=>{
 const b=sample(),s=b.storeys[0],wall=s.walls[1],o=createOpening('window',wall.id,1.6);addOpening(s,o);wall.materials.left='paint-sage';
 const start=structuredClone(wall.start);joinRoom(s,s.rooms[0].id,'right',4,3,1);const host=s.walls.find(w=>w.id===s.openings[0].wall_id);
 assert.equal(host.start.z+s.openings[0].offset_m,start.z+o.offset_m);assert.equal(host.materials.left,'paint-sage');assert.equal(roomPlan(s).regions.length,2);assert(s.rooms[0].boundary.length>4);
});
test('split crossing an opening and overlapping joins reject atomically',()=>{
 const s=sample().storeys[0];addOpening(s,createOpening('window',s.walls[1].id,.7));let before=JSON.stringify(s);assert.throws(()=>joinRoom(s,s.rooms[0].id,'right',4,3,1),/opening|corner/);assert.equal(JSON.stringify(s),before);
 const other=sample().storeys[0];joinRoom(other,other.rooms[0].id,'right');before=JSON.stringify(other);assert.throws(()=>joinRoom(other,other.rooms[0].id,'right'),/overlap|shared/);assert.equal(JSON.stringify(other),before);
});
test('shared door is one opening; neighbor finishes bind to opposite faces',()=>{
 const s=sample().storeys[0],rid=joinRoom(s,s.rooms[0].id,'right'),p=roomPlan(s),wall=s.walls.find(w=>p.uses.get(w.id).length===2);
 const door=createOpening('door',wall.id,1);addOpening(s,door);applyStyle(s,'coastal-render',rid);applyFinish(s,'interior','paint-sage','all',rid);applyFinish(s,'floor','slate','all',rid);
 assert.equal(wall.materials.left,'plaster-ivory');assert.equal(wall.materials.right,'paint-sage');assert.equal(roomBoxes(s,0,.2).filter(p=>p.id===door.id+'_leaf').length,1);
 const slab=roomBoxes(s,0,.2).find(p=>p.id.startsWith(rid+'_floor'));assert(surfaceFaces(slab,s).some(f=>f.material_id==='slate'));
});
test('room removal retains shared openings, drops exclusive openings, rejects disconnection',()=>{
 const s=sample().storeys[0],first=s.rooms[0].id,second=joinRoom(s,first,'right'),p=roomPlan(s),shared=s.walls.find(w=>p.uses.get(w.id).length===2);addOpening(s,createOpening('door',shared.id,1));deleteRoom(s,second);assert.equal(s.rooms.length,1);assert.equal(s.openings.length,1);assert.equal(geometryError({storeys:[s]}),null);
 const b=sample(),x=b.storeys[0],mid=joinRoom(x,x.rooms[0].id,'right');joinRoom(x,mid,'right');const before=JSON.stringify(x);assert.throws(()=>deleteRoom(x,mid),/join/);assert.equal(JSON.stringify(x),before);
});
test('storey duplication remaps every entity and host without sharing mutable records',()=>{
 const b=sample(),s=b.storeys[0],rid=joinRoom(s,s.rooms[0].id,'right');const w=s.walls[0];addOpening(s,createOpening('window',w.id,1));
 const ids=new Set([s.id,s.footprint.id,...s.walls.map(w=>w.id),...s.rooms.map(r=>r.id),...s.openings.map(o=>o.id)]);const index=duplicateStorey(b,0),copy=b.storeys[index];readBuilding(b);
 assert.equal(index,1);assert(![copy.id,copy.footprint.id,...copy.walls.map(w=>w.id),...copy.rooms.map(r=>r.id),...copy.openings.map(o=>o.id)].some(id=>ids.has(id)));assert.equal(roomPlan(copy).regions.length,2);
 copy.rooms[0].name='Upstairs';copy.walls[0].materials.left='paint-sage';assert.notEqual(s.rooms[0].name,'Upstairs');assert.notEqual(s.walls[0].materials.left,'paint-sage');assert(copy.walls.some(w=>w.id===copy.openings[0].wall_id));
});
test('undo restores joined rooms and storeys in one operation while preserving revision',()=>{
 const b=sample(),snap=snapshot(b,0);joinRoom(b.storeys[0],b.storeys[0].rooms[0].id,'back',4,3,1);duplicateStorey(b,0);b.revision=9;restore(b,snap);assert.equal(b.revision,9);assert.deepEqual(b.storeys,snap.design.storeys);
});
test('joins on all four sides form one connected plan with no doubled wall IDs',()=>{
 const b=sample(),s=b.storeys[0],id=s.rooms[0].id;
 for(const side of ['front','right','back','left'])joinRoom(s,id,side);
 const p=roomPlan(s);assert.equal(p.regions.length,5);assert.equal([...p.uses.values()].filter(v=>v.length===2).length,4);assert.equal(new Set(s.walls.map(w=>w.id)).size,s.walls.length);assert.equal(geometryError(b),null);
});
test('duplicating a lower floor preserves upper floors and final roof order',()=>{
 const b=sample(),upper=createStorey('floor',4),roof=createStorey('roof',1);b.storeys.push(upper,roof);const index=duplicateStorey(b,0);
 assert.equal(index,1);assert.equal(b.storeys[2].id,upper.id);assert.equal(b.storeys.at(-1).id,roof.id);readBuilding(b);
});
// Shared interchange fixture exercises geometry, materials and exports in Python.
if(process.argv.includes('--fixture')){
 const b=sample();b.id='aa7700000001';const s=b.storeys[0];s.rooms[0].name='Living';const rid=joinRoom(s,s.rooms[0].id,'right',4,3,1);s.rooms.find(r=>r.id===rid).name='Kitchen';applyStyle(s,'coastal-render',rid);applyFinish(s,'interior','paint-sage','all',rid);applyFinish(s,'floor','slate','all',rid);
 const plan=roomPlan(s),wall=s.walls.find(w=>plan.uses.get(w.id).length===2);addOpening(s,createOpening('door',wall.id,.6));addOpening(s,createOpening('window',s.walls[0].id,1));duplicateStorey(b,0);
 await writeFile(new URL('fixtures/joined-storeys-v2.json',import.meta.url),JSON.stringify(b,null,2)+'\n');
}
console.log(`${count} plan model tests passed`);
