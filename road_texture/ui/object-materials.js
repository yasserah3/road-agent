import {applyOriginalMaterialValues} from './original-material-values.js';
import {openOriginalSlotEditor,originalSlotAdapter} from './original-slot-editor.js';
import {uploadModel,discardUpload} from './model-upload.js';
import * as THREE from 'three';
import {GLTFLoader} from './gltf-loader.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {createLocalMaterialEditor,PLAIN,refreshLocalMaterial} from './local-materials.js';
import {openMaterialNodes} from './material-nodes.js';
import {applyHeightBump} from './packed-relief.js';

export async function materialRequest(url,options){const r=await fetch(url,options);const d=await r.json();if(!r.ok)throw new Error(typeof d.detail==='string'?d.detail:JSON.stringify(d.detail));return d;}
const post=(url,data)=>materialRequest(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
const channels=['base_color','specular','roughness','glossiness','metallic','ambient_occlusion','opacity','normal','height'];
export function mountObjectMaterials(host,object,{onChange=()=>{},onClose=()=>{}}={}){
 const local=object.root?createLocalMaterialEditor(THREE,object.root):null;
 host.innerHTML=`<div class="studio-body"><section class="studio-controls"><h3>Object material slots</h3><div data-slots class="studio-list"></div><div class="studio-actions"><button data-reset title="Back to the material the model came with. If that was not saved with the HTML, the slot becomes plain white.">Restore original slot</button><button data-plain title="A white principled material with no images, so a new material starts from a clean slate.">Plain white</button><button data-original title="Apply this replacement to every object sharing this original source material.">Apply to original material</button><button data-unique title="Give this slot its own copy of its library material, so editing it changes only this object.">Make unique for this object</button><button data-nodes title="Open the selected slot's material in the node editor.">Edit nodes</button></div><label style="display:flex;align-items:center;gap:6px;margin:8px 0 4px;font-size:12px"><input type="checkbox" data-apply-all-instances> Apply to all instances sharing this material</label><h3>Material library</h3><div class="studio-actions"><button data-standard>Import standard material</button><button data-udim>Import UDIM material</button></div><div data-library class="material-library"></div></section><section class="studio-view"><div data-viewport class="studio-canvas" aria-label="Material assignment 3D preview"></div><div style="padding:12px"><label><input type="checkbox" data-highlight checked> Highlight parts assigned to the selected slot</label><p class="hint">Click a slot to highlight its geometry, then choose a library material. Assignments are saved to this object and included in scene and HTML exports.</p></div></section></div><p class="studio-status" data-status role="status"></p>`;
 const $=s=>host.querySelector(s);let catalog,slot,root,rootShared=false,renderer,rendererLease=null,controls,scene,camera,observer,closed=false,busy=false,applyAllInstances=false;
 $('[data-apply-all-instances]').onchange=()=>{applyAllInstances=!!$('[data-apply-all-instances]').checked;};
 const status=t=>$('[data-status]').textContent=t;
 const originals=new Map();
 function disposeRoot(){if(!root)return;scene?.remove(root);const textures=new Set(),materials=new Set(),geometries=new Set();root.traverse(n=>{if(n.geometry)geometries.add(n.geometry);for(const m of [].concat(n.material||[])){materials.add(m);for(const v of Object.values(m))if(v?.isTexture)textures.add(v);}});if(!local&&!rootShared)textures.forEach(t=>t.dispose());materials.forEach(m=>m.dispose());if(!rootShared)geometries.forEach(g=>g.dispose());originals.clear();root=null;}
 function highlight(){if(!root)return;root.traverse(n=>{for(const m of [].concat(n.material||[])){if(!originals.has(m))originals.set(m,{color:m.emissive?.clone(),intensity:m.emissiveIntensity});const o=originals.get(m);if(m.emissive){m.emissive.copy(o.color);m.emissiveIntensity=o.intensity;if($('[data-highlight]').checked&&(m.userData.preview_slot??n.geometry?.userData.material_slot)===slot){m.emissive.set('#067dc5');m.emissiveIntensity=1.1;}}}});}
 async function preview(fromScene=false){if(!renderer||closed)return;const shared=(fromScene||local)&&(object.root||window.sceneObjectRoot?.(object.id));const loaded=shared?{scene:shared.clone(true)}:local?{scene:local.preview()}:await new GLTFLoader().loadAsync(catalog.url+'?revision='+catalog.revision);if(closed)return;if(!local&&loaded.parser){const mats=new Set();loaded.scene.traverse(n=>{if(n.isMesh)[].concat(n.material).forEach(m=>mats.add(m));});await Promise.all([...mats].map(m=>applyHeightBump(m,loaded.parser)));if(closed)return;}disposeRoot();root=loaded.scene;rootShared=!!shared;if(shared||!local)root.traverse(n=>{if(n.isMesh){n.material=Array.isArray(n.material)?n.material.map(m=>m.clone()):n.material.clone();}});if(shared)root.traverse(n=>{for(const m of [].concat(n.material||[])){const original=catalog.slots.find(s=>s.original_key===m.userData?.original_material?.key);if(original)m.userData.preview_slot=original.id;}});scene.add(root);highlight();const b=new THREE.Box3().setFromObject(root),c=b.getCenter(new THREE.Vector3()),r=Math.max(2,b.getSize(new THREE.Vector3()).length());camera.position.copy(c).add(new THREE.Vector3(.7*r,.5*r,.8*r));controls.target.copy(c);controls.update();}
 function slots(){const host=$('[data-slots]');host.replaceChildren();for(const s of catalog.slots){const b=document.createElement('button');b.type='button';b.textContent=s.name+' · '+s.pieces+' parts'+(s.replacement===PLAIN?' · plain white':s.replacement?' · replaced':'');b.setAttribute('aria-pressed',String(s.id===slot));b.onclick=()=>{slot=s.id;slots();highlight();};host.append(b);} $('[data-reset]').disabled=$('[data-plain]').disabled=slot===undefined;const selected=catalog.slots.find(x=>x.id===slot);$('[data-original]').disabled=!selected?.replacement||!!local&&!selected?.original_key;const r=current();$('[data-unique]').disabled=!r;$('[data-nodes]').disabled=!r&&(!selected||selected.id<0||!!selected.replacement||selected.original_saved===false);$('[data-nodes]').textContent=r?'Edit nodes':'Edit original slot';}
 function current(){const s=catalog?.slots.find(x=>x.id===slot);return s&&/^[a-f0-9]{12}$/.test(s.replacement||'')?s.replacement:null;}
 async function assign(mid){if(busy||slot===undefined)return;busy=true;try{status('Saving material assignment…');const selected=catalog?.slots.find(x=>x.id===slot);const meta=local&&mid?(mid===PLAIN?PLAIN:(await materialRequest('/api/object-materials')).materials.find(m=>m.id===mid)):null;catalog=local?await local.assign(slot,meta):await post('/api/objects/'+object.id+'/materials/'+slot,{material_id:mid,revision:catalog.revision});slots();status('Saved. Updating the preview…');await preview();if(applyAllInstances&&mid&&!$('[data-original]').disabled){status('Applying to all instances sharing this material…');const result=local?await local.applyOriginal(slot):await runOriginalJob(await post('/api/objects/'+object.id+'/materials/'+slot+'/apply-original',{revision:catalog.revision}));catalog=local?local.catalog():result;slots();await preview();await onChange({materialFromObject:{objectId:object.id,slot,originalKey:selected?.original_key,all:true},objectIds:result.object_ids||[],all:true});status('Material saved and applied to '+(result.object_ids?.length??result.count)+' object(s) sharing this material.');}else{status('Saved. Updating this object in the scene…');await onChange({materialFromObject:{objectId:object.id,slot,originalKey:selected?.original_key,all:false}});status('Material saved. Scene uses the new assignment.');}}catch(e){status(e.message);}finally{busy=false;}}
 async function library(){const data=await materialRequest('/api/object-materials');$('[data-library]').replaceChildren();for(const m of data.materials){
  // Click assigns, double-click opens the node view, × removes the material from the library.
  const card=document.createElement('div'),b=document.createElement('button'),img=document.createElement('img'),label=document.createElement('span'),remove=document.createElement('button');card.className='material-card';card.style.position='relative';
  img.src=m.thumb;img.alt='';label.textContent=m.name+' · '+m.kind;b.append(img,label);b.title='Click to assign · double-click to view its nodes';let clickTimer=null;
  b.onclick=()=>{clearTimeout(clickTimer);clickTimer=setTimeout(()=>assign(m.id),280);};
  b.ondblclick=e=>{e.preventDefault();clearTimeout(clickTimer);openNodes(m);};
  remove.textContent='×';remove.title='Remove '+m.name+' from the library';remove.setAttribute('aria-label','Remove '+m.name);remove.style.cssText='position:absolute;top:4px;right:4px;width:24px;height:24px;padding:0;line-height:20px;border-radius:12px';
  remove.onclick=e=>{e.stopPropagation();removeMaterial(m);};
  card.append(b,remove);$('[data-library]').append(card);}}
async function removeMaterial(m){
 if(busy)return;if(!confirm('Remove “'+m.name+'” from the material library?'))return;busy=true;
 try{
  let response=await fetch('/api/object-materials/'+m.id,{method:'DELETE'});
  if(response.status===409){const used=(await response.json()).detail,names=(used.objects||[]).map(o=>'• '+o.name+' ('+o.slots+' slot'+(o.slots===1?'':'s')+')').join('\n');
   if(!confirm('“'+m.name+'” is assigned to:\n'+names+'\n\nRemove it anyway? Those slots go back to their original material.')){status('Material kept.');return;}
   response=await fetch('/api/object-materials/'+m.id+'?force=true',{method:'DELETE'});}
  const result=await response.json();if(!response.ok)throw new Error(typeof result.detail==='string'?result.detail:'Could not remove the material.');
  await library();
  if(!local&&result.restored?.some(o=>o.id===object.id)){catalog=await materialRequest('/api/objects/'+object.id+'/materials');slots();await preview();await onChange();}
  status('Removed '+m.name+' from the library'+(result.restored?.length?'; '+result.restored.length+' object'+(result.restored.length===1?'':'s')+' went back to the original material':'')+'.');
 }catch(e){status(e.message);}finally{busy=false;}
}
 // Node editor saves change the library material everywhere: refresh what this window shows.
 function openNodes(m){openMaterialNodes(m,{onSaved:async result=>{await library();await refreshLocalMaterial(result.material);if(local)catalog=local.catalog();else if(result.objects.includes(object.id))catalog=await materialRequest('/api/objects/'+object.id+'/materials');slots();await preview();await onChange();status('Material saved: '+(result.objects.length+(local?1:0)?'objects using it were updated.':'no objects use it yet.'));}});}
 async function edit(){const mid=current();if(!mid){await editOriginal();return;}const m=(await materialRequest('/api/object-materials')).materials.find(x=>x.id===mid);if(m)openNodes(m);else status('That material is no longer in the library.');}
 async function unique(){const mid=current();if(!mid||busy)return;try{const copy=await post('/api/object-materials/'+mid+'/duplicate',{});await library();await assign(copy.id);status('This slot now has its own copy, “'+copy.name+'”. Editing it changes only this object.');}catch(e){status(e.message);}}
 async function importing(kind){const result=await importMaterial(kind);if(result){await library();status('Imported '+result.name+'. Choose its card to assign it to the selected slot.');}}
 async function applyOriginal(){if(busy||slot===undefined)return;busy=true;try{status('Updating objects sharing the original material…');const selected=catalog?.slots.find(x=>x.id===slot);const result=local?await local.applyOriginal(slot):await runOriginalJob(await post('/api/objects/'+object.id+'/materials/'+slot+'/apply-original',{revision:catalog.revision}));catalog=local?local.catalog():result;slots();await preview();await onChange({materialFromObject:{objectId:object.id,slot,originalKey:selected?.original_key,all:true},objectIds:result.object_ids||[],all:true});status('Applied to '+(result.object_ids?.length??result.count)+' objects sharing the original material.');}catch(e){status(e.message);}finally{busy=false;}}
 $('[data-original]').onclick=applyOriginal;
 // The server updates every matching object in the background; follow its progress.
 async function runOriginalJob(start){if(!start.total)throw new Error('No other saved object uses this original material.');for(;;){await new Promise(r=>setTimeout(r,700));const r=await fetch('/api/object-material-jobs/'+start.job),job=await r.json();if(!r.ok)throw new Error(job.detail||'Lost track of the material update.');if(job.state==='done')return job.result;if(job.state==='failed')throw new Error(job.error||'The material update failed. Nothing was changed.');status(`Updating objects sharing the original material… ${job.done} / ${job.total}`);}}

 async function editOriginal(){
  const selected=catalog?.slots.find(x=>x.id===slot);if(!selected||selected.replacement||selected.original_saved===false)return;
  const patch=(values,all=applyAllInstances)=>({...(all&&selected.original_key?{}:{objectId:object.id}),slot,originalKey:selected.original_key,values,all});
  const previewValues=(values,all=applyAllInstances)=>{if(root){const change=patch(values,false);delete change.objectId;delete change.originalKey;applyOriginalMaterialValues(THREE,root,change);originals.clear();highlight();}if(local){const change=patch(values,all);if(!all)delete change.objectId;applyOriginalMaterialValues(THREE,object.root,change);}else window.applySceneMaterialValues?.(patch(values,all));};
  await openOriginalSlotEditor(object,slot,{local:local?originalSlotAdapter(local,slot):null,applyAll:applyAllInstances,onApplyAllChange:v=>{applyAllInstances=v;$('[data-apply-all-instances]').checked=v;},onPreview:previewValues,onSaved:async result=>{catalog=local?local.catalog():await materialRequest('/api/objects/'+object.id+'/materials');slots();const useAll=result.apply_all??applyAllInstances;if(result.values_only){previewValues(result.values,useAll);await onChange({materialValues:patch(result.values,useAll)});}else{await preview();await onChange({materialFromObject:{objectId:object.id,slot,originalKey:selected.original_key,all:useAll},...(useAll?{objectIds:result.object_ids||[],all:true}:{})});}}});
 }
 async function restoreOriginal(){
  if(busy||slot===undefined)return;
  const selected=catalog?.slots.find(x=>x.id===slot);
  if(slot<0||local&&selected?.original_saved===false){await assign(null);return;}
  busy=true;try{status('Restoring original material…');let res=null;if(local){local.resetOriginal(slot);catalog=local.catalog();}else{res=await post('/api/objects/'+object.id+'/materials/'+slot+'/original/reset',{revision:catalog.revision,apply_all:applyAllInstances});catalog=await materialRequest('/api/objects/'+object.id+'/materials');}slots();await preview();await onChange({materialFromObject:{objectId:object.id,slot,originalKey:selected?.original_key,all:applyAllInstances},...(applyAllInstances&&res?{objectIds:res.object_ids||[],all:true}:{})});status(applyAllInstances&&(res?.applied_count||1)>1?`Original material restored on ${res.applied_count} instances.`:'Original material restored.');}catch(e){status(e.message);}finally{busy=false;}
 }
 $('[data-standard]').onclick=()=>importing('standard');$('[data-udim]').onclick=()=>importing('udim');$('[data-reset]').onclick=restoreOriginal;$('[data-plain]').onclick=()=>assign(PLAIN);$('[data-unique]').onclick=unique;$('[data-nodes]').onclick=edit;$('[data-highlight]').onchange=highlight;
 function close(){if(busy)return;closed=true;renderer?.setAnimationLoop(null);observer?.disconnect();controls?.dispose();disposeRoot();if(rendererLease)rendererLease.release();else{renderer?.dispose();renderer?.forceContextLoss();}onClose();}
 (async()=>{try{catalog=local?local.catalog():await materialRequest('/api/objects/'+object.id+'/materials');slot=catalog.slots[0]?.id;slots();await library();try{const hostEl=$('[data-viewport]');if(object.root||window.sceneObjectRoot?.(object.id))rendererLease=window.borrowSceneRenderer?.();renderer=rendererLease?.renderer||new THREE.WebGLRenderer({antialias:true});hostEl.append(renderer.domElement);renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));scene=new THREE.Scene();scene.background=new THREE.Color('#182f3e');scene.add(new THREE.HemisphereLight(0xffffff,0x59626b,2));const light=new THREE.DirectionalLight(0xffffff,3);light.position.set(30,50,20);scene.add(light);camera=new THREE.PerspectiveCamera(45,1,.01,1e7);controls=new OrbitControls(camera,renderer.domElement);controls.minDistance=.01;observer=new ResizeObserver(()=>{if(!hostEl.clientWidth||!hostEl.clientHeight)return;renderer.setSize(hostEl.clientWidth,hostEl.clientHeight);camera.aspect=hostEl.clientWidth/hostEl.clientHeight;camera.updateProjectionMatrix();});observer.observe(hostEl);renderer.setAnimationLoop(()=>{if(!closed){controls.update();renderer.render(scene,camera);}});await preview(true);status('Select a slot. Edit original slot changes its inputs; choose a library material to replace it.');}catch(e){status('3D preview unavailable: '+e.message+'. Material slots and importing remain available.');}}catch(e){status(e.message);}})();
 return {dispose:close,get busy(){return busy;}};
}
export async function openObjectMaterials(object,{onChange=()=>{}}={}){
 const dialog=document.createElement('dialog');dialog.className='studio-dialog';dialog.setAttribute('aria-label','Object materials');
 dialog.innerHTML=`<header><h2>Materials · <span data-name></span></h2><button data-close aria-label="Close materials">×</button></header><div data-mount></div>`;
 dialog.querySelector('[data-name]').textContent=object.name||object.id;document.body.append(dialog);dialog.showModal();
 const inst=mountObjectMaterials(dialog.querySelector('[data-mount]'),object,{onChange,onClose:()=>{dialog.close();dialog.remove();}});
 dialog.querySelector('[data-close]').onclick=()=>inst.dispose();
 dialog.addEventListener('cancel',e=>{e.preventDefault();inst.dispose();});
}

export function importMaterial(kind='standard'){
 return new Promise(resolve=>{
 const d=document.createElement('dialog');d.className='studio-dialog';d.style.width='1000px';d.innerHTML=`<header><h2>Import ${kind==='udim'?'UDIM':'standard'} material</h2><button data-close>×</button></header><label>Material name<input data-name value="Imported material"></label><label>Choose all maps together<input data-files type="file" multiple accept=".png,.jpg,.jpeg,.tif,.tiff,.tga,.bmp,.webp"></label><p class="hint">Names assign base colour, specular, roughness or glossiness, AO, opacity and normal. Review the detected channels, normal convention and UDIM tile numbers before importing. Unsupported image encodings must be converted to PNG or TIFF.</p><div style="max-height:48vh;overflow:auto"><table class="material-maps"><thead><tr><th>Filename</th><th>Channel</th><th>Tile</th><th>Normal convention</th></tr></thead><tbody data-maps></tbody></table></div><div class="studio-actions"><button data-import class="primary">Create material</button><button data-cancel>Cancel</button></div><p data-status role="status"></p>`;const $=s=>d.querySelector(s);document.body.append(d);d.showModal();let files=[],items=[],busy=false;
 const end=value=>{if(busy)return;d.close();d.remove();resolve(value);};$('[data-close]').onclick=$('[data-cancel]').onclick=()=>end(null);d.addEventListener('cancel',e=>{e.preventDefault();end(null);});
 $('[data-files]').onchange=async()=>{try{files=[...$('[data-files]').files];const p=await post('/api/object-materials/recognize',{kind,filenames:files.map(f=>f.name)});items=p.maps;$('[data-maps]').replaceChildren();items.forEach((item,i)=>{const tr=document.createElement('tr'),name=document.createElement('td'),channel=document.createElement('select'),tile=document.createElement('input'),normal=document.createElement('select');name.textContent=files[i].name;channel.append(new Option('Choose channel',''),new Option('Ignore this file','ignore'),...channels.map(c=>new Option(c.replaceAll('_',' '),c)));channel.value=item.channel||'';channel.onchange=()=>item.channel=channel.value;tile.type='number';tile.min=1001;tile.max=1999;tile.value=item.tile||1001;tile.disabled=kind!=='udim';tile.oninput=()=>item.tile=Number(tile.value);normal.append(new Option('Choose convention',''),new Option('OpenGL','opengl'),new Option('DirectX','directx'));normal.value=item.normal_convention||'';normal.onchange=()=>item.normal_convention=normal.value;for(const el of [channel,tile,normal]){const td=document.createElement('td');td.append(el);tr.append(td);}tr.prepend(name);$('[data-maps]').append(tr);});$('[data-status]').textContent=p.warnings.join(' ');}catch(e){$('[data-status]').textContent=e.message;}};
 $('[data-import]').onclick=async()=>{if(busy)return;busy=true;$('[data-import]').disabled=true;const uploaded=[];try{if(!files.length)throw new Error('Choose material maps first.');const body=new FormData();const included=items.map((item,i)=>({item,file:files[i]})).filter(({item})=>item.channel!=='ignore');if(!included.length)throw new Error('Choose at least one map channel.');if(included.length>128)throw new Error('Import at most 128 maps at a time.');if(included.some(({file})=>file.size>64*1048576))throw new Error('Use maps below 64 MB each.');for(const [i,{file}] of included.entries()){const id=await uploadModel(file,p=>$('[data-status]').textContent='Uploading map '+(i+1)+' / '+included.length+' · '+Math.round(p*100)+'%');uploaded.push(id);}body.append('upload_ids',JSON.stringify(uploaded));body.append('kind',kind);body.append('name',$('[data-name]').value);body.append('assignments',JSON.stringify(included.map(({item})=>item)));$('[data-status]').textContent='Creating PBR maps and UDIM atlas…';const result=await materialRequest('/api/object-materials',{method:'POST',body});busy=false;end(result);}catch(e){$('[data-status]').textContent=e.message;}finally{await Promise.all(uploaded.map(discardUpload));busy=false;$('[data-import]').disabled=false;}};
 });
}
window.openObjectMaterials=openObjectMaterials;

export function mountObjectMaterialPackage(host,object,{onSaved=()=>{},onClose=null}={}){
 host.innerHTML=`<div style="padding:14px;display:flex;flex-direction:column;gap:12px">
   <p class="hint" style="margin:0">Optional: upload or pick standard or UDIM materials to bundle with this object. Clients can swap between the original material and these packaged options in the exported HTML Client Editor.</p>
   <div class="studio-actions"><button type="button" data-standard>Import standard material</button><button type="button" data-udim>Import UDIM material</button></div>
   <div data-library class="material-library" style="max-height:46vh;overflow:auto"></div>
   <p class="studio-status" data-status role="status" style="margin:0"></p>
   <div class="studio-actions" style="justify-content:flex-end">${onClose?'<button type="button" data-cancel>Cancel</button>':''}<button type="button" data-save class="primary">Save package</button></div>
 </div>`;
 const $=s=>host.querySelector(s);
 const selected=new Set(Array.isArray(object.properties?.material_package)?object.properties.material_package:[]);
 let busy=false;const status=t=>$('[data-status]').textContent=t;
 const close=()=>{if(busy)return;onClose?.();};
 if($('[data-cancel]'))$('[data-cancel]').onclick=close;
 async function renderLibrary(){
  const data=await materialRequest('/api/object-materials');const lib=$('[data-library]');lib.replaceChildren();
  if(!data.materials.length){const empty=document.createElement('p');empty.className='hint';empty.textContent='No materials in library yet. Import a standard or UDIM material above.';lib.append(empty);return;}
  for(const m of data.materials){
   const card=document.createElement('label');card.className='material-card';card.style.cssText='display:flex;flex-direction:column;align-items:stretch;gap:6px;cursor:pointer;padding:8px';
   const top=document.createElement('div');top.style.cssText='display:flex;align-items:center;gap:6px';
   const check=document.createElement('input');check.type='checkbox';check.checked=selected.has(m.id);
   check.onchange=()=>{if(check.checked)selected.add(m.id);else selected.delete(m.id);};
   const title=document.createElement('span');title.textContent=m.name+' · '+m.kind;title.style.fontSize='12px';
   top.append(check,title);
   const img=document.createElement('img');img.src=m.thumb;img.alt='';img.style.cssText='width:100%;height:72px;object-fit:cover;border-radius:4px';
   card.append(img,top);lib.append(card);
  }
 }
 async function addNew(kind){
  if(busy)return;const created=await importMaterial(kind);if(!created)return;
  selected.add(created.id);await renderLibrary();status('Added “'+created.name+'” to this object\'s material package.');
 }
 $('[data-standard]').onclick=()=>addNew('standard');
 $('[data-udim]').onclick=()=>addNew('udim');
 $('[data-save]').onclick=async()=>{
  if(busy)return;busy=true;$('[data-save]').disabled=true;
  try{
   status('Saving material package…');const ids=[...selected];
   const nextProps={...(object.properties||{}),material_package:ids};
   await post('/api/objects/'+object.id,{properties:nextProps});
   object.properties=nextProps;
   await onSaved(ids);
   status('Saved '+ids.length+' packaged material(s) for '+(object.name||object.id)+'.');
   busy=false;onClose?.();
  }catch(e){status(e.message);busy=false;$('[data-save]').disabled=false;}
 };
 (async()=>{try{await renderLibrary();status(selected.size?selected.size+' material(s) packaged with this object.':'No materials packaged yet.');}catch(e){status(e.message);}})();
 return {dispose:()=>{}};
}
export async function openObjectMaterialPackage(object,{onSaved=()=>{}}={}){
 const d=document.createElement('dialog');d.className='studio-dialog';d.style.width='760px';
 d.innerHTML=`<header><h2>Material package · <span data-name></span></h2><button data-close aria-label="Close material package">×</button></header><div data-mount></div>`;
 d.querySelector('[data-name]').textContent=object.name||object.id;document.body.append(d);d.showModal();
 const close=()=>{d.close();d.remove();};
 d.querySelector('[data-close]').onclick=close;d.addEventListener('cancel',e=>{e.preventDefault();close();});
 mountObjectMaterialPackage(d.querySelector('[data-mount]'),object,{onSaved,onClose:close});
}
window.openObjectMaterialPackage=openObjectMaterialPackage;
