import assert from 'node:assert/strict';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {sanitizeProperties,setupWebSelection} from '../road_texture/ui/web-selection.js';
import {captureWebScene,embedPropertyImages,buildWebHTML} from '../road_texture/ui/web-export.js';

let count=0;async function test(name,run){await run();count++;console.log('PASS '+name);}
const imageId='a'.repeat(64),photo='data:image/jpeg;base64,/9j/2Q==';
const scene=new THREE.Scene(),world=new THREE.Group();scene.add(world);
function add(id,name){const mesh=new THREE.Mesh(new THREE.BoxGeometry(2,4,2),new THREE.MeshStandardMaterial());mesh.userData.road_object={id,name,properties:{name,description:'Line 1\n<script>literal</script>',image:imageId,category:'Villa',status:'Available',custom:[{label:'Bedrooms',value:'4'}]}};world.add(mesh);return mesh;}
const a=add('a','Garden Villa'),b=add('b','Second Villa');
const capture=()=>captureWebScene(THREE,{scene,world,camera:new THREE.PerspectiveCamera(),controls:{target:new THREE.Vector3()},renderer:{toneMappingExposure:1}});
await test('property schema preserves plain text and excludes arbitrary URLs/private fields',()=>{
 const value=sanitizeProperties({...a.userData.road_object.properties,image:'javascript:alert(1)',private_path:'private',category_id:'buildings',type_id:'hospital',type_name:'Hospital',tags:['public','health'],importance:'high',public_access:true,typed_properties:{beds:120,emergency_department:true},custom:[{label:'X',value:'<img src=x onerror=alert(1)>'}]});
 assert.equal(value.image,'');assert.equal(value.custom[0].value,'<img src=x onerror=alert(1)>');assert(!('private_path' in value));assert.equal(value.type_id,'hospital');assert.deepEqual(value.tags,['public','health']);assert.equal(value.typed_properties.beds,120);
});
await test('snapshot preserves independent properties without mutating original objects',()=>{
 const state=capture();const props=state.scene.object.children[0].children.map(n=>n.userData.road_object.properties);
 assert.deepEqual(props.map(p=>p.name),['Garden Villa','Second Villa']);props[0].custom[0].value='changed';assert.equal(a.userData.road_object.properties.custom[0].value,'4');
});
await test('shared image embeds once and exported HTML has no image-server dependency',async()=>{
 const state=capture();let calls=0;
 await embedPropertyImages(state,async url=>{calls++;assert(url.pathname.endsWith('/api/property-images/'+imageId));return {ok:true,arrayBuffer:async()=>Uint8Array.from([255,216,255,217]).buffer};});
 assert.equal(calls,1);assert.deepEqual(Object.keys(state.propertyImages),[imageId]);
 const html=buildWebHTML(state,{});assert.equal(html.split(photo).length-1,1);assert(!html.includes('/api/property-images/'));assert(html.includes('buildingInfoDescription'));
});
await test('missing images fail explicitly instead of exporting a broken reference',async()=>{
 assert.throws(()=>buildWebHTML(capture(),{}),/Embed building images/);
 await assert.rejects(()=>embedPropertyImages(capture(),async()=>({ok:false})),/image is missing/);
});
await test('selection panel displays property text/image and clears content when selecting another copy',()=>{
 class Element{constructor(){this.children=[];this.hidden=false;this.textContent='';this.attrs={};}append(...nodes){this.children.push(...nodes);}replaceChildren(){this.children=[];}setAttribute(k,v){this.attrs[k]=v;}removeAttribute(k){delete this[k];}addEventListener(){} }
 const elements=new Map();globalThis.document={getElementById:id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id);},createElement:()=>new Element()};
 globalThis.window={addEventListener(){},dispatchEvent(){}};globalThis.CustomEvent=class{constructor(type,options){this.type=type;this.detail=options.detail;}};
 const renderer={domElement:{addEventListener(){}}};
 b.userData.road_object.properties={name:'Second Villa'};
 const selection=setupWebSelection({THREE,scene,camera:new THREE.PerspectiveCamera(),renderer,propertyImages:{[imageId]:photo}});
 assert(selection.select('a'));assert.equal(elements.get('buildingInfoTitle').textContent,'Garden Villa');
 assert.equal(elements.get('buildingInfoDescription').textContent,'Line 1\n<script>literal</script>');assert.equal(elements.get('buildingInfoImage').src,photo);
 const values=elements.get('buildingInfoFields').children.map(c=>c.textContent);assert(values.includes('Bedrooms'));assert(values.includes('4'));assert(values.includes('Available'));
 assert(selection.select('b'));assert(elements.get('buildingInfoImage').hidden);assert(!elements.get('buildingInfoImage').src);assert(elements.get('buildingInfoDescription').hidden);
 delete globalThis.document;delete globalThis.window;delete globalThis.CustomEvent;
});
console.log(`${count} building properties tests passed`);
