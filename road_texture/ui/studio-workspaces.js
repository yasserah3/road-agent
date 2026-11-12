// Each document owns its model/history/selection and camera; the save queue stays global.
const fields=['cur','sel','undo','redo','sent','editVersion','loadedLegacy','exportRevision','roomId','openingId','storeyVisibility','hideFloorSlabs','hiddenStoreys'];
export const studioCategory=model=>model?.preset==='foliage'?'foliage':model?.preset==='assets'?'assets':'building';
export function captureStudioState(state,view){const out={view};for(const key of fields)out[key]=state[key];return out;}
export function applyStudioState(state,snapshot){for(const key of fields)state[key]=snapshot[key];state.timer=null;state.saving=null;state.press=null;}
export function blankStudioState(view){return {cur:null,sel:-1,undo:[],redo:[],sent:null,editVersion:0,loadedLegacy:false,exportRevision:null,roomId:null,openingId:null,storeyVisibility:'all',hideFloorSlabs:false,hiddenStoreys:new Set(),view};}
export function createStudioWorkspaces({state,captureView,restoreView,flush,cancelEditing,render,categoryChanged,createDesign,readDesign,onEdit,storage=null,onError=()=>{}}){
 const books={building:{tabs:[],active:null,next:1},foliage:{tabs:[],active:null,next:1},assets:{tabs:[],active:null,next:1}};let category='building',serial=0,tail=Promise.resolve(),busy=false,ready=false,restored=false;
 const initialView=captureView();let active=null;
 function persist(){if(!ready)return;try{storage?.setItem('rta.studio.documents',JSON.stringify({category,books:Object.fromEntries(Object.entries(books).map(([key,b])=>[key,{active:b.active,next:b.next,tabs:b.tabs.map(t=>({key:t.key,number:t.number,id:t.snapshot?.cur?.revision>0?t.snapshot.cur.id:t.id||null,name:t.snapshot?.cur?.name||t.name,view:t.snapshot?.view||t.view}))}]))}));}catch{}}
 function stash(){if(!active)return;active.snapshot=captureStudioState(state(),captureView());active.id=active.snapshot.cur?.id||active.id;active.name=active.snapshot.cur?.name||active.name;persist();}
 const notify=()=>{categoryChanged(category);render();persist();};
 function makeTab(key=category){const number=books[key].next++;const tab={number,key:'document_'+(++serial),id:null,name:'Tab '+number,snapshot:blankStudioState(structuredClone(initialView))};books[key].tabs.push(tab);return tab;}
 async function loadTab(tab,key){if(!tab.snapshot){if(tab.id){const model=await readDesign(tab.id,key);tab.snapshot=blankStudioState(structuredClone(tab.view||initialView));tab.snapshot.cur=model;tab.snapshot.sel=model.storeys.length?model.storeys.length-1:-1;tab.id=model.id;}else tab.snapshot=blankStudioState(structuredClone(tab.view||initialView));}return tab;}
 const enqueue=run=>{const result=tail.then(async()=>{busy=true;try{return await run();}finally{busy=false;}});tail=result.catch(error=>onError(error.message));return result;};
 async function leave(){if(!await flush())return false;cancelEditing();stash();return true;}
 async function activate(key,tab){await loadTab(tab,key);category=key;active=tab;books[key].active=tab.key;applyStudioState(state(),tab.snapshot);restoreView(tab.snapshot.view);notify();return true;}
 function switchTo(key,tabKey=null){return enqueue(async()=>{if(state().exporting)return false;if(category===key&&active?.key===tabKey)return true;if(!await leave())return false;const book=books[key],tab=book.tabs.find(t=>t.key===(tabKey||book.active))||book.tabs[0]||makeTab(key);return activate(key,tab);});}
 function newTab(){return enqueue(async()=>{if(state().exporting||!await leave())return false;const tab=makeTab();tab.snapshot.cur=createDesign(category,tab.number);tab.id=tab.snapshot.cur.id;await activate(category,tab);onEdit();return tab;});}
 function openSaved(id){return enqueue(async()=>{if(!await leave())return false;let tab=books[category].tabs.find(t=>t.id===id||t.sourceId===id||t.snapshot?.cur?.id===id);if(!tab){const model=await readDesign(id,category);tab=books[category].tabs.length===1&&!books[category].tabs[0].snapshot?.cur?books[category].tabs[0]:makeTab();tab.sourceId=id;tab.snapshot.cur=model;tab.snapshot.sel=model.storeys.length?model.storeys.length-1:-1;tab.id=model.id;tab.name=model.name;}await activate(category,tab);if(state().cur?.revision===0)onEdit();return true;});}
 function closeTab(tabKey){return enqueue(async()=>{const book=books[category],tab=book.tabs.find(t=>t.key===tabKey);if(!tab)return false;if(!await leave())return false;book.tabs=book.tabs.filter(t=>t!==tab);if(active===tab)return activate(category,book.tabs[0]||makeTab());notify();return true;});}
 function sync(){if(!ready)return;if(!active){active=makeTab();books[category].active=active.key;}stash();}
 async function restore(){let saved;try{saved=JSON.parse(storage?.getItem('rta.studio.documents')||'null');}catch{}restored=!!saved?.books;if(saved?.books){for(const key of Object.keys(books)){const b=saved.books[key];if(b&&Array.isArray(b.tabs)){books[key].tabs=b.tabs.slice(0,1000).map((t,i)=>({number:t.number||i+1,key:'document_'+(++serial),id:t.id,name:t.name||'Tab',snapshot:null,view:t.view}));books[key].next=Math.max(b.next||1,...books[key].tabs.map(t=>t.number+1));const index=b.tabs.findIndex(t=>t.key===b.active);books[key].active=books[key].tabs[Math.max(0,index)]?.key;}}category=['building','foliage','assets'].includes(saved.category)?saved.category:'building';}ready=true;const tab=books[category].tabs.find(t=>t.key===books[category].active)||books[category].tabs[0]||makeTab();try{await activate(category,tab);}catch(error){onError(error.message);tab.id=null;tab.snapshot=blankStudioState(structuredClone(initialView));await activate(category,tab);}}
 return {switchTo,newTab,openSaved,closeTab,sync,restore,books,get hasSession(){return restored;},get category(){return category;},get active(){return active;},get busy(){return busy;}};
}

// Keep old mixed documents intact; opening one in another studio makes an independent source.
export function isolateStudioDesign(model,category,partCategory,newId){
 const copy=structuredClone(model),native=model.storeys.some(s=>s.walls.length||s.rooms.length||s.roof)||!!model.site;
 const foreign=model.storeys.some(s=>(s.workshop||[]).some(it=>partCategory(it)!==category))||(category!=='building'&&native);
 if(!foreign&&studioCategory(model)===category)return copy;
 copy.id=newId;copy.revision=0;copy.object=null;copy.preset=category==='building'?'modular':category;copy.name=(model.name+' · '+({building:'Buildings',foliage:'Foliage',assets:'Assets'}[category])).slice(0,80);delete copy.export_revision;
 if(category!=='building'){delete copy.site;delete copy.properties;}
 for(const s of copy.storeys){s.workshop=(s.workshop||[]).filter(it=>partCategory(it)===category);if(category!=='building'){s.walls=[];s.rooms=[];s.openings=[];delete s.features;delete s.stairs;delete s.roof;s.kind='floor';}}
 return copy;
}
