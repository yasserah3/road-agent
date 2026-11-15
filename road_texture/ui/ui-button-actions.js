// Declarative actions embedded into exported HTML. No dynamic code evaluation.
export async function runButtonAction(action,env=window){
 const doc=env.document,viewer=env.roadViewer,type=action?.type||'none';
 const need=(value,message)=>{if(!value)throw new Error(message);return value;};
 const find=target=>{const id=String(target||'');return doc.getElementById(id)||[...doc.querySelectorAll('[data-rta-ui]')].find(el=>el.dataset.rtaUi===id||el.getAttribute('aria-label')===id);};
 if(type==='none')return;
 if(type==='open_link'){
  const url=String(action.url||'').trim();if(!/^(https?:\/\/|mailto:|tel:|#|\/(?!\/))/i.test(url)||/[\x00-\x1f]/.test(url))throw new Error('Choose a valid link URL.');
  env.open(url,'_blank','noopener,noreferrer');return;
 }
 if(['toggle_panel','show_panel','hide_panel'].includes(type)){
  const panel=need(find(action.target),'Choose an existing panel target.');const hidden=type==='hide_panel'||type==='toggle_panel'&&!panel.hidden;
  if(panel.tagName==='DIALOG'){if(hidden)panel.close();else if(!panel.open)panel.showModal();}else panel.hidden=hidden;
  return;
 }
 if(type==='fullscreen'){if(doc.fullscreenElement)await doc.exitFullscreen();else await doc.documentElement.requestFullscreen();return;}
 need(viewer,'The 3D viewer is still loading. Try again when it is ready.');
 if(type==='reset_view'){viewer.floors?.close();viewer.setFree(false);viewer.home();return;}
 if(type==='camera'){if(viewer.floors?.handlesCamera)viewer.floors.close();viewer.setFree(action.mode==='toggle'?doc.getElementById('mode')?.getAttribute('aria-pressed')!=='true':action.mode==='free');return;}
 if(type==='lighting'){if(!['dawn','day','night'].includes(action.preset))throw new Error('Choose dawn, day or night.');viewer.lighting.setPreset(action.preset);return;}
 if(type==='sky'){const select=doc.getElementById('skyPreset'),sky=[...select?.options||[]].find(o=>o.value===action.sky||o.textContent.toLowerCase()===String(action.sky).toLowerCase());need(sky,'Choose an HDRI or physical sky included in this HTML.');await viewer.lighting.selectSky(sky.value);return;}
 if(!['focus_building','focus_floor','explore_unit','open_gallery'].includes(type))throw new Error('Unsupported button action.');
 let catalog={};try{catalog=JSON.parse(doc.getElementById('road-scene')?.textContent||'{}').floorCatalog||{};}catch{}
 const targets=viewer.actionTargets?.()||viewer.selection.list().map(b=>({...b,floors:catalog[b.object_id]?.floors||[]}));
 if(action.building||type==='focus_building'){
  const term=String(action.building||'').toLowerCase(),matches=targets.filter(b=>b.id===action.building||String(b.name).toLowerCase()===term||String(b.properties?.name).toLowerCase()===term);
  if(matches.length!==1)throw new Error(matches.length?'Building name is ambiguous. Use its ID.':'Choose a building ID or exact name.');
  viewer.search?.clear();need(viewer.selection.select(matches[0].id),'Could not select this building.');
  const started=Date.now();while(viewer.selection.isFocusing){if(Date.now()-started>15000)throw new Error('Building camera transition did not finish.');await new Promise(r=>env.setTimeout(r,30));}
 }
 if(type==='focus_building')return;
 const building=need(viewer.selection.selected,'Select a building first, or set the button building target.');
 if(action.floor||type==='focus_floor'||type==='explore_unit'){
  const list=targets.find(b=>b.id===building.id)?.floors||[],term=String(action.floor||'').toLowerCase();
  const floor=need(list.find(f=>f.id===action.floor||String(f.name).toLowerCase()===term||String(f.number)===term),'Choose a floor belonging to this building.');
  await viewer.floors.selectFloor(floor.id);need(viewer.floors.selectedFloor?.id===floor.id,'This floor could not be opened.');
 }
 if(action.unit){const chosen=viewer.floors.selectedFloor;const units=(building.properties?.units||[]).filter(u=>u.floor_id?u.floor_id===chosen?.id:u.floor===chosen?.number);const record=units.find(u=>u.id===action.unit||String(u.number)===String(action.unit));const fallback=chosen&&String(action.unit)===String(chosen.number)+'01'?chosen.id+'_unit':action.unit;viewer.floors.selectUnit(record?.id||fallback);need(viewer.floors.selectedUnit&&(viewer.floors.selectedUnit.id===action.unit||String(viewer.floors.selectedUnit.number)===String(action.unit)),'Choose a unit belonging to the selected floor.');}
 if(type==='explore_unit'){need(viewer.floors.selectedUnit,'Select a unit or set its ID.');await viewer.floors.enterUnit();return;}
 if(type==='open_gallery'){need(viewer.floors.selectedUnit,'Select a unit with uploaded gallery images first.');const image=need(doc.querySelector('#unitGallery button'),'Select a unit with uploaded gallery images first.');image.click();}
}
