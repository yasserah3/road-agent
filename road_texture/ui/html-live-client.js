// Embedded in linked documents. Also applies saved appearance changes while offline.
(()=>{
 const conf=JSON.parse(document.getElementById('road-project-data').textContent),base=conf.base,project=conf.project;
 const css={...(typeof UI_THEMES==='object'?UI_THEMES:{}),glossy:{background:'linear-gradient(135deg,#ffffff55,#143348bb 45%,#071b2cbb)',border:'1px solid #ffffff70',boxShadow:'inset 0 1px 1px #fff9,0 14px 35px #0005',backdropFilter:'blur(24px) saturate(160%)',color:'#fff'},glass:{background:'#17344988',border:'1px solid #ffffff55',backdropFilter:'blur(18px)',color:'#fff'},gradient:{background:'linear-gradient(130deg,#3268bd,#78389d)',border:'1px solid #ffffff55',color:'#fff'},flat:{background:'#244052',border:'1px solid transparent',boxShadow:'none',backdropFilter:'none',color:'#fff'},outlined:{background:'#14222d55',border:'2px solid #75d4ff',boxShadow:'none',color:'#e8faff'},soft:{background:'#dce5ed',color:'#1c344a',border:'1px solid #fff8',boxShadow:'7px 7px 15px #0004,-3px -3px 12px #fff4'}};
 const motionSheet=document.createElement('style');motionSheet.dataset.roadInternal='';motionSheet.textContent=`
 [data-road-motion]{transition:translate .18s ease,scale .14s ease,filter .18s ease}
 [data-road-motion="subtle"]:hover{filter:brightness(1.12)}
 [data-road-motion="lift"]:hover{translate:0 -3px;filter:brightness(1.08)}
 [data-road-motion="glow"]:hover{filter:brightness(1.15) drop-shadow(0 0 7px #71cfff88)}
 [data-road-motion="press"]:active,[data-road-motion="subtle"]:active,[data-road-motion="lift"]:active{scale:.97}
 @media(prefers-reduced-motion:reduce){[data-road-motion]{transition:none!important;translate:none!important;scale:none!important}}
 [data-road-enter]:not([hidden]){animation:road-enter .32s cubic-bezier(.2,.8,.2,1) both}
 [data-road-enter="down"]{--road-enter:0 -14px}[data-road-enter="up"]{--road-enter:0 14px}[data-road-enter="left"]{--road-enter:-18px 0}[data-road-enter="right"]{--road-enter:18px 0}[data-road-enter="fade"]{--road-enter:0 0}
 @keyframes road-enter{from{opacity:0;translate:var(--road-enter)}to{opacity:1;translate:0 0}}
 @media(prefers-reduced-motion:reduce){[data-road-enter]{animation:none!important}}
 `;document.body.append(motionSheet);
 // Saved UI never enables drag editing: only an open Toolkit session (its drafts or its
 // preview messages) can, so a saved file opened on its own behaves as a normal page.
 const settled=ui=>Object.fromEntries(Object.entries(ui||{}).map(([id,value])=>{const {live,...rest}=value||{};return [id,rest];}));
 const original=new Map(),applied=new Map();let committed=settled(conf.ui),current=committed,sceneRevision=conf.scene_revision,uiRevision=conf.ui_revision,updating=false,stopped=false;
 const find=id=>document.querySelector('[data-rta-ui="'+CSS.escape(id)+'"]')||document.getElementById(id);
 function slider(el,value){
  const settings=value.slider||{min:0,max:100,step:1,value:50};let input=el,output;
  if(el.tagName!=='INPUT'){
   if(!el._roadSlider){const label=document.createElement('span'),range=document.createElement('input'),readout=document.createElement('output');range.type='range';for(const child of [label,range,readout])child.dataset.roadSliderPart='';el.append(label,range,readout);el._roadSlider={label,range,readout};el.style.display='grid';el.style.gap='6px';el.style.padding='10px';range.style.width='100%';range.style.minWidth='0';}
   const parts=el._roadSlider;parts.label.textContent=value.text||value.label||'Slider';input=parts.range;output=parts.readout;
  }
  input.min=settings.min;input.max=settings.max;input.step=settings.step;input.value=settings.value;input.setAttribute('aria-label',value.text||value.label||'Slider');
  if(output){output.textContent=String(input.value);input.oninput=()=>{output.textContent=String(input.value);const target=settings.target&&find(settings.target);if(target&&target!==input&&target.tagName==='INPUT'&&target.type==='range'){target.value=input.value;target.dispatchEvent(new Event('input',{bubbles:true}));}};}
 }
 function apply(ui){
  for(const [id,old] of Object.entries(current))if(!ui?.[id]){const el=find(id),saved=original.get(id);if(el&&saved){if(old.created)el.remove?.();else{el.setAttribute('style',saved.css);el.hidden=saved.hidden;delete el.dataset.roadMotion;delete el.dataset.roadEnter;}}}
  current=ui||{};
  for(const [id,value] of Object.entries(current)){
   let el=find(id);
   if(!el&&value.created){el=document.createElement(value.kind==='image'?'img':value.kind==='button'||value.kind==='tab'?'button':'div');el.dataset.rtaUi=id;el.dataset.roadAppearanceOnly='true';el.style.pointerEvents='auto';document.body.append(el);}
   if(!el)continue;
   if(!original.has(id))original.set(id,{css:el.getAttribute('style')||'',hidden:el.hidden,transform:getComputedStyle(el).transform});
   el.setAttribute('style',original.get(id).css);
   let styles={};
   if(value.style_source){const source=find(value.style_source);if(source){const c=getComputedStyle(source);for(const key of ['background','color','border','borderRadius','boxShadow','backdropFilter','fontFamily','fontSize','fontWeight','padding'])styles[key]=c[key];}}
   if(value.kind==='slider'&&(value.created||value.slider))slider(el,value);
   if(value.style&&value.style!=='original')Object.assign(styles,css[value.style]||{});
   if(value.anchor){const [vertical,horizontal]=value.anchor==='center'?['center','center']:value.anchor.split('-');Object.assign(styles,{position:'fixed',margin:'0',left:'auto',right:'auto',top:'auto',bottom:'auto',transform:'none'});if(horizontal==='left')styles.left='18px';else if(horizontal==='right')styles.right='18px';else{styles.left='50%';styles.transform='translateX(-50%)';}if(vertical==='top')styles.top='18px';else if(vertical==='bottom')styles.bottom='18px';else{styles.top='50%';styles.transform+=(styles.transform==='none'?'':' ')+'translateY(-50%)';}}
   Object.assign(styles,value.css||{});
   if(value.css?.left!==undefined||value.css?.top!==undefined){styles.position='fixed';const keepX=/-center$|^center$/.test(value.anchor||'')&&value.css.left===undefined,keepY=/^center/.test(value.anchor||'')&&value.css.top===undefined;styles.transform=[keepX?'translateX(-50%)':'',keepY?'translateY(-50%)':''].join(' ').trim()||'none';styles.margin='0';if(value.css.left!==undefined)styles.right='auto';if(value.css.top!==undefined)styles.bottom='auto';}
   for(const [key,v] of Object.entries(styles))el.style.setProperty(key.replace(/[A-Z]/g,c=>'-'+c.toLowerCase()),v,'important');
   if(value.replace_motion){el.getAnimations?.().forEach(a=>a.cancel());el.style.setProperty('animation','none','important');el.style.setProperty('transition','translate .18s ease,scale .14s ease,filter .18s ease','important');if(!styles.transform)el.style.setProperty('transform',original.get(id).transform||'none','important');}
   if(value.motion&&value.motion!=='none')el.dataset.roadMotion=value.motion;else delete el.dataset.roadMotion;
   if(value.enter&&value.enter!=='none')el.dataset.roadEnter=value.enter;else delete el.dataset.roadEnter;
   if(value.hidden!==undefined)el.hidden=!!value.hidden;
   // A layout display value is !important and would otherwise override the hidden attribute.
   if(value.hidden)el.style.setProperty('display','none','important');
   if(value.text!==undefined&&el.textContent!==value.text&&['button','tab','label','panel','header','footer'].includes(value.kind)&& (value.created||!el.children.length))el.textContent=value.text;
   if(value.image&&el.tagName==='IMG')el.src=value.image;
   applied.set(id,styles);
  }
 }
 const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('road-ui-live'):null;
 if(channel)channel.onmessage=e=>{if(e.data?.project===project&&!drag)apply(e.data.replace?e.data.ui:{...current,...e.data.ui});};
 let draftBusy=false,queuedDraft=null,lastPublish=0,lastDrafts='';
 async function sendDraft(value){queuedDraft=value;if(draftBusy)return;draftBusy=true;try{while(queuedDraft){const next=queuedDraft;queuedDraft=null;await fetch(base+'/api/html-projects/'+project+'/draft?token='+encodeURIComponent(conf.token),{method:'POST',headers:{'Content-Type':'text/plain'},body:JSON.stringify(next)});}}catch{}finally{draftBusy=false;}}
 function dragValue(){const r=drag.el.getBoundingClientRect(),previous=current[drag.id]||{},w=window.innerWidth,h=window.innerHeight;
  const horizontal=previous.anchor?.endsWith('-right')?'right':previous.anchor?.endsWith('-left')?'left':r.left>(w-r.width)/2?'right':'left';
  const vertical=previous.anchor?.startsWith('bottom-')?'bottom':previous.anchor?.startsWith('top-')?'top':r.top>(h-r.height)/2?'bottom':'top';
  const styles={...previous.css};for(const key of ['left','right','top','bottom'])delete styles[key];
  // Kept on screen: a gap below zero would hide the element outside the window.
  const keep=(n,span,size)=>Math.round(Math.min(Math.max(n,0),Math.max(0,span-size)));
  styles[horizontal]=keep(horizontal==='right'?w-r.right:r.left,w,r.width)+'px';styles[vertical]=keep(vertical==='bottom'?h-r.bottom:r.top,h,r.height)+'px';
  return {...previous,id:drag.id,anchor:vertical+'-'+horizontal,css:{...styles,width:Math.round(r.width)+'px',height:Math.round(r.height)+'px'}};
 }
 function publishDrag(value){channel?.postMessage({project,ui:{[value.id]:value}});sendDraft(value);}
 const overlay=document.createElement('div');overlay.dataset.roadInternal='';overlay.style.cssText='position:fixed;pointer-events:none;border:2px solid #62ccff;box-shadow:0 0 0 2px #07172899;z-index:2147483646;display:none';const handle=document.createElement('div');handle.style.cssText='position:absolute;right:-6px;bottom:-6px;width:13px;height:13px;background:#62ccff;pointer-events:auto;cursor:nwse-resize';overlay.append(handle);document.body.append(overlay);let selected=null,drag=null,pickMode=false;
 const frame=el=>{const r=el.getBoundingClientRect();Object.assign(overlay.style,{display:'block',left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'});};
 const live=el=>el?.closest?.('[data-rta-ui]');
 function pick(el){selected=el.dataset.rtaUi;frame(el);window.parent.postMessage({type:'road-ui-select',project,id:selected},new URL(base).origin);}

 document.addEventListener('pointerdown',e=>{const resizing=e.target===handle,el=resizing?find(selected):live(e.target);if(!el)return;if(pickMode&&!resizing){pick(el);if(!current[el.dataset.rtaUi]?.live){e.preventDefault();e.stopImmediatePropagation();return;}}if(!current[el.dataset.rtaUi]?.live)return;selected=el.dataset.rtaUi;const r=el.getBoundingClientRect();drag={id:selected,x:e.clientX,y:e.clientY,rect:r,resize:resizing,el,moved:false};frame(el);e.preventDefault();e.stopImmediatePropagation();},{capture:true});
 document.addEventListener('pointermove',e=>{if(!drag)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y,r=drag.rect;if(Math.hypot(dx,dy)<3&&!drag.moved)return;drag.moved=true;Object.assign(drag.el.style,{position:'fixed',margin:'0',transform:'none',right:'auto',bottom:'auto',left:(drag.resize?r.left:r.left+dx)+'px',top:(drag.resize?r.top:r.top+dy)+'px',width:(drag.resize?Math.max(20,r.width+dx):r.width)+'px',height:(drag.resize?Math.max(20,r.height+dy):r.height)+'px'});for(const key of ['position','margin','transform','right','bottom','left','top','width','height'])drag.el.style.setProperty(key,drag.el.style[key],'important');frame(drag.el);if(Date.now()-lastPublish>80){lastPublish=Date.now();publishDrag(dragValue());}e.preventDefault();e.stopImmediatePropagation();},{capture:true});
 document.addEventListener('pointerup',e=>{if(!drag)return;if(!drag.moved){drag=null;e.preventDefault();e.stopImmediatePropagation();return;}const value=dragValue();publishDrag(value);current[drag.id]=value;apply(current);frame(drag.el);drag=null;e.preventDefault();e.stopImmediatePropagation();},{capture:true});
 document.addEventListener('click',e=>{const el=live(e.target);if(el&&(pickMode||current[el.dataset.rtaUi]?.live)){e.preventDefault();e.stopImmediatePropagation();}},{capture:true});
 document.addEventListener('click',e=>{
  if(pickMode)return;let el=live(e.target);while(el&&!current[el.dataset.rtaUi]?.action)el=el.parentElement?.closest?.('[data-rta-ui]');
  const entry=el&&current[el.dataset.rtaUi];if(!entry?.action||entry.action.type==='none'||entry.live)return;
  e.preventDefault();e.stopImmediatePropagation();
  Promise.resolve().then(()=>runButtonAction(entry.action,window)).catch(error=>{
   let note=document.getElementById('roadActionStatus');if(!note){note=document.createElement('div');note.id='roadActionStatus';note.dataset.roadInternal='';note.setAttribute('role','status');note.style.cssText='position:fixed;bottom:100px;left:18px;max-width:420px;background:#30271a;color:#ffe3ab;padding:12px;border:1px solid #dcb66f;border-radius:8px;z-index:2147483645';document.body.append(note);}note.textContent=error.message;
  });
 },{capture:true});
 function scan(){
  if(!document.querySelectorAll)return;
  const elements=[],tags='header,footer,nav,aside,section,button,label,h1,h2,h3,h4,p,img,select,input,div,a,span,small,strong,em,b,i,li,summary,legend,output,dl,dt,dd';let added=false;
  for(const el of document.querySelectorAll(tags)){
   if(el.closest('#viewport,#loading,#floorHover,[data-road-internal],[data-road-slider-part]'))continue;
   if(!el.dataset.rtaUi){const parent=el.parentElement?.closest('[data-rta-ui]'),siblings=[...el.parentElement?.children||[]].filter(n=>n.tagName===el.tagName),suffix=el.tagName.toLowerCase()+'_'+siblings.indexOf(el);el.dataset.rtaUi=el.id||((parent?.dataset.rtaUi||'live')+':'+suffix).slice(0,120);added=true;}
   const id=el.dataset.rtaUi;if(!/^[A-Za-z_][A-Za-z0-9_.:-]{0,120}$/.test(id))continue;
   const tag=el.tagName.toLowerCase(),kind=tag==='input'&&el.type==='range'?'slider':tag==='nav'?'tab':tag==='button'?'button':tag==='img'?'image':['aside','section','div','dl'].includes(tag)?'panel':['header','footer'].includes(tag)?tag:'label',section=el.closest('nav')?'Tabs':el.closest('header')?'Header':el.closest('footer')?'Footer':el.closest('aside,section')?'Panels':'Other';
   const rect=el.getBoundingClientRect(),computed=getComputedStyle(el);elements.push({id,tag,kind,section,classes:typeof el.className==='string'?el.className:'',displayText:el.textContent?.trim().slice(0,200),layout:{parent:el.parentElement?.closest('[data-rta-ui]')?.dataset.rtaUi,rect:{x:rect.left,y:rect.top,width:rect.width,height:rect.height},display:computed.display,right:computed.right,left:computed.left},...(kind==='slider'?{slider:{min:Number(el.min||0),max:Number(el.max||100),step:Number(el.step||1),value:Number(el.value||0)}}:{}),label:(el.getAttribute('aria-label')||el.innerText||el.getAttribute('alt')||id).trim().slice(0,120)});
   if(elements.length>=2000)break;
  }
  if(added)apply(current);
  const message={type:'road-ui-inventory',project,elements,viewport:{width:window.innerWidth,height:window.innerHeight}};if(window.parent&&window.parent!==window)window.parent.postMessage(message,new URL(base).origin);if(window.opener)window.opener.postMessage(message,new URL(base).origin);
 }
 function message(e){if(e.origin!==new URL(base).origin||e.data?.project!==project)return;if(e.data.type==='road-ui-preview'){if(drag)return;apply(e.data.ui);overlay.style.display='none';}if(e.data.type==='road-ui-focus'){selected=e.data.id;const el=find(selected);if(el)frame(el);}if(e.data.type==='road-ui-inventory-request')scan();if(e.data.type==='road-ui-pick-mode'&&e.source===window.parent&&window.parent!==window){pickMode=!!e.data.enabled;}}
 addEventListener('message',message);
 addEventListener('keydown',e=>{if(e.key==='Escape'){overlay.style.display='none';selected=null;drag=null;}});
 let sceneEditController=null,sceneEditViewer=null,sceneEditVersion='',sceneDraft={objects:{},materials:{}};
 function sceneController(){if(!window.roadViewer)return null;if(sceneEditViewer!==window.roadViewer){sceneEditController?.dispose();sceneEditViewer=window.roadViewer;sceneEditController=createSceneEditState(sceneEditViewer);}return sceneEditController;}
 function scenePreview(edits){sceneDraft=edits;return sceneController()?.apply(edits);}
 const sceneChannel=typeof BroadcastChannel==='function'?new BroadcastChannel('road-scene-live'):null;
 if(sceneChannel)sceneChannel.onmessage=e=>{if(e.data?.project===project&&e.data.type==='road-scene-preview')Promise.resolve(scenePreview(e.data.edits)).catch(()=>{});};
 addEventListener('message',e=>{if(e.origin===new URL(base).origin&&e.data?.project===project&&e.data.type==='road-scene-preview')Promise.resolve(scenePreview(e.data.edits)).catch(()=>{});});
 addEventListener('road-viewer-ready',()=>{sceneController();Promise.resolve(scenePreview(sceneDraft)).catch(()=>{});});
 async function poll(){if(stopped||updating)return;updating=true;try{const url=base+'/api/html-projects/'+project+'/live?token='+encodeURIComponent(conf.token)+'&scene_since='+sceneRevision+'&ui_since='+uiRevision+'&edit_since='+encodeURIComponent(sceneEditVersion),r=await fetch(url,{cache:'no-store'});if(!r.ok)throw new Error('Live connection unavailable');const data=await r.json();if(data.ui){committed=settled(data.ui);if(!drag)apply(committed);uiRevision=data.ui_revision;lastDrafts='';}const drafts=JSON.stringify(data.drafts||{});if(!drag&&drafts!==lastDrafts){apply({...committed,...data.drafts});lastDrafts=drafts;}if(data.state){if(!window.roadViewer?.updateState)throw new Error('Viewer is still starting');sceneEditController?.dispose();sceneEditController=null;sceneEditViewer=null;if(data.textureLibraries)await window.roadViewer.prepareTextures?.(data.textureLibraries);await window.roadViewer.updateState(data.state);sceneRevision=data.scene_revision;document.getElementById('road-scene').textContent=JSON.stringify(data.state);apply(current);}if(data.scene_commit){const controller=sceneController();if(!controller)throw new Error('Viewer is still starting');await controller.commit(data.scene_commit.edits);sceneRevision=data.scene_commit.revision;sceneEditVersion='';}if(data.scene_preview){if(!sceneController())throw new Error('Viewer is still starting');await scenePreview(data.scene_preview.edits);sceneEditVersion=data.scene_preview.version;}document.dispatchEvent(new CustomEvent('road-project-synced',{detail:data.revision}));}catch(e){/* Keep the portable viewer usable while the local app is closed. */}finally{updating=false;}}
 let scanTimer=null;const scheduleScan=records=>{if(scanTimer||!records.some(r=>[...r.addedNodes].some(n=>n.nodeType===1&&!n.closest?.('#viewport,#loading,#floorHover,[data-road-internal],[data-road-slider-part]'))))return;scanTimer=setTimeout(()=>{scanTimer=null;scan();},150);};
 apply(current);scan();const observer=typeof MutationObserver==='function'?new MutationObserver(scheduleScan):null;observer?.observe(document.body,{subtree:true,childList:true});addEventListener('road-viewer-ready',scan);addEventListener('road-viewer-updated',scan);const timer=setInterval(poll,250);addEventListener('pagehide',e=>{if(!e.persisted){stopped=true;clearInterval(timer);if(scanTimer)clearTimeout(scanTimer);observer?.disconnect();}});window.roadProject={project,applyUI:apply,refresh:poll,previewScene:scenePreview,rememberSceneObject:id=>sceneController()?.rememberObject(id),commitScene:async(edits,revision)=>{const controller=sceneController();if(!controller)throw new Error('Viewer is still starting');await controller.commit(edits);sceneRevision=revision;sceneEditVersion='';sceneDraft={objects:{},materials:{}};}};
})();
