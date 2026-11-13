import assert from 'node:assert/strict';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {createBuildingDirectory,buildingFacets,filterBuildings,frameBuilding,setupBuildingSearch} from '../road_texture/ui/web-search.js';
import {setupWebSelection} from '../road_texture/ui/web-selection.js';
import {loadWebLibraries,buildWebHTML} from '../road_texture/ui/web-export.js';
import {readFile} from 'node:fs/promises';

let count=0;async function test(name,run){await run();count++;console.log('PASS '+name);}
const infos=[
 {id:'a',name:'Model',copy_id:'1-1',properties:{name:'Garden Villa 10',category:'Villa',status:'Available'}},
 {id:'b',name:'Model',copy_id:'1-2',properties:{name:'Garden Villa 2',category:'villa',status:'Reserved'}},
 {id:'c',name:'Office 1',copy_id:'b1',properties:{category:'Office',status:'Sold'}},
 {id:'d',name:'Imported object',copy_id:'1-3'},
 {id:'e',name:'Literal filters',properties:{category:'All categories',status:'Not set'}}
];
await test('name/copy search is normalized and combined with category and status',()=>{
 const rows=createBuildingDirectory(infos);assert.deepEqual(rows.filter(r=>r.id==='a'||r.id==='b').map(r=>r.id),['b','a']);
 assert.deepEqual(filterBuildings(rows,{query:'ＧＡＲＤＥＮ  villa',category:'VILLA',status:' available '}).map(r=>r.id),['a']);
 assert.deepEqual(filterBuildings(rows,{query:'1-2'}).map(r=>r.id),['b']);
 assert.equal(filterBuildings(rows,{query:'garden',status:'Sold'}).length,0);
 assert.equal(infos[0].properties.name,'Garden Villa 10');
});
await test('facets handle missing values and literal labels without sentinel collisions',()=>{
 const rows=createBuildingDirectory(infos);assert.deepEqual(buildingFacets(rows,'category'),['','All categories','Office','villa']);
 assert.deepEqual(filterBuildings(rows,{category:''}).map(r=>r.id),['d']);
 assert.deepEqual(filterBuildings(rows,{category:'All categories',status:'Not set'}).map(r=>r.id),['e']);
 assert.equal(filterBuildings(rows).length,5);
});

class Element {
 constructor(tag='div'){this.tag=tag;this.children=[];this.hidden=false;this.textContent='';this.value='';this.attrs={};this.listeners={};}
 append(...nodes){this.children.push(...nodes);}replaceChildren(){this.children=[];}setAttribute(k,v){this.attrs[k]=v;}
 removeAttribute(k){delete this[k];}addEventListener(k,fn){(this.listeners[k]??=[]).push(fn);}focus(){this.focused=true;}
 fire(k,event={}){for(const fn of this.listeners[k]||[])fn(event);}
}
function dom(width=1280){
 const elements=new Map(),listeners={};
 const get=id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id);};
 globalThis.document={getElementById:get,createElement:tag=>new Element(tag)};
 globalThis.window={innerWidth:width,addEventListener:(k,fn)=>{(listeners[k]??=[]).push(fn);},dispatchEvent:event=>{for(const fn of listeners[event.type]||[])fn(event);}};
 globalThis.CustomEvent=class{constructor(type,{detail}){this.type=type;this.detail=detail;}};
 get('buildingSearchPanel').hidden=true;
 return get;
}
const cleanup=()=>{delete globalThis.document;delete globalThis.window;delete globalThis.CustomEvent;};
await test('filtering hides every part of excluded copies, clears selection and restores buildings only',()=>{
 const $=dom(),scene=new THREE.Scene(),road=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial());scene.add(road);
 const add=(info,x)=>{const root=new THREE.Group();root.userData.road_object=info;root.position.x=x;root.add(new THREE.Mesh(new THREE.BoxGeometry(4,8,4),new THREE.MeshStandardMaterial()));scene.add(root);return root;};
 const a=add(infos[0],0),aPart=add(infos[0],1),b=add(infos[1],20),hidden=add({id:'hidden',name:'Already hidden'},30);hidden.visible=false;
 const selection=setupWebSelection({THREE,scene,camera:new THREE.PerspectiveCamera(),renderer:{domElement:{addEventListener(){}}}});
 assert(selection.select('b'));selection.filter(['a']);assert.equal(selection.selected,null);
 assert(a.visible && aPart.visible && !b.visible && road.visible && !hidden.visible);assert(!selection.select('b'));
 assert.equal(selection.bounds('a').getSize(new THREE.Vector3()).x,5);
 selection.filter([]);assert(!a.visible && !aPart.visible && !b.visible && road.visible);
 selection.filter(null);assert(a.visible && aPart.visible && b.visible && road.visible && !hidden.visible);cleanup();
});
await test('focus fits transformed bounds, preserves navigation limits and rejects invalid bounds',()=>{
 const camera=new THREE.PerspectiveCamera(50,16/9,.1,100);camera.position.set(20,15,20);
 const controls={target:new THREE.Vector3(),maxDistance:500,minDistance:0,enableDamping:true,update(){camera.lookAt(this.target);camera.updateMatrixWorld();}};
 const bounds=new THREE.Box3(new THREE.Vector3(480,0,-320),new THREE.Vector3(520,100,-280));
 assert(frameBuilding(THREE,camera,controls,bounds,{aspect:.75}));assert(controls.enableDamping);assert(camera.position.y>=1.6);
 assert(camera.position.distanceTo(controls.target)<=500.001);assert.deepEqual(controls.target.toArray(),[500,50,-300]);
 for(const x of [480,520])for(const y of [0,100])for(const z of [-320,-280]){const p=new THREE.Vector3(x,y,z).project(camera);assert(Math.abs(p.x)<1 && Math.abs(p.y)<1 && Math.abs(p.z)<1);}
 const previous=camera.position.clone();assert(!frameBuilding(THREE,camera,controls,new THREE.Box3()));assert(camera.position.equals(previous));
 camera.position.copy(controls.target).add(new THREE.Vector3(0,20,0));assert(frameBuilding(THREE,camera,controls,bounds));assert(camera.position.toArray().every(Number.isFinite));
});
await test('directory caps DOM results at 50 and pages thousands without losing query state',()=>{
 const $=dom();let allowed,focus=null,selected=null;
 const large=Array.from({length:5001},(_,i)=>({id:String(i),name:'Villa '+i,copy_id:'1-'+i,properties:{category:i%2?'Villa':'Office',status:'Available'}}));
 const selection={list:()=>large,filter:ids=>{allowed=ids;},select:id=>{selected=id;return true;},bounds:()=>new THREE.Box3(new THREE.Vector3(0,0,0),new THREE.Vector3(5,8,5)),clear(){selected=null;}};
 const search=setupBuildingSearch({selection,onFocus:bounds=>{focus=bounds;}});
 assert.equal($('buildingSearchResults').children.length,50);assert.equal(search.state.total,5001);
 $('buildingSearchNext').onclick();assert.equal(search.state.page,2);assert.equal($('buildingSearchResults').children.length,50);
 search.setQuery({category:'Villa',status:'Available'});assert.equal(search.state.matching,2500);assert.equal(search.state.page,1);assert.equal(allowed.length,2500);
 assert.throws(()=>search.setQuery({category:'Unknown category'}),/Unknown building category/);assert.equal(search.state.matching,2500);
 search.setQuery({category:'villa'});assert.equal($('buildingCategoryFilter').value,'"Villa"');
 $('buildingSearchResults').children[0].children[0].onclick();assert(selected);assert(focus instanceof THREE.Box3);
 search.setQuery({query:'no such building'});assert.equal(search.state.matching,0);assert.equal($('buildingSearchResults').children.length,0);assert(!$('buildingSearchEmpty').hidden);assert($('buildingSearchNext').disabled);
 $('buildingSearchClear').onclick();assert.equal(allowed,null);assert.equal(selected,null);assert.equal(search.state.matching,5001);assert.equal($('buildingCategoryFilter').value,'');cleanup();
});
await test('input is debounced, text stays literal and narrow screens show one information panel',async()=>{
 const $=dom(600);let applications=0,focuses=0;
 const selection={list:()=>[{id:'literal',name:'<script>alert(1)</script>',properties:{}}],filter(){applications++;},clear(){},bounds:()=>({}),select(){window.dispatchEvent(new CustomEvent('road-building-selected',{detail:{}}));return true;}};
 setupBuildingSearch({selection,onFocus:()=>{focuses++;}});
 $('buildingSearchToggle').onclick();assert(!$('buildingSearchPanel').hidden);assert($('lightingPanel').hidden);
 assert.equal($('buildingSearchResults').children[0].children[0].children[0].textContent,'<script>alert(1)</script>');
 $('buildingSearchInput').value='alert';$('buildingSearchInput').fire('input');$('buildingSearchInput').value='script';$('buildingSearchInput').fire('input');assert.equal(applications,0);
 await new Promise(resolve=>setTimeout(resolve,190));assert.equal(applications,1);
 $('buildingSearchResults').children[0].children[0].onclick();assert.equal(focuses,1);assert($('buildingSearchPanel').hidden);cleanup();
});
await test('old exports without object metadata show a useful empty directory',()=>{
 const $=dom();const search=setupBuildingSearch({selection:{list:()=>[],clear(){},filter(){}},onFocus(){}});
 assert.equal(search.state.total,0);assert($('buildingCategoryFilter').disabled);assert($('buildingSearchPrevious').disabled);assert.match($('buildingSearchEmpty').textContent,/export a new HTML/);cleanup();
});
await test('portable packaging embeds search module with the existing viewer libraries',async()=>{
 const original=globalThis.fetch;
 try{globalThis.fetch=async url=>({ok:true,text:()=>readFile(url,'utf8')});const libraries=await loadWebLibraries();assert(libraries.search.includes('setupBuildingSearch'));
 const state={scene:{object:{children:[]}},format:'road-agent-web'};const html=buildWebHTML(state,libraries);
 assert(html.includes('buildingSearchPanel'));assert.match(html,/(?:const|let) search=setupBuildingSearch/);assert(!html.includes('src="http'));assert(!html.includes('UNPACK_IMAGES'));
 const runtime=html.match(/<script>\(([\s\S]+)\)\(\);<\/script>/)[1];new Function('return ('+runtime+')');
 }finally{globalThis.fetch=original;}
});
console.log(`${count} web search tests passed`);
