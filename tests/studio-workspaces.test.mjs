import assert from 'node:assert/strict';import test from 'node:test';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {createStudioWorkspaces,isolateStudioDesign} from '../road_texture/ui/studio-workspaces.js';
import {createStudioNavigation,numberedToolKey} from '../road_texture/ui/studio-navigation.js';

test('studios and their document tabs isolate models, undo history, visibility and camera and restore after reload',async()=>{
 let state={list:[],exporting:false},view={position:[1,2,3]},n=0;const saved=new Map(),storage=new Map();storage.setItem=(k,v)=>storage.set(k,v);storage.getItem=k=>storage.get(k);let flushAllowed=true;
 const settings={state:()=>state,captureView:()=>structuredClone(view),restoreView:v=>view=structuredClone(v),flush:async()=>{if(!flushAllowed)return false;if(state.cur){state.cur.revision=1;saved.set(state.cur.id,structuredClone(state.cur));}return true;},cancelEditing(){},render(){},categoryChanged(){},createDesign:(kind,index)=>({id:String(++n),revision:0,name:kind+' '+index,storeys:[]}),readDesign:async id=>structuredClone(saved.get(id)),onEdit(){},storage};
 const book=createStudioWorkspaces(settings);await book.restore();await book.newTab();state.cur.storeys.push({walls:['wall']});state.undo.push('edit wall');state.hiddenStoreys.add('floor');view.position=[10,20,30];const buildingId=state.cur.id,buildingKey=book.active.key;
 await book.switchTo('foliage');assert.equal(state.cur,null);assert.deepEqual(view.position,[1,2,3]);await book.newTab();state.cur.storeys.push({tree:'date palm'});state.undo.push('tree edit');view.position=[4,5,6];const foliageKey=book.active.key;
 await book.newTab();assert.equal(state.cur.storeys.length,0);assert.equal(state.undo.length,0);assert.deepEqual(view.position,[1,2,3]);state.cur.storeys.push({tree:'Sidr'});
 await book.switchTo('foliage',foliageKey);assert.deepEqual(state.cur.storeys,[{tree:'date palm'}]);assert.deepEqual(state.undo,['tree edit']);assert.deepEqual(view.position,[4,5,6]);assert.equal(state.hiddenStoreys.size,0);
 await book.switchTo('building',buildingKey);assert.equal(state.cur.id,buildingId);assert.deepEqual(state.undo,['edit wall']);assert(state.hiddenStoreys.has('floor'));assert.deepEqual(view.position,[10,20,30]);
 flushAllowed=false;assert.equal(await book.switchTo('assets'),false);assert.equal(state.cur.id,buildingId);flushAllowed=true;
 book.sync();const restored=createStudioWorkspaces(settings);await restored.restore();assert.equal(restored.category,'building');assert.equal(state.cur.id,buildingId);assert.deepEqual(view.position,[10,20,30]);assert.equal(restored.books.foliage.tabs.length,3);
});

test('legacy mixed designs split into independent category sources without changing the original',()=>{
 const raw={id:'old',revision:2,object:'road object',preset:'modular',name:'Mixed',storeys:[{kind:'floor',walls:[{id:'wall'}],rooms:[],openings:[],features:[{}],workshop:[{id:'wall part',kind:'wall'},{id:'palm',kind:'part',asset_id:'P01'},{id:'pool',kind:'sports'}]}]};
 const which=it=>it.kind==='sports'?'assets':it.asset_id?'foliage':'building',copy=isolateStudioDesign(raw,'foliage',which,'new');assert.equal(copy.id,'new');assert.equal(copy.object,null);assert.equal(copy.revision,0);assert.deepEqual(copy.storeys[0].walls,[]);assert.deepEqual(copy.storeys[0].workshop,[{id:'palm',kind:'part',asset_id:'P01'}]);assert.equal(raw.storeys[0].workshop.length,3);assert.equal(raw.object,'road object');
});

test('studio zoom passes the old orbit centre and gets near grass without crossing the ground',()=>{
 const camera=new THREE.PerspectiveCamera(45,1,.1,6000);camera.position.set(0,4,10);const controls={target:new THREE.Vector3(0,2,0),update(){camera.lookAt(this.target);}};controls.update();const nav=createStudioNavigation(THREE,camera,controls);const box={left:0,top:0,width:800,height:800};
 for(let i=0;i<180;i++)nav.zoom(-100,0,400,400,box);assert(camera.position.y>=.04-1e-6);assert(camera.position.y<.1);assert(camera.position.z<0);assert(camera.near<=.005);const before=camera.position.clone();nav.zoom(-100,0,400,400,box);assert(camera.position.distanceTo(before)>0);assert.equal(controls.enableZoom,false);
});
test('number shortcuts respect typing, modifiers, repeats and the visible toolbar order',()=>{
 const event={key:'5',target:{closest:()=>false}};assert.equal(numberedToolKey(event),4);assert.equal(numberedToolKey({...event,key:'0'}),9);assert.equal(numberedToolKey({...event,ctrlKey:true}),-1);assert.equal(numberedToolKey({...event,repeat:true}),-1);assert.equal(numberedToolKey({...event,target:{closest:()=>true}}),-1);
});
