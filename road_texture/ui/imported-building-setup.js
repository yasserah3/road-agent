import * as THREE from 'three';
import {validateFloorBands,validateUnitBoundary,validateImportedSetup} from './imported-setup-model.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

// Work on detached drafts. Only Apply returns assignments to the parent property form.
export async function openImportedBuildingSetup(object,existing,savedFloors=[]){
 const response=await fetch('/api/objects/'+encodeURIComponent(object.id)+'/imported-setup');
 const data=await response.json();if(!response.ok)throw new Error(data.detail||'Could not analyze this model.');
 const geo=window.UnitBoundaries;
 let floors=[],units=structuredClone(existing),selected=0,active=null,points=[],selectedParts=new Set(),mode='select',top=true,closed=false,root=null,dirtyDraw=false;
 const existingFloors=[...new Set(units.map(u=>u.floor))].sort((a,b)=>a-b).map(number=>{const u=units.find(u=>u.floor===number);return {number,elevation_m:u.elevation_m,height_m:u.height_m,source:'saved'};});
 floors=structuredClone(savedFloors.length?savedFloors:existingFloors.length?existingFloors:data.floors);
 const dialog=document.createElement('dialog');dialog.id='importedBuildingSetup';
 dialog.innerHTML=`<div class="ibs-heading"><div><h2>Imported Building Setup</h2><p>Review floor levels → draw or select units → apply</p></div><button type="button" data-id="cancel" aria-label="Close imported setup">×</button></div>
 <div class="ibs-layout"><section class="ibs-sidebar"><p data-id="notice"></p>
 <label>Selected floor<select data-id="floor" aria-label="Setup floor"></select></label>
 <div class="ibs-pair"><label>Floor number<input data-id="number" type="number" min="1" max="200"></label><label>Elevation (m)<input data-id="base" type="number" min="0" step="0.1"></label><label>Height (m)<input data-id="height" type="number" min="0.5" max="100" step="0.1"></label></div>
 <button type="button" data-id="updateFloor">Update floor values</button><div class="ibs-pair"><button type="button" data-id="addFloor">Add floor</button><button type="button" data-id="deleteFloor">Delete floor</button></div>
 <details><summary>Detected levels and named units</summary><div data-id="suggestions"></div><button type="button" data-id="useNames">Add named-unit suggestions</button><p>Named groups are hints. Review each boundary before saving.</p></details>
 <h3>Units on this floor</h3><div data-id="units"></div>
 <label>Unit number<input data-id="unitNumber" placeholder="e.g. 101" maxlength="40"></label>
 <label>Availability<select data-id="status"><option value="available">Available</option><option value="unavailable">Not available</option></select></label>
 <label>Room count<input data-id="rooms" type="number" min="0" max="500" value="0"></label>
 <div class="ibs-pair"><button type="button" data-id="draw">Draw boundary</button><button type="button" data-id="finish">Finish polygon</button><button type="button" data-id="undo">Undo point</button><button type="button" data-id="stop">Cancel drawing</button></div>
 <div class="ibs-pair"><button type="button" data-id="mesh">Select meshes</button><button type="button" data-id="fromMesh">Use selected meshes</button></div>
 <button type="button" data-id="deleteUnit">Delete selected unit</button>
 <p>Scroll to zoom; right-drag to pan the top view. Draw: click corners, then Finish polygon. Edit: select a unit and drag its corner handles. Mesh mode: Shift-click to select several parts. Mesh footprints are convex suggestions; redraw concave outlines.</p>
 </section><section class="ibs-scene"><div class="ibs-toolbar"><button type="button" data-id="top">Top / draw view</button><button type="button" data-id="free">3D preview / orbit</button><button type="button" data-id="fit">Fit floor</button><span data-id="partInfo"></span></div><div data-id="viewport" aria-label="Imported building cutaway"></div><p data-id="message" role="status"></p></section></div>
 <p data-id="error" role="alert"></p><div class="ibs-actions"><button type="button" data-id="discard">Cancel</button><button type="button" data-id="apply">Apply floors & units to properties</button></div>`;
 const style=document.createElement('style');style.textContent=`#importedBuildingSetup{box-sizing:border-box;width:1240px;max-width:96vw;height:92vh;max-height:96vh;padding:20px;background:#202b35;color:#e9f0f5;border:1px solid #668397;border-radius:14px;overflow:auto}#importedBuildingSetup::backdrop{background:#000b}.ibs-heading{display:flex;justify-content:space-between;align-items:flex-start}.ibs-heading h2{margin:0}.ibs-heading p{margin:6px 0 14px;color:#a9c6d9}.ibs-layout{display:grid;grid-template-columns:280px minmax(0,1fr);gap:16px;height:calc(100% - 135px);min-height:460px}.ibs-sidebar{overflow:auto;padding-right:10px;font-size:12px}.ibs-sidebar label{display:block;margin:10px 0}.ibs-sidebar input,.ibs-sidebar select{box-sizing:border-box;display:block;width:100%;background:#14212d;color:white;border:1px solid #536d80;border-radius:5px;padding:7px}.ibs-sidebar h3{font-size:14px}.ibs-pair{display:grid;grid-template-columns:1fr 1fr;gap:6px}.ibs-sidebar p{line-height:1.5;color:#aec7d7}.ibs-sidebar button,.ibs-toolbar button,.ibs-actions button,.ibs-heading button{background:#344b5d;color:white;border:1px solid #607e94;border-radius:6px;padding:8px;cursor:pointer}.ibs-sidebar button[aria-pressed=true],.ibs-toolbar button[aria-pressed=true]{background:#147da5;border-color:#7cd8f6}.ibs-scene{display:flex;flex-direction:column;min-width:0;min-height:0}.ibs-toolbar{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px}.ibs-toolbar span{font-size:12px;align-self:center}.ibs-scene [data-id=viewport]{flex:1;min-height:320px;background:#10212d;position:relative}.ibs-scene canvas{display:block;width:100%;height:100%;touch-action:none}.ibs-scene p{font-size:13px}.ibs-actions{display:flex;justify-content:flex-end;gap:10px}.ibs-actions [data-id=apply]{background:#157fa6}#importedBuildingSetup [data-id=error]{color:#ffbb85;font-size:13px;margin:6px 0}#importedBuildingSetup [data-id=units]{display:grid;gap:5px}@media(max-width:740px){.ibs-layout{grid-template-columns:220px minmax(0,1fr)}#importedBuildingSetup{padding:10px}.ibs-toolbar button{font-size:11px}}`;
 document.head.append(style);document.body.append(dialog);dialog.showModal();
 const $=id=>dialog.querySelector('[data-id="'+id+'"]'),error=message=>$('error').textContent=message;
 $('notice').textContent=data.notice;
 $('suggestions').textContent=data.floors.map(f=>`Floor ${f.number}: ${f.elevation_m} m · ${f.height_m} m high (${f.source})`).join('; ');
 const scene=new THREE.Scene();scene.background=new THREE.Color('#152b3b');scene.add(new THREE.HemisphereLight(0xe9f6ff,0x4c5864,2.5));
 const light=new THREE.DirectionalLight(0xffffff,2);light.position.set(-20,35,15);scene.add(light);
 const renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.localClippingEnabled=true;
 const viewport=$('viewport');viewport.append(renderer.domElement);renderer.domElement.setAttribute('aria-label','Draw apartment boundary on imported floor');
 const camera=new THREE.PerspectiveCamera(42,1,.02,100000),ortho=new THREE.OrthographicCamera(-10,10,10,-10,.02,100000);
 ortho.up.set(0,0,-1);let view=ortho;
 const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.enabled=false;
 const overlay=new THREE.Group();scene.add(overlay);let grid=null,drag=null,press=null,pan=null;
 const own=()=>units.filter(u=>u.floor===floors[selected]?.number),floor=()=>floors[selected];
 const shape=u=>u.polygon||geo.rectangle(u.bounds),round=n=>Math.round(n*1000)/1000;
 const clearOverlay=()=>{for(const child of [...overlay.children]){child.geometry?.dispose();child.material?.dispose();overlay.remove(child);}};
 const repaint=()=>{
  clearOverlay();if(!floor())return;const y=floor().elevation_m+.055;
  const line=(p,color,close=true)=>{if(!p.length)return;const all=close?[...p,p[0]]:p;const geometry=new THREE.BufferGeometry().setFromPoints(all.map(a=>new THREE.Vector3(a[0],y,a[1])));const mesh=new THREE.Line(geometry,new THREE.LineBasicMaterial({color,depthTest:false}));mesh.renderOrder=30;overlay.add(mesh);};
  for(const u of own()){
   const p=shape(u),s=new THREE.Shape(p.map(a=>new THREE.Vector2(a[0],a[1]))),geometry=new THREE.ShapeGeometry(s);geometry.rotateX(Math.PI/2);geometry.translate(0,y,0);
   const mesh=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({color:u.id===active?0x68d6ff:u.status==='unavailable'?0xe5a56f:0x69d7b7,transparent:true,opacity:.25,depthTest:false,side:THREE.DoubleSide}));mesh.renderOrder=25;overlay.add(mesh);line(p,u.id===active?0x8fe7ff:0x63bca8);
   if(u.id===active&&top&&mode==='select')for(const a of p){const dot=new THREE.Mesh(new THREE.SphereGeometry(Math.max(data.width_m,data.depth_m)*.008,10,8),new THREE.MeshBasicMaterial({color:0xffffff,depthTest:false}));dot.position.set(a[0],y,a[1]);dot.renderOrder=40;overlay.add(dot);}
  }line(points,0xffdf78,false);
  root?.traverse(n=>{if(n.isMesh)for(const m of [].concat(n.material))m.emissive?.set(selectedParts.has(n.name)?0x12658a:0x000000);});
 };
 const cut=()=>{
  if(!floor())return;const f=floor(),limit=f.elevation_m+(top?Math.min(1.1,f.height_m*.55):f.height_m-.08);
  root?.traverse(n=>{if(n.isMesh)for(const m of [].concat(n.material)){m.clippingPlanes=[new THREE.Plane(new THREE.Vector3(0,-1,0),limit),new THREE.Plane(new THREE.Vector3(0,1,0),-f.elevation_m+.04)];m.needsUpdate=true;}});
  if(grid){scene.remove(grid);grid.geometry.dispose();[].concat(grid.material).forEach(m=>m.dispose());}
  grid=new THREE.GridHelper(Math.max(data.width_m,data.depth_m)*1.2,20,0x496474,0x284554);grid.position.y=f.elevation_m-.025;scene.add(grid);repaint();
 };
 const fit=()=>{const w=viewport.clientWidth,h=viewport.clientHeight,span=Math.max(data.depth_m,data.width_m/(w/h))*1.2,f=floor();if(!f)return;
  ortho.left=-span*w/h/2;ortho.right=span*w/h/2;ortho.top=span/2;ortho.bottom=-span/2;ortho.zoom=1;ortho.position.set(0,f.elevation_m+Math.max(100,data.height_m*3),0);ortho.lookAt(0,f.elevation_m,0);ortho.updateProjectionMatrix();
  camera.position.set(data.width_m*.8,f.elevation_m+Math.max(data.width_m,data.depth_m)*.95,data.depth_m*.8);controls.target.set(0,f.elevation_m+f.height_m*.35,0);controls.update();};
 const resize=()=>{const w=viewport.clientWidth,h=viewport.clientHeight;if(!w||!h)return;renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();const half=(ortho.top-ortho.bottom)/2;ortho.left=-half*w/h;ortho.right=half*w/h;ortho.updateProjectionMatrix();};
 const observer=new ResizeObserver(resize);observer.observe(viewport);
 const render=()=>{if(closed)return;controls.update();renderer.render(scene,view);requestAnimationFrame(render);};
 const formUnit=()=>{const u=units.find(u=>u.id===active);$('unitNumber').value=u?.number||String(floor().number*100+own().length+1);$('status').value=u?.status||'available';$('rooms').value=u?.room_count||0;};
 const listUnits=()=>{$('units').replaceChildren();for(const u of own()){const b=document.createElement('button');b.type='button';b.textContent='Unit '+u.number+' · '+(u.status==='unavailable'?'Not available':'Available');b.setAttribute('aria-pressed',String(u.id===active));b.onclick=()=>{active=u.id;mode='select';points=[];dirtyDraw=false;selectedParts.clear();$('partInfo').textContent='';$('message').textContent='Selected unit: drag corner handles in top view to adjust its boundary.';formUnit();listUnits();repaint();};$('units').append(b);}};
 const floorUI=()=>{$('floor').replaceChildren();floors.forEach((f,i)=>{const o=document.createElement('option');o.value=i;o.textContent='Floor '+f.number+' · '+f.elevation_m+' m';$('floor').append(o);});$('floor').value=selected;const f=floor();$('number').value=f.number;$('base').value=f.elevation_m;$('height').value=f.height_m;active=null;points=[];dirtyDraw=false;selectedParts.clear();mode='select';formUnit();listUnits();cut();fit();};
 const validFloors=()=>validateFloorBands(floors);
 const validateBoundary=(p,id,number=floor().number)=>validateUnitBoundary(p,units,id,number,data,geo);
 const put=(p,partIds=[])=>{const id=active||'unit_'+crypto.randomUUID().replaceAll('-','');validateBoundary(p,id);let u=units.find(u=>u.id===id);if(!u){u={id,number:$('unitNumber').value.trim()||String(floor().number*100+own().length+1),floor:floor().number,floor_id:'',room_ids:[],room_count:Math.max(0,Math.min(500,Number($('rooms').value)||0)),gallery:[],plan_image:'',status:$('status').value};units.push(u);}Object.assign(u,{polygon:p,bounds:geo.bounds(p),part_ids:partIds,elevation_m:floor().elevation_m,height_m:floor().height_m});active=id;mode='select';dirtyDraw=false;points=[];$('message').textContent='Unit boundary saved to the draft. Apply setup, then Save properties.';formUnit();listUnits();repaint();};
 const point=e=>{const r=renderer.domElement.getBoundingClientRect(),ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1),view);const p=ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,1,0),-floor().elevation_m),new THREE.Vector3());return p&&[round(p.x),round(p.z)];};
 const safe=fn=>{try{error('');fn();}catch(e){error(e.message);}};
 $('floor').onchange=()=>{const next=Number($('floor').value);safe(()=>{updateFloor();selected=next;floorUI();});};
 const updateFloor=()=>{const f=floor(),before={...f},previous=f.number;Object.assign(f,{number:Number($('number').value),elevation_m:Number($('base').value),height_m:Number($('height').value)});try{validFloors();}catch(e){Object.assign(f,before);floorUI();throw e;}for(const u of units.filter(u=>u.floor===previous))Object.assign(u,{floor:f.number,elevation_m:f.elevation_m,height_m:f.height_m});floorUI();};
 $('updateFloor').onclick=()=>safe(updateFloor);
 $('addFloor').onclick=()=>safe(()=>{updateFloor();const last=floors.reduce((a,b)=>a.elevation_m>b.elevation_m?a:b);if(floors.length>=200)throw new Error('At most 200 floors.');floors.push({number:Math.max(...floors.map(f=>f.number))+1,elevation_m:round(last.elevation_m+last.height_m),height_m:3,source:'manual'});selected=floors.length-1;floorUI();});
 $('deleteFloor').onclick=()=>safe(()=>{if(floors.length===1)throw new Error('Keep at least one floor.');const n=floor().number;units=units.filter(u=>u.floor!==n);floors.splice(selected,1);selected=Math.max(0,selected-1);floorUI();});
 for(const key of ['unitNumber','status','rooms'])$(key).oninput=()=>{const u=units.find(u=>u.id===active);if(u){u.number=$('unitNumber').value.trim();u.status=$('status').value;u.room_count=Math.max(0,Math.min(500,Number($('rooms').value)||0));listUnits();repaint();}};
 $('draw').onclick=()=>safe(()=>{updateFloor();top=true;view=ortho;controls.enabled=false;mode='draw';active=null;selectedParts.clear();$('partInfo').textContent='';points=[];dirtyDraw=true;formUnit();cut();$('message').textContent='Click each corner on the floor, then Finish polygon.';});
 $('finish').onclick=()=>safe(()=>put(points.slice()));$('undo').onclick=()=>{points.pop();repaint();};$('stop').onclick=()=>{points=[];dirtyDraw=false;mode='select';$('message').textContent='Select a unit to edit its boundary, or draw another unit.';repaint();};
 $('mesh').onclick=()=>{mode='mesh';points=[];dirtyDraw=false;active=null;selectedParts.clear();formUnit();repaint();$('message').textContent='Click a mesh; Shift-click adds/removes parts. Then Use selected meshes.';};
 $('fromMesh').onclick=()=>safe(()=>{if(!selectedParts.size)throw new Error('Select at least one mesh.');const vertices=[];root.traverse(n=>{if(n.isMesh&&selectedParts.has(n.name)){const a=n.geometry.attributes.position;for(let i=0;i<a.count;i++)if(a.getY(i)>=floor().elevation_m-.1&&a.getY(i)<=floor().elevation_m+floor().height_m)vertices.push([round(a.getX(i)),round(a.getZ(i))]);}});const sorted=[...new Map(vertices.map(p=>[p.join(','),p])).values()].sort((a,b)=>a[0]-b[0]||a[1]-b[1]);const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]),half=p=>{const h=[];for(const a of p){while(h.length>1&&cross(h.at(-2),h.at(-1),a)<=0)h.pop();h.push(a);}return h;};const a=half(sorted),b=half(sorted.slice().reverse());a.pop();b.pop();put([...a,...b],[...selectedParts]);});
 $('deleteUnit').onclick=()=>{units=units.filter(u=>u.id!==active);active=null;formUnit();listUnits();repaint();};
 $('useNames').onclick=()=>safe(()=>{let count=0;for(const hint of data.named_units){if(!floors.some(f=>f.number===hint.floor)||units.some(u=>u.floor===hint.floor&&u.number===hint.number))continue;const index=selected;selected=floors.findIndex(f=>f.number===hint.floor);try{active=null;put(geo.rectangle(hint.bounds),hint.part_ids);const u=units.find(u=>u.id===active);u.number=hint.number;count++;}catch{/* Overlapping or degenerate hints are deliberately omitted. */}finally{selected=index;}}floorUI();$('message').textContent=count+' named units added for review. Draw any missing units manually.';});
 $('top').onclick=()=>{top=true;view=ortho;controls.enabled=false;cut();};$('free').onclick=()=>{top=false;view=camera;controls.enabled=true;mode='select';points=[];dirtyDraw=false;cut();};$('fit').onclick=fit;
 renderer.domElement.addEventListener('pointerdown',e=>{if(top&&(e.button===1||e.button===2)){pan={x:e.clientX,y:e.clientY,position:ortho.position.clone()};renderer.domElement.setPointerCapture(e.pointerId);return;}if(e.button!==0)return;press=[e.clientX,e.clientY];if(!top||mode!=='select'||!active)return;const p=point(e),u=units.find(u=>u.id===active),poly=shape(u),threshold=(ortho.right-ortho.left)/ortho.zoom/viewport.clientWidth*12;const index=poly.findIndex(a=>Math.hypot(a[0]-p[0],a[1]-p[1])<threshold);if(index>=0){drag={id:u.id,index,before:structuredClone(poly)};renderer.domElement.setPointerCapture(e.pointerId);}});
 renderer.domElement.addEventListener('pointermove',e=>{if(pan){const step=(ortho.right-ortho.left)/ortho.zoom/viewport.clientWidth;ortho.position.x=pan.position.x-(e.clientX-pan.x)*step;ortho.position.z=pan.position.z-(e.clientY-pan.y)*step;return;}if(!drag)return;const p=point(e),u=units.find(u=>u.id===drag.id);u.polygon=structuredClone(drag.before);u.polygon[drag.index]=p;repaint();});
 renderer.domElement.addEventListener('pointerup',e=>safe(()=>{
  if(pan){pan=null;press=null;return;}if(drag){const record=drag;drag=null;const u=units.find(u=>u.id===record.id);try{validateBoundary(u.polygon,u.id);u.bounds=geo.bounds(u.polygon);u.part_ids=[];}catch(err){u.polygon=record.before;repaint();throw err;}repaint();return;}
  if(!press||Math.hypot(e.clientX-press[0],e.clientY-press[1])>5)return;press=null;const p=point(e);
  if(mode==='draw'){if(points.length>=128)throw new Error('At most 128 boundary corners.');points.push(p);repaint();return;}
  if(mode==='mesh'){
   const r=renderer.domElement.getBoundingClientRect(),ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1),view);
   const hit=ray.intersectObject(root,true).find(h=>h.point.y>=floor().elevation_m-.04&&h.point.y<=floor().elevation_m+(top?Math.min(1.1,floor().height_m*.55):floor().height_m-.08));
   if(!e.shiftKey)selectedParts.clear();if(hit){if(e.shiftKey&&selectedParts.has(hit.object.name))selectedParts.delete(hit.object.name);else selectedParts.add(hit.object.name);$('partInfo').textContent=data.parts.find(p=>p.id===hit.object.name)?.name||hit.object.name;}repaint();return;
  }
  if(top){active=own().find(u=>geo.contains(p,shape(u)))?.id||null;formUnit();listUnits();repaint();}
 }));
 renderer.domElement.addEventListener('contextmenu',e=>e.preventDefault());
 renderer.domElement.addEventListener('pointercancel',()=>{if(drag){const u=units.find(u=>u.id===drag.id);if(u)u.polygon=drag.before;repaint();}drag=null;pan=null;press=null;});
 renderer.domElement.addEventListener('wheel',e=>{if(!top)return;e.preventDefault();ortho.zoom=THREE.MathUtils.clamp(ortho.zoom*Math.exp(-e.deltaY*.001),.5,20);ortho.updateProjectionMatrix();},{passive:false});
 let finish;
 const result=new Promise(resolve=>finish=resolve);
 const cleanup=value=>{if(closed)return;closed=true;observer.disconnect();controls.dispose();clearOverlay();root?.traverse(n=>{n.geometry?.dispose();for(const m of [].concat(n.material||[])){for(const v of Object.values(m))if(v?.isTexture)v.dispose();m.dispose();}});grid?.geometry.dispose();[].concat(grid?.material||[]).forEach(m=>m.dispose());renderer.dispose();renderer.forceContextLoss();dialog.close();dialog.remove();style.remove();finish(value);};
 $('cancel').onclick=$('discard').onclick=()=>cleanup(null);dialog.addEventListener('cancel',e=>{e.preventDefault();cleanup(null);});
 $('apply').onclick=()=>safe(()=>{if(dirtyDraw)throw new Error('Finish or cancel the current boundary first.');updateFloor();validateImportedSetup(floors,units,data,geo);cleanup({units:structuredClone(units),floors:floors.map(({number,elevation_m,height_m})=>({number,elevation_m,height_m}))});});
 const loadingControls=[...dialog.querySelectorAll('button,input,select')].filter(n=>!['cancel','discard'].includes(n.dataset.id));loadingControls.forEach(n=>n.disabled=true);
 new GLTFLoader().loadAsync(data.model_url).then(asset=>{root=asset.scene;if(closed){root.traverse(n=>{n.geometry?.dispose();[].concat(n.material||[]).forEach(m=>m.dispose());});return;}loadingControls.forEach(n=>n.disabled=false);scene.add(root);floorUI();resize();render();$('message').textContent='Review the detected floors, then Apply floors & units. Drawing apartment boundaries is optional.';}).catch(e=>{if(!closed)error('Preview could not load: '+e.message);});
 return result;
}
