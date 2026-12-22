// Explicit exported object identity; never guess buildings from mesh names or materials.
const surveyNumber=(raw,key,high,integer=false)=>{const v=raw[key];if(v===null||v===undefined||v==='')return {};const n=Number(v);return Number.isFinite(n)&&n>=0&&n<=high?{[key]:integer?Math.trunc(n):n}:{};};
export function sanitizeProperties(raw) {
  raw=raw && typeof raw==='object'?raw:{};
  const out={};
  for(const [key,limit] of Object.entries({name:160,description:4000,category:100,status:100}))out[key]=String(raw[key]||'').trim().slice(0,limit);
  out.image=typeof raw.image==='string' && /^[0-9a-f]{64}$/.test(raw.image)?raw.image:'';
  out.custom=(Array.isArray(raw.custom)?raw.custom:[]).slice(0,30).filter(f=>f && typeof f==='object' && String(f.label||'').trim()).map(f=>({label:String(f.label).trim().slice(0,100),value:String(f.value||'').trim().slice(0,2000)}));
  for(const key of ['category_id','type_id'])if(typeof raw[key]==='string'&&/^[a-z0-9][a-z0-9_-]{0,79}$/.test(raw[key]))out[key]=raw[key];
  for(const [key,limit] of Object.entries({type_name:100,type_icon:12}))if(typeof raw[key]==='string')out[key]=raw[key].trim().slice(0,limit);
  if(typeof raw.type_color==='string'&&/^#[0-9a-f]{6}$/i.test(raw.type_color))out.type_color=raw.type_color;
  out.tags=(Array.isArray(raw.tags)?raw.tags:[]).slice(0,20).map(v=>String(v).trim().slice(0,60)).filter(Boolean);
  out.importance=['low','normal','high'].includes(raw.importance)?raw.importance:'normal';
  if(typeof raw.public_access==='boolean')out.public_access=raw.public_access;
  out.typed_properties={};
  if(raw.typed_properties&&typeof raw.typed_properties==='object')for(const [key,value] of Object.entries(raw.typed_properties).slice(0,30)){
    if(!/^[a-z0-9][a-z0-9_-]{0,79}$/.test(key))continue;
    if(typeof value==='boolean')out.typed_properties[key]=value;
    else if(typeof value==='number'&&Number.isFinite(value))out.typed_properties[key]=value;
    else if(typeof value==='string')out.typed_properties[key]=value.slice(0,1000);
  }
  if(Array.isArray(raw.floors))out.floors=raw.floors.slice(0,200).filter(f=>f&&Number.isInteger(f.number)&&f.number>0&&f.number<=200&&Number.isFinite(f.elevation_m)&&f.elevation_m>=0&&Number.isFinite(f.height_m)&&f.height_m>=(f.kind==='roof'?.05:.5)&&f.height_m<=100).map(f=>({number:f.number,elevation_m:f.elevation_m,height_m:f.height_m,...(f.kind?{kind:f.kind}:{}),...(f.name?{name:String(f.name).slice(0,100)}:{}),...(Array.isArray(f.outline)?{outline:f.outline}:{} )}));
  if(Array.isArray(raw.units))out.units=raw.units.slice(0,1000).filter(u=>u&&typeof u==='object').map((u,i)=>({
    id:String(u.id||'unit_'+(i+1)).slice(0,80),number:String(u.number||i+1).slice(0,40),floor:Math.max(1,Math.min(200,Math.trunc(Number(u.floor)||1))),floor_id:String(u.floor_id||'').slice(0,80),
    status:u.status==='unavailable'?'unavailable':'available',room_ids:Array.isArray(u.room_ids)?u.room_ids.slice(0,500).map(String):[],room_count:Math.max(0,Math.min(500,Number(u.room_count)||0)),
    elevation_m:Number.isFinite(u.elevation_m)?u.elevation_m:0,height_m:Number.isFinite(u.height_m)?u.height_m:3,
    ...(Array.isArray(u.bounds)&&u.bounds.length===4&&u.bounds.every(Number.isFinite)?{bounds:u.bounds.slice()}:{}),
    ...(Array.isArray(u.polygon)&&u.polygon.length>=3&&u.polygon.length<=128&&u.polygon.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite))?{polygon:u.polygon.map(p=>p.slice())}:{}),
    gallery:(Array.isArray(u.gallery)?u.gallery:[]).slice(0,20).filter(v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v)),plan_image:typeof u.plan_image==='string'&&/^[0-9a-f]{64}$/.test(u.plan_image)?u.plan_image:'',
    pano_enabled:!!u.pano_enabled,pano_image:typeof u.pano_image==='string'&&/^[0-9a-f]{64}$/.test(u.pano_image)?u.pano_image:'',
    pano_depth:typeof u.pano_depth==='string'&&/^[0-9a-f]{64}$/.test(u.pano_depth)?u.pano_depth:'',
    pano_seg:typeof u.pano_seg==='string'&&/^[0-9a-f]{64}$/.test(u.pano_seg)?u.pano_seg:'',
    pano_elements:(Array.isArray(u.pano_elements)?u.pano_elements:[]).slice(0,32).filter(e=>e&&typeof e==='object'&&Number.isFinite(Number(e.id))&&Number(e.id)>=1&&Number(e.id)<=255).map(e=>({id:Math.round(Number(e.id)),name:String(e.name||`Element ${e.id}`).slice(0,60),category:String(e.category||'furniture').slice(0,24),color:typeof e.color==='string'&&/^#[0-9a-f]{6}$/i.test(e.color)?e.color.toLowerCase():'#8899aa',area_pct:Number.isFinite(Number(e.area_pct))?Math.round(Number(e.area_pct)*100)/100:0,depth_avg:Number.isFinite(Number(e.depth_avg))?Math.round(Number(e.depth_avg)*1000)/1000:0})),
    // set in the floors window and the Building info survey
    ...(u.name?{name:String(u.name).trim().slice(0,100)}:{}),...(typeof u.color==='string'&&/^#[0-9a-f]{6}$/i.test(u.color)?{color:u.color}:{}),
    ...surveyNumber(u,'price',1e12),...surveyNumber(u,'area_m2',1e6),
    ...(Array.isArray(u.pins)?{pins:u.pins.slice(0,10).filter(p=>Array.isArray(p)&&p.length===2&&p.every(v=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=50000)).map(p=>[p[0],p[1]])}:{})}));
  // the Building info survey
  if(raw.location)out.location=String(raw.location).trim().slice(0,300);
  if(typeof raw.location_url==='string'&&/^https?:\/\/[^\s<>"]+$/.test(raw.location_url.trim()))out.location_url=raw.location_url.trim().slice(0,1000);
  Object.assign(out,surveyNumber(raw,'floors_count',500,true),surveyNumber(raw,'units_count',10000,true),surveyNumber(raw,'area_m2',1e7));
  if(typeof raw.currency==='string'&&/^[A-Z]{3}$/.test(raw.currency))out.currency=raw.currency;
  if(raw.collider && typeof raw.collider==='object'){
    const col=raw.collider;
    const ctype=['concave','convex','mesh'].includes(String(col.type||'').toLowerCase())?String(col.type).toLowerCase():'convex';
    const num=(v,lo,hi,def)=>{const n=Number(v);return Number.isFinite(n)&&n>=lo&&n<=hi?n:def;};
    out.collider={
      enabled:!!col.enabled,
      type:ctype,
      isTrigger:!!col.isTrigger,
      doubleSided:!!col.doubleSided,
      stepClimb:!!col.stepClimb,
      margin:num(col.margin,0,5,0.05),
      friction:num(col.friction,0,2,0.6),
      bounciness:num(col.bounciness,0,1,0),
      collisionLayer:String(col.collisionLayer||'default').slice(0,40),
    };
  }
  if(Array.isArray(raw.material_package))out.material_package=raw.material_package.slice(0,120).filter(v=>typeof v==='string'&&v.trim()).map(v=>v.trim().slice(0,80));
  return out;
}

export function sanitizeObjectInfo(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.id) return null;
  const out = {id: raw.id.slice(0,300), name: String(raw.name || 'Scene object').slice(0,160), kind: raw.kind === 'building' ? 'building' : 'object'};
  for (const key of ['object_id','placement_id','copy_id','format','building','floor_revision','scene_role','object_group']) if (typeof raw[key] === 'string') out[key]=raw[key].slice(0,160);
  for (const key of ['source_revision','storeys','rooms']) if (Number.isSafeInteger(raw[key]) && raw[key]>=0) out[key]=raw[key];
  if (Array.isArray(raw.size_m) && raw.size_m.length===3 && raw.size_m.every(n=>Number.isFinite(n)&&n>0)) out.size_m=raw.size_m.slice();
  if(raw.properties && typeof raw.properties==='object')out.properties=sanitizeProperties(raw.properties);
  if(Array.isArray(raw.floor_scale) && raw.floor_scale.length===3 && raw.floor_scale.every(n=>Number.isFinite(n)&&n>0))out.floor_scale=raw.floor_scale.slice();
  if(raw.floor_pose?.position?.length===3 && raw.floor_pose.position.every(Number.isFinite) && raw.floor_pose?.quaternion?.length===4 && raw.floor_pose.quaternion.every(Number.isFinite))out.floor_pose={position:raw.floor_pose.position.slice(),quaternion:raw.floor_pose.quaternion.slice()};
  if(raw.floor_origin?.length===3 && raw.floor_origin.every(Number.isFinite))out.floor_origin=raw.floor_origin.slice();
  return out;
}

export function indexSceneObjects(scene) {
  const index=new Map();
  index.byRoot=new WeakMap();
  scene.traverseVisible(node=>{
    const info=sanitizeObjectInfo(node.userData && node.userData.road_object);if(!info||(info.scene_role&&info.scene_role!=='building')||info.object_group==='surrounding')return;
    let key=info.id;
    // Some imported copies retain their source ID. Their explicit copy IDs still
    // distinguish buildings; mesh pieces belonging to the same copy stay together.
    const same=entity=>entity.info.copy_id===info.copy_id&&entity.info.object_id===info.object_id;
    if(index.has(key)&&!same(index.get(key))){const base=key+'::copy:'+(info.copy_id||info.object_id);key=base;let suffix=1;while(index.has(key)&&!same(index.get(key)))key=base+':'+suffix++;}
    if(!index.has(key))index.set(key,{info:{...info,id:key},roots:[]});
    const entity=index.get(key);entity.roots.push(node);index.byRoot.set(node,entity);
  });
  return index;
}

export function entityFromHit(hit,index) {
  for(let node=hit && hit.object;node;node=node.parent){
    if(index.byRoot?.has(node))return index.byRoot.get(node);
    const info=node.userData && node.userData.road_object;
    if(info && index.has(info.id))return index.get(info.id);
  }
  return null;
}

export function objectBounds(THREE,entity) {
  const bounds=new THREE.Box3();for(const root of entity.roots)bounds.union(new THREE.Box3().setFromObject(root));return bounds;
}

export function createSelectionHighlight(THREE,scene) {
  const group=new THREE.Group();group.name='Selected building highlight';group.userData.webSelectionOverlay=true;
  const materials=new Map();scene.add(group);
  const clear=()=>{group.clear();for(const material of materials.values())material.dispose();materials.clear();};
  const show=entity=>{
    clear();scene.updateMatrixWorld(true);
    // Cancel the parent scene transform: each overlay is placed at its source's world matrix.
    group.matrixAutoUpdate=false;group.matrix.copy(scene.matrixWorld).invert();
    const materialFor=source=>{
      if(materials.has(source))return materials.get(source);
      const material=new THREE.MeshStandardMaterial({color:0x000000,metalness:1,roughness:1,emissive:0x0066ff,emissiveIntensity:1.5,
        transparent:true,opacity:0.72,depthTest:true,depthWrite:false,toneMapped:false,
        polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,side:source.side,
        map:source.map || null,alphaMap:source.alphaMap || null,alphaTest:source.alphaTest || 0});
      materials.set(source,material);return material;
    };
    const seen=new Set();
    for(const root of entity.roots)root.traverseVisible(source=>{
      if(!source.isMesh || seen.has(source))return;seen.add(source);
      const overlay=source.clone(false);overlay.userData={webSelectionOverlay:true};
      overlay.material=Array.isArray(source.material)?source.material.map(materialFor):materialFor(source.material);
      overlay.matrixAutoUpdate=false;overlay.matrix.copy(source.matrixWorld);overlay.castShadow=false;overlay.receiveShadow=false;overlay.renderOrder=10;
      group.add(overlay);
    });
    group.updateMatrixWorld(true);
  };
  return {show,clear,group};
}

export function setupWebSelection({THREE,scene,camera,renderer,propertyImages={},onSelect=()=>{},onVisibilityChange=()=>{}}) {
  const listeners=[];const listen=(target,...args)=>{target.addEventListener(...args);listeners.push(()=>target.removeEventListener(...args));};const unlisten=()=>listeners.splice(0).forEach(off=>off());
  const documentRoot=document,events=window,EventType=CustomEvent,$=id=>documentRoot.getElementById(id), index=indexSceneObjects(scene);
  const panel=$('buildingInfoPanel'), toggle=$('buildingInfoToggle'), fields=$('buildingInfoFields'),sourceFields=$('buildingSourceFields'),sourceDetails=$('buildingSourceDetails');
  const highlight=createSelectionHighlight(THREE,scene);
  const image=$('buildingInfoImage'),description=$('buildingInfoDescription');
  const resetContent=()=>{image.hidden=true;image.removeAttribute('src');description.hidden=true;description.textContent='';};
  const raycaster=new THREE.Raycaster(),mouse=new THREE.Vector2();raycaster.firstHitOnly=true;let selected=null,press=null,interactive=true;
  let allowed=null,lastHitPoint=null,focusing=false,selectToken=0;const culled=new Set();
  const setOpen=on=>{
    panel.hidden=!on;toggle.setAttribute('aria-expanded',String(on));
    if(on){const ce=$('clientEditorPanel'),lp=$('lightingPanel');if(ce){ce.hidden=true;$('clientEditorToggle')?.setAttribute('aria-expanded','false');}if(lp&&!ce?.contains?.(lp))lp.hidden=true;$('lightingToggle')?.setAttribute('aria-expanded','false');}
  };
  const clear=()=>{selectToken++;focusing=false;selected=null;highlight.clear();setOpen(false);events.dispatchEvent(new EventType('road-building-cleared',{detail:null}));};
  const field=(label,value,target=fields)=>{
    const term=document.createElement('dt'),description=document.createElement('dd');term.textContent=label;description.textContent=String(value);target.append(term,description);
  };
  const select=(id,hitPoint=null)=>{
    const entity=index.get(id);if(!entity)return false;
    if(allowed && !allowed.has(id))return false;
    const bounds=objectBounds(THREE,entity);if(bounds.isEmpty())return false;
    const info=entity.info,position=new THREE.Vector3();entity.roots[0].getWorldPosition(position);
    const same=selected===entity;if(same&&focusing)return false;selected=entity;highlight.clear();
    $('buildingInfoTitle').textContent=info.name;$('buildingInfoHint').textContent=info.kind==='building'?'Building':'Placed scene object';fields.replaceChildren();sourceFields.replaceChildren();sourceDetails.open=false;
    resetContent();
    const properties=info.properties||{};
    if(properties.name)$('buildingInfoTitle').textContent=properties.name;
    if(properties.description){description.textContent=properties.description;description.hidden=false;}
    const photo=propertyImages[properties.image];
    if(typeof photo==='string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(photo)){image.src=photo;image.alt=properties.name||info.name;image.hidden=false;}
    if(properties.category)field('Category',properties.category);
    if(properties.type_name)field('Type',(properties.type_icon?properties.type_icon+' ':'')+properties.type_name);
    if(properties.status)field('Status',properties.status);
    if(properties.tags?.length)field('Tags',properties.tags.join(', '));
    if(properties.importance&&properties.importance!=='normal')field('Importance',properties.importance[0].toUpperCase()+properties.importance.slice(1));
    if(properties.public_access!==undefined)field('Public access',properties.public_access?'Yes':'No');
    for(const [key,value] of Object.entries(properties.typed_properties||{})){
      const label=key.replace(/_/g,' ').replace(/\b\w/g,c=>c.toUpperCase());
      field(label,typeof value==='boolean'?(value?'Yes':'No'):value);
    }
    for(const custom of properties.custom||[])field(custom.label,custom.value);
    const number=value=>Number(value.toFixed(2)).toLocaleString();
    if(info.size_m)field('Model size · W × D × H',`${number(info.size_m[0])} × ${number(info.size_m[2])} × ${number(info.size_m[1])} m`);
    field('Position · X / Y / Z',position.toArray().map(number).join(' / ')+' m');
    if(info.storeys!==undefined)field('Storeys',info.storeys);if(info.rooms!==undefined)field('Rooms',info.rooms);
    if(info.format)field('Source',info.format==='building'?'Dynamic creation':'Imported '+info.format.toUpperCase());
    if(info.copy_id)field('Copy',info.copy_id);
    if(info.building)field('Building source',info.building,sourceFields);
    if(info.source_revision!==undefined)field('Source revision',info.source_revision,sourceFields);
    if(info.object_id)field('Object ID',info.object_id,sourceFields);
    if(info.placement_id)field('Placement',info.placement_id,sourceFields);
    sourceDetails.hidden=!sourceFields.children.length;
    setOpen(true);
    const detail={...info,position_m:position.toArray(),hit_y:hitPoint?.y,floors_ready:same};
    const token=++selectToken;if(!same)focusing=true;
    events.dispatchEvent(new EventType('road-building-selected',{detail}));
    if(!same)Promise.resolve(onSelect(bounds,info)).then(done=>{if(token!==selectToken||selected!==entity)return;focusing=false;if(done!==false)events.dispatchEvent(new EventType('road-building-focused',{detail:{...detail,floors_ready:true}}));}).catch(error=>{if(token===selectToken){focusing=false;$('buildingInfoHint').textContent='Camera transition failed. Select the building again.';}console.error(error);});
    return true;
  };
  const pick=(x,y)=>{
    const rect=renderer.domElement.getBoundingClientRect();mouse.set((x-rect.left)/rect.width*2-1,-(y-rect.top)/rect.height*2+1);
    scene.updateMatrixWorld(true);camera.updateMatrixWorld();raycaster.setFromCamera(mouse,camera);
    const meshes=[];scene.traverseVisible(node=>{if(node.isMesh && !node.userData.webSelectionOverlay)meshes.push(node);});
    const hit=raycaster.intersectObjects(meshes,false)[0];lastHitPoint=hit?.point||null;return entityFromHit(hit,index);
  };
  const canvas=renderer.domElement;
  listen(canvas,'pointerdown',event=>{
    if(!interactive)return;
    press=event.button===0 && event.isPrimary!==false && !event.shiftKey && !event.ctrlKey && !event.metaKey ? {id:event.pointerId,x:event.clientX,y:event.clientY,drag:false} : null;
  });
  listen(canvas,'pointermove',event=>{if(press && Math.hypot(event.clientX-press.x,event.clientY-press.y)>5)press.drag=true;});
  listen(canvas,'pointercancel',()=>{press=null;});
  listen(canvas,'pointerup',event=>{
    if(!interactive){press=null;return;}
    const start=press;press=null;if(!start || start.id!==event.pointerId || start.drag || Math.hypot(event.clientX-start.x,event.clientY-start.y)>5)return;
    const entity=pick(event.clientX,event.clientY);if(entity)select(entity.info.id,lastHitPoint);else clear();
  });
  listen(window,'blur',()=>{press=null;});
  listen(window,'keydown',event=>{if(event.key==='Escape')clear();});
  $('buildingInfoClose').onclick=clear;
  toggle.onclick=()=>{
    if(!panel.hidden){clear();return;}
    $('buildingInfoTitle').textContent='Building information';fields.replaceChildren();sourceDetails.hidden=true;
    resetContent();
    $('buildingInfoHint').textContent=index.size ? 'Click a building or placed object in the scene to see its information.' : 'No selectable objects. Update view in Road Agent, then export a new HTML file to include object information.';
    setOpen(true);
  };
  for(const id of ['lightingToggle','clientEditorToggle']){const el=$(id);if(el)listen(el,'click',clear);}
  return {dispose:()=>{clear();unlisten();scene.remove(highlight.group);},select,clear,setInteractive:value=>{interactive=!!value;press=null;},roots:id=>index.get(id)?.roots||[],transform:id=>index.get(id)?.roots[0]?.matrixWorld.clone(),list:()=>[...index.values()].map(entity=>({...entity.info})),
    bounds:id=>index.has(id)?objectBounds(THREE,index.get(id)):null,
    filter:ids=>{allowed=ids===null?null:new Set(ids);if(selected && allowed && !allowed.has(selected.info.id))clear();
      for(const [id,entity] of index)for(const root of entity.roots){root.visible=(!allowed||allowed.has(id))&&!culled.has(id);root.userData.rta_culled=(!allowed||allowed.has(id))&&culled.has(id);}onVisibilityChange();},
    isAllowed:id=>!allowed||allowed.has(id),
    setCulled:(id,value)=>{if(value)culled.add(id);else culled.delete(id);const entity=index.get(id);if(entity)for(const root of entity.roots){root.visible=(!allowed||allowed.has(id))&&!culled.has(id);root.userData.rta_culled=(!allowed||allowed.has(id))&&culled.has(id);}},
    get isFocusing(){return focusing;},get selected(){return selected ? {...selected.info} : null;}};
}
