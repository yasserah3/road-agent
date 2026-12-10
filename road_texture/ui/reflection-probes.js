// Self-contained for embedding in portable HTML. Helpers belong to the editor only.
export function createReflectionProbes(THREE,{scene,renderer}){
 let count=0;const maximum=4,records=[],maps=new Map(),materials=new Map(),pmrem=new THREE.PMREMGenerator(renderer);
 const uniforms={};
 for(let i=0;i<maximum;i++)for(const [name,value] of Object.entries({Map:null,Center:new THREE.Vector3(),Origin:new THREE.Vector3(),Radius:0,Strength:1,Width:1,Height:1,Mip:1,Rotation:0,Parallax:0}))uniforms['rp'+name+i]={value};
 let cube=THREE.ShaderChunk.cube_uv_reflection_fragment;
 const functions=[...cube.matchAll(/(?:float|vec[234])\s+(\w+)\s*\(/g)].map(m=>m[1]);
 for(const name of functions)cube=cube.replace(new RegExp('\\b'+name+'\\b','g'),'rp_'+name);
 cube=cube.replace(/\bcubeUV_(\w+)/g,'rp_cubeUV_$1').replace(/CUBEUV_TEXEL_WIDTH/g,'rpWidth').replace(/CUBEUV_TEXEL_HEIGHT/g,'rpHeight').replace(/CUBEUV_MAX_MIP/g,'rpMip');
 // Pass atlas dimensions independently; the main sky can use a different resolution.
 cube=cube.replace('rp_bilinearCubeUV( sampler2D envMap, vec3 direction, float mipInt )','rp_bilinearCubeUV( sampler2D envMap, vec3 direction, float mipInt, float rpWidth, float rpHeight, float rpMip )')
  .replace('rp_textureCubeUV( sampler2D envMap, vec3 sampleDir, float roughness )','rp_textureCubeUV( sampler2D envMap, vec3 sampleDir, float roughness, float rpWidth, float rpHeight, float rpMip )')
  .replace(/rp_bilinearCubeUV\( envMap, sampleDir, ([^)]+) \)/g,'rp_bilinearCubeUV( envMap, sampleDir, $1, rpWidth, rpHeight, rpMip )');
 // Only the probes in use are compiled in (RP_COUNT): every probe texture takes one of the 16
 // texture units a shader may use, and a material with many maps plus the sky, the shadow
 // cascades and the baked light would otherwise go past it, fail to link and vanish.
 const declarations=Array.from({length:maximum},(_,i)=>`#if RP_COUNT > ${i}\nuniform sampler2D rpMap${i};uniform vec3 rpCenter${i};uniform vec3 rpOrigin${i};uniform float rpRadius${i},rpStrength${i},rpWidth${i},rpHeight${i},rpMip${i},rpRotation${i},rpParallax${i};\n#endif`).join('\n');
 const samples=Array.from({length:maximum},(_,i)=>`\n#if RP_COUNT > ${i}\nif(rpRadius${i}>0.0){float w=1.0-smoothstep(rpRadius${i}*.5,rpRadius${i},distance(rpWorld,rpCenter${i}));vec3 s=direction;if(rpParallax${i}>.5){vec3 p=rpWorld-rpOrigin${i};float b=dot(p,direction),c=dot(p,p)-rpRadius${i}*rpRadius${i};s=normalize(p+(-b+sqrt(max(b*b-c,0.0)))*direction);}float a=rpRotation${i};vec3 d=vec3(cos(a)*s.x+sin(a)*s.z,s.y,-sin(a)*s.x+cos(a)*s.z);sum+=rp_textureCubeUV(rpMap${i},d,roughness,rpWidth${i},rpHeight${i},rpMip${i}).rgb*rpStrength${i}*w;weight+=w;}\n#endif\n`).join('\n');
 const fragment=`varying vec3 rpWorld;\n${declarations}\n${cube}\nvec3 rpRadiance(vec3 direction,float roughness,vec3 original){\n#ifdef ENVMAP_TYPE_CUBE_UV\nvec3 sum=vec3(0.0);float weight=0.0;\n${samples}\nreturn mix(original,sum/max(weight,.00001),min(weight,1.0));\n#else\nreturn original;\n#endif\n}`;
 function shader(material){if(materials.has(material)||!material.isMeshStandardMaterial)return;
  const previous=material.onBeforeCompile,key=material.customProgramCacheKey.bind(material);materials.set(material,{previous,key:material.customProgramCacheKey});material.rtaProbeHooks={previous,key:material.customProgramCacheKey};
  material.onBeforeCompile=function(s,...args){previous.call(this,s,...args);Object.assign(s.uniforms,uniforms);s.defines=s.defines||{};s.defines.RP_COUNT=count;
   s.vertexShader='varying vec3 rpWorld;\n'+s.vertexShader;
   s.vertexShader=s.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>\nvec4 rpPosition=vec4(transformed,1.0);\n#ifdef USE_BATCHING\nrpPosition=batchingMatrix*rpPosition;\n#endif\n#ifdef USE_INSTANCING\nrpPosition=instanceMatrix*rpPosition;\n#endif\nrpWorld=(modelMatrix*rpPosition).xyz;`);
   const physical=THREE.ShaderChunk.envmap_physical_pars_fragment.replace(/return envMapColor.rgb \* envMapIntensity;/g,(match,offset,text)=>text.slice(0,offset).lastIndexOf('vec3 retroVec')>text.slice(0,offset).lastIndexOf('vec3 reflectVec')?match:'return rpRadiance(reflectVec,roughness,envMapColor.rgb*envMapIntensity);');
   s.fragmentShader=s.fragmentShader.replace('#include <envmap_physical_pars_fragment>',fragment+'\n'+physical);
  };material.onBeforeCompile.rtaBatchSafe=previous===THREE.Material.prototype.onBeforeCompile||previous?.rtaBatchSafe===true;material.customProgramCacheKey=()=>key()+'|reflection-probes-v2-'+count;material.needsUpdate=true;
 }
 function refresh(){const live=new Set();if(records.some(p=>p.enabled!==false&&p.radius>0))scene.traverse(o=>{if(o.isMesh&&!o.userData.reflectionProbeHelper)for(const m of [].concat(o.material||[])){live.add(m);shader(m);}});for(const [m,old] of materials)if(!live.has(m)){m.onBeforeCompile=old.previous;m.customProgramCacheKey=old.key;m.needsUpdate=true;delete m.rtaProbeHooks;materials.delete(m);}}
 function set(probes,textures){
  if(probes.length>maximum)throw new Error('Use at most four reflection probes per scene.');
  for(const p of probes)if(!Array.isArray(p.position)||p.position.length!==3||![...p.position,p.radius,p.strength??1,p.rotation??0].every(Number.isFinite)||p.radius<.1)throw new Error('Invalid reflection probe position or radius.');
  records.splice(0,records.length,...probes.map(p=>({...p,position:[...p.position]})));
  for(let i=0;i<maximum;i++){
   const p=records[i],asset=p&&textures[p.sky];let entry=asset&&maps.get(asset);
   if(asset&&!entry){const bytes=Uint8Array.from(atob(asset.pixels),c=>c.charCodeAt(0)),t=new THREE.DataTexture(new globalThis[asset.array](bytes.buffer),asset.width,asset.height,THREE.RGBAFormat,asset.type);t.mapping=THREE.EquirectangularReflectionMapping;t.colorSpace=THREE.LinearSRGBColorSpace;t.needsUpdate=true;const target=pmrem.fromEquirectangular(t);t.dispose();entry={target};maps.set(asset,entry);}
   uniforms['rpRadius'+i].value=p&&p.enabled!==false&&entry?p.radius:0;
   if(!entry)uniforms['rpMap'+i].value=null;
   if(entry){const texture=entry.target.texture;uniforms['rpMap'+i].value=texture;uniforms['rpCenter'+i].value.fromArray(p.position);uniforms['rpStrength'+i].value=p.strength??1;uniforms['rpRotation'+i].value=(p.rotation||0)*Math.PI/180;uniforms['rpParallax'+i].value=p.source==='capture'?1:0;uniforms['rpOrigin'+i].value.fromArray(Array.isArray(p.captured_at)&&p.captured_at.length===3?p.captured_at:p.position);uniforms['rpWidth'+i].value=1/texture.image.width;uniforms['rpHeight'+i].value=1/texture.image.height;uniforms['rpMip'+i].value=Math.log2(texture.image.height)-2;}
  }
  for(const [asset,entry] of maps)if(!records.some(p=>textures[p.sky]===asset)){entry.target.dispose();maps.delete(asset);}
  // the shaders hold as many probe textures as the last probe in use: recompile when that changes
  let last=0;for(let i=0;i<maximum;i++)if(uniforms['rpRadius'+i].value>0)last=i+1;
  if(last!==count){count=last;for(const m of materials.keys())m.needsUpdate=true;}
  refresh();
 }
 function dispose(){for(const [m,old] of materials){m.onBeforeCompile=old.previous;m.customProgramCacheKey=old.key;m.needsUpdate=true;delete m.rtaProbeHooks;}materials.clear();for(const e of maps.values())e.target.dispose();maps.clear();pmrem.dispose();}
 // Position-only updates avoid traversing the scene or rebuilding HDRIs while dragging.
 function move(id,position){const i=records.findIndex(p=>p.id===id);if(i<0)return;records[i].position=[...position];uniforms['rpCenter'+i].value.fromArray(position);}
 function adjust(id,{radius,rotation}={}){const i=records.findIndex(p=>p.id===id);if(i<0)return;const p=records[i];if(Number.isFinite(radius)&&radius>=.1){p.radius=radius;if(p.enabled!==false&&uniforms['rpMap'+i].value)uniforms['rpRadius'+i].value=radius;}if(Number.isFinite(rotation)){p.rotation=rotation;uniforms['rpRotation'+i].value=rotation*Math.PI/180;}}
 // Captures render the scene without any probe's reflection (no feedback between probes).
 function suspend(on){for(let i=0;i<maximum;i++){const p=records[i];uniforms['rpRadius'+i].value=!on&&p&&p.enabled!==false&&uniforms['rpMap'+i].value?p.radius:0;}}
 return {set,move,adjust,refresh,dispose,suspend,maximum};
}
