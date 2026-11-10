import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rowMajor,pointOnMap,hitActive,clampArea,selectedIds} from '../road_texture/ui/large-area-model.js';
test('selection remains top left to right, regardless of checkbox order',()=>{const p=[{id:'c',row:1,col:0},{id:'b',row:0,col:1},{id:'a',row:0,col:0}];assert.deepEqual(selectedIds(p,new Set(['c','a','b'])),['a','b','c']);assert.equal(p[0].id,'c');});
test('wide and tall maps retain metre coordinates through canvas letterboxing',()=>{const p=pointOnMap({left:10,top:20,width:400,height:200},210,120,100,100);assert.equal(p.x,50);assert.equal(p.y,50);assert.equal(p.scale,2);});
test('overlapping pins select topmost; resizes and moves stay within bounds',()=>{const a={id:'a',x:50,y:50,width:20,height:30};assert.equal(hitActive([a,{...a,id:'b'}],50,50).id,'b');assert.equal(hitActive([a],1,1),null);assert.deepEqual(clampArea({...a,x:-10,y:200,width:1000,height:-2},100,100),{id:'a',x:0,y:100,width:200,height:.1});});
