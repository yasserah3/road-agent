import test from 'node:test';
import assert from 'node:assert/strict';
import {changedUIIds} from '../road_texture/ui/ui-edit-state.js';
test('changed elements remain marked until saved and reverted values become clean',()=>{
 const saved={bar:{style:'glossy',css:{right:'20px',top:'10px'}}};
 const current={bar:{style:'glossy',css:{right:'80px',top:'10px'}},new:{created:true,text:'Amenities',css:{width:'150px'}}};
 assert.deepEqual([...changedUIIds(current,saved)].sort(),['bar','new']);
 assert.equal(changedUIIds(current,structuredClone(current)).size,0);
 current.bar=structuredClone(saved.bar);assert.deepEqual([...changedUIIds(current,saved)],['new']);
});
test('draft timestamps and inventory metadata do not mark saved appearance dirty',()=>{
 const saved={bar:{css:{right:'20px',top:'10px'}}};
 assert.equal(changedUIIds({bar:{id:'bar',kind:'tab',label:'Bar',_draft_time:123,style:'original',live:false,hidden:false,css:{top:'10px',right:'20px'}}},saved).size,0);
 // Live drag editing is a Toolkit-session mode, never saved, so it is not an unsaved change.
 assert.equal(changedUIIds({bar:{live:true}},{}).size,0);assert.equal(changedUIIds({bar:{enter:'left'}},{}).size,1);
});
