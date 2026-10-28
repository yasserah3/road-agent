import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {buildingBoxes} from '../road_texture/ui/room-geometry.js';
import {trimUnderSlabs} from '../road_texture/ui/storey-geometry.js';
let count=0;function test(name,run){run();count++;console.log('PASS '+name);}
const fixture=JSON.parse(await readFile(new URL('fixtures/joined-storeys-v2.json',import.meta.url),'utf8'));
test('covered lower walls stop at the upper slab underside without changing the design',()=>{
 const before=JSON.stringify(fixture),pieces=buildingBoxes(fixture),lower=pieces.filter(p=>p.storey_id===fixture.storeys[0].id&&p.role==='wall');
 assert(lower.length);assert(lower.every(p=>p.bounds[3]<=2.8+1e-6));
 assert.equal(JSON.stringify(fixture),before);
 const upper=pieces.filter(p=>p.storey_id===fixture.storeys[1].id&&p.role==='wall');assert(upper.every(p=>p.bounds[3]<=6)&&upper.some(p=>p.bounds[3]===6));
});
test('setbacks preserve uncovered wall caps and clip only covered volumes',()=>{
 const p={id:'wall_a',wall_id:'wall_a',role:'wall',bounds:[0,10,0,3,0,.2]},slab={role:'slab',bounds:[0,5,2.8,3,-1,1]};
 const pieces=trimUnderSlabs([p],[slab]);assert.equal(pieces.length,2);
 assert(pieces.some(p=>p.bounds[0]===5&&p.bounds[1]===10&&p.bounds[3]===3));
 assert(pieces.some(p=>p.bounds[0]===0&&p.bounds[1]===5&&p.bounds[3]===2.8));
 assert.equal(new Set(pieces.map(p=>p.id)).size,2);assert(pieces.every(p=>p.wall_id==='wall_a'));
});
test('different balcony thicknesses trim columns without overlapping or hiding exposed sides',()=>{
 const p={id:'feature_a_body',feature_id:'feature_a',material_id:'sandstone',role:'column',bounds:[0,2,0,3,0,2]};
 const slabs=[{bounds:[0,1,2.8,3,0,2]},{bounds:[1,2,2.7,3,0,2]}];
 const pieces=trimUnderSlabs([p],slabs);assert(pieces.length);assert(pieces.every(p=>p.material_id==='sandstone'&&p.feature_id==='feature_a'));
 for(const p of pieces)for(const s of slabs)assert(![0,2,4].every(k=>Math.min(p.bounds[k+1],s.bounds[k+1])-Math.max(p.bounds[k],s.bounds[k])>1e-6));
 const volume=pieces.reduce((a,p)=>a+(p.bounds[1]-p.bounds[0])*(p.bounds[3]-p.bounds[2])*(p.bounds[5]-p.bounds[4]),0);assert(Math.abs(volume-11)<1e-9);
});
console.log(`${count} storey geometry tests passed`);
