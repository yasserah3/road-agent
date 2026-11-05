// Floor views are self-contained model assets; no requests are made by this module.
const escapeXML=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
export function floorScale(info) {
  return Array.isArray(info?.floor_scale)&&info.floor_scale.length===3&&info.floor_scale.every(n=>Number.isFinite(n)&&n>0)?info.floor_scale.slice():[1,1,1];
}

export function floorPlanSVG(plan,scale=[1,1,1],title='Floor plan') {
  const [sx,,sz]=scale,b=plan?.bounds;
  if(!b || b.length!==4 || !b.every(Number.isFinite))throw new Error('This floor has no valid plan.');
  const [x0,z0,x1,z1]=[b[0]*sx,b[1]*sz,b[2]*sx,b[3]*sz],span=Math.max(x1-x0,z1-z0,1),pad=span*.12,font=span*.026;
  const n=value=>Number(value).toFixed(4),dimension=value=>Number(Number(value).toFixed(2)).toString(),point=p=>`${n(p[0]*sx)},${n(p[1]*sz)}`;
  const path=points=>'M '+points.map(point).join(' L ')+' Z';
  const polygons=(plan.rooms||[]).map((room,i)=>{
    const shape=[room.points,...room.holes||[]].map(path).join(' ');
    return `<path d="${shape}" fill="${i%2?'#dcead6':'#deebf6'}" fill-rule="evenodd" stroke="#9dafb8" stroke-width="${n(span*.0015)}"/><text x="${n(room.label[0]*sx)}" y="${n(room.label[1]*sz)}" text-anchor="middle" font-size="${n(font)}">${escapeXML(room.name)}<tspan x="${n(room.label[0]*sx)}" dy="${n(font*1.3)}">${n(room.area_m2*sx*sz).replace(/0+$/,'').replace(/\.$/,'')} m²</tspan></text>`;
  }).join('');
  const line=(part,colour,width)=>`<path d="M ${point(part.start)} L ${point(part.end)}" fill="none" stroke="${colour}" stroke-width="${n(width)}"/>`;
  const width=wall=>wall.thickness*(Math.abs(wall.end[0]-wall.start[0])>Math.abs(wall.end[1]-wall.start[1])?sz:sx);
  const walls=(plan.walls||[]).map(wall=>line(wall,'#344754',width(wall))).join('');
  const openings=(plan.openings||[]).map(opening=>line(opening,'#ffffff',width(opening)*1.1)+line(opening,opening.kind==='door'?'#aa7330':'#1688ba',width(opening)*.3)).join('');
  const holes=(plan.holes||[]).map(r=>`<rect x="${n(r[0]*sx)}" y="${n(r[2]*sz)}" width="${n((r[1]-r[0])*sx)}" height="${n((r[3]-r[2])*sz)}" fill="#fff" stroke="#738491" stroke-width="${n(span*.003)}" stroke-dasharray="${n(span*.015)}"/>`).join('');
  const columns=(plan.columns||[]).map(r=>`<rect x="${n(r[0]*sx)}" y="${n(r[1]*sz)}" width="${n((r[2]-r[0])*sx)}" height="${n((r[3]-r[1])*sz)}" fill="#344754"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n(x0-pad)} ${n(z0-pad)} ${n(x1-x0+pad*2)} ${n(z1-z0+pad*2)}" role="img" aria-label="${escapeXML(title)}"><title>${escapeXML(title)}</title><rect x="${n(x0-pad)}" y="${n(z0-pad)}" width="${n(x1-x0+pad*2)}" height="${n(z1-z0+pad*2)}" fill="#fafcfd"/><g font-family="Arial,sans-serif" fill="#263f50"><rect x="${n(x0)}" y="${n(z0)}" width="${n(x1-x0)}" height="${n(z1-z0)}" fill="#edf1f4"/>${polygons}${walls}${openings}${holes}${columns}<text x="${n((x0+x1)/2)}" y="${n(z1+pad*.65)}" text-anchor="middle" font-size="${n(font)}">${dimension(x1-x0)} × ${dimension(z1-z0)} m</text><text x="${n(x0)}" y="${n(z0-pad*.4)}" font-size="${n(font)}">${escapeXML(title)} · top = −Z</text></g></svg>`;
}

export function restoreFloorScene(asset,images) {
  const copy=structuredClone(asset);
  for(const image of copy.images||[]){
    if(typeof image.url!=='string'||!image.url.startsWith('floor-image:'))throw new Error('Invalid embedded floor image.');
    const value=images[image.url.slice('floor-image:'.length)];
    if(typeof value!=='string'||!/^data:image\/(png|jpeg|webp);base64,/.test(value))throw new Error('A floor texture is missing from this export.');
    image.url=value;
  }
  return copy;
}

// A cancellable camera move shared by entry and return to the road scene.
export function animateFloorCamera({camera,controls,position,target,duration=1200,signal,now=()=>performance.now(),frame=requestAnimationFrame}) {
  const start=now(),from=camera.position.clone(),look=controls.target.clone();
  return new Promise(resolve=>{
    const tick=time=>{
      if(signal?.aborted){resolve(false);return;}
      const t=duration<=0?1:Math.min(1,Math.max(0,(time-start)/duration)),ease=t*t*(3-2*t);
      camera.position.lerpVectors(from,position,ease);controls.target.lerpVectors(look,target,ease);camera.lookAt(controls.target);
      if(t<1)frame(tick);else resolve(true);
    };frame(tick);
  });
}

export function setupWebFloors({THREE,OrbitControls,selection,data,onOpen=()=>{},onClose=()=>{}}) {
  const $=id=>document.getElementById(id),dialog=$('floorExplorer'),host=$('floorExplorerContent'),tabs=[...document.querySelectorAll('[data-floor-mode]')];
  const catalog=data.floorCatalog||{},imageCache=new Map();
  let info=null,floor=null,mode='plan',renderer=null,stage=null,root=null,camera=null,topCamera=null,controls=null,topControls=null,bounds=null,serial=0,ready=false;
  let entering=null,flight=null,entered=false,opened=false,viewMode='top';
  const reduced=()=>typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  const dispose=root=>{if(!root)return;const geometry=new Set(),materials=new Set(),textures=new Set();root.traverse(node=>{if(node.geometry)geometry.add(node.geometry);for(const material of [].concat(node.material||[])){materials.add(material);for(const value of Object.values(material))if(value?.isTexture)textures.add(value);}});geometry.forEach(v=>v.dispose());materials.forEach(v=>v.dispose());textures.forEach(v=>v.dispose());};
  const fit=(cam,isTop,aspect)=>{
    const size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3()),radius=Math.max(size.length()/2,1);
    if(isTop){let w=Math.max(size.x/2,.5)*1.15,h=Math.max(size.z/2,.5)*1.15;if(w/h<aspect)w=h*aspect;else h=w/aspect;cam.left=-w;cam.right=w;cam.top=h;cam.bottom=-h;cam.zoom=1;cam.position.copy(center).add(new THREE.Vector3(0,radius*3,0));cam.up.set(0,0,-1);}
    else{cam.aspect=aspect;const angle=Math.min(THREE.MathUtils.degToRad(cam.fov)/2,Math.atan(Math.tan(THREE.MathUtils.degToRad(cam.fov)/2)*aspect));cam.position.copy(center).addScaledVector(new THREE.Vector3(1,.95,1).normalize(),radius/Math.sin(angle)*1.2);}
    cam.near=.05;cam.far=Math.max(1000,radius*20);cam.lookAt(center);cam.updateProjectionMatrix();return center;
  };
  const resize=()=>{
    if(!renderer||!bounds)return;
    const w=Math.max(1,host.clientWidth),h=Math.max(1,host.clientHeight);renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
    topControls.target.copy(fit(topCamera,true,w/h));topControls.update();
  };
  const captureImages=()=>{
    const key=info.object_id+':'+(info.floor_revision||'')+':'+floor.id+':'+floorScale(info).join(',');if(imageCache.has(key))return imageCache.get(key);
    const perspective=camera.clone(),top=topCamera.clone();fit(perspective,false,4/3);fit(top,true,4/3);
    const pixelRatio=renderer.getPixelRatio();renderer.setPixelRatio(1);renderer.setSize(1024,768,false);renderer.render(stage,perspective);const perspectiveImage=renderer.domElement.toDataURL('image/png');
    renderer.render(stage,top);const topImage=renderer.domElement.toDataURL('image/png');renderer.setPixelRatio(pixelRatio);resize();
    const images={perspective:perspectiveImage,top:topImage};imageCache.set(key,images);if(imageCache.size>12)imageCache.delete(imageCache.keys().next().value);return images;
  };
  const showMode=value=>{
    flight?.abort();flight=null;
    mode=value;if(value==='top'||value==='perspective')viewMode=value;for(const tab of tabs)tab.setAttribute('aria-selected',String(tab.dataset.floorMode===mode));
    $('floorPlanView').hidden=false;$('floorRenderImage').hidden=!ready;
    if(renderer)renderer.domElement.hidden=!ready;
    if(controls)controls.enabled=viewMode==='perspective';if(topControls)topControls.enabled=viewMode==='top';
    $('floorExplorerDownload').disabled=!floor||mode!=='plan'&&!ready;
    if(floor)$('floorPlanView').innerHTML=floorPlanSVG(floor.plan,floorScale(info),floor.name);
    if(ready){const images=captureImages();$('floorRenderImage').src=images.top;$('floorPerspectiveImage').src=images.perspective;}
  };
  const close=()=>{
    entering?.abort();entering=null;flight?.abort();flight=null;
    serial++;ready=false;
    opened=false;dialog.hidden=true;
    if(renderer){renderer.setAnimationLoop(null);controls.dispose();topControls.dispose();dispose(root);renderer.dispose();renderer.forceContextLoss();renderer.domElement.remove();}
    renderer=stage=root=camera=topCamera=controls=topControls=bounds=null;
    if(entered){entered=false;onClose();}updateAvailability();
  };
  const loadFloor=async(animate=false)=>{
    if(flight)mode='top';
    flight?.abort();flight=null;
    const current=++serial;ready=false;$('floorRenderImage').removeAttribute('src');floor=(catalog[info.object_id]?.floors||[]).find(value=>value.id===$('floorExplorerSelect').value);
    if(!floor)return;
    $('floorExplorerStatus').textContent='Opening '+floor.name+'…';showMode(mode);
    if(root){stage.remove(root);dispose(root);root=null;}
    try{
      const loaded=await new THREE.ObjectLoader().parseAsync(restoreFloorScene(floor.scene,data.floorImages||{}));
      if(current!==serial){dispose(loaded);return;}
      loaded.scale.fromArray(floorScale(info));loaded.updateMatrixWorld(true);
      const box=new THREE.Box3().setFromObject(loaded),center=box.getCenter(new THREE.Vector3());loaded.position.sub(new THREE.Vector3(center.x,box.min.y,center.z));
      loaded.traverse(node=>{if(node.isMesh){node.castShadow=true;node.receiveShadow=true;}});root=loaded;
      if(!renderer){
        renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.5));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.AgXToneMapping;renderer.toneMappingExposure=1.15;
        renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;renderer.shadowMap.autoUpdate=false;host.append(renderer.domElement);
        stage=new THREE.Scene();stage.background=new THREE.Color('#e7edf2');stage.add(new THREE.HemisphereLight(0xffffff,0x8d9aa4,2.5));
        camera=new THREE.PerspectiveCamera(45,1,.05,1000);topCamera=new THREE.OrthographicCamera(-10,10,10,-10,.05,1000);
        controls=new OrbitControls(camera,renderer.domElement);topControls=new OrbitControls(topCamera,renderer.domElement);topControls.enableRotate=false;
        controls.maxPolarAngle=Math.PI*.49;controls.enableDamping=true;topControls.enableDamping=true;
        renderer.setAnimationLoop(()=>{if(!ready||!opened)return;if(!flight)(viewMode==='top'?topControls:controls).update();renderer.render(stage,viewMode==='top'?topCamera:camera);});
      }
      stage.add(root);bounds=new THREE.Box3().setFromObject(root);
      for(const light of stage.children.filter(node=>node.isDirectionalLight)){stage.remove(light,light.target);light.shadow.map?.dispose();}
      const radius=Math.max(bounds.getSize(new THREE.Vector3()).length()/2,2),light=new THREE.DirectionalLight(0xffffff,3);light.position.set(radius,radius*2,radius);light.castShadow=true;light.shadow.mapSize.set(1024,1024);light.shadow.camera.left=light.shadow.camera.bottom=-radius*2;light.shadow.camera.right=light.shadow.camera.top=radius*2;light.shadow.camera.far=radius*8;light.shadow.normalBias=.025;stage.add(light,light.target);renderer.shadowMap.needsUpdate=true;
      controls.target.copy(fit(camera,false,host.clientWidth/Math.max(host.clientHeight,1)));controls.minDistance=.1;controls.maxDistance=radius*30;controls.update();resize();ready=true;showMode(mode);
      if(animate&&mode==='top'){
        // Move from an angled view to an exactly matching overhead projection.
        const destination=topCamera.position.clone(),center=bounds.getCenter(new THREE.Vector3());
        const halfHeight=topCamera.top,altitude=halfHeight/Math.tan(THREE.MathUtils.degToRad(camera.fov)/2);
        destination.copy(center).add(new THREE.Vector3(0,altitude,.0001));
        showMode('perspective');controls.enabled=false;flight=new AbortController();const active=flight;
        animateFloorCamera({camera,controls,position:destination,target:center,duration:reduced()?0:900,signal:active.signal}).then(done=>{if(done&&current===serial)showMode('top');});
      }
      const count=new Set((floor.plan.rooms||[]).map(room=>room.id)).size;
      $('floorExplorerStatus').textContent=`${floor.name} · elevation ${(floor.elevation_m*floorScale(info)[1]).toFixed(2)} m · height ${(floor.height_m*floorScale(info)[1]).toFixed(2)} m\n${count?count+' room(s).':'Footprint only: interior rooms are not modeled.'} Drag to orbit / pan; scroll to zoom. Images use studio lighting.`;
    }catch(error){if(current===serial)$('floorExplorerStatus').textContent='Could not open this floor: '+error.message;}
  };
  const updateAvailability=()=>{
    const selected=selection.selected,entry=selected&&catalog[selected.object_id],available=!!entry?.floors?.length;
    $('buildingFloorsOpen').hidden=!available;$('buildingFloorsOpen').textContent=entering?'Cancel floor transition':'Explore building floors';
    const picker=$('buildingFloorChoice'),previous=picker.value;picker.hidden=!available;picker.disabled=!!entering;
    picker.replaceChildren();for(const item of entry?.floors||[]){const option=document.createElement('option');option.value=item.id;option.textContent=item.name;picker.append(option);}if(entry?.floors?.some(item=>item.id===previous))picker.value=previous;
    $('buildingFloorsNote').textContent=!selected?'':available?'Floor plan, interactive 3D and rendered images.':entry?.reason||(!data.floorsIncluded?'Floor views were not included in this export.':'No structured floor data is available for this model.');
  };
  $('buildingFloorsOpen').onclick=async()=>{
    if(entering){close();return;}
    info=selection.selected;const entry=info&&catalog[info.object_id];if(!entry?.floors?.length)return;
    $('floorExplorerTitle').textContent=(info.properties?.name||info.name)+' · Floors';$('floorExplorerSelect').replaceChildren();
    for(const item of entry.floors){const option=document.createElement('option');option.value=item.id;option.textContent=item.name;$('floorExplorerSelect').append(option);}
    const chosen=$('buildingFloorChoice').value; $('floorExplorerSelect').value=chosen;
    mode='top';viewMode='top';const attempt=new AbortController();entering=attempt;entered=true;updateAvailability();
    try{
      const completed=await onOpen(info,entry.floors.find(item=>item.id===chosen)||entry.floors[0],attempt.signal);
      if(attempt.signal.aborted||completed===false)return;
      entering=null;opened=true;dialog.hidden=false;loadFloor();updateAvailability();
    }catch(error){close();$('buildingFloorsNote').textContent='Could not explore floors: '+error.message;}
  };
  for(const tab of tabs)tab.onclick=()=>showMode(tab.dataset.floorMode);
  $('floorExplorerBack').onclick=close;
  $('buildingFloorChoice').onchange=()=>$('buildingFloorsOpen').onclick();
  $('floorExplorerSelect').onchange=()=>{mode='top';viewMode='top';loadFloor(true);};$('floorExplorerClose').onclick=close;dialog.addEventListener('close',()=>{if(renderer)close();});
  window.addEventListener('keydown',event=>{if((opened||entering)&&event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();close();}},true);
  window.addEventListener('resize',resize);
  window.addEventListener('road-building-selected',()=>{if(entering)close();updateAvailability();});window.addEventListener('road-building-cleared',()=>{if(opened||entering)close();updateAvailability();});updateAvailability();
  $('floorExplorerDownload').onclick=()=>{
    if(!floor)return;const name=((info.properties?.name||info.name)+'-'+floor.name).replace(/[^\p{L}\p{N}._-]/gu,'_'),link=document.createElement('a');let url;
    if(mode==='plan'){url=URL.createObjectURL(new Blob([floorPlanSVG(floor.plan,floorScale(info),floor.name)],{type:'image/svg+xml'}));link.href=url;link.download=name+'-plan.svg';}
    else{
      let png;if(mode.endsWith('-image'))png=captureImages()[mode.startsWith('top')?'top':'perspective'];else{renderer.render(stage,mode==='top'?topCamera:camera);png=renderer.domElement.toDataURL('image/png');}
      const binary=atob(png.slice(png.indexOf(',')+1));url=URL.createObjectURL(new Blob([Uint8Array.from(binary,char=>char.charCodeAt(0))],{type:'image/png'}));link.href=url;link.download=name+'-'+mode+'.png';
    }
    document.body.append(link);link.click();link.remove();if(url)setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  return {close,get isOpen(){return opened;}};
}
