// Preserve encoded glTF images. Three's default image serialization can turn a
// small JPEG/WebP into a much larger PNG and needlessly process every pixel.
export async function retainEncodedTextures(parser) {
 // This is an optional export optimization. A missing glTF association must
 // never abort GLTFLoader.afterRoot(), otherwise geometry never reaches review.
 const urls=new Map();
 for(const [texture,association] of parser.associations||[]){
  if(!texture?.isTexture||texture.isCompressedTexture)continue;
  const textureIndex=association?.textures;
  if(!Number.isInteger(textureIndex)||textureIndex<0)continue;
  const definition=parser.json?.textures?.[textureIndex],index=definition?.source;
  if(!Number.isInteger(index)||index<0)continue;
  const image=parser.json?.images?.[index];if(!image)continue;
  try{
   if(!urls.has(index))urls.set(index,(async()=>{
    if(/^data:image\/(png|jpeg|webp);base64,/.test(image.uri||''))return image.uri;
    if(image.bufferView===undefined||!['image/png','image/jpeg','image/webp'].includes(image.mimeType))return null;
    const bytes=new Uint8Array(await parser.getDependency('bufferView',image.bufferView));let binary='';
    for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
    return 'data:'+image.mimeType+';base64,'+btoa(binary);
   })());
   const url=await urls.get(index);
   if(url&&texture.source)texture.source.rtaEncodedURL=url;
  }catch(error){
   // GLTFLoader already decoded the image. Keep its live texture and continue.
   console.warn('RTA: could not retain original glTF texture bytes; using decoded texture.',error);
  }
 }
}

const jpegPixelCache=new WeakMap();let jpegPixelCacheChars=0;
export function restoreExportTextureTransforms(root) {
 const seen=new Set();
 const restore=texture=>{
  if(!texture?.isTexture||seen.has(texture))return;
  seen.add(texture);
  const matrix=texture.userData?.rtaExportTextureMatrix;
  if(Array.isArray(matrix)&&matrix.length===9&&matrix.every(Number.isFinite)){
   texture.matrix.fromArray(matrix);
   texture.matrixAutoUpdate=false;
  }
 };
 for(const texture of [root?.background,root?.environment])restore(texture);
 root?.traverse(node=>{
  for(const material of [].concat(node.material||[]))
   for(const value of Object.values(material||{}))if(value?.isTexture)restore(value);
 });
 return root;
}

export function preserveExportTextures(THREE,root) {
 const textures=new Map(),materials=new Map(),canonicalImages=new Map(),serializedSources=new Map();
 let canonicalChars=0;const canonicalLimit=32*1048576;
 const portable=texture=>{
  if(textures.has(texture))return textures.get(texture);
  const url=texture.source?.rtaEncodedURL||texture.rtaPackedPNG||texture.image?.src;
  const embedded=typeof url==='string'&&/^data:image\/(png|jpeg|webp);base64,/.test(url);
  const customMatrix=texture.matrixAutoUpdate===false;
  if(!embedded&&!customMatrix)return texture;
  const copy=texture.clone();
  if(customMatrix)copy.userData={...copy.userData,rtaExportTextureMatrix:Array.from(texture.matrix.elements)};
  if(!embedded){textures.set(texture,copy);return copy;}
  copy.uuid=texture.uuid;
  copy.source=new THREE.TextureSource(texture.source.data);copy.source.uuid=texture.source.uuid;
  copy.source.toJSON=function(meta){
   if(serializedSources.has(texture.source)){const result=serializedSources.get(texture.source);if(meta?.images)meta.images[result.uuid]=result;return result;}
   let result={uuid:this.uuid,url};
   // A source JPEG can be larger than a PNG of the decoded pixels (e.g. flat
   // atlases or metadata-heavy files). Do not assume the original is smaller.
   if(url.startsWith('data:image/jpeg;')){
    let png;
    const remembered=jpegPixelCache.get(texture.source);
    if(remembered?.url===url&&remembered.version===texture.source.version)png=remembered.png;
    else{try{png=texture.source.toJSON().url;}catch{}if(typeof png==='string'&&jpegPixelCacheChars+png.length<=32*1048576){jpegPixelCache.set(texture.source,{url,version:texture.source.version,png});jpegPixelCacheChars+=png.length;}}
    if(typeof png==='string'&&png.startsWith('data:image/png;')){
     let group=canonicalImages.get(png);
     if(!group){
      group={result};
      if(png.length<=canonicalLimit){
       while(canonicalChars+png.length>canonicalLimit){const oldest=canonicalImages.keys().next().value;canonicalChars-=oldest.length;canonicalImages.delete(oldest);}
       canonicalImages.set(png,group);canonicalChars+=png.length;
      }
     }
     if(url.length<group.result.url.length)group.result.url=url;
     if(png.length<group.result.url.length)group.result.url=png;
     // Identical decoded images share one Source ID, including JPEGs whose
     // different encodings prevented the payload's exact-string deduplication.
     result=group.result;
    }
   }
   serializedSources.set(texture.source,result);
   if(meta?.images)meta.images[result.uuid]=result;return result;
  };
  textures.set(texture,copy);return copy;
 };
 const material=m=>{
  if(materials.has(m))return materials.get(m);
  const copy=m.clone();materials.set(m,copy);
  for(const key of Object.keys(copy))if(copy[key]?.isTexture&&!copy[key].isRenderTargetTexture)copy[key]=portable(copy[key]);
  return copy;
 };
 root.traverse(node=>{if(node.material)node.material=Array.isArray(node.material)?node.material.map(material):material(node.material);});
 return root;
}
