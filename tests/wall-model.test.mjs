import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createBuilding,createStorey,snapshot,restore} from '../road_texture/ui/building-model.js';
import {setRectangleRoom,buildingBoxes,geometryError,roomBoxes} from '../road_texture/ui/room-geometry.js';
import {roomPlan,splitRoom,mergeRoomsAtWall,duplicateStorey} from '../road_texture/ui/plan-model.js';
import {partitionFromStroke,applyPartition} from '../road_texture/ui/wall-model.js';
import {configureCatalog,applyStyle,applyFinish,surfaceFaces} from '../road_texture/ui/style-model.js';
import {createOpening,addOpening} from '../road_texture/ui/opening-model.js';
import {editSite,addDeck} from '../road_texture/ui/site-model.js';
configureCatalog(JSON.parse(await readFile(new URL('../road_texture/ui/building-catalog.json',import.meta.url))));
let count=0;const test=(name,fn)=>{fn();count++;console.log('PASS '+name);};
function sample(){const b=createBuilding('Partition house','room'),s=createStorey();b.storeys=[s];setRectangleRoom(s,{x:0,z:0,w:10,l:8},.2);applyStyle(s,'brick-townhouse');return b;}
test('vertical and horizontal drags snap and extend to their containing room boundaries',()=>{
 const s=sample().storeys[0];let r=partitionFromStroke(s,{x:.46,z:-2},{x:.5,z:2});assert.equal(r.axis,'x');assert.equal(r.coordinate,.5);assert.equal(r.start.z,-3.9);assert.equal(r.end.z,3.9);
 r=partitionFromStroke(s,{x:-2,z:1.06},{x:2,z:1},{step:.01,reach:0});assert.equal(r.axis,'z');assert.equal(r.coordinate,1.06);assert.equal(r.start.x,-4.9);assert.equal(r.end.x,4.9);
});
test('a partition creates two rooms, one shared wall and no changed exterior footprint',()=>{
 const b=sample(),s=b.storeys[0],before=structuredClone(s.footprint),old=s.rooms[0].id,result=splitRoom(s,old,'x',0),plan=roomPlan(s);
 assert.equal(s.rooms.length,2);assert.equal(result.room_ids[0],old);assert.equal(result.wall_ids.length,1);assert.deepEqual(s.footprint,before);assert.equal(plan.uses.get(result.wall_ids[0]).length,2);assert.equal(geometryError(b),null);
});
test('both children inherit exterior side overrides and independent floor assignments',()=>{
 const s=sample().storeys[0];s.walls[0].materials.right='sandstone';s.rooms[0].materials.floor='slate';const result=splitRoom(s,s.rooms[0].id,'x',0);
 const front=s.walls.filter(w=>Math.abs(w.start.z+3.9)<1e-6&&Math.abs(w.end.z+3.9)<1e-6);assert.equal(front.length,2);assert(front.every(w=>w.materials.right==='sandstone'));assert(s.rooms.every(r=>r.materials.floor==='slate'));
 applyFinish(s,'floor','oak','all',result.room_ids[1]);assert.equal(s.rooms[0].materials.floor,'slate');assert.equal(s.rooms[1].materials.floor,'oak');
});
test('opening hosts move to split segments while preserving identity and world position',()=>{
 const s=sample().storeys[0],wall=s.walls[0],o=createOpening('window',wall.id,6);addOpening(s,o);const worldX=wall.start.x+o.offset_m;splitRoom(s,s.rooms[0].id,'x',0);
 const opening=s.openings[0],host=s.walls.find(w=>w.id===opening.wall_id);assert.equal(opening.id,o.id);assert.equal(host.start.x+opening.offset_m,worldX);assert.equal(opening.facing,o.facing);
});
test('a cut through an opening, tiny rooms and invalid stroke starts reject atomically',()=>{
 const s=sample().storeys[0];addOpening(s,createOpening('window',s.walls[0].id,4.4));const before=JSON.stringify(s);
 assert.throws(()=>splitRoom(s,s.rooms[0].id,'x',0),/opening|corner/);assert.equal(JSON.stringify(s),before);assert.throws(()=>splitRoom(s,s.rooms[0].id,'x',4.5),/clear floor/);assert.equal(JSON.stringify(s),before);
 assert.throws(()=>partitionFromStroke(s,{x:20,z:20},{x:20,z:24}),/inside/);assert.throws(()=>partitionFromStroke(s,{x:0,z:0},{x:.1,z:0}),/0.3/);
});
test('repeated splits build T junctions without duplicate partition records',()=>{
 const b=sample(),s=b.storeys[0],id=s.rooms[0].id;splitRoom(s,id,'x',0);splitRoom(s,id,'z',0);const plan=roomPlan(s);
 assert.equal(s.rooms.length,3);assert.equal(new Set(s.rooms.map(r=>r.name)).size,3);assert.equal([...plan.uses.values()].filter(v=>v.length===2).length,3);assert.equal(new Set(s.walls.map(w=>w.id)).size,s.walls.length);assert.equal(geometryError(b),null);
});
test('each resulting floor is separately owned and exported with its selected material',()=>{
 const b=sample(),s=b.storeys[0],id=s.rooms[0].id,first=splitRoom(s,id,'x',0),second=splitRoom(s,id,'z',0);applyFinish(s,'floor','slate','all',id);applyFinish(s,'floor','sandstone','all',second.room_ids[1]);
 for(const [rid,material] of [[id,'slate'],[first.room_ids[1],'oak'],[second.room_ids[1],'sandstone']]){
  const floors=roomBoxes(s,0,.2).filter(p=>p.role==='slab'&&p.room_id===rid);assert(floors.length);assert(floors.every(p=>surfaceFaces(p,s).find(f=>f.normal[1]===1).material_id===material));
 }
});
test('removing a partition merges rectangular neighbors and deletes only its hosted opening',()=>{
 const b=sample(),s=b.storeys[0],before=snapshot(b,0),id=s.rooms[0].id,result=splitRoom(s,id,'x',0),wall=result.wall_ids[0];addOpening(s,createOpening('door',wall,1));const ext=createOpening('window',s.walls.find(w=>Math.abs(w.start.z+3.9)<1e-6&&Math.abs(w.end.z+3.9)<1e-6).id,.6);addOpening(s,ext);applyFinish(s,'floor','slate','all',result.room_ids[1]);
 const kept=mergeRoomsAtWall(s,wall,result.room_ids[1]);assert.equal(kept,result.room_ids[1]);assert.equal(s.rooms.length,1);assert.equal(s.rooms[0].materials.floor,'slate');assert.equal(s.openings.length,1);assert.equal(s.openings[0].id,ext.id);assert.equal(geometryError(b),null);b.revision=6;restore(b,before);assert.equal(b.storeys[0].rooms.length,1);assert.equal(b.revision,6);
});
test('orthogonal merges keep the selected floor material',()=>{
 const s=sample().storeys[0],id=s.rooms[0].id;splitRoom(s,id,'x',0);splitRoom(s,id,'z',0);const plan=roomPlan(s),wall=s.walls.find(w=>Math.abs(w.start.x)<1e-6&&Math.abs(w.end.x)<1e-6),before=s.rooms.find(r=>r.id===id).materials.floor;mergeRoomsAtWall(s,wall.id,id);assert.equal(s.rooms.length,2);assert.equal(s.rooms.find(r=>r.id===id).materials.floor,before);assert(roomPlan(s).regions.some(r=>!r.rectangular));
});
test('partitioning one storey preserves other floors and building-owned site features',()=>{
 const b=sample();duplicateStorey(b,0);editSite(b,s=>s.foundation_height_m=.6);addDeck(b,{x:0,z:-5.5,w:10,l:3});const before=JSON.stringify(b.storeys[0]),site=JSON.stringify(b.site);applyPartition(b.storeys[1],partitionFromStroke(b.storeys[1],{x:1,z:-2},{x:1,z:2}));assert.equal(JSON.stringify(b.storeys[0]),before);assert.equal(JSON.stringify(b.site),site);assert.equal(geometryError(b),null);assert(buildingBoxes(b).some(p=>p.role==='foundation'));
});
if(process.argv.includes('--fixture')){
 const b=sample();b.id='aa9900000001';const s=b.storeys[0],id=s.rooms[0].id;addOpening(s,createOpening('window',s.walls[0].id,1));const right=splitRoom(s,id,'x',0).room_ids[1],back=splitRoom(s,id,'z',0).room_ids[1];s.rooms.find(r=>r.id===id).name='Living';s.rooms.find(r=>r.id===right).name='Kitchen';s.rooms.find(r=>r.id===back).name='Study';applyFinish(s,'floor','slate','all',right);applyFinish(s,'floor','sandstone','all',back);const shared=s.walls.find(w=>roomPlan(s).uses.get(w.id).length===2);addOpening(s,createOpening('door',shared.id,.7));duplicateStorey(b,0);editSite(b,s=>s.foundation_height_m=.6);addDeck(b,{x:0,z:-5.5,w:10,l:3});await writeFile(new URL('fixtures/partitioned-rooms-v2.json',import.meta.url),JSON.stringify(b,null,2)+'\n');
}
console.log(`${count} interior wall model tests passed`);
