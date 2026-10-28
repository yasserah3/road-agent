import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createBuilding,createStorey,snapshot,restore} from '../road_texture/ui/building-model.js';
import {setRectangleRoom,geometryError,roomBoxes} from '../road_texture/ui/room-geometry.js';
import {roomPlan,carveRoom,mergeRoomsAtWall,deleteRoom,duplicateStorey} from '../road_texture/ui/plan-model.js';
import {roomDragFromStroke,applyPartition} from '../road_texture/ui/wall-model.js';
import {configureCatalog,applyStyle,applyFinish,surfaceFaces} from '../road_texture/ui/style-model.js';
import {createOpening,addOpening} from '../road_texture/ui/opening-model.js';
import {editSite,addDeck,groundRects} from '../road_texture/ui/site-model.js';
import {contains,area} from '../road_texture/ui/orthogonal.js';
configureCatalog(JSON.parse(await readFile('road_texture/ui/building-catalog.json','utf8')));
let count=0;const test=(name,fn)=>{fn();count++;console.log('PASS '+name);};
function sample(){const b=createBuilding('Room drag house','room'),s=createStorey();b.storeys=[s];setRectangleRoom(s,{x:0,z:0,w:12,l:10},.2);applyStyle(s,'brick-townhouse');return b;}
test('all four corner drags add two shared walls and retain one L-shaped remainder',()=>{
 for(const sx of [-1,1])for(const sz of [-1,1]){const b=sample(),s=b.storeys[0],before=structuredClone(s.footprint),id=s.rooms[0].id,r=roomDragFromStroke(s,{x:sx*5.95,z:sz*4.95},{x:sx*2,z:sz*1});assert.equal(r.new_wall_count,2);const result=applyPartition(s,r),p=roomPlan(s);assert.equal(result.new_wall_count,2);assert.equal(s.rooms.length,2);assert.equal(p.regions.find(r=>r.room.id===id).points.length,6);assert.deepEqual(s.footprint,before);assert.equal(geometryError(b),null);assert(Math.abs(p.regions.reduce((a,r)=>a+r.area,0)-11.8*9.8)<1e-6);}
});
test('all four wall drags add three shared walls and retain one U-shaped remainder',()=>{
 for(const side of ['front','back','left','right']){const b=sample(),s=b.storeys[0],start=['front','back'].includes(side)?{x:-2,z:side==='front'?-4.9:4.9}:{x:side==='left'?-5.9:5.9,z:-2},end=['front','back'].includes(side)?{x:2,z:side==='front'?-1:1}:{x:side==='left'?-1:1,z:2},r=roomDragFromStroke(s,start,end);assert.equal(r.new_wall_count,3);applyPartition(s,r);assert.equal(roomPlan(s).regions[0].points.length,8);assert.equal(s.rooms.length,2);assert.equal(geometryError(b),null);}
});
test('repeated room drags work inside a shaped remainder and choose the correct side of a shared wall',()=>{
 const s=sample().storeys[0],id=s.rooms[0].id;applyPartition(s,roomDragFromStroke(s,{x:-5.9,z:-4.9},{x:-2,z:-1}));const r=roomDragFromStroke(s,{x:-2,z:-3},{x:1,z:-1},{roomId:s.rooms[1].id});assert.equal(r.room_id,id);applyPartition(s,r);assert.equal(s.rooms.length,3);roomPlan(s);
});
test('interior starts, outside drags, thin corridors and cuts through openings reject atomically',()=>{
 const s=sample().storeys[0],id=s.rooms[0].id;assert.throws(()=>roomDragFromStroke(s,{x:0,z:0},{x:2,z:2}),/corner or wall/);
 for(const rect of [{x:0,z:0,w:2,l:2},{x:-6,z:-4,w:3,l:3},{x:-.15,z:-2.9,w:11.5,l:4}]){const before=JSON.stringify(s);assert.throws(()=>carveRoom(s,id,rect));assert.equal(JSON.stringify(s),before);}
 addOpening(s,createOpening('window',s.walls[0].id,3.4));const before=JSON.stringify(s);assert.throws(()=>applyPartition(s,roomDragFromStroke(s,{x:-5.9,z:-4.9},{x:-2,z:-1})),/opening|corner/);assert.equal(JSON.stringify(s),before);
});
test('each L/U floor owns its clear interior and keeps independently assigned materials',()=>{
 const b=sample(),s=b.storeys[0],result=applyPartition(s,roomDragFromStroke(s,{x:-2,z:-4.9},{x:2,z:-1}));applyFinish(s,'floor','slate','all',result.room_ids[1]);const p=roomPlan(s),floors=roomBoxes(s,0,.2).filter(p=>p.role==='slab');
 for(let x=-5.7;x<5.8;x+=.3)for(let z=-4.7;z<4.8;z+=.3){if(s.walls.some(w=>x>Math.min(w.start.x,w.end.x)-.11&&x<Math.max(w.start.x,w.end.x)+.11&&z>Math.min(w.start.z,w.end.z)-.11&&z<Math.max(w.start.z,w.end.z)+.11))continue;const room=p.regions.find(r=>contains(r.points,x,z)).room,tiles=floors.filter(p=>x>p.bounds[0]+1e-7&&x<p.bounds[1]-1e-7&&z>p.bounds[4]+1e-7&&z<p.bounds[5]-1e-7);if(!tiles.length)continue;assert.equal(tiles.length,1);assert.equal(tiles[0].room_id,room.id);assert.equal(surfaceFaces(tiles[0],s).find(f=>f.normal[1]===1).material_id,room.materials.floor||'oak');}
});
test('merging a carved room restores the whole floor and selected material; undo restores both',()=>{
 const b=sample(),s=b.storeys[0],r=applyPartition(s,roomDragFromStroke(s,{x:-5.9,z:-4.9},{x:-2,z:-1})),before=snapshot(b,0);applyFinish(s,'floor','slate','all',r.room_ids[1]);mergeRoomsAtWall(s,r.wall_ids[0],r.room_ids[1]);assert.equal(s.rooms.length,1);assert.equal(s.rooms[0].materials.floor,'slate');assert(roomPlan(s).regions[0].rectangular);restore(b,before);assert.equal(b.storeys[0].rooms.length,2);
});
test('deleting a carved room leaves a true floor notch and matching foundation footprint',()=>{
 const b=sample(),s=b.storeys[0],r=applyPartition(s,roomDragFromStroke(s,{x:-5.9,z:-4.9},{x:-2,z:-1}));deleteRoom(s,r.room_ids[1]);assert(!roomPlan(s).regions[0].rectangular);assert(!roomBoxes(s,0,.2).some(p=>p.role==='slab'&&-4>p.bounds[0]&&-4<p.bounds[1]&&-3>p.bounds[4]&&-3<p.bounds[5]));assert(!groundRects(b).some(p=>-4>p[0]&&-4<p[1]&&-3>p[2]&&-3<p[3]));
});
test('openings retain world position and other storeys and site data stay unchanged',()=>{
 const b=sample(),s=b.storeys[0],w=s.walls[0];addOpening(s,createOpening('window',w.id,1));const o=structuredClone(s.openings[0]),world=w.start.x+o.offset_m;duplicateStorey(b,0);editSite(b,s=>s.foundation_height_m=.6);addDeck(b,{x:0,z:-6.5,w:12,l:3});const other=JSON.stringify(b.storeys[1]),site=JSON.stringify(b.site);applyPartition(s,roomDragFromStroke(s,{x:-5.9,z:-4.9},{x:-2,z:-1}));const host=s.walls.find(w=>w.id===s.openings[0].wall_id);assert.equal(host.start.x+s.openings[0].offset_m,world);assert.equal(s.openings[0].id,o.id);assert.equal(JSON.stringify(b.storeys[1]),other);assert.equal(JSON.stringify(b.site),site);assert.equal(geometryError(b),null);
});
if(process.argv.includes('--fixture')){
 const b=sample();b.id='aa9800000001';const s=b.storeys[0],id=s.rooms[0].id,corner=applyPartition(s,roomDragFromStroke(s,{x:-5.9,z:-4.9},{x:-2,z:-1})),wall=applyPartition(s,roomDragFromStroke(s,{x:0,z:-4.9},{x:3,z:-1}));s.rooms.find(r=>r.id===id).name='Living';s.rooms.find(r=>r.id===corner.room_ids[1]).name='Study';s.rooms.find(r=>r.id===wall.room_ids[1]).name='Kitchen';applyFinish(s,'floor','slate','all',corner.room_ids[1]);applyFinish(s,'floor','sandstone','all',wall.room_ids[1]);addOpening(s,createOpening('door',corner.wall_ids.find(id=>{const w=s.walls.find(w=>w.id===id);return w&&Math.hypot(w.end.x-w.start.x,w.end.z-w.start.z)>2}),.7));duplicateStorey(b,0);editSite(b,s=>s.foundation_height_m=.6);addDeck(b,{x:0,z:-6.5,w:12,l:3});await writeFile('tests/fixtures/room-drag-v2.json',JSON.stringify(b,null,2)+'\n');
}
console.log(`${count} room drag tests passed`);
