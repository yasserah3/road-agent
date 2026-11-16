// Presentation and routing only: the existing editors own all design mutations.
export function createBuildingWorkflow({state,cancelDrawing,renderAll,showCatalog}){
  const root=document.getElementById('pane-create'),$=id=>document.getElementById(id);
  const toolbar=$('dcBuildingTools');let stage='structure',lastTool='',lastContext='';
  const stages=document.createElement('nav');stages.className='dc-workflow';stages.setAttribute('aria-label','Building workflow');
  stages.innerHTML='<div role="tablist" aria-label="Building stages"><button type="button" role="tab" data-stage="structure" aria-selected="true">1 · Structure</button><button type="button" role="tab" data-stage="details" aria-selected="false" tabindex="-1">2 · Details</button><button type="button" role="tab" data-stage="finish" aria-selected="false" tabindex="-1">3 · Finish</button></div>';
  toolbar.before(stages);stages.append(toolbar.querySelector('.dc-mode'));
  // The shared view and level controls remain visible in every stage.
  const groups=[...toolbar.querySelectorAll('.dc-tool-group')];
  for(const group of groups){const name=group.getAttribute('aria-label');
    if(['Edit tools','Add a level','Interior walls'].includes(name))group.dataset.stage='structure';
    if(name==='Openings')group.dataset.stage='details';
    if(group.dataset.caption==='Wall kit')group.dataset.stage='finish';
  }
  const look=$('btnStyles').closest('.dc-tool-group');look.dataset.stage='finish';
  const details=document.createElement('div');details.className='dc-tool-group dc-normal-only';details.dataset.stage='details';details.dataset.caption='Architecture';
  look.before(details);details.append($('btnFeatures'),$('btnSite'));
  const stair=document.createElement('button');stair.type='button';stair.id='dcStairs';stair.className='dc-tool';stair.title='Place stairs between two room floors';stair.innerHTML='<svg><use href="#dc-icon-floor"/></svg><span>Stairs</span>';
  stair.onclick=()=>{$('btnFeatures').click();$('btnArchitectureStairs').click();};details.append(stair);
  const hint=document.createElement('div');hint.className='dc-next-step';hint.id='dcNextStep';hint.setAttribute('role','status');root.querySelector('#dcLibrary .panel').before(hint);
  const content=document.createElement('div');content.id='dcToolCatalog';content.className='dc-catalog-panel';content.hidden=true;root.querySelector('.dc-catalog-body').append(content);
  const tab=document.createElement('button');tab.type='button';tab.className='dc-catalog-tab';tab.textContent='Tool options';tab.hidden=true;tab.id='dcToolCatalogTab';tab.setAttribute('role','tab');tab.setAttribute('aria-selected','false');tab.tabIndex=-1;tab.setAttribute('aria-controls',content.id);tab.onclick=()=>showToolCatalog();root.querySelector('.dc-catalog-tabs').append(tab);
  const kits=document.createElement('div');kits.id='dcKitCatalog';kits.className='dc-catalog-panel';kits.hidden=true;root.querySelector('.dc-catalog-body').append(kits);
  const kitTab=$('modTabBuilding');kitTab.textContent='Wall kits';kitTab.setAttribute('role','tab');kitTab.setAttribute('aria-controls',kits.id);kitTab.setAttribute('aria-selected','false');kitTab.tabIndex=-1;
  kitTab.onclick=()=>{showCustomCatalog(kits,kitTab);$('dcCatalogCaption').textContent='Modular library · building wall kits';};
  function showCustomCatalog(panel,tab){
    for(const p of root.querySelectorAll('.dc-catalog-body > .dc-catalog-panel'))p.hidden=p!==panel;
    for(const t of root.querySelectorAll('.dc-catalog-tabs [role=tab]')){const active=t===tab;t.setAttribute('aria-selected',String(active));t.tabIndex=active?0:-1;}
  }
  fetch('/modular/catalog.json').then(r=>{if(!r.ok)throw new Error('Wall kits unavailable');return r.json();}).then(doc=>{
    const parts=doc.parts.filter(p=>p.category==='building');
    for(const preset of [...new Set(parts.filter(p=>p.kind==='wall').map(p=>p.preset))]){
      const entries=parts.filter(p=>p.preset===preset),wall=entries.find(p=>p.kind==='wall');
      const button=document.createElement('button');button.type='button';button.className='dc-asset dc-kit-card';button.dataset.kit=wall.id;
      const title=document.createElement('b'),note=document.createElement('small'),size=document.createElement('small');title.textContent=preset;
      note.textContent=`${entries.length} supplied pieces · ${[...new Set(entries.map(p=>p.kind))].join(', ')}`;
      size.textContent=`Wall module: ${wall.size.map(v=>Number(v.toFixed(2))).join(' × ')} m`;
      button.append(title,note,size);button.title='Apply this wall kit to room walls and free wall runs';
      button.onclick=()=>{const input=$('modBuildingKit');input.value=wall.id;input.dispatchEvent(new Event('change',{bubbles:true}));};kits.append(button);
    }
    const guide=document.createElement('div');guide.className='dc-catalog-guide';guide.textContent='Choose a kit to dress room walls and free wall runs with the supplied modular meshes. Use Free build for individual parts and edge editing. Finishes remain independently editable. Kits do not replace your floor plan.';kits.append(guide);
  }).catch(error=>{kits.textContent=error.message;});
  const activate=next=>{stage=next;root.dataset.buildStage=stage;for(const b of stages.querySelectorAll('[data-stage]')){const active=b.dataset.stage===stage;b.setAttribute('aria-selected',String(active));b.tabIndex=active?0:-1;}};
  stages.addEventListener('click',e=>{const b=e.target.closest('[data-stage]');if(!b)return;cancelDrawing();$('dcModeNormal').click();activate(b.dataset.stage);showCatalog(stage==='structure'?'levels':stage==='finish'?'styles':'plans');renderAll();});
  stages.addEventListener('keydown',e=>{const tabs=[...stages.querySelectorAll('[role=tab]')],i=tabs.indexOf(e.target);if(i<0)return;const next=e.key==='ArrowRight'?(i+1)%3:e.key==='ArrowLeft'?(i+2)%3:e.key==='Home'?0:e.key==='End'?2:null;if(next===null)return;e.preventDefault();tabs[next].focus();tabs[next].click();});
  function showToolCatalog(){
    showCustomCatalog(content,tab);

    root.dataset.catalogCollapsed='false';$('dcCatalogToggle').setAttribute('aria-expanded','true');$('dcCatalogToggle').setAttribute('aria-label','Collapse asset catalog');$('dcCatalogToggle').textContent='⌄';
    $('dcCatalogCaption').textContent='Active tool · '+lastContext;
  }
  function command(label,id,note){const b=document.createElement('button');b.type='button';b.className='dc-asset';const title=document.createElement('span'),small=document.createElement('small');title.textContent=label;small.textContent=note; b.append(title,small);b.dataset.target=id;b.onclick=()=>$(id).click();content.append(b);}
  function choice(label,id,value,note){const b=document.createElement('button');b.type='button';b.className='dc-asset';b.dataset.choice=id;b.dataset.value=value;const title=document.createElement('span'),small=document.createElement('small');title.textContent=label;small.textContent=note;b.append(title,small);b.onclick=()=>{const input=$(id);input.value=value;input.dispatchEvent(new Event('change',{bubbles:true}));renderAll();};content.append(b);}
  function context(name){tab.hidden=false;if(name===lastContext)return;lastContext=name;content.replaceChildren();
    if(name==='Openings'){command('Door','btnDoor','Click a wall to place');command('Window','btnWindow','Click a wall to place');}
    if(name==='Roof')for(const [value,label] of [['flat','Flat'],['gable','Gable'],['hip','Hip'],['shed','Shed']])choice(label,'roofType',value,'Fit to the top floor');
    if(name==='Stairs')for(const [value,label] of [['straight','Straight'],['l','L-shaped'],['u','U-shaped'],['spiral','Spiral']])choice(label,'stairType',value,'Set dimensions in Properties');
    if(name==='Walls'){command('Divide rooms','btnWalls','Draw inside an existing room');command('Free wall runs','btnFreeBuild','Click corners; Esc ends a run');command('Room','btnRoom','Drag two corners for a closed room');}
    const guide=document.createElement('div');guide.className='dc-catalog-guide';guide.textContent={Openings:'Door and window tools cut real openings. Select an opening to move, resize or delete it in Properties.',Roof:'The roof fits the top floor. Adjust height, pitch, overhang and materials in Properties.',Stairs:'Stairs need room floors above and below. Return to the lower floor before placing; the opening above is cut automatically.',Walls:'Room walls and free wall runs use the selected wall kit. Free wall runs do not automatically create room floors; add a Slab in Free build.'}[name]||'';content.append(guide);
  }
  // Catalog tabs remain a useful escape hatch when looking beyond the active tool.
  root.addEventListener('click',e=>{if(e.target.closest('[data-dc-catalog]')){content.hidden=true;kits.hidden=true;}});
  function render(){
    const B=state(),building=B.cur,levels=building?.storeys||[],floor=levels[B.sel];
    stages.hidden=B.studioCategory!=='building';
    for(const card of kits.querySelectorAll('[data-kit]')){card.disabled=B.exporting||!!B.draw;card.setAttribute('aria-pressed',String(building?.defaults.wall_asset_id===card.dataset.kit));}
    stair.disabled=$('btnArchitectureStairs').disabled;stair.setAttribute('aria-pressed',String(!!B.stairPanelOpen));
    hint.textContent=!levels.length?'Start here: Ground floor, then drag two corners. Or choose a preset below.':B.draw?'Drag two corners in the viewport. Esc cancels drawing.':!levels.some(s=>s.footprint)?'Draw this floor’s outline to unlock Add floor and Roof.':levels.length===1?'Next: Add floor to build upward, or Roof to cap this floor.':'Select a floor in the list to edit it. Add floor inserts below the roof.';
    let tool=B.modularTool==='wall'?'Free walls':B.openingTool?'Openings':B.stairPanelOpen?'Stairs':B.wallTool?'Walls':floor?.kind==='roof'?'Roof':B.draw?'Draw':'';
    if(tool!==lastTool){lastTool=tool;if(tool==='Free walls'){activate('structure');kitTab.click();}else if(['Openings','Stairs','Walls','Roof'].includes(tool)){activate(['Openings','Stairs'].includes(tool)?'details':'structure');context(tool);showToolCatalog();}else if(tool==='Draw'){showCatalog('levels');content.hidden=true;}}
    for(const b of content.querySelectorAll('[data-target]'))b.disabled=$(b.dataset.target).disabled;
    for(const b of content.querySelectorAll('[data-choice]')){const input=$(b.dataset.choice);b.disabled=!input||input.disabled;b.setAttribute('aria-pressed',String(input?.value===b.dataset.value));}
  }
  activate(stage);return {render};
}
