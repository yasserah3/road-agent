// Tool routing for the building studio. Geometry remains owned by the model/editors.
import {getCatalog} from './style-model.js';
export const BUILDING_TOOLS=[
 ['plot','Plot','rect','Drag the building plot boundary'],['walls','Walls','wall','Divide rooms or draw free wall runs'],['room','Room','rect','Drag a room with walls and a floor'],['roof','Roof','roof','Cap the building and choose its roof form'],['platform','Platform','floor','Drag a deck or terrace'],['fence','Fence','wall','Drag a fence run; Shift draws a rectangle'],['stairs','Stairs','stairs','Place stairs between floors'],['edit','Edit','select','Select and edit a building element'],['openings','Openings','opening','Choose a door or window and place it on a wall'],['clad','Clad','wall','Choose a room style or modular wall kit'],['material','Material','paint','Paint wall faces and room floors'],['buildings','Buildings','roof','Building presets and reusable designs']
];
export function createBuildingWorkflow({state,cancelDrawing,renderAll,showCatalog,siteDrawing,painter,wallTool}){
 const root=document.getElementById('pane-create'),$=id=>document.getElementById(id),toolbar=$('dcBuildingTools');let active='edit',choosing=false,lastActual='',lastBuilding=null;
 root.classList.add('dc-tool-workspace');root.dataset.buildingTool=active;
 const legacy=document.createElement('div');legacy.id='dcLegacyTools';legacy.hidden=true;while(toolbar.firstChild)legacy.append(toolbar.firstChild);toolbar.append(legacy);
 const strip=document.createElement('div');strip.className='dc-tool-strip';strip.setAttribute('role','toolbar');strip.setAttribute('aria-label','Building and catalog tools');toolbar.prepend(strip);
 for(const [id,label,icon,tip] of BUILDING_TOOLS){const b=document.createElement('button');b.id='dcTool-'+id;b.type='button';b.className='dc-tool';b.dataset.buildingTool=id;b.title=tip;b.setAttribute('aria-pressed',String(id===active));b.innerHTML=`<svg aria-hidden="true"><use href="#dc-icon-${icon}"/></svg><span></span>`;b.querySelector('span').textContent=label;b.onclick=()=>choose(id);strip.append(b);if(id==='edit')b.classList.add('dc-end-building-tools');}
 const views=document.createElement('div');views.className='dc-studio-view-tools';for(const id of ['btnBdGrid','btnSnap','btnBdFit','btnBdTop'])if($(id))views.append($(id));strip.append(views);
 const context=document.createElement('div');context.className='dc-tool-context';context.id='dcToolContext';toolbar.append(context);
 const title=document.createElement('b');title.id='dcActiveTool';context.append(title);
 const help=document.createElement('span');help.id='dcGestureHelp';help.setAttribute('role','status');context.append(help);
 const levelBar=document.createElement('div');levelBar.className='dc-level-bar';
 for(const id of ['dcFloorDown','dcFloorSelect','dcFloorUp','btnGroundFloor','btnLvAdd','dcFloorStart','btnFloorSlabs'])levelBar.append($(id));context.append(levelBar);
 const cut=document.createElement('button');cut.id='dcCutaway';cut.type='button';cut.className='dc-button';cut.textContent='Active + below';cut.setAttribute('aria-pressed','false');cut.title='Hide floors above the active floor';cut.onclick=()=>{state().storeyVisibility=state().storeyVisibility==='below'?'all':'below';renderAll();};views.prepend(cut);
 const content=document.createElement('div');content.id='dcToolCatalog';content.className='dc-catalog-panel';content.setAttribute('role','tabpanel');content.hidden=true;root.querySelector('.dc-catalog-body').append(content);
 const tab=document.createElement('button');tab.className='dc-catalog-tab';tab.textContent='Active tool';tab.id='dcToolCatalogTab';tab.setAttribute('role','tab');tab.setAttribute('aria-controls',content.id);tab.setAttribute('aria-selected','false');tab.tabIndex=-1;tab.onclick=()=>catalog();root.querySelector('.dc-catalog-tabs').prepend(tab);
 const search=document.createElement('input');search.type='search';search.id='dcCatalogSearch';search.placeholder='Filter tool catalog…';search.setAttribute('aria-label','Filter active tool catalog');root.querySelector('.dc-catalog-heading')?.append(search);
 // Keep the supplied modular kits reachable in the same catalog, with their real dimensions.
 const kits=document.createElement('div');kits.id='dcKitCatalog';kits.className='dc-catalog-panel';kits.hidden=true;root.querySelector('.dc-catalog-body').append(kits);
 const kitTab=$('modTabBuilding');kitTab.textContent='Wall kits';kitTab.setAttribute('role','tab');kitTab.setAttribute('aria-controls',kits.id);kitTab.onclick=()=>showPanel(kits,kitTab,'Modular wall kits');
 fetch('/modular/catalog.json').then(r=>{if(!r.ok)throw new Error('Wall kits unavailable');return r.json();}).then(doc=>{const parts=doc.parts.filter(p=>p.category==='building');for(const preset of [...new Set(parts.filter(p=>p.kind==='wall').map(p=>p.preset))]){const entries=parts.filter(p=>p.preset===preset),wall=entries.find(p=>p.kind==='wall');const b=card(kits,preset,`${entries.length} parts · ${wall.size.map(v=>Number(v.toFixed(2))).join(' × ')} m`,()=>{const input=$('modBuildingKit');input.value=wall.id;input.dispatchEvent(new Event('change',{bubbles:true}));});b.dataset.kit=wall.id;}}).catch(e=>{kits.textContent=e.message;});
 function showPanel(panel,button,caption){for(const p of root.querySelectorAll('.dc-catalog-body > .dc-catalog-panel'))p.hidden=p!==panel;for(const t of root.querySelectorAll('.dc-catalog-tabs [role=tab]')){const selected=t===button;t.setAttribute('aria-selected',String(selected));t.tabIndex=selected?0:-1;}root.dataset.catalogCollapsed='false';$('dcCatalogCaption').textContent=caption;$('dcCatalogToggle').setAttribute('aria-expanded','true');$('dcCatalogToggle').textContent='⌄';}
 function card(parent,label,note,action){const b=document.createElement('button');b.type='button';b.className='dc-asset';b.dataset.search=(label+' '+note).toLowerCase();const title=document.createElement('b'),small=document.createElement('small');title.textContent=label;small.textContent=note;b.append(title,small);b.onclick=action;parent.append(b);return b;}
 function command(label,id,note){const b=card(content,label,note,()=>$(id).click());b.dataset.target=id;return b;}
 function option(label,id,value,note){const b=card(content,label,note,()=>{const el=$(id);el.value=value;el.dispatchEvent(new Event('change',{bubbles:true}));renderAll();});b.dataset.choice=id;b.dataset.value=value;return b;}
 const guides={plot:'Drag two corners on the ground. Redraw to resize this building’s plot. Esc cancels.',walls:'Click, click or drag a run, square or at 45°. Runs join where they meet, and a closed loop becomes a room with a floor. Shift + drag: room · Ctrl + drag: delete the walls under the line · Ctrl + click, click: delete the stretch between · Shift + Ctrl + drag: delete inside a rectangle · Esc cancels.',room:'Drag a rectangle: four walls, mitred at the corners, and a floor. Ctrl + drag deletes every wall inside the rectangle. Esc cancels.',roof:'Choose a roof form. Edit its pitch, overhang and materials in Properties.',platform:'Drag two corners outside the ground-floor walls. Touching deck outlines merge in the output.',fence:'Drag a square-grid run. Start at an existing run’s end to extend it. Shift + drag closes a rectangle.',stairs:'Place from the lower floor. The stair cuts its opening through the floor above.',edit:'Click a room, opening or site element to edit it. Ctrl+Z / Ctrl+Y undo and redo.',openings:'Choose Door or Window, then click a wall. Select a placed opening to move, copy, flip or delete it.',clad:'Room styles dress the selected room. Wall kits fit our supplied meshes to building walls.',material:'Choose a swatch, then click or drag wall faces. Shift: straight run · Shift+Alt: connected interior/exterior · Ctrl: reset.',buildings:'Choose a starter design, or open a saved building in the library.'};
 function catalog(){content.replaceChildren();
  if(active==='edit'&&!state().cur){showCatalog('presets');return;}
  if(active==='buildings'){showCatalog('presets');return;}if(active==='clad'){showCatalog('styles');return;}
  if(active==='material')for(const m of getCatalog().materials){const b=card(content,m.name,'Paint wall faces and floors',()=>{painter.begin(m.id);catalog();});b.dataset.material=m.id;b.setAttribute('aria-pressed',String(painter.material===m.id));const swatch=document.createElement('span');swatch.className='dc-material-swatch';swatch.style.backgroundImage=`url('/${m.image}')`;b.prepend(swatch);}
  if(active==='walls'){card(content,'Draw wall runs','Click, click or drag · closed loops become rooms',()=>{wallTool.begin('walls');catalog();});card(content,'Free wall runs','Independent walls from your modular kit',()=>{cancelDrawing();$('modWall').click();});}
  if(active==='openings'){command('Door','btnDoor','Hosted opening with a frame');command('Window','btnWindow','Hosted opening with glass');}
  if(active==='roof')for(const [value,label] of [['gable','Gable'],['hip','Hip'],['flat','Flat'],['shed','Shed']])option(label,'roofType',value,'Fit to the top floor');
  if(active==='stairs')for(const [value,label] of [['straight','Straight'],['l','L-shaped'],['u','U-shaped'],['spiral','Spiral']])option(label,'stairType',value,'Rise to the next floor');
  if(active==='platform'||active==='fence'||active==='plot'){card(content,'Draw '+active,'Drag in the viewport',()=>siteDrawing.begin(active));command('Foundation settings','btnSite','Height and materials');}
  if(active==='edit'){command('Columns','btnArchitectureColumns','Place architectural columns');command('Balcony','btnArchitectureBalcony','Draw an exterior or recessed balcony');command('Cladding panel','btnArchitectureCladding','Draw an exterior façade panel');command('Ground floor','btnGroundFloor','Return to the base of the building');command('Add floor','btnLvAdd','Start from the outline below');command('Roof','btnRoof','Cap the building');}
  if(active==='room')card(content,'Draw room','Drag a rectangle in the viewport',()=>{wallTool.begin('room');catalog();});
  const guide=document.createElement('div');guide.className='dc-catalog-guide';guide.textContent=guides[active];content.append(guide);showPanel(content,tab,BUILDING_TOOLS.find(t=>t[0]===active)[1]+' catalog');filter();
 }
 function filter(){const query=search.value.toLowerCase().trim();for(const b of content.querySelectorAll('[data-search]'))b.hidden=!b.dataset.search.includes(query);}search.oninput=filter;
 function choose(name){if(state().exporting)return;choosing=true;cancelDrawing();$('dcModeNormal').click();active=name;root.dataset.buildingTool=active;
  if(['plot','platform','fence'].includes(name))siteDrawing.begin(name);
  else if(name==='material')painter.begin();
  else if(name==='room'||name==='walls')wallTool.begin(name);

  else if(name==='openings'&&!$('btnDoor').disabled)$('btnDoor').click();
  else if(name==='roof'&&!$('btnRoof').disabled)$('btnRoof').click();
  else if(name==='stairs'&&!$('btnArchitectureStairs').disabled)$('btnArchitectureStairs').click();
  else if(name==='clad'&&!$('btnStyles').disabled)$('btnStyles').click();
  if(name==='platform'||name==='fence'){$('btnSite').click();siteDrawing.begin(name);}
  choosing=false;catalog();renderAll();
 }
 function render(){const B=state(),b=B.cur,actual=B.siteTool||(B.paintTool?'material':B.openingTool?'openings':B.wallTool?($('wallDrawingMode').value==='room'?'room':'walls'):B.draw?'room':B.stairPanelOpen?'stairs':B.modularTool?'walls':'');
  if(!choosing&&actual!==lastActual){if(actual){active=actual;root.dataset.buildingTool=active;catalog();}else if(lastActual){active='edit';root.dataset.buildingTool=active;catalog();}}lastActual=actual;
  for(const [id] of BUILDING_TOOLS){const button=$('dcTool-'+id);button.disabled=B.exporting||(['platform','stairs','roof','fence','material','openings','clad'].includes(id)&&!b?.storeys.some(s=>s.rooms.length))||(['material','openings','clad','stairs'].includes(id)&&!b?.storeys[B.sel]?.rooms.length);button.setAttribute('aria-pressed',String(id===active));}
  title.textContent=BUILDING_TOOLS.find(t=>t[0]===active)[1];if(!B.siteTool&&!B.paintTool)help.textContent=guides[active];else if(!B.siteDragging&&!B.paintDragging)help.textContent=guides[active];
  cut.setAttribute('aria-pressed',String(B.storeyVisibility==='below'));cut.disabled=!b;
  for(const button of content.querySelectorAll('[data-target]'))button.disabled=$(button.dataset.target).disabled;
  for(const button of content.querySelectorAll('[data-choice]')){const input=$(button.dataset.choice);button.disabled=input.disabled;button.setAttribute('aria-pressed',String(input.value===button.dataset.value));}
  for(const card of kits.querySelectorAll('[data-kit]')){card.disabled=!b||B.exporting||!!B.draw;card.setAttribute('aria-pressed',String(b?.defaults.wall_asset_id===card.dataset.kit));}
  if(lastBuilding!==b?.id){lastBuilding=b?.id;search.value='';}
 }
 catalog();return {render,choose};
}
