import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rowMajor,pointOnMap,hitActive,clampArea,selectedIds,mapPatchNavigation} from '../road_texture/ui/large-area-model.js';
test('selection remains top left to right, regardless of checkbox order',()=>{const p=[{id:'c',row:1,col:0},{id:'b',row:0,col:1},{id:'a',row:0,col:0}];assert.deepEqual(selectedIds(p,new Set(['c','a','b'])),['a','b','c']);assert.equal(p[0].id,'c');});
test('wide and tall maps retain metre coordinates through canvas letterboxing',()=>{const p=pointOnMap({left:10,top:20,width:400,height:200},210,120,100,100);assert.equal(p.x,50);assert.equal(p.y,50);assert.equal(p.scale,2);});
test('overlapping pins select topmost; resizes and moves stay within bounds',()=>{const a={id:'a',x:50,y:50,width:20,height:30};assert.equal(hitActive([a,{...a,id:'b'}],50,50).id,'b');assert.equal(hitActive([a],1,1),null);assert.deepEqual(clampArea({...a,x:-10,y:200,width:1000,height:-2},100,100),{id:'a',x:0,y:100,width:200,height:.1});});

test('map navigation skips pending, failed and missing maps in row-major order',()=>{
 const ready=(id,row,col)=>({id,row,col,state:'ready',mask:{id:'mask-'+id,url:'/image/'+id}});
 const a=ready('a',0,0),b=ready('b',0,2),c=ready('c',1,0);
 const project={id:'p',patches:[c,{...ready('pending',0,1),state:'downloading'},b,{...ready('failed',0,3),state:'failed'},a,{id:'no-mask',row:2,col:0,state:'ready'}]};
 const n=mapPatchNavigation(project,{id:'mask-b'});assert.deepEqual(n.patches.map(p=>p.id),['a','b','c']);assert.equal(n.index,1);assert.equal(n.previous.id,'a');assert.equal(n.next.id,'c');
 assert.equal(mapPatchNavigation(project,{id:'mask-a'}).previous,null);assert.equal(mapPatchNavigation(project,{id:'mask-c'}).next,null);
});
test('map navigation handles no current map, newly completed patches, and another project',()=>{
 const p={id:'p',patches:[{id:'a',row:0,col:0,state:'ready',mask:{id:'m',url:'/m'}}]};
 assert.equal(mapPatchNavigation(p,null).next.id,'a');assert.equal(mapPatchNavigation(null,null).next,null);
 assert.equal(mapPatchNavigation(p,{id:'unrelated',large_area:{project:'other',patch:'a'}}).index,-1);
 assert.equal(mapPatchNavigation(p,{large_area:{project:'p',patch:'a'}}).index,0);
 p.patches.push({id:'b',row:1,col:0,state:'ready',mask:{id:'n',url:'/n'}});assert.equal(mapPatchNavigation(p,{id:'m'}).next.id,'b');
});
