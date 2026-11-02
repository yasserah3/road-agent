import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {stairLayout,editStair,validateStairs,stairOpenings,stairSourceIndex} from '../road_texture/ui/stair-model.js';
import {buildingBoxes,geometryError} from '../road_texture/ui/room-geometry.js';
import {snapshot,restore,readBuilding} from '../road_texture/ui/building-model.js';
import {duplicateStorey} from '../road_texture/ui/plan-model.js';
const fixture=JSON.parse(await readFile(new URL('fixtures/stairs-v2.json',import.meta.url),'utf8')),sample=()=>structuredClone(fixture);
let count=0;function test(name,run){run();count++;console.log('PASS '+name);}
const overlap=(a,b)=>[0,2,4].every(k=>Math.min(a[k+1],b[k+1])-Math.max(a[k],b[k])>1e-6);
function placed(type='straight',rotation_deg=0,turn='right'){const b=sample(),s=b.storeys[0],stair={...s.stairs[0],type,rotation_deg,turn,x:0,z:0,run_m:3.2};delete s.stairs;const l=stairLayout(stair,s.height_m),rs=[...l.holes,l.entry,l.exit],r=s.footprint.rect;stair.x+=r.x-(Math.min(...rs.map(b=>b[0]))+Math.max(...rs.map(b=>b[1])))/2;stair.z+=r.z-(Math.min(...rs.map(b=>b[2]))+Math.max(...rs.map(b=>b[3])))/2;editStair(b,0,stair);return b;}
const area=ps=>ps.reduce((v,p)=>v+(p.bounds[1]-p.bounds[0])*(p.bounds[5]-p.bounds[4]),0);
test('stairs launcher resolves both lower and upper selected floors without skipping a roof or empty floor',()=>{
 const b=sample(),before=JSON.stringify(b);assert.equal(stairSourceIndex(b,0),0);assert.equal(stairSourceIndex(b,1),0);assert.equal(JSON.stringify(b),before);
 b.storeys.push(structuredClone(b.storeys[1]));assert.equal(stairSourceIndex(b,1),1);assert.equal(stairSourceIndex(b,2),1);
 b.storeys[1].kind='roof';assert.equal(stairSourceIndex(b,0),null);assert.equal(stairSourceIndex(b,1),null);assert.equal(stairSourceIndex(b,2),null);
 b.storeys[1].kind='floor';b.storeys[1].rooms=[];assert.equal(stairSourceIndex(b,0),null);assert.equal(stairSourceIndex(b,1),null);assert.equal(stairSourceIndex(b,2),null);
 assert.equal(stairSourceIndex(null,0),null);assert.equal(stairSourceIndex(b,-1),null);assert.equal(stairSourceIndex(b,99),null);
});
test('straight, L and U stairs in every direction and turn reach the exact next floor',()=>{
 for(const type of ['straight','l','u'])for(const angle of [0,90,180,270])for(const turn of ['left','right']){const b=placed(type,angle,turn),s=b.storeys[0],stair=s.stairs[0],l=stairLayout(stair,s.height_m,.7);assert.equal(l.pieces.filter(p=>p.role==='stair-step').length,stair.steps);assert.equal(l.pieces.filter(p=>p.role==='stair-landing').length,type==='straight'?0:1);assert.equal(Math.max(...l.pieces.map(p=>p.bounds[3])),3.7);for(let i=0;i<l.pieces.length;i++){assert(l.pieces[i].bounds[3]>l.pieces[i].bounds[2]);for(let j=0;j<i;j++)assert(!overlap(l.pieces[i].bounds,l.pieces[j].bounds));}validateStairs(b);}
});
test('step count, rise and split landing height stay tied to storey height',()=>{
 const b=placed('l'),s=b.storeys[0],stair={...s.stairs[0],steps:19};editStair(b,0,stair);b.storeys[0].height_m=3.6;validateStairs(b);const l=stairLayout(stair,b.storeys[0].height_m);assert.equal(Math.max(...buildingBoxes(b).filter(p=>p.stair_id===stair.id).map(p=>p.bounds[3])),3.6);assert.equal(l.riser_m,3.6/19);assert.equal(l.pieces.find(p=>p.role==='stair-landing').bounds[3],3.6*10/19);assert.equal(l.pieces.at(-1).bounds[3],3.6);
});
test('upper floor is cut once and automatically heals when stairs move or are removed',()=>{
 const b=placed('u'),s=b.storeys[0],stair=s.stairs[0],upper=b.storeys[1],before=structuredClone(b);delete before.storeys[0].stairs;const floor=model=>buildingBoxes(model).filter(p=>p.storey_id===upper.id&&p.role==='slab');const plain=area(floor(before)),holes=stairOpenings(b,1),holeArea=holes.reduce((n,r)=>n+(r[1]-r[0])*(r[3]-r[2]),0);assert(Math.abs(plain-area(floor(b))-holeArea)<1e-8);
 editStair(b,0,{...stair,x:stair.x+.2});assert(Math.abs(area(floor(b))-(plain-holeArea))<1e-8);editStair(b,0,stair,true);assert(Math.abs(area(floor(b))-plain)<1e-8);assert.equal(b.storeys[1].rooms[0].materials.floor,'slate');
});
test('stairs require two indoor floors and reject walls, outside placement and columns',()=>{
 const b=placed(),stair=b.storeys[0].stairs[0];for(const bad of [{...stair,x:100},{...stair,width_m:5}])assert.throws(()=>editStair(b,0,bad));const before=JSON.stringify(b);b.storeys[1].features=[{id:'feature_col',name:'Column',kind:'column',wall_id:null,x:stair.x,z:stair.z+.5,width_m:.5,depth_m:.5,offset_m:.5,height_m:null,base_m:0,thickness_m:.06,railing:true,railing_height_m:1.1,material_id:'sandstone',railing_material_id:'charcoal'}];assert.throws(()=>validateStairs(b),/column/);const one=JSON.parse(before);one.storeys.pop();assert.throws(()=>readBuilding(one),/immediately above/);
});
test('overlapping stairs and invalid moves reject without mutating the saved design',()=>{
 const b=placed('l'),s=b.storeys[0].stairs[0],before=JSON.stringify(b);assert.throws(()=>editStair(b,0,{...s,id:'stair_second'}),/another staircase/);assert.equal(JSON.stringify(b),before);assert.throws(()=>editStair(b,0,{...s,x:5000}));assert.equal(JSON.stringify(b),before);
});
test('storey duplication remaps stair identities and opens both connected upper floors',()=>{
 const b=placed('u'),original=b.storeys[0].stairs[0].id;duplicateStorey(b,0);validateStairs(b);assert.notEqual(b.storeys[1].stairs[0].id,original);assert(stairOpenings(b,1).length&&stairOpenings(b,2).length);assert.notEqual(b.storeys[0].stairs,b.storeys[1].stairs);readBuilding(b);
});
test('history restores stairs and floor openings together without reverting saved revision',()=>{
 const b=placed('l'),saved=snapshot(b,0),before=buildingBoxes(b);editStair(b,0,b.storeys[0].stairs[0],true);b.revision=7;restore(b,saved);assert.deepEqual(buildingBoxes(b),before);assert.equal(b.revision,7);assert.equal(geometryError(b),null);
});
test('bad dimensions, treads, risers and unsupported directions reject atomically',()=>{
 const b=placed(),s=b.storeys[0].stairs[0],before=JSON.stringify(b);for(const patch of [{steps:3},{steps:128},{steps:4},{width_m:2,landing_m:1},{run_m:0},{x:NaN},{rotation_deg:45},{gap_m:-1},{type:'spiral'}]){assert.throws(()=>editStair(b,0,{...s,...patch}));assert.equal(JSON.stringify(b),before);}
});
console.log(`${count} stair model tests passed`);
