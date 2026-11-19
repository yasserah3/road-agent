import {packGeometry} from './mesh-pack.js';

// A small pool of workers: large meshes are packed side by side on the processor's cores.
// Each mesh is packed the same way whichever worker takes it, so the file is the same.
let serial=0;
const pool=[];
export const PACK_WORKERS=Math.max(1,Math.min(4,((globalThis.navigator?.hardwareConcurrency)||2)-1));
function unavailable(message) {const error=new Error(message);error.workerUnavailable=true;return error;}
function start() {
  const entry={worker:new Worker(new URL('./mesh-pack-worker.js',import.meta.url),{type:'module'}),jobs:new Map()};
  entry.worker.onmessage=({data})=>{const job=entry.jobs.get(data.id);if(!job)return;entry.jobs.delete(data.id);data.error?job.reject(new Error(data.error)):job.resolve(data.packed);};
  entry.worker.onerror=event=>{
    event.preventDefault();entry.worker.terminate();pool.splice(pool.indexOf(entry),1);
    for(const job of entry.jobs.values())job.reject(unavailable('The mesh compression worker could not run.'));
    entry.jobs.clear();
  };
  pool.push(entry);
  return entry;
}
function packer() {
  // the least busy worker; another one started while the pool is not full and all are busy
  const idle=pool.reduce((best,e)=>!best||e.jobs.size<best.jobs.size?e:best,null);
  if(idle&&(idle.jobs.size===0||pool.length>=PACK_WORKERS))return idle;
  return start();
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
    return await new Promise((resolve,reject)=>{target.jobs.set(id,{resolve,reject});try{target.worker.postMessage({id,geometry:data,worldScale,options});}catch(error){target.jobs.delete(id);reject(unavailable(error.message));}});
  } catch(error) {
    // Environments that prohibit module workers still produce the identical file.
    if(error.workerUnavailable||error.name==='SecurityError'||error.name==='ReferenceError')return packGeometry(geometry,worldScale,options);
    throw error;
  }
}
