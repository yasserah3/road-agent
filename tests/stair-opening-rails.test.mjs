import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {openingRailSegments} from '../road_texture/ui/stair-opening-rails.js';
import {stairLayout,stairsForStorey,editStair} from '../road_texture/ui/stair-model.js';
import {snapshot,restore,readBuilding} from '../road_texture/ui/building-model.js';
const fixture=JSON.parse(await readFile(new URL('fixtures/stairs-v2.json',import.meta.url),'utf8'));
const settings={style:'horizontal',height_m:1.1,sides:'both',material_id:'charcoal',infill_material_id:'oak'};
let count=0;function test(name,run){run();count++;console.log('PASS '+name);}
test('opening union boundary has no internal rails and leaves the exit edge clear',()=>{
 const segments=openingRailSegments([[0,1,0,2],[0,2,2,3],[1,3,2,3]],[3,4,2,3],3);
 assert.equal(segments.length,5);assert(segments.every(([a,b])=>a[1]===3&&b[1]===3));assert(!segments.some(([a,b])=>a[0]===3.04&&b[0]===3.04));
 const simple=openingRailSegments([[0,1,0,3]],[0,1,3,4],3);assert.equal(simple.length,3);assert(!simple.some(([a,b])=>a[2]===3.04&&b[2]===3.04));
});
test('guards follow every stair type, rotation and turn at the upper finished floor',()=>{
 for(const type of ['straight','l','u'])for(const rotation_deg of [0,90,180,270])for(const turn of ['left','right']){
  const s={...fixture.storeys[0].stairs[0],type,rotation_deg,turn,opening_railing:settings},layout=stairLayout(s,3,.7),plain=stairLayout({...s,opening_railing:undefined},3,.7),guards=layout.pieces.filter(p=>p.opening_guard);assert(guards.length);assert.deepEqual(layout.holes,plain.holes);assert(Math.abs(Math.min(...guards.map(p=>p.bounds[2]))-3.7)<1e-8);assert(Math.abs(Math.max(...guards.map(p=>p.bounds[3]))-4.8)<1e-8);assert(guards.every(p=>p.rail_faces.length===6));
 }
});
test('guards belong to the upper storey, stay on intact indoor slab and remain independent of flight rails',()=>{
 const b=structuredClone(fixture),s=b.storeys[0].stairs[0];s.opening_railing=settings;
 assert(!stairsForStorey(b,0).some(p=>p.opening_guard));const upper=stairsForStorey(b,1,3).filter(p=>p.opening_guard);assert(upper.length);assert(upper.every(p=>p.stair_id===s.id));
 s.railing={...settings,style:'pickets',height_m:.8};assert.deepEqual(stairsForStorey(b,1,3).filter(p=>p.opening_guard),upper);
 const p=upper.find(p=>p.role==='stair-opening-post'),v=p.bounds;b.storeys[1].features=[{id:'guard_col',name:'Column',kind:'column',x:(v[0]+v[1])/2,z:(v[4]+v[5])/2,width_m:.1,depth_m:.1,height_m:null,base_m:0,thickness_m:.06,offset_m:0,railing:false,railing_height_m:1,material_id:'oak'}];assert(stairsForStorey(b,1,3).filter(p=>p.opening_guard).length<upper.length);
});
test('guard settings save, move, remove and undo with the source stair atomically',()=>{
 const b=structuredClone(fixture),old=snapshot(b,0),s={...b.storeys[0].stairs[0],opening_railing:settings};editStair(b,0,s);assert.deepEqual(readBuilding(b).storeys[0].stairs[0].opening_railing,settings);const before=JSON.stringify(b);assert.throws(()=>editStair(b,0,{...s,opening_railing:{...settings,height_m:9}}));assert.equal(JSON.stringify(b),before);editStair(b,0,{...s,z:s.z+.2});assert(stairsForStorey(b,1,3).some(p=>p.opening_guard));editStair(b,0,s,true);assert(!stairsForStorey(b,1,3).length);restore(b,old);assert(!b.storeys[0].stairs[0].opening_railing);
});
console.log(`${count} opening guard tests passed`);
