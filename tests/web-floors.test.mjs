import assert from 'node:assert/strict';
import {floorPlanSVG,floorScale,restoreFloorScene,setupWebFloors} from '../road_texture/ui/web-floors.js';
import {embedFloorViews,loadWebLibraries,buildWebHTML} from '../road_texture/ui/web-export.js';
import {sanitizeObjectInfo} from '../road_texture/ui/web-selection.js';
import {readFile} from 'node:fs/promises';

let count=0;async function test(name,run){await run();count++;console.log('PASS '+name);}
const plan={bounds:[0,0,10,8],rooms:[{id:'room',name:'Living <script>literal</script>',points:[[.1,.1],[9.9,.1],[9.9,7.9],[.1,7.9]],holes:[[[2,2],[3,2],[3,3],[2,3]]],label:[5,4],area_m2:75.44}],walls:[{start:[0,0],end:[10,0],thickness:.2}],openings:[{start:[2,0],end:[3,0],kind:'door',thickness:.2}],holes:[[2,3,2,3]]};
await test('floor plans retain rooms/openings/holes, scale areas and escape all labels',()=>{
 const svg=floorPlanSVG(plan,[2,3,1],'Ground <floor>');
 assert(svg.includes('&lt;script&gt;literal&lt;/script&gt;'));assert(!svg.includes('<script>'));assert(svg.includes('150.88 m²'));assert(svg.includes('20 × 8 m'));
 assert(svg.includes('fill-rule="evenodd"'));assert(svg.includes('stroke-dasharray'));assert(svg.includes('#aa7330'));assert(svg.includes('Ground &lt;floor&gt;'));
 assert(floorPlanSVG({...plan,columns:[[1,2,1.4,2.4]]}).includes('fill="#344754"'));
 assert.throws(()=>floorPlanSVG({bounds:[NaN,0,1,1]}),/valid plan/);
});
await test('placed floor scale is validated and survives the export information whitelist',()=>{
 const info=sanitizeObjectInfo({id:'copy',floor_revision:'published',floor_scale:[2,1,3],private_path:'private'});
 assert.deepEqual(floorScale(info),[2,1,3]);assert.equal(info.floor_revision,'published');assert(!('private_path' in info));
 assert.deepEqual(floorScale({floor_scale:[1,-1,NaN]}),[1,1,1]);
});
const oid='abcdef012345',image='data:image/png;base64,AAAA';
const state=()=>({scene:{object:{children:[{userData:{road_object:{kind:'building',object_id:oid,source_revision:2,floor_revision:'snapshot'}}},{userData:{road_object:{kind:'building',object_id:oid,source_revision:2,floor_revision:'snapshot'}}}]}}});
await test('floors package once per source, share textures, carry no server URLs and dispose temporary models',async()=>{
 let calls=0,loads=0,disposed=0;const target=state();
 const fetcher=async url=>{calls++;assert(url.pathname.endsWith('/api/objects/'+oid+'/floors'));assert.equal(url.searchParams.get('revision'),'snapshot');
 return {ok:true,json:async()=>({available:true,floors:['floor_a','floor_b'].map((id,i)=>({id,name:i?'First floor':'Ground floor',elevation_m:i*3,height_m:3,plan,url:'/api/objects/'+oid+'/floors/'+id+'?revision=snapshot'}))})};};
 const loader=async url=>{loads++;assert(url.startsWith('/api/objects/'+oid+'/floors/'));return {scene:{userData:{private:'cache'},traverse(fn){fn({userData:{},geometry:{dispose(){disposed++;}}});},toJSON(){return {object:{children:[]},images:[{uuid:'image',url:image}]};}}};};
 await embedFloorViews({},target,loader,fetcher);assert.equal(calls,1);assert.equal(loads,2);assert.equal(disposed,2);
 assert.equal(Object.keys(target.floorCatalog).length,1);assert.equal(target.floorCatalog[oid].floors.length,2);assert.equal(Object.keys(target.floorImages).length,1);
 assert(!JSON.stringify(target.floorCatalog).includes('/api/'));assert.equal(target.floorCatalog[oid].floors[0].scene.images[0].url,'floor-image:floor_image_0');
});
await test('floor texture references restore offline without changing the stored asset',()=>{
 const asset={images:[{url:'floor-image:one'}]};assert.equal(restoreFloorScene(asset,{one:image}).images[0].url,image);assert.equal(asset.images[0].url,'floor-image:one');
 assert.throws(()=>restoreFloorScene(asset,{}),/texture is missing/);assert.throws(()=>restoreFloorScene({images:[{url:'https://external.invalid/image.png'}]},{}),/Invalid embedded/);
});
await test('stale sources fail explicitly while unsupported models keep a clear reason',async()=>{
 await assert.rejects(()=>embedFloorViews({},state(),()=>{},async()=>({ok:false,json:async()=>({detail:'Update the 3D view'})})),/Update the 3D view/);
 const target=state();await embedFloorViews({},target,()=>{throw new Error('must not load');},async()=>({ok:true,json:async()=>({available:false,reason:'No floor data',floors:[]})}));
 assert.equal(target.floorCatalog[oid].reason,'No floor data');assert.equal(target.floorCatalog[oid].floors.length,0);
});
await test('floor explorer availability distinguishes supported, imported and omitted floor assets',()=>{
 class Element{constructor(){this.listeners={};this.hidden=false;}addEventListener(type,fn){this.listeners[type]=fn;} }
 const elements=new Map(),listeners={};globalThis.document={getElementById:id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id);},querySelectorAll:()=>[]};globalThis.window={addEventListener:(type,fn)=>{listeners[type]=fn;}};
 const selection={selected:{object_id:oid}};setupWebFloors({selection,data:{floorsIncluded:true,floorCatalog:{[oid]:{floors:[{id:'one'},{id:'two'}]}}}});
 assert(!elements.get('buildingFloorsOpen').hidden);assert.equal(elements.get('buildingFloorsOpen').textContent,'Explore 2 floor(s)');
 selection.selected={object_id:'imported'};listeners['road-building-selected']();assert(elements.get('buildingFloorsOpen').hidden);assert.match(elements.get('buildingFloorsNote').textContent,/No structured/);
 selection.selected=null;listeners['road-building-cleared']();assert.equal(elements.get('buildingFloorsNote').textContent,'');
 setupWebFloors({selection:{selected:{object_id:oid}},data:{floorsIncluded:false}});assert.match(elements.get('buildingFloorsNote').textContent,/not included/);
 delete globalThis.document;delete globalThis.window;
});
await test('portable HTML embeds the floor module and pauses city rendering behind the explorer',async()=>{
 const original=globalThis.fetch;try{globalThis.fetch=async url=>({ok:true,text:()=>readFile(url,'utf8')});const libraries=await loadWebLibraries();assert(libraries.floors.includes('setupWebFloors'));
 const html=buildWebHTML(state(),libraries);assert(html.includes('Top 3D image'));assert(html.includes('Floor plan'));assert(html.includes('if(floors?.isOpen)'));assert(!html.includes('src="http'));
 const runtime=html.match(/<script>\(([\s\S]+)\)\(\);<\/script>/)[1];new Function('return ('+runtime+')');
 }finally{globalThis.fetch=original;}
});
console.log(`${count} web floor tests passed`);
