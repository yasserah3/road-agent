import {protectedExportImageIds, lightMapImageIds} from './export-detail.js';
// quality 'high' (default): colour textures as UASTC too, near the original; 'small': colour
// textures as ETC1S, the smallest files but blocky on smooth surfaces (4x4 blocks of few colours).
export const LIGHT_MAP_MODE='etc1s';
export function textureCompressionPlan(state,{quality='high',maxSize=1024}={}){
 const scenes=[state.scene];for(const entry of Object.values(state.floorCatalog||{}))for(const floor of entry.floors||[])if(floor.scene)scenes.push(floor.scene);
 const usage=new Map(),images=new Map(),protectedIds=new Set(scenes.flatMap(scene=>[...protectedExportImageIds(scene)]));const lightMapIds=new Set(scenes.flatMap(scene=>[...lightMapImageIds(scene)]));
 for(const scene of scenes){const textures=new Map((scene.textures||[]).map(t=>[t.uuid,t]));
  for(const image of scene.images||[]){const floor=typeof image.url==='string'&&image.url.startsWith('floor-image:')?image.url.slice(12):null,url=floor?state.floorImages?.[floor]:image.url;if(typeof url!=='string')continue;if(!images.has(url))images.set(url,{url,targets:[],mode:'etc1s',colour:true,normal:false,orientations:new Set(),protected:false});images.get(url).targets.push({image,scene,floor});if(protectedIds.has(image.uuid))images.get(url).preserveDetail=true;if(lightMapIds.has(image.uuid))images.get(url).lightMap=true;}
  for(const m of scene.materials||[])for(const [slot,id] of Object.entries(m)){const texture=textures.get(id);if(!texture)continue;const image=(scene.images||[]).find(i=>i.uuid===texture.image);const floor=typeof image?.url==='string'&&image.url.startsWith('floor-image:')?image.url.slice(12):null,url=floor?state.floorImages?.[floor]:image?.url,entry=images.get(url);if(!entry)continue;entry.orientations.add(texture.flipY!==false);// Phone light maps are explicitly converted to sRGB when the bake canvas is made (phone-bake.js).
   // Keep that transfer function during KTX2 encoding; treating them as linear makes baked light look wrong.
   const colourSlot=slot==='map'||slot==='emissiveMap'||slot==='specularColorMap'||slot==='lightMap';
   if(!colourSlot){entry.mode='uastc';entry.colour=false;}if(slot==='normalMap')entry.normal=true;
   // Height in alpha and numerical height/displacement data must remain exact.
   if(texture.premultiplyAlpha||slot==='displacementMap'||slot==='bumpMap'||(slot==='map'&&m.userData?.surface_relief?.channel===3))entry.protected=true;
   if(!usage.has(entry))usage.set(entry,new Set());usage.get(entry).add(texture);
  }
 }
 // high quality: colour textures UASTC with light rate-distortion tuning (rdo 0.5: about half the
 // size of plain UASTC on photos, still visually identical, at least 47 dB); data maps exact
 // baked light maps: smooth light, drawn without mipmaps, at their own size (LIGHT_MAP_MODE)
 return [...images.values()].map(entry=>entry.lightMap?{...entry,mode:LIGHT_MAP_MODE,srgb:true,rdo:0,maxSize:8192,mips:false,textures:[...(usage.get(entry)||[])],flipY:[...entry.orientations][0]||false,bytes:Math.floor((entry.url.length-entry.url.indexOf(',')-1)*3/4),eligible:!entry.protected&&entry.orientations.size===1&&/^data:image\/(png|jpeg|webp);base64,/.test(entry.url)}:({...entry,mode:quality==='small'?entry.mode:'uastc',srgb:entry.colour,rdo:quality==='small'||!entry.colour?0:.5,maxSize:entry.preserveDetail?Math.max(2048,maxSize):undefined,textures:[...(usage.get(entry)||[])],flipY:[...entry.orientations][0]||false,bytes:Math.floor((entry.url.length-entry.url.indexOf(',')-1)*3/4),eligible:!entry.protected&&entry.orientations.size===1&&/^data:image\/(png|jpeg|webp);base64,/.test(entry.url)})).sort((a,b)=>b.bytes-a.bytes);
}
