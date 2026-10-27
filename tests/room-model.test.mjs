import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createBuilding,createStorey,readBuilding,snapshot,restore } from '../road_texture/ui/building-model.js';
import { rectangleRoom,setRectangleRoom,roomBoxes,geometryError } from '../road_texture/ui/room-geometry.js';
let count=0;
function test(name,run){run();count++;console.log('PASS '+name);}
function sample(){const b=createBuilding('Studio','room');b.storeys.push(createStorey());setRectangleRoom(b.storeys[0],{x:0,z:0,w:8,l:6},.2);return b;}
test('a drawn room owns four closed wall references and one floor slab',()=>{
 const b=sample(),s=b.storeys[0],room=rectangleRoom(s);
 assert.equal(room.walls.length,4);assert.equal(new Set(s.walls.map(w=>w.id)).size,4);
 for(let i=0;i<4;i++)assert.deepEqual(room.walls[i].end,room.walls[(i+1)%4].start);
 assert.equal(roomBoxes(s,0,.2).length,5);assert.equal(roomBoxes(s,0,.2)[4].bounds[2],-.2);
 assert.equal(geometryError(b),null);
});
test('resize and thickness edits preserve wall/room/footprint identity and materials',()=>{
 const b=sample(),s=b.storeys[0],ids=[s.footprint.id,...s.walls.map(w=>w.id),s.rooms[0].id];
 s.walls[0].materials.left='plaster';s.rooms[0].materials.floor='oak';
 setRectangleRoom(s,{x:2,z:-3,w:12,l:9},.4);
 assert.deepEqual([s.footprint.id,...s.walls.map(w=>w.id),s.rooms[0].id],ids);
 assert.equal(s.walls[0].materials.left,'plaster');assert.equal(s.rooms[0].materials.floor,'oak');assert.equal(rectangleRoom(s).thickness,.4);
});
test('impossible edits reject before mutating a room',()=>{
 const s=sample().storeys[0],before=JSON.stringify(s);
 assert.throws(()=>setRectangleRoom(s,{x:0,z:0,w:1,l:1},.4),/clear interior/);
 assert.equal(JSON.stringify(s),before);
 assert.throws(()=>setRectangleRoom(s,{x:5000,z:0,w:8,l:6},.2),/coordinate range/);
 assert.equal(JSON.stringify(s),before);
});
test('undo restores geometry and semantic identities without reverting the save revision',()=>{
 const b=sample(),before=snapshot(b,0),s=b.storeys[0];
 setRectangleRoom(s,{x:1,z:2,w:10,l:7},.3);b.revision=4;
 restore(b,before);assert.deepEqual(b.storeys,before.design.storeys);assert.equal(b.revision,4);assert.equal(geometryError(b),null);
});
test('unsupported layouts are preserved but explicitly rejected for generation',()=>{
 const b=sample();b.storeys[0].walls[0].end.x-=1;
 assert.match(geometryError(b),/rectangular room/);assert.throws(()=>roomBoxes(b.storeys[0],0,.2));
});
const fixture=readBuilding(JSON.parse(await readFile(new URL('fixtures/room-v2.json',import.meta.url),'utf8')));
test('Python fixture has identical recognized room semantics regardless of wall array order',()=>{
 const before=roomBoxes(fixture.storeys[0],0,.2);fixture.storeys[0].walls.reverse();
 assert.deepEqual(roomBoxes(fixture.storeys[0],0,.2),before);
});
console.log(`${count} room model tests passed`);
