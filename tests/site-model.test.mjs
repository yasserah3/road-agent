import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {siteOf,siteBoxes,editSite,addDeck,addFence,coverage} from '../road_texture/ui/site-model.js';
import {buildingBoxes} from '../road_texture/ui/room-geometry.js';
import {snapshot,restore,readBuilding} from '../road_texture/ui/building-model.js';
const fixture=JSON.parse(await readFile(new URL('fixtures/joined-storeys-v2.json',import.meta.url)));
const sample=()=>structuredClone(fixture);let count=0;const test=(name,fn)=>{fn();count++;console.log('PASS '+name);};
test('foundation raises all storeys and preserves semantic wall IDs and thickness',()=>{
 const b=sample(),before=buildingBoxes(b),ids=b.storeys.flatMap(s=>s.walls.map(w=>w.id));editSite(b,s=>s.foundation_height_m=.8);const after=buildingBoxes(b);
 for(const a of before){const next=after.find(p=>p.id===a.id);assert(Math.abs(next.bounds[2]-a.bounds[2]-.8)<1e-8);assert.equal(next.bounds[0],a.bounds[0]);}
 assert.deepEqual(b.storeys.flatMap(s=>s.walls.map(w=>w.id)),ids);assert(after.some(p=>p.role==='foundation'));
});
test('touching and overlapping rectangles form a non-overlapping L-shaped union',()=>{
 const result=coverage([[0,4,0,2],[2,6,0,2],[4,6,2,5]]);const area=result.tiles.reduce((a,r)=>a+(r[1]-r[0])*(r[3]-r[2]),0);assert.equal(area,18);
 for(let i=0;i<result.tiles.length;i++)for(let j=0;j<i;j++){const a=result.tiles[i],b=result.tiles[j];assert(Math.min(a[1],b[1])-Math.max(a[0],b[0])<=0||Math.min(a[3],b[3])-Math.max(a[2],b[2])<=0);}
 assert.equal(result.edges.length,6);
});
test('merged deck fencing omits the building edge and shares corner posts',()=>{
 const b=sample();editSite(b,s=>{s.foundation_height_m=.8;s.deck_fence=true;s.entry_side='none';});addDeck(b,{x:0,z:-4.5,w:8,l:3});addDeck(b,{x:0,z:-6,w:8,l:3});
 const boxes=siteBoxes(b),posts=boxes.filter(p=>p.role==='fence-post');assert.equal(new Set(posts.map(p=>[p.bounds[0],p.bounds[4],p.bounds[2]].join(','))).size,posts.length);
 assert(!boxes.some(p=>p.role==='fence-rail'&&Math.abs((p.bounds[4]+p.bounds[5])/2+3)<1e-6));assert(boxes.some(p=>p.role==='deck-support'));
});
test('entrance has the requested clear gap without posts or rails across it',()=>{
 const b=sample();editSite(b,s=>{s.foundation_height_m=.8;s.deck_fence=true;});addDeck(b,{x:0,z:-4.5,w:8,l:3});
 for(const p of siteBoxes(b).filter(p=>p.role.startsWith('fence-'))){if(Math.abs((p.bounds[4]+p.bounds[5])/2+6)<.1)assert(p.bounds[1]<=-.6+1e-8||p.bounds[0]>=.6-1e-8);}
});
test('independent L fence shares its corner post and stays on the ground when foundation rises',()=>{
 const b=sample(),id=addFence(b,[{x:-6,z:8},{x:6,z:8},{x:6,z:12}]),before=siteBoxes(b).filter(p=>p.entity_id===id);editSite(b,s=>s.foundation_height_m=1);
 assert.deepEqual(siteBoxes(b).filter(p=>p.entity_id===id),before);const ps=before.filter(p=>p.role==='fence-post');assert.equal(ps.filter(p=>Math.abs((p.bounds[0]+p.bounds[1])/2-6)<1e-6&&Math.abs((p.bounds[4]+p.bounds[5])/2-8)<1e-6).length,1);
});
test('invalid deck heights, NaN dimensions and crossing fences reject atomically',()=>{
 const b=sample();addDeck(b,{x:0,z:-4.5,w:8,l:3});let before=JSON.stringify(b);assert.throws(()=>editSite(b,s=>s.deck_elevation_m=-2),/below ground/);assert.equal(JSON.stringify(b),before);
 assert.throws(()=>addDeck(b,{x:NaN,z:0,w:3,l:3}));assert.equal(JSON.stringify(b),before);
 assert.throws(()=>addFence(b,[{x:0,z:0},{x:2,z:2}]),/horizontal or vertical/);assert.equal(JSON.stringify(b),before);
 assert.throws(()=>addFence(b,[{x:0,z:0},{x:4,z:0},{x:4,z:4},{x:2,z:4},{x:2,z:-2}]),/cross/);assert.equal(JSON.stringify(b),before);
});
test('site resize and restyling preserve deck/fence identities and undo restores the whole design',()=>{
 const b=sample(),saved=snapshot(b,0),did=addDeck(b,{x:0,z:-4.5,w:8,l:3}),fid=addFence(b,[{x:-6,z:8},{x:6,z:8}]);editSite(b,s=>{s.decks[0].rect.w=10;s.deck_material='slate';s.fences[0].height_m=1.5;});assert.equal(b.site.decks[0].id,did);assert.equal(b.site.fences[0].id,fid);readBuilding(b);b.revision=9;restore(b,saved);assert.equal(b.revision,9);assert(!b.site);assert.equal(siteBoxes(b).length,0);
});
test('closed fence loops close once and duplicate semantic IDs reject',()=>{
 const b=sample(),id=addFence(b,[{x:0,z:8},{x:4,z:8},{x:4,z:12},{x:0,z:12}]);editSite(b,s=>s.fences[0].closed=true);const posts=siteBoxes(b).filter(p=>p.role==='fence-post');assert.equal(posts.length,12);b.site.decks=[{id,name:'bad',rect:{x:0,z:-5,w:3,l:3}}];assert.throws(()=>readBuilding(b),/duplicate/);
});
test('separate fence runs share a tall corner post and reject overlapping runs atomically',()=>{
 const b=sample();addFence(b,[{x:0,z:8},{x:4,z:8}]);const id=addFence(b,[{x:4,z:8},{x:4,z:12}]);editSite(b,s=>{s.fences.find(f=>f.id===id).height_m=1.6;});
 const corners=siteBoxes(b).filter(p=>p.role==='fence-post'&&Math.abs((p.bounds[0]+p.bounds[1])/2-4)<1e-6&&Math.abs((p.bounds[4]+p.bounds[5])/2-8)<1e-6);assert.equal(corners.length,1);assert(Math.abs(corners[0].bounds[3]-1.4)<1e-6);
 const before=JSON.stringify(b);assert.throws(()=>addFence(b,[{x:2,z:8},{x:6,z:8}]),/overlap/);assert.equal(JSON.stringify(b),before);
});
if(process.argv.includes('--fixture')){
 const b=sample();b.id='aa8800000001';b.name='Deck House';editSite(b,s=>{s.foundation_height_m=.8;s.deck_fence=true;});addDeck(b,{x:1.9,z:-4.5,w:11.8,l:3});addDeck(b,{x:9.3,z:0,w:3,l:12});addFence(b,[{x:-6,z:8},{x:12,z:8},{x:12,z:12}]);await writeFile(new URL('fixtures/site-v2.json',import.meta.url),JSON.stringify(b,null,2)+'\n');
}
console.log(`${count} site model tests passed`);
