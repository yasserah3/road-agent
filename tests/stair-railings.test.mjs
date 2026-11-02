import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {stairLayout,editStair} from '../road_texture/ui/stair-model.js';
import {surfaceFaces,configureCatalog} from '../road_texture/ui/style-model.js';
import {snapshot,restore,readBuilding} from '../road_texture/ui/building-model.js';
const fixture=JSON.parse(await readFile(new URL('fixtures/stairs-v2.json',import.meta.url),'utf8'));
configureCatalog(JSON.parse(await readFile(new URL('../road_texture/ui/building-catalog.json',import.meta.url),'utf8')));
const railing={style:'pickets',sides:'both',height_m:1.1,material_id:'charcoal',infill_material_id:'oak'};
let count=0;function test(name,run){run();count++;console.log('PASS '+name);}
test('all types, directions, turns and styles produce closed outward railing solids without changing slab holes',()=>{
 for(const type of ['straight','l','u'])for(const rotation_deg of [0,90,180,270])for(const turn of ['left','right'])for(const style of ['pickets','horizontal','panel']){
  const s={...fixture.storeys[0].stairs[0],type,rotation_deg,turn},plain=stairLayout(s,3),l=stairLayout({...s,railing:{...railing,style}},3),rails=l.pieces.filter(p=>p.rail_faces);assert(rails.length);assert.deepEqual(l.holes,plain.holes);assert.deepEqual(l.entry,plain.entry);assert.deepEqual(l.exit,plain.exit);
  for(const p of rails){const faces=surfaceFaces(p,fixture.storeys[0]);assert.equal(faces.length,6);const centre=p.bounds.filter((_,i)=>i%2===0).map((_,i)=>(p.bounds[2*i]+p.bounds[2*i+1])/2);
   for(const f of faces){assert(Math.abs(Math.hypot(...f.normal)-1)<1e-8);const c=[0,1,2].map(k=>f.points.reduce((n,q)=>n+q[k],0)/4);assert(f.normal.reduce((n,v,k)=>n+v*(c[k]-centre[k]),0)>0);assert(f.uv.flat().every(Number.isFinite));}
  }
 }
});
test('left/right switches affect flights, while height and independent materials follow changes',()=>{
 const s=fixture.storeys[0].stairs[0],both=stairLayout({...s,railing},3),left=stairLayout({...s,railing:{...railing,sides:'left'}},3),tall=stairLayout({...s,railing:{...railing,height_m:1.4,style:'panel'}},3.6);
 assert.equal(both.pieces.filter(p=>p.role==='stair-handrail').length,2);assert.equal(left.pieces.filter(p=>p.role==='stair-handrail').length,1);assert(Math.abs(Math.max(...tall.pieces.map(p=>p.bounds[3]))-5)<1e-8);assert(tall.pieces.filter(p=>p.role==='stair-infill').every(p=>p.material_id==='oak'));assert(tall.pieces.filter(p=>p.role==='stair-handrail').every(p=>p.material_id==='charcoal'));
 assert.deepEqual(stairLayout({...s,railing:{...railing,style:'none'}},3),stairLayout(s,3));
});
test('railing edits round trip and undo atomically; bad settings reject',()=>{
 const b=structuredClone(fixture),saved=snapshot(b,0),s={...b.storeys[0].stairs[0],railing};editStair(b,0,s);assert.deepEqual(readBuilding(b).storeys[0].stairs[0].railing,railing);const before=JSON.stringify(b);
 for(const patch of [{height_m:0},{height_m:NaN},{style:'cable'},{sides:'outside'}]){assert.throws(()=>editStair(b,0,{...s,railing:{...railing,...patch}}));assert.equal(JSON.stringify(b),before);}
 restore(b,saved);assert(!b.storeys[0].stairs[0].railing);
});
console.log(`${count} stair railing tests passed`);
