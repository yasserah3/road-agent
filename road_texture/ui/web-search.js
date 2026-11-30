// Standalone building directory: indexed once, filtered on input, never per frame.
const folded=value=>String(value??'').normalize('NFKC').trim().toLocaleLowerCase();
export function createBuildingDirectory(infos) {
  return infos.map(info=>({id:info.id,name:info.properties?.name||info.name||'Scene object',
    copy:info.copy_id||'',category:String(info.properties?.category||'').trim(),status:String(info.properties?.status||'').trim()}))
    .map(row=>({...row,search:folded(row.name+' '+row.copy),categoryKey:folded(row.category),statusKey:folded(row.status)}))
    .sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true})||a.copy.localeCompare(b.copy,undefined,{numeric:true})||a.id.localeCompare(b.id));
}

export function buildingFacets(rows,key) {
  const values=new Map();for(const row of rows)if(!values.has(folded(row[key])))values.set(folded(row[key]),row[key]);
  return [...values.values()].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
}

export function filterBuildings(rows,{query='',category=null,status=null}={}) {
  const words=folded(query).split(/\s+/).filter(Boolean),cat=category===null?null:folded(category),state=status===null?null:folded(status);
  return rows.filter(row=>words.every(word=>row.search.includes(word)) && (cat===null||row.categoryKey===cat) && (state===null||row.statusKey===state));
}

export function frameBuilding(THREE,camera,controls,bounds,{aspect=camera.aspect,groundY=0}={}) {
  if(!bounds || bounds.isEmpty())return false;
  const center=bounds.getCenter(new THREE.Vector3()),size=bounds.getSize(new THREE.Vector3());
  if(![...center.toArray(),...size.toArray()].every(Number.isFinite))return false;
  const damping=controls.enableDamping;controls.enableDamping=false;controls.update();
  const direction=camera.position.clone().sub(controls.target),horizontal=Math.hypot(direction.x,direction.z);
  if(horizontal<1e-6)direction.set(1,.8,1);else direction.y=Math.max(direction.y,horizontal*.65);
  direction.normalize();
  const radius=Math.max(size.length()/2,.5),half=THREE.MathUtils.degToRad(camera.fov)/2;
  const angle=Math.min(half*.8,Math.atan(Math.tan(half)*Math.max(.2,aspect))*.8);
  const maximum=Number.isFinite(controls.maxDistance)?controls.maxDistance:Infinity;
  const distance=Math.min(maximum,Math.max(controls.minDistance||0,radius/Math.sin(angle)*1.15,3));
  controls.target.copy(center);camera.position.copy(center).addScaledVector(direction,distance);
  camera.position.y=Math.max(groundY+1.6,camera.position.y);
  camera.near=Math.min(camera.near,Math.max(.05,distance/100));camera.far=Math.max(camera.far,distance+radius*4);
  camera.updateProjectionMatrix();controls.update();controls.enableDamping=damping;
  return true;
}

export function setupBuildingSearch({selection,onFocus}) {
  const listeners=[];const listen=(target,...args)=>{target.addEventListener(...args);listeners.push(()=>target.removeEventListener(...args));};const unlisten=()=>listeners.splice(0).forEach(off=>off());
  const $=id=>document.getElementById(id),panel=$('buildingSearchPanel'),toggle=$('buildingSearchToggle');
  const rows=createBuildingDirectory(selection.list()),pageSize=50;
  const facets={category:buildingFacets(rows,'category'),status:buildingFacets(rows,'status')};
  let state={query:'',category:null,status:null},matches=rows,page=0,timer=null;
  const setOpen=on=>{
    panel.hidden=!on;toggle.setAttribute('aria-expanded',String(on));
    if(on && window.innerWidth<=900){selection.clear();if($('lightingPanel'))$('lightingPanel').hidden=true;if($('lightingToggle'))$('lightingToggle').setAttribute('aria-expanded','false');if($('clientEditorPanel'))$('clientEditorPanel').hidden=true;if($('clientEditorToggle'))$('clientEditorToggle').setAttribute('aria-expanded','false');}
    if(on)$('buildingSearchInput').focus();
  };
  for(const [key,id,label] of [['category','buildingCategoryFilter','categories'],['status','buildingStatusFilter','statuses']]){
    const all=document.createElement('option');all.value='';all.textContent='All '+label;$(id).replaceChildren(all);
    for(const value of facets[key]){const option=document.createElement('option');option.value=JSON.stringify(value);option.textContent=value||'Not set';$(id).append(option);}
    $(id).disabled=!rows.length;
  }
  const render=()=>{
    const list=$('buildingSearchResults');list.replaceChildren();
    const start=page*pageSize,shown=matches.slice(start,start+pageSize);
    $('buildingSearchCount').textContent=`${matches.length.toLocaleString()} of ${rows.length.toLocaleString()} buildings / objects`;
    $('buildingSearchEmpty').hidden=!!matches.length;
    $('buildingSearchEmpty').textContent=rows.length?'No matching buildings. Try another name or clear the filters.':'No searchable buildings. Update the 3D view and export a new HTML file to include object information.';
    for(const row of shown){
      const li=document.createElement('li'),button=document.createElement('button'),name=document.createElement('strong'),detail=document.createElement('span');
      button.type='button';name.textContent=row.name;
      detail.textContent=[row.category,row.status,row.copy?'Copy '+row.copy:''].filter(Boolean).join(' · ')||'Placed scene object';
      button.append(name,detail);button.setAttribute('aria-label',row.name+(row.copy?', copy '+row.copy:''));
      button.onclick=()=>{if(selection.select(row.id)){onFocus(selection.bounds(row.id));if(window.innerWidth<=900)setOpen(false);}};
      li.append(button);list.append(li);
    }
    $('buildingSearchPage').textContent=matches.length?`${start+1}–${start+shown.length} of ${matches.length.toLocaleString()}`:'0 results';
    $('buildingSearchPrevious').disabled=page===0;$('buildingSearchNext').disabled=start+pageSize>=matches.length;
    const active=!!state.query.trim()||state.category!==null||state.status!==null;
    toggle.textContent=active?`Buildings · ${matches.length.toLocaleString()}`:'Buildings';
    $('buildingSearchClear').disabled=!active;
  };
  const apply=()=>{
    clearTimeout(timer);matches=filterBuildings(rows,state);page=0;
    selection.filter(state.query.trim()||state.category!==null||state.status!==null?matches.map(row=>row.id):null);
    render();
  };
  const read=()=>{state={query:$('buildingSearchInput').value,category:$('buildingCategoryFilter').value===''?null:JSON.parse($('buildingCategoryFilter').value),status:$('buildingStatusFilter').value===''?null:JSON.parse($('buildingStatusFilter').value)};};
  listen($('buildingSearchInput'),'input',()=>{read();clearTimeout(timer);timer=setTimeout(apply,150);});
  for(const id of ['buildingCategoryFilter','buildingStatusFilter'])listen($(id),'change',()=>{read();apply();});
  const clear=()=>{clearTimeout(timer);state={query:'',category:null,status:null};$('buildingSearchInput').value='';$('buildingCategoryFilter').value='';$('buildingStatusFilter').value='';selection.clear();apply();};
  $('buildingSearchClear').onclick=clear;$('buildingSearchClose').onclick=()=>setOpen(false);
  $('buildingSearchPrevious').onclick=()=>{if(page>0){page--;render();}};
  $('buildingSearchNext').onclick=()=>{if((page+1)*pageSize<matches.length){page++;render();}};
  toggle.onclick=()=>setOpen(panel.hidden);
  listen(window,'road-building-selected',()=>{if(window.innerWidth<=900)setOpen(false);});
  listen(window,'keydown',event=>{if(event.key==='Escape')setOpen(false);});
  for(const id of ['lightingToggle','clientEditorToggle','buildingInfoToggle']){const el=$(id);if(el)listen(el,'click',()=>{if(window.innerWidth<=900)setOpen(false);});}
  render();
  return {dispose:()=>{clearTimeout(timer);unlisten();},clear,setQuery:(patch={})=>{
      const next={...state,query:String(patch.query??state.query).slice(0,200)};
      for(const key of ['category','status'])if(patch[key]!==undefined){
        if(patch[key]===null)next[key]=null;
        else{const value=facets[key].find(value=>folded(value)===folded(patch[key]));if(value===undefined)throw new Error('Unknown building '+key);next[key]=value;}
      }
      state=next;$('buildingSearchInput').value=state.query;$('buildingCategoryFilter').value=state.category===null?'':JSON.stringify(state.category);$('buildingStatusFilter').value=state.status===null?'':JSON.stringify(state.status);apply();},
    listMatches:()=>matches.map(({id,name,copy,category,status})=>({id,name,copy,category,status})),get state(){return {...state,total:rows.length,matching:matches.length,page:page+1};}};
}
