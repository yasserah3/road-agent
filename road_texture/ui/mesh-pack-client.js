import {packGeometry} from './mesh-pack.js';

let worker=null,serial=0;
const jobs=new Map();
function unavailable(message) {const error=new Error(message);error.workerUnavailable=true;return error;}
function packer() {
  if(worker)return worker;
  worker=new Worker(new URL('./mesh-pack-worker.js',import.meta.url),{type:'module'});
  worker.onmessage=({data})=>{const job=jobs.get(data.id);if(!job)return;jobs.delete(data.id);data.error?job.reject(new Error(data.error)):job.resolve(data.packed);};
  worker.onerror=event=>{
    event.preventDefault();worker.terminate();worker=null;
    for(const job of jobs.values())job.reject(unavailable('The mesh compression worker could not run.'));
    jobs.clear();
  };
  return worker;
}
function attribute(a) {
  if(!a)return null;
  const result={array:a.array,itemSize:a.itemSize,count:a.count,normalized:a.normalized,
    isInterleavedBufferAttribute:!!a.isInterleavedBufferAttribute};
  if(a.isInterleavedBufferAttribute){delete result.array;result.offset=a.offset;result.data={array:a.data.array,stride:a.data.stride};}
  return result;
}

export async function packExportGeometry(geometry,worldScale,options) {
  if(typeof Worker==='undefined'||geometry.attributes.position.count<5000)return packGeometry(geometry,worldScale,options);
  // Structured clone copies each shared typed buffer once. Never transfer live editor buffers.
  const data={isBufferGeometry:true,attributes:Object.fromEntries(Object.entries(geometry.attributes).map(([name,a])=>[name,attribute(a)])),
    index:attribute(geometry.index),groups:geometry.groups,drawRange:geometry.drawRange,morphAttributes:{}};
  try {
    const target=packer(),id=++serial;
    return await new Promise((resolve,reject)=>{jobs.set(id,{resolve,reject});try{target.postMessage({id,geometry:data,worldScale,options});}catch(error){jobs.delete(id);reject(unavailable(error.message));}});
  } catch(error) {
    // Environments that prohibit module workers still produce the identical file.
    if(error.workerUnavailable||error.name==='SecurityError'||error.name==='ReferenceError')return packGeometry(geometry,worldScale,options);
    throw error;
  }
}
