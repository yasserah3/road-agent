// Portable parallax for baked layout surfaces (Layout preview and exported HTML viewers).
// Height is read from one channel of `map`: alpha (channel 3) for the single layout texture,
// whose RGB is the colour, or blue (channel 2) for older surfaces with a separate packed map.
// For the single texture the shading normal is derived from the same heights.
// Self-contained: its source text is embedded in exported viewers.
export function applySurfaceRelief(THREE,material,map,depth,channel=2){
 if(!map||!material.map||!(depth>0))return;
 const read=channel===3?'a':'b',normals=channel===3;
 material.onBeforeCompile=shader=>{
  shader.uniforms.layoutHeight={value:map};shader.uniforms.layoutDepth={value:depth};
  shader.fragmentShader='uniform sampler2D layoutHeight;uniform float layoutDepth;\nfloat layoutH(vec2 uv){return texture2D(layoutHeight,uv).'+read+';}\n'+shader.fragmentShader;
  // March down the view ray until it meets the height field, then halve the last step.
  shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
vec2 layoutUv=vMapUv;
vec3 lx=dFdx(-vViewPosition),ly=dFdy(-vViewPosition);vec2 ux=dFdx(vMapUv),uy=dFdy(vMapUv);
float ldet=ux.x*uy.y-ux.y*uy.x,lsgn=ldet<0.?-1.:1.;
vec3 lt=normalize(lx*uy.y-ly*ux.y)*lsgn,lb=normalize(ly*ux.x-lx*uy.x)*lsgn;
vec3 lv=normalize(vViewPosition),ln=normalize(cross(lx,ly));
vec2 physical=vec2(length(lx*uy.y-ly*ux.y),length(ly*ux.x-lx*uy.x))/max(abs(ldet),1e-7);
float lcos=max(.2,abs(dot(lv,ln)));
vec2 travel=vec2(dot(lv,lt),dot(lv,lb))*layoutDepth/(lcos*max(physical,vec2(.001)))*smoothstep(.08,.35,abs(dot(lv,ln)));
float lsteps=mix(64.,12.,lcos),ldl=1./lsteps,layer=0.,lh=layoutH(layoutUv);vec2 lprev=layoutUv;float lprevL=0.;
for(int i=0;i<64;i++){if(float(i)>=lsteps||layer>=1.-lh)break;lprev=layoutUv;lprevL=layer;layer+=ldl;layoutUv-=travel*ldl;lh=layoutH(layoutUv);}
vec2 la=lprev,lbUv=layoutUv;float lla=lprevL,llb=layer;
for(int k=0;k<5;k++){vec2 m=(la+lbUv)*.5;float lm=(lla+llb)*.5;if(lm>=1.-layoutH(m)){lbUv=m;llb=lm;}else{la=m;lla=lm;}}
layoutUv=lbUv;
`+THREE.ShaderChunk.map_fragment.replaceAll('vMapUv','layoutUv'));
  let normalChunk=THREE.ShaderChunk.normal_fragment_maps.replaceAll('vNormalMapUv','layoutUv');
  if(normals)normalChunk+=`
{vec2 ltex=1./vec2(textureSize(layoutHeight,0));
 vec2 lslope=vec2(layoutH(layoutUv+vec2(ltex.x,0.))-layoutH(layoutUv-vec2(ltex.x,0.)),layoutH(layoutUv+vec2(0.,ltex.y))-layoutH(layoutUv-vec2(0.,ltex.y)))/(2.*ltex)*layoutDepth/max(physical,vec2(.001));
 normal=normalize(normal-lslope.x*lt-lslope.y*lb);}
`;
  shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',normalChunk);
  shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',THREE.ShaderChunk.roughnessmap_fragment.replaceAll('vRoughnessMapUv','layoutUv'));
 };
 material.customProgramCacheKey=()=>'layout-parallax-v4-'+read;material.needsUpdate=true;
}
