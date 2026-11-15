import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {applySurfaceRelief} from './surface-relief.js';
import {createLayoutWorkflow,layoutInputsReady} from './layout-workflow.js';
const $=id=>document.getElementById(id);
let renderer=null,scene,camera,controls,model,active=false,draftShape=null,draftMaps=null,busy=false,savedSurfaces=[];
const status=text=>$('layoutSurfaceStatus').textContent=text;
const inputs=()=>({image:$('layoutImage').files[0],plane:$('layoutPlane').files[0],shape:draftShape,maps:draftMaps});
async function api(url,options){const r=await fetch(url,options),d=await r.json();if(!r.ok)throw new Error(typeof d.detail==='string'?d.detail:'Layout operation failed.');return d;}
const workflow=createLayoutWorkflow(async()=>{
 const {image,plane,shape,maps}=inputs();if(!layoutInputsReady(inputs()))throw new Error('Choose or generate both a shape and image/maps first.');
 const data=new FormData();if(image)data.append('image',image);else data.append('map_id',maps.id);if(plane)data.append('plane',plane);else data.append('shape_id',shape.id);
 data.append('depth_m',$('layoutDepth').value);data.append('name',$('layoutSurfaceName').value);
 status('Building the textured surface from the selected shape and maps…');
 return api('/api/layout-surfaces',{method:'POST',body:data});
});
function readiness(){
 const ready=layoutInputsReady(inputs()),saved=!!workflow.selected||!!$('layoutSurfaceChoice').value;
 $('buildLayoutSurface').disabled=busy||!ready;$('addLayoutToScene').disabled=busy||!(ready||saved);$('openLayoutSurface').disabled=busy||!$('layoutSurfaceChoice').value;
 $('addLayoutToScene').textContent=workflow.selected?'Add/update surface in scene':ready?'Build & add surface to scene':'Add surface to scene';
 $('layoutSurfaceReady').textContent=workflow.selected?'Textured surface ready. Add it to the current 3D scene or a saved scene.':ready?'Inputs ready. Generate surface, or use Build & add to do both in one step.':'Choose or generate a shape and image/maps, or preview a saved surface.';
}
async function refresh(){
 const [surfaces,scenes]=await Promise.all([api('/api/layout-surfaces'),api('/api/imported-scenes')]);
 const oldSurface=workflow.selected?.id||$('layoutSurfaceChoice').value,oldScene=$('layoutTargetScene').value||'current';savedSurfaces=surfaces.layouts;
 $('layoutSurfaceChoice').replaceChildren(new Option('Choose a saved surface',''),...savedSurfaces.map(l=>new Option(l.name,l.id)));$('layoutSurfaceChoice').value=oldSurface;
 $('layoutTargetScene').replaceChildren(new Option('Current 3D scene · keep existing objects','current'),...scenes.scenes.map(l=>new Option(l.name,l.id)));$('layoutTargetScene').value=[...$('layoutTargetScene').options].some(o=>o.value===oldScene)?oldScene:'current';readiness();
}
function clearPreview(){if(!model)return;scene.remove(model);model.traverse(n=>{n.geometry?.dispose();for(const m of [].concat(n.material||[])){for(const v of Object.values(m))if(v?.isTexture)v.dispose();m.dispose();}});model=null;}
async function preview(item,draft=false){
 if(!draft)workflow.select(item);
 for(const [id,key] of [['layoutColourPreview','colour_url'],['layoutHeightPreview','height_url'],['layoutNormalPreview','normal_url']]){if(item[key])$(id).src=item[key];else $(id).removeAttribute('src');}
 readiness();const host=$('layoutSurfaceViewport');
 if(!renderer){renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));host.append(renderer.domElement);scene=new THREE.Scene();scene.background=new THREE.Color('#24313b');scene.add(new THREE.HemisphereLight(0xffffff,0x687058,2));const sun=new THREE.DirectionalLight(0xffffff,3);sun.position.set(30,40,20);scene.add(sun);camera=new THREE.PerspectiveCamera(45,1,.01,1e6);controls=new OrbitControls(camera,renderer.domElement);new ResizeObserver(()=>{if(!host.clientWidth||!host.clientHeight)return;renderer.setSize(host.clientWidth,host.clientHeight);camera.aspect=host.clientWidth/host.clientHeight;camera.updateProjectionMatrix();}).observe(host);renderer.setAnimationLoop(()=>{if(active){controls.update();renderer.render(scene,camera);}});}
 if(!item.url){clearPreview();status(item.note||'Generated maps ready. Choose a shape to finish.');return;}
 status(draft?'Showing the input shape. Build the surface to apply its maps.':'Loading the textured surface preview…');
 const gltf=await new GLTFLoader().loadAsync(item.url),next=gltf.scene,mats=new Set();next.traverse(n=>{if(n.isMesh)[].concat(n.material).forEach(m=>mats.add(m));});
 for(const m of mats){const r=m.userData?.relief;if(!r)continue;if(r.channel===3)applySurfaceRelief(THREE,m,m.map,r.depth_m,3);else applySurfaceRelief(THREE,m,await gltf.parser.getDependency('texture',r.index),r.depth_m);}
 clearPreview();
 model=next;scene.add(model);const b=new THREE.Box3().setFromObject(model),c=b.getCenter(new THREE.Vector3()),span=Math.max(1,b.getSize(new THREE.Vector3()).length());camera.position.copy(c).add(new THREE.Vector3(span*.5,span*.65,span*.6));controls.target.copy(c);controls.update();status(draft?'Input preview only. Build & add will create the textured surface and place it in 3D.':'Textured surface ready. Add it to a scene below.');
}
const run=async work=>{if(busy)return;busy=true;readiness();$('layoutSurfaceProgress').hidden=false;try{await work();}catch(e){status(e.message);}finally{busy=false;$('layoutSurfaceProgress').hidden=true;readiness();}};
$('buildLayoutSurface').onclick=()=>run(async()=>{workflow.invalidate();const item=await workflow.ensure();await preview(item);await refresh();});
$('layoutSurfaceChoice').onchange=()=>{const item=savedSurfaces.find(l=>l.id===$('layoutSurfaceChoice').value);if(item)workflow.select(item);else workflow.invalidate();readiness();};
$('openLayoutSurface').onclick=()=>run(async()=>{const item=savedSurfaces.find(l=>l.id===$('layoutSurfaceChoice').value);if(!item)throw new Error('Choose a saved surface.');await preview(item);});
$('addLayoutToScene').onclick=()=>run(async()=>{
 let item=workflow.selected||savedSurfaces.find(l=>l.id===$('layoutSurfaceChoice').value);
 if(!item){item=await workflow.ensure();try{await preview(item);}catch(e){status('Surface built. Opening it in the main 3D scene…');}await refresh();}
 const position=['layoutSurfaceX','layoutSurfaceY','layoutSurfaceZ'].map(id=>Number($(id).value));if(position.some(v=>!Number.isFinite(v)))throw new Error('Enter valid X, Y and Z positions.');
 const id=$('layoutTargetScene').value||'current';status('Adding the surface and framing it in the 3D view…');
 if(id==='current'){
  if(!window.addLayoutSurfaceToCurrentScene)throw new Error('The 3D scene tools are still loading. Try again in a moment.');
  await window.addLayoutSurfaceToCurrentScene(item,position);
 }else{
  const target=await api('/api/imported-scenes/'+id),result=await api('/api/imported-scenes/'+id+'/layout-surfaces/'+item.id,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:target.revision,position})});
  if(!window.openImportedSceneById)throw new Error('Surface saved. Open the selected imported scene in 3D.');
  await window.openImportedSceneById(id,result.item_id);window.removeLayoutSurface?.(item.id);
 }
 status('Surface added at '+position.map(n=>n.toFixed(2)).join(', ')+' m and framed in 3D. Increase Y if it overlaps existing ground.');renderSceneSurfaces();
});
function invalidate(){workflow.invalidate();$('layoutSurfaceChoice').value='';readiness();}
for(const id of ['layoutDepth','layoutSurfaceName'])$(id).addEventListener('input',invalidate);
$('layoutImage').addEventListener('change',()=>{draftMaps=null;invalidate();generatedNote();});$('layoutPlane').addEventListener('change',()=>{draftShape=null;invalidate();generatedNote();});
document.querySelector('[data-tab="layout"]').addEventListener('click',()=>{active=true;refresh().catch(e=>status(e.message));});document.querySelectorAll('.tab').forEach(t=>t.addEventListener('click',()=>active=t.dataset.tab==='layout'));
function generatedNote(){$('layoutGeneratedInputs').textContent='Shape: '+(draftShape?'exact outline of the model':'upload a plane')+' · Texture: '+(draftMaps?'one parallax texture (colour + height) baked from the model':'upload an image');}
// Baked maps keep the model's real height: show it at that depth unless the user changes it.
function useBakedDepth(result){if(!(result?.relief_m>=0))return;const depth=Math.min(10,Math.round(result.relief_m*1000)/1000);$('layoutDepth').value=depth;}
async function showDraft(){invalidate();generatedNote();await preview({...draftMaps,url:draftShape?.url},true);}
const scenePanel=document.createElement('section');scenePanel.className='panel';scenePanel.hidden=true;scenePanel.innerHTML='<div class="panel-h">Layout surfaces in this view</div><div class="panel-b" data-list></div>';document.querySelector('#pane-view3d > aside').append(scenePanel);
function renderSceneSurfaces(){const items=window.layoutSurfacesInView?.()||[],list=scenePanel.querySelector('[data-list]');scenePanel.hidden=!items.length;list.replaceChildren();for(const item of items){const row=document.createElement('div'),name=document.createElement('p');name.textContent=item.name;row.append(name);for(const [label,action] of [['Frame',()=>window.frameLayoutSurface(item.id)],['Remove',()=>{window.removeLayoutSurface(item.id);renderSceneSurfaces();}]]){const b=document.createElement('button');b.className='btn secondary';b.textContent=label;b.onclick=action;row.append(b);}list.append(row);}}
addEventListener('layout-surfaces-changed',renderSceneSurfaces);readiness();

$('importLayoutGeometry').onclick=()=>{
 const dialog=document.createElement('dialog');dialog.className='studio-dialog';dialog.setAttribute('aria-label','Generate layout shape and maps');
 dialog.innerHTML=`<header><h2>Import geometry · generate shape and maps</h2><button data-close>×</button></header><div class="studio-body"><section class="studio-controls"><label>Full geometry with materials<input data-file type="file" accept=".glb,.fbx,.obj"></label><p class="hint">Use an embedded-texture GLB for reliable materials. FBX is converted through Blender when installed. The original is preserved. The output shape is flat with a small number of faces.</p><label>Texture resolution<select data-resolution><option>512</option><option>1024</option><option selected>2048</option><option>4096</option></select></label><label><input data-holes type="checkbox"> Keep interior holes (courtyards) in the outline</label><label>Height cap above the ground (m, 0 = automatic)<input data-cap type="number" min="0" max="500" step="0.1" value="0"></label><p class="hint">Parallax shows shallow relief well. Automatic caps heights so a few trees or poles do not flatten everything else; tall objects are best kept as real 3D objects.</p><p class="hint">The plane takes the model's exact outline from its own edges: no decimation or simplification. Everything inside, including height, is baked into one parallax texture.</p><button data-generate class="primary">Generate</button><progress data-progress max="1" value="0" style="width:100%;margin-top:12px"></progress><p data-status role="status"></p><div class="studio-list"><button data-create class="primary" disabled>Create parallax surface</button><button data-shape disabled>Import shape</button><button data-map disabled>Import texture</button><button data-both disabled>Import both</button></div><p class="hint">Create parallax surface builds the outline plane with its texture in one step. You can also pair the outline with your own image, or the texture with your own plane.</p></section><section class="studio-view" style="padding:16px;overflow:auto"><h3>Baked colour inside the outline</h3><img data-colour alt="The model seen from above" style="max-width:100%;max-height:50vh;object-fit:contain;background:#344e5b"><div class="studio-pair"><figure>Height (texture alpha)<img data-height style="width:100%"></figure><figure>Shading derived from height<img data-normal style="width:100%"></figure></div><p data-stats></p></section></div>`;
 const at=s=>dialog.querySelector(s);document.body.append(dialog);dialog.showModal();let result=null,running=false,closed=false;
 const close=()=>{if(running)return;closed=true;dialog.close();dialog.remove();};at('[data-close]').onclick=close;dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
 at('[data-generate]').onclick=async()=>{const file=at('[data-file]').files[0];if(!file){at('[data-status]').textContent='Choose the full geometry file first.';return;}running=true;at('[data-generate]').disabled=true;for(const id of ['create','shape','map','both'])at('[data-'+id+']').disabled=true;try{const data=new FormData();data.append('file',file);data.append('resolution',at('[data-resolution]').value);data.append('keep_holes',at('[data-holes]').checked?'true':'false');data.append('height_cap_m',at('[data-cap]').value||'0');let job=await api('/api/layout-geometry',{method:'POST',body:data});while(job.state==='running'&&!closed){at('[data-status]').textContent=job.message;at('[data-progress]').value=job.progress;await new Promise(resolve=>setTimeout(resolve,700));job=await api('/api/layout-geometry/'+job.id);}if(job.state!=='ready')throw new Error(job.message);result=job.result;at('[data-progress]').value=1;for(const id of ['colour','height','normal'])at('[data-'+id+']').src=result[id+'_url'];at('[data-stats]').textContent=result.input_triangles.toLocaleString()+' source triangles → a flat plane of '+result.output_triangles.toLocaleString()+' triangles · '+result.width_m.toFixed(2)+' × '+result.depth_m.toFixed(2)+' m · texture '+result.map_size.join(' × ')+' ('+((result.texture_pixel_m||0)*100).toFixed(1)+' cm per pixel). '+result.note;at('[data-status]').textContent='Create the parallax surface, or bring the outline/texture into Layout separately.';for(const id of ['create','shape','map','both'])at('[data-'+id+']').disabled=false;}catch(e){at('[data-status]').textContent=e.message;}finally{running=false;at('[data-generate]').disabled=false;}};
 async function importing(shape,maps){if(!result)return;if(shape){draftShape=result;$('layoutPlane').value='';}if(maps){draftMaps=result;$('layoutImage').value='';useBakedDepth(result);}close();try{await showDraft();}catch(e){$('layoutSurfaceStatus').textContent='Generated inputs selected. 3D preview unavailable: '+e.message;}}
 at('[data-create]').onclick=async()=>{if(!result)return;draftShape=draftMaps=result;$('layoutPlane').value='';$('layoutImage').value='';useBakedDepth(result);generatedNote();close();await run(async()=>{workflow.invalidate();const item=await workflow.ensure();await preview(item);await refresh();status('Parallax surface ready: the exact outline with one colour+height texture, '+$('layoutDepth').value+' m deep. Add it to a scene below.');});};
 at('[data-shape]').onclick=()=>importing(true,false);at('[data-map]').onclick=()=>importing(false,true);at('[data-both]').onclick=()=>importing(true,true);
};
