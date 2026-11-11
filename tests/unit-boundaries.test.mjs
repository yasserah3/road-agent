import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {unitsForFloor,unitContains,canWalkUnit,floorAtHeight} from '../road_texture/ui/web-floors.js';
import {sanitizeProperties} from '../road_texture/ui/web-selection.js';
const context={window:{}};vm.runInNewContext(fs.readFileSync(new URL('../road_texture/ui/unit-boundaries.js',import.meta.url),'utf8'),context);const G=context.window.UnitBoundaries;
test('concave boundaries allow adjacent apartments despite overlapping bounding boxes',()=>{
 const l=[[0,0],[3,0],[3,3],[6,3],[6,6],[0,6]],corner=[[3,0],[6,0],[6,3],[3,3]];
 assert(G.valid(l));assert(G.valid(corner));assert.equal(G.overlap(l,corner),false);assert(G.overlap(l,l));assert(G.overlap(l,[[2,2],[4,2],[4,4],[2,4]]));
 assert(G.contains(G.insidePoint(l),l,true));assert.equal(G.valid([[0,0],[2,2],[0,2],[2,0]]),false);assert.equal(G.valid([[0,0],[2,0],[2,0],[0,2]]),false);
});
test('exported imported-unit picking and walking honor polygon recesses',()=>{
 const polygon=[[0,0],[3,0],[3,3],[6,3],[6,6],[0,6]];
 const properties=sanitizeProperties({units:[{id:'l',floor:1,polygon,bounds:[0,0,6,6],room_count:3}]});assert.deepEqual(properties.units[0].polygon,polygon);
 const floor={number:1,id:'floor_import_1',plan:{bounds:[0,0,6,6],rooms:[{id:'l',points:polygon,label:[1,1],area_m2:27}],walls:[],openings:[],holes:[]}};
 const [unit]=unitsForFloor(floor,{properties},0);assert(unitContains(unit,[1,1]));assert.equal(unitContains(unit,[5,1]),false);assert.equal(canWalkUnit(floor.plan,unit,[5,1]),false);assert.equal(unit.room_count,3);
});

test('reviewed assignments validate separately on each floor and reject same-floor overlap',async()=>{
 const {validateImportedSetup}=await import('../road_texture/ui/imported-setup-model.js');
 const floors=[{number:1,elevation_m:.2,height_m:2.8},{number:2,elevation_m:3.2,height_m:2.8}];
 const units=floors.map((f,i)=>({id:'u'+i,number:String(i+1),floor:f.number,elevation_m:f.elevation_m,height_m:f.height_m,polygon:[[0,0],[4,0],[4,4],[0,4]]}));
 assert.doesNotThrow(()=>validateImportedSetup(floors,units,{width_m:10,depth_m:10},G));
 assert.throws(()=>validateImportedSetup(floors,[...units,{...units[0],id:'duplicate'}],{width_m:10,depth_m:10},G),/overlaps/);
 assert.doesNotThrow(()=>validateImportedSetup(floors,units.slice(0,1),{width_m:10,depth_m:10},G));assert.doesNotThrow(()=>validateImportedSetup(floors,[],{width_m:10,depth_m:10},G));
});

test('facade floor picking assigns imported slab gaps to the floor below',()=>{
 const floors=[{id:'ground',elevation_m:.2,height_m:2.8},{id:'first',elevation_m:3.2,height_m:2.8},{id:'second',elevation_m:6.2,height_m:2.8}];
 assert.equal(floorAtHeight(floors,{},3.05,0).id,'ground');assert.equal(floorAtHeight(floors,{},3.4,0).id,'first');assert.equal(floorAtHeight(floors,{},0,0).id,'ground');
});

test('unassigned imported floors remain viewable without invented apartments',()=>{
 const floors=[{number:1,elevation_m:0,height_m:3}];const properties=sanitizeProperties({floors,units:[]});assert.deepEqual(properties.floors,floors);
 const floor={id:'floor_import_1',number:1,plan:{bounds:[-5,-5,5,5],units_defined:false,rooms:[]}};
 assert.deepEqual(unitsForFloor(floor,{properties},0),[]);
});

test('plain imported exports explain missing saved floors and reject stale geometry metadata',async()=>{
 const {embedFloorViews}=await import('../road_texture/ui/web-export.js');
 const id='123456abcdef',make=()=>({scene:{object:{userData:{road_object:{id:'copy',kind:'object',format:'fbx',object_id:id}},children:[]}}});
 const state=make(),reason='No saved floors. Apply detected floors and save properties.';
 await embedFloorViews({},state,()=>assert.fail('No model should load'),async()=>({ok:true,json:async()=>({available:false,reason,floors:[]})}));
 assert.equal(state.floorCatalog[id].reason,reason);
 await assert.rejects(()=>embedFloorViews({},make(),()=>assert.fail('Stale geometry must not load'),async()=>({ok:true,json:async()=>({available:true,floors:[{id:'floor_import_1'}]})})),/Update the 3D scene/);
});
