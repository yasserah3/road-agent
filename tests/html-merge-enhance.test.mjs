import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {mergeHTMLScene,mergeHTMLAssets,sceneMapObjects,mapHTMLPoint} from '../road_texture/ui/html-scene-merge.js';
import {UI_THEMES,UI_ARRANGEMENTS,enhanceUI} from '../road_texture/ui/ui-design.js';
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
 const result=enhanceUI(elements,current,'ivory',{width:1440,height:900,motion:'lift',arrangement:'corners'});assert.equal(result.nav.anchor,'top-right');assert.equal(result.nav.css.gap,'8px');assert.equal(result.button.action.type,'reset_view');assert.equal(result.button.motion,'lift');assert.equal(result.button.css.height,'40px');assert.equal(result.button.css.width,undefined,'buttons size to their text');assert.equal(result.button.css.whiteSpace,'nowrap');assert.equal(result.nested.anchor,undefined);assert.equal(result.custom.css.right,'70px');assert.equal(result.footer.anchor,'bottom-center');assert.equal(current.button.motion,undefined);
 const mobile=enhanceUI(elements,current,'ocean',{width:390,height:844});assert.equal(mobile.nav.css.width,'374px');assert.equal(mobile.nav.css.top,'8px');assert.ok(Object.keys(UI_THEMES).length>=20);
});
test('runtime upgrade preserves large scene bytes and page UI without DOM parsing or scene reserialization',()=>{
 const scene='<script type="application/json" id="road-scene">'+JSON.stringify({format:'road-agent-web',padding:'x'.repeat(1024*1024)})+'</script>';
 const html='<html><button id="keep">Keep</button>'+scene+'<script type="application/json" id="road-libraries">{"old":true}</script><script>(async function viewerRuntime(){old()})();</script></html>';
 const result=replaceViewerRuntime(html,{libraries:'<script id="road-libraries">{"new":true}</script>',runtime:'<script>(async function viewerRuntime(){updated()})();</script>'});assert.ok(result.includes(scene));assert.ok(result.includes('<button id="keep">Keep</button>'));assert.ok(result.includes('updated()'));assert.ok(!result.includes('old()'));
});

test('runtime upgrade prepares libraries once using a lightweight placeholder scene',async()=>{
 const previous=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls++;return new Response('// test library');};
 try{const parts=await upgradeParts();assert.match(parts.runtime,/viewerRuntime/);assert.match(parts.libraries,/road-libraries/);assert.equal(calls,16);assert.equal(await upgradeParts(),parts);assert.equal(calls,16);}finally{globalThis.fetch=previous;}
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
test('enhancement restyles the Road Agent brand card and its subtitle, and Layout is optional',()=>{
 const elements=[{id:'ui_1',tag:'header',kind:'header'},{id:'ui_2',tag:'div',kind:'panel',classes:'brand glass',displayText:'Road Agent Interactive web scene',layout:{parent:'ui_1',rect:{x:18,y:18,width:150,height:52}}},
  {id:'ui_2:small_0',tag:'small',kind:'label',layout:{parent:'ui_2'}},{id:'ui_3',tag:'nav',kind:'tab',layout:{parent:'ui_1'}},
  {id:'mode',tag:'button',kind:'button',displayText:'Free camera',layout:{parent:'ui_3'}},{id:'home',tag:'button',kind:'button',displayText:'Reset view',layout:{parent:'ui_3'}},
  {id:'info',tag:'aside',kind:'panel',layout:{rect:{x:1100}}},{id:'close',tag:'button',kind:'button',displayText:'×',layout:{parent:'info'}},{id:'speed',tag:'input',kind:'slider',layout:{parent:'info'}}];
 const current={home:{css:{left:'40px',width:'90px'},anchor:'top-left'}};
 const full=enhanceUI(elements,current,'ivory',{width:1440,height:900,arrangement:'corners'});
 assert.equal(full.ui_2.style,'ivory');assert.equal(full.ui_2.anchor,'top-left');assert.equal(full.ui_2.css.height,'56px');assert.equal(full.ui_2.enter,'down');
 assert.equal(full['ui_2:small_0'].css.color,UI_THEMES.ivory.color,'the brand subtitle follows the theme');assert.equal(full['ui_2:small_0'].css.fontSize,'12px');
 assert.equal(full.ui_3.css.top,full.ui_2.css.top,'brand and navigation share the top row');assert.equal(full.info.anchor,'top-right');assert.equal(full.info.enter,'right');
 assert.ok(parseFloat(full.info.css.top)>=52+18,'panels open below the top row');assert.equal(full.close.css.width,'32px');assert.equal(full.speed,undefined,'range sliders keep their native look');
 const visual=enhanceUI(elements,current,'ivory',{width:1440,height:900,layout:false});
 assert.equal(visual.ui_2.style,'ivory');assert.equal(visual.ui_2.anchor,undefined);assert.equal(visual.ui_2.enter,undefined);
 assert.equal(visual.home.css.left,'40px');assert.equal(visual.home.css.width,'90px');assert.equal(visual.home.anchor,'top-left','without Layout positions and sizes are kept');
 assert.equal(visual.home.motion,'subtle');assert.equal(current.home.motion,undefined,'current UI is not mutated');
});
test('Layout pulls hand-placed controls back into view and dragged navigation buttons back into the navigation',()=>{
 const elements=[{id:'nav',tag:'nav',kind:'tab'},{id:'home',tag:'button',kind:'button',displayText:'Reset view',layout:{parent:'nav'}},{id:'custom',tag:'button',kind:'button',created:true,displayText:'youtube'}];
 const current={home:{anchor:'top-right',css:{right:'-637px',top:'205px',width:'100px',height:'38px'}},custom:{created:true,anchor:'top-right',css:{right:'-300px',top:'400px',width:'100px',height:'44px'}}};
 const result=enhanceUI(elements,current,'slate',{width:1440,height:900});
 assert.equal(result.home.anchor,null);assert.equal(result.home.css.right,undefined);assert.equal(result.home.css.top,undefined);
 assert.equal(result.custom.css.right,'24px');assert.equal(result.custom.css.top,'400px');
 assert.equal(enhanceUI(elements,current,'slate',{width:1440,height:900,layout:false}).home.css.right,'-637px','visual-only enhancement does not move anything');
});
test('the Top bar, Side rail and Bottom dock arrangements really rearrange the page without overlaps',()=>{
 const elements=[{id:'h',tag:'header',kind:'header'},{id:'b',tag:'div',kind:'panel',classes:'brand glass',displayText:'Road Agent',layout:{parent:'h'}},{id:'n',tag:'nav',kind:'tab',layout:{parent:'h'}},
  ...['Free camera','Reset view','Buildings','Lighting'].map((t,i)=>({id:'n'+i,tag:'button',kind:'button',displayText:t,layout:{parent:'n'}})),{id:'f',tag:'footer',kind:'footer',layout:{rect:{height:80}}},{id:'p',tag:'aside',kind:'panel'}];
 const dragged={b:{anchor:'top-left',live:true,css:{left:'400px',top:'90px'}}};
 const bar=enhanceUI(elements,dragged,'glossy',{width:1440,height:900,arrangement:'topbar'});
 assert.equal(bar.h.style,'glossy');assert.equal(bar.b.anchor,null,'the dragged brand returns into the bar');assert.equal(bar.b.css.left,undefined);assert.equal(bar.b.css.background,'transparent');assert.equal(bar.n.anchor,null);
 assert.ok(parseFloat(bar.p.css.top)>=24+56,'panels open below the bar');
 const rail=enhanceUI(elements,dragged,'glossy',{width:1440,height:900,arrangement:'rail'});
 assert.equal(rail.n.css.flexDirection,'column');assert.equal(rail.b.css.left,'24px');assert.equal(rail.b.css.top,'24px');
 assert.ok(parseFloat(rail.p.css.left)>=24+parseFloat(rail.n.css.width),'panels open beside the rail');assert.equal(rail.n0.css.justifyContent,'flex-start');
 const dock=enhanceUI(elements,dragged,'glossy',{width:1440,height:900,arrangement:'dock'});
 assert.equal(dock.n.anchor,'bottom-center');assert.equal(dock.f.anchor,'top-right');assert.equal(dock.p.anchor,'top-left');
 assert.equal(enhanceUI(elements,dragged,'glossy',{width:390,height:844,arrangement:'rail'}).n.anchor,'top-right','phones use the compact corners arrangement');
});
test('all eight arrangements place the brand, navigation, footer and panels differently and without overlaps',()=>{
 const elements=[{id:'h',tag:'header',kind:'header'},{id:'b',tag:'div',kind:'panel',classes:'brand glass',displayText:'Road Agent',layout:{parent:'h'}},{id:'n',tag:'nav',kind:'tab',layout:{parent:'h'}},
  ...['Free camera','Reset view','Buildings','Building info','Lighting','Fullscreen'].map((t,i)=>({id:'n'+i,tag:'button',kind:'button',displayText:t,layout:{parent:'n'}})),{id:'f',tag:'footer',kind:'footer',layout:{rect:{height:80}}},{id:'p',tag:'aside',kind:'panel'}];
 assert.equal(UI_ARRANGEMENTS.length,8);
 const signatures=new Set();
 for(const arrangement of UI_ARRANGEMENTS){
  const r=enhanceUI(elements,{},'glossy',{width:1440,height:900,arrangement});
  signatures.add(JSON.stringify([r.h?.css,r.b.anchor,r.b.css.left,r.b.css.right,r.n.anchor,r.n.css.top,r.n.css.flexDirection,r.f.anchor,r.p.anchor,r.p.css.top]));
  // Panels start below anything placed at the top and never under the footer card.
  if(r.f.anchor?.startsWith('top'))assert.ok(parseFloat(r.p.css.top)>parseFloat(r.f.css.top),arrangement+': panel below the footer card');
  if(r.n.anchor==='top-left'&&r.n.css.flexDirection!=='column')assert.ok(parseFloat(r.p.css.top)>parseFloat(r.n.css.top),arrangement+': panel below the navigation');
 }
 assert.equal(signatures.size,8,'every arrangement is a different layout');
});
