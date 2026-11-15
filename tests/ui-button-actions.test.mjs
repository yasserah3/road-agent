import test from 'node:test';
import assert from 'node:assert/strict';
import {runButtonAction} from '../road_texture/ui/ui-button-actions.js';
function fixture(){
 const calls=[],panel={hidden:true,tagName:'ASIDE'},image={click:()=>calls.push('gallery')},nodes={panel,mode:{getAttribute:()=> 'false'},skyPreset:{options:[{value:'cloudy',textContent:'Cloudy day'}]}};
 let selected={id:'b1'};const floors={handlesCamera:false,selectedFloor:null,selectedUnit:null,close:()=>calls.push('close'),selectFloor:async id=>{calls.push(['floor',id]);floors.selectedFloor={id};},selectUnit:id=>{calls.push(['unit',id]);floors.selectedUnit={id,number:'101'};},enterUnit:async()=>calls.push('enter')};
 const selection={isFocusing:false,list:()=>[{id:'b1',name:'Villa'}],select:id=>{selected={id};calls.push(['building',id]);return true;},get selected(){return selected;}};
 const doc={getElementById:id=>nodes[id],querySelectorAll:()=>[],querySelector:q=>q==='#unitGallery button'?image:null,documentElement:{requestFullscreen:async()=>calls.push('fullscreen')},exitFullscreen:async()=>calls.push('exitfullscreen')};
 const viewer={selection,floors,actionTargets:()=>[{id:'b1',name:'Villa',floors:[{id:'f1',name:'Ground',number:1}]}],search:{clear:()=>calls.push('clear')},home:()=>calls.push('home'),setFree:v=>calls.push(['free',v]),lighting:{setPreset:v=>calls.push(['light',v]),selectSky:async v=>calls.push(['sky',v])}};
 return {calls,panel,env:{document:doc,roadViewer:viewer,setTimeout,open:(...args)=>calls.push(['link',...args])}};
}
test('links and panels execute declarative actions and reject invalid targets or executable URLs',async()=>{
 const {env,calls,panel}=fixture();await runButtonAction({type:'open_link',url:'https://example.com'},env);assert.equal(calls[0][0],'link');assert.equal(calls[0][3],'noopener,noreferrer');
 await assert.rejects(runButtonAction({type:'open_link',url:'javascript:alert(1)'},env),/valid link/);
 await runButtonAction({type:'toggle_panel',target:'panel'},env);assert.equal(panel.hidden,false);
 await runButtonAction({type:'hide_panel',target:'panel'},env);assert.equal(panel.hidden,true);
 await assert.rejects(runButtonAction({type:'show_panel',target:'missing'},env),/panel target/);
});
test('camera, lighting, sky, reset and fullscreen call actual viewer controls',async()=>{
 const {env,calls}=fixture();
 for(const action of [{type:'camera',mode:'free'},{type:'lighting',preset:'night'},{type:'sky',sky:'Cloudy day'},{type:'reset_view'},{type:'fullscreen'}])await runButtonAction(action,env);
 assert.ok(calls.some(c=>c[0]==='free'&&c[1]===true));assert.ok(calls.some(c=>c[0]==='light'&&c[1]==='night'));assert.ok(calls.some(c=>c[0]==='sky'&&c[1]==='cloudy'));assert.ok(calls.includes('home'));assert.ok(calls.includes('fullscreen'));
});
test('building, floor, unit and gallery actions validate context and follow selection sequence',async()=>{
 const {env,calls}=fixture();await runButtonAction({type:'explore_unit',building:'Villa',floor:'Ground',unit:'101'},env);
 assert.deepEqual(calls,['clear',['building','b1'],['floor','f1'],['unit','101'],'enter']);
 await runButtonAction({type:'open_gallery'},env);assert.equal(calls.at(-1),'gallery');
 await assert.rejects(runButtonAction({type:'focus_floor',floor:'99'},env),/floor belonging/);
 await assert.rejects(runButtonAction({type:'focus_building',building:'unknown'},env),/building ID/);
});
