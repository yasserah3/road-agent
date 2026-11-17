import test from 'node:test';
import assert from 'node:assert/strict';
import {materialDialogTasks} from '../road_texture/ui/material-dialog-tasks.js';
function fixture(){const nodes={'[data-save]':{},'[data-reset]':{},'[data-close]':{}},messages=[];const dialog={querySelector:q=>nodes[q],close(){this.didClose=true;},remove(){this.removed=true;}};return {dialog,nodes,messages,tasks:materialDialogTasks(dialog,t=>messages.push(t))};}
test('close works immediately during an unresolved save and background completion stays safe',async()=>{
 const f=fixture();let finish,completed=false;const pending=f.tasks.run(async()=>{await new Promise(r=>finish=r);completed=true;});
 assert.equal(f.nodes['[data-save]'].disabled,true);f.tasks.close();assert.ok(f.dialog.didClose&&f.dialog.removed);assert.equal(completed,false);finish();await pending;assert.equal(completed,true);assert.deepEqual(f.messages,[]);
});
test('failed saves unlock controls and remain closable',async()=>{
 const f=fixture();await f.tasks.run(async()=>{throw new Error('Save failed');});assert.deepEqual(f.messages,['Save failed']);assert.equal(f.nodes['[data-save]'].disabled,false);f.tasks.close();assert.ok(f.dialog.removed);
});
test('closed editors ignore duplicate save clicks and background errors',async()=>{
 const f=fixture();let reject;const pending=f.tasks.run(()=>new Promise((_,r)=>reject=r));f.tasks.close();reject(new Error('Disconnected'));await pending;await f.tasks.run(()=>{throw new Error('Must not execute');});assert.deepEqual(f.messages,[]);
});
