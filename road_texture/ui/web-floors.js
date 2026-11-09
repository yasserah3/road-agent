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

export function canSelectBuildingFloor(selectedId,focusedId,focusing=false) {
  return !!selectedId && selectedId===focusedId && !focusing;
}

export function setupWebFloors({THREE,OrbitControls,selection,data,city,onOpen=()=>{},onClose=()=>{}}) {
  const $=id=>document.getElementById(id),panel=$('floorExplorer'),catalog=data.floorCatalog||{};
  let info=null,items=[],group=null,chosen=null,outline=null,serial=0,explored=false,flight=null,saved=null,hidden=[],mini=null,miniCamera=null,miniControls=null,miniScene=null,miniRoot=null,returning=false,keys=new Set(),last=0,focusedBuildingId=null;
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
    serial++;restore();clearOutline();$('floorHover').hidden=true;hoverKey='';if(city)city.renderer.domElement.style.cursor='';panel.hidden=true;keys.clear();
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
  const showHighlight=item=>{
    clearOutline();outline=new THREE.Group();outline.matrixAutoUpdate=false;item.root.updateWorldMatrix(true,true);outline.matrix.copy(item.root.matrixWorld);outline.userData.webSelectionOverlay=true;
    const shape=item.root.clone(true);shape.position.set(0,0,0);shape.quaternion.identity();shape.scale.set(1,1,1);
    const meshes=[];shape.traverse(n=>{n.userData={webSelectionOverlay:true};if(n.isMesh)meshes.push(n);});
    for(const mesh of meshes){const source=[].concat(mesh.material)[0];mesh.geometry=mesh.geometry.clone();mesh.material=new THREE.MeshStandardMaterial({color:0xffe5ac,emissive:0xffd07a,emissiveIntensity:1.3,transparent:true,opacity:.3,depthWrite:false,depthTest:true,toneMapped:false,side:source.side,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3});mesh.renderOrder=15;const edges=new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry,35),new THREE.LineBasicMaterial({color:0xfff4d7,transparent:true,opacity:.85,depthTest:true,toneMapped:false}));edges.userData.webSelectionOverlay=true;edges.renderOrder=16;mesh.add(edges);}
    outline.add(shape);city.scene.add(outline);
  };
  const highlightFacade=(record,floor,building=false)=>{
    clearOutline();outline=new THREE.Group();outline.userData.webSelectionOverlay=true;city.renderer.localClippingEnabled=true;
    const sy=floorScale(record)[1],lo=(record.floor_pose?.position?.[1]??selection.bounds(record.id).min.y)+((floor?.elevation_m||0)-(record.floor_origin?.[1]||0))*sy,hi=lo+(floor?.height_m||1)*sy;
    const planes=building?[]:[new THREE.Plane(new THREE.Vector3(0,1,0),-lo),new THREE.Plane(new THREE.Vector3(0,-1,0),hi)];
    for(const root of selection.roots(record.id))root.traverseVisible(source=>{if(!source.isMesh||source.userData.webSelectionOverlay)return;const mesh=source.clone(false);mesh.geometry=source.geometry.clone();mesh.material=new THREE.MeshStandardMaterial({color:building?0x65b6ff:0xffe8ba,emissive:building?0x0066ff:0xffc969,emissiveIntensity:1.5,transparent:true,opacity:.4,depthWrite:false,toneMapped:false,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3,clippingPlanes:planes});mesh.matrixAutoUpdate=false;mesh.matrix.copy(source.matrixWorld);mesh.userData={webSelectionOverlay:true};mesh.renderOrder=15;outline.add(mesh);});city.scene.add(outline);
  };
  const renderPlan=item=>{
    if(item.planImage){$('floorPlanRender').src=item.planImage;return;}
    const stage=new THREE.Scene();const model=item.root.clone(true);model.position.set(0,0,0);model.visible=true;stage.add(model,new THREE.HemisphereLight(0xffffff,0xb2b0a0,3));const light=new THREE.DirectionalLight(0xffffff,3);light.position.set(12,30,15);stage.add(light);
    const box=new THREE.Box3().setFromObject(model),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3()),span=Math.max(size.x,size.z)*1.12,radius=Math.max(size.length(),1);const camera=new THREE.OrthographicCamera(-span/2,span/2,span/2,-span/2,.05,radius*6);camera.position.copy(center).add(new THREE.Vector3(0,radius*3,0));camera.up.set(0,0,-1);camera.lookAt(center);
    const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true});renderer.setSize(800,800);renderer.setClearColor(0,0);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.AgXToneMapping;renderer.toneMappingExposure=1.2;renderer.render(stage,camera);item.planImage=renderer.domElement.toDataURL('image/png');$('floorPlanRender').src=item.planImage;renderer.dispose();renderer.forceContextLoss();
  };
  const choose=id=>{
    const item=items.find(v=>v.id===id);if(!item)return;restore();chosen=item;clearOutline();
    showHighlight(item);
    $('floorExplorerSelect').value=id;$('buildingFloorChoice').value=id;$('floorExplorerTitle').textContent=(info.properties?.name||info.name)+' - '+item.name;
    renderPlan(item);
    const count=new Set((item.plan.rooms||[]).map(r=>r.id)).size;$('floorExplorerStatus').textContent=`${item.name} | ${count} rooms | elevation ${(item.elevation_m*floorScale(info)[1]).toFixed(2)} m | height ${(item.height_m*floorScale(info)[1]).toFixed(2)} m`;
    $('floorExploreAction').disabled=false;
  };
  const prepare=async detail=>{
    if(!city||!canSelectBuildingFloor(detail?.id,focusedBuildingId,selection.isFocusing))return;
    if(info?.id===detail.id && items.length){choose(detail.floor_choice||floorAtHeight(items,info,detail.hit_y,selection.bounds(info.id).min.y).id);return;}
    close();const token=++serial;info=selection.selected;const entry=catalog[info?.object_id];if(!entry?.floors?.length)return;
    panel.hidden=false;$('buildingInfoPanel').hidden=true;$('floorExplorerStatus').textContent='Loading building floors...';$('floorExploreAction').disabled=true;
    const loaded=[];try{
      for(const item of entry.floors){const root=await new THREE.ObjectLoader().parseAsync(restoreFloorScene(item.scene,data.floorImages||{}));loaded.push({...item,root});if(token!==serial){loaded.forEach(v=>dispose(v.root));return;}}
      items=loaded;group=new THREE.Group();items.forEach(v=>group.add(v.root));const b=new THREE.Box3().setFromObject(group),center=b.getCenter(new THREE.Vector3());const origin=info.floor_origin||[center.x,b.min.y,center.z];items.forEach(v=>{v.root.position.sub(new THREE.Vector3(...origin));v.basePosition=v.root.position.clone();v.root.userData.road_object=info;});
      group.scale.fromArray(floorScale(info));const actual=selection.bounds(info.id);if(info.floor_pose){group.position.fromArray(info.floor_pose.position);group.quaternion.fromArray(info.floor_pose.quaternion);}else if(selection.transform?.(info.id)){selection.transform(info.id).decompose(group.position,group.quaternion,group.scale);}else{const size=actual.getSize(new THREE.Vector3()),local=b.getSize(new THREE.Vector3());if(Math.abs(size.x-local.z)<Math.abs(size.x-local.x))group.rotation.y=Math.PI/2;const center=actual.getCenter(new THREE.Vector3());group.position.set(center.x,actual.min.y,center.z);}
      city.scene.add(group);group.visible=false;group.updateMatrixWorld(true);$('floorExplorerSelect').replaceChildren();items.forEach(item=>{const option=document.createElement('option');option.value=item.id;option.textContent=item.name;$('floorExplorerSelect').append(option);});choose(detail.floor_choice||floorAtHeight(items,info,detail.hit_y,actual.min.y).id);
    }catch(error){loaded.forEach(v=>dispose(v.root));$('floorExplorerStatus').textContent='Could not load floors: '+error.message;}
  };
  const explore=async()=>{
    if(!chosen||explored)return;restore();hoverKey='';hideHover();clearOutline();saved||={position:city.camera.position.clone(),target:city.controls.target.clone(),free:city.isFree()};onOpen();explored=true;city.camera.setViewOffset(innerWidth,innerHeight,-Math.min(380,innerWidth*.33)/2,0,innerWidth,innerHeight);city.controls.enabled=false;city.renderer.domElement.style.pointerEvents='none';hidden=selection.roots(info.id).map(r=>[r,r.visible]);hidden.forEach(([r])=>r.visible=false);
    const index=items.indexOf(chosen);items.forEach((item,i)=>item.root.visible=i<=index);group.visible=true;$('floorMiniSection').hidden=false;makeMini();
    const lift=chosen.height_m*1.25,controller=new AbortController();flight=controller;$('floorExploreAction').disabled=true;$('floorExploreAction').textContent='Exploring floor...';
    await new Promise(resolve=>{const start=performance.now();const tick=now=>{if(controller.signal.aborted){resolve();return;}const t=duration(850)?Math.min((now-start)/850,1):1;chosen.root.position.y= (chosen.basePosition?.y||0)+t*t*(3-2*t)*lift;group.updateMatrixWorld(true);if(t<1)requestAnimationFrame(tick);else resolve();};requestAnimationFrame(tick);});
    if(controller.signal.aborted)return;const box=new THREE.Box3().setFromObject(chosen.root),center=box.getCenter(new THREE.Vector3()),size=box.getSize(new THREE.Vector3()),half=Math.max(size.z,size.x/Math.max(.3,(innerWidth-390)/innerHeight))/2,altitude=half/Math.tan(THREE.MathUtils.degToRad(city.camera.fov)/2)*1.3+size.y;
    const done=await animateFloorCamera({camera:city.camera,controls:city.controls,position:center.clone().add(new THREE.Vector3(0,altitude,.001)),target:center,duration:duration(1200),signal:controller.signal});if(done){city.controls.enabled=false;$('floorExploreAction').textContent='Floor explored';}
  };
  const available=()=>{const selected=selection.selected,entry=selected&&catalog[selected.object_id],ok=!!entry?.floors?.length;$('buildingFloorsOpen').hidden=!ok;$('buildingFloorsOpen').textContent='Select building floor';const picker=$('buildingFloorChoice');picker.hidden=!ok;picker.disabled=selection.isFocusing||!canSelectBuildingFloor(selected?.id,focusedBuildingId);$('buildingFloorsOpen').disabled=picker.disabled;picker.replaceChildren();for(const item of entry?.floors||[]){const option=document.createElement('option');option.value=item.id;option.textContent=item.name;picker.append(option);}$('buildingFloorsNote').textContent=!selected?'':ok?'Click a floor on the building or choose it here. Explore floor starts the animation.':entry?.reason||(!data.floorsIncluded?'Floor views were not included in this export.':'No structured floor data is available for this model.');};
  $('buildingFloorsOpen').onclick=()=>prepare(selection.selected);
  $('buildingFloorChoice').onchange=()=>{if(info?.id===selection.selected?.id)choose($('buildingFloorChoice').value);else prepare({...selection.selected,floor_choice:$('buildingFloorChoice').value});};
  $('floorExplorerSelect').onchange=()=>choose($('floorExplorerSelect').value);$('floorExploreAction').onclick=explore;$('floorExplorerBack').onclick=close;$('floorExplorerClose').onclick=close;
  $('floorExplorerDownload').onclick=()=>{if(!chosen?.planImage)return;const bytes=Uint8Array.from(atob(chosen.planImage.split(',')[1]),c=>c.charCodeAt(0)),url=URL.createObjectURL(new Blob([bytes],{type:'image/png'})),a=document.createElement('a');a.href=url;a.download=chosen.name+'-apartment-plan.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
  let hoverKey='',hoverFrame=0,pointer=null,hoverLast=0;
  const hideHover=()=>{const hint=$('floorHover');hint.hidden=true;if(city)city.renderer.domElement.style.cursor='';if(hoverKey){if(chosen&&!explored)showHighlight(chosen);else clearOutline();}hoverKey='';};
  if(city){
    const raycaster=new THREE.Raycaster(),mouse=new THREE.Vector2(),canvas=city.renderer.domElement;
    const hover=()=>{hoverFrame=0;if(performance.now()-hoverLast<45)return;hoverLast=performance.now();if(!pointer||explored||returning){hideHover();return;}const rect=canvas.getBoundingClientRect();mouse.set((pointer.x-rect.left)/rect.width*2-1,-(pointer.y-rect.top)/rect.height*2+1);city.scene.updateMatrixWorld(true);city.camera.updateMatrixWorld();raycaster.setFromCamera(mouse,city.camera);const meshes=[];city.scene.traverseVisible(n=>{if(n.isMesh&&!n.userData.webSelectionOverlay)meshes.push(n);});const hit=raycaster.intersectObjects(meshes,false)[0];let node=hit?.object,record=null;while(node&&!record){record=node.userData?.road_object;node=node.parent;}const floors=record&&catalog[record.object_id]?.floors;if(!record){hideHover();return;}if(!canSelectBuildingFloor(record.id,focusedBuildingId,selection.isFocusing)||record.id!==selection.selected?.id||!floors?.length){const key='building:'+record.id;if(hoverKey!==key){hoverKey=key;highlightFacade(record,null,true);}$('floorHover').hidden=true;canvas.style.cursor='pointer';return;}const floor=floorAtHeight(floors,record,hit.point.y,selection.bounds(record.id)?.min.y||0),index=floors.indexOf(floor),key=record.id+':'+floor.id;
      if(key!==hoverKey){hoverKey=key;const item=record.id===info?.id&&items.find(v=>v.id===floor.id);if(item)showHighlight(item);else highlightFacade(record,floor);}
      const hint=$('floorHover'),rooms=new Set((floor.plan.rooms||[]).map(r=>r.id)).size;hint.hidden=false;hint.style.left=pointer.x+'px';hint.style.top=pointer.y+'px';hint.classList.toggle('floor-hover-left',pointer.x>innerWidth-240);hint.classList.toggle('floor-hover-below',pointer.y<70);$('floorHoverText').textContent=`Floor ${index+1} · ${rooms} room${rooms===1?'':'s'}`;canvas.style.cursor='none';
    };
    canvas.addEventListener('pointermove',event=>{if(event.buttons){hideHover();return;}pointer={x:event.clientX,y:event.clientY};if(!hoverFrame)hoverFrame=requestAnimationFrame(hover);});canvas.addEventListener('pointerleave',()=>{pointer=null;hideHover();});canvas.addEventListener('pointerdown',hideHover);
  }
  window.addEventListener('resize',()=>{if(explored)city.camera.setViewOffset(innerWidth,innerHeight,-Math.min(380,innerWidth*.33)/2,0,innerWidth,innerHeight);});
  window.addEventListener('road-building-selected',e=>{const detail=e?.detail||selection.selected;if(!detail?.floors_ready){focusedBuildingId=null;saved=null;close();info=null;available();return;}available();prepare(detail);});window.addEventListener('road-building-focused',e=>{focusedBuildingId=e.detail.id;available();});window.addEventListener('road-building-cleared',()=>{close();info=null;focusedBuildingId=null;available();});window.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){e.stopImmediatePropagation();close();}},true);available();
  return {close,get isOpen(){return false;},get isLocked(){return explored||returning;}};
}
