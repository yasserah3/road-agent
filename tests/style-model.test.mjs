import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {configureCatalog,getCatalog,applyStyle,applyFinish,surfaceFaces} from '../road_texture/ui/style-model.js';
import {setRectangleRoom,roomBoxes} from '../road_texture/ui/room-geometry.js';
import {snapshot,restore} from '../road_texture/ui/building-model.js';
const catalog=JSON.parse(await readFile(new URL('../road_texture/ui/building-catalog.json',import.meta.url),'utf8'));configureCatalog(catalog);
const fixture=JSON.parse(await readFile(new URL('fixtures/openings-v2.json',import.meta.url),'utf8'));
const sample=()=>structuredClone(fixture);let count=0;
function test(name,run){run();count++;console.log('PASS '+name);}
test('catalog defines three styles with all five typed original slots',()=>{assert.equal(getCatalog().styles.length,3);for(const s of getCatalog().styles)assert.equal(Object.keys(s.slots).length,5);});
test('style application preserves design and opening identities',()=>{
 const b=sample(),s=b.storeys[0],before=structuredClone(s);applyStyle(s,'brick-townhouse');
 assert.deepEqual(s.openings,before.openings);assert.deepEqual(s.walls.map(w=>w.id),before.walls.map(w=>w.id));assert.equal(s.rooms[0].id,before.rooms[0].id);assert.equal(s.rooms[0].style_id,'brick-townhouse');
 assert.ok(s.walls.every(w=>w.materials.left==='plaster-ivory'&&w.materials.right==='brick-warm'));
});
test('interior, exterior and floor overrides remain independent',()=>{
 const s=sample().storeys[0];applyStyle(s,'brick-townhouse');applyFinish(s,'interior','paint-sage',s.walls[0].id);applyFinish(s,'floor','slate');
 assert.equal(s.walls[0].materials.left,'paint-sage');assert.equal(s.walls[0].materials.right,'brick-warm');assert.equal(s.walls[1].materials.left,'plaster-ivory');assert.equal(s.rooms[0].materials.floor,'slate');
});
test('resize keeps style, finishes and all opening host references',()=>{
 const s=sample().storeys[0];applyStyle(s,'stone-studio');applyFinish(s,'interior','paint-sage');const openings=structuredClone(s.openings);
 setRectangleRoom(s,{x:2,z:-1,w:12,l:9},.3);assert.equal(s.rooms[0].style_id,'stone-studio');assert.ok(s.walls.every(w=>w.materials.left==='paint-sage'));assert.deepEqual(s.openings,openings);
 assert.equal(roomBoxes(s,0,.2).filter(p=>p.role==='corner-trim').length,8);
});
test('style undo restores all assignments as one operation',()=>{
 const b=sample(),before=snapshot(b,0);applyStyle(b.storeys[0],'coastal-render');b.revision=10;restore(b,before);assert.deepEqual(b.storeys,before.design.storeys);assert.equal(b.revision,10);
});
test('finish modules never exceed their nominal length or stretch UV density',()=>{
 const s=sample().storeys[0];applyStyle(s,'brick-townhouse');const faces=roomBoxes(s,0,.2).flatMap(p=>surfaceFaces(p,s));
 assert.ok(faces.some(f=>f.slot==='wall_short'));assert.ok(faces.some(f=>f.slot==='wall_long'));assert.ok(faces.some(f=>f.material_id==='brick-warm'));
 for(const f of faces.filter(f=>f.slot==='wall_short'||f.slot==='wall_long')){const u=f.uv.map(p=>p[0]);assert.ok(Math.max(...u)-Math.min(...u)<=2/1+1e-8);}
});
test('invalid catalog fits and unknown finish commands reject before changing data',()=>{
 const s=sample().storeys[0],before=structuredClone(s);assert.throws(()=>applyFinish(s,'exterior','unknown'));assert.throws(()=>applyStyle(s,'unknown'));assert.deepEqual(s,before);
 for(const key of ['wall_short','wall_long']){const broken=structuredClone(catalog);broken.styles[0].slots[key].nominal_length_m=0;assert.throws(()=>configureCatalog(broken),/module length/);}configureCatalog(catalog);
});
console.log(`${count} style model tests passed`);
