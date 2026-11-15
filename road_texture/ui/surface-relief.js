// Portable parallax for baked layout surfaces. Height lives in packed map blue.
export function applySurfaceRelief(THREE,material,map,depth){
 if(!map||!material.map||!(depth>0))return;
 material.onBeforeCompile=shader=>{
  shader.uniforms.layoutHeight={value:map};shader.uniforms.layoutDepth={value:depth};
  shader.fragmentShader='uniform sampler2D layoutHeight;uniform float layoutDepth;\n'+shader.fragmentShader;
  shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`vec2 layoutUv=vMapUv;vec3 lx=dFdx(-vViewPosition),ly=dFdy(-vViewPosition);vec2 ux=dFdx(vMapUv),uy=dFdy(vMapUv);vec3 lt=normalize(lx*uy.y-ly*ux.y),lb=normalize(ly*ux.x-lx*uy.x);vec3 lv=normalize(vViewPosition),ln=normalize(cross(lx,ly));float ld=max(abs(ux.x*uy.y-ux.y*uy.x),.0000001);vec2 physical=vec2(length(lx*uy.y-ly*ux.y),length(ly*ux.x-lx*uy.x))/ld;vec2 shift=vec2(dot(lv,lt),dot(lv,lb))*layoutDepth/(max(.2,abs(dot(lv,ln)))*max(physical,vec2(.001)));float layer=0.;for(int i=0;i<20;i++){if(layer>=1.-texture2D(layoutHeight,layoutUv).b)break;layoutUv-=shift/20.;layer+=.05;}\n`+THREE.ShaderChunk.map_fragment.replaceAll('vMapUv','layoutUv'));
  shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',THREE.ShaderChunk.normal_fragment_maps.replaceAll('vNormalMapUv','layoutUv'));
  shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',THREE.ShaderChunk.roughnessmap_fragment.replaceAll('vRoughnessMapUv','layoutUv'));
 };
 material.customProgramCacheKey=()=> 'layout-parallax-v2';material.needsUpdate=true;
}
