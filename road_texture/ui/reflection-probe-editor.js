import {createReflectionProbes} from './reflection-probes.js';
import {createProbeMover} from './reflection-probe-mover.js';
import {setupProbeWindow} from './reflection-probe-window.js';

export function createReflectionProbeEditor({THREE,scene,camera,renderer,controls,world,host,skies,loadSky,sceneKey=()=> 'default',onChange=()=>{}}){
 const engine=createReflectionProbes(THREE,{scene,renderer}),helpers=new THREE.Group();helpers.name='Reflection probe helpers';helpers.userData.reflectionProbeHelper=true;scene.add(helpers);
 let probes=[],assets={},selected=null,placing=false,show=true,root=null,storageKey=null,lastRefresh=0;
 const panel=document.createElement('section');panel.className='panel';panel.setAttribute('aria-label','Reflection probes');panel.innerHTML='<div class="panel-h">Reflection probes</div><div class="panel-b"><p class="note">Reflection spheres that capture the scene around them (or show an HDRI). Wireframes appear only in the editor.</p></div>';
 const button=document.createElement('button');button.id='btnReflectionProbes';button.className='btn secondary';button.textContent='Reflection probes...';button.style.width='100%';panel.querySelector('.panel-b').prepend(button);const autoButton=document.createElement('button');autoButton.className='btn secondary';autoButton.style.width='100%';autoButton.textContent='Reflections from the scene (automatic)';autoButton.title='Places probes over the whole scene and captures it, so glass, water and glossy paint reflect the buildings and streets round them, in the 3D view and in both exported HTML versions. Cheap to draw, also on phones.';button.after(autoButton);const skyPanel=host.querySelector('#skyList')?.closest('section');if(skyPanel)skyPanel.before(panel);else host.prepend(panel);
 const dialog=document.createElement('dialog');dialog.className='studio-dialog';dialog.style.cssText='width:760px;max-width:95vw';dialog.innerHTML='<header><h2>Reflection probes</h2><button data-close aria-label="Close reflection probes">&times;</button></header><p>Place a sphere where the reflective surfaces look out (in front of a facade, at window height): it captures the scene round it, or shows an HDRI. Its radius is how far it reaches. Wireframes are editor helpers and never export. Up to four probes; overlaps blend smoothly.</p><label><input type="checkbox" data-show checked> Show all wireframes</label><div style="display:grid;grid-template-columns:1fr 2fr;gap:16px"><section><h3>Layers</h3><div data-list></div><button data-add>Add probe</button><button data-auto title="Place probes over the whole scene and capture what is round them: glass, water and glossy paint then reflect the buildings and streets near them, in the 3D view and in the exported HTML (desktop and phone). Probes you placed yourself are kept.">Place automatically</button></section><section data-fields><label>Name<input data-name></label><label>Source<select data-source><option value="capture">Capture the scene here: nearby buildings and streets</option><option value="hdri">An HDRI image: only a sky</option></select></label><label data-sky-row>HDRI<select data-sky></select></label><div style="display:flex;gap:8px"><label>X (m)<input type="number" step=".1" data-x></label><label>Y (m)<input type="number" step=".1" data-y></label><label>Z (m)<input type="number" step=".1" data-z></label></div><label>Radius (m)<input data-radius type="number" min=".1" step="1"></label><label>Strength<input data-strength type="number" min="0" max="10" step=".1"></label><label>HDRI rotation<input data-rotation type="number" step="1"></label><label><input type="checkbox" data-enabled> Reflection enabled</label><label><input type="checkbox" data-helper> Show this wireframe</label><div><button data-apply>Apply changes</button><button data-place>Place / move on scene</button><button data-frame>Frame probe</button><button data-delete>Delete probe</button><button data-capture>Capture again</button></div><p data-glossy class="note"></p></section></div><p data-status role="status"></p>';
 document.body.append(dialog);const $=q=>dialog.querySelector(q),status=t=>$('[data-status]').textContent=t;
 const floating=setupProbeWindow(dialog,button);
 const current=()=>probes.find(p=>p.id===selected);const skyJobs=new Map();
 let toolMode='move';
 const toolbar=document.createElement('div');toolbar.className='reflection-probe-toolbar';toolbar.setAttribute('role','toolbar');toolbar.setAttribute('aria-label','Selected reflection probe');toolbar.hidden=true;
 toolbar.innerHTML='<span data-probe-title></span><button data-mode="move" aria-pressed="true">Move</button><button data-mode="scale" aria-pressed="false">Scale</button><button data-mode="rotate" aria-pressed="false">Rotate HDRI</button><button data-settings title="Open probe layers">Layers</button>';
 document.body.append(toolbar);
 // Runs every frame: only what changed is written (each write would make the page lay itself out again).
 const setIf=(o,k,v)=>{if(o[k]!==v)o[k]=v;};
 function toolbarPosition(){const p=current(),rect=renderer.domElement.getBoundingClientRect();setIf(toolbar,'hidden',!p||!show||p.helper===false||!rect.width||!rect.height);if(toolbar.hidden)return;
  const point=new THREE.Vector3().fromArray(p.position).project(camera);if(point.z< -1||point.z>1){setIf(toolbar,'hidden',true);return;}
  setIf(toolbar.querySelector('[data-probe-title]'),'textContent',p.name);setIf(toolbar,'title',toolMode==='scale'?'Drag an axis to change the spherical radius.':toolMode==='rotate'?'Drag the gold ring left or right to rotate the HDRI.':'Drag an axis to move. Drag the background to orbit.');
  const box=toolbar.getBoundingClientRect();setIf(toolbar.style,'left',Math.max(rect.left+8,Math.min(rect.left+(point.x+1)*rect.width/2+18,rect.right-box.width-8))+'px');setIf(toolbar.style,'top',Math.max(rect.top+8,Math.min(rect.top+(1-point.y)*rect.height/2-60,rect.bottom-box.height-8))+'px');
 }
 function chooseMode(mode){toolMode=mode;mover.setMode(mode);toolbar.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));toolbarPosition();}
 toolbar.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>chooseMode(b.dataset.mode));toolbar.querySelector('[data-settings]').onclick=()=>{render();floating.open();};
 // A captured probe: the scene rendered round the probe's centre (six views), stored as an
 // equirectangular HDR image like an HDRI, so the editor and the exported viewer treat it alike.
 const captureJobs=new Set();
 function capture(p){
  const cube=new THREE.WebGLCubeRenderTarget(256,{type:THREE.HalfFloatType}),camera=new THREE.CubeCamera(.1,5000,cube),W=512,H=256;
  const target=new THREE.WebGLRenderTarget(W,H,{type:THREE.FloatType}),quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({uniforms:{cube:{value:cube.texture}},depthTest:false,depthWrite:false,toneMapped:false,
   vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
   fragmentShader:'uniform samplerCube cube;varying vec2 vUv;void main(){float phi=(vUv.x-.5)*6.28318530718,theta=(vUv.y-.5)*3.14159265359;vec3 d=vec3(cos(theta)*cos(phi),sin(theta),cos(theta)*sin(phi));vec3 c=textureCube(cube,d).rgb;float l=max(max(c.r,c.g),c.b);if(l>16.)c*=16./l;gl_FragColor=vec4(c,1.);}'}));
  // (the sun disc is capped: the sun light already makes its own highlight; captured, it would
  // add hard white glints on every glossy surface facing it)
  const flat=new THREE.Scene(),ortho=new THREE.OrthographicCamera(-1,1,1,-1,0,1);flat.add(quad);
  // editor helpers (wireframes, handles, selection boxes) never appear in the reflection
  const hidden=[];scene.traverse(n=>{if(n.visible&&(n.userData.reflectionProbeHelper||n.userData.editorToolkitHelper||n.userData.webSelectionOverlay))hidden.push(n);});hidden.forEach(n=>n.visible=false);const previous=renderer.getRenderTarget();engine.suspend(true);
  try{camera.position.fromArray(p.position);camera.update(renderer,scene);renderer.setRenderTarget(target);renderer.render(flat,ortho);
   const pixels=new Float32Array(W*H*4);renderer.readRenderTargetPixels(target,0,0,W,H,pixels);const half=new Uint16Array(W*H*4);for(let i=0;i<half.length;i++)half[i]=THREE.DataUtils.toHalfFloat(Number.isFinite(pixels[i])?Math.min(65000,pixels[i]):0);
   const bytes=new Uint8Array(half.buffer);let binary='';for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
   return {width:W,height:H,array:'Uint16Array',type:THREE.HalfFloatType,pixels:btoa(binary),captured:true};
  }finally{renderer.setRenderTarget(previous);hidden.forEach(n=>n.visible=true);engine.suspend(false);cube.dispose();target.dispose();quad.geometry.dispose();quad.material.dispose();}
 }
 // A capture from below the ground sees only the underside of the scene: such a probe is lifted
 // to LIFT metres above the surface under it before it captures.
 const LIFT=3;
 // Underground: the first surface straight above the probe faces up (the ground's own top, seen
 // from beneath). A ceiling faces down: a probe in a room stays where it is.
 function surfaceBelow(p){const w=world();if(!w)return null;const ray=new THREE.Raycaster(new THREE.Vector3().fromArray(p.position),new THREE.Vector3(0,1,0),0,60);
  const hit=ray.intersectObject(w,true).find(h=>!h.object.userData.reflectionProbeHelper&&!h.object.isInstancedMesh&&h.face);if(!hit)return null;
  const n=hit.face.normal.clone().transformDirection(hit.object.matrixWorld);return n.y>.3?hit.point.y:null;}
 function recapture(p){if(p.source!=='capture')return;let lifted=null;const top=surfaceBelow(p);
  if(top!==null&&top>p.position[1]+.05){lifted=top+LIFT-p.position[1];p.position=[p.position[0],top+LIFT,p.position[2]];helpers.children.find(h=>h.userData.probeId===p.id)?.position.fromArray(p.position);engine.move(p.id,p.position);}
  p.sky='capture:'+p.id;assets[p.sky]=capture(p);p.captured_at=[...p.position];  // the photo's own centre: the reflection bends round it, wherever the probe is moved
  if(lifted!==null)setTimeout(()=>status(`${p.name} was ${(lifted-LIFT).toFixed(1)} m below the surface there, where it could only see the scene's underside: raised to ${LIFT} m above it and captured.`),0);}
 // How much a probe can show: the materials inside it, and how many are glossy enough for a clear reflection.
 function glossyNote(){const p=current(),out=$('[data-glossy]');if(!p||!world()){out.textContent='';return;}
  const centre=new THREE.Vector3().fromArray(p.position),seen=new Map(),sphere=new THREE.Sphere();
  world().traverse(n=>{if(!n.isMesh||n.userData.reflectionProbeHelper)return;if(!n.geometry.boundingSphere)n.geometry.computeBoundingSphere();sphere.copy(n.geometry.boundingSphere).applyMatrix4(n.matrixWorld);if(sphere.center.distanceTo(centre)>p.radius+sphere.radius)return;for(const m of [].concat(n.material||[]))if(m.isMeshStandardMaterial)seen.set(m.uuid,m);});
  const list=[...seen.values()],glossy=list.filter(m=>m.roughness<=.45),mapped=list.filter(m=>m.roughnessMap&&m.roughness>.45);
  out.textContent=list.length?`${list.length} material${list.length===1?'':'s'} inside this probe; ${glossy.length} glossy enough (roughness ≤ 0.45) to show a clear reflection${glossy.length?': '+glossy.slice(0,4).map(m=>m.name||'unnamed').join(', ')+(glossy.length>4?'…':''):''}.${mapped.length?' '+mapped.length+' more use a roughness map and may be glossy in places.':''} Rough surfaces (roughness near 1) only take a faint, blurred tint of any reflection: lower a material's roughness (Materials…) to see it.`:'No material inside this probe: move it or make it larger.';
 }
 async function ensureSky(id){if(String(id).startsWith('capture:')){const p=probes.find(q=>q.sky===id);if(!assets[id]&&p&&world())recapture(p);return assets[id];}if(assets[id])return assets[id];if(!skyJobs.has(id)){const entry=skies().find(s=>s.id===id);if(!entry)throw new Error('The selected HDRI is no longer available.');skyJobs.set(id,loadSky(entry).finally(()=>skyJobs.delete(id)));}const asset=await skyJobs.get(id);assets[id]=asset;return asset;}
 const mover=createProbeMover(THREE,{scene,camera,canvas:renderer.domElement,controls,onMove(id,position){const p=probes.find(p=>p.id===id);if(!p)return;p.position=position;const helper=helpers.children.find(h=>h.userData.probeId===id);helper?.position.fromArray(position);engine.move(id,position);['x','y','z'].forEach((q,i)=>$('[data-'+q+']').value=Number(position[i].toFixed(3)));toolbarPosition();},onScale(id,radius){const p=probes.find(p=>p.id===id);if(!p)return;p.radius=radius;helpers.children.find(h=>h.userData.probeId===id)?.scale.setScalar(radius);engine.adjust(id,{radius});$('[data-radius]').value=Number(radius.toFixed(3));},onRotate(id,rotation){const p=probes.find(p=>p.id===id);if(!p)return;p.rotation=rotation;engine.adjust(id,{rotation});$('[data-rotation]').value=Number(rotation.toFixed(2));},onCommit(){const p=current();if(p?.source==='capture'){recapture(p);sync();glossyNote();}persist();onChange();}});
 function draw(){helpers.clear();for(const p of probes){if(!show||p.helper===false)continue;const base=new THREE.SphereGeometry(1,24,12),g=new THREE.WireframeGeometry(base),m=new THREE.LineBasicMaterial({color:p.id===selected?0x6edfff:0x6ea7ff,transparent:true,opacity:.55,depthWrite:false});base.dispose();const sphere=new THREE.LineSegments(g,m);sphere.position.fromArray(p.position);sphere.scale.setScalar(p.radius);sphere.userData.reflectionProbeHelper=true;sphere.userData.probeId=p.id;helpers.add(sphere);}const p=current();mover.attach(show&&p?.helper!==false?p:null);}
 function clearHelpers(){for(const h of helpers.children){h.geometry.dispose();h.material.dispose();}helpers.clear();}
 function persist(){if(storageKey)try{localStorage.setItem(storageKey,JSON.stringify({probes}));}catch{status('Probe updated; browser storage is full. Export HTML to save it.');}}
 function sync(){clearHelpers();draw();engine.set(probes,assets);persist();toolbarPosition();onChange();}
 function fields(){const p=current();$('[data-fields]').hidden=!p;if(!p)return;for(const [q,key] of [['name','name'],['radius','radius'],['strength','strength'],['rotation','rotation']])$('[data-'+q+']').value=p[key];['x','y','z'].forEach((q,i)=>$('[data-'+q+']').value=p.position[i]);$('[data-enabled]').checked=p.enabled;$('[data-helper]').checked=p.helper!==false;
  const select=$('[data-sky]');select.replaceChildren(...skies().map(e=>new Option(e.name,e.id)));if(p.source!=='capture')select.value=p.sky;
  $('[data-source]').value=p.source==='capture'?'capture':'hdri';$('[data-sky-row]').hidden=p.source==='capture';$('[data-capture]').hidden=p.source!=='capture';glossyNote();
 }
 function render(){const list=$('[data-list]');list.replaceChildren();for(const p of probes){const b=document.createElement('button');b.textContent=p.name+(p.enabled?'':' (off)');b.style.display='block';b.setAttribute('aria-pressed',String(selected===p.id));b.onclick=()=>{if(selected!==p.id)chooseMode('move');selected=p.id;render();sync();};list.append(b);}$('[data-add]').disabled=probes.length>=engine.maximum;fields();toolbarPosition();}
 async function apply(){const p=current();if(!p)return;const values={position:['x','y','z'].map(q=>Number($('[data-'+q+']').value)),radius:Number($('[data-radius]').value),strength:Number($('[data-strength]').value),rotation:Number($('[data-rotation]').value)};
  if(![...values.position,values.radius,values.strength,values.rotation].every(Number.isFinite)||values.radius<.1||values.strength<0||values.strength>10)throw new Error('Enter a radius of at least 0.1 m and strength from 0 to 10.');
  const source=$('[data-source]').value==='capture'?'capture':'hdri';
  Object.assign(p,values,{name:$('[data-name]').value||'Reflection probe',source,enabled:$('[data-enabled]').checked,helper:$('[data-helper]').checked});
  if(source==='capture'){if(!world())throw new Error('Open a scene first: a probe captures what is round it.');status('Capturing the scene round the probe…');await new Promise(r=>setTimeout(r,20));recapture(p);}
  else{const sky=$('[data-sky]').value;if(!sky)throw new Error('Import or choose an HDRI first.');if(!assets[sky]){status('Preparing HDRI reflection...');await ensureSky(sky);}p.sky=sky;}
  sync();render();status(source==='capture'?'Captured the scene round the probe. Move it and press Capture again to update.':'Reflection probe updated.');
 }
 async function action(work){try{await work();}catch(e){status(e.message);}}
 button.onclick=()=>{if(dialog.open)dialog.close();else {if(!current()&&probes.length){selected=probes[0].id;chooseMode('move');clearHelpers();draw();}render();floating.open();}};$('[data-close]').onclick=()=>dialog.close();$('[data-show]').onchange=()=>{show=$('[data-show]').checked;sync();};$('[data-apply]').onclick=()=>action(apply);
 $('[data-add]').onclick=()=>{const entry=skies()[0];const id=crypto.randomUUID();const p={id,source:'capture',name:'Reflection probe '+(probes.length+1),sky:'capture:'+id,position:controls.target.toArray(),radius:20,strength:1,rotation:0,enabled:true,helper:true};probes.push(p);chooseMode('move');selected=p.id;render();action(apply);};
 $('[data-place]').onclick=()=>action(async()=>{await apply();placing=true;button.textContent='Click scene to place probe (Esc cancels)';});
 const cancel=()=>{placing=false;button.textContent='Reflection probes...';};const key=e=>{if(e.key==='Escape'){cancel();if(dialog.open){dialog.close();return;}deselect();}};addEventListener('keydown',key);
 function deselect(){if(!selected)return;selected=null;clearHelpers();draw();render();}
 let missed=null;
 let consumedPointer=null;
 const place=e=>{if(e.button!==0)return;
  if(!placing&&mover.start(e)){e.preventDefault();e.stopImmediatePropagation();return;}
  const rect=renderer.domElement.getBoundingClientRect(),ray=new THREE.Raycaster();ray.setFromCamera({x:(e.clientX-rect.left)/rect.width*2-1,y:-(e.clientY-rect.top)/rect.height*2+1},camera);
  if(!placing){helpers.updateMatrixWorld(true);const depth=camera.position.distanceTo(controls.target);ray.params.Line.threshold=camera.isOrthographicCamera?(camera.top-camera.bottom)/camera.zoom*6/rect.height:2*depth*Math.tan(camera.fov*Math.PI/360)*6/rect.height;const hit=ray.intersectObjects(helpers.children,false)[0];if(!hit){missed=selected?{id:e.pointerId,x:e.clientX,y:e.clientY}:null;return;}if(selected!==hit.object.userData.probeId)chooseMode('move');selected=hit.object.userData.probeId;consumedPointer=e.pointerId;e.preventDefault();e.stopImmediatePropagation();sync();render();return;}
  if(!current())return;e.preventDefault();e.stopImmediatePropagation();consumedPointer=e.pointerId;const hit=world()&&ray.intersectObject(world(),true).find(h=>!h.object.userData.reflectionProbeHelper);const point=hit?.point||ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,1,0),-controls.target.y),new THREE.Vector3());if(!point)return;if(current().source==='capture')point.y+=LIFT;current().position=point.toArray();cancel();sync();render();};renderer.domElement.addEventListener('pointerdown',place,true);
 const release=e=>{const m=missed;missed=null;if(m&&m.id===e.pointerId&&Math.hypot(e.clientX-m.x,e.clientY-m.y)<5)deselect();if(consumedPointer!==e.pointerId)return;consumedPointer=null;e.stopImmediatePropagation();};renderer.domElement.addEventListener('pointerup',release,true);
 $('[data-frame]').onclick=()=>{const p=current();if(!p)return;controls.target.fromArray(p.position);camera.position.copy(controls.target).add(new THREE.Vector3(p.radius,p.radius,p.radius));controls.update();toolbarPosition();};
 $('[data-source]').onchange=()=>{const capture=$('[data-source]').value==='capture';$('[data-sky-row]').hidden=capture;$('[data-capture]').hidden=!capture;};
 $('[data-capture]').onclick=()=>action(async()=>{const p=current();if(!p)return;status('Capturing the scene round the probe…');await new Promise(r=>setTimeout(r,20));recapture(p);sync();status('Captured again.');});
 // Place automatically: one captured probe over a small scene, a 2 x 2 grid over a large one (at
 // most four, the engine's limit), at street height, each covering its part with some overlap.
 // Earlier automatic probes are replaced; probes placed by hand are kept and count towards four.
 async function autoPlace(){
  const w=world();if(!w)throw new Error('Open a scene first: a probe captures what is round it.');
  const box=new THREE.Box3(),one=new THREE.Box3(),size=new THREE.Vector3();
  w.updateMatrixWorld(true);
  w.traverse(n=>{if(!n.isMesh||n.isInstancedMesh||!n.visible||n.userData.reflectionProbeHelper)return;one.setFromObject(n);one.getSize(size);if(size.y<.05*Math.max(size.x,size.z)&&size.x*size.z>250000)return;box.union(one);});
  if(box.isEmpty())throw new Error('Nothing in this scene to reflect.');
  box.getSize(size);const own=probes.filter(p=>!p.auto),room=4-own.length;if(room<=0)throw new Error('Four probes are placed already (the most a scene can have). Delete one first.');
  const n=Math.max(size.x,size.z)>80&&room>=4?2:1,made=[];
  for(let i=0;i<n;i++)for(let j=0;j<n;j++){const id=crypto.randomUUID();
   made.push({id,auto:true,source:'capture',name:'Automatic reflections '+(made.length+1),sky:'capture:'+id,
    position:[box.min.x+size.x*(i+.5)/n,box.min.y+2,box.min.z+size.z*(j+.5)/n],radius:Math.max(10,Math.hypot(size.x/n,size.z/n)*.75+5),strength:1,rotation:0,enabled:true,helper:true});}
  for(const old of probes.filter(p=>p.auto))delete assets[old.sky];
  probes=[...own,...made];
  for(let k=0;k<made.length;k++){status(`Capturing the scene round probe ${k+1} of ${made.length}…`);await new Promise(r=>setTimeout(r,20));recapture(made[k]);}
  selected=null;sync();render();status(`${made.length} probe${made.length===1?'':'s'} placed and captured: glossy surfaces now reflect the scene round them. Export takes them along.`);
 }
 $('[data-auto]').onclick=()=>action(autoPlace);autoButton.onclick=()=>action(async()=>{autoButton.disabled=true;autoButton.textContent='Capturing reflections…';try{await autoPlace();}finally{autoButton.disabled=false;autoButton.textContent='Reflections from the scene (automatic)';}});
 $('[data-delete]').onclick=()=>{probes=probes.filter(p=>p.id!==selected);selected=null;sync();render();};
 function restore(state){probes=(state?.probes||[]).map(p=>({...p,position:[...p.position]}));assets=state?.assets||{};selected=null;sync();render();const currentKey=storageKey;action(async()=>{for(const p of probes){if(assets[p.sky])continue;const sky=skies().find(s=>s.id===p.sky);if(sky)await ensureSky(p.sky);}if(storageKey===currentKey)sync();});}
 function setScene(key){if(storageKey===key)return;storageKey=key;try{restore(JSON.parse(localStorage.getItem(key)||'null'));}catch{restore(null);}}
 function tick(){setScene('rta-reflection-probes:'+sceneKey());mover.tick();toolbarPosition();if(root!==world()||performance.now()-lastRefresh>1500){root=world();lastRefresh=performance.now();engine.refresh();for(const p of probes){if(p.source==='capture'){if(!assets[p.sky]&&world()&&!captureJobs.has(p.id)){captureJobs.add(p.id);setTimeout(()=>{try{recapture(p);sync();}catch(e){status(e.message);}finally{captureJobs.delete(p.id);}},400);}continue;}if(!assets[p.sky]&&!skyJobs.has(p.sky)&&skies().some(s=>s.id===p.sky))action(async()=>{await ensureSky(p.sky);sync();});}}}
 return {tick,setScene,restore,autoPlace:()=>action(autoPlace),refresh:()=>engine.refresh(),exportState:()=>({probes:probes.map(({helper,...p})=>({...p,position:[...p.position]})),assets:Object.fromEntries(Object.entries(assets).filter(([id])=>probes.some(p=>p.sky===id)))}),dispose(){cancel();mover.dispose();floating.dispose();toolbar.remove();engine.dispose();clearHelpers();helpers.removeFromParent();dialog.remove();panel.remove();removeEventListener('keydown',key);renderer.domElement.removeEventListener('pointerdown',place,true);renderer.domElement.removeEventListener('pointerup',release,true);}};
}
