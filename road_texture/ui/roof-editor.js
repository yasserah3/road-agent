import {setRoof} from './roof-model.js';
import {getCatalog} from './style-model.js';
export function createRoofEditor({state,pushUndo,changed,renderAll,showError}){
 const $=s=>document.querySelector(s),panel=document.createElement('section');panel.id='bdRoofProperties';panel.className='bd-extra-properties';panel.setAttribute('aria-label','Roof properties');panel.hidden=true;
 panel.innerHTML=`<h3>Roof properties</h3><div class="field"><label for="roofType">Roof type</label><select id="roofType"><option value="block">Legacy block</option><option value="flat">Flat</option><option value="gable">Gable</option><option value="hip">Hip</option><option value="shed">Shed / mono-pitch</option></select></div>
 <div class="field"><label for="roofHeight">Roof height (m)</label><input id="roofHeight" type="number" min="0.1" max="100" step="0.1"></div>
 <div class="field"><label for="roofPitch">Slope (degrees)</label><input id="roofPitch" type="number" min="1" max="75" step="1"></div>
 <div class="field"><label for="roofEave">Eave height (m)</label><input id="roofEave" type="number" min="0.1" max="10" step="0.1"></div>
 <div class="field"><label for="roofAxis">Ridge / high edge</label><select id="roofAxis"><option value="x">Along X</option><option value="z">Along Z</option></select></div>
 <div class="field"><label for="roofHighSide">High side</label><select id="roofHighSide"><option value="positive">Positive side</option><option value="negative">Negative side</option></select></div>
 <div class="field"><label for="roofOverhang">Overhang (m)</label><input id="roofOverhang" type="number" min="0" max="3" step="0.05"></div>
 <div class="field"><label for="roofMaterial">Roof material</label><select id="roofMaterial"></select></div>
 <button type="button" class="btn secondary" id="btnRoofMatch">Fit to floor below</button><div class="note" id="roofFeedback" role="status"></div>`;
 $('#bdLvBox').prepend(panel);let feedback='';
 $('#roofHighSide').addEventListener('change',e=>edit('reverse',e.target.value==='negative'));
 $('#roofMaterial').add(new Option('Default', ''));getCatalog().materials.forEach(m=>$('#roofMaterial').add(new Option(m.name,m.id)));
 const current=()=>state().cur?.storeys[state().sel];
 function edit(key,value,checkpoint=true){const s=current();if(!s||s.kind!=='roof'||state().draw||state().exporting)return;const copy=structuredClone(s);
  try{if(key==='height')setRoof(copy,{},value);else setRoof(copy,{[key]:value});if(checkpoint)pushUndo();state().cur.storeys[state().sel]=copy;feedback='';changed();}
  catch(e){feedback=e.message;showError(e.message);render();}
 }
 for(const [id,key] of [['roofType','type'],['roofAxis','axis'],['roofMaterial','material_id']])$('#'+id).addEventListener('change',e=>edit(key,e.target.value||null));
 for(const [id,key] of [['roofHeight','height'],['roofPitch','pitch_deg'],['roofEave','eave_height_m'],['roofOverhang','overhang_m']]){const el=$('#'+id);el.addEventListener('focus',pushUndo);el.addEventListener('input',()=>{const n=Number.parseFloat(el.value);if(Number.isFinite(n))edit(key,n,false);});el.addEventListener('blur',()=>{renderAll();});}
 $('#btnRoofMatch').addEventListener('click',()=>$('#btnLvSame').click());
 function render(){const B=state(),s=current();panel.hidden=s?.kind!=='roof';$('#lvH').closest('.field').hidden=!!s?.roof;if(panel.hidden)return;
  const r=s.roof,locked=!!B.draw||B.exporting||!!B.openingTool||!!B.wallTool||!!B.featureTool;
  for(const el of panel.querySelectorAll('input,select,button'))el.disabled=locked||(!r&&el.id!=='roofType');
  $('#roofType').value=r?.type||'block';$('#roofType option[value="block"]').disabled=!!r;
  const values={roofHeight:s.height_m,roofPitch:r?.pitch_deg||0,roofEave:r?.eave_height_m||.2,roofOverhang:r?.overhang_m||0};
  for(const [id,v] of Object.entries(values))if(document.activeElement!==$('#'+id))$('#'+id).value=+v.toFixed(3);
  $('#roofEave').closest('.field').hidden=r?.type==='flat';$('#roofPitch').disabled=locked||!r||r.type==='flat';$('#roofPitch').min=r?.type==='flat'?'0':'1';$('#roofAxis').value=r?.axis||'x';$('#roofAxis').disabled=locked||!r||['flat','hip'].includes(r.type);
  if(r?.material_id&&![...$('#roofMaterial').options].some(o=>o.value===r.material_id))$('#roofMaterial').add(new Option('Unavailable: '+r.material_id,r.material_id));$('#roofMaterial').value=r?.material_id||'';
  $('#roofHighSide').closest('.field').hidden=r?.type!=='shed';$('#roofHighSide').value=r?.reverse?'negative':'positive';$('#roofHighSide option[value="positive"]').textContent=r?.axis==='x'?'Back (+Z)':'Right (+X)';$('#roofHighSide option[value="negative"]').textContent=r?.axis==='x'?'Front (-Z)':'Left (-X)';
  $('#btnRoofMatch').disabled=locked||B.sel<1;
  $('#roofFeedback').textContent=feedback||(!r?'This is an existing block roof. Choose a type to convert it.':r.type==='flat'?'Flat roof height is its slab thickness. Footprint size and position are editable below.':`Height and slope are linked: changing either updates the other. Eave height sets the vertical edge below the slope.${r.type==='hip'?' Hip roofs use equal pitch on all four sides.':''} Footprint size and position are editable below.`);
 }
 function show(){const toggle=document.querySelector('[data-dc-panel="inspector"]');if(toggle?.getAttribute('aria-expanded')==='false')toggle.click();panel.scrollIntoView({block:'start'});}
 return {render,show};
}
