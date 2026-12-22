// Shared apartment/gallery authoring for Dynamic creation and imported source objects.
(()=>{
 window.createUnitEditor=(host,getContext,showError)=>{
  let units=[],floorRecords=[],busy=false;
  const add=document.createElement('button');add.type='button';add.className='btn secondary';add.textContent='Add unit / apartment';
  const visual=document.createElement('button');visual.type='button';visual.className='btn primary';visual.textContent='Floors & units…';
  const savedNote=document.createElement('p');savedNote.className='note';const list=document.createElement('div');host.append(visual,savedNote,list,add);
  const floors=()=>getContext()?.storeys?.filter(s=>s.kind==='floor')||[];
  const upload=async file=>{if(file.size>5*1048576)throw new Error('Images must be smaller than 5 MB.');const body=new FormData();body.append('file',file);const r=await fetch('/api/property-images',{method:'POST',body});const d=await r.json();if(!r.ok)throw new Error(d.detail||'Image upload failed');return d.id;};
  function render(){
   visual.hidden=!!floors().length||!getContext()?.id||!getContext()?.format||!!getContext()?.building;visual.disabled=busy;savedNote.hidden=visual.hidden;savedNote.textContent=floorRecords.length?floorRecords.length+' saved floors. Units are optional; update the 3D scene before exporting.':'No saved floors. Open setup and apply the detected floors to include them in HTML exports.';
   list.replaceChildren();
   units.forEach((unit,index)=>{
    const card=document.createElement('details');card.open=true;card.style.cssText='border:1px solid #617789;border-radius:8px;padding:10px;margin:10px 0';
    const summary=document.createElement('summary');summary.textContent='Unit '+unit.number;card.append(summary);
    const field=(label,value,type,onchange)=>{const wrap=document.createElement('label'),input=document.createElement('input');wrap.textContent=label;input.type=type;if(type==='number')input.step='any';input.value=value??'';input.disabled=busy;input.oninput=()=>onchange(type==='number'?Number(input.value):input.value);wrap.append(input);card.append(wrap);return input;};
    field('Unit number',unit.number,'text',value=>{unit.number=value;summary.textContent='Unit '+value;});
    const floorLabel=document.createElement('label');floorLabel.textContent='Floor';
    const storeys=floors();
    if(storeys.length){const select=document.createElement('select');select.setAttribute('aria-label','Unit floor');storeys.forEach((s,i)=>{const o=document.createElement('option');o.value=i+1;o.textContent=`${i+1} · ${i?'Floor '+(i+1):'Ground floor'}`;select.append(o);});select.value=unit.floor;select.disabled=busy;select.onchange=()=>{unit.floor=Number(select.value);unit.floor_id=storeys[unit.floor-1].id;unit.room_ids=[];render();};floorLabel.append(select);card.append(floorLabel);
     const rooms=document.createElement('fieldset'),legend=document.createElement('legend');legend.textContent='Rooms belonging to this apartment';rooms.append(legend);
     for(const room of storeys[unit.floor-1]?.rooms||[]){const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.checked=unit.room_ids.includes(room.id);input.disabled=busy;input.style.width='auto';input.onchange=()=>{unit.room_ids=input.checked?[...unit.room_ids,room.id]:unit.room_ids.filter(id=>id!==room.id);};label.style.flexDirection='row';label.append(input,document.createTextNode(room.name));rooms.append(label);}card.append(rooms);
    }else{
     field('Floor number (1 = ground)',unit.floor,'number',value=>unit.floor=value);
     field('Floor elevation (m)',unit.elevation_m,'number',value=>unit.elevation_m=value);
     field('Floor height (m)',unit.height_m,'number',value=>unit.height_m=value);
     field('Room count',unit.room_count||0,'number',value=>unit.room_count=value);
     const note=document.createElement('p');note.className='note';note.textContent=unit.polygon?'Polygon boundary · '+unit.polygon.length+' corners. Use Imported Building Setup to edit its shape. Changing bounds below replaces it with a rectangle.':'Imported model: draw boundaries in Imported Building Setup or enter source-local X/Z bounds here.';card.append(note);
     const bounds=unit.bounds||[-5,-5,5,5];unit.bounds=bounds;
     ['Left X','Front Z','Right X','Back Z'].forEach((label,i)=>field(label+' (m)',bounds[i],'number',value=>{bounds[i]=value;delete unit.polygon;unit.part_ids=[];}));
    }
    const label=document.createElement('label');label.textContent='Availability';const status=document.createElement('select');status.setAttribute('aria-label','Unit availability');for(const value of ['available','unavailable']){const o=document.createElement('option');o.value=value;o.textContent=value==='available'?'Available':'Not available';status.append(o);}status.value=unit.status;status.disabled=busy;status.onchange=()=>unit.status=status.value;label.append(status);card.append(label);
    const preview=document.createElement('div');preview.style.cssText='display:flex;gap:6px;flex-wrap:wrap';
    for(const id of unit.gallery){const wrap=document.createElement('div'),im=document.createElement('img'),remove=document.createElement('button');im.src=getContext()?.propertyImages?.[id]||'/api/property-images/'+id;im.alt='Unit '+unit.number+' gallery image';im.style.cssText='width:95px;height:70px;object-fit:cover;border-radius:5px';remove.textContent='Remove';remove.type='button';remove.disabled=busy;remove.onclick=()=>{unit.gallery=unit.gallery.filter(v=>v!==id);render();};wrap.append(im,remove);preview.append(wrap);}card.append(preview);
    const files=field('Gallery · rendered shots (up to 20)',null,'file',()=>{});files.value='';files.multiple=true;files.accept='image/png,image/jpeg,image/webp';
    files.onchange=async()=>{if(busy)return;busy=true;render();try{const chosen=[...files.files];if(unit.gallery.length+chosen.length>20)throw new Error('At most 20 gallery images per unit.');for(const file of chosen)unit.gallery.push(await upload(file));showError('');}catch(e){showError(e.message);}finally{busy=false;render();}};
    if(unit.plan_image){const im=document.createElement('img');im.src=getContext()?.propertyImages?.[unit.plan_image]||'/api/property-images/'+unit.plan_image;im.alt='Unit floor plan';im.style.width='100%';card.append(im);const remove=document.createElement('button');remove.type='button';remove.textContent='Remove uploaded floor plan';remove.onclick=()=>{unit.plan_image='';render();};card.append(remove);}
    const plan=field('Optional floor-plan image',null,'file',()=>{});plan.value='';plan.accept='image/png,image/jpeg,image/webp';plan.onchange=async()=>{if(!plan.files[0]||busy)return;const file=plan.files[0];busy=true;render();try{unit.plan_image=await upload(file);showError('');}catch(e){showError(e.message);}finally{busy=false;render();}};
    const panoWrap=document.createElement('fieldset');panoWrap.style.cssText='border:1px solid #49667d;border-radius:6px;padding:8px;margin:8px 0';
    const panoLegend=document.createElement('legend');panoLegend.textContent='360° experience';panoWrap.append(panoLegend);
    const panoToggleLabel=document.createElement('label');panoToggleLabel.style.cssText='display:flex;align-items:center;gap:8px;flex-direction:row;margin:0 0 6px;cursor:pointer';
    const panoToggle=document.createElement('input');panoToggle.type='checkbox';panoToggle.checked=!!unit.pano_enabled;panoToggle.disabled=busy;panoToggle.style.width='auto';panoToggle.setAttribute('aria-label','Enable 360° experience for unit '+unit.number);
    panoToggle.onchange=()=>{unit.pano_enabled=panoToggle.checked;render();};
    panoToggleLabel.append(panoToggle,document.createTextNode('Enable 360° experience (upload equirectangular image)'));
    panoWrap.append(panoToggleLabel);
    if(unit.pano_enabled){
     if(unit.pano_image){
      const pim=document.createElement('img');pim.src=getContext()?.propertyImages?.[unit.pano_image]||'/api/property-images/'+unit.pano_image;pim.alt='Unit '+unit.number+' 360° panorama';pim.style.cssText='width:100%;max-height:110px;object-fit:cover;border-radius:5px;margin-bottom:6px';panoWrap.append(pim);
      const pact=document.createElement('div');pact.style.cssText='display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px';
      const genBtn=document.createElement('button');genBtn.type='button';genBtn.className='btn primary';genBtn.textContent=unit.pano_depth?'Regenerate depth map & elements':'Generate depth map & elements';genBtn.disabled=busy;
      genBtn.onclick=async()=>{if(busy)return;busy=true;render();try{showError('Generating 360° depth map & detecting elements…');const r=await fetch('/api/property-images/'+encodeURIComponent(unit.pano_image)+'/depth360',{method:'POST'});const d=await r.json();if(!r.ok)throw new Error(d.detail||'Depth map generation failed');unit.pano_depth=d.depth_image||'';unit.pano_seg=d.seg_image||'';unit.pano_elements=Array.isArray(d.elements)?d.elements:[];showError(`Ready: ${unit.pano_elements.length} selectable elements detected.`);}catch(e){showError(e.message);}finally{busy=false;render();}};
      const prem=document.createElement('button');prem.type='button';prem.textContent='Remove 360° image';prem.disabled=busy;prem.onclick=()=>{unit.pano_image='';unit.pano_depth='';unit.pano_seg='';unit.pano_elements=[];render();};
      pact.append(genBtn,prem);panoWrap.append(pact);
      if(unit.pano_depth){const drow=document.createElement('div');drow.style.cssText='margin:6px 0';const dlabel=document.createElement('div');dlabel.className='note';dlabel.textContent=`Depth map · ${(unit.pano_elements||[]).length} selectable elements`;const dim=document.createElement('img');dim.src=getContext()?.propertyImages?.[unit.pano_depth]||'/api/property-images/'+unit.pano_depth;dim.alt='Unit '+unit.number+' 360° depth map';dim.style.cssText='width:100%;max-height:90px;object-fit:cover;border-radius:5px;border:1px solid #355068';drow.append(dlabel,dim);panoWrap.append(drow);}
     }
     const pnote=document.createElement('p');pnote.className='note';pnote.style.margin='4px 0';pnote.textContent='Equirectangular 2:1 panorama (.jpg/.png/.webp). In the HTML viewer, press Tab or click Materials to pick elements & change color/material.';panoWrap.append(pnote);
     const pfile=document.createElement('input');pfile.type='file';pfile.accept='image/png,image/jpeg,image/webp';pfile.disabled=busy;pfile.setAttribute('aria-label','Upload 360° panorama for unit '+unit.number);
     pfile.onchange=async()=>{if(!pfile.files[0]||busy)return;const file=pfile.files[0];busy=true;render();try{unit.pano_image=await upload(file);unit.pano_depth='';unit.pano_seg='';unit.pano_elements=[];unit.pano_enabled=true;showError('');}catch(e){showError(e.message);}finally{busy=false;render();}};
     panoWrap.append(pfile);
    }
    card.append(panoWrap);
    const remove=document.createElement('button');remove.type='button';remove.textContent='Delete unit';remove.disabled=busy;remove.onclick=()=>{units.splice(index,1);render();};card.append(remove);list.append(card);
   });add.disabled=busy;
  }
  add.onclick=()=>{const context=getContext()||{},storeys=floors(),floor=floorRecords[0]?.number||1,assigned=new Set(units.filter(u=>u.floor===floor).flatMap(u=>u.room_ids)),w=context.width_m||10,d=context.depth_m||10;units.push({id:'unit_'+crypto.randomUUID().replaceAll('-',''),number:String(units.length+1),floor,floor_id:storeys[0]?.id||'',status:'available',room_ids:(storeys[0]?.rooms||[]).map(r=>r.id).filter(id=>!assigned.has(id)),room_count:0,elevation_m:floorRecords[0]?.elevation_m||0,height_m:floorRecords[0]?.height_m||storeys[0]?.height_m||3,bounds:[-w/2,-d/2,w/2,d/2],gallery:[],plan_image:'',pano_enabled:false,pano_image:'',pano_depth:'',pano_seg:'',pano_elements:[]});render();};
  visual.onclick=async()=>{if(busy)return;busy=true;render();showError('Opening the floors window…');try{const {openBuildingFloors}=await import('./building-import.js');const saved=await openBuildingFloors(getContext().id);if(saved){units=structuredClone(saved.properties?.units||[]);floorRecords=structuredClone(saved.properties?.floors||[]);}showError('');}catch(e){showError(e.message);}finally{busy=false;render();}};
  return {open(raw,rawFloors=[]){units=structuredClone(raw||[]);floorRecords=structuredClone(rawFloors);for(const u of units){const index=floors().findIndex(s=>s.id===u.floor_id);if(index>=0)u.floor=index+1;}busy=false;render();},read(){
   if(busy)throw new Error('Wait for the unit images to finish uploading.');const used=new Set();
   for(const u of units){if(!u.number.trim()||!Number.isInteger(u.floor)||u.floor<1||u.floor>200)throw new Error('Every unit needs a number and a valid floor.');
    const floor=floors()[u.floor-1];if(floors().length){if(!floor)throw new Error('Select an existing floor for each unit.');u.floor_id=floor.id;if(floor.rooms.length&&!u.room_ids.length)throw new Error('Assign rooms to unit '+u.number+'.');for(const id of u.room_ids){if(!floor.rooms.some(r=>r.id===id)||used.has(u.floor+':'+id))throw new Error('A room must belong to exactly one unit on its floor.');used.add(u.floor+':'+id);}}
    else if(!u.bounds?.every(Number.isFinite)||u.bounds[2]<=u.bounds[0]||u.bounds[3]<=u.bounds[1]||!Number.isFinite(u.height_m)||u.height_m<.5||!Number.isFinite(u.elevation_m)||u.elevation_m<0||u.polygon&&!window.UnitBoundaries.valid(u.polygon))throw new Error('Imported units need valid boundaries, elevation and floor height.');
   }
   if(!floors().length)for(let i=0;i<units.length;i++)for(let j=i+1;j<units.length;j++)if(units[i].floor===units[j].floor){const a=units[i],b=units[j];if(Math.abs(a.elevation_m-b.elevation_m)>.001||Math.abs(a.height_m-b.height_m)>.001)throw new Error('Units on the same floor need the same elevation and height.');const G=window.UnitBoundaries;if(G?G.overlap(a.polygon||G.rectangle(a.bounds),b.polygon||G.rectangle(b.bounds)):Math.min(a.bounds[2],b.bounds[2])-Math.max(a.bounds[0],b.bounds[0])>.001&&Math.min(a.bounds[3],b.bounds[3])-Math.max(a.bounds[1],b.bounds[1])>.001)throw new Error('Unit boundaries on the same floor must not overlap.');}
   return structuredClone(units);},readFloors(){return structuredClone(floorRecords);},get busy(){return busy;}};
 };
})();
