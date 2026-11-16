import test from 'node:test';
import assert from 'node:assert/strict';
import {createBuilding,createStorey,setFootprint,readBuilding,serializeBuilding} from '../road_texture/ui/building-model.js';
import {setRectangleRoom} from '../road_texture/ui/room-geometry.js';
import {newFloorFromOutline} from '../road_texture/ui/floor-workflow.js';

function sample(){const model=createBuilding('Floor workflow','room'),ground=createStorey('floor',4);setRectangleRoom(ground,{x:2,z:-3,w:12,l:8});model.storeys.push(ground);return {model,ground};}
test('matched floor gets a fresh shell and independent finishes without copying attachments',()=>{
  const {model,ground}=sample();ground.rooms[0].materials.floor='oak';
  const before=serializeBuilding(model),next=newFloorFromOutline(model,ground);
  assert.deepEqual(serializeBuilding(model),before);
  assert.deepEqual(next.footprint.rect,ground.footprint.rect);
  assert.equal(next.height_m,3);assert.equal(next.walls.length,4);assert.equal(next.rooms.length,1);
  assert.notEqual(next.id,ground.id);assert.notEqual(next.footprint.id,ground.footprint.id);
  assert.equal(new Set([...ground.walls,...next.walls].map(w=>w.id)).size,8);
  assert.deepEqual(next.openings,[]);assert.equal(next.stairs,undefined);
  next.rooms[0].materials.floor='slate';assert.equal(ground.rooms[0].materials.floor,'oak');
  model.storeys.push(next);assert.equal(readBuilding(model).storeys.length,2);
});
test('draw mode starts with no geometry; modular mode keeps a clean workshop',()=>{
  const {model,ground}=sample();const draw=newFloorFromOutline(model,ground,{draw:true});
  assert.equal(draw.footprint,null);assert.deepEqual(draw.rooms,[]);
  const modular=newFloorFromOutline(model,ground,{freeBuild:true});
  assert.equal(modular.free_build,true);assert.deepEqual(modular.workshop,[]);assert.deepEqual(modular.rooms,[]);assert.deepEqual(modular.footprint.rect,ground.footprint.rect);
  modular.footprint.rect.w=20;assert.equal(ground.footprint.rect.w,12);
});
test('box workflow remains boxes and missing or roof outlines cannot create floors',()=>{
  const model=createBuilding(),below=createStorey();setFootprint(below,{x:0,z:0,w:10,l:6});
  const next=newFloorFromOutline(model,below);assert.deepEqual(next.rooms,[]);assert.deepEqual(next.footprint.rect,below.footprint.rect);
  assert.throws(()=>newFloorFromOutline(model,createStorey()),/Draw a floor/);
  assert.throws(()=>newFloorFromOutline(model,{...below,kind:'roof'}),/Draw a floor/);
});

test('starter house is a valid independent design with hosted openings, finishes and roof',async()=>{
  const {configureCatalog}=await import('../road_texture/ui/style-model.js');
  const {readFile}=await import('node:fs/promises');
  configureCatalog(JSON.parse(await readFile(new URL('../road_texture/ui/building-catalog.json',import.meta.url))));
  const {createStarterHouse}=await import('../road_texture/ui/building-presets.js');
  const {buildingBoxes}=await import('../road_texture/ui/room-geometry.js');
  const a=createStarterHouse(),b=createStarterHouse();
  assert.notEqual(a.id,b.id);assert.equal(readBuilding(a).storeys.length,3);
  assert.equal(a.storeys[0].openings.filter(o=>o.kind==='door').length,1);
  assert.equal(a.storeys[1].openings.filter(o=>o.kind==='window').length,4);
  assert.equal(a.storeys[2].roof.type,'gable');assert.equal(a.storeys[0].rooms[0].style_id,'stone-studio');
  assert(buildingBoxes(a).length>10);
});
