export function textureCompressionPlan(state){
 const scenes=[state.scene];for(const entry of Object.values(state.floorCatalog||{}))for(const floor of entry.floors||[])if(floor.scene)scenes.push(floor.scene);
 const usage=new Map(),images=new Map();
 for(const scene of scenes){const textures=new Map((scene.textures||[]).map(t=>[t.uuid,t]));
  for(const image of scene.images||[]){const floor=typeof image.url==='string'&&image.url.startsWith('floor-image:')?image.url.slice(12):null,url=floor?state.floorImages?.[floor]:image.url;if(typeof url!=='string')continue;if(!images.has(url))images.set(url,{url,targets:[],mode:'etc1s',normal:false,orientations:new Set(),protected:false});images.get(url).targets.push({image,scene,floor});}
  for(const m of scene.materials||[])for(const [slot,id] of Object.entries(m)){const texture=textures.get(id);if(!texture)continue;const image=(scene.images||[]).find(i=>i.uuid===texture.image);const floor=typeof image?.url==='string'&&image.url.startsWith('floor-image:')?image.url.slice(12):null,url=floor?state.floorImages?.[floor]:image?.url,entry=images.get(url);if(!entry)continue;entry.orientations.add(texture.flipY!==false);if(slot!=='map'&&slot!=='emissiveMap'&&slot!=='specularColorMap')entry.mode='uastc';if(slot==='normalMap')entry.normal=true;
   // Height in alpha and numerical height/displacement data must remain exact.
   if(texture.premultiplyAlpha||slot==='displacementMap'||slot==='bumpMap'||(slot==='map'&&m.userData?.surface_relief?.channel===3))entry.protected=true;
   if(!usage.has(entry))usage.set(entry,new Set());usage.get(entry).add(texture);
  }
 }
 return [...images.values()].map(entry=>({...entry,textures:[...(usage.get(entry)||[])],flipY:[...entry.orientations][0]||false,bytes:Math.floor((entry.url.length-entry.url.indexOf(',')-1)*3/4),eligible:!entry.protected&&entry.orientations.size===1&&/^data:image\/(png|jpeg|webp);base64,/.test(entry.url)})).sort((a,b)=>b.bytes-a.bytes);
}
