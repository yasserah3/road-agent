import {importSceneFile} from './model-upload.js';
import {request,post,linkOriginal,importHTMLCopy,updateProject,viewerURL,ensureOriginalPermission,fillProjectChoice,listProjects} from './html-project-api.js';
import {reviewSceneImport} from './imported-scene-editor.js';
import {openObjectMaterials} from './object-materials.js';
import {openBuildingFloors} from './building-import.js';

export function setupHTMLStudio(adapter){
 const section=document.createElement('section');
 section.className='panel html-studio';
 section.innerHTML=`
 <div class="panel-h">Linked HTML</div>
 <div class="panel-b">
   <p class="html-help">Merge an exported HTML into this scene. Existing objects stay in place; positions use world-space metres.</p>
   <div class="html-group">
     <h3>1. Open a file</h3><div data-loading hidden><progress style="width:100%" aria-label="HTML import progress"></progress><p data-load-note class="html-help" role="status"></p></div>
     <button class="btn" data-link>Import & link HTML…</button>
     <details class="html-details"><summary>Other ways to open</summary>
       <button class="btn secondary" data-copy>Import a working copy…</button>
       <label>Saved HTML projects<select data-project></select></label>
       <button class="btn secondary" data-open>Merge selected project</button>
     </details>
     <input data-file type="file" accept=".html" hidden>
   </div>
   <div data-editor hidden>
     <div class="html-group">
       <h3>2. Edit the scene</h3>
       <details class="html-details"><summary>Add to this scene</summary>
         <button class="btn secondary" data-add>Import objects…</button>
         <button class="btn secondary" data-road>Add road from system</button>
       </details>
       <input data-object-file type="file" accept=".glb,.fbx,.obj" hidden>
       <label>Selected object<select data-objects></select></label>
       <p data-empty class="html-help" hidden>No objects in this scene. Use “Add to this scene” to import one.</p>
       <div data-object-editor hidden>
         <div class="html-object-actions">
           <button class="btn secondary" data-frame>Frame object</button>
           <button class="btn secondary" data-materials>Materials…</button>
         </div>
         <details class="html-details" data-building><summary>Building settings</summary>
           <p class="html-help">Edit building information, apartments and floor boundaries.</p>
           <button class="btn secondary" data-properties>Building info &amp; units…</button>
           <button class="btn secondary" data-floors>Floors &amp; units…</button>
         </details>
         <details class="html-details"><summary>Position &amp; scale</summary>
           <label>Object name<input data-name></label>
           <div class="html-fields">${['X (m)','Y (m)','Z (m)','Rotation (°)','Scale'].map((n,i)=>`<label>${n}<input data-transform="${i}" type="number" step="any"></label>`).join('')}</div>
         </details>
         <details class="html-details html-remove"><summary>Remove object</summary>
           <button class="btn secondary" data-delete>Delete selected object</button>
           <p class="html-help">Saved to the file when you choose Save HTML.</p>
         </details>
       </div>
       <details class="html-details"><summary>Included skies</summary>
         <p class="html-help">Choose which skies to keep. Add more using Export skies above. Physical sky is always included.</p>
         <div data-skies></div>
       </details>
     </div>
     <div class="html-group">
       <h3>3. Save &amp; preview</h3>
       <button class="btn" data-update>Save HTML</button>
       <button class="btn secondary" data-browser>Open live viewer</button>
       <button class="btn secondary html-close" data-unlink>Close linked project</button>
     </div>
   </div>
   <p data-status class="note html-status" role="status">Link the original to save back to the same file. Working copies are saved separately.</p>
 </div>`;
 document.querySelector('#pane-view3d > aside').append(section);
 const $=s=>section.querySelector(s);let project=null,nodes=[],busy=false;
 const status=t=>{$('[data-status]').textContent=t;$('[data-load-note]').textContent=t;};
 const run=async work=>{if(busy)return;busy=true;$('[data-loading]').hidden=false;for(const key of ['link','copy','open'])$('[data-'+key+']').disabled=true;section.setAttribute('aria-busy','true');try{await work();}catch(e){status(e.message);}finally{busy=false;$('[data-loading]').hidden=true;for(const key of ['link','copy','open'])$('[data-'+key+']').disabled=false;section.removeAttribute('aria-busy');}};
 async function refresh(){fillProjectChoice($('[data-project]'),await listProjects(),project?.id,'Choose HTML project');}
 function skies(){const host=$('[data-skies]');host.replaceChildren();for(const sky of project?.state.skies||[]){const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.checked=true;input.dataset.sky=sky.id;input.onchange=()=>adapter.setSkyExport(sky.id,input.checked);label.append(input,document.createTextNode(sky.name));host.append(label);}}
 function objects(){nodes=adapter.objects();const host=$('[data-objects]'),previous=host.value;host.replaceChildren(...nodes.map(n=>new Option(n.name||n.userData.road_object?.name||n.type,n.uuid)));if(nodes.some(n=>n.uuid===previous))host.value=previous;fields();}
 function fields(){const n=nodes.find(n=>n.uuid===$('[data-objects]').value);$('[data-editor]').hidden=!project;$('[data-object-editor]').hidden=!n;$('[data-empty]').hidden=!!n;$('[data-building]').hidden=!n?.userData.road_object;if(!n)return;$('[data-name]').value=n.name||n.userData.road_object?.name||'';const values=[...n.position.toArray(),n.rotation.y*180/Math.PI,n.scale.x];section.querySelectorAll('[data-transform]').forEach((input,i)=>input.value=values[i]);$('[data-materials]').disabled=false;}
 async function open(id){status('Loading the scene data…');const next=await request('/api/html-projects/'+id);status('Restoring geometry and textures into the 3D scene…');await new Promise(requestAnimationFrame);next.state=await adapter.load(next.state,{id:next.id,name:next.name})||next.state;project=next;skies();objects();status('Linked '+project.name+'. Update view or Update HTML writes the linked project and original file. Previously open, unlinked files need one initial reopen to load the live connection.');await refresh();}
 async function update(){if(!project)throw new Error('Open a linked HTML project first.');await ensureOriginalPermission(project);status('Saving scene, lights, objects and selected HDRIs…');const keep=new Set([...section.querySelectorAll('[data-sky]:checked')].map(i=>i.dataset.sky));const state=await adapter.capture(project.state,keep);project=await updateProject(project,{state});objects();skies();status(project.original_written?'Original HTML saved. Open linked viewers update automatically.':'Working-copy HTML saved. Open linked viewers update automatically. Link the original file to write back to it.');}
 $('[data-link]').onclick=()=>run(async()=>{status('Select the original HTML file…');const p=await linkOriginal(status,p=>open(p.id));if(p)status(p.original_write_error||(p.reused?'Reopened your existing project for '+p.name+' — no duplicate was added.':'Original HTML linked. The project is ready to edit.'));});$('[data-copy]').onclick=()=>$('[data-file]').click();$('[data-file]').onchange=()=>run(async()=>{const f=$('[data-file]').files[0];if(f){const p=await importHTMLCopy(f,status);await open(p.id);status('Working copy opened. Use Link original HTML to enable original-file updates.');}});
 $('[data-open]').onclick=()=>run(async()=>{if($('[data-project]').value)await open($('[data-project]').value);});$('[data-browser]').onclick=()=>{if(project)window.open(viewerURL(project),'_blank');};$('[data-update]').onclick=()=>run(update);$('[data-unlink]').onclick=()=>{project=null;nodes=[];$('[data-objects]').replaceChildren();fields();adapter.close();status('Linked project closed. Saved HTML is retained.');};
 const removeNodeWithUndo=node=>{if(!node)return;const parent=node.parent,index=parent?parent.children.indexOf(node):-1,name=node.name||node.userData?.road_object?.name||'Object';adapter.remove(node);objects();status(`Removed “${name}” from the editor. Press Ctrl+Z to undo, or Update HTML to save.`);window.__rtaUndo?.push?.(()=>{if(!parent)return;if(!parent.children.includes(node)){parent.add(node);if(index>=0&&index<parent.children.length-1){parent.children.pop();parent.children.splice(index,0,node);}}adapter.changed();objects();$('[data-objects]').value=node.uuid;fields();status(`Restored “${name}”.`);});};
 $('[data-objects]').onchange=fields;$('[data-frame]').onclick=()=>adapter.frame(nodes.find(n=>n.uuid===$('[data-objects]').value));$('[data-delete]').onclick=()=>{const node=nodes.find(n=>n.uuid===$('[data-objects]').value);if(node)removeNodeWithUndo(node);};
 const applyLiveTransform=()=>{const n=nodes.find(n=>n.uuid===$('[data-objects]').value);if(!n)return;const raw=[...section.querySelectorAll('[data-transform]')].map(i=>i.value.trim());if(raw.some(v=>!v.length||v==='-'||v==='.'||v==='-.'))return;const values=raw.map(Number);if(values.some(v=>!Number.isFinite(v))||values[4]<=0)return;n.name=$('[data-name]').value;n.position.fromArray(values);n.rotation.y=values[3]*Math.PI/180;n.scale.setScalar(values[4]);n.updateMatrixWorld(true);if(n.userData.road_object)n.userData.road_object.name=n.name;const opt=$('[data-objects]').selectedOptions[0];if(opt)opt.textContent=n.name||n.userData.road_object?.name||n.type;adapter.changed();status('Object updated. Save HTML to persist.');};
 $('[data-name]').addEventListener('input',applyLiveTransform);section.querySelectorAll('[data-transform]').forEach(i=>i.addEventListener('input',applyLiveTransform));
 $('[data-materials]').onclick=()=>run(async()=>{const n=nodes.find(n=>n.uuid===$('[data-objects]').value),info=n?.userData.road_object;if(n)await openObjectMaterials({root:n,name:info?.name||n.name},{onChange:()=>{adapter.changed();status('Material changed in this HTML scene. Update HTML to save it.');}});});
 async function context(node){const info=node.userData.road_object;if(!info)throw new Error('Select a building object first.');let model=null;try{model=await request('/api/objects/'+(info.source_object_id||info.object_id)+'/unit-context');}catch{}return {info,model,object:{id:info.source_object_id||info.object_id,name:info.name,format:info.format||'glb',properties:info.properties||{},width_m:model?.width_m||info.size_m?.[0]||1,height_m:model?.height_m||info.size_m?.[1]||1,depth_m:model?.depth_m||info.size_m?.[2]||1}};}
 async function propertiesSaved(node,properties,source){const info=node.userData.road_object;if(source){const updated=await post('/api/objects/'+(info.source_object_id||info.object_id),{properties});info.floor_revision=updated.content_revision;delete project.state.floorCatalog?.[info.object_id];adapter.invalidateFloorCatalog?.(info.object_id);}info.properties=properties;info.name=properties.name||info.name;node.name=info.name;objects();status('Building data changed. Update HTML to save it.');}
 $('[data-properties]').onclick=()=>run(async()=>{const node=nodes.find(n=>n.uuid===$('[data-objects]').value);if(!node)return;const c=await context(node);window.createBuildingPropertyEditor().open({title:'Linked HTML building properties',object:c.object,propertyImages:project.state.propertyImages,model:{...c.model,propertyImages:project.state.propertyImages},properties:c.info.properties||{},note:'These properties and uploaded unit galleries are embedded when you Update HTML.',onSave:properties=>propertiesSaved(node,properties,!!c.model)});});
 $('[data-floors]').onclick=()=>run(async()=>{const node=nodes.find(n=>n.uuid===$('[data-objects]').value);if(!node)return;const c=await context(node);if(!c.model)throw new Error('The source model is not in this workspace. Import it here to draw new floors. Existing embedded floors remain available.');const saved=await openBuildingFloors(c.object.id);if(saved)await propertiesSaved(node,{...c.info.properties,...saved.properties},true);});
 $('[data-road]').onclick=()=>run(async()=>{if(!project)throw new Error('Open a linked HTML first.');status('Building the current road from Generate settings…');await adapter.addRoad();objects();status('Road added. Update HTML to save it.');});
 $('[data-add]').onclick=()=>$('[data-object-file]').click();$('[data-object-file]').onchange=()=>run(async()=>{const f=$('[data-object-file]').files[0];if(!f)return;if(!project)throw new Error('Open a linked HTML first.');status('Reviewing imported objects…');const scene=await post('/api/imported-scenes',{name:'HTML additions · '+project.name});const staged=await importSceneFile(scene.id,f,{role:'building'},status);const groups=await reviewSceneImport(staged);if(!groups)return;await post('/api/imported-scenes/'+scene.id+'/imports/'+staged.id+'/apply',{revision:scene.revision,groups});await adapter.append((await request('/api/imported-scenes/'+scene.id)).url);objects();status('Objects added. Set their materials/floors in the main imported scene if needed. Update HTML to save additions.');});
 document.getElementById('btnUIToolkit').onclick=()=>{const url='/ui-toolkit.html'+(project?'?project='+project.id:'');const w=window.open(url,'road-ui-toolkit','width=1500,height=1000');if(!w)status('Allow this app to open the UI Toolkit window.');};
 document.getElementById('btnEditorToolkit').onclick=()=>{const url='/editor-toolkit.html'+(project?'?project='+project.id:'');const w=window.open(url,'road-editor-toolkit','width=1500,height=1000');if(!w)status('Allow this app to open the Editor Toolkit window.');};
 refresh().catch(e=>status(e.message));
 const api={get active(){return !!project;},get project(){return project;},update:()=>run(update),refreshObjects:objects,select:n=>{objects();$('[data-objects]').value=n.uuid;fields();},removeSelected:()=>{const n=nodes.find(n=>n.uuid===$('[data-objects]').value);if(n)removeNodeWithUndo(n);},close:()=>{project=null;nodes=[];$('[data-objects]').replaceChildren();fields();adapter.close();status('Linked project closed. Saved HTML is retained.');}};
 window.linkedHTML=api;return api;
}
