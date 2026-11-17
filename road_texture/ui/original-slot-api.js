import {uploadModel,discardUpload} from './model-upload.js';

export async function originalSlotRequest(url,options,fetcher=globalThis.fetch){
 let response;
 try{response=await fetcher(url,options);}catch{throw new Error('Cannot reach Road Agent. Check that its server is running, then retry. Your selected maps have been kept.');}
 const text=await response.text();let data;try{data=JSON.parse(text);}catch{throw new Error('Material request failed (HTTP '+response.status+'). Check the server console for details.');}
 if(!response.ok)throw new Error(typeof data.detail==='string'?data.detail:'Material request failed (HTTP '+response.status+').');
 return data;
}

export async function saveOriginalSlot(url,payload,files,status=()=>{},dependencies={}){
 const upload=dependencies.upload||uploadModel,discard=dependencies.discard||discardUpload,request=dependencies.request||originalSlotRequest,ids=[];
 try{
  for(const [i,file] of files.entries()){
   if(file.size>256*1048576)throw new Error('Each source map can be up to 256 MB. Maps are resized to 4096 pixels for the scene.');
   ids.push(await upload(file,p=>status('Uploading map '+(i+1)+' / '+files.length+' · '+Math.round(p*100)+'%')));
  }
  const body=new FormData();body.append('payload',JSON.stringify(payload));body.append('upload_ids',JSON.stringify(ids));
  status('Maps uploaded. Saving material inputs…');return await request(url,{method:'POST',body});
 }catch(error){
  if(error instanceof TypeError&&/fetch|network/i.test(error.message))throw new Error('Cannot reach Road Agent while uploading maps. Check that its server is running, then retry. Your selected maps have been kept.');
  throw error;
 }finally{await Promise.all(ids.map(id=>discard(id).catch(()=>{})));}
}
