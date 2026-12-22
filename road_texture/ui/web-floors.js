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
  const outlines=(plan.outlines||[]).map(shape=>`<path d="${[shape.points,...shape.holes||[]].map(path).join(' ')}" fill="#deebf6" fill-rule="evenodd" stroke="#344754" stroke-width="${n(span*.003)}"/>`).join('');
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
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n(x0-pad)} ${n(z0-pad)} ${n(x1-x0+pad*2)} ${n(z1-z0+pad*2)}" role="img" aria-label="${escapeXML(title)}"><title>${escapeXML(title)}</title><rect x="${n(x0-pad)}" y="${n(z0-pad)}" width="${n(x1-x0+pad*2)}" height="${n(z1-z0+pad*2)}" fill="#fafcfd"/><g font-family="Arial,sans-serif" fill="#263f50"><rect x="${n(x0)}" y="${n(z0)}" width="${n(x1-x0)}" height="${n(z1-z0)}" fill="#edf1f4"/>${outlines}${polygons}${walls}${openings}${holes}${columns}<text x="${n((x0+x1)/2)}" y="${n(z1+pad*.65)}" text-anchor="middle" font-size="${n(font)}">${dimension(x1-x0)} × ${dimension(z1-z0)} m</text><text x="${n(x0)}" y="${n(z0-pad*.4)}" font-size="${n(font)}">${escapeXML(title)} · top = −Z</text></g></svg>`;
}

export function restoreFloorScene(asset,images) {
  const copy=structuredClone(asset);
  for(const image of copy.images||[]){
    if(typeof image.url!=='string'||!image.url.startsWith('floor-image:'))throw new Error('Invalid embedded floor image.');
    const value=images[image.url.slice('floor-image:'.length)];
    if(typeof value!=='string'||!/^data:image\/(png|jpeg|webp|ktx2);base64,/.test(value))throw new Error('A floor texture is missing from this export.');
    image.url=value;
  }
  return copy;
}

// A cancellable camera move shared by entry and return to the road scene.
export function animateFloorCamera({camera,controls,position,target,duration=1600,signal,onUpdate=()=>{},now=()=>performance.now(),frame=requestAnimationFrame}) {
  const start=now(),from=camera.position.clone(),look=controls.target.clone();
  return new Promise(resolve=>{
    const tick=time=>{
      if(signal?.aborted){resolve(false);return;}
      const t=duration<=0?1:Math.min(1,Math.max(0,(time-start)/duration)),ease=t*t*t*(t*(t*6-15)+10);
      onUpdate(ease,t);
      camera.position.lerpVectors(from,position,ease);controls.target.lerpVectors(look,target,ease);camera.lookAt(controls.target);
      if(t<1)frame(tick);else resolve(true);
    };frame(tick);
  });
}

// Temporary meshes share geometry/textures; only their cloned materials are owned here.
export function floorLift(THREE,sources,top,height){
  const root=new THREE.Group(),plane=new THREE.Plane(new THREE.Vector3(0,1,0),-top),materials=[];
  root.userData.webSelectionOverlay=true;
  for(const sourceRoot of sources){sourceRoot.updateWorldMatrix(true,true);sourceRoot.traverse(source=>{
    if(!source.isMesh||source.userData.webSelectionOverlay)return;
    for(let node=source;node!==sourceRoot;node=node.parent)if(!node.visible)return;
    const mesh=source.clone(false),copies=[].concat(source.material||[]).map(original=>{
      const material=original.clone();material.transparent=true;material.depthWrite=false;material.clippingPlanes=[...(original.clippingPlanes||[]),plane];materials.push([material,original.opacity]);return material;
    });
    mesh.material=Array.isArray(source.material)?copies:copies[0];mesh.visible=true;mesh.castShadow=false;mesh.matrixAutoUpdate=false;mesh.matrix.copy(source.matrixWorld);mesh.userData={webSelectionOverlay:true};root.add(mesh);
  });}
  return {root,update(t){const lift=height*.9*t;root.position.y=lift;plane.constant=-top-lift;const fade=Math.max(0,(t-.22)/.78);materials.forEach(([m,opacity])=>m.opacity=opacity*(1-fade));},reveal(t,height){root.position.y=(1-t)*height;plane.constant=-top-root.position.y;materials.forEach(([m,opacity])=>m.opacity=opacity*t);},dispose(){materials.forEach(([m])=>m.dispose());}};
}

export function floorAtHeight(floors,info,y,base=0) {
  if(!Number.isFinite(y))return floors[0];
  const sy=floorScale(info)[1],origin=(info.floor_pose?.position?.[1]??base)-(info.floor_origin?.[1]||0)*sy;
  // Slab gaps between imported clear-height bands belong to the floor below them.
  return floors.filter(f=>y>=origin+f.elevation_m*sy-.05).sort((a,b)=>b.elevation_m-a.elevation_m)[0]||floors[0];
}

export function canSelectBuildingFloor(selectedId,focusedId,focusing=false) {
  return !!selectedId && selectedId===focusedId && !focusing;
}

export function unitsForFloor(floor,info,index=0) {
  const number=floor.number||index+1,rooms=floor.plan?.rooms||[];if(floor.plan?.units_defined===false)return [];
  const authored=(info?.properties?.units||[]).filter(u=>u.floor_id?u.floor_id===floor.id:u.floor===number);
  const records=authored.length?authored:[{id:floor.id+'_unit',number:String(number)+'01',status:'available',room_ids:[...new Set(rooms.map(r=>r.id))],gallery:[]}];
  return records.map(u=>{
    const own=u.room_ids?.length?rooms.filter(r=>u.room_ids.includes(r.id)):u.polygon?[rooms.find(r=>r.id===u.id)||{id:u.id,points:u.polygon,holes:[],area_m2:0,label:u.polygon[0]}]:u.bounds?[{id:u.id,points:[[u.bounds[0],u.bounds[1]],[u.bounds[2],u.bounds[1]],[u.bounds[2],u.bounds[3]],[u.bounds[0],u.bounds[3]]],holes:[],area_m2:(u.bounds[2]-u.bounds[0])*(u.bounds[3]-u.bounds[1]),label:[(u.bounds[0]+u.bounds[2])/2,(u.bounds[1]+u.bounds[3])/2]}]:rooms;
    const points=own.flatMap(r=>r.points),bounds=points.length?[Math.min(...points.map(p=>p[0])),Math.min(...points.map(p=>p[1])),Math.max(...points.map(p=>p[0])),Math.max(...points.map(p=>p[1]))]:u.bounds||floor.plan.bounds;
    return {...u,status:u.status==='unavailable'?'unavailable':'available',room_count:u.room_ids?.length?new Set(own.map(r=>r.id)).size:u.room_count||new Set(own.map(r=>r.id)).size,rooms:own,bounds,gallery:u.gallery||[]};
  });
}
export const unitLabel=u=>u?.name||('Unit '+(u?.number??''));
// The Building info survey, as label / value rows for the info cards (HTML and 3D tab).
const area=v=>Number.isFinite(Number(v))&&v!==null&&v!==''?Number(v).toLocaleString('en-US',{maximumFractionDigits:2})+' m²':null;
export function formatPrice(value,currency){
  if(value===null||value===undefined||value===''||!Number.isFinite(Number(value)))return null;
  try{return new Intl.NumberFormat('en-US',{style:'currency',currency:currency||'USD',minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(value));}catch{return Number(value).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})+' '+(currency||'');}
}
export function buildingInfoRows(props={},{floors=0,units=[]}={}){
  const counts=unitCounts(units),rows=[];
  if(props.location)rows.push({label:'Location',value:props.location,link:/^https?:\/\//.test(props.location_url||'')?props.location_url:null});
  else if(/^https?:\/\//.test(props.location_url||''))rows.push({label:'Location',value:'Open the map',link:props.location_url});
  rows.push({label:'Floors',value:props.floors_count??(floors||'Not defined')});
  if(area(props.area_m2))rows.push({label:'Area',value:area(props.area_m2)});
  rows.push({label:'Units',value:props.units_count??units.length});
  if(units.length){rows.push({label:'Units available',value:counts.available});rows.push({label:'Units not available',value:counts.unavailable});}
  return rows;
}
// Prices in another currency: daily rates from free services (no key), the first that answers:
// the Exchange API on jsDelivr, its Cloudflare mirror, then open.er-api.com. Kept 24 hours on the
// visitor's device; until a rate is known the price stays in the building's currency.
export const CURRENCIES=['USD','EUR','GBP','EGP','SAR','AED','QAR','KWD','BHD','OMR','JOD','TRY','MAD','INR','CNY','JPY','CAD','AUD','CHF'];
export const RATE_SOURCES=[
  {name:'Exchange API',url:b=>`https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/${b}.json`,read:(d,b)=>d&&d[b]&&{date:d.date,rates:d[b]}},
  {name:'Exchange API',url:b=>`https://latest.currency-api.pages.dev/v1/currencies/${b}.json`,read:(d,b)=>d&&d[b]&&{date:d.date,rates:d[b]}},
  {name:'ExchangeRate-API',url:b=>`https://open.er-api.com/v6/latest/${b.toUpperCase()}`,read:d=>d&&d.result==='success'&&d.rates&&{date:new Date((d.time_last_update_unix||0)*1000).toISOString().slice(0,10),rates:Object.fromEntries(Object.entries(d.rates).map(([k,v])=>[k.toLowerCase(),v]))}}
];
const DAY=864e5;
const store={get(k){try{return JSON.parse(globalThis.localStorage?.getItem(k)||'null');}catch{return null;}},set(k,v){try{globalThis.localStorage?.setItem(k,JSON.stringify(v));}catch{}}};
export async function exchangeRates(base,{fetcher=globalThis.fetch,storage=store,now=Date.now}={}){
  base=String(base||'').toLowerCase();if(!/^[a-z]{3}$/.test(base))throw new Error('No currency.');
  const key='rta-rates:'+base,cached=storage.get(key);
  if(cached?.rates&&now()-cached.t<DAY)return cached;
  for(const source of RATE_SOURCES){
    try{const r=await fetcher(source.url(base),{cache:'no-store'});if(!r.ok)continue;const got=source.read(await r.json(),base);
      if(got?.rates&&Object.keys(got.rates).length){const out={t:now(),date:String(got.date||'').slice(0,10),source:source.name,rates:got.rates};storage.set(key,out);return out;}}
    catch{}
  }
  if(cached?.rates)return cached;   // an older rate is better than none
  throw new Error('Exchange rates are not available.');
}
export function convertPrice(value,from,to,rates){
  if(!Number.isFinite(Number(value)))return null;from=String(from||'').toLowerCase();to=String(to||'').toLowerCase();
  if(from===to)return Number(value);const rate=rates?.[to];return Number.isFinite(rate)&&rate>0?Math.round(Number(value)*rate*100)/100:null;
}
export function unitInfoRows(u,props={},floorName='',view=null){
  const rows=[{label:'Floor',value:floorName||('Floor '+u.floor)},{label:'Availability',value:u.status==='unavailable'?'Not available':'Available'}];
  const base=props.currency||'USD',listed=formatPrice(u.price,base);
  if(listed){
    // one price, in the currency the visitor picked (the building's own until the rate arrives)
    const to=view?.currency,converted=to&&to!==base&&view.rates?convertPrice(u.price,base,to,view.rates.rates):null;
    rows.push({label:'Price',value:converted!==null?formatPrice(converted,to):listed});
  }
  if(area(u.area_m2))rows.push({label:'Area',value:area(u.area_m2)});
  rows.push({label:'Rooms',value:u.room_count??0});
  return rows;
}
export function unitCounts(units){const available=units.filter(u=>u.status!=='unavailable').length;return {total:units.length,available,unavailable:units.length-available};}
export function insidePolygon(point,polygon){let inside=false;for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){const a=polygon[i],b=polygon[j];if((a[1]>point[1])!==(b[1]>point[1])&&point[0]<(b[0]-a[0])*(point[1]-a[1])/(b[1]-a[1])+a[0])inside=!inside;}return inside;}
const distanceToSegment=(p,a,b)=>{const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/(dx*dx+dz*dz||1)));return Math.hypot(p[0]-a[0]-dx*t,p[1]-a[1]-dz*t);};
export function unitContains(unit,point,tolerance=0){return unit.rooms.some(r=>(insidePolygon(point,r.points)||tolerance>0&&r.points.some((p,i)=>distanceToSegment(point,p,r.points[(i+1)%r.points.length])<=tolerance))&&!(r.holes||[]).some(h=>insidePolygon(point,h)));}
export function canWalkUnit(plan,unit,point){
  if((plan.holes||[]).some(r=>point[0]>=r[0]&&point[0]<=r[1]&&point[1]>=r[2]&&point[1]<=r[3]))return false;
  const door=(plan.openings||[]).some(o=>o.kind==='door'&&distanceToSegment(point,o.start,o.end)<o.thickness/2+.16&&Math.hypot(point[0]-o.start[0],point[1]-o.start[1])>.14&&Math.hypot(point[0]-o.end[0],point[1]-o.end[1])>.14);
  if(!unitContains(unit,point)&&!(door&&unitContains(unit,point,.35)))return false;
  return door||!(plan.walls||[]).some(w=>distanceToSegment(point,w.start,w.end)<w.thickness/2+.12);
}
// A unit on a shown floor is a see-through box: white when it is available, red when it is not.
export const UNIT_BOX={available:0xffffff,unavailable:0xff3b3b};
// The floor under a point, for a walk: the world height of the lowest surface facing up on the line
// from top down to bottom (world points), in those roots; the lowest, so a table or a bed over it is
// not taken for the floor. A floor whose faces point down counts if there is no other. null: none.
export function floorUnder(THREE,roots,top,bottom){
  const dir=bottom.clone().sub(top),far=dir.length();if(!(far>0))return null;
  const ray=new THREE.Raycaster(top,dir.normalize(),0,far);ray.firstHitOnly=false;
  const level=ray.intersectObjects(roots,true).filter(h=>h.face).map(h=>({y:h.point.y,up:h.face.normal.clone().transformDirection(h.object.matrixWorld).y}));
  const up=level.filter(h=>h.up>.5),any=up.length?up:level.filter(h=>Math.abs(h.up)>.5);
  return any.length?Math.min(...any.map(h=>h.y)):null;
}
// A walk-start pin: a round marker that always faces the camera, the same size on screen, drawn over
// everything, so it can be seen and clicked from any side: the unit's colour in a white ring, with a
// small figure (walk from here). In a group, so pointing at it can grow it.
export const WALK_PIN_SIZE=.034,WALK_PIN_HOVER=1.35;
// tint: the scene's exposure undone (the page's lift), so the marker shows in its own colours
export function walkPinMarker(THREE,colour='#60a5fa',tint=null){
  const group=new THREE.Group(),material=new THREE.SpriteMaterial({sizeAttenuation:false,depthTest:false,depthWrite:false,transparent:true,toneMapped:false});
  const canvas=typeof document!=='undefined'&&document.createElement?.('canvas'),g=canvas?.getContext?.('2d');
  if(g){canvas.width=canvas.height=128;
    g.shadowColor='rgba(0,0,0,.45)';g.shadowBlur=10;g.fillStyle='#ffffff';g.beginPath();g.arc(64,64,52,0,Math.PI*2);g.fill();
    g.shadowBlur=0;g.fillStyle=new THREE.Color(colour).getStyle();g.beginPath();g.arc(64,64,41,0,Math.PI*2);g.fill();
    g.fillStyle='#ffffff';g.beginPath();g.arc(64,42,8,0,Math.PI*2);g.fill();g.fillRect(57,52,14,22);g.fillRect(55,72,7,17);g.fillRect(66,72,7,17);
    material.map=new THREE.CanvasTexture(canvas);material.map.colorSpace=THREE.SRGBColorSpace;}
  else material.color.set(colour);
  if(tint)material.color.multiply(new THREE.Color(tint));
  const sprite=new THREE.Sprite(material);sprite.scale.setScalar(WALK_PIN_SIZE);sprite.renderOrder=40;group.add(sprite);
  return group;
}
export const unitBoxColour=u=>u?.status==='unavailable'?UNIT_BOX.unavailable:UNIT_BOX.available;
// how bright a unit box is: level 0 resting, 1 pointed at or chosen (with a slow breath while lit)
export function unitBoxLook(level,time=0){const breath=level>0?.85+.15*Math.sin(time*.004):1;return {fill:.07+.2*level*breath,edge:.45+.55*level};}
// A walkthrough starts at a pin (dropped in the Units setup page) looking towards the unit's middle;
// without pins, at the unit's middle.
export function walkStart(unit,pin=null){
  const points=(unit.rooms||[]).flatMap(r=>r.points),mid=unit.bounds?[(unit.bounds[0]+unit.bounds[2])/2,(unit.bounds[1]+unit.bounds[3])/2]:points.length?[points.reduce((s,p)=>s+p[0],0)/points.length,points.reduce((s,p)=>s+p[1],0)/points.length]:[0,0];
  const at=pin||unit.pins?.[0]||null;if(!at)return null;
  const dx=mid[0]-at[0],dz=mid[1]-at[1],d=Math.hypot(dx,dz);
  return {point:[at[0],at[1]],look:d>.3?[dx/d,dz/d]:[0,-1]};
}
export function unitFloorPlan(floor,unit){const walls=new Set(unit.rooms.flatMap(r=>r.wall_ids||[]));return {...floor.plan,bounds:unit.bounds,walls:(floor.plan.walls||[]).filter(w=>!walls.size||walls.has(w.id)),rooms:unit.rooms.map(r=>({...r,name:r.name||'Unit '+unit.number,label:r.label||[(unit.bounds[0]+unit.bounds[2])/2,(unit.bounds[1]+unit.bounds[3])/2],area_m2:r.area_m2||0}))};}

export function setupWebFloors({unpackScene=async json=>json,THREE,OrbitControls,selection,data,city,baked=null,interior=null,onOpen=()=>{},onClose=()=>{}}) {
  const listeners=[];const listen=(target,...args)=>{target.addEventListener(...args);listeners.push(()=>target.removeEventListener(...args));};const unlisten=()=>listeners.splice(0).forEach(off=>off());
  const $=id=>document.getElementById(id),catalog=data.floorCatalog||{},images=data.propertyImages||{};
  let hot=null,info=null,items=[],group=null,chosen=null,unit=null,walking=false,moving=false,focused=null,serial=0,flight=null,saved=null,roots=[],ghost=null,outline=null,keys=new Set(),last=0,press=null,look=null,origin=[0,0,0],hoverKey='',hoverTime=0;
  const reduced=()=>typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  const dispose=(root,textures=false)=>{const gs=new Set(),ms=new Set(),ts=new Set();root?.traverse(n=>{if(n.geometry)gs.add(n.geometry);for(const m of [].concat(n.material||[])){ms.add(m);if(textures)Object.values(m).forEach(v=>{if(v?.isTexture)ts.add(v);});}});gs.forEach(v=>v.dispose());ms.forEach(v=>v.dispose());ts.forEach(v=>v.dispose());};
  // the glow shares the building's own geometry (nothing copied or uploaded) and one of two kept
  // materials (whole building, or one floor between two planes), so pointing compiles nothing new
  const removeOverlay=()=>{hoverKey='';hot=null;if(outline){city.scene.remove(outline);outline=null;}};
  const clearGhost=()=>{if(ghost){city.scene.remove(ghost.root);ghost.dispose();ghost=null;}};
  const world=(x,y,z)=>group.localToWorld(new THREE.Vector3(x-origin[0],y-origin[1],z-origin[2]));
  const local=point=>group.worldToLocal(point.clone()).add(new THREE.Vector3(...origin));
  const clearKeys=()=>{keys.clear();look=null;};
  const lockMode=()=>{if($('mode'))$('mode').disabled=!!chosen;};
  // the visitor's currency for prices (kept on their device), and the rates per building currency
  let currencyShown=store.get('rta-currency');const ratesFor={};
  const currencyPicker=(host,base,want)=>{
    const a=document.createElement('dt'),b=document.createElement('dd'),pick=document.createElement('select');a.textContent='Show prices in';
    pick.setAttribute('aria-label','Show prices in');pick.append(...[base,...CURRENCIES.filter(c=>c!==base)].map(c=>new Option(c,c)));pick.value=want;
    pick.onchange=async()=>{currencyShown=pick.value;store.set('rta-currency',currencyShown);if(currencyShown!==base&&!ratesFor[base]?.rates){ratesFor[base]={loading:true};renderPanel();try{ratesFor[base]={rates:await exchangeRates(base)};}catch{ratesFor[base]={failed:true};}}renderPanel();};
    if(want!==base&&!ratesFor[base])queueMicrotask(()=>pick.onchange());
    b.append(pick);host.append(a,b);
  };
  const linkField=(host,row)=>{if(!row.link){field(host,row.label,row.value);return;}const a=document.createElement('dt'),b=document.createElement('dd'),link=document.createElement('a');a.textContent=row.label;link.href=row.link;link.target='_blank';link.rel='noopener noreferrer';link.textContent=row.value;b.append(link);host.append(a,b);};
  const field=(host,label,value)=>{const a=document.createElement('dt'),b=document.createElement('dd');a.textContent=label;b.textContent=String(value);host.append(a,b);};
  const renderBuilding=()=>{
    const selected=selection.selected,entry=selected&&catalog[selected.object_id];if(!selected)return;
    if($('buildingSearchPanel'))$('buildingSearchPanel').hidden=true;if($('buildingSearchToggle'))$('buildingSearchToggle').setAttribute('aria-expanded','false');
    const floors=entry?.floors||[],units=floors.length?floors.flatMap((f,i)=>unitsForFloor(f,selected,i)):(selected.properties?.units||[]),counts=unitCounts(units),host=$('buildingInfoFields');host.replaceChildren();
    // the building's survey (name, location, floors, area, units) when it has one; else floors and unit counts
    const props=selected.properties||{};
    if(props.location||props.area_m2!=null||props.units_count!=null||props.floors_count!=null){for(const r of buildingInfoRows(props,{floors:floors.length||selected.storeys,units}))linkField(host,r);}
    else {field(host,'Floors',floors.length||selected.storeys||(units.length?Math.max(...units.map(u=>u.floor)): 'Not defined'));field(host,'Units available',counts.available);field(host,'Units not available',counts.unavailable);}
    $('buildingInfoImage').hidden=true;$('buildingInfoDescription').hidden=true;$('buildingSourceDetails').hidden=true;
  };
  const available=()=>{
    const selected=selection.selected,entry=selected&&catalog[selected.object_id],ok=!!entry?.floors?.length;
    $('buildingFloorsOpen').hidden=!ok;$('buildingFloorsOpen').textContent='Select building floor';const picker=$('buildingFloorChoice');picker.hidden=!ok;picker.disabled=!!selection.isFocusing||!canSelectBuildingFloor(selected?.id,focused);picker.replaceChildren();
    for(const item of entry?.floors||[]){const o=document.createElement('option');o.value=item.id;o.textContent=item.name;picker.append(o);}
    $('buildingFloorsOpen').disabled=picker.disabled;$('buildingFloorsNote').textContent=!selected?'':ok?'Choose a floor to reveal its units.':entry?.reason||(!data.floorsIncluded?'Floor views were not included in this export.':'No structured floor data is available for this model.');
  };
  if(!city){listen(window,'road-building-selected',available);listen(window,'road-building-cleared',available);available();return {close(){},get isOpen(){return false;},get isLocked(){return false;}};}
  const canvas=city.renderer.domElement,panel=$('floorExplorer');
  const glowMaterials=new Map();
  const glow=(root,color=0x69bdff,planes=[])=>{
    removeOverlay();outline=new THREE.Group();outline.userData.webSelectionOverlay=true;root.updateWorldMatrix(true,true);
    let material=glowMaterials.get(planes.length);if(!material){material=new THREE.MeshStandardMaterial({color,emissive:color,emissiveIntensity:1.1,transparent:true,opacity:.25,depthWrite:false,toneMapped:false,clippingPlanes:planes.map(p=>p.clone()),polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3});glowMaterials.set(planes.length,material);}
    material.color.set(color);material.emissive.set(color);planes.forEach((p,i)=>material.clippingPlanes[i].copy(p));
    root.traverse(source=>{if(!source.isMesh||source.userData.webSelectionOverlay)return;const m=source.clone(false);m.material=material;m.matrixAutoUpdate=false;m.matrix.copy(source.matrixWorld);m.userData={webSelectionOverlay:true};outline.add(m);});city.scene.add(outline);
  };
  // pointing at a unit (or choosing it) makes its box glow
  const highlightUnit=u=>{removeOverlay();hot=u?.id??null;};
  const renderGallery=u=>{
    const host=$('unitGallery');host.replaceChildren();$('unitGallerySection').hidden=!u;
    if(!u)return;const ids=u.gallery.filter(id=>images[id]);
    if(!ids.length){const note=document.createElement('p');note.textContent='No gallery images uploaded for this unit.';host.append(note);return;}
    ids.forEach((id,i)=>{const button=document.createElement('button'),image=document.createElement('img');button.type='button';image.src=images[id];image.alt=`${unitLabel(u)} · rendered view ${i+1}`;button.append(image);button.onclick=()=>{clearKeys();const dialog=$('unitGalleryDialog');$('unitGalleryFull').src=image.src;$('unitGalleryFull').alt=image.alt;dialog.showModal();};host.append(button);});
  };
  const renderPanel=()=>{
    if(!chosen)return;const list=unitsForFloor(chosen,info,items.indexOf(chosen)),counts=unitCounts(list);panel.hidden=false;$('buildingInfoPanel').hidden=true;$('floorMiniSection').hidden=true;$('floorExploreAction').hidden=true;
    $('floorExplorerTitle').textContent=unit?unitLabel(unit):chosen.name;$('floorExplorerSelect').value=chosen.id;$('buildingFloorChoice').value=chosen.id;
    $('floorExplorerStatus').textContent=walking?'Inside unit '+unit.number+(coarse()?' · stick to walk · drag to look':' · WASD to walk · drag to look · Escape to exit'):unit?'Apartment on '+chosen.name:list.length?'Choose an apartment on the plan or in the 3D view.':'No apartments have been assigned to this floor. You can orbit and zoom to inspect it.';
    const fields=$('floorUnitFields');fields.replaceChildren();
    if(unit){if(unit.name||unit.price!=null||unit.area_m2!=null){field(fields,'Unit',unitLabel(unit));const base=info?.properties?.currency||'USD',want=currencyShown||base;
      for(const r of unitInfoRows(unit,info?.properties,chosen.name,{currency:want,rates:ratesFor[base]?.rates,loading:ratesFor[base]?.loading}))linkField(fields,r);
      if(unit.price!=null)currencyPicker(fields,base,want);}else {field(fields,'Unit number',unit.number);field(fields,'Rooms',unit.room_count);field(fields,'Availability',unit.status==='available'?'Available':'Not available');}}
    else {field(fields,'Floor number',chosen.number||items.indexOf(chosen)+1);field(fields,'Units',counts.total);field(fields,'Units available',counts.available);field(fields,'Units not available',counts.unavailable);}
    const plan=unit?unitFloorPlan(chosen,unit):chosen.plan;const uploaded=unit?.plan_image&&images[unit.plan_image];$('floorPlanRender').src=uploaded||'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(floorPlanSVG(plan,floorScale(info),unit?unitLabel(unit):chosen.name));$('floorPlanRender').alt=unit?'Floor plan of unit '+unit.number:'Floor plan of '+chosen.name;
    const buttons=$('floorUnitList');buttons.replaceChildren();if(!unit)for(const u of list){const button=document.createElement('button');button.textContent=`${unitLabel(u)} · ${u.status==='available'?'Available':'Not available'}`;button.disabled=moving||walking;button.onclick=()=>selectUnit(u);buttons.append(button);}
    const hasPano=u=>!!(u?.pano_enabled&&u?.pano_image&&images[u.pano_image]);
    const panoBtn=$('unitPanoAction');if(panoBtn){const ok=hasPano(unit);panoBtn.hidden=!unit||walking;panoBtn.disabled=moving||!ok;panoBtn.title=ok?'Open interactive 360° panorama of this unit':'No 360° panorama uploaded for this unit';panoBtn.textContent=ok?'360° experience':'360° experience (no image)';}
    $('scrollSpeed').disabled=walking;$('floorExplorerSelect').disabled=moving||walking;$('unitExploreAction').disabled=moving;$('unitExploreAction').hidden=!unit||walking;$('unitExitAction').hidden=!walking;$('unitBackAction').hidden=!unit||walking;renderGallery(unit);lockMode();walkStick(walking);
  };
  const orbitSettings=()=>{city.controls.enabled=true;city.controls.enableZoom=true;city.controls.mouseButtons.LEFT=THREE.MOUSE.ROTATE;city.controls.minDistance=.8;city.controls.maxDistance=Math.max(30,new THREE.Box3().setFromObject(chosen.root).getSize(new THREE.Vector3()).length()*4);city.controls.maxPolarAngle=Math.PI*.49;};
  // Clear residual orbit momentum without changing the visible starting pose.
  const settleOrbit=()=>{const position=city.camera.position.clone(),target=city.controls.target.clone(),damping=city.controls.enableDamping;city.controls.enableDamping=false;city.controls.update();city.camera.position.copy(position);city.controls.target.copy(target);city.camera.lookAt(target);city.controls.enableDamping=damping;};
  const hero=async({onUpdate=()=>{},duration=1650}={})=>{
    settleOrbit();
    const fromOffset=city.camera.view?.enabled?city.camera.view.offsetX:0,toOffset=innerWidth>650?-Math.min(370,innerWidth*.33)/2:0;
    // phones: the floor's panel is a sheet at the bottom; the floor is framed in the space above it
    const phone=innerWidth<=650,above=phone&&!panel.hidden?Math.max(innerHeight*.3,Math.min(innerHeight,panel.getBoundingClientRect().top||innerHeight)):innerHeight,fromY=city.camera.view?.enabled?city.camera.view.offsetY:0,toY=(innerHeight-above)/2;
    const box=new THREE.Box3().setFromObject(chosen.root),center=box.getCenter(new THREE.Vector3()),size=box.getSize(new THREE.Vector3());
    const aspect=Math.max(.35,phone?innerWidth/above:(innerWidth-(innerWidth>650?Math.min(360,innerWidth*.35):0))/innerHeight),half=Math.max(size.z,size.x/aspect)/2,r=half/Math.tan(THREE.MathUtils.degToRad(city.camera.fov)/2)*1.45*(innerHeight/above)+size.y;
    flight?.abort();const controller=new AbortController();flight=controller;moving=true;city.controls.enabled=false;renderPanel();
    const done=await animateFloorCamera({camera:city.camera,controls:city.controls,position:center.clone().add(new THREE.Vector3(r*.03,r,r*.08)),target:center,duration:reduced()?0:duration,signal:controller.signal,onUpdate:(ease,t)=>{city.camera.setViewOffset(innerWidth,innerHeight,fromOffset+(toOffset-fromOffset)*ease,fromY+(toY-fromY)*ease,innerWidth,innerHeight);onUpdate(ease,t);}});
    if(done&&flight===controller){clearGhost();moving=false;orbitSettings();settleOrbit();renderPanel();}
  };
  const reset=()=>{
    baked?.dispose();bakedInside=null;
    flight?.abort();if(walking)city.pauseRooms?.(false);interior?.end();moving=false;walking=false;walkStick(false);clearKeys();removeOverlay();clearGhost();clearUnits();canvas.style.cursor='';$('floorHover').hidden=true;$('status').textContent='Drag to orbit under cursor · Scroll towards cursor · Click a building for info';$('speed').disabled=true;$('scrollSpeed').disabled=false;city.controls.zoomSpeed=1;
    for(const [root,visible] of roots)root.visible=visible;roots=[];if(group)group.visible=false;selection.setInteractive?.(true);
    city.controls.enabled=true;city.controls.enableZoom=false;city.controls.mouseButtons.LEFT=null;city.controls.maxPolarAngle=Math.PI;city.controls.minDistance=0;city.camera.clearViewOffset();
    if(saved){Object.assign($('speed'),{min:saved.speed.min,max:saved.speed.max,step:saved.speed.step,value:saved.speed.value});$('speedValue').textContent=$('speed').value+' m/s';city.camera.near=saved.near;city.camera.updateProjectionMatrix();city.controls.maxDistance=saved.maxDistance;city.camera.position.copy(saved.position);city.controls.target.copy(saved.target);city.controls.update();}chosen=null;unit=null;lockMode();
  };
  // the last building's floors, kept after closing (not on phones, where memory is short)
  let kept=null;const forget=()=>{if(kept){kept.items.forEach(i=>dispose(i.root,true));kept=null;}};
  const close=(showBuilding=true)=>{serial++;reset();if(group){city.scene.remove(group);if(!coarse()&&info?.id){forget();kept={id:info.id,items,group,origin};}else items.forEach(i=>dispose(i.root,true));group=null;}items=[];panel.hidden=true;$('unitGallerySection').hidden=true;if(showBuilding&&selection.selected)$('buildingInfoPanel').hidden=false;saved=null;onClose(false);};
  // the chosen floor cut at 20 cm under its top (world height), the others whole
  const FLOOR_CUT=.2;
  // every unit of the chosen floor as a see-through box (white available, red not), from its floor to
  // under the cut; its walkthrough pins are circles in the unit's colour on the floor
  let unitsLayer=null;const boxes=new Map(),pins=[];
  const clearUnits=()=>{if(unitsLayer){city.scene.remove(unitsLayer);unitsLayer.traverse(n=>{if(n.isSprite){n.material.map?.dispose();n.material.dispose();}});dispose(unitsLayer);unitsLayer=null;}boxes.clear();pins.length=0;};
  const flatShape=points=>new THREE.Shape(points.map(p=>new THREE.Vector2(p[0],-p[1])));
  const showUnits=item=>{
    const lift=c=>new THREE.Color(c).multiplyScalar(1.6/Math.max(city.renderer.toneMappingExposure||1,.05));
    clearUnits();const list=item?unitsForFloor(item,info,items.indexOf(item)):[];if(!list.length)return;unitsLayer=new THREE.Group();unitsLayer.userData.webUnitsLayer=true;
    const tall=Math.max(.3,item.height_m-FLOOR_CUT-.03),scale=floorScale(info);
    for(const u of list){
      const colour=unitBoxColour(u),parts=[];
      for(const room of u.rooms){
        const shape=flatShape(room.points);for(const h of room.holes||[])shape.holes.push(new THREE.Path(h.map(p=>new THREE.Vector2(p[0],-p[1]))));
        const geometry=new THREE.ExtrudeGeometry(shape,{depth:tall,bevelEnabled:false});geometry.rotateX(-Math.PI/2);geometry.translate(-origin[0],item.elevation_m-origin[1]+.02,-origin[2]);
        const fill=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({color:lift(colour),transparent:true,opacity:.07,depthWrite:false,depthTest:false}));fill.renderOrder=30;
        const edge=new THREE.LineSegments(new THREE.EdgesGeometry(geometry,30),new THREE.LineBasicMaterial({color:lift(colour),transparent:true,opacity:.45,depthWrite:false,depthTest:false}));edge.renderOrder=31;
        for(const m of [fill,edge]){m.applyMatrix4(group.matrixWorld);m.userData.webSelectionOverlay=true;m.userData.unitBox=u.id;unitsLayer.add(m);}parts.push(fill,edge);
      }
      boxes.set(u.id,{unit:u,parts,level:0});
      for(const pin of u.pins||[]){
        // floating a little above the floor, facing the camera (any side), the same size on screen
        const disc=walkPinMarker(THREE,u.color||'#60a5fa',lift(0xffffff));
        disc.position.set(pin[0]-origin[0],item.elevation_m-origin[1]+Math.min(.9,item.height_m*.3),pin[1]-origin[2]);disc.applyMatrix4(group.matrixWorld);disc.quaternion.identity();disc.scale.set(1,1,1);disc.userData.base=disc.scale.clone();
        // one record for the marker and its parts (hover compares them)
        const walkPin={unit:u,pin};disc.traverse(n=>{n.userData.webSelectionOverlay=true;n.userData.walkPin=walkPin;});unitsLayer.add(disc);pins.push(disc);
      }
    }
    city.scene.add(unitsLayer);
  };
  // the glow of the boxes, eased each frame towards the unit pointed at or chosen
  const glowUnits=(now,dt)=>{
    for(const [id,b] of boxes){const want=id===hot||id===unit?.id?1:0;b.level+=(want-b.level)*Math.min(1,dt*10);if(Math.abs(want-b.level)<.002)b.level=want;const look=unitBoxLook(b.level,now);b.parts.forEach((m,i)=>m.material.opacity=i%2?look.edge:look.fill);}
    for(const d of pins){const k=d.userData.hot?WALK_PIN_HOVER:1;d.userData.k=(d.userData.k??1)+(k-(d.userData.k??1))*Math.min(1,dt*12);d.scale.copy(d.userData.base).multiplyScalar(d.userData.k);}
  };
  const pinAt=event=>{if(!pins.length)return null;const hit=pick(event).intersectObjects(pins,true)[0];return hit?.object.userData.walkPin||null;};
  const cutPlane=new THREE.Plane(new THREE.Vector3(0,-1,0),0),cutPlanes=[cutPlane];
  const cutFloor=item=>{
    city.renderer.localClippingEnabled=true;
    const clip=item&&item.kind!=='roof';
    if(clip)cutPlane.constant=world(0,item.elevation_m+item.height_m-FLOOR_CUT,0).y;
    for(const v of items)v.root.traverse(n=>{for(const m of [].concat(n.material||[])){const own=clip&&v===item?cutPlanes:null;if((m.clippingPlanes?.length||0)!==(own?1:0)){m.clippingPlanes=own;m.needsUpdate=true;}else if(own)m.clippingPlanes=own;}});
  };
  // a floor read in place of its stand-in: same place in the list and the group, same visibility
  const placeFloor=(slot,real)=>{
    real.root.position.sub(new THREE.Vector3(...origin));real.root.visible=slot.root.visible;
    const idx=items.indexOf(slot);if(idx>=0)items[idx]=real;
    const at=group.children.indexOf(slot.root);group.remove(slot.root);group.add(real.root);
    if(at>=0){group.children.splice(group.children.indexOf(real.root),1);group.children.splice(at,0,real.root);}
    group.updateMatrixWorld(true);slot._pending=false;
  };
  // a floor not read yet (the floors are read one by one after the first): read now, in its place
  const loadPending=async slot=>{
    const entry=catalog[info?.object_id]?.floors?.find(f=>f.id===slot.id);if(!entry)return slot;
    const real=await readOneFloor(entry);
    if(!slot._pending){dispose(real.root,true);return items.find(i=>i.id===slot.id)||slot;}
    placeFloor(slot,real);return real;
  };
  const choose=async id=>{
    let item=items.find(i=>i.id===id);if(!item||moving)return;
    if(item._pending){$('floorExplorerStatus').textContent='Loading floor…';item=await loadPending(item);}
    flight?.abort();interior?.end();walking=false;clearKeys();removeOverlay();clearGhost();unit=null;chosen=item;panel.scrollTop=0;onOpen();
    saved||={position:city.camera.position.clone(),target:city.controls.target.clone(),maxDistance:city.controls.maxDistance,near:city.camera.near,speed:{value:$('speed').value,min:$('speed').min,max:$('speed').max,step:$('speed').step}};
    // The floors above disappear; this floor and those under it stay, and this floor is cut
    // 20 cm under its top so its inside is seen from above.
    if(!roots.length)roots=selection.roots(info.id).map(r=>[r,r.visible]);roots.forEach(([r])=>r.visible=false);group.visible=true;
    items.forEach(v=>v.root.visible=v.elevation_m<=item.elevation_m);group.updateMatrixWorld(true);selection.setInteractive?.(false);
    cutFloor(item);showUnits(item);bakedInside=null;bake(false);
    await hero();
  };
  // The floors of the building chosen, read in the background once it is in view (desktop), so the
  // first click on a floor opens it at once instead of reading every floor then. One building's at a time.
  let warm=null,warmTimer=0;
  // in the background it pauses between floors, so the page keeps drawing
  // each floor gets the city's fast ray index (picking, and the walk's floor and wall tests)
  const readOneFloor=async floor=>{const root=await new THREE.ObjectLoader().parseAsync(await unpackScene(restoreFloorScene(floor.scene,data.floorImages||{})));try{await city.prepareFloor?.(root);}catch{}return {...floor,root};};
  const readFloors=async(entry,background=false)=>{const out=[];for(const floor of entry.floors){out.push(await readOneFloor(floor));if(background)await new Promise(r=>setTimeout(r,0));}return out;};
  const keptShaders=[];
  const prime=async list=>{
    const r=city.renderer;if(!r?.compileAsync)return list;
    try{
      for(const i of list)i.root.traverse(n=>{for(const m of [].concat(n.material||[]))for(const v of Object.values(m))if(v?.isTexture&&!v.isRenderTargetTexture)r.initTexture?.(v);});
      const g=new THREE.Group();
      list.forEach(i=>g.add(i.root));
      const box=new THREE.BoxGeometry(.01,.01,.01),marks=[new THREE.Mesh(box,new THREE.MeshBasicMaterial({transparent:true,opacity:.07,depthWrite:false,depthTest:false})),new THREE.LineSegments(new THREE.EdgesGeometry(box),new THREE.LineBasicMaterial({transparent:true,opacity:.45,depthWrite:false,depthTest:false}))];
      marks.forEach(m=>{m.userData.webSelectionOverlay=true;g.add(m);});
      r.localClippingEnabled=true;
      await r.compileAsync(g,city.camera,city.scene);
      list.forEach(i=>g.remove(i.root));for(const m of marks){g.remove(m);keptShaders.push(m.material);}
    }catch(error){console.warn('Floors could not be prepared ahead:',error);}
    return list;
  };
  const dropWarm=()=>{if(warm){const w=warm;warm=null;w.promise.then(list=>list?.forEach(i=>dispose(i.root,true)));}};
  const warmUp=record=>{
    if(coarse()||!record)return;const entry=catalog[record.object_id];
    if(!entry?.floors?.length||kept?.id===record.id||warm?.id===record.id||info?.id===record.id)return;
    dropWarm();if(kept&&kept.id!==record.id)forget();
    warm={id:record.id,done:false,promise:readFloors(entry,true).then(prime).then(list=>{if(warm?.id===record.id)warm.done=true;return list;}).catch(()=>null)};
  };
  const prepare=async detail=>{
    if(!canSelectBuildingFloor(detail?.id,focused,selection.isFocusing))return;
    if(info?.id===detail.id&&items.length){await choose(detail.floor_choice||floorAtHeight(items,info,detail.hit_y,selection.bounds(info.id).min.y).id);return;}
    close(false);const token=++serial;info=selection.selected;const entry=catalog[info?.object_id];if(!entry?.floors?.length)return;
    if(kept?.id===info.id){({items,group,origin}=kept);kept=null;panel.hidden=false;$('buildingInfoPanel').hidden=true;city.scene.add(group);group.updateMatrixWorld(true);$('floorExplorerSelect').replaceChildren();for(const i of items){const o=document.createElement('option');o.value=i.id;o.textContent=i.name;$('floorExplorerSelect').append(o);}
      try{await choose(detail.floor_choice||floorAtHeight(items,info,detail.hit_y,selection.bounds(info.id).min.y).id);}catch(error){$('floorExplorerStatus').textContent='Could not open floors: '+error.message;moving=false;selection.setInteractive?.(true);}return;}
    forget();if(warm&&warm.id!==info.id)dropWarm();
    panel.hidden=false;$('buildingInfoPanel').hidden=true;$('floorExplorerStatus').textContent='Loading floors…';
    try{
      let loaded=null;
      if(warm?.id===info.id&&warm.done){const w=warm;warm=null;loaded=await w.promise;}
      if(loaded){
        if(token!==serial){loaded.forEach(i=>dispose(i.root,true));return;}
        items=loaded;
      }else if(info.floor_origin){
        if(warm?.id===info.id)dropWarm();
        const target=detail.floor_choice?entry.floors.find(f=>f.id===detail.floor_choice)||entry.floors[0]:floorAtHeight(entry.floors,info,detail.hit_y,selection.bounds(info.id).min.y);
        const first=await readOneFloor(target);
        if(token!==serial){dispose(first.root,true);return;}
        const others=entry.floors.filter(f=>f.id!==target.id).map(f=>({...f,root:new THREE.Group(),_pending:true}));
        items=entry.floors.map(f=>f.id===target.id?first:others.find(o=>o.id===f.id));
        const bgLoad=async()=>{
          for(const slot of others){
            if(token!==serial)return;
            if(!slot._pending)continue;
            const real=await readOneFloor(entry.floors.find(f=>f.id===slot.id));
            if(token!==serial){dispose(real.root,true);return;}
            if(slot._pending)placeFloor(slot,real);
            else dispose(real.root,true);
            await new Promise(r=>setTimeout(r,16));
          }
        };
        setTimeout(bgLoad,16);
      }else{
        if(warm?.id===info.id){const w=warm;warm=null;loaded=await w.promise;}
        if(!loaded)loaded=await readFloors(entry);
        if(token!==serial){loaded.forEach(i=>dispose(i.root,true));return;}
        items=loaded;
      }
      group=new THREE.Group();items.forEach(i=>group.add(i.root));const box=new THREE.Box3().setFromObject(group),center=box.getCenter(new THREE.Vector3());origin=info.floor_origin||[center.x,box.min.y,center.z];
      items.forEach(i=>i.root.position.sub(new THREE.Vector3(...origin)));group.scale.fromArray(floorScale(info));if(info.floor_pose){group.position.fromArray(info.floor_pose.position);group.quaternion.fromArray(info.floor_pose.quaternion);}else {const bounds=selection.bounds(info.id),c=bounds.getCenter(new THREE.Vector3());group.position.set(c.x,bounds.min.y,c.z);}
      city.scene.add(group);group.updateMatrixWorld(true);$('floorExplorerSelect').replaceChildren();for(const i of items){const o=document.createElement('option');o.value=i.id;o.textContent=i.name;$('floorExplorerSelect').append(o);}
      await choose(detail.floor_choice||floorAtHeight(items,info,detail.hit_y,selection.bounds(info.id).min.y).id);
    }catch(error){$('floorExplorerStatus').textContent='Could not open floors: '+error.message;moving=false;selection.setInteractive?.(true);}
  };
  // a pin's circle: walk inside its unit from there
  const walkFrom=({unit:u,pin})=>{if(moving||walking)return;unit=u;panel.scrollTop=0;highlightUnit(u);renderPanel();enterUnit(pin);};
  // a unit clicked is chosen (its information shown); the walk starts from one of its pins, or Explore unit
  const selectUnit=u=>{if(moving||walking)return;unit=u;panel.scrollTop=0;highlightUnit(u);renderPanel();};
  // a floor under the point: a ray from eye height down to below the floor, measured in the scene
  // itself (whatever the model's scale), meeting a surface that faces up in the world
  // The floor under a point (plan coordinates): the world height of the lowest surface facing up
  // between under the ceiling and below the band's bottom, in the chosen floor and those under it
  // (cut at set heights, a slab often lands with the floor below); the lowest, so a table or a bed
  // over it is not taken for the floor. null: none. Generated buildings stand on their band's bottom.
  const floorsUnder=()=>items.filter(v=>v===chosen||v.elevation_m<chosen.elevation_m).map(v=>v.root);
  const groundAt=p=>{
    if(info.format==='building')return world(p[0],chosen.elevation_m,p[1]).y;
    return floorUnder(THREE,floorsUnder(),world(p[0],chosen.elevation_m+Math.max(.5,chosen.height_m-.3),p[1]),world(p[0],chosen.elevation_m-Math.max(.3,chosen.height_m*.2),p[1]));
  };
  const hasImportedGround=p=>groundAt(p)!==null;
  // eyes 1.65 m over the floor, in the scene's own scale
  const eyeOver=()=>world(0,Math.min(1.65,chosen.height_m-.25),0).y-world(0,0,0).y;
  const standable=p=>info.format==='building'?canWalkUnit(chosen.plan,unit,p):unitContains(unit,p)&&hasImportedGround(p);
  // Inside a unit: the whole building again (its ceilings, walls and interiors) instead of the cut
  // floors, no unit boxes, and plain glass (the parallax rooms are taken away until the walk ends).
  const inside=on=>{
    for(const [root] of roots)root.visible=!!on;if(group)group.visible=!on;if(unitsLayer)unitsLayer.visible=!on;
    city.pauseRooms?.(!!on);bake(!!on);
  };
  // Baked ERT (light baked in 3ds Max, ui/web-baked.js): the shown floor's objects, or inside a unit
  // the unit's own (what stands on its outline, on this floor); off outside the building
  let bakedInside=null;
  const bake=(walk=false)=>{
    if(!baked||!chosen||!info||!group)return;if(bakedInside===walk&&baked.active)return;bakedInside=walk;baked.restore();
    const frame=group.matrixWorld.clone().multiply(new THREE.Matrix4().makeTranslation(-origin[0],-origin[1],-origin[2]));
    if(!walk){baked.apply({objectId:info.object_id,floor:chosen.number,root:chosen.root,frame});return;}
    const pts=(unit?.rooms||[]).flatMap(r=>r.points||[]);if(!pts.length)return;
    const lo=[Math.min(...pts.map(p=>p[0])),Math.min(...pts.map(p=>p[1]))],hi=[Math.max(...pts.map(p=>p[0])),Math.max(...pts.map(p=>p[1]))],y0=chosen.elevation_m,y1=chosen.elevation_m+chosen.height_m;
    baked.apply({objectId:info.object_id,floor:chosen.number,root:roots.map(([r])=>r),frame,within:b=>b.max.x>lo[0]+.05&&b.min.x<hi[0]-.05&&b.max.z>lo[1]+.05&&b.min.z<hi[1]-.05&&b.max.y>y0+.05&&b.min.y<y1-.05}).then(()=>interior?.relight?.()).catch(()=>{});
  };
  const enterUnit=async(pin=null)=>{
    if(!unit||moving||walking)return;
    // the floor is looked for in this floor and those under it: the ones not read yet are read first
    for(const v of items.filter(v=>v._pending&&v.elevation_m<chosen.elevation_m))await loadPending(v);
    if(!unit||moving||walking||!chosen)return;
    const start=walkStart(unit,pin);let point=null,look=[0,-1];
    if(start&&standable(start.point)&&hasImportedGround(start.point)){point=start.point;look=start.look;}
    else{const candidates=unit.rooms.flatMap(r=>[r.label,...r.points.map(p=>[(p[0]+r.label[0])/2,(p[1]+r.label[1])/2])]).filter(p=>p&&standable(p)&&hasImportedGround(p));point=candidates[0];}
    if(!point){const probe=start?.point||unit.rooms[0]?.label;$('floorExplorerStatus').textContent=!probe?'This unit has no rooms to stand in. Draw it again in Units setup.':!unitContains(unit,probe)?'The walk-start pin is outside this unit. Move it in Units setup.':!hasImportedGround(probe)?'No floor was found under the walk-start point of this unit.':'The walk-start point of this unit is in a wall on its floor plan. Move the pin in Units setup.';return;}
    removeOverlay();city.camera.clearViewOffset();city.camera.near=.035;city.camera.updateProjectionMatrix();const eye=Math.min(1.65,chosen.height_m-.25),position=world(point[0],chosen.elevation_m+eye,point[1]),target=world(point[0]+look[0],chosen.elevation_m+eye,point[1]+look[1]);
    // standing on the floor found under the point (the slices need not meet the real floor levels)
    const ground=groundAt(point);if(ground!==null){const y=ground+eyeOver();target.y+=y-position.y;position.y=y;}
    flight?.abort();flight=new AbortController();moving=true;city.controls.enabled=false;renderPanel();
    const done=await animateFloorCamera({camera:city.camera,controls:city.controls,position,target,duration:reduced()?0:1100,signal:flight.signal,onUpdate:ease=>{if(ease>.82&&group?.visible)inside(true);}});
    if(done){inside(true);moving=false;walking=true;startInterior();$('speed').disabled=false;$('speed').min=.5;$('speed').max=6;$('speed').step=.1;$('speed').value=2;$('speedValue').textContent='2 m/s';$('status').textContent=coarse()?'Stick to walk · Drag to look · Stay inside the selected unit':'WASD walk · Drag to look · Stay inside the selected unit · Escape exits';canvas.tabIndex=0;canvas.focus();city.controls.enabled=false;last=performance.now();renderPanel();}
    else if(walking===false&&chosen)inside(false);
  };
  // the unit's interior (ui/interior-runtime.js): its lights, doors, objects to carry and seats
  const startInterior=()=>{
    if(!interior||!chosen||!unit)return;const top=chosen.elevation_m+chosen.height_m+.3,bottom=chosen.elevation_m-.3;
    interior.begin({camera:city.camera,metre:world(0,1,0).y-world(0,0,0).y,contains:p=>{const l=local(p);return !!unit&&l.y>bottom&&l.y<top&&unitContains(unit,[l.x,l.z],.3);}});
  };
  const exitUnit=()=>{interior?.end();flight?.abort();moving=false;walking=false;inside(false);$('speed').disabled=true;$('status').textContent='Drag to orbit the floor · Scroll to zoom · Select a unit to explore';if(saved){Object.assign($('speed'),{min:saved.speed.min,max:saved.speed.max,step:saved.speed.step,value:saved.speed.value});$('speedValue').textContent=$('speed').value+' m/s';city.camera.near=saved.near;city.camera.updateProjectionMatrix();}clearKeys();renderPanel();hero();};
  const tick=now=>{
    const dt=Math.min(.05,Math.max(0,(now-last)/1000));last=now;if(chosen&&!walking)city.controls.zoomSpeed=Number($('scrollSpeed').value)||1;if(boxes.size||pins.length)glowUnits(now,dt);
    interior?.cut(chosen&&!walking?world(0,chosen.elevation_m+chosen.height_m,0).y:null);
    if(!walking||!unit||$('unitGalleryDialog').open)return;
    if(interior?.walking){interior.update(dt,now);if(interior.holdsCamera)return;}
    const forward=city.camera.getWorldDirection(new THREE.Vector3());forward.y=0;forward.normalize();const right=new THREE.Vector3().crossVectors(forward,city.camera.up).normalize(),delta=new THREE.Vector3();
    if(keys.has('w')||keys.has('arrowup'))delta.add(forward);if(keys.has('s')||keys.has('arrowdown'))delta.sub(forward);if(keys.has('a')||keys.has('arrowleft'))delta.sub(right);if(keys.has('d')||keys.has('arrowright'))delta.add(right);
    // the phone's stick: how far it is pushed is how fast (keys walk at full pace)
    let pace=1;if(!delta.lengthSq()&&(joy.x||joy.y)){delta.addScaledVector(forward,-joy.y).addScaledVector(right,joy.x);pace=Math.min(1,Math.hypot(joy.x,joy.y));}
    if(!delta.lengthSq())return;delta.normalize().multiplyScalar(pace*dt*Math.max(.5,Math.min(6,Number($('speed').value)||2))*(keys.has('shift')?1.5:1));const steps=Math.max(1,Math.ceil(delta.length()/.08));delta.divideScalar(steps);
    const eyeH=eyeOver();let rise=0;
    for(let i=0;i<steps;i++)for(const axis of ['x','z']){const step=new THREE.Vector3();step[axis]=delta[axis];if(!step.lengthSq())continue;const next=city.camera.position.clone().add(step),p=local(next);
      if(!(info.format==='building'?canWalkUnit(chosen.plan,unit,[p.x,p.z]):unitContains(unit,[p.x,p.z])))continue;
      const ground=groundAt([p.x,p.z]);if(ground===null)continue;
      if(interior?.blocks(city.camera.position,step.clone().normalize(),step.length()+.15))continue;
      // no step up or down more than half a metre (a terrace edge, a gap in the floor)
      if(info.format!=='building'&&Math.abs(ground+eyeH-city.camera.position.y)>.5*(eyeH/1.65)+Math.abs(rise))continue;
      if(info.format!=='building'){
        // walls and furniture stop the walk: a ray at eye height and one at knee height
        const dir=step.clone().normalize(),knee=city.camera.position.clone();knee.y-=eyeH*.7;
        const blocked=[city.camera.position,knee].some(from=>new THREE.Raycaster(from,dir,0,step.length()+.15).intersectObject(chosen.root,true).some(h=>Math.abs(h.face?h.face.normal.clone().transformDirection(h.object.matrixWorld).y:0)<.7));
        if(blocked)continue;}
      city.camera.position.copy(next);city.controls.target.add(step);rise=ground+eyeH-city.camera.position.y;
    }
    // the eyes ease to their height over the floor (no jolt at a threshold or a rug)
    if(rise){const dy=rise*Math.min(1,dt*10);city.camera.position.y+=dy;city.controls.target.y+=dy;}
  };
  // Phones: a small stick at the bottom left walks while inside a unit (drag anywhere else to look).
  const joy={x:0,y:0};let stick=null;
  const coarse=()=>typeof matchMedia==='function'&&(matchMedia('(pointer: coarse)').matches||matchMedia('(any-pointer: coarse)').matches);
  const walkStick=show=>{
    // phones: the floor's panel (a bottom sheet) steps aside while walking; a small pill at the top exits
    if(coarse()&&chosen){panel.hidden=!!show;document.body.classList.toggle('rta-unit-walk',!!show);}
    if(show&&!stick&&coarse()){
      const style=document.createElement('style');style.textContent=`#walkStick{position:fixed;left:max(20px,env(safe-area-inset-left));bottom:calc(max(20px,env(safe-area-inset-bottom)) + 92px);z-index:40;width:92px;height:92px;border-radius:50%;
  border:1px solid rgba(255,255,255,.3);background:radial-gradient(circle,rgba(15,23,42,.08),rgba(15,23,42,.3));-webkit-backdrop-filter:blur(5px);backdrop-filter:blur(5px);touch-action:none;user-select:none;-webkit-user-select:none;opacity:.82;transition:opacity .2s}
#walkStick[hidden]{display:none}#walkStick.on{opacity:1}
#walkExit{position:fixed;right:max(20px,env(safe-area-inset-right));bottom:calc(max(20px,env(safe-area-inset-bottom)) + 121px);z-index:40;height:34px;padding:0 14px;border-radius:999px;border:1px solid rgba(255,255,255,.3);background:rgba(15,23,42,.42);-webkit-backdrop-filter:blur(5px);backdrop-filter:blur(5px);color:#fff;font:500 13px/1 system-ui,sans-serif;opacity:.85}
#walkExit[hidden]{display:none}
body.rta-unit-walk #rtaStick,body.rta-unit-walk #rtaLift{display:none!important}
#walkStick i{position:absolute;left:50%;top:50%;width:38px;height:38px;margin:-19px 0 0 -19px;border-radius:50%;background:rgba(255,255,255,.5);box-shadow:0 1px 5px rgba(2,6,23,.35);transition:transform .16s ease-out}
#walkStick.on i{transition:none;background:rgba(255,255,255,.68)}
@media (prefers-reduced-motion:reduce){#walkStick,#walkStick i{transition:none}}`;
      stick=document.createElement('div');stick.id='walkStick';stick.setAttribute('role','application');stick.setAttribute('aria-label','Walk: push the stick');stick.innerHTML='<i></i>';
      const exit=document.createElement('button');exit.id='walkExit';exit.type='button';exit.textContent='Exit unit';exit.onclick=()=>exitUnit();
      document.head.append(style);document.body.append(stick,exit);const knob=stick.firstChild,reach=28;let id=null;
      const set=e=>{const r=stick.getBoundingClientRect();let dx=e.clientX-(r.left+r.width/2),dy=e.clientY-(r.top+r.height/2);const d=Math.hypot(dx,dy);if(d>reach){dx*=reach/d;dy*=reach/d;}knob.style.transform=`translate(${dx}px,${dy}px)`;const k=Math.hypot(dx,dy)/reach<.12?0:1;joy.x=k*dx/reach;joy.y=k*dy/reach;};
      const end=()=>{id=null;joy.x=joy.y=0;knob.style.transform='';stick.classList.remove('on');};
      stick.addEventListener('pointerdown',e=>{id=e.pointerId;stick.setPointerCapture(e.pointerId);stick.classList.add('on');set(e);e.preventDefault();e.stopPropagation();});
      stick.addEventListener('pointermove',e=>{if(e.pointerId===id)set(e);});stick.addEventListener('pointerup',end);stick.addEventListener('pointercancel',end);stick.addEventListener('lostpointercapture',end);
      listeners.push(()=>{stick?.remove();exit.remove();style.remove();stick=null;});
    }
    if(stick){stick.hidden=!show;document.getElementById('walkExit').hidden=!show;if(!show){joy.x=joy.y=0;stick.firstChild.style.transform='';stick.classList.remove('on');}}
  };
  const pick=event=>{const r=canvas.getBoundingClientRect(),mouse=new THREE.Vector2((event.clientX-r.left)/r.width*2-1,-(event.clientY-r.top)/r.height*2+1),ray=new THREE.Raycaster();city.scene.updateMatrixWorld(true);city.camera.updateMatrixWorld();ray.setFromCamera(mouse,city.camera);return ray;};
  listen(canvas,'pointerdown',e=>{
    if(walking){if(e.button===0){look={x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);}e.stopImmediatePropagation();return;}
    press=e.button===0?{x:e.clientX,y:e.clientY}:null;
  },true);
  listen(canvas,'pointermove',e=>{
    if(walking){if(look){const angles=new THREE.Euler().setFromQuaternion(city.camera.quaternion,'YXZ');angles.y-=(e.clientX-look.x)*.003;angles.x=THREE.MathUtils.clamp(angles.x-(e.clientY-look.y)*.003,-1.4,1.4);city.camera.quaternion.setFromEuler(angles);city.controls.target.copy(city.camera.position).add(city.camera.getWorldDirection(new THREE.Vector3()));look={x:e.clientX,y:e.clientY};}e.stopImmediatePropagation();return;}
    if(e.buttons||moving)return;if(document.body.hasAttribute('data-rta-play')){if(hoverKey)removeOverlay();return;}if(performance.now()-hoverTime<45)return;hoverTime=performance.now();
    if(chosen){const pinned=pinAt(e);for(const d of pins)d.userData.hot=!!pinned&&d.userData.walkPin===pinned;if(pinned){canvas.style.cursor='pointer';if(hoverKey!=='pin'){highlightUnit(pinned.unit);hoverKey='pin';}return;}const hit=pick(e).intersectObject(chosen.root,true)[0],p=hit&&local(hit.point),u=p&&unitsForFloor(chosen,info,items.indexOf(chosen)).find(u=>unitContains(u,[p.x,p.z],.25));canvas.style.cursor=u?'pointer':'';if(u&&hoverKey!=='unit:'+u.id){highlightUnit(u);hoverKey='unit:'+u.id;}else if(!u&&!unit)removeOverlay();return;}
    const meshes=[];city.scene.traverseVisible(n=>{if(n.isMesh&&!n.userData.webSelectionOverlay)meshes.push(n);});const hit=pick(e).intersectObjects(meshes,false)[0];let n=hit?.object,record;while(n&&!record){record=n.userData?.road_object;n=n.parent;}if(!record){removeOverlay();$('floorHover').hidden=true;return;}
    const floors=catalog[record.object_id]?.floors;if(record.id===focused&&record.id===selection.selected?.id&&floors?.length){const f=floorAtHeight(floors,record,hit.point.y,selection.bounds(record.id).min.y),y=(record.floor_pose?.position?.[1]??selection.bounds(record.id).min.y)+(f.elevation_m-(record.floor_origin?.[1]||0))*floorScale(record)[1];city.renderer.localClippingEnabled=true;if(hoverKey!==record.id+':'+f.id){glow(selection.roots(record.id)[0],0xffd994,[new THREE.Plane(new THREE.Vector3(0,1,0),-y),new THREE.Plane(new THREE.Vector3(0,-1,0),y+f.height_m*floorScale(record)[1])]);hoverKey=record.id+':'+f.id;}const hint=$('floorHover');hint.hidden=false;hint.style.left=e.clientX+'px';hint.style.top=e.clientY+'px';$('floorHoverText').textContent=f.name+' · '+unitsForFloor(f,record,floors.indexOf(f)).length+' units';canvas.style.cursor='none';}
    else {if(hoverKey!==record.id){glow(selection.roots(record.id)[0]);hoverKey=record.id;}$('floorHover').hidden=true;canvas.style.cursor='pointer';}
  },true);
  listen(canvas,'pointerup',e=>{if(walking){look=null;e.stopImmediatePropagation();return;}if(!chosen||moving||!press||Math.hypot(e.clientX-press.x,e.clientY-press.y)>5){press=null;return;}press=null;const pinned=pinAt(e);if(pinned){walkFrom(pinned);return;}const hit=pick(e).intersectObject(chosen.root,true)[0],p=hit&&local(hit.point),u=p&&unitsForFloor(chosen,info,items.indexOf(chosen)).find(u=>unitContains(u,[p.x,p.z],.25));if(u)selectUnit(u);},true);
  listen(canvas,'pointerleave',()=>{for(const d of pins)d.userData.hot=false;if(unit&&!walking)highlightUnit(unit);else removeOverlay();$('floorHover').hidden=true;canvas.style.cursor='';});listen(canvas,'pointercancel',()=>{look=null;press=null;});
  // ---------------------------------------------------------------- 360° equirectangular panorama viewer (with depth map & element material editor)
  const PANO_MAT_PRESETS=[
    {id:'original',name:'Original',swatch:'#94a3b8',tint:null,strength:0,grain:0},
    {id:'plaster',name:'Matte Plaster',swatch:'#dfd9ce',tint:'#dfd9ce',strength:0.65,grain:0.04},
    {id:'oak',name:'Warm Oak',swatch:'#a67546',tint:'#a67546',strength:0.75,grain:0.12},
    {id:'walnut',name:'Dark Walnut',swatch:'#4f3524',tint:'#4f3524',strength:0.80,grain:0.10},
    {id:'marble',name:'Marble',swatch:'#e6e4df',tint:'#e6e4df',strength:0.72,grain:0.08},
    {id:'concrete',name:'Concrete',swatch:'#7d848b',tint:'#7d848b',strength:0.72,grain:0.11},
    {id:'velvet',name:'Velvet',swatch:'#355c7d',tint:'#355c7d',strength:0.78,grain:0.05},
    {id:'metal',name:'Brushed Metal',swatch:'#94a0ab',tint:'#94a0ab',strength:0.70,grain:0.14},
  ];
  const PANO_SWATCHES=['#e8e4dc','#c9bfb0','#8fa6b8','#355c7d','#2d6a4f','#9c6644','#5e412f','#7c858e','#1f2937','#c48b5c'];
  const hexToRgb=hex=>{const h=String(hex||'#888888').replace(/^#/,'');const n=parseInt(h.length===3?h.split('').map(c=>c+c).join(''):h,16)||0;return [(n>>16)&255,(n>>8)&255,n&255];};
  let panoState=null;
  const closePano=()=>{
    if(!panoState)return;
    const st=panoState;panoState=null;
    st.cleanup();
    const viewer=$('unitPanoViewer');if(viewer)viewer.hidden=true;
    clearKeys();
  };
  const openPano=(targetUnit=unit)=>{
    const u=targetUnit||unit;
    if(!u||!u.pano_enabled||!u.pano_image||!images[u.pano_image])return false;
    closePano();clearKeys();
    const viewer=$('unitPanoViewer'),pCanvas=$('unitPanoCanvas');
    if(!viewer||!pCanvas)return false;
    const titleEl=$('unitPanoTitle');if(titleEl)titleEl.textContent=`${unitLabel(u)} · 360° experience`;
    const tabBtn=$('unitPanoTabBtn'),depthBtn=$('unitPanoDepthBtn'),matPanel=$('unitPanoMatPanel'),matClose=$('unitPanoMatClose');
    const selNameEl=$('unitPanoSelName'),statusEl=$('unitPanoPickStatus'),colorEl=$('unitPanoColor');
    const strengthEl=$('unitPanoStrength'),strengthVal=$('unitPanoStrengthVal');
    const swatchesEl=$('unitPanoSwatches'),presetsEl=$('unitPanoPresets'),elListEl=$('unitPanoElementList');
    const resetElBtn=$('unitPanoResetEl'),resetAllBtn=$('unitPanoResetAll');
    const tabMatBtn=matPanel?.querySelector('[data-upm-tab="materials"]'),tabElsBtn=matPanel?.querySelector('[data-upm-tab="elements"]');
    const tabMatBody=$('unitPanoTabMaterials'),tabElsBody=$('unitPanoTabElements');
    viewer.hidden=false;

    const elements=Array.isArray(u.pano_elements)?u.pano_elements:[];
    const hasSeg=!!(u.pano_seg&&images[u.pano_seg]&&elements.length);
    const hasDepth=!!(u.pano_depth&&images[u.pano_depth]);
    if(depthBtn){depthBtn.hidden=!hasDepth;depthBtn.setAttribute('aria-pressed','false');}
    if(tabBtn)tabBtn.setAttribute('aria-pressed','false');
    if(matPanel)matPanel.hidden=true;
    viewer.classList.remove('upm-pick');

    const w=Math.max(1,innerWidth),h=Math.max(1,innerHeight);
    const pRenderer=new THREE.WebGLRenderer({canvas:pCanvas,antialias:true});
    pRenderer.setPixelRatio(Math.min(devicePixelRatio||1,2));
    pRenderer.setSize(w,h,false);
    const pScene=new THREE.Scene();
    const pCamera=new THREE.PerspectiveCamera(72,w/h,0.1,1100);
    const geo=new THREE.SphereGeometry(500,60,40);
    geo.scale(-1,1,1);
    const workCanvas=document.createElement('canvas');workCanvas.width=1024;workCanvas.height=512;
    const workCtx=workCanvas.getContext('2d',{willReadFrequently:true});
    const tex=new THREE.CanvasTexture(workCanvas);
    if('colorSpace' in tex&&THREE.SRGBColorSpace)tex.colorSpace=THREE.SRGBColorSpace;
    const mat=new THREE.MeshBasicMaterial({map:tex});
    const sphere=new THREE.Mesh(geo,mat);
    pScene.add(sphere);

    const overrides=new Map(); // elementId -> {color, preset, strength}
    let srcPixels=null,segIds=null,depthPixels=null,imgW=1024,imgH=512;
    let selectedElId=null,depthMode=false,panelOpen=false;

    const setActiveTab=name=>{
      const isMat=name==='materials';
      tabMatBtn?.setAttribute('aria-selected',String(isMat));
      tabElsBtn?.setAttribute('aria-selected',String(!isMat));
      if(tabMatBody)tabMatBody.hidden=!isMat;
      if(tabElsBody)tabElsBody.hidden=isMat;
    };
    const updateSelUI=()=>{
      const el=elements.find(e=>e.id===selectedElId);
      if(selNameEl)selNameEl.textContent=el?`${el.name} (${el.category})`:'None';
      if(statusEl)statusEl.textContent=hasSeg?(el?`Editing ${el.name}. Pick a color or material preset below.`:'Click any element inside the 360° view or choose one in Elements.'):'Generate a depth map in the unit editor to enable element selection.';
      const ov=el?overrides.get(el.id):null;
      const curColor=ov?.color||el?.color||'#8ab4d8';
      const curPreset=ov?.preset||'original';
      const curStrength=Math.round((ov?.strength??0.7)*100);
      if(colorEl)colorEl.value=/^#[0-9a-f]{6}$/i.test(curColor)?curColor:'#8ab4d8';
      if(strengthEl)strengthEl.value=String(curStrength);
      if(strengthVal)strengthVal.textContent=`${curStrength}%`;
      presetsEl?.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.preset===curPreset)));
      elListEl?.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.elId)===selectedElId)));
    };
    const recomposite=()=>{
      if(!srcPixels||!workCtx)return;
      if(depthMode&&depthPixels){
        workCtx.putImageData(new ImageData(depthPixels,imgW,imgH),0,0);
        tex.needsUpdate=true;return;
      }
      const out=new Uint8ClampedArray(srcPixels);
      const len=imgW*imgH;
      if(segIds&&overrides.size){
        const rgbMap=new Map();
        for(const [eid,ov] of overrides.entries()){
          if(!ov||!ov.color||ov.strength<=0)continue;
          const preset=PANO_MAT_PRESETS.find(p=>p.id===ov.preset)||PANO_MAT_PRESETS[0];
          rgbMap.set(eid,{rgb:hexToRgb(ov.color),s:Math.max(0,Math.min(1,ov.strength)),grain:preset.grain||0});
        }
        for(let i=0;i<len;i++){
          const eid=segIds[i];const cfg=rgbMap.get(eid);if(!cfg)continue;
          const o=i*4;
          const r=out[o],g=out[o+1],b=out[o+2];
          // Preserve original lighting & shadows while applying target color/material
          const lum=(0.2126*r+0.7152*g+0.0722*b)/255;
          const shade=0.38+0.92*lum;
          const x=i%imgW,y=(i-x)/imgW;
          const gNoise=cfg.grain?(((Math.sin(x*12.9898+y*78.233)*43758.5453)%1)-0.5)*cfg.grain*255:0;
          const tr=Math.max(0,Math.min(255,cfg.rgb[0]*shade+gNoise));
          const tg=Math.max(0,Math.min(255,cfg.rgb[1]*shade+gNoise));
          const tb=Math.max(0,Math.min(255,cfg.rgb[2]*shade+gNoise));
          const s=cfg.s;
          out[o]=r+(tr-r)*s;out[o+1]=g+(tg-g)*s;out[o+2]=b+(tb-b)*s;
        }
      }
      // Subtle highlight tint on active selected element when Materials panel is open
      if(panelOpen&&selectedElId&&segIds){
        for(let i=0;i<len;i++){
          if(segIds[i]!==selectedElId)continue;
          const o=i*4;
          const edge=(i%imgW>0&&segIds[i-1]!==selectedElId)||(i%imgW<imgW-1&&segIds[i+1]!==selectedElId)||(i>=imgW&&segIds[i-imgW]!==selectedElId)||(i+imgW<len&&segIds[i+imgW]!==selectedElId);
          if(edge){out[o]=56;out[o+1]=189;out[o+2]=248;}
        }
      }
      workCtx.putImageData(new ImageData(out,imgW,imgH),0,0);
      tex.needsUpdate=true;
    };
    const setPanelOpen=open=>{
      panelOpen=!!open;
      if(matPanel)matPanel.hidden=!panelOpen;
      if(tabBtn)tabBtn.setAttribute('aria-pressed',String(panelOpen));
      viewer.classList.toggle('upm-pick',panelOpen&&hasSeg);
      updateSelUI();recomposite();
    };
    const applyOverride=(patch={})=>{
      if(!selectedElId)return;
      const el=elements.find(e=>e.id===selectedElId);
      const prev=overrides.get(selectedElId)||{color:el?.color||'#8ab4d8',preset:'original',strength:0.7};
      const next={...prev,...patch};
      if(next.preset==='original'&&!patch.color&&!patch.strength)overrides.delete(selectedElId);
      else overrides.set(selectedElId,next);
      updateSelUI();recomposite();
    };
    // Populate swatches, presets, and elements list
    if(swatchesEl){
      swatchesEl.replaceChildren();
      for(const hex of PANO_SWATCHES){
        const sw=document.createElement('button');sw.type='button';sw.style.background=hex;sw.title=hex;
        sw.onclick=()=>applyOverride({color:hex,strength:Math.max(0.55,Number(strengthEl?.value||70)/100)});
        swatchesEl.append(sw);
      }
    }
    if(presetsEl){
      presetsEl.replaceChildren();
      for(const p of PANO_MAT_PRESETS){
        const btn=document.createElement('button');btn.type='button';btn.dataset.preset=p.id;
        btn.innerHTML=`<i style="background:${p.swatch}"></i><span>${p.name}</span>`;
        btn.onclick=()=>{if(!selectedElId)return;if(p.id==='original'){overrides.delete(selectedElId);updateSelUI();recomposite();return;}applyOverride({preset:p.id,color:p.tint||colorEl?.value||'#8ab4d8',strength:p.strength});};
        presetsEl.append(btn);
      }
    }
    if(elListEl){
      elListEl.replaceChildren();
      if(!elements.length){const empty=document.createElement('p');empty.className='upm-status';empty.textContent='No segmented elements yet. Generate a depth map in the unit editor.';elListEl.append(empty);}
      else for(const el of elements){
        const btn=document.createElement('button');btn.type='button';btn.className='upm-el';btn.dataset.elId=String(el.id);
        const dot=document.createElement('i');dot.style.background=el.color||'#8899aa';
        const nm=document.createElement('span');nm.textContent=el.name;
        const pct=document.createElement('small');pct.textContent=`${el.category} · ${el.area_pct}%`;
        btn.append(dot,nm,pct);
        btn.onclick=()=>{selectedElId=el.id;setActiveTab('materials');updateSelUI();recomposite();};
        elListEl.append(btn);
      }
    }
    const loadImg=src=>new Promise(res=>{const im=new Image();im.onload=()=>res(im);im.onerror=()=>res(null);im.src=src;});
    Promise.all([loadImg(images[u.pano_image]),hasSeg?loadImg(images[u.pano_seg]):null,hasDepth?loadImg(images[u.pano_depth]):null]).then(([srcIm,segIm,depIm])=>{
      if(!panoState||!srcIm)return;
      imgW=Math.min(1024,srcIm.naturalWidth||1024);imgH=Math.max(16,Math.round(imgW*((srcIm.naturalHeight||512)/(srcIm.naturalWidth||1024))));
      workCanvas.width=imgW;workCanvas.height=imgH;
      workCtx.drawImage(srcIm,0,0,imgW,imgH);
      srcPixels=new Uint8ClampedArray(workCtx.getImageData(0,0,imgW,imgH).data);
      if(segIm){
        const sc=document.createElement('canvas');sc.width=imgW;sc.height=imgH;
        const sctx=sc.getContext('2d',{willReadFrequently:true});sctx.imageSmoothingEnabled=false;
        sctx.drawImage(segIm,0,0,imgW,imgH);
        const sdata=sctx.getImageData(0,0,imgW,imgH).data;
        segIds=new Uint8Array(imgW*imgH);
        for(let i=0;i<imgW*imgH;i++)segIds[i]=sdata[i*4];
      }
      if(depIm){
        const dc=document.createElement('canvas');dc.width=imgW;dc.height=imgH;
        const dctx=dc.getContext('2d',{willReadFrequently:true});dctx.drawImage(depIm,0,0,imgW,imgH);
        depthPixels=new Uint8ClampedArray(dctx.getImageData(0,0,imgW,imgH).data);
      }
      recomposite();pRenderer.render(pScene,pCamera);
    });
    updateSelUI();

    const onTabBtn=()=>setPanelOpen(!panelOpen);
    const onDepthBtn=()=>{depthMode=!depthMode;depthBtn?.setAttribute('aria-pressed',String(depthMode));recomposite();};
    const onMatClose=()=>setPanelOpen(false);
    const onColor=()=>applyOverride({color:colorEl.value});
    const onStrength=()=>{const v=Number(strengthEl.value)/100;if(strengthVal)strengthVal.textContent=`${strengthEl.value}%`;applyOverride({strength:v});};
    const onResetEl=()=>{if(!selectedElId)return;overrides.delete(selectedElId);updateSelUI();recomposite();};
    const onResetAll=()=>{overrides.clear();updateSelUI();recomposite();};
    const onTabMat=()=>setActiveTab('materials');
    const onTabEls=()=>setActiveTab('elements');
    tabBtn?.addEventListener('click',onTabBtn);
    depthBtn?.addEventListener('click',onDepthBtn);
    matClose?.addEventListener('click',onMatClose);
    colorEl?.addEventListener('input',onColor);
    strengthEl?.addEventListener('input',onStrength);
    resetElBtn?.addEventListener('click',onResetEl);
    resetAllBtn?.addEventListener('click',onResetAll);
    tabMatBtn?.addEventListener('click',onTabMat);
    tabElsBtn?.addEventListener('click',onTabEls);

    let lon=0,lat=0,drag=null,moved=0,fov=72,raf=0;
    const pointers=new Map();let pinchDist=0;
    const raycaster=new THREE.Raycaster();
    const pickElementAt=e=>{
      if(!panelOpen||!segIds)return;
      const rect=pCanvas.getBoundingClientRect();
      const ndc=new THREE.Vector2(((e.clientX-rect.left)/rect.width)*2-1,-((e.clientY-rect.top)/rect.height)*2+1);
      raycaster.setFromCamera(ndc,pCamera);
      const hit=raycaster.intersectObject(sphere,false)[0];
      if(!hit?.uv)return;
      const px=Math.max(0,Math.min(imgW-1,Math.floor(hit.uv.x*imgW)));
      const py=Math.max(0,Math.min(imgH-1,Math.floor((1-hit.uv.y)*imgH)));
      const eid=segIds[py*imgW+px];
      if(eid>0&&elements.some(el=>el.id===eid)){selectedElId=eid;setActiveTab('materials');updateSelUI();recomposite();}
    };
    const renderPano=()=>{
      if(!panoState)return;
      lat=THREE.MathUtils.clamp(lat,-85,85);
      const phi=THREE.MathUtils.degToRad(90-lat),theta=THREE.MathUtils.degToRad(lon);
      const tx=500*Math.sin(phi)*Math.cos(theta),ty=500*Math.cos(phi),tz=500*Math.sin(phi)*Math.sin(theta);
      pCamera.lookAt(tx,ty,tz);
      pRenderer.render(pScene,pCamera);
      raf=requestAnimationFrame(renderPano);
    };
    const onResize=()=>{const nw=Math.max(1,innerWidth),nh=Math.max(1,innerHeight);pCamera.aspect=nw/nh;pCamera.updateProjectionMatrix();pRenderer.setSize(nw,nh,false);};
    const onDown=e=>{moved=0;pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});pCanvas.setPointerCapture?.(e.pointerId);if(pointers.size===1)drag={x:e.clientX,y:e.clientY,lon,lat};else if(pointers.size===2){const [a,b]=[...pointers.values()];pinchDist=Math.hypot(a.x-b.x,a.y-b.y);drag=null;}};
    const onMove=e=>{if(!pointers.has(e.pointerId))return;pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(pointers.size===2){const [a,b]=[...pointers.values()],d=Math.hypot(a.x-b.x,a.y-b.y);if(pinchDist>0){fov=THREE.MathUtils.clamp(fov-(d-pinchDist)*0.12,35,100);pCamera.fov=fov;pCamera.updateProjectionMatrix();}pinchDist=d;return;}if(!drag)return;moved=Math.max(moved,Math.hypot(e.clientX-drag.x,e.clientY-drag.y));lon=(drag.x-e.clientX)*0.14+drag.lon;lat=(e.clientY-drag.y)*0.14+drag.lat;};
    const onUp=e=>{const wasClick=moved<6&&pointers.size===1;pointers.delete(e.pointerId);if(pointers.size<2)pinchDist=0;if(pointers.size===0)drag=null;if(wasClick)pickElementAt(e);};
    const onWheel=e=>{e.preventDefault();fov=THREE.MathUtils.clamp(fov+e.deltaY*0.04,35,100);pCamera.fov=fov;pCamera.updateProjectionMatrix();};
    window.addEventListener('resize',onResize);
    pCanvas.addEventListener('pointerdown',onDown);
    pCanvas.addEventListener('pointermove',onMove);
    pCanvas.addEventListener('pointerup',onUp);
    pCanvas.addEventListener('pointercancel',onUp);
    pCanvas.addEventListener('wheel',onWheel,{passive:false});
    const cleanup=()=>{
      cancelAnimationFrame(raf);
      window.removeEventListener('resize',onResize);
      pCanvas.removeEventListener('pointerdown',onDown);
      pCanvas.removeEventListener('pointermove',onMove);
      pCanvas.removeEventListener('pointerup',onUp);
      pCanvas.removeEventListener('pointercancel',onUp);
      pCanvas.removeEventListener('wheel',onWheel);
      tabBtn?.removeEventListener('click',onTabBtn);
      depthBtn?.removeEventListener('click',onDepthBtn);
      matClose?.removeEventListener('click',onMatClose);
      colorEl?.removeEventListener('input',onColor);
      strengthEl?.removeEventListener('input',onStrength);
      resetElBtn?.removeEventListener('click',onResetEl);
      resetAllBtn?.removeEventListener('click',onResetAll);
      tabMatBtn?.removeEventListener('click',onTabMat);
      tabElsBtn?.removeEventListener('click',onTabEls);
      geo.dispose();mat.dispose();tex.dispose();pRenderer.dispose();
    };
    panoState={unit:u,cleanup,togglePanel:()=>setPanelOpen(!panelOpen),toggleDepth:onDepthBtn,selectElement:id=>{selectedElId=id;updateSelUI();recomposite();}};
    raf=requestAnimationFrame(renderPano);
    return true;
  };
  listen(window,'keydown',e=>{if(e.target.closest?.('dialog'))return;if(panoState){if(e.key==='Tab'){e.stopImmediatePropagation();e.preventDefault();panoState.togglePanel();return;}if(e.key==='Escape'){e.stopImmediatePropagation();e.preventDefault();closePano();}return;}if(walking&&e.key!=='Escape'&&!e.ctrlKey&&!e.metaKey&&interior?.key(e)){e.stopImmediatePropagation();return;}if(e.key==='Escape'&&chosen){e.stopImmediatePropagation();e.preventDefault();if(walking)exitUnit();else if(unit){unit=null;removeOverlay();renderPanel();}else close();return;}if(walking&&!e.target.closest?.('input,textarea,select,button')&&['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright','shift'].includes(e.key.toLowerCase())){e.preventDefault();e.stopImmediatePropagation();keys.add(e.key.toLowerCase());}},true);
  listen(window,'keyup',e=>keys.delete(e.key.toLowerCase()));listen(window,'blur',clearKeys);listen(document,'visibilitychange',clearKeys);
  listen(city.controls,'change',()=>{if(chosen&&!walking&&!moving){const y=world(0,chosen.elevation_m,0).y;city.camera.position.y=Math.max(y+.25,city.camera.position.y);}});
  $('buildingFloorsOpen').onclick=()=>prepare({...selection.selected,floor_choice:$('buildingFloorChoice').value});$('buildingFloorChoice').onchange=()=>prepare({...selection.selected,floor_choice:$('buildingFloorChoice').value});$('floorExplorerSelect').onchange=()=>choose($('floorExplorerSelect').value);
  $('floorExplorerBack').onclick=()=>close();$('floorExplorerClose').onclick=()=>close();$('floorExploreAction').onclick=()=>hero();$('unitExploreAction').onclick=()=>{closePano();enterUnit();};if($('unitPanoAction'))$('unitPanoAction').onclick=()=>openPano(unit);if($('unitPanoClose'))$('unitPanoClose').onclick=closePano;if($('unitPanoWalk'))$('unitPanoWalk').onclick=()=>{const u=panoState?.unit||unit;closePano();if(u){unit=u;enterUnit();}};$('unitExitAction').onclick=exitUnit;$('unitBackAction').onclick=()=>{closePano();unit=null;removeOverlay();renderPanel();hero();};$('unitGalleryClose').onclick=()=>$('unitGalleryDialog').close();listen($('unitGalleryDialog'),'close',()=>{clearKeys();if(walking)canvas.focus();});listen($('unitGalleryDialog'),'keydown',e=>{if(e.key==='Escape')e.stopPropagation();});
  $('floorExplorerDownload').onclick=()=>{const a=document.createElement('a');a.href=$('floorPlanRender').src;const type=a.href.match(/^data:image\/(png|jpeg|webp)/)?.[1],extension=type==='jpeg'?'jpg':type||'svg';a.download=(unit?'unit-'+unit.number:chosen.name)+'-plan.'+extension;a.click();};
  listen(window,'road-building-selected',e=>{const detail=e?.detail||selection.selected;if(!detail?.floors_ready){focused=null;closePano();close(false);info=null;available();renderBuilding();return;}available();prepare(detail);});listen(window,'road-building-focused',e=>{focused=e.detail.id;clearTimeout(warmTimer);warmTimer=setTimeout(()=>{if(focused===e.detail.id&&selection.selected?.id===e.detail.id)warmUp(selection.selected);},250);available();renderBuilding();});listen(window,'road-building-cleared',()=>{closePano();close(false);info=null;focused=null;available();});available();
  return {walkSurfaces:()=>walking&&chosen?[chosen.root]:[],dispose:()=>{closePano();clearTimeout(warmTimer);interior?.end();interior?.cut(null);close(false);forget();dropWarm();keptShaders.splice(0).forEach(m=>m.dispose());glowMaterials.forEach(m=>m.dispose());glowMaterials.clear();unlisten();},close,openPano,closePano,selectFloor:id=>prepare({...selection.selected,floor_choice:id}),selectUnit:id=>{const u=chosen&&unitsForFloor(chosen,info,items.indexOf(chosen)).find(u=>u.id===id||String(u.number)===String(id));if(u)selectUnit(u);},enterUnit,exitUnit,tick,get selectedUnit(){return unit;},get selectedFloor(){return chosen;},get isOpen(){return false;},get isPanoOpen(){return !!panoState;},get handlesCamera(){return !!chosen;},get isWalking(){return walking;},get isLocked(){return moving||walking||!!panoState;}};
}
