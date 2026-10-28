import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {setFootprint,readBuilding,snapshot,restore} from '../road_texture/ui/building-model.js';
import {roofGeometry,roofSurfaces,setRoof,roofHeight} from '../road_texture/ui/roof-model.js';
const fixture=JSON.parse(await readFile(new URL('fixtures/roof-v2.json',import.meta.url),'utf8')),sample=()=>structuredClone(fixture);
let count=0;function test(name,run){run();count++;console.log('PASS '+name);}
function volume(g){return roofSurfaces(g).reduce((sum,f)=>{const a=f.points[0];for(let j=1;j<f.points.length-1;j++){const b=f.points[j],c=f.points[j+1];sum+=(a[0]*(b[1]*c[2]-b[2]*c[1])+a[1]*(b[2]*c[0]-b[0]*c[2])+a[2]*(b[0]*c[1]-b[1]*c[0]))/6;}return sum;},0);}
test('all four roof types are closed solids with outward normals and positive volume',()=>{
 for(const type of ['flat','gable','hip','shed'])for(const axis of ['x','z'])for(const reverse of [false,true]){const s=sample().storeys[1];setRoof(s,{type,axis,reverse});const g=roofGeometry(s,3),edges=new Map();
 for(const f of roofSurfaces(g)){assert(f.normal.every(Number.isFinite));for(let i=0;i<f.points.length;i++){const a=f.points[i].join(','),b=f.points[(i+1)%f.points.length].join(','),key=[a,b].sort().join('|');edges.set(key,(edges.get(key)||0)+1);}}
 assert([...edges.values()].every(n=>n===2));assert(volume(g)>0);assert.equal(g.bounds[2],3);assert(Math.abs(g.bounds[3]-3-s.height_m)<1e-9);
 }
});
test('gable, hip and shed volumes match their analytical roof shapes',()=>{
 for(const type of ['gable','hip','shed']){const s=sample().storeys[1];setRoof(s,{type,overhang_m:0,pitch_deg:30});const r=s.footprint.rect,rise=s.height_m-s.roof.eave_height_m,area=r.w*r.l;
 const pitched=type==='hip'?rise*Math.min(r.w,r.l)*(Math.max(r.w,r.l)/2-Math.min(r.w,r.l)/6):area*rise/2;
 assert(Math.abs(volume(roofGeometry(s))-area*s.roof.eave_height_m-pitched)<1e-8);
 }
});
test('height and slope edits are linked and preserve roof and footprint identity',()=>{
 const s=sample().storeys[1],id=s.id,fp=s.footprint.id;setRoof(s,{pitch_deg:40});assert(Math.abs(s.height_m-roofHeight(s.footprint.rect,s.roof))<1e-9);setRoof(s,{},2.5);assert(Math.abs(s.height_m-2.5)<1e-9);assert.equal(s.id,id);assert.equal(s.footprint.id,fp);
 const pitch=s.roof.pitch_deg;setFootprint(s,{...s.footprint.rect,l:9});assert.equal(s.roof.pitch_deg,pitch);assert(s.height_m>2.5);
});
test('flat roof thickness, direction and overhang change actual mesh bounds',()=>{
 const s=sample().storeys[1];setRoof(s,{type:'flat'},.35);assert.equal(s.height_m,.35);assert.equal(s.roof.pitch_deg,0);assert.equal(roofGeometry(s,3).bounds[3],3.35);
 setRoof(s,{type:'gable',axis:'x',overhang_m:.6});const a=s.height_m;setRoof(s,{axis:'z'});assert.notEqual(s.height_m,a);const g=roofGeometry(s);assert(Math.abs(g.bounds[1]-g.bounds[0]-s.footprint.rect.w-1.2)<1e-9);setRoof(s,{type:'shed'});const front=roofGeometry(s),height=s.height_m;setRoof(s,{reverse:true});const back=roofGeometry(s);assert.equal(s.height_m,height);assert.deepEqual(front.bounds,back.bounds);assert.notDeepEqual(front.positions,back.positions);
});
test('square hip roof becomes a valid pyramid without degenerate ridge faces',()=>{
 const s=sample().storeys[1];setRoof(s,{type:'hip',overhang_m:0});setFootprint(s,{x:0,z:0,w:6,l:6});const g=roofGeometry(s);assert(roofSurfaces(g).every(f=>f.normal.every(Number.isFinite)));assert(Math.abs(volume(g)-(36*.2+36*(s.height_m-.2)/3))<1e-8);
});
test('invalid settings reject atomically and cannot be loaded from saved designs',()=>{
 const s=sample().storeys[1],before=JSON.stringify(s);for(const patch of [{pitch_deg:80},{pitch_deg:0},{overhang_m:-1},{eave_height_m:0},{type:'unknown'},{axis:'bad'}]){assert.throws(()=>setRoof(s,patch));assert.equal(JSON.stringify(s),before);}
 assert.throws(()=>setRoof(s,{},.1));assert.equal(JSON.stringify(s),before);assert.throws(()=>setFootprint(s,{x:0,z:0,w:1000,l:1000}));assert.equal(JSON.stringify(s),before);const b=sample();b.storeys[0].roof=s.roof;assert.throws(()=>readBuilding(b),/roof storey/);
});
test('history restores roof type, finish and geometry without changing persistence revision',()=>{
 const b=sample(),before=snapshot(b,1);setRoof(b.storeys[1],{type:'shed',material_id:'charcoal'});b.revision=9;restore(b,before);assert.deepEqual(b.storeys,before.design.storeys);assert.equal(b.revision,9);
});
test('legacy block roofs stay unchanged until explicitly converted',()=>{
 const b=sample();delete b.storeys[1].roof;b.storeys[1].height_m=1;const loaded=readBuilding(b);assert.equal(roofGeometry(loaded.storeys[1]),null);assert.equal(loaded.storeys[1].height_m,1);setRoof(loaded.storeys[1],{type:'gable'});assert(roofGeometry(loaded.storeys[1]));
});
console.log(`${count} roof model tests passed`);
