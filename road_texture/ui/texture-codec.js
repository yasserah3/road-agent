// Embedded verbatim in standalone/folder exports. No dependency on the app server.
export async function installTextureCodec(THREE,renderer,libraries){
 if(THREE.ObjectLoader.prototype.rtaTextureCodec)return THREE.ObjectLoader.prototype.rtaTextureCodec;
 if(!libraries.textureTranscoderJS||!libraries.textureTranscoderWASM)throw new Error('This compressed export is missing its offline texture decoder.');
 function transcodeWorker(){
  let module;
  self.onmessage=async({data})=>{try{
   if(data.init){module=BASIS({wasmBinary:data.wasm,print:()=>{},printErr:()=>{}}).then(m=>{m.initializeBasis();return m;});return;}
   const m=await module,file=new m.KTX2File(new Uint8Array(data.bytes));
   try{if(!file.isValid()||!file.startTranscoding())throw new Error('Invalid compressed texture.');const mipmaps=[];
    for(let level=0;level<file.getLevels();level++){const info=file.getImageLevelInfo(level,0,0),bytes=new Uint8Array(file.getImageTranscodedSizeInBytes(level,0,0,data.format));if(!file.transcodeImageWithFlags(bytes,level,0,0,data.format,0,-1,-1))throw new Error('Texture transcoding failed.');mipmaps.push({data:bytes,width:info.origWidth,height:info.origHeight});}
    postMessage({id:data.id,mipmaps,width:file.getWidth(),height:file.getHeight()},mipmaps.map(m=>m.data.buffer));
   }finally{file.close();file.delete();}
  }catch(error){postMessage({id:data.id,error:error.message});}};
 }
 const ext=name=>renderer.extensions.has(name);
 let target=ext('EXT_texture_compression_bptc')?{basis:6,format:THREE.RGBA_BPTC_Format}:ext('WEBGL_compressed_texture_astc')?{basis:10,format:THREE.RGBA_ASTC_4x4_Format}:ext('WEBGL_compressed_texture_etc')?{basis:1,format:THREE.RGBA_ETC2_EAC_Format}:ext('WEBGL_compressed_texture_s3tc')?{basis:3,format:THREE.RGBA_S3TC_DXT5_Format}:{basis:13,format:THREE.RGBAFormat,raw:true};
 const workerURL=URL.createObjectURL(new Blob([libraries.textureTranscoderJS,'\n('+transcodeWorker.toString()+')();'],{type:'text/javascript'}));
 const worker=new Worker(workerURL),jobs=new Map();let serial=0;const templates=new Map();
 const wasm=Uint8Array.from(atob(libraries.textureTranscoderWASM),c=>c.charCodeAt(0));worker.postMessage({init:true,wasm:wasm.buffer},[wasm.buffer]);
 worker.onmessage=({data})=>{const job=jobs.get(data.id);if(!job)return;jobs.delete(data.id);data.error?job.reject(new Error(data.error)):job.resolve(data);};
 worker.onerror=()=>{for(const job of jobs.values())job.reject(new Error('The texture decoder worker could not run.'));jobs.clear();};
 async function decode(url){if(templates.has(url))return templates.get(url);const task=(async()=>{const bytes=Uint8Array.from(atob(url.slice(url.indexOf(',')+1)),c=>c.charCodeAt(0)),id=++serial;
   const decoded=await new Promise((resolve,reject)=>{jobs.set(id,{resolve,reject});worker.postMessage({id,bytes:bytes.buffer,format:target.basis},[bytes.buffer]);});
   const texture=target.raw?new THREE.DataTexture(decoded.mipmaps[0].data,decoded.width,decoded.height,THREE.RGBAFormat):new THREE.CompressedTexture(decoded.mipmaps,decoded.width,decoded.height,target.format);
   if(target.raw)texture.mipmaps=decoded.mipmaps;texture.userData.rtaKTX2=true;texture.generateMipmaps=false;texture.minFilter=decoded.mipmaps.length>1?THREE.LinearMipmapLinearFilter:THREE.LinearFilter;texture.magFilter=THREE.LinearFilter;texture.needsUpdate=true;return texture;
  })();templates.set(url,task);try{return await task;}catch(error){templates.delete(url);throw error;}}
 const prototype=THREE.ObjectLoader.prototype,originalImages=prototype.parseImagesAsync,originalTextures=prototype.parseTextures;
 prototype.parseImagesAsync=async function(records){const compressed=(records||[]).filter(r=>typeof r.url==='string'&&r.url.startsWith('data:image/ktx2;base64,')),ordinary=(records||[]).filter(r=>!compressed.includes(r));const images=await originalImages.call(this,ordinary);
  for(const image of compressed){const template=await decode(image.url),texture=template.clone();texture.source=new THREE.TextureSource(template.image);texture.source.uuid=image.uuid;texture.source.rtaEncodedURL=image.url;texture.source.toJSON=function(meta){const record={uuid:image.uuid,url:image.url};if(meta?.images)meta.images[image.uuid]=record;return record;};images[image.uuid]=texture;}return images;
 };
 prototype.parseTextures=function(records,images){const compressed=(records||[]).filter(r=>images[r.image]?.isCompressedTexture||images[r.image]?.userData?.rtaKTX2),ordinary=(records||[]).filter(r=>!compressed.includes(r));const textures=originalTextures.call(this,ordinary,images);
  for(const record of compressed){const texture=images[record.image].clone();texture.uuid=record.uuid;for(const key of ['name','mapping','channel','rotation','anisotropy','premultiplyAlpha','unpackAlignment','colorSpace'])if(record[key]!==undefined)texture[key]=record[key];texture.flipY=false;for(const key of ['offset','repeat','center'])if(record[key])texture[key].fromArray(record[key]);if(record.wrap){texture.wrapS=record.wrap[0];texture.wrapT=record.wrap[1];}if(record.magFilter!==undefined)texture.magFilter=record.magFilter;if(record.minFilter!==undefined)texture.minFilter=record.minFilter;texture.userData={...record.userData,rtaKTX2:true};texture.needsUpdate=true;textures[record.uuid]=texture;}return textures;
 };
 const api={decode,target,dispose(){worker.terminate();URL.revokeObjectURL(workerURL);for(const job of jobs.values())job.reject(new Error('Texture decoder closed.'));jobs.clear();}};
 prototype.rtaTextureCodec=api;addEventListener('pagehide',event=>{if(!event.persisted)api.dispose();},{once:true});return api;
}
