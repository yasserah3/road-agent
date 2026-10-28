import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {snapshot,restore} from '../road_texture/ui/building-model.js';
import {setRectangleRoom,setRoomHeight,rectangleRoom,roomBoxes} from '../road_texture/ui/room-geometry.js';
import {createOpening,addOpening,updateOpening,duplicateOpening,validateOpenings,openingOffsetAtPoint,draggedOpeningOffset} from '../road_texture/ui/opening-model.js';
const fixture=JSON.parse(await readFile(new URL('fixtures/room-v2.json',import.meta.url),'utf8'));
const sample=()=>structuredClone(fixture);
let count=0;function test(name,run){run();count++;console.log('PASS '+name);}
function door(s){const o=createOpening('door',s.walls[0].id,1);addOpening(s,o);return o;}
test('create door and window with stable host and default dimensions',()=>{
 const s=sample().storeys[0],d=door(s),w=createOpening('window',s.walls[0].id,3);addOpening(s,w);
 assert.equal(d.sill_m,0);assert.equal(w.sill_m,.9);assert.equal(s.openings.length,2);validateOpenings(s);
 assert.ok(roomBoxes(s,0,.2).length>5);
});
test('editing and host reassignment preserve opening identity',()=>{
 const s=sample().storeys[0],d=door(s);
 updateOpening(s,d.id,{offset_m:2,width_m:1.3});updateOpening(s,d.id,{wall_id:s.walls[1].id});
 assert.equal(s.openings[0].id,d.id);assert.equal(s.openings[0].wall_id,s.walls[1].id);
});
test('invalid corner, overlap, height and sill edits are atomic',()=>{
 const s=sample().storeys[0],d=door(s),before=JSON.stringify(s);
 for(const patch of [{offset_m:0},{width_m:20},{height_m:3},{sill_m:.2}]){assert.throws(()=>updateOpening(s,d.id,patch));assert.equal(JSON.stringify(s),before);}
 assert.throws(()=>addOpening(s,createOpening('window',d.wall_id,1.5)),/between/);assert.equal(JSON.stringify(s),before);
});
test('room resize, thickness and height changes reject stranded openings atomically',()=>{
 const s=sample().storeys[0],d=door(s);updateOpening(s,d.id,{offset_m:5});const before=JSON.stringify(s);
 assert.throws(()=>setRectangleRoom(s,{x:2,z:-1,w:5,l:6},.2),/corner/);assert.equal(JSON.stringify(s),before);
 assert.throws(()=>setRoomHeight(s,2),/above/);assert.equal(JSON.stringify(s),before);
 setRoomHeight(s,4);setRectangleRoom(s,{x:3,z:1,w:10,l:8},.3);
 assert.equal(s.openings[0].offset_m,5);assert.equal(s.openings[0].wall_id,d.wall_id);assert.equal(s.openings[0].id,d.id);rectangleRoom(s);
});
test('duplicate finds free space, receives a new ID and respects collision checks',()=>{
 const s=sample().storeys[0],d=door(s),copy=duplicateOpening(s,d.id);
 assert.notEqual(copy,d.id);assert.equal(s.openings.length,2);assert.equal(s.openings[1].offset_m,2.1);validateOpenings(s);
});
test('flip changes facing without moving the hole and delete fills it',()=>{
 const s=sample().storeys[0],d=door(s),before=roomBoxes(s,0,.2).filter(p=>p.role==='wall');
 updateOpening(s,d.id,{facing:'right'});assert.deepEqual(roomBoxes(s,0,.2).filter(p=>p.role==='wall'),before);
 s.openings=[];assert.equal(roomBoxes(s,0,.2).length,5);
});
test('whole-design history restores opening identities and parameters',()=>{
 const b=sample(),s=b.storeys[0],d=door(s),before=snapshot(b,0);updateOpening(s,d.id,{offset_m:3,facing:'right'});b.revision=7;
 restore(b,before);assert.deepEqual(b.storeys,before.design.storeys);assert.equal(b.revision,7);
});
test('invalid window and exhausted duplicate space are explained',()=>{
 const s=sample().storeys[0],w=createOpening('window',s.walls[0].id,1);w.sill_m=0;assert.throws(()=>addOpening(s,w),/below/);
 const d=door(s);updateOpening(s,d.id,{offset_m:.2,width_m:7.4});assert.throws(()=>duplicateOpening(s,d.id),/No free space/);
});
test('cursor placement follows all four directed wall orientations',()=>{
 for(const end of [{x:10,z:0},{x:-10,z:0},{x:0,z:10},{x:0,z:-10}]){
  const w={start:{x:2,z:3},end:{x:2+end.x,z:3+end.z}};
  assert.equal(openingOffsetAtPoint(w,{x:2+end.x*.3,z:3+end.z*.3},1),2.5);
 }
 assert.throws(()=>openingOffsetAtPoint({start:{x:0,z:0},end:{x:0,z:0}},{x:0,z:0},1),/Invalid/);
});
test('drag keeps the grabbed offset instead of jumping to cursor centre',()=>{
 const w={start:{x:0,z:0},end:{x:0,z:-8}},o={offset_m:2,width_m:1};
 assert.equal(draggedOpeningOffset(w,o,{x:.4,z:-2.1},{x:.4,z:-2.1}),2);
 assert.equal(draggedOpeningOffset(w,o,{x:.4,z:-2.1},{x:3,z:-3.4},v=>Math.round(v*10)/10),3.3);
});
test('off-centre door placement and reposition preserve host and history',()=>{
 const b=sample(),s=b.storeys[0],w=s.walls[0],n=Math.hypot(w.end.x-w.start.x,w.end.z-w.start.z);
 const point=t=>({x:w.start.x+(w.end.x-w.start.x)*t/n,z:w.start.z+(w.end.z-w.start.z)*t/n});
 const d=createOpening('door',w.id,openingOffsetAtPoint(w,point(2),1));addOpening(s,d);
 assert.equal(d.offset_m,1.5);const before=snapshot(b,0);
 updateOpening(s,d.id,{offset_m:draggedOpeningOffset(w,d,point(1.6),point(3.1))});
 assert.equal(s.openings[0].offset_m,3);assert.equal(s.openings[0].wall_id,w.id);assert.equal(s.openings[0].id,d.id);
 restore(b,before);assert.equal(b.storeys[0].openings[0].offset_m,1.5);
});
test('dragging into another opening or past a corner leaves the design unchanged',()=>{
 const s=sample().storeys[0],d=door(s);addOpening(s,createOpening('window',d.wall_id,3));
 const before=JSON.stringify(s),w=s.walls[0];
 for(const point of [w.start,{x:w.end.x,z:w.end.z}]){assert.throws(()=>updateOpening(s,d.id,{offset_m:openingOffsetAtPoint(w,point,d.width_m)}));assert.equal(JSON.stringify(s),before);}
 assert.throws(()=>updateOpening(s,d.id,{offset_m:3}),/between/);assert.equal(JSON.stringify(s),before);
});
console.log(`${count} opening model tests passed`);
