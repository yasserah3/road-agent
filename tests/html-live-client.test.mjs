import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

test('linked client applies saved UI, receives scene/UI changes without navigation and submits drag/resize drafts',async()=>{
 const nodes=[],handlers={},documentHandlers={},calls=[],updates=[],selections=[];let interval,remoteDrafts={};
 const camel=k=>k.replace(/-([a-z])/g,(_,c)=>c.toUpperCase());
 class Element{
  constructor(tag='div'){this.tagName=tag.toUpperCase();this.dataset={};this.children=[];this.hidden=false;this.attrs={};this.style={setProperty(k,v){this[camel(k)]=v;}};nodes.push(this);}
  append(...els){this.children.push(...els);}
  querySelector(){return null;}
  closest(){return this.dataset.rtaUi?this:null;}
  getAttribute(k){return k==='style'?Object.entries(this.style).filter(([k,v])=>typeof v==='string').map(([k,v])=>k+':'+v).join(';'):this.attrs[k];}
  setAttribute(k,v){if(k==='style'){for(const key of Object.keys(this.style))if(typeof this.style[key]!=='function')delete this.style[key];for(const line of v.split(';')){const [key,...value]=line.split(':');if(value.length)this.style[camel(key.trim())]=value.join(':').trim();}}else this.attrs[k]=v;}
  getBoundingClientRect(){const width=parseFloat(this.style.width)||200,height=parseFloat(this.style.height)||60,left=parseFloat(this.style.left)||500,top=parseFloat(this.style.top)||300;return {left,top,width,height,right:left+width,bottom:top+height};}
 }
 const body=new Element('body'),source=new Element('nav');source.id='tabs';source.dataset.rtaUi='tabs';source.style.background='#123456';
 const conf={project:'abcdef123456',base:'http://127.0.0.1:8791',token:'test-token',scene_revision:1,ui_revision:1,ui:{new_tab:{id:'new_tab',created:true,kind:'tab',text:'Amenities',style:'glossy',style_source:'tabs',anchor:'bottom-right',live:true,css:{width:'240px',height:'70px'}}}};
 const config=new Element('script');config.id='road-project-data';config.textContent=JSON.stringify(conf);const data=new Element('script');data.id='road-scene';data.textContent='{}';
 const document={body,getElementById:id=>nodes.find(n=>n.id===id),querySelector:selector=>{const id=selector.match(/data-rta-ui="(.*?)"/)?.[1];return nodes.find(n=>n.dataset.rtaUi===id);},createElement:tag=>new Element(tag),addEventListener:(name,fn)=>{(documentHandlers[name]??=[]).push(fn);},dispatchEvent(){}};
 const window={parent:{postMessage:message=>selections.push(message)},innerWidth:1200,innerHeight:800,roadViewer:{updateState:async state=>updates.push(state)}};
 const context={document,window,CSS:{escape:s=>s},URL,CustomEvent:class{constructor(type,{detail}={}){this.type=type;this.detail=detail;}},getComputedStyle:el=>({...el.style,fontFamily:'system-ui',fontSize:'14px',fontWeight:'400',padding:'8px'}),addEventListener:(name,fn)=>{(handlers[name]??=[]).push(fn);},setInterval:fn=>{interval=fn;return 1;},clearInterval(){},fetch:async(url,options)=>{calls.push({url,options});return {ok:true,json:async()=>options?.method==='POST'?{ok:true}:{revision:2,scene_revision:2,ui_revision:2,drafts:remoteDrafts,state:{format:'road-agent-web',marker:'new scene'},ui:{...conf.ui,new_tab:{...conf.ui.new_tab,style:'gradient',css:{width:'260px',height:'70px'}}}}};}};
 vm.runInNewContext(await readFile(new URL('../road_texture/ui/html-live-client.js',import.meta.url),'utf8'),context);
 const tab=nodes.find(n=>n.dataset.rtaUi==='new_tab');assert.equal(tab.textContent,'Amenities');assert.equal(tab.style.width,'240px');assert.equal(tab.dataset.roadAppearanceOnly,'true');assert.match(tab.style.background,/gradient/);
 const event=(x,y,target=tab)=>({clientX:x,clientY:y,target,preventDefault(){},stopImmediatePropagation(){}}),fire=(name,e)=>{for(const fn of documentHandlers[name]||[])fn(e);};
 // A saved file on its own never enters drag editing, even when an older save stored live:true.
 fire('pointerdown',event(510,310));fire('pointermove',event(560,360));fire('pointerup',event(560,360));for(let i=0;i<5;i++)await Promise.resolve();
 assert.equal(calls.filter(c=>c.url.includes('/draft')).length,0,'saved UI must not be draggable');
 // An open Toolkit session supplies live editing through its drafts.
 remoteDrafts={new_tab:{...conf.ui.new_tab,style:'gradient',css:{width:'260px',height:'70px'},live:true}};
 await interval();assert.equal(updates.length,1);assert.equal(updates[0].marker,'new scene');assert.equal(tab.style.width,'260px');assert.match(calls[0].url,/scene_since=1/);
 fire('pointerdown',event(510,310));fire('pointermove',event(530,345));fire('pointerup',event(530,345));for(let i=0;i<5;i++)await Promise.resolve();const draft=JSON.parse(calls.find(c=>c.url.includes('/draft')).options.body);assert.equal(draft.css.right,'420px');assert.equal(draft.css.bottom,'395px');assert.equal(draft.css.left,undefined);assert.equal(draft.css.top,undefined);assert.equal(draft.css.width,'260px');assert.equal(draft.anchor,'bottom-right');
 // The same saved right/bottom gaps yield consistent edge distances at a wider viewport.
 const widerLeft=1920-parseFloat(draft.css.right)-parseFloat(draft.css.width);assert.equal(1920-widerLeft-260,420);
 const overlay=nodes.find(n=>n.tagName==='DIV'&&n.dataset.roadInternal!==undefined),handle=overlay.children[0];fire('pointerdown',event(780,400,handle));fire('pointermove',event(830,430,handle));fire('pointerup',event(830,430,handle));for(let i=0;i<10;i++)await Promise.resolve();const allDrafts=calls.filter(c=>c.url.includes('/draft'));assert.equal(JSON.parse(allDrafts.at(-1).options.body).css.width,'310px');assert.equal(JSON.parse(allDrafts.at(-1).options.body).css.height,'100px');
 remoteDrafts={new_tab:{...conf.ui.new_tab,css:{width:'333px',height:'90px'}}};await interval();assert.equal(tab.style.width,'333px');assert.match(calls.filter(c=>c.url.includes('/live?')).at(-1).url,/scene_since=2/);assert.equal(nodes.filter(n=>n.dataset.rtaUi==='new_tab').length,1);
 const beforePick=calls.filter(c=>c.url.includes('/draft')).length;
 for(const fn of handlers.message||[])fn({origin:conf.base,source:window.parent,data:{type:'road-ui-pick-mode',project:conf.project,enabled:true}});
 fire('pointerdown',event(510,310,source));fire('pointerup',event(510,310,source));
 assert.equal(selections.at(-1).type,'road-ui-select');assert.equal(selections.at(-1).id,'tabs');
 assert.equal(calls.filter(c=>c.url.includes('/draft')).length,beforePick,'selection alone must not change element geometry');

 const nativeSlider=new Element('input');nativeSlider.id='nativeSpeed';nativeSlider.dataset.rtaUi='nativeSpeed';nativeSlider.type='range';let inputEvents=0;nativeSlider.dispatchEvent=()=>inputEvents++;
 context.Event=class {constructor(type){this.type=type;}};
 window.roadProject.applyUI({customSlider:{id:'customSlider',created:true,kind:'slider',text:'Speed',slider:{min:0,max:50,step:0.5,value:12,target:'nativeSpeed'},css:{width:'260px',height:'90px'}}});
 const slider=nodes.find(n=>n.dataset.rtaUi==='customSlider'),parts=slider._roadSlider;
 assert.equal(parts.range.type,'range');assert.equal(parts.range.min,0);assert.equal(parts.range.max,50);assert.equal(parts.range.step,0.5);assert.equal(parts.label.textContent,'Speed');
 parts.range.value=15;parts.range.oninput();assert.equal(parts.readout.textContent,'15');assert.equal(nativeSlider.value,15);assert.equal(inputEvents,1);

 const actions=[];context.runButtonAction=async action=>actions.push(action);
 window.roadProject.applyUI({actionButton:{id:'actionButton',created:true,kind:'button',action:{type:'reset_view'},live:false}});
 const actionButton=nodes.find(n=>n.dataset.rtaUi==='actionButton');
 for(const fn of handlers.message||[])fn({origin:conf.base,source:window.parent,data:{type:'road-ui-pick-mode',project:conf.project,enabled:false}});
 fire('click',event(0,0,actionButton));for(let i=0;i<5;i++)await Promise.resolve();assert.equal(actions.length,1);assert.equal(actions[0].type,'reset_view');
 window.roadProject.applyUI({actionButton:{id:'actionButton',created:true,kind:'button',action:{type:'fullscreen'},live:false}});
 fire('click',event(0,0,actionButton));for(let i=0;i<5;i++)await Promise.resolve();assert.equal(actions.length,2);assert.equal(actions[1].type,'fullscreen');
 for(const fn of handlers.message||[])fn({origin:conf.base,source:window.parent,data:{type:'road-ui-pick-mode',project:conf.project,enabled:true}});
 fire('click',event(0,0,actionButton));for(let i=0;i<5;i++)await Promise.resolve();assert.equal(actions.length,2,'pick mode suppresses button actions');

 context.UI_THEMES={aurora:{background:'#173b47',color:'#eefffc'}};
 // Runtime reads the theme table once at startup; motion remains independently configurable.
 window.roadProject.applyUI({actionButton:{id:'actionButton',created:true,kind:'button',motion:'lift',replace_motion:true,action:{type:'reset_view'}}});
 assert.equal(actionButton.dataset.roadMotion,'lift');assert.equal(actionButton.style.animation,'none');
 assert.ok(nodes.some(n=>n.tagName==='STYLE'&&n.textContent.includes('prefers-reduced-motion')));
 window.roadProject.applyUI({actionButton:{id:'actionButton',created:true,kind:'button',motion:'none'}});assert.equal(actionButton.dataset.roadMotion,undefined);

});
