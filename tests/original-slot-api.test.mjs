import test from 'node:test';
import assert from 'node:assert/strict';
import {saveOriginalSlot,originalSlotRequest} from '../road_texture/ui/original-slot-api.js';
test('three replacement maps upload separately and save only their IDs',async()=>{
 const files=['base','normal','specular'].map(name=>new File(['pixels'],name+'.png')),deleted=[],statuses=[];
 const result=await saveOriginalSlot('/slot',{revision:'one',maps:{normal:{file:1}}},files,s=>statuses.push(s),{
  upload:async(file,progress)=>{progress(1);return file.name;},discard:async id=>deleted.push(id),
  request:async(url,options)=>{assert.deepEqual(JSON.parse(options.body.get('upload_ids')),files.map(f=>f.name));assert.equal(options.body.has('files'),false);assert.equal(JSON.parse(options.body.get('payload')).maps.normal.file,1);return {saved:true};}
 });assert.equal(result.saved,true);assert.equal(deleted.length,3);assert.ok(statuses.some(s=>s.includes('3 / 3')));
});
test('failed save cleans uploads and preserves the actionable server error',async()=>{
 const deleted=[];await assert.rejects(saveOriginalSlot('/slot',{},[new File(['x'],'base.png')],()=>{},{upload:async()=> 'id',discard:async id=>deleted.push(id),request:async()=>{throw new Error('Object changed');}}),/Object changed/);assert.deepEqual(deleted,['id']);
});
test('connection and non-JSON server failures have useful messages',async()=>{
 await assert.rejects(originalSlotRequest('/slot',{},async()=>{throw new TypeError('Failed to fetch');}),/server is running/);
 await assert.rejects(originalSlotRequest('/slot',{},async()=>new Response('Service unavailable',{status:503})),/HTTP 503/);
});
test('maps larger than the former 32 MB limit reach the chunk uploader',async()=>{
 let uploaded=false;await saveOriginalSlot('/slot',{},[{name:'large.png',size:40*1048576}],()=>{},{upload:async()=>{uploaded=true;return 'large';},discard:async()=>{},request:async()=>({saved:true})});assert.ok(uploaded);
 await assert.rejects(saveOriginalSlot('/slot',{},[{size:257*1048576}],()=>{},{upload:async()=>{throw new Error('Must not upload');}}),/256 MB/);
});
