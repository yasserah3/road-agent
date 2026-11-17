import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {mergeHTMLScene,mergeHTMLAssets,sceneMapObjects,mapHTMLPoint} from '../road_texture/ui/html-scene-merge.js';
import {UI_THEMES,enhanceUI} from '../road_texture/ui/ui-design.js';
import {replaceViewerRuntime,upgradeParts} from '../road_texture/ui/html-project-api.js';
test('HTML merge preserves existing objects and resources, namespaces incoming copies and does not duplicate reopened projects',()=>{
 const world=new THREE.Group(),old=new THREE.Mesh(new THREE.BoxGeometry(4,5,6),new THREE.MeshStandardMaterial());old.position.set(10,3,20);world.add(old);let disposed=0;old.geometry.addEventListener('dispose',()=>disposed++);
 const source=new THREE.Scene(),building=new THREE.Mesh(new THREE.BoxGeometry(6,8,4),new THREE.MeshStandardMaterial({color:'#c05030'}));building.geometry.uuid=old.geometry.uuid;building.userData.road_object={id:'villa',object_id:'villa_asset',name:'Villa'};building.position.set(-15,4,12);source.add(building);const light=new THREE.DirectionalLight();building.add(light,light.target);
 const merged=mergeHTMLScene(THREE,world,source,'project1');assert.equal(world.children[0],old);assert.equal(disposed,0);assert.deepEqual(old.position.toArray(),[10,3,20]);assert.equal(building.material.color.getHexString(),'c05030');assert.deepEqual(building.position.toArray(),[-15,4,12]);assert.notEqual(building.geometry.uuid,old.geometry.uuid);assert.equal(light.parent,source);assert.equal(merged.root.children[0],building);
 assert.equal(mergeHTMLScene(THREE,world,new THREE.Scene(),'project1').added,false);assert.equal(world.children.length,2);
 const objects=sceneMapObjects(THREE,[merged.root]);assert.equal(objects.length,1);assert.deepEqual(objects[0].bounds,[-18,10,-12,14]);building.position.x=0;assert.deepEqual(sceneMapObjects(THREE,[merged.root])[0].bounds,[-3,10,3,14]);building.removeFromParent();assert.equal(sceneMapObjects(THREE,[merged.root]).length,0);
});
test('merged asset catalogs retain galleries and separate conflicting floor definitions',()=>{
 const root=new THREE.Group();root.userData.road_object={object_id:'villa'};
 const base={floorCatalog:{villa:{floors:[{id:'old'}]}},floorImages:{old:'a'},propertyImages:{photo:'b'},skies:[{id:'sky1'}]},incoming={floorCatalog:{villa:{floors:[{id:'new'}]}},floorImages:{new:'c'},propertyImages:{gallery:'d'},skies:[{id:'sky2'}]};
 const result=mergeHTMLAssets(base,incoming,root,'project2');assert.equal(result.floorCatalog.villa.floors[0].id,'old');assert.equal(result.floorCatalog.project2_villa.floors[0].id,'new');assert.equal(root.userData.road_object.object_id,'project2_villa');assert.equal(result.propertyImages.gallery,'d');assert.equal(base.propertyImages.gallery,undefined);
 assert.deepEqual(mapHTMLPoint([0,0],{x:-100,z:-50,width:200,depth:100,pixelsW:1000,pixelsH:500}),[500,250]);
});
test('enhancement uses consistent semantic placement, keeps behavior and custom coordinates, and adjusts narrow viewports',()=>{
 const elements=[{id:'nav',tag:'nav',kind:'tab'},{id:'button',tag:'button',kind:'button',layout:{parent:'nav'}},{id:'footer',tag:'footer',kind:'footer'},{id:'panel',tag:'aside',kind:'panel',layout:{rect:{x:100}}},{id:'nested',tag:'section',kind:'panel',layout:{parent:'panel'}},{id:'custom',tag:'button',kind:'button',created:true}];
 const current={button:{action:{type:'reset_view'},css:{width:'2000px',height:'800px'}},custom:{created:true,anchor:'bottom-right',css:{right:'70px',bottom:'90px'}}};
 const result=enhanceUI(elements,current,'ivory',{width:1440,height:900,motion:'lift'});assert.equal(result.nav.anchor,'top-right');assert.equal(result.nav.css.gap,'8px');assert.equal(result.button.action.type,'reset_view');assert.equal(result.button.motion,'lift');assert.equal(result.button.css.height,'40px');assert.ok(parseFloat(result.button.css.width)<=280);assert.equal(result.nested.anchor,undefined);assert.equal(result.custom.css.right,'70px');assert.equal(result.footer.anchor,'bottom-center');assert.equal(current.button.motion,undefined);
 const mobile=enhanceUI(elements,current,'ocean',{width:390,height:844});assert.equal(mobile.nav.css.width,'354px');assert.equal(mobile.nav.css.top,'88px');assert.ok(Object.keys(UI_THEMES).length>=20);
});
test('runtime upgrade preserves large scene bytes and page UI without DOM parsing or scene reserialization',()=>{
 const scene='<script type="application/json" id="road-scene">'+JSON.stringify({format:'road-agent-web',padding:'x'.repeat(1024*1024)})+'</script>';
 const html='<html><button id="keep">Keep</button>'+scene+'<script type="application/json" id="road-libraries">{"old":true}</script><script>(async function viewerRuntime(){old()})();</script></html>';
 const result=replaceViewerRuntime(html,{libraries:'<script id="road-libraries">{"new":true}</script>',runtime:'<script>(async function viewerRuntime(){updated()})();</script>'});assert.ok(result.includes(scene));assert.ok(result.includes('<button id="keep">Keep</button>'));assert.ok(result.includes('updated()'));assert.ok(!result.includes('old()'));
});

test('runtime upgrade prepares libraries once using a lightweight placeholder scene',async()=>{
 const previous=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls++;return new Response('// test library');};
 try{const parts=await upgradeParts();assert.match(parts.runtime,/viewerRuntime/);assert.match(parts.libraries,/road-libraries/);assert.equal(calls,11);assert.equal(await upgradeParts(),parts);assert.equal(calls,11);}finally{globalThis.fetch=previous;}
});

test('multiple mesh pieces belonging to one building produce one combined map footprint',()=>{
 const root=new THREE.Group();for(const x of [-2,2]){const part=new THREE.Mesh(new THREE.BoxGeometry(2,3,2));part.position.x=x;part.userData.road_object={id:'one-building',name:'Villa'};root.add(part);}
 const records=sceneMapObjects(THREE,[root]);assert.equal(records.length,1);assert.deepEqual(records[0].bounds,[-3,-1,3,1]);
});

test('floor texture keys and differing HDRIs are separated when two exports reuse local IDs',()=>{
 const root=new THREE.Group();root.userData.road_object={object_id:'villa'};
 const floor={floors:[{scene:{images:[{uuid:'image',url:'floor-image:floor_image_0'}]}}]};
 const old={floorCatalog:{villa:floor},floorImages:{floor_image_0:'old texture'},skies:[{id:'custom',name:'Sky',environment:'old'}]},fresh={floorCatalog:{villa:floor},floorImages:{floor_image_0:'new texture'},skies:[{id:'custom',name:'Sky',environment:'new'}]};
 const merged=mergeHTMLAssets(old,fresh,root,'p2');assert.equal(merged.floorImages.floor_image_0,'old texture');assert.equal(merged.floorImages.p2_floor_image_0,'new texture');assert.equal(merged.floorCatalog.p2_villa.floors[0].scene.images[0].url,'floor-image:p2_floor_image_0');assert.equal(floor.floors[0].scene.images[0].url,'floor-image:floor_image_0');assert.deepEqual(merged.skies.map(s=>s.id),['custom','p2_custom']);
});


test('Update layout is optional: appearance-only retains geometry and alignment while checked reflows it',()=>{
 const elements=[{id:'nav',tag:'nav',kind:'tab'},{id:'button',tag:'button',kind:'button',layout:{parent:'nav'}},{id:'footer',tag:'footer',kind:'footer'}];
 const current={nav:{anchor:'bottom-left',css:{left:'123px',bottom:'77px',width:'490px',height:'85px',gap:'19px',padding:'21px',justifyContent:'center'}},button:{action:{type:'reset_view'},css:{width:'180px',height:'65px',fontSize:'19px'}},footer:{anchor:'top-left',css:{top:'50px',left:'300px',width:'700px'}}};
 const original=structuredClone(current),appearance=enhanceUI(elements,current,'ivory',{updateLayout:false,motion:'glow'});
 for(const e of elements){assert.deepEqual(appearance[e.id].css,current[e.id].css);assert.equal(appearance[e.id].anchor,current[e.id].anchor);assert.equal(appearance[e.id].style,'ivory');}
 assert.equal(appearance.button.motion,'glow');assert.equal(appearance.button.action.type,'reset_view');
 const layout=enhanceUI(elements,current,'ivory',{updateLayout:true});assert.equal(layout.nav.anchor,'top-right');assert.equal(layout.nav.css.gap,'8px');assert.equal(layout.button.css.height,'40px');assert.equal(layout.footer.anchor,'bottom-center');assert.deepEqual(current,original);
});


test('Road Agent header panel participates even in older inventories without class metadata',()=>{
 const elements=[{id:'brand',tag:'div',kind:'panel',section:'Header'},{id:'nav',tag:'nav',kind:'tab'}];
 const current={brand:{style:'ocean',anchor:'top-left',css:{background:'#06446a',color:'#fff',borderColor:'#85dce8',left:'35px',top:'22px',width:'146px',height:'60px'}}};
 const result=enhanceUI(elements,current,'rose',{updateLayout:false});assert.equal(result.brand.style,'rose');assert.equal(result.brand.css.background,undefined);assert.equal(result.brand.css.color,undefined);assert.equal(result.brand.css.borderColor,undefined);assert.equal(result.brand.css.left,'35px');assert.equal(result.brand.css.width,'146px');assert.equal(result.nav.style,'rose');
 const arranged=enhanceUI(elements,current,'ivory',{updateLayout:true});assert.equal(arranged.brand.anchor,'top-left');assert.equal(arranged.brand.css.left,'18px');
});
