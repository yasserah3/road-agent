import {UI_THEMES,enhanceUI} from './ui-design.js';
import {changedUIIds} from './ui-edit-state.js';
import {setupPreviewViewport} from './preview-viewport.js';
import {request,post,linkOriginal,importHTMLCopy,updateProject,viewerURL,ensureOriginalPermission,fillProjectChoice,listProjects,deleteProject,cleanupDuplicates,sizeText,projectLabel} from './html-project-api.js';
let previewInventoryReady=false,undoStack=[],previewViewportSize={width:1440,height:900};
const $=id=>document.getElementById(id);let savedUI={},project=null,ui={},selected='',pending=null,dirty=false,activeCommand='',answers={},target=null,saving=false;const seenDrafts=new Map(),manualTimes=new Map();
const status=t=>$('toolkitStatus').textContent=t;
const log=t=>{const el=$('commandLog');el.textContent+='\n'+t;el.scrollTop=el.scrollHeight;};
function elements(){return [...new Map([...(project?.inventory||[]),...Object.values(ui).filter(v=>v.created)].map(e=>[e.id,{...e,...ui[e.id],label:ui[e.id]?.text||e.label}])).values()];}
function value(){const e=elements().find(e=>e.id===selected);return {...e,...ui[selected],css:ui[selected]?.css||{}};}
let previewTimer=null,previewSending=false,previewQueued=false;
const liveChannel=typeof BroadcastChannel==='function'?new BroadcastChannel('road-ui-live'):null;
async function sendLivePreview(){
 if(!project)return;if(previewSending){previewQueued=true;return;}previewSending=true;
 try{const uiLive=ui;await post('/api/html-projects/'+project.id+'/preview',{ui:uiLive,replace:true});}
 catch(e){status('Live preview could not sync: '+e.message);}finally{previewSending=false;if(previewQueued){previewQueued=false;sendLivePreview();}}
}
function broadcastPreview(){if(!project)return;const live=ui;liveChannel?.postMessage({project:project.id,ui:live,replace:true});clearTimeout(previewTimer);previewTimer=setTimeout(sendLivePreview,80);}
function markUnsaved(){
 const changed=changedUIIds(ui,savedUI);dirty=changed.size>0;
 for(const option of $('elementInventory').options){const unsaved=changed.has(option.value);option.style.color=unsaved?'#ffe082':'';option.style.backgroundColor=unsaved?'#4b3b13':'';const label=option.dataset.label||option.textContent;option.dataset.label=label;option.textContent=(unsaved?'● ':'')+label;}
 $('unsavedCount').textContent=changed.size?changed.size+' unsaved element'+(changed.size===1?'':'s'):'';
 $('elementId').classList.toggle('ui-unsaved',changed.has(selected));
}
function preview(){if(!project)return;$('preview').contentWindow?.postMessage({type:'road-ui-preview',project:project.id,ui},location.origin);markUnsaved();broadcastPreview();status('Live changes appear in linked viewers. Update UI saves them to the file.');}
function renderInventory(){const section=$('section').value,query=$('filter').value.toLowerCase(),host=$('elementInventory');host.replaceChildren();const seen=new Set();for(const e of elements()){if(seen.has(e.id))continue;seen.add(e.id);if(section!=='All'&&(section==='Created'?!e.created:e.section!==section))continue;if(query&&!((e.label||'')+' '+e.id).toLowerCase().includes(query))continue;host.append(new Option((e.created?'＋ ':'')+(e.label||e.id)+' · '+e.kind,e.id));}if([...host.options].some(o=>o.value===selected))host.value=selected;else selected=host.value;renderSelected();markUnsaved();}
function coordinateKey(key,v){return key==='left'&&v.anchor?.endsWith('-right')?'right':key==='top'&&v.anchor?.startsWith('bottom-')?'bottom':key;}
const actionFields={none:[],open_link:['url'],toggle_panel:['target'],show_panel:['target'],hide_panel:['target'],reset_view:[],fullscreen:[],camera:['mode'],lighting:['preset'],sky:['sky'],focus_building:['building'],focus_floor:['building','floor'],explore_unit:['building','floor','unit'],open_gallery:['building','floor','unit']};
function renderAction(v){const action=v.action||{type:'none'};$('buttonAction').value=action.type;for(const row of document.querySelectorAll('[data-action-field]'))row.hidden=!(actionFields[action.type]||[]).includes(row.dataset.actionField);for(const input of document.querySelectorAll('[data-action]'))input.value=action[input.dataset.action]||'';$('actionPanels').replaceChildren(...elements().filter(e=>['panel','header','footer'].includes(e.kind)).map(e=>new Option(e.label||e.id,e.id)));}
function renderSelected(){const e=elements().find(e=>e.id===selected);if(!e)return;const v=value();$('elementMotionSettings').hidden=!['button','tab','slider'].includes(e.kind)&&e.tag!=='a';$('elementMotion').value=v.motion||'none';$('elementReplaceMotion').checked=!!v.replace_motion;$('buttonSettings').hidden=!['button','tab'].includes(e.kind);renderAction(v);$('sliderSettings').hidden=e.kind!=='slider';if(e.kind==='slider'){const settings=v.slider||{min:0,max:100,step:1,value:50};for(const input of document.querySelectorAll('[data-slider]'))input.value=settings[input.dataset.slider];$('sliderTarget').replaceChildren(new Option('Value only · no scene action',''),...elements().filter(x=>x.kind==='slider'&&!x.created&&x.id!==selected).map(x=>new Option(x.label||x.id,x.id)));$('sliderTarget').value=settings.target||'';}$('elementId').textContent=e.id+' · '+e.tag+' · '+(e.section||'Created');$('elementStyle').value=v.style||'original';$('elementText').value=v.text??e.label??'';$('elementAnchor').value=v.anchor||'';$('elementHidden').checked=!!v.hidden;$('elementLive').checked=!!v.live;for(const input of document.querySelectorAll('[data-css]')){const key=coordinateKey(input.dataset.css,v),current=v.css?.[key];if(['left','top'].includes(input.dataset.css)&&input.parentElement.firstChild.nodeType===3)input.parentElement.firstChild.textContent=({left:'Left gap',right:'Right gap',top:'Top gap',bottom:'Bottom gap'})[key]+' (px)';if(input.type==='color'){if(/^#[0-9a-f]{6}$/i.test(current||''))input.value=current;}else input.value=current===undefined?'':parseFloat(current);}if(project)$('preview').contentWindow?.postMessage({type:'road-ui-focus',project:project.id,id:selected},location.origin);}
function edit(patch){if(!selected)return;manualTimes.set(selected,Date.now());ui[selected]={...value(),...patch,id:selected};preview();}
let savedProjects=[];
async function refresh(){savedProjects=await listProjects();fillProjectChoice($('projectChoice'),savedProjects,project?.id,savedProjects.length?'':'No saved projects yet');}
const linkedNote=p=>p.reused?'Reopened your existing project for '+p.name+' — no duplicate was added.':'';
async function open(id){previewInventoryReady=false;undoStack=[];updateUndo();seenDrafts.clear();manualTimes.clear();project=await request('/api/html-projects/'+id+'?summary=true');ui=structuredClone(project.ui||{});savedUI=structuredClone(project.ui||{});dirty=false;selected='';$('preview').src=viewerURL(project);await refresh();renderInventory();status('Linked project open. Choose an element or enter a UI command.');}
let toolkitBusy=false;async function run(work){if(toolkitBusy){status('Still finishing the previous operation. Try again in a moment.');return;}toolkitBusy=true;for(const id of ['linkOriginal','copyButton','openProject'])$(id).disabled=true;try{await work();}catch(e){status(e.message);log('Error: '+e.message);}finally{toolkitBusy=false;for(const id of ['linkOriginal','copyButton','openProject'])$(id).disabled=false;}}
$('linkOriginal').onclick=()=>run(async()=>{const p=await linkOriginal(status,p=>open(p.id));if(p)status(p.original_write_error||linkedNote(p)||'Original HTML linked. The project is ready to edit.');});$('copyButton').onclick=()=>$('importCopy').click();$('importCopy').onchange=()=>run(async()=>{const f=$('importCopy').files[0];if(f){const p=await importHTMLCopy(f,status);await open(p.id);status(linkedNote(p)||'Working copy linked. Use Link original HTML to write back to the original file.');}$('importCopy').value='';});
$('openProject').onclick=()=>run(()=>$('projectChoice').value&&open($('projectChoice').value));
function closeProject(){project=null;ui={};savedUI={};selected='';dirty=false;$('preview').removeAttribute('src');renderInventory();}
$('removeProject').onclick=()=>run(async()=>{
 const chosen=savedProjects.find(p=>p.id===$('projectChoice').value);if(!chosen){status('Choose a saved project to remove.');return;}
 const copy=chosen.kind==='copy'?' Edits that exist only in this working copy are lost.':'';
 if(!confirm('Remove “'+projectLabel(chosen)+'” from the project list?\n\nThis deletes Road Agent’s saved copy in the workspace ('+sizeText(chosen.bytes||0)+'). Your HTML files on disk are not changed.'+copy))return;
 if(project?.id===chosen.id){if(dirty&&!confirm('This project has unsaved UI changes. Remove it anyway?'))return;closeProject();}
 await deleteProject(chosen.id);await refresh();status('Removed '+chosen.name+' from the project list.');
});
// Its own guard: a long duplicate check must not block editing.
let cleaning=false;$('cleanupProjects').onclick=async()=>{if(cleaning){status('Still checking saved projects for duplicates…');return;}cleaning=true;try{await (async()=>{
 status('Checking saved projects for older duplicates…');const plan=await cleanupDuplicates(true),list=plan.would_remove;
 if(!list.length){status('No older duplicates: each saved project holds a different file or scene.');return;}
 if(project&&list.some(p=>p.id===project.id)&&dirty){status('Save or undo the open project’s UI changes before removing duplicates.');return;}
 if(!confirm('Remove '+list.length+' older duplicate project'+(list.length===1?'':'s')+' ('+sizeText(plan.bytes)+')?\n\nFor each file name and scene, the most recently updated project is kept. Your HTML files on disk are not changed.'))return;
 if(project&&list.some(p=>p.id===project.id))closeProject();
 const done=await cleanupDuplicates(false);await refresh();status('Removed '+done.removed.length+' older duplicate project'+(done.removed.length===1?'':'s')+'.');
})();}catch(e){status(e.message);}finally{cleaning=false;}};$('openBrowser').onclick=()=>{if(project)window.open(viewerURL(project),'_blank');};
$('preview').addEventListener('load',()=>{if(project){$('preview').contentWindow?.postMessage({type:'road-ui-pick-mode',project:project.id,enabled:$('pickElements').checked},location.origin);$('preview').contentWindow?.postMessage({type:'road-ui-preview',project:project.id,ui},location.origin);$('preview').contentWindow?.postMessage({type:'road-ui-inventory-request',project:project.id},location.origin);}});
$('section').onchange=$('filter').oninput=renderInventory;$('elementInventory').onchange=()=>{selected=$('elementInventory').value;renderSelected();markUnsaved();};
$('elementStyle').onchange=()=>edit({style:$('elementStyle').value});$('elementText').oninput=()=>edit({text:$('elementText').value});$('elementAnchor').onchange=()=>{const css={...value().css};for(const k of ['left','top','right','bottom'])delete css[k];edit({anchor:$('elementAnchor').value,css});};$('elementHidden').onchange=()=>edit({hidden:$('elementHidden').checked});
for(const input of document.querySelectorAll('[data-css]'))input.addEventListener('input',()=>{const css={...value().css},key=coordinateKey(input.dataset.css,value());if(input.value==='')delete css[key];else css[key]=input.type==='color'?input.value:input.value+(key==='opacity'?'':'px');edit({css});});
$('elementLive').onchange=()=>{edit({live:$('elementLive').checked});status('Live edit '+($('elementLive').checked?'enabled':'disabled')+'. Update UI saves your changes.');};
$('elementImage').onchange=()=>{const file=$('elementImage').files[0];if(!file)return;if(file.size>3*1048576){status('Use an image below 3 MB.');return;}const reader=new FileReader();reader.onload=()=>edit({image:reader.result});reader.readAsDataURL(file);};
$('resetElement').onclick=()=>{const e=elements().find(e=>e.id===selected);if(e)edit({id:e.id,kind:e.kind,tag:e.tag,css:{},style:'original',anchor:null,hidden:false,text:undefined});};
$('updateUI').onclick=()=>run(async()=>{if(!project)throw new Error('Link or open an HTML project first.');saving=true;try{await ensureOriginalPermission(project);const p=await request('/api/html-projects/'+project.id+'?summary=true');receiveDrafts(p.drafts||{});project=await updateProject(p,{ui,replace_ui:true,inventory:elements().map(({id,kind,tag,label,section})=>({id,kind,tag,label,section}))});
 // Saving commits the design: live drag editing ends here and is never written to the file.
 const wasLive=Object.values(ui).some(v=>v.live);for(const v of Object.values(ui))delete v.live;
 savedUI=structuredClone(project.ui||{});dirty=false;seenDrafts.clear();renderSelected();markUnsaved();await refresh();
 status((project.original_written?'UI embedded in the original HTML. Linked browser updates automatically.':'UI embedded in the linked working copy. Link the original file for disk updates.')+(wasLive?' Live edit is now off, so the saved page behaves normally.':''));}finally{saving=false;}});

function applyPlan(p){
 const ids=p.action==='create'?['custom_'+crypto.randomUUID().replaceAll('-','').slice(0,16)]:p.target.ids;
 for(const id of ids){manualTimes.set(id,Date.now());const old=ui[id]||elements().find(e=>e.id===id)||{},v={...old,css:{...old.css},id};if(p.action==='create')Object.assign(v,{created:true,kind:p.kind,tag:p.kind==='image'?'img':p.kind==='button'||p.kind==='tab'?'button':'div',label:p.label,text:p.label,section:'Created',hidden:false,anchor:p.anchor||'bottom-right',style_source:p.style_source});
  if(p.behavior)v.action=p.behavior;
  if(p.text!==undefined)v.text=p.text;if(p.style)v.style=p.style;if(p.anchor){v.anchor=p.anchor;for(const key of ['left','top','right','bottom'])delete v.css[key];}
  if(p.kind==='slider'&&p.action==='create')v.slider=Object.fromEntries(['min','max','step','value'].map(k=>[k,p.values[k]]));
  for(const [k,n] of Object.entries(p.values||{}).filter(([k])=>['width','height','x','y'].includes(k)))v.css[({x:'left',y:'top'})[k]||k]=n+'px';
  if(p.action==='hide'||p.action==='delete')v.hidden=true;if(p.action==='show')v.hidden=false;if(p.values?.x!==undefined||p.values?.y!==undefined)v.anchor=null;ui[id]=v;selected=id;
 }renderInventory();preview();log('Applied '+p.action+' to '+ids.length+' element(s). '+(p.behavior?'Button action configured. ':'')+'Update UI saves it.');
}
async function plan(){if(!project)throw new Error('Link an HTML project first.');pending=await post('/api/html-projects/'+project.id+'/command',{command:activeCommand,answers,target,selected,elements:elements().map(e=>({id:e.id,kind:e.kind,label:e.label}))});$('targetPrompt').replaceChildren();$('valueForm').hidden=true;
 if(pending.status==='clarify'){log(pending.message);return;}
 if(pending.status==='choose_target'){const label=document.createElement('p');label.textContent=pending.message;$('targetPrompt').append(label);for(const c of pending.choices){const b=document.createElement('button');b.textContent=c.label+' · '+c.id;b.onclick=()=>run(async()=>{target=c.id;await plan();});$('targetPrompt').append(b);}return;}
 if(pending.status==='needs_values'){const field=pending.fields[0],label=document.createElement('label'),input=document.createElement('input');label.textContent=field.label;input.type=field.type||'number';if(!field.type){input.min=field.min;input.max=field.max;input.step='any';}else input.maxLength=2000;input.required=true;input.id='commandValue';label.append(input);$('valuePrompt').replaceChildren(label);$('valueForm').hidden=false;input.focus();log('Enter '+field.label+'.');return;}
 applyPlan(pending);pending=null;$('command').focus();
}
$('commandForm').onsubmit=e=>{e.preventDefault();activeCommand=$('command').value;answers={};target=null;log('> '+activeCommand);run(plan);};$('valueForm').onsubmit=e=>{e.preventDefault();if(!pending?.fields?.length)return;answers[pending.fields[0].key]=$('commandValue').value;run(plan);};
function receiveDrafts(drafts){let changed=false;for(const [id,value] of Object.entries(drafts)){const key=JSON.stringify(value);if(seenDrafts.get(id)===key)continue;seenDrafts.set(id,key);if((manualTimes.get(id)||0)>(value._draft_time||0)*1000)continue;const {_draft_time,...plain}=value;if(!changedUIIds({[id]:plain},{[id]:ui[id]||{}}).size&&!!plain.live===!!ui[id]?.live)continue;ui[id]=plain;changed=true;}if(changed){renderSelected();markUnsaved();$('preview').contentWindow?.postMessage({type:'road-ui-preview',project:project.id,ui},location.origin);status('Live browser dimensions received. Update UI to embed them.');}return changed;}
// Its own guard: sharing run()'s busy flag made clicks during a poll do nothing.
let draftPolling=false;setInterval(async()=>{if(!project||saving||draftPolling)return;draftPolling=true;const id=project.id;try{const p=await request('/api/html-projects/'+id+'/drafts');if(project?.id===id&&!saving)receiveDrafts(p.drafts);}catch{}finally{draftPolling=false;}},1500);
addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
run(async()=>{await refresh();const id=new URLSearchParams(location.search).get('project');if(id)await open(id);});

addEventListener('message',e=>{if(!project||e.origin!==location.origin||e.source!==$('preview').contentWindow||e.data?.type!=='road-ui-inventory'||e.data.project!==project.id)return;const incoming=e.data.elements;if(!Array.isArray(incoming))return;previewInventoryReady=true;if(e.data.viewport)previewViewportSize=e.data.viewport;const merged=new Map(project.inventory.map(v=>[v.id,v]));for(const v of incoming)if(v.id&&v.kind)merged.set(v.id,v);project.inventory=[...merged.values()];renderInventory();});

setupPreviewViewport();

$('pickElements').onchange=()=>{if(project)$('preview').contentWindow?.postMessage({type:'road-ui-pick-mode',project:project.id,enabled:$('pickElements').checked},location.origin);};
addEventListener('message',e=>{
 if(!project||e.origin!==location.origin||e.source!==$('preview').contentWindow||e.data?.project!==project.id||e.data.type!=='road-ui-select')return;
 if(!elements().some(v=>v.id===e.data.id))return;
 selected=e.data.id;$('section').value='All';$('filter').value='';renderInventory();
 $('elementInventory').selectedOptions[0]?.scrollIntoView({block:'nearest'});
});

for(const input of document.querySelectorAll('[data-slider]'))input.addEventListener('change',()=>{
 const settings={...value().slider};for(const field of document.querySelectorAll('[data-slider]')){if(field.value===''){status('Enter all slider values.');return;}settings[field.dataset.slider]=Number(field.value);}
 if(Object.values(settings).some(v=>typeof v==='number'&&!Number.isFinite(v))||settings.max<=settings.min||settings.step<=0||settings.step>settings.max-settings.min||settings.value<settings.min||settings.value>settings.max){status('Use max > min, a positive step within the range, and a starting value within the range.');return;}edit({slider:settings});
});
$('sliderTarget').onchange=()=>edit({slider:{...value().slider,target:$('sliderTarget').value}});

$('buttonAction').onchange=()=>{edit({action:{type:$('buttonAction').value}});renderAction(value());};
// Filling a field while the action is None chooses the action that uses it (a URL opens a link).
const actionForField={url:'open_link',target:'toggle_panel',building:'focus_building',floor:'focus_floor',unit:'explore_unit',mode:'camera',preset:'lighting',sky:'sky'};
for(const input of document.querySelectorAll('[data-action]'))input.addEventListener('change',()=>{const field=input.dataset.action,current=value().action||{type:'none'},text=input.value.trim();const type=current.type==='none'&&text?actionForField[field]:current.type;edit({action:{...current,type,[field]:text}});if(type!==current.type){renderAction(value());status('Action set to '+$('buttonAction').selectedOptions[0].textContent+'. Update UI saves it.');}});

for(const style of Object.keys(UI_THEMES)){
 $('enhanceStyle').append(new Option(style.charAt(0).toUpperCase()+style.slice(1),style));
 if(![...$('elementStyle').options].some(o=>o.value===style))$('elementStyle').append(new Option(style.charAt(0).toUpperCase()+style.slice(1),style));
}
$('elementMotion').onchange=()=>edit({motion:$('elementMotion').value});
$('elementReplaceMotion').onchange=()=>edit({replace_motion:$('elementReplaceMotion').checked});
// ---- Enhance UI history: every Enhance UI and reset can be stepped back, one at a time.
function updateUndo(){$('undoEnhance').disabled=!undoStack.length;$('undoEnhance').textContent=undoStack.length?'Undo ('+undoStack.length+')':'Undo';}
function pushUndo(label){undoStack.push({label,ui:structuredClone(ui)});if(undoStack.length>50)undoStack.shift();updateUndo();}
function replaceUI(next){const now=Date.now();for(const id of new Set([...Object.keys(ui),...Object.keys(next)]))manualTimes.set(id,now);ui=next;renderInventory();preview();}
// The UI before the first Enhance UI, kept in this browser so Reset enhancement still works after saving.
const baseKey=()=>'road-ui-enhance-base:'+project.id;
function enhanceBase(){try{const raw=localStorage.getItem(baseKey());return raw?JSON.parse(raw):null;}catch{return null;}}
function rememberBase(){try{if(!localStorage.getItem(baseKey()))localStorage.setItem(baseKey(),JSON.stringify(ui));}catch{}}
$('enhanceUI').onclick=()=>run(async()=>{
 if(!project)throw new Error('Open an HTML project first.');if(!previewInventoryReady)throw new Error('Wait for the HTML preview to finish loading before enhancing it.');
 const layout=$('enhanceLayout').checked,arrangement=$('enhanceArrangement').value,patches=enhanceUI(elements(),ui,$('enhanceStyle').value,{...previewViewportSize,motion:$('enhanceMotion').value,replaceMotion:$('enhanceReplace').checked,layout,arrangement});
 rememberBase();pushUndo('Enhance UI');
 const now=Date.now();for(const [id,value] of Object.entries(patches)){ui[id]=value;manualTimes.set(id,now);}
 renderInventory();preview();status('Enhanced '+Object.keys(patches).length+' elements'+(layout?' with the '+$('enhanceArrangement').selectedOptions[0].textContent.split(' · ')[0]+' layout for '+previewViewportSize.width+' × '+previewViewportSize.height:' (colours, type and motion only)')+'. Review the preview; Update UI saves. Undo steps back one change at a time.');
});
$('undoEnhance').onclick=()=>{const step=undoStack.pop();if(!step)return;replaceUI(step.ui);updateUndo();status('Undid '+step.label+'.'+(undoStack.length?' '+undoStack.length+' more step'+(undoStack.length===1?'':'s')+' can be undone.':'')+' Update UI saves the current draft.');};
$('resetEnhance').onclick=()=>{
 if(!project){status('Open an HTML project first.');return;}
 const base=enhanceBase();if(!base){status('No Enhance UI has been applied to this project in this browser. Use Reset UI to return to the original page.');return;}
 if(!confirm('Return the page to how it looked before the first Enhance UI?\n\nChanges made after that are removed too. Undo can bring them back, and nothing is saved until Update UI.'))return;
 pushUndo('Reset enhancement');replaceUI(structuredClone(base));status('Enhancement reset. Update UI saves it; Undo brings the enhanced design back.');
};
$('resetUI').onclick=()=>{
 if(!project){status('Open an HTML project first.');return;}
 if(!confirm('Remove all UI changes and return to the original page?\n\nStyles, positions, sizes, motion, button actions and created controls (such as added buttons) are removed. Undo can bring them back, and nothing is saved until Update UI.'))return;
 pushUndo('Reset UI');replaceUI({});try{localStorage.removeItem(baseKey());}catch{}status('All UI changes removed. Update UI saves the original page; Undo brings your changes back.');
};
