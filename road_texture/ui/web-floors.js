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

export function floorAtHeight(floors,info,y,base=0) {
  if(!Number.isFinite(y))return floors[0];
  const sy=floorScale(info)[1],origin=info.floor_pose?.position?.[1]??base;
  return floors.find(f=>y>=origin+f.elevation_m*sy-.05&&y<origin+(f.elevation_m+f.height_m)*sy-.05)||floors.at(-1);
}

export function setupWebFloors({THREE,OrbitControls,selection,data,city,onOpen=()=>{},onClose=()=>{}}) {
  const $=id=>document.getElementById(id),panel=$('floorExplorer'),catalog=data.floorCatalog||{};
  let info=null,items=[],group=null,chosen=null,outline=null,serial=0,explored=false,flight=null,saved=null,hidden=[],mini=null,miniCamera=null,miniControls=null,miniScene=null,miniRoot=null,returning=false,keys=new Set(),last=0;
  const reduced=()=>typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  const dispose=root=>{const gs=new Set(),ms=new Set(),ts=new Set();root?.traverse(n=>{if(n.geometry)gs.add(n.geometry);for(const m of [].concat(n.material||[])){ms.add(m);Object.values(m).forEach(v=>{if(v?.isTexture)ts.add(v);});}});gs.forEach(g=>g.dispose());ms.forEach(m=>m.dispose());ts.forEach(t=>t.dispose());};
  const duration=ms=>reduced()?0:ms;
  const clearOutline=()=>{if(outline){city.scene.remove(outline);dispose(outline);outline=null;}};
  const restore=()=>{
    flight?.abort();flight=null;explored=false;returning=false;if(city){city.controls.enabled=true;city.camera.clearViewOffset();city.renderer.domElement.style.pointerEvents='';}$('floorMiniSection').hidden=true;hidden.forEach(([root,visible])=>root.visible=visible);hidden=[];
    if(group){group.visible=false;for(const item of items){item.root.visible=true;if(item.basePosition)item.root.position.copy(item.basePosition);}}
    group?.updateMatrixWorld(true);$('floorExploreAction').disabled=!chosen;$('floorExploreAction').textContent='Explore floor';
  };
  const close=()=>{
    serial++;restore();clearOutline();panel.hidden=true;keys.clear();
    if(group){city.scene.remove(group);dispose(group);group=null;}items=[];chosen=null;
    if(mini){mini.setAnimationLoop(null);miniControls.dispose();mini.dispose();mini.forceContextLoss();mini.domElement.remove();mini=null;}
    if(saved){returning=true;city.renderer.domElement.style.pointerEvents='none';const before=saved;saved=null;city.controls.enabled=false;flight=new AbortController();animateFloorCamera({camera:city.camera,controls:city.controls,position:before.position,target:before.target,duration:duration(900),signal:flight.signal}).then(done=>{if(done){returning=false;city.renderer.domElement.style.pointerEvents='';city.controls.enabled=true;onClose(before.free);}});}
  };
  const makeMini=()=>{
    if(!city)return;if(mini){if(miniRoot)miniScene.remove(miniRoot);miniRoot=chosen.root.clone(true);miniRoot.position.set(0,0,0);miniScene.add(miniRoot);fitMini();return;}
    const host=$('floorMiniView');mini=new THREE.WebGLRenderer({antialias:true});mini.setPixelRatio(Math.min(devicePixelRatio||1,1.5));mini.outputColorSpace=city.renderer.outputColorSpace;mini.toneMapping=THREE.AgXToneMapping;mini.toneMappingExposure=1.15;host.append(mini.domElement);
    miniScene=new THREE.Scene();miniScene.background=new THREE.Color('#182c37');miniScene.add(new THREE.HemisphereLight(0xffffff,0x728795,2.6));const sun=new THREE.DirectionalLight(0xffffff,3);sun.position.set(15,30,20);miniScene.add(sun);miniRoot=chosen.root.clone(true);miniRoot.position.set(0,0,0);miniScene.add(miniRoot);miniCamera=city.camera.clone();miniControls=new OrbitControls(miniCamera,mini.domElement);miniControls.target.copy(city.controls.target);miniControls.enableDamping=true;mini.domElement.tabIndex=0;mini.domElement.setAttribute('aria-label','Scene preview: drag to orbit, scroll to zoom, WASD and Q/E to move');
    fitMini();mini.domElement.addEventListener('pointerdown',()=>mini.domElement.focus());
    mini.domElement.addEventListener('keydown',e=>{if(['w','a','s','d','q','e'].includes(e.key.toLowerCase())){e.preventDefault();e.stopPropagation();keys.add(e.key.toLowerCase());}});mini.domElement.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));mini.domElement.addEventListener('blur',()=>keys.clear());
    mini.setAnimationLoop(now=>{if(panel.hidden)return;const dt=Math.min((now-last)/1000,.05);last=now;const w=host.clientWidth,h=host.clientHeight;if(mini.domElement.clientWidth!==w||mini.domElement.clientHeight!==h)mini.setSize(w,h,false);miniCamera.aspect=w/Math.max(h,1);miniCamera.updateProjectionMatrix();
      const forward=miniCamera.getWorldDirection(new THREE.Vector3());forward.y=0;forward.normalize();const right=new THREE.Vector3().crossVectors(forward,miniCamera.up).normalize(),move=new THREE.Vector3();if(keys.has('w'))move.add(forward);if(keys.has('s'))move.sub(forward);if(keys.has('d'))move.add(right);if(keys.has('a'))move.sub(right);if(keys.has('e'))move.y++;if(keys.has('q'))move.y--;if(move.lengthSq()){move.normalize().multiplyScalar(dt*8);miniCamera.position.add(move);miniControls.target.add(move);}miniControls.update();mini.render(miniScene,miniCamera);
    });
  };
  const fitMini=()=>{const box=new THREE.Box3().setFromObject(miniRoot),center=box.getCenter(new THREE.Vector3()),radius=Math.max(box.getSize(new THREE.Vector3()).length()/2,1);miniCamera.position.copy(center).addScaledVector(new THREE.Vector3(1,1,1).normalize(),radius*3.4);miniCamera.near=.02;miniCamera.far=radius*100;miniCamera.clearViewOffset();miniControls.target.copy(center);miniControls.update();};
  const choose=id=>{
    const item=items.find(v=>v.id===id);if(!item)return;restore();chosen=item;clearOutline();
    outline=new THREE.Group();outline.matrixAutoUpdate=false;item.root.updateWorldMatrix(true,true);outline.matrix.copy(item.root.matrixWorld);
    // A luminous fascia follows actual wall runs, including stepped room outlines.
    for(const wall of item.plan.walls||[]){const a=wall.start,b=wall.end,dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);if(!length)continue;const geometry=new THREE.BoxGeometry(length+.08,.14,wall.thickness+.16),material=new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.92,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});const band=new THREE.Mesh(geometry,material);band.position.set((a[0]+b[0])/2,item.elevation_m+item.height_m*.12,(a[1]+b[1])/2);band.rotation.y=-Math.atan2(dz,dx);band.renderOrder=12;outline.add(band);}
    city.scene.add(outline);
    $('floorExplorerSelect').value=id;$('buildingFloorChoice').value=id;$('floorExplorerTitle').textContent=(info.properties?.name||info.name)+' - '+item.name;
    $('floorPlanView').innerHTML=floorPlanSVG(item.plan,floorScale(info),item.name);
    const count=new Set((item.plan.rooms||[]).map(r=>r.id)).size;$('floorExplorerStatus').textContent=`${item.name} | ${count} rooms | elevation ${(item.elevation_m*floorScale(info)[1]).toFixed(2)} m | height ${(item.height_m*floorScale(info)[1]).toFixed(2)} m`;
    $('floorExploreAction').disabled=false;
  };
  const prepare=async detail=>{
    if(!city)return;
    if(info?.id===detail.id && items.length){choose(floorAtHeight(items,info,detail.hit_y,selection.bounds(info.id).min.y).id);return;}
    close();const token=++serial;info=selection.selected;const entry=catalog[info?.object_id];if(!entry?.floors?.length)return;
    panel.hidden=false;$('buildingInfoPanel').hidden=true;$('floorExplorerStatus').textContent='Loading building floors...';$('floorExploreAction').disabled=true;
    const loaded=[];try{
      for(const item of entry.floors){const root=await new THREE.ObjectLoader().parseAsync(restoreFloorScene(item.scene,data.floorImages||{}));loaded.push({...item,root});if(token!==serial){loaded.forEach(v=>dispose(v.root));return;}}
      items=loaded;group=new THREE.Group();items.forEach(v=>group.add(v.root));const b=new THREE.Box3().setFromObject(group),center=b.getCenter(new THREE.Vector3());const origin=info.floor_origin||[center.x,b.min.y,center.z];items.forEach(v=>{v.root.position.sub(new THREE.Vector3(...origin));v.basePosition=v.root.position.clone();v.root.userData.road_object=info;});
      group.scale.fromArray(floorScale(info));const actual=selection.bounds(info.id);if(info.floor_pose){group.position.fromArray(info.floor_pose.position);group.quaternion.fromArray(info.floor_pose.quaternion);}else if(selection.transform?.(info.id)){selection.transform(info.id).decompose(group.position,group.quaternion,group.scale);}else{const size=actual.getSize(new THREE.Vector3()),local=b.getSize(new THREE.Vector3());if(Math.abs(size.x-local.z)<Math.abs(size.x-local.x))group.rotation.y=Math.PI/2;const center=actual.getCenter(new THREE.Vector3());group.position.set(center.x,actual.min.y,center.z);}
      city.scene.add(group);group.visible=false;group.updateMatrixWorld(true);$('floorExplorerSelect').replaceChildren();items.forEach(item=>{const option=document.createElement('option');option.value=item.id;option.textContent=item.name;$('floorExplorerSelect').append(option);});choose(floorAtHeight(items,info,detail.hit_y,actual.min.y).id);
    }catch(error){loaded.forEach(v=>dispose(v.root));$('floorExplorerStatus').textContent='Could not load floors: '+error.message;}
  };
  const explore=async()=>{
    if(!chosen||explored)return;restore();clearOutline();saved||={position:city.camera.position.clone(),target:city.controls.target.clone(),free:city.isFree()};onOpen();explored=true;city.camera.setViewOffset(innerWidth,innerHeight,-Math.min(380,innerWidth*.33)/2,0,innerWidth,innerHeight);city.controls.enabled=false;city.renderer.domElement.style.pointerEvents='none';hidden=selection.roots(info.id).map(r=>[r,r.visible]);hidden.forEach(([r])=>r.visible=false);
    const index=items.indexOf(chosen);items.forEach((item,i)=>item.root.visible=i<=index);group.visible=true;$('floorMiniSection').hidden=false;makeMini();
    const lift=chosen.height_m*1.25,controller=new AbortController();flight=controller;$('floorExploreAction').disabled=true;$('floorExploreAction').textContent='Exploring floor...';
    await new Promise(resolve=>{const start=performance.now();const tick=now=>{if(controller.signal.aborted){resolve();return;}const t=duration(850)?Math.min((now-start)/850,1):1;chosen.root.position.y= (chosen.basePosition?.y||0)+t*t*(3-2*t)*lift;group.updateMatrixWorld(true);if(t<1)requestAnimationFrame(tick);else resolve();};requestAnimationFrame(tick);});
    if(controller.signal.aborted)return;const box=new THREE.Box3().setFromObject(chosen.root),center=box.getCenter(new THREE.Vector3()),size=box.getSize(new THREE.Vector3()),half=Math.max(size.z,size.x/Math.max(.3,(innerWidth-390)/innerHeight))/2,altitude=half/Math.tan(THREE.MathUtils.degToRad(city.camera.fov)/2)*1.3+size.y;
    const done=await animateFloorCamera({camera:city.camera,controls:city.controls,position:center.clone().add(new THREE.Vector3(0,altitude,.001)),target:center,duration:duration(1200),signal:controller.signal});if(done){city.controls.enabled=false;$('floorExploreAction').textContent='Floor explored';}
  };
  const available=()=>{const selected=selection.selected,entry=selected&&catalog[selected.object_id],ok=!!entry?.floors?.length;$('buildingFloorsOpen').hidden=!ok;$('buildingFloorsOpen').textContent='Select building floor';const picker=$('buildingFloorChoice');picker.hidden=!ok;picker.replaceChildren();for(const item of entry?.floors||[]){const option=document.createElement('option');option.value=item.id;option.textContent=item.name;picker.append(option);}$('buildingFloorsNote').textContent=!selected?'':ok?'Click a floor on the building or choose it here. Explore floor starts the animation.':entry?.reason||(!data.floorsIncluded?'Floor views were not included in this export.':'No structured floor data is available for this model.');};
  $('buildingFloorsOpen').onclick=()=>prepare(selection.selected);
  $('buildingFloorChoice').onchange=()=>{if(info?.id===selection.selected?.id)choose($('buildingFloorChoice').value);else prepare(selection.selected);};
  $('floorExplorerSelect').onchange=()=>choose($('floorExplorerSelect').value);$('floorExploreAction').onclick=explore;$('floorExplorerBack').onclick=close;$('floorExplorerClose').onclick=close;
  $('floorExplorerDownload').onclick=()=>{if(!chosen)return;const url=URL.createObjectURL(new Blob([floorPlanSVG(chosen.plan,floorScale(info),chosen.name)],{type:'image/svg+xml'})),a=document.createElement('a');a.href=url;a.download=chosen.name+'-plan.svg';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
  window.addEventListener('resize',()=>{if(explored)city.camera.setViewOffset(innerWidth,innerHeight,-Math.min(380,innerWidth*.33)/2,0,innerWidth,innerHeight);});
  window.addEventListener('road-building-selected',e=>{available();prepare(e?.detail||selection.selected);});window.addEventListener('road-building-cleared',()=>{close();info=null;available();});window.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){e.stopImmediatePropagation();close();}},true);available();
  return {close,get isOpen(){return false;},get isLocked(){return explored||returning;}};
}
