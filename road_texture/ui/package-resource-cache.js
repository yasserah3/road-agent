// Embedded in the offline folder loader. Cache small decoded records, never GPU objects.
export async function packageResourceCache(doc,manifest,factory,env=globalThis){
 const cache=factory({env}),identity=(env.location?.origin||'')+(env.location?.pathname||''),key='folder-records-v1:'+manifest.cacheKey;
 let folder=null,records=Object.create(null),bytes=0,complete=false,hits=0,skipped=0;
 const excluded=new Set([manifest.initial,...Object.values(manifest.resources).filter(r=>r.kind==='images').map(r=>r.path)]);
 const button=doc.createElement('button');button.type='button';button.dataset.roadInternal='';button.textContent='Enable folder cache';button.title='Choose this export folder. Two bounded cache files are retained. Large images and GPU resources still load normally.';
 (doc.querySelector('footer')||doc.body).append(button);
 const label=message=>button.textContent=message;
 try{folder=await cache.restore(identity);if(folder&&manifest.cacheKey){const saved=await cache.read(folder,key);if(saved?.records){records=Object.assign(Object.create(null),saved.records);bytes=saved.bytes||0;label('Folder cache loaded');}}}catch{}
 async function save(){if(!folder||!manifest.cacheKey)return;label('Saving folder cache...');const result=await cache.write(folder,key,{records,bytes});label(result.saved?'Folder cache saved: '+Object.keys(records).length+' records ('+(bytes/1048576).toFixed(1)+' MB)':'Cache not saved: '+result.reason);}
 button.onclick=async()=>{button.disabled=true;try{const filename=env.location?.protocol==='file:'?decodeURIComponent(env.location.pathname.split('/').pop()):null;folder=await cache.choose(identity,filename);await save();}catch(e){if(e.name!=='AbortError')label(e.message);}finally{button.disabled=false;}};
 return {
  async read(path,load){if(Object.hasOwn(records,path)){hits++;return JSON.parse(records[path]);}const value=await load();if(!excluded.has(path)&&(manifest.sizes?.[path]||0)<1048576){const text=JSON.stringify(value),size=text.length*2;if(size<=1048576&&bytes+size<=32*1048576){records[path]=text;bytes+=size;}else skipped++;}else skipped++;return value;},
  async finish(){complete=true;if(folder)try{await save();}catch(e){label('Cache not saved: '+e.message);}else label('Enable folder cache ('+Object.keys(records).length+' records ready)');},
  stats:()=>({hits,records:Object.keys(records).length,bytes,skipped,complete})
 };
}
