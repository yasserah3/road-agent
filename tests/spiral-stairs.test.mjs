import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {stairLayout,editStair,stairsForStorey} from '../road_texture/ui/stair-model.js';
import {buildingBoxes} from '../road_texture/ui/room-geometry.js';
import {surfaceFaces,configureCatalog} from '../road_texture/ui/style-model.js';
import {snapshot,restore,readBuilding} from '../road_texture/ui/building-model.js';
const fixture=JSON.parse(await readFile(new URL('fixtures/stairs-v2.json',import.meta.url),'utf8'));
configureCatalog(JSON.parse(await readFile(new URL('../road_texture/ui/building-catalog.json',import.meta.url),'utf8')));
const spiral=()=>({...fixture.storeys[0].stairs[0],type:'spiral',x:2,z:-1,rotation_deg:0,steps:18,spiral_radius_m:1.5});
let count=0;function test(name,run){run();count++;console.log('PASS '+name);}
test('spiral sectors and centre column are closed outward solids for every turn and rotation',()=>{
 for(const turn of ['left','right'])for(const rotation_deg of [0,90,180,270])for(const steps of [12,19]){const s={...spiral(),turn,rotation_deg,steps},l=stairLayout(s,3,.7),treads=l.pieces.filter(p=>p.role==='stair-step');assert.equal(new Set(treads.map(p=>p.id.split('_sector_')[0])).size,steps);assert(Math.abs(Math.max(...treads.map(p=>p.bounds[3]))-3.7)<1e-8);
  for(const p of l.pieces){const fs=surfaceFaces(p,fixture.storeys[0]),centre=[0,1,2].map(i=>(p.bounds[2*i]+p.bounds[2*i+1])/2),edges=new Map();let volume=0;
   for(const f of fs){assert(Math.abs(Math.hypot(...f.normal)-1)<1e-8);assert(f.uv.flat().every(Number.isFinite));const c=[0,1,2].map(k=>f.points.reduce((v,q)=>v+q[k],0)/f.points.length);assert(f.normal.reduce((v,n,k)=>v+n*(c[k]-centre[k]),0)>0);
    for(let i=0;i<f.points.length;i++){const a=JSON.stringify(f.points[i]),b=JSON.stringify(f.points[(i+1)%f.points.length]),key=[a,b].sort().join('|');edges.set(key,(edges.get(key)||0)+1);}
    for(let j=1;j<f.points.length-1;j++){const [a,b,c]=[f.points[0],f.points[j],f.points[j+1]];volume+=(a[0]*(b[1]*c[2]-b[2]*c[1])+a[1]*(b[2]*c[0]-b[0]*c[2])+a[2]*(b[0]*c[1]-b[1]*c[0]))/6;}
   }assert([...edges.values()].every(v=>v===2));assert(volume>0);
  }
 }
});
test('radius, width and step count control actual geometry while bad spiral dimensions reject atomically',()=>{
 const b=structuredClone(fixture),s=spiral();editStair(b,0,s);const before=JSON.stringify(b);for(const patch of [{spiral_radius_m:.6},{spiral_radius_m:1},{width_m:1.45},{steps:4},{steps:128},{spiral_radius_m:NaN}]){assert.throws(()=>editStair(b,0,{...s,...patch}));assert.equal(JSON.stringify(b),before);}
 b.defaults.slab_thickness_m=.5;assert.throws(()=>editStair(b,0,{...s,railing:{style:'pickets',sides:'both',height_m:2,material_id:'oak',infill_material_id:'oak'}}),/landing/);
 const wider=stairLayout({...s,spiral_radius_m:1.8,width_m:1.2,landing_m:1.2},3.6);assert.equal(wider.riser_m,.2);assert(wider.tread_m>stairLayout(s,3).tread_m);assert(Math.abs(wider.footprint[0][1]-wider.footprint[0][0]-3.6)<1e-8);
});
test('the upper landing stays intact and the spiral opening heals after moving or deletion',()=>{
 const b=structuredClone(fixture),s=spiral();editStair(b,0,s);const upper=b.storeys[1].id,area=m=>buildingBoxes(m).filter(p=>p.storey_id===upper&&p.role==='slab').reduce((v,p)=>v+(p.bounds[1]-p.bounds[0])*(p.bounds[5]-p.bounds[4]),0);assert(Math.abs(area(b)-(48-(9-1.5)))<1e-8);
 editStair(b,0,{...s,x:2.2});assert(Math.abs(area(b)-40.5)<1e-8);editStair(b,0,s,true);assert.equal(area(b),48);
});
test('curved flight rails and upper guards retain their independent settings and upper-storey ownership',()=>{
 const b=structuredClone(fixture),s={...spiral(),railing:{style:'horizontal',sides:'both',height_m:1,material_id:'charcoal',infill_material_id:'oak'},opening_railing:{style:'panel',sides:'both',height_m:1.2,material_id:'charcoal',infill_material_id:'paint-sage'}};editStair(b,0,s);
 assert(stairsForStorey(b,0).some(p=>p.role==='stair-handrail'));assert(!stairsForStorey(b,0).some(p=>p.opening_guard));assert(stairsForStorey(b,1,3).some(p=>p.opening_guard));const faces=stairsForStorey(b,0).flatMap(p=>surfaceFaces(p,b.storeys[0]));assert(faces.every(f=>f.normal.every(Number.isFinite)));for(const style of ['pickets','panel']){editStair(b,0,{...s,railing:{...s.railing,style}});assert(stairsForStorey(b,0).flatMap(p=>surfaceFaces(p,b.storeys[0])).every(f=>f.normal.every(Number.isFinite)));}
});
test('spiral saves and undo restore complete geometry without changing earlier stair designs',()=>{
 const b=structuredClone(fixture),old=snapshot(b,0),before=buildingBoxes(b);editStair(b,0,spiral());assert.equal(readBuilding(b).storeys[0].stairs[0].spiral_radius_m,1.5);restore(b,old);assert.deepEqual(buildingBoxes(b),before);assert(!b.storeys[0].stairs[0].spiral_radius_m);
});
console.log(`${count} spiral stair tests passed`);
