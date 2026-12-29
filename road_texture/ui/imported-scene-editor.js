import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from './gltf-loader.js';
import {reviewBuildingImport,openBuildingFloors} from './building-import.js';
import {openObjectEditor} from './object-editor.js';
import {openImportSourceModal} from './system-object-modal.js';
import {createSceneLayerWindow} from './scene-layer-window.js';
import {ATTRIBUTE_CHANNEL_MAP, BLEND_MODES} from './dynamic-material-engine.js';
import {createProjectLevelsPanel} from './project-levels-ui.js';
import {importSceneFile} from './model-upload.js';
import {sceneRequest as request} from './imported-scene-api.js';
import {assetsFolderName,isDatasmith,filesOfDirectory,resolveAssetsDirectory,resolveAssetsFileList,packDatasmith,describeSize} from './datasmith-package.js';
import {transformSettings,createTransformModeWidget,rotateXZ,localToWorldXZ} from './transform-settings.js';
import {openCharacterEditor} from './character-editor.js';
import {defaultCharacterConfig,normalizeCharacterConfig} from './character-anim-engine.js';
import {
 SYSTEM_CATEGORY_LABEL,CLIENT_CATEGORY_LABEL,SYSTEM_TYPES,
 getSystemTypes,getClientTypes,getRoleNamesMap,getObjectGroupsMap,
 normObjectRole,getTypeLabel,getTypeGroups,getDefaultGroup,getGroupLabel,
 setActiveProjectClientTypes,loadSystemClientTypes,buildCustomTypeDefinition,
 saveClientTypeToSystem,saveClientTypeToProject,deleteCustomClientType,
 buildGroupOptions,onObjectTypesChange
} from './object-types.js';

const roleNames=getRoleNamesMap();
const OBJECT_GROUPS=getObjectGroupsMap();
const syncObjectTypeMaps=()=>{
 const nr=getRoleNamesMap(),ng=getObjectGroupsMap();
 for(const k of Object.keys(roleNames))delete roleNames[k];
 Object.assign(roleNames,nr);
 for(const k of Object.keys(OBJECT_GROUPS))delete OBJECT_GROUPS[k];
 Object.assign(OBJECT_GROUPS,ng);
};
onObjectTypesChange(syncObjectTypeMaps);
const groupOptions=role=>buildGroupOptions(role);
const groupLabel=(role,gid)=>getGroupLabel(role,gid);
const defaultGroup=role=>getDefaultGroup(role);
const CHARACTER_HINT='Walk-through character rig and animation clips. Kept in the scene and HTML export.';
const BUILDING_HINT='Main Building is the clickable hero with building info; Surrounding buildings are non-clickable context with no info.';
const OBJ_HINT='OBJ files have no object structure: the building and floors windows (Buildings or Floors, Auto or Manual floors, units) do not apply. The objects are imported through the review window, without floors. Use GLB, FBX or Datasmith to set floors and units.';
const INTERIOR_HINT='Furniture, lamps, doors and things to pick up, for the walk inside units. After the import the Interior window opens: choose what switches on and off, opens, can be carried or sat on, and their keys.';
const FOLIAGE_HINT='Optimized with LODs and camera culling for Palm, Trees, and Bushes. No building info is attached; the Optimise plant window opens for each kind.';
const roles=()=>[['building','Building'],['layout','Layout'],['asset','Assets']].map(([id,name])=>new Option(name,id));
const post=(url,data)=>request(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
const dispose=root=>root?.traverse(n=>{n.geometry?.dispose();for(const m of [].concat(n.material||[])){for(const t of Object.values(m))if(t?.isTexture)t.dispose();m.dispose();}});

export async function reviewSceneImport(staged,fixedRole=null,defaultObjectGroup=''){
 const groups=structuredClone(staged.groups).map(g=>{const r=fixedRole||g.role||'building';return {...g,role:r,object_group:g.object_group||defaultObjectGroup||defaultGroup(r)};}),selected=new Set();let active=groups[0]?.id,closed=false,root=null,top=false,splitting=false,boxStart=null,boxLine=null;
 const dialog=document.createElement('dialog');dialog.id='sceneImportReview';dialog.innerHTML=`<header><div><h2>Review imported scene objects</h2><p>Check suggested items and assign their object group before adding them to the scene.</p></div><button data-action="cancel" aria-label="Cancel import review">×</button></header><div class="sir-layout"><section><p data-action="notice"></p><label>Imported item<select data-action="group" aria-label="Imported item"></select></label><label>Name<input data-action="name" maxlength="160"></label><label>Object group<select data-action="objGroup" aria-label="Object group"></select></label><div class="sir-buttons"><button data-action="new">New item</button><button data-action="one">Keep file as one object</button></div><details><summary>Advanced grouping corrections</summary><p>Select mesh pieces below or Shift-click them in the preview, then assign them to this item. Empty items are removed when applying.</p><button data-action="assign">Move selected pieces to this item</button><label><input data-action="all" type="checkbox"> Select all pieces</label><div data-action="parts" class="sir-parts"></div></details></section><section class="sir-preview"><div class="sir-buttons"><button data-action="top">Top view</button><button data-action="orbit">Orbit view</button><button data-action="fit">Frame import</button><button data-action="split">Extract by box</button></div><div data-action="viewport" aria-label="Imported scene group preview"></div><p data-action="selection" role="status"></p></section></div><p data-action="error" role="alert"></p><footer><button data-action="discard">Cancel</button><button data-action="apply">Add reviewed objects to scene</button></footer>`;
 const style=document.createElement('style');style.textContent=`#sceneImportReview{width:1220px;max-width:95vw;height:90vh;box-sizing:border-box;background:#202c36;color:#e7f0f6;border:1px solid #637f95;border-radius:14px;padding:18px}#sceneImportReview::backdrop{background:#000b}#sceneImportReview header,#sceneImportReview footer{display:flex;justify-content:space-between;gap:12px}#sceneImportReview h2{margin:0;font-size:20px}#sceneImportReview p{font-size:12px;color:#afc9da;line-height:1.45}.sir-layout{display:grid;grid-template-columns:320px 1fr;gap:16px;height:calc(100% - 125px)}.sir-layout>section{min-height:0;overflow:auto}.sir-layout label{display:block;margin:8px 0;font-size:12px}.sir-layout select,.sir-layout input:not([type=checkbox]){display:block;width:100%;box-sizing:border-box;background:#14212d;color:#edf7ff;border:1px solid #557085;border-radius:5px;padding:7px}.sir-buttons{display:flex;gap:6px;flex-wrap:wrap}#sceneImportReview button{background:#344e62;color:white;border:1px solid #65839b;border-radius:5px;padding:8px;cursor:pointer}.sir-preview{display:flex;flex-direction:column}.sir-preview [data-action=viewport]{flex:1;min-height:300px}.sir-preview canvas{display:block;touch-action:none}.sir-parts label{padding:5px;background:#263949;border-radius:4px}.sir-parts small{display:block;margin-left:20px;color:#a5c2d6}#sceneImportReview [data-action=error]{color:#ffc49c}#sceneImportReview [data-action=apply]{background:#127ba5}`;
 document.head.append(style);document.body.append(dialog);dialog.showModal();const $=key=>dialog.querySelector('[data-action="'+key+'"]');$('notice').textContent=staged.notice;
 const scene=new THREE.Scene();scene.background=new THREE.Color(0x142938);scene.add(new THREE.HemisphereLight(0xdff3ff,0x555b63,2));const sun=new THREE.DirectionalLight(0xffffff,2.5);sun.position.set(20,40,30);scene.add(sun);
 const renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));const viewport=$('viewport');viewport.append(renderer.domElement);renderer.domElement.setAttribute('aria-label','Select imported geometry groups');
 const camera=new THREE.PerspectiveCamera(45,1,.02,1e7),controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.minDistance=.05;
 const palette=[0x5cc8f4,0xf1bd65,0x88d9af,0xc395e9,0xf59b9b,0xa7ca75];
 let owners=new Map();const current=()=>groups.find(g=>g.id===active),owner=id=>owners.get(id);
 const paint=()=>{root?.traverse(n=>{if(!n.isMesh)return;const g=owner(n.name),i=groups.indexOf(g);for(const m of [].concat(n.material)){if(!staged.native)m.color.setHex(palette[Math.max(0,i)%palette.length]);m.emissive?.setHex(selected.has(n.name)?0x197fb8:g?.id===active?0x183543:0);}});$('selection').textContent=selected.size+' mesh pieces selected · '+groups.filter(g=>g.part_ids.length).length+' items.';};
 const list=()=>{owners=new Map(groups.flatMap(g=>g.part_ids.map(id=>[id,g])));$('group').replaceChildren(...groups.map(g=>new Option(g.name+' · '+(groupLabel(g.role,g.object_group)||roleNames[g.role]||g.role)+' · '+g.part_ids.length+' pieces',g.id)));$('group').value=active;const g=current();$('name').value=g?.name||'';const gr=g?.role||fixedRole||'building';$('objGroup').replaceChildren(...groupOptions(gr));$('objGroup').value=g?.object_group||defaultGroup(gr);$('parts').replaceChildren();for(const p of staged.parts){const label=document.createElement('label'),input=document.createElement('input'),note=document.createElement('small');input.type='checkbox';input.checked=selected.has(p.id);input.setAttribute('aria-label','Select '+p.id);input.onchange=()=>{input.checked?selected.add(p.id):selected.delete(p.id);paint();};label.append(input,document.createTextNode(p.name));note.textContent=p.id+' → '+(owner(p.id)?.name||'Unassigned');label.append(note);$('parts').append(label);}paint();};
 const fit=()=>{if(!root)return;const b=new THREE.Box3().setFromObject(root),c=b.getCenter(new THREE.Vector3()),size=b.getSize(new THREE.Vector3()),r=Math.max(2,size.length());camera.up.set(0,1,0);camera.position.copy(c).add(top?new THREE.Vector3(0,r,.0001):new THREE.Vector3(.65*r,.6*r,.8*r));controls.target.copy(c);controls.enableRotate=!top;controls.update();};
 const observer=new ResizeObserver(()=>{const w=viewport.clientWidth,h=viewport.clientHeight;if(!w||!h)return;renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();});observer.observe(viewport);
 let finish;const result=new Promise(resolve=>finish=resolve);const cleanup=value=>{if(closed)return;closed=true;clearBox();renderer.setAnimationLoop(null);observer.disconnect();controls.dispose();dispose(root);renderer.dispose();renderer.forceContextLoss();dialog.close();dialog.remove();style.remove();finish(value);};
 $('cancel').onclick=$('discard').onclick=()=>cleanup(null);dialog.addEventListener('cancel',e=>{e.preventDefault();cleanup(null);});
 $('group').onchange=()=>{active=$('group').value;selected.clear();list();};$('name').oninput=()=>{if(current())current().name=$('name').value;};$('objGroup').onchange=()=>{if(current()){current().object_group=$('objGroup').value;list();}};
 $('new').onclick=()=>{const r=fixedRole||current()?.role||'building';const g={id:'group_'+crypto.randomUUID().replaceAll('-',''),name:(roleNames[r]||'Object')+' '+(groups.length+1),role:r,object_group:defaultObjectGroup||defaultGroup(r),part_ids:[]};groups.push(g);active=g.id;list();};
 $('one').onclick=()=>{const g=current()||groups[0];g.part_ids=staged.parts.map(p=>p.id);groups.splice(0,groups.length,g);active=g.id;selected.clear();list();};
 $('all').onchange=()=>{selected.clear();if($('all').checked)staged.parts.forEach(p=>selected.add(p.id));list();};
 $('assign').onclick=()=>{if(!current()||!selected.size)return;for(const g of groups)g.part_ids=g.part_ids.filter(p=>!selected.has(p));current().part_ids.push(...selected);selected.clear();list();};
 const planePoint=e=>{const r=renderer.domElement.getBoundingClientRect(),ray=new THREE.Raycaster();ray.setFromCamera({x:(e.clientX-r.left)/r.width*2-1,y:-(e.clientY-r.top)/r.height*2+1},camera);return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,1,0),0),new THREE.Vector3());};
 const clearBox=()=>{if(boxLine){scene.remove(boxLine);boxLine.geometry.dispose();boxLine.material.dispose();boxLine=null;}};
 if(staged.native)$('split').hidden=true;
 $('split').onclick=()=>{top=true;fit();splitting=true;controls.enabled=false;$('selection').textContent='Drag a top-view box around one building. Selected mesh pieces are split; with no selection, all pieces are considered. Geometry outside the box is retained.';};
 renderer.domElement.addEventListener('pointerdown',e=>{if(!splitting||e.button!==0)return;boxStart=planePoint(e);press=null;e.stopImmediatePropagation();renderer.domElement.setPointerCapture(e.pointerId);},true);
 renderer.domElement.addEventListener('pointermove',e=>{if(!splitting||!boxStart)return;const p=planePoint(e);if(!p)return;clearBox();const ps=[[boxStart.x,boxStart.z],[p.x,boxStart.z],[p.x,p.z],[boxStart.x,p.z]];boxLine=new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(ps.map(([x,z])=>new THREE.Vector3(x,.1,z))),new THREE.LineBasicMaterial({color:0xffd56a,depthTest:false}));boxLine.renderOrder=50;scene.add(boxLine);});
 renderer.domElement.addEventListener('pointerup',e=>{if(!splitting)return;e.stopImmediatePropagation();const p=planePoint(e),start=boxStart;boxStart=null;splitting=false;controls.enabled=true;clearBox();if(!p||!start)return;const bounds=[Math.min(p.x,start.x),Math.min(p.z,start.z),Math.max(p.x,start.x),Math.max(p.z,start.z)];const buttons=[...dialog.querySelectorAll('button,input,select')].filter(b=>!['cancel','discard'].includes(b.dataset.action));buttons.forEach(b=>b.disabled=true);$('selection').textContent='Cutting the source geometry and retaining the outside pieces…';post('/api/imported-scenes/'+staged.scene_id+'/imports/'+staged.id+'/split',{revision:staged.revision,groups:groups.filter(g=>g.part_ids.length),part_ids:selected.size?[...selected]:staged.parts.map(p=>p.id),bounds}).then(async revised=>{const asset=await new GLTFLoader().loadAsync(revised.model_url);if(closed){dispose(asset.scene);return;}scene.remove(root);dispose(root);root=asset.scene;root.traverse(n=>{if(n.isMesh)n.material=Array.isArray(n.material)?n.material.map(m=>m.clone()):n.material.clone();});scene.add(root);staged.parts=revised.parts;groups.splice(0,groups.length,...revised.groups);active=groups.at(-1).id;selected.clear();fit();list();$('error').textContent='';}).catch(e=>$('error').textContent=e.message).finally(()=>{if(!closed)buttons.forEach(b=>b.disabled=false);});},true);
 renderer.domElement.addEventListener('pointercancel',()=>{boxStart=null;splitting=false;controls.enabled=true;clearBox();});
 $('top').onclick=()=>{top=true;fit();};$('orbit').onclick=()=>{top=false;fit();};$('fit').onclick=fit;
 let press=null;renderer.domElement.addEventListener('pointerdown',e=>press=[e.clientX,e.clientY]);renderer.domElement.addEventListener('pointerup',e=>{if(!press||e.button!==0||Math.hypot(e.clientX-press[0],e.clientY-press[1])>5)return;press=null;const r=renderer.domElement.getBoundingClientRect(),ray=new THREE.Raycaster();ray.setFromCamera({x:(e.clientX-r.left)/r.width*2-1,y:-(e.clientY-r.top)/r.height*2+1},camera);const hit=root&&ray.intersectObject(root,true)[0];if(!hit)return;if(e.shiftKey){selected.has(hit.object.name)?selected.delete(hit.object.name):selected.add(hit.object.name);}else {active=owner(hit.object.name)?.id||active;selected.clear();current()?.part_ids.forEach(p=>selected.add(p));}list();});
 $('apply').disabled=true;$('apply').onclick=()=>{const value=groups.filter(g=>g.part_ids.length);if(!value.length)return;$('name').dispatchEvent(new Event('input'));cleanup(value);};
 new GLTFLoader().loadAsync(staged.model_url).then(gltf=>{if(closed){dispose(gltf.scene);return;}root=gltf.scene;scene.add(root);root.traverse(n=>{if(n.isMesh)n.material=Array.isArray(n.material)?n.material.map(m=>m.clone()):n.material.clone();});fit();list();$('apply').disabled=false;renderer.setAnimationLoop(()=>{controls.update();renderer.render(scene,camera);});}).catch(e=>$('error').textContent='Could not load review preview: '+e.message);
 return result;
}

export function setupImportedScenes({openScene,frameLayer,onError,road,getSkies,onLevelRules}){
 const panel=document.createElement('section');panel.className='panel';panel.id='importedScenePanel';panel.innerHTML=`<div class="panel-h">Project workspace</div><div class="panel-b"><div id="rtaProjectBanner" style="display:flex;flex-direction:column;gap:6px;padding:7px 9px;margin-bottom:8px;border:1px solid var(--line,#383f46);border-radius:6px;background:var(--field,#1a1e22)"><div style="display:flex;align-items:center;justify-content:space-between;gap:8px"><div style="min-width:0"><div style="font-size:10.5px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted,#98a0a8)">Active Project</div><div id="rtaProjectPanelName" style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">Untitled Project</div></div><div style="display:flex;gap:4px;flex-shrink:0"><button type="button" class="btn secondary" id="rtaPanelSaveProj" style="padding:4px 8px;font-size:11.5px;width:auto;margin:0">Save</button><button type="button" class="btn secondary" id="rtaPanelOpenProj" style="padding:4px 8px;font-size:11.5px;width:auto;margin:0">Open…</button></div></div><div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding-top:6px;border-top:1px solid rgba(255,255,255,.07)"><div style="min-width:0"><div style="font-size:10px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted,#98a0a8)">Active Scene</div><div id="rtaProjectSceneName" style="font-size:12px;font-weight:500;color:var(--blue-ink,#7dd3fc);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">Main Scene</div></div><div style="display:flex;gap:4px;flex-shrink:0"><button type="button" class="btn secondary" id="rtaPanelNewScene" style="padding:3px 7px;font-size:11px;width:auto;margin:0" title="Create a new scene inside this project">+ Scene</button><button type="button" class="btn secondary" id="rtaPanelOpenScene" style="padding:3px 7px;font-size:11px;width:auto;margin:0" title="View and switch between all scenes in this project">Scenes…</button></div></div></div><div hidden aria-hidden="true"><input id="importedSceneName" class="scene-field" placeholder="My imported layout" maxlength="160"><button class="btn secondary" id="newImportedScene">New scene</button><button class="btn secondary" id="renameImportedScene">Save name</button><button class="btn secondary" id="deleteImportedScene" disabled>Delete scene</button><button class="btn secondary" id="restoreImportedScene" hidden>Undo delete scene</button><select class="scene-field" id="importedSceneChoice" aria-label="Saved imported scenes"></select><button class="btn secondary" id="openImportedScene">Open selected scene</button></div><div class="btn-row"><button class="btn" id="importSceneObjects">Import objects…</button><button class="btn secondary" id="restoreImportedObject" hidden title="Restore the last deleted object from session trash (Ctrl+Z)">Undo delete object</button></div><button class="btn secondary" id="openSceneLayers">Scene layers…</button><button class="btn secondary" id="openSceneInterior" title="Lights, doors, objects to carry and seats for the walk inside units">Interior…</button><p class="note" id="importedSceneLayerCount"></p><div id="sceneTransformBar" class="st-bar" role="toolbar" aria-label="Scene transform controls"><button type="button" class="st-btn" data-st-mode="select" aria-pressed="true" title="Select object"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4l7.07 17 2.51-7.39L21 11.07z"/></svg></button><button type="button" class="st-btn" data-st-mode="translate" aria-pressed="false" title="Move object (gizmo)"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 9l-3 3 3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20"/></svg></button><button type="button" class="st-btn" data-st-mode="rotate" aria-pressed="false" title="Rotate object (gizmo)"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></svg></button><button type="button" class="st-btn" data-st-mode="scale" aria-pressed="false" title="Scale object (gizmo)"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg></button></div><div id="sceneTransformModeSlot" style="margin:0 0 8px"></div><div id="importedScenePlants" hidden><p class="note" style="margin:6px 0 4px"><b>Foliage (LOD)</b></p><div data-list></div></div><p class="note" id="importedSceneStatus" role="status"></p><button class="btn secondary" id="retryImportedSceneServer" hidden>Retry connection</button></div>`;document.querySelector('#pane-view3d .left').prepend(panel);
 panel.querySelector('#sceneTransformModeSlot')?.append(createTransformModeWidget({compact:true}));
 const style=document.createElement('style');style.textContent=`
#importedScenePanel .scene-field,#sceneImportType input:not([type=radio]):not([type=checkbox]),#sceneImportType select{width:100%;box-sizing:border-box;background:var(--field,#1a1e22);color:var(--ink,#e4e7ea);border:1px solid var(--line,#383f46);border-radius:5px;padding:8px;margin:5px 0;color-scheme:dark}
#sceneImportType .rta-import-warn{color:#fcd34d}
#importedScenePanel option,#sceneImportType option{background:var(--field,#1a1e22);color:var(--ink,#e4e7ea)}
#sceneTransformBar{display:grid;grid-template-columns:repeat(4,1fr);gap:5px;margin:8px 0;position:relative}
#sceneTransformBar .st-btn{position:relative;display:inline-flex;align-items:center;justify-content:center;height:32px;padding:0;border-radius:6px;border:1px solid var(--line,#384654);background:var(--field,#141e28);color:var(--ink,#dce7f2);cursor:pointer;transition:background .12s,border-color .12s}
#sceneTransformBar .st-btn:hover{border-color:#6ca7d4;background:#1b2c3b}
#sceneTransformBar .st-btn[aria-pressed=true]{background:#2563eb;border-color:#60a5fa;color:#fff}
#sceneTransformBar .st-btn[data-st-mode="select"]::after{content:"";position:absolute;right:3px;bottom:3px;width:0;height:0;border-style:solid;border-width:0 0 6px 6px;border-color:transparent transparent rgba(255,255,255,.7) transparent;pointer-events:none}
.st-select-menu{position:fixed;z-index:9999;width:236px;padding:6px;border-radius:var(--r-md,12px);background:var(--panel,#111a2e);border:1px solid var(--line,#243049);box-shadow:var(--shadow,0 10px 30px -14px rgba(2,6,23,.9)),0 18px 40px -18px rgba(2,6,23,.95);color:var(--ink,#e2e8f0);font-size:12.5px;transform-origin:top left;animation:stSelIn var(--t-fast,150ms) var(--ease,ease-out)}
@keyframes stSelIn{from{opacity:0;transform:translateY(-3px) scale(.98)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.st-select-menu{animation:none}}
.st-select-menu[hidden]{display:none}
.st-select-head{padding:4px 8px 6px;font-size:10.5px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--faint,#8a96b2)}
.st-select-opt{display:grid;grid-template-columns:30px 1fr 14px;align-items:center;gap:10px;width:100%;padding:6px 8px;border:1px solid transparent;border-radius:var(--r-sm,8px);background:transparent;color:inherit;text-align:left;cursor:pointer;font:inherit;line-height:1.25;transition:background var(--t-fast,150ms),border-color var(--t-fast,150ms)}
.st-select-opt+.st-select-opt{margin-top:2px}
.st-select-opt:hover{background:var(--panel-2,#18223a)}
.st-select-opt:focus-visible{outline:2px solid var(--sel-line,#a5b4fc);outline-offset:1px}
.st-select-ico{display:grid;place-items:center;width:30px;height:30px;border-radius:7px;background:var(--field,#0c1427);border:1px solid var(--line,#243049);color:var(--ink,#e2e8f0)}
.st-select-ico svg{width:18px;height:18px}
.st-select-ico .sel-shape{stroke:var(--accent,#22d3ee)}
.st-select-txt b{display:block;font-weight:600;font-size:12.5px}
.st-select-txt small{display:block;margin-top:1px;font-size:11px;color:var(--muted,#94a3b8)}
.st-select-chk{width:14px;height:14px;color:var(--blue-ink,#a5b4fc);opacity:0}
.st-select-opt[aria-checked=true]{background:var(--sel-bg,rgba(129,140,248,.2));border-color:rgba(165,180,252,.35)}
.st-select-opt[aria-checked=true] .st-select-ico{background:var(--grad-btn,#2563eb);border-color:transparent;color:#fff}
.st-select-opt[aria-checked=true] .st-select-ico .sel-shape{stroke:#fff}
.st-select-opt[aria-checked=true] .st-select-chk{opacity:1}
.st-select-foot[hidden]{display:none}
.st-select-foot{display:flex;align-items:center;gap:6px;margin:6px 2px 0;padding:7px 6px 2px;border-top:1px solid var(--line,#243049);font-size:11px;color:var(--faint,#8a96b2)}
.st-select-foot kbd{display:inline-grid;place-items:center;min-width:18px;height:18px;padding:0 4px;border-radius:5px;border:1px solid var(--line,#243049);background:var(--field,#0c1427);color:var(--ink,#e2e8f0);font:600 10.5px/1 inherit}
#importedScenePlants .fol-card{display:flex;align-items:center;gap:5px;padding:5px 7px;margin:4px 0;border:1px solid var(--line,#334252);border-radius:6px;background:var(--field,#141e28);font-size:11.5px}
#importedScenePlants .fol-title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#importedScenePlants .fol-title small{display:block;font-size:10px;color:var(--faint,#93a8bc)}
#importedScenePlants .fol-mini{padding:3px 7px;font-size:11px;min-width:0;width:auto;flex:none;line-height:1.2}
#sceneImportType{background:var(--panel,#262b30);color:var(--ink,#e4e7ea);color-scheme:dark;border:1px solid var(--line,#383f46);border-radius:12px;padding:22px;width:480px;max-width:92vw}
#sceneImportType::backdrop{background:#0009}#sceneImportType h2{margin:0 0 12px;font-size:20px}#sceneImportType label:not(.rta-into-opt){display:block;margin-top:12px;font-weight:500}#sceneImportType label.rta-into-opt{display:flex;flex-direction:row;align-items:flex-start;gap:10px;margin:0}#sceneImportType p{color:var(--ink,#e4e7ea);line-height:1.5;overflow-wrap:anywhere}#sceneImportType .btn-row{justify-content:flex-end;margin-top:18px}
#sceneImportType .rta-import-grid{display:grid;grid-template-columns:1fr 140px;gap:10px;align-items:end}
#sceneImportType .rta-type-hierarchy{display:flex;flex-direction:column;gap:10px;margin-top:12px;padding:10px;border:1px solid var(--line,#383f46);border-radius:8px;background:rgba(255,255,255,.02)}
#sceneImportType .rta-type-cat-hdr{display:flex;align-items:center;justify-content:space-between;font-size:10.5px;font-weight:600;text-transform:uppercase;letter-spacing:.07em;color:var(--faint,#94a3b8);margin-bottom:5px}
#sceneImportType .rta-type-chips{display:flex;flex-wrap:wrap;gap:6px}
#sceneImportType .rta-type-chip-wrap{display:inline-flex;align-items:center;border:1px solid var(--line,#383f46);border-radius:6px;background:var(--field,#1a1e22);overflow:hidden}
#sceneImportType .rta-type-chip-wrap.is-active{border-color:#60a5fa;background:rgba(37,99,235,.22)}
#sceneImportType .rta-type-chip{border:0;background:transparent;color:var(--ink,#e4e7ea);padding:5px 9px;font-size:12px;cursor:pointer;display:inline-flex;align-items:center;gap:5px}
#sceneImportType .rta-type-chip:disabled{opacity:.4;cursor:not-allowed}
#sceneImportType .rta-type-badge{font-size:9.5px;padding:1px 4px;border-radius:3px;background:rgba(148,163,184,.2);color:var(--faint,#cbd5e1)}
#sceneImportType .rta-type-del{border:0;border-left:1px solid var(--line,#383f46);background:transparent;color:var(--faint,#94a3b8);padding:4px 7px;cursor:pointer;font-size:12px}
#sceneImportType .rta-type-del:hover{color:#fca5a5}
#sceneImportType .rta-customize-row{margin-top:6px}
#sceneImportType .rta-customize-btn{border:1px dashed var(--line,#475569);background:transparent;color:var(--blue-ink,#93c5fd);border-radius:6px;padding:4px 10px;font-size:11.5px;cursor:pointer}
#sceneImportType .rta-customize-panel{margin-top:8px;padding:10px;border:1px solid var(--line,#383f46);border-radius:7px;background:rgba(15,23,42,.55)}
#sceneImportType .rta-customize-panel[hidden]{display:none}
#sceneImportType .rta-group-rows{display:flex;flex-direction:column;gap:4px}
#sceneImportType .rta-group-row{display:flex;gap:5px;align-items:center}
#sceneImportType .rta-group-row input{flex:1;margin:0}
#sceneImportType .rta-group-minus,#sceneImportType .rta-group-plus{width:28px;height:28px;padding:0;border:1px solid var(--line,#383f46);border-radius:5px;background:var(--field,#1a1e22);color:var(--ink,#e4e7ea);cursor:pointer}
#sceneImportType .rta-customize-actions{display:flex;gap:8px;justify-content:flex-end;margin-top:10px}
#sceneImportType .rta-customize-msg{font-size:11.5px;margin:6px 0 0;min-height:16px}
#sceneImportType .rta-customize-msg[data-kind=ok]{color:#86efac}
#sceneImportType .rta-customize-msg[data-kind=err]{color:#fca5a5}
#importedSceneLayers details{border:1px solid var(--line);padding:8px;margin:8px 0;border-radius:6px}#importedSceneLayers summary{font-size:12px;cursor:pointer}#importedSceneLayers label{display:block;font-size:11px;margin:6px 0}#importedSceneLayers .scene-transform{display:grid;grid-template-columns:1fr 1fr;gap:5px}#importedSceneLayers .btn-row{flex-wrap:wrap}.scene-material-overrides{border-top:1px solid var(--line,#383f46);margin-top:8px;padding-top:7px}.scene-material-header{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:2px 0 6px}.scene-material-header label{display:flex;align-items:center;gap:6px;font-size:12px;margin:0;cursor:pointer}.scene-override-arrow{background:transparent;border:1px solid var(--line,#383f46);color:var(--ink,#e4e7ea);border-radius:4px;width:22px;height:22px;padding:0;line-height:20px;text-align:center;cursor:pointer;font-size:11px;flex-shrink:0}.scene-material-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:4px}.scene-material-grid[hidden]{display:none}.scene-material-row{display:flex;flex-direction:column;min-width:0;gap:4px;margin:0;padding:6px;border:1px solid var(--line,#383f46);border-radius:5px;background:rgba(255,255,255,.03)}.scene-material-row label{display:flex;align-items:center;gap:4px;margin:0;white-space:nowrap;font-size:11px}.scene-material-row .note{display:none}.scene-material-row input[type=number]{width:100%;min-width:0;box-sizing:border-box;background:var(--field,#1a1e22);color:var(--ink,#e4e7ea);border:1px solid var(--line,#383f46);border-radius:5px;padding:4px 6px;font-size:11px}.scene-material-row input:disabled{opacity:.45}
`;document.head.append(style);
 const deleteDialog=document.createElement('dialog');deleteDialog.id='deleteImportedSceneDialog';deleteDialog.className='rta-import rta-del';deleteDialog.setAttribute('aria-labelledby','rtaDelTitle');deleteDialog.setAttribute('aria-describedby','rtaDelWhat');
 deleteDialog.innerHTML='<h2 id="rtaDelTitle">Delete <span data-scene-name></span>?</h2><p class="rta-del-what" id="rtaDelWhat" data-scene-what></p>'
  +'<fieldset class="rta-into rta-del-choice"><legend>Its files</legend>'
  +'<label class="rta-into-opt"><input type="radio" name="rtaDelMode" data-keep-files checked><span><b>Keep for recovery</b><small>Undo brings it back. Cleanup removes the files after 7 days.</small></span></label>'
  +'<label class="rta-into-opt rta-del-forever"><input type="radio" name="rtaDelMode" data-delete-files><span><b>Delete forever</b><small>Scene, its own objects, imports and plan. No undo.</small></span></label></fieldset>'
  +'<div class="btn-row"><button type="button" class="btn secondary" data-cancel>Cancel</button><button type="button" class="btn rta-del-go" data-confirm>Delete scene</button></div>';
 const deleteSync=()=>{const forever=deleteDialog.querySelector('[data-delete-files]').checked;deleteDialog.classList.toggle('is-forever',forever);deleteDialog.querySelector('[data-confirm]').textContent=forever?'Delete forever':'Delete scene';};
 deleteDialog.addEventListener('change',deleteSync);
 document.body.append(deleteDialog);
 const $=id=>panel.querySelector('#'+id),status=text=>$('importedSceneStatus').textContent=text;let current=null,busy=false,selectedLayer=null,lastDeletedScene=null;
 let levelsPanel=null;
 const lock=value=>{busy=value;layerWindow.setBusy(value);levelsPanel?.setBusy(value);panel.querySelectorAll('button,input,select').forEach(n=>n.disabled=value);$('deleteImportedScene').disabled=value||!current||$('importedSceneChoice').value!==current.id;$('deleteImportedScene').title=current?'Delete open scene: '+current.name:'Open a scene first';};
 const dirtyLayers=new Set();let saveTimer=null,flushingPromise=null;
 // visibility saves still on their way: a layer save waits for them, as it sends the revision they move on
 const visSaves=new Set();
 async function flushLayerSaves(){
  clearTimeout(saveTimer);saveTimer=null;
  if(flushingPromise)await flushingPromise;
  if(!current?.id||!dirtyLayers.size)return;
  flushingPromise=(async()=>{
   try{
    while(dirtyLayers.size&&current?.id){
     if(visSaves.size)await Promise.allSettled([...visSaves]);
     if(!current?.id)break;
     const [lid]=dirtyLayers;dirtyLayers.delete(lid);
     const item=current.items?.find(i=>i.id===lid);
     if(!item)continue;
     const payload={
      revision:current.revision,
      name:item.name,
      role:item.role,
      object_group:item.object_group||defaultGroup(item.role),
      position:item.position,
      rotation_deg:item.rotation_deg,
      rotation_x_deg:Number(item.rotation_x_deg)||0,
      rotation_z_deg:Number(item.rotation_z_deg)||0,
      scale:item.scale,
      mirror_x:!!item.mirror_x,
      mirror_z:!!item.mirror_z,
      material_override:item.material_override
     };
     if(!window.rtaIsIsolated?.())payload.visible=item.visible;
     const sid=current.id,res=await post('/api/imported-scenes/'+sid+'/layers/'+lid,payload);
     if(current?.id===sid&&res?.revision)current.revision=Math.max(Number(current.revision)||0,res.revision);
    }
   }catch(e){status(e.message);onError(e.message);}
   finally{flushingPromise=null;}
  })();
  await flushingPromise;
  if(dirtyLayers.size)await flushLayerSaves();
 }
 function scheduleLayerSave(lid,immediate=false){
  dirtyLayers.add(lid);clearTimeout(saveTimer);saveTimer=null;
  if(immediate)flushLayerSaves();
  else saveTimer=setTimeout(()=>flushLayerSaves(),80);
 }
 function applySingleLayerEdit(layer,patch,{immediate=false}={}){
  if(!current||!layer)return;
  const keys=Object.keys(patch||{});
  const visibilityOnly=keys.length===1&&keys[0]==='visible';
  const basePose={position:[...(layer.position||[0,0,0])],rotation_deg:Number(layer.rotation_deg)||0,rotation_x_deg:Number(layer.rotation_x_deg)||0,rotation_z_deg:Number(layer.rotation_z_deg)||0,scale:Number(layer.scale)||1,mirror_x:!!layer.mirror_x,mirror_z:!!layer.mirror_z};
  const item=current.items?.find(i=>i.id===layer.id);
  if(item)Object.assign(item,structuredClone(patch));
  Object.assign(layer,structuredClone(patch));
  if(patch.name&&layer.object){layer.object.name=patch.name;if(layer.object.properties)layer.object.properties.name=patch.name;}
  window.applySceneLayerPatch?.(layer,basePose,{visibilityOnly});
  layerWindow.updateRow(layer.id,{name:layer.name,role:layer.role,object_group:layer.object_group,visible:layer.visible});
  if(patch.visible===false){
   layerWindow.deselect(layer.id);
   selectedLayer=layerWindow.selectedId();
   window.syncSceneTransformGizmo?.();
  }
  if(!(visibilityOnly&&window.rtaIsIsolated?.()))scheduleLayerSave(layer.id,immediate);
 }
 const run=async work=>{if(busy)return;lock(true);try{await flushLayerSaves();await work();}catch(e){status(e.message);onError(e.message);}finally{lock(false);}};
 const refreshList=async()=>{const d=await request('/api/imported-scenes');$('importedSceneChoice').replaceChildren(new Option('Choose a scene',''),...d.scenes.map(s=>new Option(s.name,s.id)));if(current)$('importedSceneChoice').value=current.id;};
 // the road's own objects (attach=road) are drawn on top of the generated road scene while it is shown
 const onRoad=doc=>doc?.attach==='road'&&road?.kind?.()==='road';
 const syncRestoreObjectBtn=doc=>{
  const btn=$('restoreImportedObject');if(!btn)return;
  const count=Number(doc?.deleted_count||0);
  btn.hidden=!doc?.id||count<=0;
  const last=(doc?.deleted_preview||[]).at(-1);
  btn.textContent=count>1?`Undo delete (${count})`:'Undo delete object';
  btn.title=last?`Restore “${last.name}” from session trash (Ctrl+Z)`:'Restore the last deleted object from session trash (Ctrl+Z)';
 };
 const show=async(doc,keep=true,customStatus=null)=>{
  setActiveProjectClientTypes(doc?.id||null,Array.isArray(doc?.client_types)?doc.client_types:[]);
  dirtyLayers.clear();clearTimeout(saveTimer);
  const prevId=current?.id||null;
  const sameScene=!!(prevId&&doc?.id===prevId);
  const preserveIso=sameScene&&!!window.rtaIsIsolated?.();
  let prevDecalVis=null;
  if(preserveIso){
   const prevLayerVis=new Map((current.layers||[]).map(l=>[l.id,l.visible!==false]));
   const prevFolVis=new Map((current.foliage||[]).map(g=>[g.id,g.visible!==false]));
   prevDecalVis=window.rtaDecalsAPI?.captureVisibility?.()||null;
   for(const arr of [doc.layers,doc.items]){
    if(!Array.isArray(arr))continue;
    for(const it of arr)if(prevLayerVis.has(it.id))it.visible=prevLayerVis.get(it.id);
   }
   for(const g of doc.foliage||[]){
    if(prevFolVis.has(g.id))g.visible=prevFolVis.get(g.id);
   }
  }else if(!sameScene){
   window.rtaClearIsolateState?.();
  }
  current=doc;$('importedSceneName').value=doc.name;syncRestoreObjectBtn(doc);renderLayers();
  if(onRoad(doc))await road.show(doc);else await openScene(doc,keep);
  if(preserveIso&&current?.id===doc.id){
   const lMap=new Map((current.layers||[]).map(l=>[l.id,l.visible!==false]));
   const fObjMap=new Map((current.foliage||[]).filter(g=>g.object_id).map(g=>[g.object_id,g.visible!==false]));
   const anyFolVis=(current.foliage||[]).some(g=>g.visible!==false);
   window.applySceneLayersVisibilityFast?.(lMap,fObjMap,{allFoliage:anyFolVis});
   if(prevDecalVis)window.rtaDecalsAPI?.restoreVisibility?.(prevDecalVis);
   layerWindow.refresh?.();
  }
  await refreshList();
  status(customStatus||(doc.layers.length+' imported objects · '+doc.layers.filter(l=>l.role==='building').length+' buildings. Floors are set when a building is imported.'));
 };
 const restoreDeletedObjects=async(entryIds=null)=>{
  if(!current?.id)return;
  const sid=current.id;
  await run(async()=>{
   const body=Array.isArray(entryIds)&&entryIds.length?{entry_ids:entryIds}:{};
   const doc=await post('/api/imported-scenes/'+sid+'/layers/restore',body);
   const rlist=Array.isArray(doc.restored_list)?doc.restored_list:(doc.restored?[doc.restored]:[]);
   const names=rlist.map(x=>x.name).filter(Boolean);
   const label=names.length===1?`Restored “${names[0]}” from session trash.`:`Restored ${names.length||1} object(s) from session trash.`;
   const hasFoliage=rlist.some(x=>x.kind==='scene_foliage');
   if(hasFoliage||!rlist.length){
    await show(doc,true,label);
    if(doc.restored?.id&&doc.restored?.kind!=='scene_foliage')select(doc.restored.id,false);
    return;
   }
   current=doc;$('importedSceneName').value=doc.name||'';syncRestoreObjectBtn(doc);
   const rIds=rlist.map(x=>x.id).filter(Boolean);
   for(const rid of rIds){
    const lyr=(doc.layers||[]).find(l=>l.id===rid);
    if(lyr)await window.applySceneLayerPatch?.(lyr,null);
   }
   renderLayers();
   if(rIds.length)selectIds(rIds);
   status(label);
  });
 };
 const deleteLayersByIds=async ids=>{
  if(!current?.id||!ids?.length)return;
  const sid=current.id;
  await run(async()=>{
   const names=ids.map(lid=>(current.layers||[]).find(l=>l.id===lid)?.name).filter(Boolean);
   const doc=await post('/api/imported-scenes/'+sid+'/layers/batch-delete',{ids});
   const trashIds=doc.trash_entry_ids||[];
   clearSelection();
   current=doc;$('importedSceneName').value=doc.name||'';syncRestoreObjectBtn(doc);
   window.removeSceneLayersLive?.(ids);
   renderLayers();
   const label=names.length===1?`Deleted “${names[0]}” (saved in session trash — press Ctrl+Z to undo).`:`Deleted ${ids.length} object(s) (saved in session trash — press Ctrl+Z to undo).`;
   status(label);
   if(trashIds.length){
    window.__rtaUndo?.push?.(()=>{if(current?.id===sid)restoreDeletedObjects(trashIds);},{tag:'session-trash',sceneId:sid});
   }
  });
 };
 const removeFoliageById=async(fid,name)=>{
  if(!current?.id)return;
  const sid=current.id;
  await run(async()=>{
   const doc=await post('/api/imported-scenes/'+sid+'/foliage/'+fid,{revision:current.revision,remove:true});
   const tid=doc.trash_entry_id;
   await show(doc,true,`Removed foliage “${name||fid}” (saved in session trash — press Ctrl+Z to undo).`);
   if(tid){
    window.__rtaUndo?.push?.(()=>{if(current?.id===sid)restoreDeletedObjects([tid]);},{tag:'session-trash',sceneId:sid});
   }
  });
 };
 $('restoreImportedObject').onclick=()=>{if(current?.id)restoreDeletedObjects();};
 window.addEventListener('rta-cleanup-done',()=>{
  if(current){current.deleted_count=0;current.deleted_preview=[];syncRestoreObjectBtn(current);}
 });
 const save=async items=>show(await post('/api/imported-scenes/'+current.id,{revision:current.revision,name:$('importedSceneName').value,items}),true);
 const newScene=async(name)=>{const doc=await post('/api/imported-scenes',{name:name||$('importedSceneName').value||'Imported scene'});await show(doc,false);return current;};
 // the scene that holds the objects on top of the generated road: the one there is, or a new one
 const roadScene=async()=>{let doc=road?.doc?.();if(!doc){const d=await request('/api/imported-scenes'),hit=(d.scenes||[]).filter(x=>x.attach==='road').at(-1);doc=hit?await request('/api/imported-scenes/'+hit.id):await post('/api/imported-scenes',{name:'Road objects',attach:'road'});}current=doc;$('importedSceneName').value=doc.name;syncRestoreObjectBtn(doc);renderLayers();await refreshList();return doc;};
 function renderFoliageInspector(g,list){
  const curGroup=g.object_group||defaultGroup('foliage');
  const card=document.createElement('details');card.open=true;card.dataset.layer='foliage:'+g.id;
  const summary=document.createElement('summary');summary.textContent=`${g.name} · Foliage · ${groupLabel('foliage',curGroup)} · ${(g.count||0).toLocaleString('en-US')} copies`;card.append(summary);

  const nameWrap=document.createElement('label'),nameInput=document.createElement('input');
  nameWrap.textContent='Object name';nameInput.type='text';nameInput.className='scene-field';nameInput.value=g.name||'';
  nameWrap.append(nameInput);card.append(nameWrap);

  const visWrap=document.createElement('label'),visInput=document.createElement('input');
  visInput.type='checkbox';visInput.checked=g.visible!==false;
  visWrap.append(visInput,document.createTextNode(' Visible / included in export'));card.append(visWrap);

  const grid=document.createElement('div');grid.className='scene-transform';
  const countWrap=document.createElement('label'),countOut=document.createElement('input');
  countWrap.textContent='Copies in scene';countOut.type='text';countOut.className='scene-field';countOut.readOnly=true;countOut.value=(g.count||0).toLocaleString('en-US');
  countWrap.append(countOut);grid.append(countWrap);

  const grpWrap=document.createElement('label'),grpSel=document.createElement('select');
  grpWrap.textContent='Object group';grpSel.className='scene-field';grpSel.setAttribute('aria-label','Foliage object group');
  grpSel.append(...groupOptions('foliage'));grpSel.value=curGroup;
  grpWrap.append(grpSel);grid.append(grpWrap);
  card.append(grid);

  const saveFoliage=patch=>run(async()=>{
   const next=await post('/api/imported-scenes/'+current.id+'/foliage/'+g.id,{revision:current.revision,...patch});
   await show(next,true);
  });
  nameInput.addEventListener('change',()=>{const n=nameInput.value.trim();if(n&&n!==g.name)saveFoliage({name:n});});
  visInput.addEventListener('change',()=>saveFoliage({visible:visInput.checked}));
  grpSel.addEventListener('change',()=>saveFoliage({object_group:grpSel.value}));

  // Override object materials (Specular / Roughness / Metalness) for foliage
  const savedOverride=g.material_override||{};
  const overrideBox=document.createElement('div');overrideBox.className='scene-material-overrides';
  const overrideHeader=document.createElement('div');overrideHeader.className='scene-material-header';
  const masterLabel=document.createElement('label'),master=document.createElement('input');master.type='checkbox';master.checked=!!savedOverride.enabled;masterLabel.append(master,document.createTextNode('Override object materials'));
  const arrow=document.createElement('button');arrow.type='button';arrow.className='scene-override-arrow';arrow.setAttribute('aria-label','Toggle material override options');
  let overridesOpen=!!savedOverride.enabled;
  const overrideGrid=document.createElement('div');overrideGrid.className='scene-material-grid';
  const syncOverrideFold=()=>{overrideGrid.hidden=!overridesOpen;arrow.textContent=overridesOpen?'▾':'▸';arrow.setAttribute('aria-expanded',String(overridesOpen));};
  arrow.onclick=()=>{overridesOpen=!overridesOpen;syncOverrideFold();};
  overrideHeader.append(masterLabel,arrow);overrideBox.append(overrideHeader,overrideGrid);
  const materialFields={};
  for(const [key,title,initial] of [['specular','Specular',.5],['roughness','Roughness',.5],['metalness','Metalness',0]]){
   const saved=savedOverride[key]||{},row=document.createElement('div');row.className='scene-material-row';
   const nameLabel=document.createElement('label'),check=document.createElement('input');check.type='checkbox';check.checked=!!saved.enabled;nameLabel.append(check,document.createTextNode(title));
   const range=document.createElement('span');range.className='note';range.textContent='0–1';
   const value=document.createElement('input');value.type='number';value.min='0';value.max='1';value.step='.01';value.value=Number.isFinite(Number(saved.value))?saved.value:initial;value.setAttribute('aria-label',title+' override value');
   row.append(nameLabel,range,value);overrideGrid.append(row);materialFields[key]={check,value,initial};
  }
  const buildOverridePayload=()=>{
   const readVal=({value,initial},fallback)=>{const raw=value.value.trim();if(!raw.length)return null;const n=Number(raw);return Number.isFinite(n)&&n>=0&&n<=1?n:fallback??initial;};
   const prev=g.material_override||{};
   const specVal=readVal(materialFields.specular,prev.specular?.value);
   const roughVal=readVal(materialFields.roughness,prev.roughness?.value);
   const metalVal=readVal(materialFields.metalness,prev.metalness?.value);
   if(specVal===null||roughVal===null||metalVal===null)return null;
   return {
    enabled:master.checked,
    specular:{enabled:materialFields.specular.check.checked,value:specVal},
    roughness:{enabled:materialFields.roughness.check.checked,value:roughVal},
    metalness:{enabled:materialFields.metalness.check.checked,value:metalVal}
   };
  };
  let folOvTimer=null;
  const syncOverrideControls=()=>{for(const control of Object.values(materialFields)){control.check.disabled=!master.checked;control.value.disabled=!master.checked||!control.check.checked;}};
  const emitOverride=immediate=>{
   const ov=buildOverridePayload();if(!ov)return;
   g.material_override=ov;
   window.applyFoliageMaterialOverride?.(g.object_id,ov);
   clearTimeout(folOvTimer);
   const persist=async()=>{
    try{
     const next=await post('/api/imported-scenes/'+current.id+'/foliage/'+g.id,{revision:current.revision,material_override:ov});
     if(current&&next?.revision)current.revision=next.revision;
    }catch(e){status(e.message);}
   };
   if(immediate)persist();else folOvTimer=setTimeout(persist,180);
  };
  master.addEventListener('change',()=>{if(master.checked)overridesOpen=true;syncOverrideFold();syncOverrideControls();emitOverride(true);});
  for(const control of Object.values(materialFields)){
   control.check.addEventListener('change',()=>{syncOverrideControls();emitOverride(true);});
   control.value.addEventListener('input',()=>emitOverride(false));
  }
  syncOverrideFold();syncOverrideControls();card.append(overrideBox);

  const buttons=document.createElement('div');buttons.className='btn-row';
  const btn=(text,action)=>{const b=document.createElement('button');b.className='btn secondary';b.textContent=text;b.onclick=()=>{if(!busy)action();};buttons.append(b);return b;};
  btn('Object editor…',async()=>{
   let obj={id:g.object_id,name:g.name};
   try{const fetched=await request('/api/objects/'+g.object_id);if(fetched&&fetched.id)obj=fetched;}catch{}
   openObjectEditor(obj,{
    onChange:async()=>{window.dispatchEvent(new CustomEvent('plants-changed',{detail:{object:g.object_id}}));},
    onSaved:async ids=>{window.dispatchEvent(new CustomEvent('plants-changed',{detail:{object:g.object_id}}));status('Saved '+ids.length+' packaged material(s) for '+g.name+'.');}
   });
  });
  btn('Optimise (LOD)…',async()=>{
   const entries=await plantEntries();const plant=entries.get(g.id);
   optimise({id:g.object_id,name:g.name,content_revision:plant?.content_revision,lod:plant?.lod,height_m:plant?.height_m},`${(g.count||0).toLocaleString('en-US')} copies in the scene`);
  });
  btn('Remove foliage',()=>removeFoliageById(g.id,g.name));
  card.append(buttons);list.append(card);
 }
 const layerWindow=createSceneLayerWindow({
  onSelect:(id,shift=false)=>{layerWindow.select(id,{shift});selectedLayer=layerWindow.selectedId();window.syncSceneTransformGizmo?.();},
  onDeselect:(id)=>{layerWindow.deselect(id);selectedLayer=layerWindow.selectedId();window.syncSceneTransformGizmo?.();},
  onFrame:id=>{
   if(id==='__terrain_active__'||(Array.isArray(id)&&id.length===1&&id[0]==='__terrain_active__')){
    window.view3dControl?.terrain?.frame?.();
    return;
   }
   frameLayer(id);
  },
  onVisibility:async(id,visible)=>{
   if(id==='__terrain_active__'){
    window.view3dControl?.terrain?.setVisible?.(!!visible);
    const chk=document.getElementById('trShow3d');if(chk)chk.checked=!!visible;
    renderLayers();
    return;
   }
   await setVisibilityFast([id],visible,[]);
  },
  onFoliageVisibility:async(gid,visible)=>{await setVisibilityFast([],visible,[gid]);},
  onFoliageOptimize:async g=>{const entries=await plantEntries();const plant=entries.get(g.id);optimise({id:g.object_id,name:g.name,content_revision:plant?.content_revision,lod:plant?.lod,height_m:plant?.height_m},`${(g.count||0).toLocaleString('en-US')} copies in the scene`);},
  onConvertDynamic:layer=>{
   if(!layer||!window.openDynamicMaterialStudio)return;
   window.openDynamicMaterialStudio({
    layerId:layer.id,
    objectId:layer.object?.id||layer.object_id,
    name:layer.name,
    object:layer.object,
    dynamicConfig:layer.object?.properties?.dynamic_creation||null,
   },{
    onApplied:async dynCfg=>{
     layer.object=layer.object||{id:layer.object_id,name:layer.name,properties:{}};
     layer.object.properties={...(layer.object.properties||{}),dynamic_creation:dynCfg};
     layerWindow.setLayers(current?.layers||[]);
     layerWindow.select(layer.id);
     status(`Converted "${layer.name}" to Dynamic Creation Object (1 Material · 1 Modular Texture · ${dynCfg.uvNodes.length} UV Nodes).`);
    }
   });
  },
  onSelectionChange:ids=>window.highlightSceneLayers?.(ids),
  renderInspector:renderLayerInspector,
  renderFoliageInspector,
  renderMultiInspector
 });
 levelsPanel=createProjectLevelsPanel({
  insertAfter:panel,request,getScene:()=>current,getSkies,
  onDocUpdated:async doc=>{
   dirtyLayers.clear();clearTimeout(saveTimer);
   window.rtaClearIsolateState?.();
   current=doc;selectedLayer=null;
   layerWindow.clearSelection();
   renderLayers();
   window.applyActiveProjectLevel?.(doc);
  },
  onLevelRules,
  onStatus:status
 });
 $('openSceneLayers').onclick=()=>{
  renderLayers();
  layerWindow.open();
  if(!makeTerrainLayer()) window.rtaTerrain?.refresh?.()?.then?.(()=>renderLayers());
 };
 // the Interior window (ui/interior-editor.js): what the interior objects do in the unit walk
 const openInterior=(options)=>{if(!current){status('Open a scene first.');return;}import('./interior-editor.js').then(m=>m.openInteriorEditor(options)).catch(e=>status('The Interior window could not open: '+e.message));};
 $('openSceneInterior').onclick=()=>openInterior();
 transformSettings.subscribe(()=>{layerWindow.refresh?.();});
 const layerCenter=l=>window.getSceneLayerVisualCenter?.(l.id)||[...(l.position||[0,0,0])];
 const groupCenter=list=>{
  let cx=0,cy=0,cz=0;
  for(const l of list){const c=layerCenter(l);cx+=c[0];cy+=c[1];cz+=c[2];}
  const n=Math.max(1,list.length);
  return [cx/n,cy/n,cz/n];
 };
 let characterLayerActivated=false;
 const makeCharacterLayer=(doc=current)=>{
  const cfg=normalizeCharacterConfig(doc?.character);
  const ws=doc?.walk_start||{position:[0,0,0],yaw_deg:0};
  return {
   id:'__character_indicator__',
   name:cfg.name||'Character',
   role:'character',
   object_group:'character',
   visible:cfg.visibleInScene!==false,
   position:[...(ws.position||[0,0,0])],
   rotation_x_deg:0,
   rotation_deg:Number(ws.yaw_deg)||0,
   rotation_z_deg:0,
   scale:cfg.scale||1,
   is_character_indicator:true,
   character:cfg,
  };
 };
 const saveCharacterConfig=async nextCfg=>{
  const clean=normalizeCharacterConfig(nextCfg);
  if(current){
   current.character=clean;
   window.__rtaWalkSim?.setCharacterConfig?.(clean);
   if(current.id){
    try{
     const res=await post('/api/imported-scenes/'+encodeURIComponent(current.id)+'/character',{revision:current.revision,character:clean});
     if(res?.revision!==undefined)current.revision=res.revision;
     if(res?.character)current.character=normalizeCharacterConfig(res.character);
    }catch(e){status('Saved character locally (server sync failed: '+e.message+')');}
   }
  }else{
   window.__rtaWalkSim?.setCharacterConfig?.(clean);
  }
  characterLayerActivated=true;
  renderLayers();
 };
 const openCharacterStudio=(tab='character')=>{
  const initCfg=current?.character||window.__rtaWalkSim?.getCharacterConfig?.()||defaultCharacterConfig();
  return openCharacterEditor({
   initialConfig:initCfg,
   initialTab:tab,
   onChange:cfg=>window.__rtaWalkSim?.setCharacterConfig?.(cfg),
   onSave:async cfg=>{await saveCharacterConfig(cfg);status('Saved character & animations ('+cfg.animations.length+' clip(s), '+cfg.animationTypes.length+' type(s)).');}
  });
 };
 const makeTerrainLayer=()=>{
  const st=window.view3dControl?.terrain?.getState?.();
  const info=window.rtaTerrain?.getActive?.()||null;
  if((!st||!st.active)&&!info)return null;
  const eff=st||{active:true,visible:true,scale:1,offsetX:0,offsetZ:0,reliefM:info?.stats?.reliefM||0,widthM:info?.widthM||0,depthM:info?.depthM||0,cols:info?.gridSize?.[0]||0,rows:info?.gridSize?.[1]||0,cliffPct:info?.stats?.cliffPct||0,minHeightM:info?.minHeightM||0};
  const relief=Math.round(Number(eff.reliefM ?? info?.stats?.reliefM) || 0);
  const label=info?.sourceLabel?`${info.sourceLabel} (Δ ${relief} m)`:`Generated Terrain (Δ ${relief} m)`;
  return {
   id:'__terrain_active__',
   name:label,
   role:'terrain',
   object_group:'generated_terrain',
   visible:eff.visible!==false,
   position:[Number(eff.offsetX)||0,0,Number(eff.offsetZ)||0],
   rotation_x_deg:0,
   rotation_deg:0,
   rotation_z_deg:0,
   scale:Number(eff.scale)||1,
   is_terrain_layer:true,
   terrainState:eff,
   terrainInfo:info,
  };
 };
 function renderLayers(){
  renderPlants();levelsPanel?.render();
  const baseLayers=current?.layers||[];
  const hasChar=!!(characterLayerActivated||(current?.character&&Object.keys(current.character).length));
  const terrainLayer=makeTerrainLayer();
  const layers=[...baseLayers];
  if(terrainLayer)layers.push(terrainLayer);
  if(hasChar)layers.push(makeCharacterLayer(current));
  if(!layers.some(layer=>layer.id===selectedLayer))selectedLayer=null;
  layerWindow.setFoliage(current?.foliage||[]);
  layerWindow.setLayers(layers);
  const folCount=(current?.foliage||[]).length;
  $('importedSceneLayerCount').textContent=baseLayers.length+' objects'+(folCount?' · '+folCount+' foliage':'')+(terrainLayer?' · 1 terrain':'')+' · use Scene layers to select, hide or edit.';
 }
 const removeActiveTerrain=async()=>{
  try{await fetch('/api/terrain/active',{method:'DELETE'});}catch(_){}
  window.view3dControl?.terrain?.clear?.();
  await window.rtaTerrain?.refresh?.();
  window.dispatchEvent(new CustomEvent('rta:terrain-updated',{detail:null}));
  renderLayers();
  status('Removed active terrain from 3D scene.');
 };
 window.addEventListener('rta:terrain-3d-changed',()=>renderLayers());
 window.addEventListener('rta:terrain-updated',()=>setTimeout(()=>renderLayers(),150));
 window.addEventListener('view3d',()=>setTimeout(()=>renderLayers(),250));
 function renderMultiInspector(layers,list){
  const card=document.createElement('details');card.open=true;
  const summary=document.createElement('summary');summary.textContent=`${layers.length} objects selected (Shift+click to toggle)`;card.append(summary);
  const names=document.createElement('p');names.className='note';names.style.margin='6px 0';
  const preview=layers.slice(0,6).map(l=>l.name).join(', ');
  names.textContent=layers.length>6?`${preview} (+${layers.length-6} more)`:preview;
  card.append(names);

  const visibleWrap=document.createElement('label'),visible=document.createElement('input');visible.type='checkbox';
  const allVis=layers.every(l=>l.visible),someVis=layers.some(l=>l.visible);
  visible.checked=allVis;visible.indeterminate=someVis&&!allVis;
  visibleWrap.append(visible,document.createTextNode(' Visible / included in export (all selected)'));card.append(visibleWrap);
  visible.addEventListener('change',()=>{
   for(const l of layers)applySingleLayerEdit(l,{visible:visible.checked},{immediate:true});
  });

  const xfSlot=document.createElement('div');xfSlot.style.margin='6px 0';
  xfSlot.append(createTransformModeWidget({compact:true}));
  card.append(xfSlot);

  const transforms=document.createElement('div');transforms.className='scene-transform';
  const isLocal=transformSettings.space==='local';
  const makeOffset=(labelText,initial,onDelta)=>{
   const wrap=document.createElement('label'),input=document.createElement('input');
   wrap.textContent=labelText;input.type='number';input.step='any';input.className='scene-field';input.value=initial;
   let prev=Number(initial);
   input.addEventListener('input',()=>{
    const raw=input.value.trim();if(!raw.length||raw==='-'||raw==='.'||raw==='-.')return;
    const next=Number(raw);if(!Number.isFinite(next))return;
    const delta=next-prev;if(!delta)return;prev=next;onDelta(delta,next,prev-delta);
   });
   wrap.append(input);transforms.append(wrap);return input;
  };
  const applyMoveDelta=(dx,dy,dz)=>{
   const space=transformSettings.space,pivot=transformSettings.pivot;
   const primaryYaw=THREE.MathUtils.degToRad(Number(layers[0]?.rotation_deg)||0);
   for(const l of layers){
    let wx=dx,wz=dz;
    if(space==='local'){
     const yaw=pivot==='individual'?THREE.MathUtils.degToRad(Number(l.rotation_deg)||0):primaryYaw;
     [wx,wz]=localToWorldXZ(dx,dz,yaw);
    }
    applySingleLayerEdit(l,{position:[l.position[0]+wx,l.position[1]+dy,l.position[2]+wz]},{immediate:false});
   }
  };
  const layerQuat=l=>new THREE.Quaternion().setFromEuler(new THREE.Euler(THREE.MathUtils.degToRad(Number(l.rotation_x_deg)||0),THREE.MathUtils.degToRad(Number(l.rotation_deg)||0),THREE.MathUtils.degToRad(Number(l.rotation_z_deg)||0),'YXZ'));
  const applyRotateDelta=(axis,d)=>{
   const dRad=THREE.MathUtils.degToRad(d);
   const axisVec=axis==='x'?new THREE.Vector3(1,0,0):axis==='z'?new THREE.Vector3(0,0,1):new THREE.Vector3(0,1,0);
   const dq=new THREE.Quaternion().setFromAxisAngle(axisVec,dRad);
   const useGroup=transformSettings.pivot==='group';
   const loc=transformSettings.space==='local';
   const gc=useGroup?groupCenter(layers):null;
   const eOut=new THREE.Euler(0,0,0,'YXZ');
   for(const l of layers){
    const c=useGroup?gc:layerCenter(l);
    const q0=layerQuat(l);
    let q1,dqOrbit;
    if(useGroup){
     q1=dq.clone().multiply(q0).normalize();
     dqOrbit=dq;
    }else{
     q1=(loc?q0.clone().multiply(dq):dq.clone().multiply(q0)).normalize();
     dqOrbit=q1.clone().multiply(q0.clone().invert()).normalize();
    }
    const p=new THREE.Vector3(l.position[0]-c[0],l.position[1]-c[1],l.position[2]-c[2]).applyQuaternion(dqOrbit);
    eOut.setFromQuaternion(q1,'YXZ');
    applySingleLayerEdit(l,{
     position:[c[0]+p.x,c[1]+p.y,c[2]+p.z],
     rotation_x_deg:Number(THREE.MathUtils.radToDeg(eOut.x).toFixed(2)),
     rotation_deg:Number(THREE.MathUtils.radToDeg(eOut.y).toFixed(2)),
     rotation_z_deg:Number(THREE.MathUtils.radToDeg(eOut.z).toFixed(2)),
    },{immediate:false});
   }
  };
  makeOffset(isLocal?'Local ΔX (m)':'Move ΔX (m)','0',d=>applyMoveDelta(d,0,0));
  makeOffset(isLocal?'Local ΔY (m)':'Move ΔY (m)','0',d=>applyMoveDelta(0,d,0));
  makeOffset(isLocal?'Local ΔZ (m)':'Move ΔZ (m)','0',d=>applyMoveDelta(0,0,d));
  makeOffset('Rot X Δ (°)','0',d=>applyRotateDelta('x',d));
  makeOffset('Rot Y Δ (°)','0',d=>applyRotateDelta('y',d));
  makeOffset('Rot Z Δ (°)','0',d=>applyRotateDelta('z',d));
  makeOffset('Scale ×','1',(_,next,oldVal)=>{
   if(next<=0.0001||oldVal<=0.0001)return;
   const ratio=next/oldVal;
   const useGroup=transformSettings.pivot==='group';
   const gc=useGroup?groupCenter(layers):null;
   for(const l of layers){
    const c=useGroup?gc:layerCenter(l);
    const nextScale=Math.max(0.0001,Math.min(10000,(Number(l.scale)||1)*ratio));
    const effRatio=nextScale/(Number(l.scale)||1);
    const nx=c[0]+(l.position[0]-c[0])*effRatio,ny=c[1]+(l.position[1]-c[1])*effRatio,nz=c[2]+(l.position[2]-c[2])*effRatio;
    applySingleLayerEdit(l,{position:[nx,ny,nz],scale:nextScale},{immediate:false});
   }
  });
  const uniqueRoles=[...new Set(layers.map(l=>l.role==='street'?'layout':l.role))];
  if(uniqueRoles.length===1){
   const r=uniqueRoles[0],gWrap=document.createElement('label'),gSel=document.createElement('select');
   gWrap.textContent='Object group (all selected)';gSel.className='scene-field';
   const curGroups=[...new Set(layers.map(l=>l.object_group||defaultGroup(r)))];
   if(curGroups.length>1)gSel.append(new Option('— Mixed groups —',''));
   gSel.append(...groupOptions(r));
   gSel.value=curGroups.length===1?curGroups[0]:'';
   gSel.addEventListener('change',()=>{
    if(!gSel.value)return;
    for(const l of layers)applySingleLayerEdit(l,{object_group:gSel.value},{immediate:true});
   });
   gWrap.append(gSel);transforms.append(gWrap);
  }
  card.append(transforms);

  const buttons=document.createElement('div');buttons.className='btn-row';
  const button=(text,action)=>{const b=document.createElement('button');b.className='btn secondary';b.textContent=text;b.onclick=()=>{if(!busy)action();};buttons.append(b);return b;};
  button('Frame selected',()=>frameLayer(layers.map(l=>l.id)));
  button('Clear selection',()=>layerWindow.clearSelection());
  const shared=uniqueCandidates(layers.map(l=>l.id));
  if(shared.length){const b=button(`Make unique (${shared.length})`,()=>makeSelectedUnique());b.title='Give these objects their own geometry and materials: editing them no longer changes the objects they were copied from';}
  button(`Delete selected (${layers.length})`,()=>deleteLayersByIds(layers.map(l=>l.id)));
  card.append(buttons);list.append(card);
 }
 function renderLayerInspector(layer,list){
  if(layer.is_terrain_layer){
   const st=window.view3dControl?.terrain?.getState?.()||layer.terrainState||{};
   const card=document.createElement('details');card.open=true;card.dataset.layer=layer.id;
   const summary=document.createElement('summary');summary.textContent=`${layer.name} · Terrain`;card.append(summary);
   const info=document.createElement('p');info.className='note';info.style.margin='6px 0';
   info.textContent=`Footprint: ${Math.round(st.widthM||0)} × ${Math.round(st.depthM||0)} m · Grid ${st.cols||0}×${st.rows||0} · Relief Δ ${Math.round(st.reliefM||0)} m · Cliffs ${st.cliffPct||0}%`+(st.minHeightM?` · Min height ${st.minHeightM} m`:'');
   card.append(info);
   const visWrap=document.createElement('label'),vis=document.createElement('input');vis.type='checkbox';vis.checked=st.visible!==false;
   vis.onchange=()=>{
    window.view3dControl?.terrain?.setVisible?.(vis.checked);
    const chk=document.getElementById('trShow3d');if(chk)chk.checked=vis.checked;
    renderLayers();
   };
   visWrap.append(vis,document.createTextNode(' Show 3D terrain mesh'));card.append(visWrap);
   const scWrap=document.createElement('label');scWrap.style.cssText='display:flex;align-items:center;gap:8px;margin:6px 0;font-size:12px';
   const scVal=document.createElement('b');scVal.textContent=`${Number(st.scale||1).toFixed(1)}×`;
   const scInp=document.createElement('input');scInp.type='range';scInp.min='0.2';scInp.max='3.0';scInp.step='0.1';scInp.value=String(st.scale||1);scInp.style.flex='1';
   scInp.oninput=()=>{
    const v=Number(scInp.value)||1;
    scVal.textContent=`${v.toFixed(1)}×`;
    window.view3dControl?.terrain?.setScale?.(v);
    const sInp=document.getElementById('trScale'),sLbl=document.getElementById('trScaleVal');
    if(sInp)sInp.value=String(v);if(sLbl)sLbl.textContent=`${v.toFixed(1)}×`;
   };
   scWrap.append(document.createTextNode('Height scale'),scInp,scVal);card.append(scWrap);
   const btns=document.createElement('div');btns.className='btn-row';
   const mk=(lbl,fn,prim=false)=>{const b=document.createElement('button');b.className=prim?'btn primary':'btn secondary';b.textContent=lbl;b.onclick=fn;btns.append(b);return b;};
   mk('Frame terrain',()=>window.view3dControl?.terrain?.frame?.(),true);
   mk(st.snapped?'Restore Flat Y':'Drape Roads & Snap',()=>{
    const next=!st.snapped;
    window.view3dControl?.terrain?.snapObjects?.(next);
    const sb=document.getElementById('trSnapObjs');
    if(sb){sb.setAttribute('aria-pressed',String(next));sb.textContent=next?'Restore Flat Y':'Drape Roads & Snap';}
    renderLayers();
   });
   mk('Remove terrain',()=>removeActiveTerrain());
   card.append(btns);list.append(card);return;
  }
  if(layer.is_character_indicator){
   const cfg=normalizeCharacterConfig(current?.character||layer.character);
   const card=document.createElement('details');card.open=true;card.dataset.layer=layer.id;
   const summary=document.createElement('summary');summary.textContent=`${cfg.name||'Character'} · Character · ${cfg.animations.length} anim(s)`;card.append(summary);
   const info=document.createElement('p');info.className='note';info.style.margin='6px 0';
   info.textContent=`Height: ${cfg.height.toFixed(2)} m · Walk ${cfg.walkSpeed.toFixed(1)} m/s · Run ${cfg.runSpeed.toFixed(1)} m/s · ${cfg.animationTypes.length} key-mapped types`;
   card.append(info);
   const visWrap=document.createElement('label'),vis=document.createElement('input');vis.type='checkbox';vis.checked=cfg.visibleInScene!==false;
   vis.onchange=()=>{saveCharacterConfig({...cfg,visibleInScene:vis.checked});};
   visWrap.append(vis,document.createTextNode(' Show 3D character on indicator'));card.append(visWrap);
   const btns=document.createElement('div');btns.className='btn-row';
   const mk=(lbl,fn,prim=false)=>{const b=document.createElement('button');b.className=prim?'btn primary':'btn secondary';b.textContent=lbl;b.onclick=fn;btns.append(b);return b;};
   mk('Character Editor…',()=>openCharacterStudio('character'),true);
   mk('Animation Editor…',()=>openCharacterStudio('animation'),true);
   mk('Frame Indicator',()=>{window.__rtaWalkSim?.focus?.();});
   card.append(btns);list.append(card);
   return;
  }
  const curRole=layer.role==='street'?'layout':layer.role;
  const curGroup=layer.object_group||defaultGroup(curRole);
  const card=document.createElement('details');card.open=true;card.dataset.layer=layer.id;const summary=document.createElement('summary');summary.textContent=layer.name+' · '+(roleNames[curRole]||curRole)+(curGroup?' · '+groupLabel(curRole,curGroup):'');card.append(summary);
  const field=(label,value,type='text')=>{const wrap=document.createElement('label'),input=document.createElement('input');wrap.textContent=label;input.type=type;input.className='scene-field';if(type==='number')input.step='any';input.value=value;wrap.append(input);card.append(wrap);return input;};
  const name=field('Object name',layer.name);
  const visibleWrap=document.createElement('label'),visible=document.createElement('input');visible.type='checkbox';visible.dataset.layerVisible='true';visible.checked=layer.visible;visibleWrap.append(visible,document.createTextNode(' Visible / included in export'));card.append(visibleWrap);
  const xfSlot=document.createElement('div');xfSlot.style.margin='6px 0';
  xfSlot.append(createTransformModeWidget({compact:true}));
  card.append(xfSlot);
  const isLocal=transformSettings.space==='local';
  const transforms=document.createElement('div');transforms.className='scene-transform';
  const fieldSpecs=isLocal
   ?[['Local ΔX (m)',0],['Local ΔY (m)',0],['Local ΔZ (m)',0],['Rot X (°)',Number(layer.rotation_x_deg)||0],['Rot Y (°)',Number(layer.rotation_deg)||0],['Rot Z (°)',Number(layer.rotation_z_deg)||0],['Scale',layer.scale]]
   :[['X (m)',layer.position[0]],['Y (m)',layer.position[1]],['Z (m)',layer.position[2]],['Rot X (°)',Number(layer.rotation_x_deg)||0],['Rot Y (°)',Number(layer.rotation_deg)||0],['Rot Z (°)',Number(layer.rotation_z_deg)||0],['Scale',layer.scale]];
  const fields=fieldSpecs.map(([label,val])=>{
   const input=field(label,val,'number');transforms.append(input.parentElement);return input;
  });
  const gLabel=document.createElement('label'),objGroup=document.createElement('select');
  gLabel.textContent='Object group';objGroup.className='scene-field';objGroup.setAttribute('aria-label','Object group');
  objGroup.append(...groupOptions(curRole));objGroup.value=curGroup;
  gLabel.append(objGroup);transforms.append(gLabel);
  card.append(transforms);
  // These controls belong to the selected Scene Layer object, not the shared source material.
  const savedOverride=layer.material_override||{};
  const overrideBox=document.createElement('div');overrideBox.className='scene-material-overrides';
  const overrideHeader=document.createElement('div');overrideHeader.className='scene-material-header';
  const masterLabel=document.createElement('label'),master=document.createElement('input');master.type='checkbox';master.checked=!!savedOverride.enabled;masterLabel.append(master,document.createTextNode('Override object materials'));
  const arrow=document.createElement('button');arrow.type='button';arrow.className='scene-override-arrow';arrow.setAttribute('aria-label','Toggle material override options');
  let overridesOpen=!!savedOverride.enabled;
  const overrideGrid=document.createElement('div');overrideGrid.className='scene-material-grid';
  const syncOverrideFold=()=>{overrideGrid.hidden=!overridesOpen;arrow.textContent=overridesOpen?'▾':'▸';arrow.setAttribute('aria-expanded',String(overridesOpen));};
  arrow.onclick=()=>{overridesOpen=!overridesOpen;syncOverrideFold();};
  overrideHeader.append(masterLabel,arrow);overrideBox.append(overrideHeader,overrideGrid);
  const materialFields={};
  for(const [key,title,initial] of [['specular','Specular',.5],['roughness','Roughness',.5],['metalness','Metalness',0]]){
   const saved=savedOverride[key]||{},row=document.createElement('div');row.className='scene-material-row';
   const nameLabel=document.createElement('label'),check=document.createElement('input');check.type='checkbox';check.checked=!!saved.enabled;nameLabel.append(check,document.createTextNode(title));
   const range=document.createElement('span');range.className='note';range.textContent='0–1';
   const value=document.createElement('input');value.type='number';value.min='0';value.max='1';value.step='.01';value.value=Number.isFinite(Number(saved.value))?saved.value:initial;value.setAttribute('aria-label',title+' override value');
   row.append(nameLabel,range,value);overrideGrid.append(row);materialFields[key]={check,value,initial};
  }
  const buildOverridePayload=()=>{
   const readVal=({value,initial},fallback)=>{const raw=value.value.trim();if(!raw.length)return null;const n=Number(raw);return Number.isFinite(n)&&n>=0&&n<=1?n:fallback??initial;};
   const prev=layer.material_override||{};
   const specVal=readVal(materialFields.specular,prev.specular?.value);
   const roughVal=readVal(materialFields.roughness,prev.roughness?.value);
   const metalVal=readVal(materialFields.metalness,prev.metalness?.value);
   if(specVal===null||roughVal===null||metalVal===null)return null;
   return {
    enabled:master.checked,
    specular:{enabled:materialFields.specular.check.checked,value:specVal},
    roughness:{enabled:materialFields.roughness.check.checked,value:roughVal},
    metalness:{enabled:materialFields.metalness.check.checked,value:metalVal}
   };
  };
  const syncOverrideControls=()=>{for(const control of Object.values(materialFields)){control.check.disabled=!master.checked;control.value.disabled=!master.checked||!control.check.checked;}};
  const emitOverride=immediate=>{const ov=buildOverridePayload();if(ov)applySingleLayerEdit(layer,{material_override:ov},{immediate});};
  master.addEventListener('change',()=>{if(master.checked)overridesOpen=true;syncOverrideFold();syncOverrideControls();emitOverride(true);});
  for(const control of Object.values(materialFields)){
   control.check.addEventListener('change',()=>{syncOverrideControls();emitOverride(true);});
   control.value.addEventListener('input',()=>emitOverride(false));
  }
  syncOverrideFold();syncOverrideControls();card.append(overrideBox);

  name.addEventListener('input',()=>{
   const nextName=name.value.trim()||layer.name;
   summary.textContent=nextName+' · '+(roleNames[curRole]||curRole)+' · '+groupLabel(curRole,objGroup.value);
   applySingleLayerEdit(layer,{name:nextName},{immediate:false});
  });
  objGroup.addEventListener('change',()=>{
   summary.textContent=layer.name+' · '+(roleNames[curRole]||curRole)+' · '+groupLabel(curRole,objGroup.value);
   applySingleLayerEdit(layer,{object_group:objGroup.value},{immediate:true});
  });
  visible.addEventListener('change',()=>applySingleLayerEdit(layer,{visible:visible.checked},{immediate:true}));
  let prevLocal=[0,0,0];
  fields.forEach((input,idx)=>input.addEventListener('input',()=>{
   const raw=fields.map(f=>f.value.trim());
   if(raw.some(v=>!v.length||v==='-'||v==='.'||v==='-.'))return;
   const nums=raw.map(Number);
   if(nums.some(n=>!Number.isFinite(n)))return;
   if(nums.slice(0,3).some(n=>Math.abs(n)>=1e7)||nums[6]<0.0001||nums[6]>10000)return;
   if(isLocal){
    if(idx<3){
     const dlx=nums[0]-prevLocal[0],dly=nums[1]-prevLocal[1],dlz=nums[2]-prevLocal[2];
     prevLocal=[nums[0],nums[1],nums[2]];
     const q=new THREE.Quaternion().setFromEuler(new THREE.Euler(THREE.MathUtils.degToRad(Number(layer.rotation_x_deg)||0),THREE.MathUtils.degToRad(Number(layer.rotation_deg)||0),THREE.MathUtils.degToRad(Number(layer.rotation_z_deg)||0),'YXZ'));
     const wOff=new THREE.Vector3(dlx,dly,dlz).applyQuaternion(q);
     applySingleLayerEdit(layer,{position:[layer.position[0]+wOff.x,layer.position[1]+wOff.y,layer.position[2]+wOff.z]},{immediate:false});
    }else if(idx>=3&&idx<=5){
     const q0=new THREE.Quaternion().setFromEuler(new THREE.Euler(THREE.MathUtils.degToRad(Number(layer.rotation_x_deg)||0),THREE.MathUtils.degToRad(Number(layer.rotation_deg)||0),THREE.MathUtils.degToRad(Number(layer.rotation_z_deg)||0),'YXZ'));
     const q1=new THREE.Quaternion().setFromEuler(new THREE.Euler(THREE.MathUtils.degToRad(nums[3]),THREE.MathUtils.degToRad(nums[4]),THREE.MathUtils.degToRad(nums[5]),'YXZ'));
     const dq=q1.clone().multiply(q0.clone().invert()).normalize();
     const c=layerCenter(layer);
     const p=new THREE.Vector3(layer.position[0]-c[0],layer.position[1]-c[1],layer.position[2]-c[2]).applyQuaternion(dq);
     applySingleLayerEdit(layer,{position:[c[0]+p.x,c[1]+p.y,c[2]+p.z],rotation_x_deg:nums[3],rotation_deg:nums[4],rotation_z_deg:nums[5]},{immediate:false});
    }else{
     const ratio=nums[6]/(Number(layer.scale)||1);
     const c=layerCenter(layer);
     const nx=c[0]+(layer.position[0]-c[0])*ratio,ny=c[1]+(layer.position[1]-c[1])*ratio,nz=c[2]+(layer.position[2]-c[2])*ratio;
     applySingleLayerEdit(layer,{position:[nx,ny,nz],scale:nums[6]},{immediate:false});
    }
   }else{
    applySingleLayerEdit(layer,{position:nums.slice(0,3),rotation_x_deg:nums[3],rotation_deg:nums[4],rotation_z_deg:nums[5],scale:nums[6]},{immediate:false});
   }
  }));

  const buttons=document.createElement('div');buttons.className='btn-row';const button=(text,action)=>{const b=document.createElement('button');b.className='btn secondary';b.textContent=text;b.onclick=()=>{if(!busy)action();};buttons.append(b);return b;};
  button('Frame object',()=>frameLayer(layer.id));
  // Only the changed object is reloaded in 3D; the whole scene is re-rendered only as a fallback.
  const pkgCount=Array.isArray(layer.object?.properties?.material_package)?layer.object.properties.material_package.length:0;
  const oeBtn=button(pkgCount?'Object editor ('+pkgCount+' pkg)…':'Object editor…',()=>openObjectEditor(layer.object,{
    onChange:async(change)=>{
      if(change?.materialValues&&window.applySceneMaterialValues?.(change.materialValues))return;
      if(change?.materialFromObject&&await window.applySceneMaterialFromObject?.(change.materialFromObject).catch(()=>false))return;
      if(Array.isArray(change?.objectIds)&&change.objectIds.length&&window.reloadSceneObject){
        const uniq=[...new Set(change.objectIds)];
        let ok=true;
        for(const oid of uniq){if(!await window.reloadSceneObject(oid).catch(()=>false)){ok=false;break;}}
        if(ok)return;
      }
      if(!change?.all&&await window.reloadSceneObject?.(layer.object.id).catch(()=>false))return;
      await show(await request('/api/imported-scenes/'+current.id),true);
    },
    onSaved:async ids=>{oeBtn.textContent=ids.length?'Object editor ('+ids.length+' pkg)…':'Object editor…';status('Saved '+ids.length+' packaged material(s) for '+layer.name+'.');}
  }));
  if(uniqueCandidates([layer.id]).length){const b=button('Make unique',()=>makeSelectedUnique());b.title='Give this object its own geometry and materials: editing it no longer changes the objects it shares them with';}
  button('Delete object',()=>deleteLayersByIds([layer.id]));
  if(layer.role==='building'&&layer.object_group!=='surrounding'){
    // the floors window again: Auto / Manual floors, units and parallax, saved to this building
    button('Floors & units…',()=>run(async()=>{window.viewBuildingFloor?.(layer.id,null);const saved=await openBuildingFloors(layer.object.id);if(!saved)return;await show(await request('/api/imported-scenes/'+current.id),true);status('Floors and units saved for '+layer.name+'.');}));
    // its floors (set at import): a floor is seen from above, cut 20 cm under its top (or whole for the roof), the floors above hidden
    const floors=(layer.object?.properties?.floors||[]).slice().sort((a,b)=>(a.elevation_m??0)-(b.elevation_m??0));
    if(floors.length){const wrap=document.createElement('label'),pick=document.createElement('select');wrap.textContent='Floor';pick.className='scene-field';pick.setAttribute('aria-label','Show a floor of '+layer.name);
     pick.append(new Option('Whole building',''),...floors.map(f=>new Option(f.name||(f.kind==='roof'?'Roof':'Floor '+f.number),String(f.number))));
     pick.onchange=async()=>{pick.disabled=true;try{await window.viewBuildingFloor?.(layer.id,pick.value?Number(pick.value):null);status(pick.value?pick.selectedOptions[0].textContent+' of '+layer.name+' · from above, cut 20 cm under its top.':'Whole building.');}catch(e){status(e.message);pick.value='';}finally{pick.disabled=false;}};
     wrap.append(pick);card.append(wrap);}
   button('Building properties / units',()=>{const m=layer.object;window.createBuildingPropertyEditor().open({object:m,title:layer.name,properties:m.properties||{},note:'This building has its own identity in the imported scene and HTML export.',onSave:async properties=>{await post('/api/objects/'+m.id,{properties});m.properties=properties;if(properties.name){name.value=properties.name;summary.textContent=properties.name+' · '+(roleNames[layer.role]||layer.role)+(layer.object_group?' · '+groupLabel(layer.role,layer.object_group):'');applySingleLayerEdit(layer,{name:properties.name},{immediate:true});await flushLayerSaves();}}});});
  }
  const dynCfg=layer.object?.properties?.dynamic_creation;
  if(dynCfg&&Array.isArray(dynCfg.uvNodes)){
   button('🧩 Edit Dynamic Nodes…',()=>{
    window.openDynamicMaterialStudio?.({
     layerId:layer.id,
     objectId:layer.object?.id||layer.object_id,
     name:layer.name,
     object:layer.object,
     dynamicConfig:dynCfg,
    },{
     onApplied:async nextCfg=>{
      layer.object.properties={...(layer.object.properties||{}),dynamic_creation:nextCfg};
      layerWindow.setLayers(current?.layers||[]);
      layerWindow.select(layer.id);
     }
    });
   });
   const dynBox=document.createElement('div');
   dynBox.style.cssText='margin:8px 0;padding:8px;border-radius:6px;background:#13202c;border:1px solid #2b6f73';
   const hdr=document.createElement('div');
   hdr.style.cssText='display:flex;justify-content:space-between;align-items:center;font-size:11.5px;font-weight:700;color:#5eead4;margin-bottom:6px';
   hdr.textContent=`🧩 Dynamic Creation Attributes · 1 Material · 1 Texture (${dynCfg.resolution||2048}px)`;
   dynBox.append(hdr);
   const nodesWithAttrs=dynCfg.uvNodes.filter(n=>Array.isArray(n.attributes)&&n.attributes.length>0);
   if(!nodesWithAttrs.length){
    const empty=document.createElement('div');
    empty.style.cssText='font-size:11px;color:#8fa6bd';
    empty.textContent='No UV Node attributes added yet. Click "Edit Dynamic Nodes…" and use + on any UV Node to expose attributes here.';
    dynBox.append(empty);
   }else{
    let persistTimer=null;
    const syncLive=()=>{
     const oid=layer.object?.id||layer.object_id;
     window.updateDynamicCreationUniforms?.(oid,dynCfg.uvNodes,dynCfg);
     clearTimeout(persistTimer);
     persistTimer=setTimeout(()=>{
      if(oid&&!String(oid).startsWith('demo_'))post('/api/objects/'+oid,{properties:layer.object.properties}).catch(()=>{});
     },350);
    };
    for(const uvNode of nodesWithAttrs){
     const grp=document.createElement('div');
     grp.style.cssText='margin-top:6px;padding:6px;border-radius:5px;background:#0d1620;border:1px solid #24384c';
     const title=document.createElement('div');
     title.style.cssText='font-size:11px;font-weight:700;color:#e2e8f0;margin-bottom:4px';
     title.textContent=`📐 ${uvNode.name}`;
     grp.append(title);
     for(const attr of uvNode.attributes){
      const ch=ATTRIBUTE_CHANNEL_MAP[attr.channel];
      if(!ch)continue;
      const row=document.createElement('div');
      row.style.cssText='display:flex;flex-wrap:wrap;gap:5px;align-items:center;padding:4px 0;border-top:1px solid rgba(255,255,255,.06);font-size:11px';
      const lbl=document.createElement('span');lbl.style.cssText='min-width:92px;color:#7dd3fc;font-weight:600';lbl.textContent=ch.label+(attr.mapDataUrl?' 🖼':'');
      if(ch.kind==='tile'){
       const tv=Number(attr.value??uvNode.tileScale??ch.defaultValue)||1.0;
       const rng=document.createElement('input');rng.type='range';rng.min=ch.min;rng.max=ch.max;rng.step=ch.step;rng.value=tv;rng.style.cssText='flex:1;min-width:80px';
       const num=document.createElement('input');num.type='number';num.min=ch.min;num.max=ch.max;num.step=ch.step;num.value=tv.toFixed(1);num.style.cssText='width:54px;background:#0f172a;color:#e2e8f0;border:1px solid #334155;border-radius:4px;padding:2px 4px;font-size:11px;text-align:right';
       const setTile=v=>{
        const clamped=Math.max(ch.min,Math.min(ch.max,Number(v)||1.0));
        attr.value=clamped;uvNode.tileScale=clamped;uvNode.tileScaleX=clamped;uvNode.tileScaleY=clamped;
        if(Math.abs(Number(rng.value)-clamped)>1e-3)rng.value=clamped;
        if(document.activeElement!==num)num.value=clamped.toFixed(1);
        syncLive();
       };
       rng.oninput=()=>setTile(rng.value);
       num.oninput=()=>setTile(num.value);
       row.append(lbl,rng,num);
       grp.append(row);
       continue;
      }
      const modeSel=document.createElement('select');modeSel.style.cssText='font-size:10.5px;padding:2px 4px';
      for(const bm of BLEND_MODES)modeSel.append(new Option(bm.label,bm.id,false,attr.blendMode===bm.id));
      modeSel.onchange=()=>{attr.blendMode=modeSel.value;syncLive();};
      let valEl;
      if(ch.kind==='color'){
       valEl=document.createElement('input');valEl.type='color';valEl.value=attr.value||ch.defaultValue;valEl.style.cssText='width:34px;height:22px;border:none;background:none;padding:0;cursor:pointer';
       valEl.oninput=()=>{attr.value=valEl.value;syncLive();};
      }else{
       valEl=document.createElement('input');valEl.type='range';valEl.min=ch.min;valEl.max=ch.max;valEl.step=ch.step;valEl.value=attr.value??ch.defaultValue;valEl.style.cssText='flex:1;min-width:65px';
       valEl.oninput=()=>{attr.value=Number(valEl.value);syncLive();};
      }
      const opEl=document.createElement('input');opEl.type='range';opEl.min=0;opEl.max=1;opEl.step=0.05;opEl.value=attr.opacity??1;opEl.title='Blend opacity';opEl.style.cssText='width:54px';
      opEl.oninput=()=>{attr.opacity=Number(opEl.value);syncLive();};
      const mapBtn=document.createElement('button');mapBtn.type='button';mapBtn.textContent='Map…';mapBtn.style.cssText='font-size:10px;padding:2px 6px';
      mapBtn.onclick=()=>{
       const fi=document.createElement('input');fi.type='file';fi.accept='image/*';
       fi.onchange=()=>{const f=fi.files?.[0];if(!f)return;const rd=new FileReader();rd.onload=()=>{attr.mapDataUrl=rd.result;lbl.textContent=ch.label+' 🖼';syncLive();};rd.readAsDataURL(f);};
       fi.click();
      };
      row.append(lbl,valEl,modeSel,opEl,mapBtn);
      grp.append(row);
     }
     dynBox.append(grp);
    }
   }
   card.append(dynBox);
  }
  card.append(buttons);list.append(card);
 }
 async function plantEntries(){if(!current?.id)return new Map();try{const d=await request('/api/imported-scenes/'+current.id+'/plants');return new Map((d.objects||[]).filter(o=>o.group).map(o=>[o.group,o]));}catch{return new Map();}}
 function optimise(plant,note,onClosed=()=>{}){if(!window.openFoliageOptimizer){status('The plant optimiser is still loading; try again in a moment.');onClosed();return;}window.openFoliageOptimizer(plant,{afterImport:true,note,onClosed,onSaved:()=>{window.dispatchEvent(new CustomEvent('plants-changed',{detail:{object:plant.id}}));renderPlants();}});}
 async function importPlants(file,scale,objectGroup=''){
  const result=await importSceneFile(current.id,file,{role:'foliage',scale,object_group:objectGroup||defaultGroup('foliage')},status);await show(result.scene,true);
  const kinds=result.groups,copies=kinds.reduce((n,g)=>n+g.count,0),tilted=kinds.reduce((n,g)=>n+(g.approximated||0),0);
  const gLabel=groupLabel('foliage',objectGroup||defaultGroup('foliage'));
  status(`Imported ${copies.toLocaleString('en-US')} ${gLabel||'foliage'} plants of ${kinds.length} kind${kinds.length===1?'':'s'} from ${file.name}, each where it stands in the file.${tilted?` ${tilted} tilted or stretched copies are drawn upright with their average scale.`:''} Optimise each kind next.`);
  // one Optimise plant window per kind, one after the other (Skip for now keeps a kind in full detail)
  for(let i=0;i<result.plants.length;i++){const plant=result.plants[i],group=kinds.find(g=>g.object_id===plant.id);await new Promise(done=>optimise(plant,`Plant ${i+1} of ${result.plants.length} from ${file.name} · ${group?.count||0} copies in the scene`,done));}
  window.dispatchEvent(new CustomEvent('plants-changed',{detail:{scene:current.id}}));renderPlants();
 }
 async function renderPlants(){
  const box=panel.querySelector('#importedScenePlants'),list=box.querySelector('[data-list]'),groups=current?.foliage||[];
  if(!groups.length){box.hidden=true;list.replaceChildren();return;}
  const entries=await plantEntries();
  const valid=groups.filter(g=>entries.has(g.id));
  box.hidden=!valid.length;
  if(!valid.length){list.replaceChildren();return;}
  list.replaceChildren(...valid.map(g=>{
   const row=document.createElement('div');row.className='fol-card';const plant=entries.get(g.id);
   const gBadge=g.object_group?groupLabel('foliage',g.object_group):'Foliage';
   const title=document.createElement('div');title.className='fol-title';
   title.innerHTML=`<span>${g.name}</span><small>${gBadge} · ${g.count.toLocaleString('en-US')} ${g.count===1?'copy':'copies'}${g.visible?'':' · hidden'}</small>`;
   title.title=g.name;
   const b=(text,titleTip,action)=>{const x=document.createElement('button');x.type='button';x.className='btn secondary fol-mini';x.textContent=text;x.title=titleTip;x.onclick=()=>{if(!busy)action();};return x;};
   const meta={id:g.object_id,name:g.name,content_revision:plant?.content_revision,lod:plant?.lod,height_m:plant?.height_m};
   row.append(title,
    b(plant?.lod?'LOD ✓':'LOD…','Open LOD optimiser',()=>optimise(meta,`${g.count.toLocaleString('en-US')} copies in the scene`)),
    b(g.visible?'Hide':'Show',g.visible?'Hide foliage':'Show foliage',()=>{setVisibilityFast([],!g.visible,[g.id]);}),
    b('×','Remove foliage',()=>removeFoliageById(g.id,g.name)));
   return row;}));
 }
 $('deleteImportedScene').onclick=()=>{if(!current)return;const scene=current;deleteDialog.querySelector('[data-scene-name]').textContent='“'+scene.name+'”';const count=(scene.items||[]).length;deleteDialog.querySelector('[data-scene-what]').textContent=count?count+(count===1?' object':' objects')+' in this scene.':'This scene is empty.';deleteDialog.querySelector('[data-delete-files]').checked=false;deleteDialog.querySelector('[data-keep-files]').checked=true;deleteSync();deleteDialog.showModal();deleteDialog.querySelector('[data-cancel]').focus();};
 deleteDialog.querySelector('[data-cancel]').onclick=()=>deleteDialog.close();
 deleteDialog.addEventListener('cancel',e=>{e.preventDefault();deleteDialog.close();});
 deleteDialog.querySelector('[data-confirm]').onclick=()=>{if(!current){deleteDialog.close();return;}const scene=current,deleteFiles=deleteDialog.querySelector('[data-delete-files]').checked;deleteDialog.close();run(async()=>{const name=scene.name,wasOnRoad=onRoad(scene);lastDeletedScene=deleteFiles?null:scene.id;await post('/api/imported-scenes/'+scene.id+'/delete',{revision:scene.revision,delete_files:deleteFiles});window.rtaClearIsolateState?.();current=null;selectedLayer=null;$('restoreImportedScene').hidden=deleteFiles;renderLayers();$('importedSceneName').value='';try{if(wasOnRoad)await road.show(null);else await openScene({id:null,name:'No imported scene',items:[],layers:[],objects:0},false);}catch{onError('Scene deleted. The 3D renderer is unavailable.');}await refreshList();status(deleteFiles?'Deleted scene “'+name+'” and permanently removed its related files and data.':'Deleted scene “'+name+'”. Its files remain available for recovery.');});};
 $('restoreImportedScene').onclick=()=>{if(lastDeletedScene)run(async()=>{await show(await post('/api/imported-scenes/'+lastDeletedScene+'/restore',{}),false);lastDeletedScene=null;$('restoreImportedScene').hidden=true;});};
 $('importedSceneChoice').onchange=()=>{$('deleteImportedScene').disabled=!current||$('importedSceneChoice').value!==current.id;};
 $('renameImportedScene').onclick=()=>{if(current)run(()=>save(current.items));else status('Create or open an imported scene first.');};
 $('newImportedScene').onclick=()=>run(newScene);$('openImportedScene').onclick=()=>run(async()=>{if($('importedSceneChoice').value)await show(await request('/api/imported-scenes/'+$('importedSceneChoice').value),false);});
 // Chrome and Edge: the file picker returns a handle too, so a Datasmith scene's assets folder can
 // be chosen in a folder window that opens where the .udatasmith file is
 const MODEL_TYPES='.glb,.obj,.fbx,.udatasmith,.zip';
 $('importSceneObjects').onclick=async()=>{if(busy)return;
  const pickPC=()=>{
   const input=document.createElement('input');input.type='file';input.accept=MODEL_TYPES;input.hidden=true;document.body.append(input);input.onchange=()=>{const file=input.files[0];input.remove();if(file)chooseType(file);};input.addEventListener('cancel',()=>input.remove());input.click();
  };
  openImportSourceModal({
   onImportPC: pickPC,
   onImportSystemObject: async(sysObj)=>{
    if(typeof window.rtaImportSimulatedObjectTo3D==='function'){
     await window.rtaImportSimulatedObjectTo3D(sysObj);
     status(`Imported "${sysObj.name||'System Object'}" from System Library.`);
    }
   },
  });
 };
 // the import window: what the file is, where it goes (a new scene of its own, the open imported
 // scene, or on top of the generated road scene) and how it is read
 function chooseType(file,fileHandle=null){
  const kind=road?.kind?.()||'none';
  const here=kind==='road'?{value:'road',title:'This road scene',sub:'On top of the generated road',tip:'Adds the objects to the road scene you see, where they stand in the file. They stay on the road when it is rebuilt and go out with its web export. They are kept as the saved scene “Road objects”.'}
    :kind==='imported'&&current?{value:'current',title:'Current scene',sub:current.name,tip:'Adds the objects to the open imported scene, next to what it already has.'}:null;
  const dialog=document.createElement('dialog');dialog.id='sceneImportType';dialog.className='rta-import';dialog.setAttribute('aria-labelledby','sceneImportTitle');
  dialog.innerHTML='<h2 id="sceneImportTitle">Import into 3D scene</h2><p class="rta-import-file" data-id="file"></p>'
   +(isDatasmith(file.name)?'<section class="rta-ds" data-id="ds" aria-labelledby="rtaDsTitle"><h3 id="rtaDsTitle">Datasmith assets</h3><p>Its geometry and textures are in the folder <b data-id="dsName"></b>, next to the file.</p>'
     +'<div class="rta-ds-row"><button type="button" class="btn secondary" data-id="dsPick"></button><span class="rta-ds-state" data-id="dsState" role="status" aria-live="polite"></span></div></section>':'')
   +'<fieldset class="rta-into" data-id="into"><legend>Import into</legend>'
   +'<label class="rta-into-opt" data-id="optNew"><input type="radio" name="rtaInto" value="new"><span><b>New scene</b><small>A scene of its own</small></span></label>'
   +(here?'<label class="rta-into-opt" data-id="optHere"><input type="radio" name="rtaInto" value="'+here.value+'"><span><b data-id="hereTitle"></b><small data-id="hereSub"></small></span></label>':'')
   +'</fieldset><p class="rta-into-why" data-id="why" hidden></p>'
   +'<div class="rta-type-hierarchy" data-id="typeHierarchy" role="group" aria-label="Object type categories">'
   +'<div><div class="rta-type-cat-hdr"><span>'+SYSTEM_CATEGORY_LABEL+'</span></div><div class="rta-type-chips" data-id="systemTypes"></div></div>'
   +'<div><div class="rta-type-cat-hdr"><span>'+CLIENT_CATEGORY_LABEL+'</span></div><div class="rta-type-chips" data-id="clientTypes"></div>'
   +'<div class="rta-customize-row"><button type="button" class="rta-customize-btn" data-id="customizeToggle" aria-expanded="false">+ Customize</button></div>'
   +'<section class="rta-customize-panel" data-id="customizePanel" hidden aria-label="Add custom client type">'
   +'<label>Type name<input data-id="customTypeName" type="text" maxlength="80" placeholder="e.g. Schools, Museums, Hotels"></label>'
   +'<label>Group name<div class="rta-group-rows" data-id="customGroupRows"></div></label>'
   +'<div class="rta-customize-actions">'
   +'<button type="button" class="btn secondary" data-id="saveTypeProject">Save in this project</button>'
   +'<button type="button" class="btn" data-id="saveTypeSystem">Save to the system</button>'
   +'</div>'
   +'<p class="rta-customize-msg" data-id="customizeMsg" role="status"></p>'
   +'</section></div></div>'
   +'<input type="hidden" data-id="type" value="building">'
   +'<div class="rta-import-grid"><label>Object group<select data-id="objGroup" aria-label="Object group"></select></label><label>Scale<input data-id="scale" type="number" value="1" min="0.0001" step="any" aria-label="Additional scale multiplier"></label></div>'
   +'<p class="note rta-import-hint" data-id="hint">'+BUILDING_HINT+'</p>'
   +'<details class="rta-import-more"><summary>Units, positions and file size</summary><p>GLB / FBX unit metadata is respected. Keep 1 unless the file needs a scale correction. OBJ files without unit metadata may need 0.01 for centimetres or 0.001 for millimetres. Original positions and orientation are preserved. Export related files from the same authoring origin. Uploads are chunked; the default server limit is 32 GB (RTA_MAX_IMPORT_MB), as long as the disk has room. FBX conversion time depends on geometry and materials. Datasmith files and ZIP packages (containing exactly one .udatasmith plus companion assets) are translated by Unreal Engine 5.7 or 5.8 before entering this scene pipeline. Configure RTA_UNREAL_57_PATH or RTA_UNREAL_58_PATH if Unreal is outside the default Epic Games install location.</p></details>'
   +'<div class="btn-row"><button class="btn secondary" data-id="cancel">Cancel</button><button class="btn" data-id="import">Review import</button></div>';
  const at=id=>dialog.querySelector('[data-id="'+id+'"]');
  at('file').textContent=file.name;
  // Datasmith: the import waits for the assets folder, found and checked here, then packed with the scene
  let datasmithAssets=null;
  if(isDatasmith(file.name)){
   const folder=assetsFolderName(file.name);at('dsName').textContent=folder;at('dsPick').textContent='Choose '+folder+' folder…';
   at('dsPick').title='Pick the folder '+folder+' (or the folder holding both it and '+file.name+'). Its files are packed with the scene for the import.';
   const state=(text,kind='')=>{at('dsState').textContent=text;at('dsState').dataset.kind=kind;};
   const ready=()=>{at('import').disabled=!datasmithAssets;};
   state('Needed before the import.','need');
   at('dsPick').onclick=async()=>{
    try{
     let found;
     if(window.showDirectoryPicker){
      let chosen;try{chosen=await window.showDirectoryPicker({id:'rta-datasmith-assets',mode:'read',...(fileHandle?{startIn:fileHandle}:{})});}catch(e){if(e.name==='AbortError')return;throw e;}
      const dir=await resolveAssetsDirectory(chosen,file.name);state('Reading '+dir.name+'…');
      found={name:dir.name,files:await filesOfDirectory(dir.handle)};
     }else{
      found=await new Promise((resolve,reject)=>{const input=document.createElement('input');input.type='file';input.webkitdirectory=true;input.hidden=true;document.body.append(input);
       input.onchange=()=>{input.remove();try{resolve(resolveAssetsFileList([...input.files],file.name));}catch(e){reject(e);}};input.addEventListener('cancel',()=>{input.remove();resolve(null);});input.click();});
      if(!found)return;
     }
     if(!found.files.length)throw new Error(found.name+' is empty. Export the Datasmith scene again with its assets.');
     const bytes=found.files.reduce((n,f)=>n+f.file.size,0);
     datasmithAssets=found.files;state(found.name+' · '+found.files.length.toLocaleString()+' files · '+describeSize(bytes),'ok');at('dsPick').textContent='Choose another folder…';
    }catch(e){datasmithAssets=null;state(e.message,'bad');}
    ready();
   };
   ready();
  }
  at('optNew').title=here?'Starts a separate saved scene with only these objects. The 3D view shows it in place of the current one, which stays saved.':'Starts a saved scene with only these objects.';
  if(here){at('optHere').title=here.tip;at('hereTitle').textContent=here.title;at('hereSub').textContent=here.sub;}
  at('scale').title='Extra scale on top of the file’s own units: 0.01 for centimetres, 0.001 for millimetres.';
  const isDatasmithFile=/\.(udatasmith|zip)$/i.test(file.name);
  let selectedRole='building';
  const pendingProjectTypes=[];
  const setCustomizeMsg=(text='',kind='')=>{const el=at('customizeMsg');el.textContent=text;el.dataset.kind=kind;};
  const renderGroupRows=()=>{
   const hostRows=at('customGroupRows');
   const rows=[...hostRows.querySelectorAll('.rta-group-row')];
   rows.forEach((row,i)=>{
    let minus=row.querySelector('.rta-group-minus');
    if(rows.length>1&&!minus){
     minus=document.createElement('button');minus.type='button';minus.className='rta-group-minus';minus.textContent='−';minus.title='Remove group';minus.setAttribute('aria-label','Remove group');
     minus.onclick=()=>{row.remove();renderGroupRows();};
     row.append(minus);
    }else if(rows.length<=1&&minus){minus.remove();}
    let plus=row.querySelector('.rta-group-plus');
    if(i===rows.length-1&&!plus){
     plus=document.createElement('button');plus.type='button';plus.className='rta-group-plus';plus.textContent='+';plus.title='Add another group';plus.setAttribute('aria-label','Add another group');
     plus.onclick=()=>{addGroupRow('',true);};
     row.append(plus);
    }else if(i!==rows.length-1&&plus){plus.remove();}
   });
  };
  const addGroupRow=(value='',focus=false)=>{
   const row=document.createElement('div');row.className='rta-group-row';
   const input=document.createElement('input');input.type='text';input.maxLength=80;input.placeholder='e.g. Main Wing, Entrance, Courtyard';input.value=value;input.setAttribute('aria-label','Group name');
   row.append(input);
   at('customGroupRows').append(row);
   renderGroupRows();
   if(focus)input.focus();
  };
  addGroupRow('');
  at('customizeToggle').onclick=()=>{
   const panelEl=at('customizePanel');
   const open=panelEl.hidden;
   panelEl.hidden=!open;
   at('customizeToggle').setAttribute('aria-expanded',String(open));
   at('customizeToggle').textContent=open?'− Hide customize':'+ Customize';
   if(open)at('customTypeName').focus();
  };
  const makeTypeChip=(t,isClient=false)=>{
   const wrap=document.createElement('span');
   wrap.className='rta-type-chip-wrap'+(selectedRole===t.id?' is-active':'');
   const btn=document.createElement('button');
   btn.type='button';
   btn.className='rta-type-chip';
   btn.dataset.roleId=t.id;
   btn.textContent=t.label;
   if(isClient&&!t.builtin){
    const badge=document.createElement('span');
    badge.className='rta-type-badge';
    badge.textContent=t.scope==='project'?'Project':'System';
    btn.append(badge);
   }
   const disabled=isDatasmithFile&&t.id==='foliage';
   btn.disabled=disabled;
   if(disabled)btn.title='Datasmith files cannot be imported as Foliage.';
   btn.onclick=()=>{if(disabled)return;selectedRole=t.id;at('type').value=selectedRole;renderTypeHierarchy();fit();};
   wrap.append(btn);
   if(isClient&&!t.builtin){
    const del=document.createElement('button');
    del.type='button';del.className='rta-type-del';del.textContent='×';del.title='Remove custom type “'+t.label+'”';del.setAttribute('aria-label','Remove '+t.label);
    del.onclick=async e=>{
     e.stopPropagation();
     const intoVal=(dialog.querySelector('input[name="rtaInto"]:checked')||{}).value||'new';
     await deleteCustomClientType(t.id,{scope:t.scope,sceneId:intoVal==='new'?null:current?.id||null});
     if(selectedRole===t.id){selectedRole='building';at('type').value=selectedRole;}
     renderTypeHierarchy();fit();
     setCustomizeMsg('Removed “'+t.label+'”.','ok');
    };
    wrap.append(del);
   }
   return wrap;
  };
  const renderTypeHierarchy=()=>{
   at('systemTypes').replaceChildren(...SYSTEM_TYPES.map(t=>makeTypeChip(t,false)));
   const clients=getClientTypes();
   const mergedClients=[...clients];
   for(const p of pendingProjectTypes){
    if(!mergedClients.some(c=>c.id===p.id))mergedClients.push(p);
   }
   at('clientTypes').replaceChildren(...mergedClients.map(t=>makeTypeChip(t,true)));
  };
  const saveCustomFromForm=async scope=>{
   try{
    setCustomizeMsg('');
    const name=at('customTypeName').value.trim();
    const groups=[...at('customGroupRows').querySelectorAll('input')].map(inp=>inp.value.trim()).filter(Boolean);
    const def=buildCustomTypeDefinition({name,groups});
    if(scope==='system'){
     const saved=await saveClientTypeToSystem(def);
     selectedRole=saved.id;
     at('type').value=selectedRole;
     setCustomizeMsg(`Saved “${saved.label}” to the system (${saved.groups.map(([,l])=>l).join(', ')}).`,'ok');
    }else{
     const intoVal=(dialog.querySelector('input[name="rtaInto"]:checked')||{}).value||'new';
     if(intoVal==='new'||!current?.id){
      pendingProjectTypes.push({...def,scope:'project'});
      const saved=await saveClientTypeToProject(null,def);
      selectedRole=saved.id;
      at('type').value=selectedRole;
      setCustomizeMsg(`Ready to save “${saved.label}” in this new project (${saved.groups.map(([,l])=>l).join(', ')}).`,'ok');
     }else{
      const saved=await saveClientTypeToProject(current.id,def);
      if(current){
       const list=Array.isArray(current.client_types)?current.client_types.slice():[];
       const idx=list.findIndex(x=>x.id===saved.id);
       if(idx>=0)list[idx]=saved;else list.push(saved);
       current.client_types=list;
      }
      selectedRole=saved.id;
      at('type').value=selectedRole;
      setCustomizeMsg(`Saved “${saved.label}” in this project (${saved.groups.map(([,l])=>l).join(', ')}).`,'ok');
     }
    }
    at('customTypeName').value='';
    at('customGroupRows').replaceChildren();
    addGroupRow('');
    renderTypeHierarchy();
    fit();
   }catch(err){
    setCustomizeMsg(err.message||'Could not save custom type.','err');
   }
  };
  at('saveTypeProject').onclick=()=>saveCustomFromForm('project');
  at('saveTypeSystem').onclick=()=>saveCustomFromForm('system');
  const pick=v=>{const r=dialog.querySelector('input[name="rtaInto"][value="'+v+'"]');if(r&&!r.disabled)r.checked=true;};
  pick(here?here.value:'new');
  // plants are drawn with levels of detail by the scene they belong to: on the road they come from the Generate tab
  const fit=()=>{
   const role=selectedRole;
   const prevGroup=at('objGroup').value;
   at('objGroup').replaceChildren(...groupOptions(role));
   if([...at('objGroup').options].some(o=>o.value===prevGroup))at('objGroup').value=prevGroup;
   else at('objGroup').value=defaultGroup(role);
   const obj=/\.obj$/i.test(file.name)&&role==='building';
   const groupNames=[...at('objGroup').options].map(o=>o.text).join(', ');
   at('hint').textContent=obj?OBJ_HINT:role==='interior'?INTERIOR_HINT:role==='foliage'?FOLIAGE_HINT:role==='character'?CHARACTER_HINT:role==='building'?BUILDING_HINT:role==='layout'?'Layout groups: Street and Paving. Kept in the scene and HTML export.':role==='asset'?'Assets groups: Street Lamps, Streets Assets, Traffic Signs, Environment, and Cars. Kept in the scene and HTML export.':`${getTypeLabel(role)} (Client type) · Groups: ${groupNames}. Kept in the scene and HTML export.`;
   at('hint').classList.toggle('rta-import-warn',obj);
   const roadOff=here?.value==='road'&&role==='foliage',r=dialog.querySelector('input[value="road"]');
   if(r){r.disabled=roadOff;r.closest('label').classList.toggle('off',roadOff);if(roadOff&&r.checked)pick('new');}
   at('why').hidden=!roadOff;at('why').textContent=roadOff?'Plants on the road come from the Generate tab (Foliage), with levels of detail. Here they go into a scene of their own.':'';
  };
  renderTypeHierarchy();fit();
  loadSystemClientTypes().then(()=>{if(dialog.open){renderTypeHierarchy();fit();}});
  document.body.append(dialog);dialog.showModal();
  const close=()=>{dialog.close();dialog.remove();};at('cancel').onclick=close;dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
  at('import').onclick=()=>{const role=selectedRole,objectGroup=at('objGroup').value||defaultGroup(role),scale=at('scale').value,into=(dialog.querySelector('input[name="rtaInto"]:checked')||{}).value||'new';const assets=datasmithAssets,sceneName=file.name,pendingTypes=pendingProjectTypes.slice();close();run(async()=>{
   // a Datasmith scene and its assets folder go to the server as one package (the scene file name names the scene)
   if(isDatasmith(sceneName)){if(!assets)throw new Error('Choose the '+assetsFolderName(sceneName)+' folder first.');status('Packing '+sceneName+' with '+assetsFolderName(sceneName)+'…');file=await packDatasmith(file,assets,text=>status(text));}
   if(into==='new')await newScene(file.name.replace(/\.[^.]+$/,'')||'Imported scene');else if(into==='road')await roadScene();else if(!current)await newScene();
   if(pendingTypes.length&&current?.id){
    for(const pt of pendingTypes){
     const saved=await saveClientTypeToProject(current.id,pt);
     const list=Array.isArray(current.client_types)?current.client_types.slice():[];
     const idx=list.findIndex(x=>x.id===saved.id);
     if(idx>=0)list[idx]=saved;else list.push(saved);
     current.client_types=list;
    }
   }
   if(role==='foliage'){await importPlants(file,scale,objectGroup);return;}
   const staged=await importSceneFile(current.id,file,{role,scale,object_group:objectGroup},status);
    // Main Building: the structure and floors windows (files read with their object tree); Surrounding skips floors/info
    if(role==='building'&&objectGroup!=='surrounding'&&staged.native&&staged.tree?.length){status('Set the buildings and their floors.');const chosen=await reviewBuildingImport(staged);if(!chosen){status('Import cancelled. Current scene is unchanged.');return;}status('Adding '+chosen.buildings.length+' building'+(chosen.buildings.length===1?'':'s')+'…');const had=layerIdSet();await show(await post('/api/imported-scenes/'+current.id+'/imports/'+staged.id+'/apply-buildings',{revision:current.revision,buildings:chosen.buildings,object_group:objectGroup}),true);focusNewLayers(had);layerWindow.open();return;}
    status('Review the import groups.');const groups=await reviewSceneImport(staged,role,objectGroup);if(!groups){status('Import cancelled. Current scene is unchanged.');return;}status('Adding '+groups.length+' reviewed objects…');const had=layerIdSet();await show(await post('/api/imported-scenes/'+current.id+'/imports/'+staged.id+'/apply',{revision:current.revision,groups}),true);focusNewLayers(had);if(role==='interior'){status('Interior added. Choose what each object does.');openInterior({tab:'objects'});}else layerWindow.open();});};
 }
 // after an import the camera goes to what was added (view3d.js focusLayers), not to a view of the whole scene
 const layerIdSet=()=>new Set((current?.layers||[]).map(l=>l.id));
 const focusNewLayers=had=>{const ids=(current?.layers||[]).map(l=>l.id).filter(id=>!had.has(id));if(ids.length)window.rta3DView?.focusLayers?.(ids);};
 const normType=r=>normObjectRole(r);
 const normGroupKey=g=>String(g||'').toLowerCase().trim().replace(/[\s-]+/g,'_');
 const select=(id,shift=false)=>{layerWindow.select(id,{shift});selectedLayer=layerWindow.selectedId();window.syncSceneTransformGizmo?.();};
 const deselect=(id)=>{const removed=layerWindow.deselect(id);selectedLayer=layerWindow.selectedId();window.syncSceneTransformGizmo?.();return removed;};
 const selectIds=ids=>{layerWindow.setSelection(ids||[]);selectedLayer=layerWindow.selectedId();window.syncSceneTransformGizmo?.();};
 const clearSelection=()=>{layerWindow.clearSelection();selectedLayer=null;window.syncSceneTransformGizmo?.();};
 const setTransformBtn=mode=>panel.querySelectorAll('#sceneTransformBar [data-st-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.stMode===mode)));
 window.syncSceneTransformBtn=setTransformBtn;
 const SELECT_TOOLS=[
  {id:'tweak',name:'Tweak',hint:'Click an object',title:'Tweak (Click to select)',svg:'<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 6l5.5 13.5 1.9-5.6 5.6-1.9z"/><path class="sel-shape" d="M4.2 3.2l1.4 1.4M7.5 1.8v2M2 7.2h2"/></svg>'},
  {id:'box',name:'Select Box',hint:'Drag a rectangle',title:'Select Box (Drag rectangle)',svg:'<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect class="sel-shape" x="3" y="3" width="13.5" height="13.5" rx="2" stroke-dasharray="2.6 2.5"/><path d="M13 13l3.5 8 1.2-3.3 3.3-1.2z"/></svg>'},
  {id:'circle',name:'Select Circle',hint:'Paint with a brush',title:'Select Circle (Brush select)',svg:'<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle class="sel-shape" cx="10" cy="10" r="7.2" stroke-dasharray="2.6 2.5"/><path d="M13 13l3.5 8 1.2-3.3 3.3-1.2z"/></svg>'},
  {id:'lasso',name:'Select Lasso',hint:'Draw a freehand shape',title:'Select Lasso (Freehand draw)',svg:'<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="sel-shape" d="M7.5 15.8C4 15 2.4 11.6 3.6 8.4 5.2 4 12.4 2.6 16.3 5.4c2.4 1.7 2.3 4.8.4 6.6" stroke-dasharray="2.6 2.5"/><path class="sel-shape" d="M7.5 15.8c1.3.6 1.6 2.2.6 3.4"/><path d="M13 13l3.5 8 1.2-3.3 3.3-1.2z"/></svg>'}
 ];
 let activeSelectTool='tweak';
 const selectBtn=panel.querySelector('#sceneTransformBar [data-st-mode="select"]');
 const selectMenu=document.createElement('div');selectMenu.className='st-select-menu';selectMenu.hidden=true;
 selectMenu.setAttribute('role','menu');selectMenu.setAttribute('aria-label','Selection tool');
 selectMenu.innerHTML='<div class="st-select-head">Selection tool</div>'+SELECT_TOOLS.map(t=>`<button type="button" class="st-select-opt" role="menuitemradio" data-sel-tool="${t.id}" aria-checked="${t.id==='tweak'}" title="${t.title}"><span class="st-select-ico">${t.svg}</span><span class="st-select-txt"><b>${t.name}</b><small>${t.hint}</small></span><svg class="st-select-chk" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></button>`).join('')+'<div class="st-select-foot"></div>';
 // the key that cycles the tools in the active shortcut preset (none bound: no hint)
 const syncSelectFoot=()=>{
  const foot=selectMenu.querySelector('.st-select-foot');if(!foot)return;
  const combo=String(window.rtaShortcuts?.getBindings?.()['tool.select_cycle']||'').trim();
  foot.hidden=!combo;foot.replaceChildren();
  if(combo){const k=document.createElement('kbd');k.textContent=combo;foot.append(k,' cycles the selection tools');}
 };
 document.body.appendChild(selectMenu);
 const updateSelectToolUI=tool=>{
  const item=SELECT_TOOLS.find(t=>t.id===tool)||SELECT_TOOLS[0];
  activeSelectTool=item.id;
  if(selectBtn){selectBtn.innerHTML=item.svg;selectBtn.title=item.title+' (Hold or right-click for Box / Circle / Lasso)';}
  selectMenu.querySelectorAll('.st-select-opt').forEach(o=>o.setAttribute('aria-checked',String(o.dataset.selTool===item.id)));
 };
 window.syncSceneSelectToolBtn=updateSelectToolUI;
 updateSelectToolUI('tweak');
 const closeSelectMenu=()=>{selectMenu.hidden=true;};
 const openSelectMenu=()=>{
  if(!selectBtn)return;
  const r=selectBtn.getBoundingClientRect();
  selectMenu.style.left=Math.min(window.innerWidth-244,Math.max(6,r.right+4))+'px';
  selectMenu.style.top=Math.min(window.innerHeight-262,Math.max(6,r.top))+'px';
  syncSelectFoot();
  selectMenu.hidden=false;
 };
 selectMenu.querySelectorAll('.st-select-opt').forEach(o=>{
  o.addEventListener('click',ev=>{
   ev.stopPropagation();
   const tool=o.dataset.selTool;
   updateSelectToolUI(tool);
   setTransformBtn('select');
   window.setSceneTransformMode?.('select');
   window.setSceneSelectTool?.(tool);
   closeSelectMenu();
  });
 });
 document.addEventListener('pointerdown',ev=>{if(!selectMenu.hidden&&!selectMenu.contains(ev.target)&&ev.target!==selectBtn&&!selectBtn?.contains(ev.target))closeSelectMenu();},true);
 if(selectBtn){
  let holdTimer=0,heldOpen=false;
  selectBtn.addEventListener('pointerdown',ev=>{
   if(ev.button!==0)return;
   heldOpen=false;
   const r=selectBtn.getBoundingClientRect();
   const inCorner=(r.right-ev.clientX)<=11&&(r.bottom-ev.clientY)<=11;
   if(inCorner){heldOpen=true;openSelectMenu();return;}
   holdTimer=setTimeout(()=>{heldOpen=true;openSelectMenu();},220);
  });
  const clearHold=()=>{if(holdTimer){clearTimeout(holdTimer);holdTimer=0;}};
  selectBtn.addEventListener('pointerup',clearHold);
  selectBtn.addEventListener('pointerleave',clearHold);
  selectBtn.addEventListener('contextmenu',ev=>{ev.preventDefault();openSelectMenu();});
  selectBtn.addEventListener('click',()=>{if(heldOpen){heldOpen=false;return;}closeSelectMenu();setTransformBtn('select');window.setSceneTransformMode?.('select');});
 }
 panel.querySelectorAll('#sceneTransformBar [data-st-mode]').forEach(b=>{
  if(b.dataset.stMode==='select')return;
  b.onclick=()=>{closeSelectMenu();const m=b.dataset.stMode;setTransformBtn(m);window.setSceneTransformMode?.(m);};
 });
 const applyLayerEdit=(lid,patch,opts)=>{const lyr=current?.layers?.find(l=>l.id===lid);if(lyr)applySingleLayerEdit(lyr,patch,opts);};

 // Ultra-fast visibility toggle: flips Three.js node.visible in <1ms + 1 lightweight batch persist (zero GLB reload!)
 async function setVisibilityFast(layerIds=[],visible=true,foliageIds=[],opts={}){
  if(!current?.id)return 0;
  const vis=!!visible;
  const lMap=new Map(),fObjMap=new Map(),fIdMap=new Map();
  const needSpawn=[];
  for(const lid of layerIds){
   const lyr=(current.layers||[]).find(l=>l.id===lid);
   const it=(current.items||[]).find(i=>i.id===lid);
   if(lyr){lyr.visible=vis;lMap.set(lid,vis);if(vis)needSpawn.push(lyr);}
   if(it)it.visible=vis;
  }
  for(const fid of foliageIds){
   const g=(current.foliage||[]).find(x=>x.id===fid);
   if(g){g.visible=vis;fIdMap.set(fid,vis);if(g.object_id)fObjMap.set(g.object_id,vis);}
  }
  if(!lMap.size&&!fIdMap.size&&opts.allFoliage===undefined)return 0;
  const missing=window.applySceneLayersVisibilityFast?.(lMap,fObjMap,opts)||[];
  layerWindow.batchUpdateVisibility(lMap,fIdMap,{resetListView:!!opts.resetListView});
  if(!vis){
   const hiddenSelIds=[...lMap.keys(),...[...fIdMap.keys()].map(id=>'foliage:'+id)];
   if(hiddenSelIds.length){
    layerWindow.deselectMany(hiddenSelIds);
    selectedLayer=layerWindow.selectedId();
    window.syncSceneTransformGizmo?.();
   }
  }
  if(fIdMap.size)renderPlants();
  const shouldPersist=opts.persist!==undefined?!!opts.persist:!window.rtaIsIsolated?.();
  const sid=current.id;
  let savePromise=null;
  if((lMap.size||fIdMap.size)&&shouldPersist){
   savePromise=post('/api/imported-scenes/'+sid+'/layers/batch',{
    ids:[...lMap.keys()],
    patch:lMap.size?{visible:vis}:{},
    foliage_ids:[...fIdMap.keys()],
    ...(fIdMap.size?{foliage_visible:vis}:{})
   }).then(res=>{if(current?.id===sid&&res?.revision)current.revision=Math.max(Number(current.revision)||0,res.revision);return res;});
   const p=savePromise;visSaves.add(p);p.then(()=>visSaves.delete(p),()=>visSaves.delete(p));
  }
  // If unhiding objects that were saved hidden before the scene opened (not present in the loaded GLB):
  // - When persisting (normal unhide), save and reload the merged scene GLB so native-ref transforms match.
  // - When non-persistent (isolate mode), spawn only the missing mesh(es) locally without touching scene.json or reloading the scene.
  if(vis&&missing.length){
   try{
    if(shouldPersist){
     if(savePromise)await savePromise;
     if(current?.id===sid){
      const fresh=await request('/api/imported-scenes/'+sid);
      if(current?.id===sid)await show(fresh,true);
     }
    }else{
     const missSet=new Set(missing);
     for(const lyr of needSpawn){
      if(missSet.has(lyr.id)&&lyr.visible){
       await window.applySceneLayerPatch?.(lyr,null,{visibilityOnly:true});
      }
     }
    }
   }catch(e){status(e.message);}
  }else if(savePromise){
   savePromise.catch(e=>status(e.message));
  }
  return lMap.size+fIdMap.size;
 }

 const matchLayersByType=(type,{visibleOnly=false}={})=>{
  const t=normType(type);
  const layerIds=(current?.layers||[]).filter(l=>normType(l.role)===t&&(!visibleOnly||l.visible!==false)).map(l=>l.id);
  const foliageIds=t==='foliage'?(current?.foliage||[]).filter(g=>!visibleOnly||g.visible!==false).map(g=>g.id):[];
  return {layerIds,foliageIds};
 };
 const matchLayersByGroup=(group,{visibleOnly=false}={})=>{
  const gk=normGroupKey(group);
  const layerIds=(current?.layers||[]).filter(l=>normGroupKey(l.object_group||defaultGroup(normType(l.role)))===gk&&(!visibleOnly||l.visible!==false)).map(l=>l.id);
  const foliageIds=(current?.foliage||[]).filter(g=>normGroupKey(g.object_group||defaultGroup('foliage'))===gk&&(!visibleOnly||g.visible!==false)).map(g=>g.id);
  return {layerIds,foliageIds};
 };

 async function setTypeVisibility(type,visible,opts={}){
  const t=normType(type);
  const {layerIds,foliageIds}=matchLayersByType(t);
  const n=await setVisibilityFast(layerIds,visible,foliageIds,{...(t==='foliage'?{allFoliage:!!visible}:{}),...opts});
  if(n)status(`${visible?'Shown':'Hidden'} ${n} ${roleNames[t]||t} object(s).`);
  return n;
 }
 async function setGroupVisibility(group,visible,opts={}){
  const {layerIds,foliageIds}=matchLayersByGroup(group);
  const n=await setVisibilityFast(layerIds,visible,foliageIds,opts);
  if(n)status(`${visible?'Shown':'Hidden'} ${n} object(s) in group “${group}”.`);
  return n;
 }
 async function hideAll(opts={}){
  const layerIds=(current?.layers||[]).map(l=>l.id);
  const foliageIds=(current?.foliage||[]).map(g=>g.id);
  const n=await setVisibilityFast(layerIds,false,foliageIds,{allFoliage:false,...opts});
  window.rtaDecalsAPI?.setAllVisible?.(false);
  if(n)status(`Hidden all ${n} object(s), foliage & decals.`);
  return n;
 }
 async function unhideAll(opts={}){
  if(opts.persist!==false)window.rtaClearIsolateState?.();
  const layerIds=(current?.layers||[]).map(l=>l.id);
  const foliageIds=(current?.foliage||[]).map(g=>g.id);
  const n=await setVisibilityFast(layerIds,true,foliageIds,{allFoliage:true,...opts});
  window.rtaDecalsAPI?.setAllVisible?.(true);
  if(n)status(`Unhid all ${n} object(s), foliage & decals.`);
  return n;
 }
 function captureVisibility(){
  return {
   sceneId:current?.id||null,
   layers:(current?.layers||[]).map(l=>[l.id,l.visible!==false]),
   foliage:(current?.foliage||[]).map(g=>[g.id,g.visible!==false]),
   decals:window.rtaDecalsAPI?.captureVisibility?.()||null,
  };
 }
 async function restoreVisibility(snap){
  if(!snap||!current?.id||(snap.sceneId&&snap.sceneId!==current.id)){
   return await unhideAll();
  }
  const showL=[],hideL=[],showF=[],hideF=[];
  const lSnap=new Map(snap.layers||[]);
  const fSnap=new Map(snap.foliage||[]);
  for(const l of (current.layers||[])){
   const target=lSnap.has(l.id)?!!lSnap.get(l.id):true;
   if(target)showL.push(l.id);else hideL.push(l.id);
  }
  for(const g of (current.foliage||[])){
   const target=fSnap.has(g.id)?!!fSnap.get(g.id):true;
   if(target)showF.push(g.id);else hideF.push(g.id);
  }
  // Restore any non-tracked foliage fields to visible if foliage wasn't all hidden before isolate
  const hadAnyFolVis=showF.length>0||!(current.foliage||[]).length;
  if(showL.length||showF.length||hadAnyFolVis){
   await setVisibilityFast(showL,true,showF,{...(hadAnyFolVis?{allFoliage:true}:{}),persist:false});
  }
  if(hideL.length||hideF.length){
   await setVisibilityFast(hideL,false,hideF,{persist:false});
  }
  if(snap.decals)window.rtaDecalsAPI?.restoreVisibility?.(snap.decals);
  else window.rtaDecalsAPI?.setAllVisible?.(true);
  status(`Exited isolate mode — restored visibility (${showL.length} objects, ${showF.length} foliage visible).`);
  return showL.length+showF.length;
 }
 async function hideSelected(){
  const raw=layerWindow.getSelectedIds();
  if(!raw.length&&selectedLayer)raw.push(selectedLayer);
  const layerIds=raw.filter(id=>!String(id).startsWith('foliage:'));
  const foliageIds=raw.filter(id=>String(id).startsWith('foliage:')).map(id=>String(id).slice(8));
  const n=await setVisibilityFast(layerIds,false,foliageIds);
  if(n){clearSelection();status(`Hidden ${n} selected object(s).`);}
  return n;
 }
 function selectAll(){
  const ids=(current?.layers||[]).filter(l=>l.visible!==false).map(l=>l.id);
  selectIds(ids);
  status(`Selected all ${ids.length} visible object(s).`);
  return ids.length;
 }
 function invertSelection(){
  const curSet=new Set(layerWindow.getSelectedIds());
  const next=(current?.layers||[]).filter(l=>l.visible!==false&&!curSet.has(l.id)).map(l=>l.id);
  selectIds(next);
  status(`Inverted selection (${next.length} visible object(s) selected).`);
  return next.length;
 }
 function selectByType(type){
  const {layerIds,foliageIds}=matchLayersByType(type,{visibleOnly:true});
  const ids=[...layerIds,...foliageIds.map(id=>'foliage:'+id)];
  selectIds(ids);
  status(`Selected ${ids.length} visible ${roleNames[normType(type)]||type} object(s).`);
  return ids.length;
 }
 function selectByGroup(group){
  const {layerIds,foliageIds}=matchLayersByGroup(group,{visibleOnly:true});
  const ids=[...layerIds,...foliageIds.map(id=>'foliage:'+id)];
  selectIds(ids);
  status(`Selected ${ids.length} visible object(s) in group “${group}”.`);
  return ids.length;
 }
 async function moveSelectedToGroup(targetGroup){
  if(!current?.id)return 0;
  const gk=normGroupKey(targetGroup);
  const rawSel=layerWindow.getSelectedIds();
  const selAll=rawSel.length?rawSel:(selectedLayer?[selectedLayer]:[]);
  if(!selAll.length)return 0;
  const layerIds=selAll.filter(id=>!String(id).startsWith('foliage:'));
  const folIds=selAll.filter(id=>String(id).startsWith('foliage:')).map(id=>String(id).slice(8));
  const moved=[],movedFol=[];
  for(const lid of layerIds){
   const lyr=(current.layers||[]).find(l=>l.id===lid);
   if(!lyr)continue;
   const r=normType(lyr.role);
   const allowed=(OBJECT_GROUPS[r]||[]).map(([id])=>id);
   if(!allowed.includes(gk))continue;
   lyr.object_group=gk;
   const it=(current.items||[]).find(i=>i.id===lid);
   if(it)it.object_group=gk;
   window.applySceneLayerPatch?.(lyr,null,{visibilityOnly:true});
   moved.push(lid);
  }
  const folAllowed=(OBJECT_GROUPS.foliage||[]).map(([id])=>id);
  if(folIds.length&&folAllowed.includes(gk)){
   for(const fid of folIds){
    const fg=(current.foliage||[]).find(f=>f.id===fid);
    if(!fg)continue;
    fg.object_group=gk;
    movedFol.push(fid);
   }
  }
  if(!moved.length&&!movedFol.length)return 0;
  const body={};
  if(moved.length){body.ids=moved;body.patch={object_group:gk};}
  if(movedFol.length){body.foliage_ids=movedFol;body.foliage_group=gk;}
  const res=await post('/api/imported-scenes/'+current.id+'/layers/batch',body);
  if(res?.revision)current.revision=res.revision;
  renderLayers();
  selectIds([...moved,...movedFol.map(id=>'foliage:'+id)]);
  status(`Moved ${moved.length+movedFol.length} selected object(s) to group “${gk}” (type unchanged).`);
  return moved.length+movedFol.length;
 }
 async function changeSelectedType(targetType){
  if(!current?.id)return {count:0,role:'',group:''};
  const newRole=normType(targetType);
  const defGrp=defaultGroup(newRole);
  const rawSel=layerWindow.getSelectedIds();
  const selAll=rawSel.length?rawSel:(selectedLayer?[selectedLayer]:[]);
  const ids=selAll.filter(id=>!String(id).startsWith('foliage:'));
  if(!ids.length)return {count:0,role:newRole,group:defGrp};
  const changed=[];
  for(const lid of ids){
   const lyr=(current.layers||[]).find(l=>l.id===lid);
   if(!lyr)continue;
   lyr.role=newRole;
   lyr.object_group=defGrp;
   const it=(current.items||[]).find(i=>i.id===lid);
   if(it){it.role=newRole;it.object_group=defGrp;}
   window.applySceneLayerPatch?.(lyr,null,{visibilityOnly:true});
   changed.push(lid);
  }
  if(!changed.length)return {count:0,role:newRole,group:defGrp};
  const res=await post('/api/imported-scenes/'+current.id+'/layers/batch',{ids:changed,patch:{role:newRole,object_group:defGrp}});
  if(res?.revision)current.revision=res.revision;
  renderLayers();
  selectIds(changed);
  status(`Changed type of ${changed.length} selected object(s) to ${roleNames[newRole]||newRole} (${groupLabel(newRole,defGrp)}).`);
  return {count:changed.length,role:newRole,group:defGrp};
 }
 async function batchRename(entries=[]){
  if(!current?.id||!Array.isArray(entries)||!entries.length)return 0;
  const renames=[],folRenames=[];
  for(const e of entries){
   const rawId=String(e?.id||'');
   const newName=String(e?.name||'').trim().slice(0,160);
   if(!rawId||!newName)continue;
   if(e.isFoliage||rawId.startsWith('foliage:')){
    const fid=rawId.startsWith('foliage:')?rawId.slice(8):rawId;
    const fg=(current.foliage||[]).find(f=>f.id===fid);
    if(fg&&fg.name!==newName){fg.name=newName;folRenames.push({id:fid,name:newName});}
   }else{
    const lyr=(current.layers||[]).find(l=>l.id===rawId);
    if(lyr&&lyr.name!==newName){
     lyr.name=newName;
     const it=(current.items||[]).find(i=>i.id===rawId);
     if(it)it.name=newName;
     window.applySceneLayerPatch?.(lyr,null,{visibilityOnly:true});
     renames.push({id:rawId,name:newName});
    }
   }
  }
  const total=renames.length+folRenames.length;
  if(!total)return 0;
  const res=await post('/api/imported-scenes/'+current.id+'/layers/batch-rename',{renames,foliage_renames:folRenames});
  if(res?.revision)current.revision=res.revision;
  renderLayers();
  status(`Renamed ${total} object(s).`);
  return total;
 }
 async function duplicateSelectedItems(offset=[3,0,3],opts={}){
  if(!current?.id)return [];
  const ids=layerWindow.getSelectedIds().filter(id=>!String(id).startsWith('foliage:'));
  if(!ids.length&&selectedLayer&&!String(selectedLayer).startsWith('foliage:'))ids.push(selectedLayer);
  if(!ids.length)return [];
  const res=await post('/api/imported-scenes/'+current.id+'/layers/duplicate',{ids,offset,instance:!!opts.instance});
  if(res?.revision)current.revision=res.revision;
  const created=res?.created||[];
  if(!created.length)return [];
  for(let idx=0;idx<created.length;idx++){
   const lyr=created[idx];
   current.items.push(lyr);
   current.layers.push(lyr);
   if(!opts.skipSpawn){
    await window.applySceneLayerPatch?.(lyr,null,{instance:!!opts.instance,sourceLayerId:lyr.instance_of||ids[idx]});
   }
  }
  renderLayers();
  if(opts.select!==false)selectIds(created.map(c=>c.id));
  status(`${opts.instance?'Instanced':'Duplicated'} ${created.length} object(s).`);
  return created;
 }
 // Make unique: the selected objects get their own copy of the object they share (server copies it),
 // and their live meshes their own geometry and materials (view3d.js makeSceneLayerUnique)
 // the objects of these that share their object with another (main level only: a level's objects
 // are its main objects placed again)
 const uniqueCandidates=ids=>{
  const lv=(current?.levels||[]).find(l=>l.id===(current?.active_level||'main'));
  if(lv&&!lv.is_main)return [];
  const layers=current?.layers||[];
  return (ids||[]).filter(id=>{const l=layers.find(x=>x.id===id);return l&&layers.some(x=>x.id!==id&&x.object_id===l.object_id);});
 };
 async function makeSelectedUnique(){
  if(!current?.id)return 0;
  const ids=layerWindow.getSelectedIds().filter(id=>!String(id).startsWith('foliage:'));
  if(!ids.length&&selectedLayer&&!String(selectedLayer).startsWith('foliage:'))ids.push(selectedLayer);
  if(!ids.length)return 0;
  let n=0;
  await run(async()=>{
   const res=await post('/api/imported-scenes/'+current.id+'/layers/make-unique',{ids});
   if(res?.revision)current.revision=res.revision;
   for(const u of res?.updated||[]){
    for(const arr of [current.items,current.layers]){
     const l=(arr||[]).find(x=>x.id===u.id);
     if(l){l.object_id=u.object_id;if(arr===current.layers)l.object=u.object;delete l.instance_of;delete l.is_instance;}
    }
    window.makeSceneLayerUnique?.(u.id,u.object_id,u.object);n++;
   }
   renderLayers();
   status(`Made ${n} object${n===1?'':'s'} unique: ${n===1?'it keeps its':'they keep their'} own geometry and materials.`);
  });
  return n;
 }
 async function duplicateSelected(offset=[3,0,3],opts={}){
  const created=await duplicateSelectedItems(offset,opts);
  return created.length;
 }
 // Cast shadow (right-click on selected objects): they throw a shadow or not, and still receive shadows. Saved
 // with the scene (cast_shadow false), kept in the HTML export, one Ctrl+Z step.
 async function setSelectedCastShadow(on,only=null){
  if(!current?.id)return 0;
  const ids=only||layerWindow.getSelectedIds().filter(id=>!String(id).startsWith('foliage:'));
  if(!only&&!ids.length&&selectedLayer&&!String(selectedLayer).startsWith('foliage:'))ids.push(selectedLayer);
  const sid=current.id,changed=[];
  for(const lid of ids){
   const lyr=(current.layers||[]).find(l=>l.id===lid);
   if(!lyr||(lyr.cast_shadow!==false)===!!on)continue;
   lyr.cast_shadow=!!on;
   const it=(current.items||[]).find(i=>i.id===lid);if(it)it.cast_shadow=!!on;
   changed.push(lid);
  }
  if(!changed.length)return 0;
  window.applySceneLayerShadows?.(current);
  if(!only)window.__rtaUndo?.push?.(()=>{if(current?.id===sid)setSelectedCastShadow(!on,changed);},{tag:'cast-shadow',sceneId:sid});
  const n=changed.length,what=n===1?'1 object':n+' objects';
  status(on?`Shadow back on for ${what}.`:`${what} no longer cast${n===1?'s':''} a shadow (Ctrl+Z to undo).`);
  try{const res=await post('/api/imported-scenes/'+sid+'/layers/batch',{ids:changed,patch:{cast_shadow:!!on}});if(res?.revision&&current?.id===sid)current.revision=res.revision;}
  catch(e){status('Shadow setting not saved: '+e.message);onError(e.message);}
  return n;
 }
 async function mirrorSelected(axis='x'){
  if(!current?.id)return 0;
  const ids=layerWindow.getSelectedIds().filter(id=>!String(id).startsWith('foliage:'));
  if(!ids.length&&selectedLayer&&!String(selectedLayer).startsWith('foliage:'))ids.push(selectedLayer);
  if(!ids.length)return 0;
  const ax=String(axis||'x').toLowerCase();
  for(const lid of ids){
   const lyr=(current.layers||[]).find(l=>l.id===lid);
   if(!lyr)continue;
   const patch=ax==='z'?{mirror_z:!lyr.mirror_z}:ax==='180'?{rotation_deg:((Number(lyr.rotation_deg)||0)+180)%360}:{mirror_x:!lyr.mirror_x};
   applySingleLayerEdit(lyr,patch,{immediate:true});
  }
  status(`Mirrored ${ids.length} object(s) (${ax.toUpperCase()}).`);
  return ids.length;
 }
 async function batchDelete(layerIds=[],foliageIds=[],label='',opts={}){
  if(!current?.id||(!layerIds.length&&!foliageIds.length))return 0;
  const sid=current.id;
  let count=0;
  await run(async()=>{
   const doc=await post('/api/imported-scenes/'+sid+'/layers/batch-delete',{ids:layerIds,foliage_ids:foliageIds});
   const tids=doc.trash_entry_ids||[];
   count=tids.length;
   clearSelection();
   const msg=`Deleted ${count} ${label||'object(s)'} (saved in session trash — press Ctrl+Z to undo).`;
   if(foliageIds?.length){
    await show(doc,true,msg);
   }else{
    current=doc;$('importedSceneName').value=doc.name||'';syncRestoreObjectBtn(doc);
    window.removeSceneLayersLive?.(layerIds);
    renderLayers();
    status(msg);
   }
   if(tids.length&&!opts?.skipUndo){
    window.__rtaUndo?.push?.(()=>{if(current?.id===sid)restoreDeletedObjects(tids);},{tag:'session-trash',sceneId:sid});
   }
   if(tids.length)opts?.onTrash?.(tids,sid);   // the Agent tab keeps them for its own Undo
  });
  return count;
 }
 async function deleteByType(type){
  const {layerIds,foliageIds}=matchLayersByType(type);
  return batchDelete(layerIds,foliageIds,`${roleNames[normType(type)]||type} object(s)`);
 }
 async function deleteByGroup(group){
  const {layerIds,foliageIds}=matchLayersByGroup(group);
  return batchDelete(layerIds,foliageIds,`object(s) in group “${group}”`);
 }
 function openEditorForSelected(initialTab='edit'){
  const ids=layerWindow.getSelectedIds().filter(id=>!String(id).startsWith('foliage:'));
  const lid=ids[0]||(!String(selectedLayer||'').startsWith('foliage:')?selectedLayer:null);
  const layer=(current?.layers||[]).find(l=>l.id===lid);
  if(!layer?.object)return false;
  openObjectEditor(layer.object,{
   initialTab,
   onChange:async(change)=>{
    if(change?.materialValues&&window.applySceneMaterialValues?.(change.materialValues))return;
    if(change?.materialFromObject&&await window.applySceneMaterialFromObject?.(change.materialFromObject).catch(()=>false))return;
    if(Array.isArray(change?.objectIds)&&change.objectIds.length&&window.reloadSceneObject){
     let ok=true;for(const oid of [...new Set(change.objectIds)]){if(!await window.reloadSceneObject(oid).catch(()=>false)){ok=false;break;}}
     if(ok)return;
    }
    if(!change?.all&&await window.reloadSceneObject?.(layer.object.id).catch(()=>false))return;
    await show(await request('/api/imported-scenes/'+current.id),true);
   },
   onSaved:async ids=>{status('Saved '+ids.length+' packaged material(s) for '+layer.name+'.');}
  });
  return true;
 }

 const connect=async()=>{lock(true);$('retryImportedSceneServer').hidden=true;status('Checking imported scene tools…');try{await refreshList();loadSystemClientTypes().catch(()=>{});lock(false);onError('');renderLayers();status('Ready to create a scene or import objects.');}catch(e){status(e.message);onError(e.message);$('retryImportedSceneServer').hidden=false;$('retryImportedSceneServer').disabled=false;}};
 $('retryImportedSceneServer').onclick=connect;connect();
 const api={
  open:async(id,layer)=>{if(busy)throw new Error('Wait for the imported scene operation to finish.');lock(true);try{await show(await request('/api/imported-scenes/'+id),false);if(layer){select(layer);frameLayer(layer);}const sn=document.getElementById('rtaProjectSceneName');if(sn&&current?.name)sn.textContent=current.name;return current;}finally{lock(false);}},
  createScene:async(name)=>{if(busy)throw new Error('Wait for the imported scene operation to finish.');lock(true);try{await flushLayerSaves();const doc=await newScene(name||'New Scene');const sn=document.getElementById('rtaProjectSceneName');if(sn&&doc?.name)sn.textContent=doc.name;return doc;}finally{lock(false);}},
  select,deselect,selectIds,clearSelection,setTransformBtn,applyLayerEdit,
  selectCharacterLayer:()=>{characterLayerActivated=true;renderLayers();select('__character_indicator__',false);layerWindow.open?.();},
  openCharacterStudio,
  setVisibilityFast,hideSelected,hideAll,unhideAll,setTypeVisibility,setGroupVisibility,captureVisibility,restoreVisibility,
  matchLayersByType,matchLayersByGroup,refreshLayerWindow:()=>layerWindow.refresh?.(),
  selectAll,invertSelection,selectByType,selectByGroup,
  moveSelectedToGroup,changeSelectedType,batchRename,duplicateSelected,duplicateSelectedItems,makeSelectedUnique,uniqueCandidates,batchDelete,mirrorSelected,setSelectedCastShadow,deleteByType,deleteByGroup,openEditorForSelected,
  OBJECT_GROUPS,roleNames,normType,defaultGroup,groupLabel,
  getSystemTypes,getClientTypes,loadSystemClientTypes,saveClientTypeToSystem,saveClientTypeToProject,deleteCustomClientType,
  get selected(){return selectedLayer;},
  get selectedIds(){return layerWindow.getSelectedIds();},
  get layers(){return current?.layers||[];},
  get foliage(){return current?.foliage||[];},
  removeSelected:()=>{
   const rawIds=layerWindow.getSelectedIds();
   if(rawIds.includes('__terrain_active__')||selectedLayer==='__terrain_active__'){removeActiveTerrain();}
   const ids=rawIds.filter(id=>!String(id).startsWith('foliage:')&&id!=='__terrain_active__'&&id!=='__character_indicator__');
   if(!ids.length&&selectedLayer&&selectedLayer!=='__terrain_active__'&&selectedLayer!=='__character_indicator__'){
    if(String(selectedLayer).startsWith('foliage:')){const fid=String(selectedLayer).slice(8),grp=(current?.foliage||[]).find(g=>g.id===fid);if(grp)removeFoliageById(fid,grp.name);return;}
    ids.push(selectedLayer);
   }
   if(ids.length&&current)deleteLayersByIds(ids);
  },
  restoreLastDeleted:()=>restoreDeletedObjects(),
  restoreDeleted:entryIds=>restoreDeletedObjects(entryIds),
  get deletedCount(){return Number(current?.deleted_count||0);},
  refresh:()=>current&&run(async()=>show(await request('/api/imported-scenes/'+current.id),true)),
  syncRoadDoc:(doc)=>{if(!doc?.id)return;if(current?.id===doc.id&&current.revision===doc.revision)return;current=doc;$('importedSceneName').value=doc.name||'';syncRestoreObjectBtn(doc);renderLayers();},
  get current(){return current;},
  // resolves once the layer and visibility edits made so far are saved
  whenSaved:async()=>{await flushLayerSaves();if(visSaves.size)await Promise.allSettled([...visSaves]);}
 };
 window.rtaSceneAPI=api;
 return api;
}
