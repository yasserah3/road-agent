import {sceneRequest} from './imported-scene-api.js';

// File.slice keeps large models out of JS memory and avoids multipart temp files.
export async function uploadModel(file, onProgress = () => {}, request = sceneRequest) {
 const upload = await request('/api/model-uploads', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({name: file.name, size: file.size})});
 try {
  let offset = 0;
  while (offset < file.size) {
   const end = Math.min(file.size, offset + upload.chunk_bytes);
   let result;
   try {
    result = await request('/api/model-uploads/' + upload.id + '?offset=' + offset, {method: 'PUT', body: file.slice(offset, end)});
   } catch (error) {
    // A lost response may follow a successful write. Verify the offset before retrying.
    const received = await request('/api/model-uploads/' + upload.id);
    if (received.offset === end) result = received;
    else if (received.offset === offset) result = await request('/api/model-uploads/' + upload.id + '?offset=' + offset, {method: 'PUT', body: file.slice(offset, end)});
    else throw error;
   }
   offset = result.offset;
   onProgress(offset / file.size, offset, file.size);
  }
  return upload.id;
 } catch (error) {
  await request('/api/model-uploads/' + upload.id, {method: 'DELETE'}).catch(() => {});
  throw error;
 }
}

export async function discardUpload(id) {
 if (id) await fetch('/api/model-uploads/' + id, {method: 'DELETE'}).catch(() => {});
}

export async function importSceneFile(sceneId, file, fields, status = () => {}) {
 const id = await uploadModel(file, p => status('Uploading ' + file.name + ' · ' + Math.round(p * 100) + '%'));
 try {
  const body = new FormData();body.append('upload_id', id);
  for (const [key, value] of Object.entries(fields)) body.append(key, value);
  const base='/api/imported-scenes/'+sceneId+'/imports';
  let job=await sceneRequest(base+'/start',{method:'POST',body});
  while(job.state==='running'){
   status(job.message+' '+(job.elapsed_s||0)+' s elapsed.');
   await new Promise(resolve=>setTimeout(resolve,700));
   job=await sceneRequest(base+'/jobs/'+job.id);
  }
  if(job.state!=='ready')throw new Error(job.message);
  return job.result;
 } finally { await discardUpload(id); }
}
