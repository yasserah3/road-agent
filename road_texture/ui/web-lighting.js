// Shared packaging helper and standalone viewer lighting. No editor dependencies.
export function captureBakedLight(THREE, renderer, bake, vertex, fragment) {
  if (!bake) return null;
  const read = target => {
    if(target.exported)return structuredClone(target.exported);
    const Type = target.texture.type === THREE.HalfFloatType ? Uint16Array : Float32Array;
    const pixels = new Type(target.width * target.height * 4);
    renderer.readRenderTargetPixels(target, 0, 0, target.width, target.height, pixels);
    const bytes = new Uint8Array(pixels.buffer); let binary = '';
    for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return {width: target.width, height: target.height, type: target.texture.type, array: Type.name, pixels: btoa(binary)};
  };
  const walls = bake.walls;
  return {time: bake.time, vertex, fragment, map: read(bake.map), matrix: bake.matrix.toArray(), tol: [...bake.tol, bake.base, 0],
    walls: walls ? {map: read(walls.map), pos: walls.pos.toArray(), mats: walls.mats.map(m => m.toArray()), rects: walls.rects.map(r => r.toArray())} : null};
}

export function restoreBakedLight(THREE,bake){
 if(!bake)return null;
 const target=map=>{const bytes=Uint8Array.from(atob(map.pixels),c=>c.charCodeAt(0)),texture=new THREE.DataTexture(new globalThis[map.array](bytes.buffer),map.width,map.height,THREE.RGBAFormat,map.type);texture.minFilter=texture.magFilter=THREE.NearestFilter;texture.generateMipmaps=false;texture.needsUpdate=true;return {texture,width:map.width,height:map.height,exported:structuredClone(map),dispose:()=>texture.dispose()};};
 return {time:bake.time,map:target(bake.map),matrix:new THREE.Matrix4().fromArray(bake.matrix),tol:bake.tol.slice(0,2),base:bake.tol[2],walls:bake.walls?{map:target(bake.walls.map),pos:new THREE.Vector3().fromArray(bake.walls.pos),mats:bake.walls.mats.map(a=>new THREE.Matrix4().fromArray(a)),rects:bake.walls.rects.map(a=>new THREE.Vector4().fromArray(a)),mode:bake.walls.mats.length>1?'around':'view'}:null};
}

// One running calculation and one replaceable pending request. The embedded viewer
// must never fall back to doing atmospheric scattering on its rendering thread.
export function skyWorkerSource(source){
  // A downloaded file has an opaque origin. Importing a second Blob module from
  // a module worker can fail there, even though it succeeds on localhost.
  // Keep the sky implementation and message handler in one classic worker Blob.
  const script=String(source).replace(/^\s*export\s+(?=(?:async\s+)?(?:function|class|const|let|var)\b)/gm,'');
  if(/^\s*(?:import\s|export\s)/m.test(script))throw new Error('The embedded sky library is not self-contained. The current sky has been kept.');
  return `'use strict';\n${script}\n\nself.onmessage=e=>{const {id,...args}=e.data;try{const maps=buildSkyMaps(args);self.postMessage({id,maps},[maps.plain.buffer,maps.disc.buffer]);}catch(error){self.postMessage({id,error:error.message});}};`;
}

export function createSkyScheduler({source,moduleURL,WorkerClass=globalThis.Worker,timeoutMs=30000}) {
  let worker=null,workerURL=null,active=null,pending=null,serial=0,timeout=null,closed=false;
  const cache=new Map();
  const settle=(job,value,error)=>job?.waiters.forEach(w=>error?w.reject(error):w.resolve(value));
  const fail=error=>{clearTimeout(timeout);worker?.terminate();worker=null;settle(active,null,error);settle(pending,null,error);active=pending=null;};
  const start=job=>{
    try{
      if(!worker){
        if(!WorkerClass)throw new Error('This browser cannot generate a sky in the background. The current sky has been kept.');
        if(!workerURL){
          workerURL=moduleURL(skyWorkerSource(source));
        }
        worker=new WorkerClass(workerURL,{type:'classic'});const current=worker;
        worker.onerror=event=>{event.preventDefault?.();if(worker===current)fail(new Error('Sky generation could not start in this browser. The current sky has been kept.'));};
        worker.onmessage=({data})=>{
          if(!active||data.id!==active.id)return;
          clearTimeout(timeout);const job=active;active=null;
          if(data.error)settle(job,null,new Error(data.error));
          else{cache.set(job.key,data.maps);while(cache.size>8)cache.delete(cache.keys().next().value);settle(job,data.maps);}
          const next=pending;pending=null;if(next)start(next);
        };
      }
      active=job;timeout=setTimeout(()=>fail(new Error('Sky generation timed out. The current sky has been kept.')),timeoutMs);
      worker.postMessage({id:job.id,...job.args});
    }catch(error){fail(error);settle(job,null,error);}
  };
  return {
    request(args){
      if(closed)return Promise.reject(new Error('Sky generation is closed.'));
      const key=JSON.stringify(args);
      if(cache.has(key)){settle(pending,null);pending=null;const value=cache.get(key);cache.delete(key);cache.set(key,value);return Promise.resolve(value);}
      return new Promise((resolve,reject)=>{
        const waiter={resolve,reject};
        if(active?.key===key){settle(pending,null);pending=null;active.waiters.push(waiter);return;}
        if(pending?.key===key){pending.waiters.push(waiter);return;}
        const job={id:++serial,key,args,waiters:[waiter]};
        if(active){settle(pending,null);pending=job;}else start(job);
      });
    },
    dispose(){closed=true;settle(active,null);settle(pending,null);active=pending=null;clearTimeout(timeout);worker?.terminate();worker=null;cache.clear();}
  };
}

// Keep depth precision local to the view; an exported city-sized shadow camera
// otherwise produces diagonal self-shadow bands on nearby thin facade panels.
// Shadow acne: a surface shadowing itself in bands, rings and triangle fans. Flat ground layers
// (roads, plazas, pavements, terrain) receive shadows but do not cast them, so they cannot shadow
// themselves; the offsets follow the shadow map's texel for everything else.
export function isFlatGround(THREE,mesh){
 if(!mesh.isMesh||!mesh.geometry)return false;
 const box=new THREE.Box3().setFromObject(mesh),size=box.getSize(new THREE.Vector3()),wide=Math.max(size.x,size.z);
 return wide>=2&&size.y<=Math.max(.35,wide*.01);
}
// Flat ground (roads, pavements, the site) casts no shadow on itself. Only flat meshes at the
// ground's level count: no higher than GROUND_BAND above the widest flat surface (the site).
// A flat roof, deck or bridge higher up keeps its shadow, so an open building shell (walls and
// a roof plane) still shades the ground under it
const GROUND_BAND=1.5;
export function flatGroundCastsNoShadow(THREE,root){
 let count=0;root.updateWorldMatrix(true,true);
 const fresh=[],known=[];
 root.traverse(n=>{
  if(n.userData?.flatGroundNoShadow){known.push(new THREE.Box3().setFromObject(n));return;}
  if(!n.isMesh||!n.castShadow||n.userData.groundChecked||n.isInstancedMesh||n.isSkinnedMesh)return;
  n.userData.groundChecked=true;if(isFlatGround(THREE,n))fresh.push([n,new THREE.Box3().setFromObject(n)]);
 });
 if(!fresh.length)return 0;
 let wide=-1,level=-Infinity;
 for(const b of [...known,...fresh.map(f=>f[1])]){const a=(b.max.x-b.min.x)*(b.max.z-b.min.z);if(a>wide){wide=a;level=b.max.y;}}
 for(const [n,b] of fresh){if(b.max.y<=level+GROUND_BAND){n.castShadow=false;n.userData.flatGroundNoShadow=true;count++;}}
 return count;
}
export function shadowBias(texel,depthRange,scale=1){
 const s=Math.max(.25,Math.min(1,Number(scale)||1));
 return {normalBias:Math.min(1.5,Math.max(.02*s,texel*1.5*s)),bias:-Math.max(.002*Math.max(.4,s),texel*.6*Math.max(.5,s))/Math.max(1e-6,depthRange)};
}

// Cascaded sun shadows. The scene's sun keeps lighting the scene; CASCADES extra directional
// lights (zero brightness) each render a shadow map for one slice of the view: sharp near the
// camera, wider further away, out to the farthest visible object. Every shadow-receiving
// material reads the sun's shadow from the slice the pixel is in (with a short blend at the
// edges). A material that is not patched simply shows the sun without a shadow.
const CASCADES=3;
export function cascadeSplits(near,far,count=CASCADES,lambda=.95){
 const out=[];for(let i=1;i<=count;i++){const f=i/count;out.push(lambda*near*Math.pow(far/near,f)+(1-lambda)*(near+(far-near)*f));}
 out[count-1]=far;return out;
}
export function cascadeChunk(THREE,count=CASCADES){return cascadeTransform(THREE.ShaderChunk.lights_fragment_begin,count);}
// Which faces cast the sun's shadow (setSunShadowSides): a one-sided material its sun-facing faces (a
// one-sided roof plane over an open shell shades the ground), a two-sided material both sides, so a
// shell without wall thickness (a jar or cup drawn from both sides) lets no light through its far
// wall. A two-sided surface lit from behind would then shadow itself, as its offset along the normal
// points away from the sun: in the vertex step its offset is turned toward the sun (sunCascadeToward).
const SHADOW_OFFSET_LINE='shadowWorldPosition = worldPosition + vec4( shadowWorldNormal * directionalLightShadows[ i ].shadowNormalBias, 0 );';
export function towardSunOffset(vertexShader,chunk,count=CASCADES){
 if(!chunk.includes(SHADOW_OFFSET_LINE))return null;
 const both=`#ifdef DOUBLE_SIDED
			shadowWorldPosition = worldPosition + vec4( shadowWorldNormal * ( directionalLightShadows[ i ].shadowNormalBias * ( ( UNROLLED_LOOP_INDEX < ${count} && dot( shadowWorldNormal, sunCascadeToward ) < 0.0 ) ? - 1.0 : 1.0 ) ), 0 );
			#else
			${SHADOW_OFFSET_LINE}
			#endif`;
 const v=vertexShader.includes('#include <shadowmap_vertex>')?vertexShader.replace('#include <shadowmap_vertex>',chunk.replace(SHADOW_OFFSET_LINE,both))
  :vertexShader.includes(SHADOW_OFFSET_LINE)?vertexShader.replace(SHADOW_OFFSET_LINE,both):null;
 if(!v||!v.includes('#include <common>'))return null;
 return v.replace('#include <common>','#include <common>\nuniform vec3 sunCascadeToward;');
}
export function sunShadowSide(THREE,material){return material.side===THREE.DoubleSide?THREE.DoubleSide:THREE.FrontSide;}
export function setSunShadowSides(THREE,root){root.traverse(n=>{if(n.isMesh)for(const m of [].concat(n.material||[])){if(!m)continue;const s=sunShadowSide(THREE,m);if(m.shadowSide!==s)m.shadowSide=s;}});}
// The cascade selection added to the lighting step: to three's chunk, or to a shader where another
// hook (the 3D tab's road relief) has already expanded that chunk. Null when the markers are missing.
export function cascadeTransform(chunk,count=CASCADES){
 const loopStart='#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )';
 const info='getDirectionalLightInfo( directionalLight, directLight );';
 const own='#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )';
 if(!chunk.includes(loopStart)||!chunk.includes(info)||!chunk.includes(own))return null;
 const pick=`
#if defined( SUN_CASCADES ) && defined( USE_SHADOWMAP ) && ( NUM_DIR_LIGHT_SHADOWS >= ${count} )
float sunCascadeShadow = 1.0;
{
	float sunDepth = vViewPosition.z, sunPrevFar = 0.0, sunBlend = -1.0, sunHere;
	DirectionalLightShadow sunCascade;
	#pragma unroll_loop_start
	for ( int i = 0; i < ${count}; i ++ ) {
		if ( sunBlend < 0.0 && sunDepth <= sunCascadeFar[ i ] ) {
			sunCascade = directionalLightShadows[ i ];
			sunCascadeShadow = getShadow( directionalShadowMap[ i ], sunCascade.shadowMapSize, sunCascade.shadowIntensity, sunCascade.shadowBias, sunCascade.shadowRadius, vDirectionalShadowCoord[ i ] );
			float sunEdge = sunCascadeFar[ i ] - ( sunCascadeFar[ i ] - sunPrevFar ) * 0.12;
			sunBlend = ( UNROLLED_LOOP_INDEX < ${count - 1} ) ? clamp( ( sunDepth - sunEdge ) / max( sunCascadeFar[ i ] - sunEdge, 1e-3 ), 0.0, 1.0 ) : 0.0;
		} else if ( sunBlend > 0.0 ) {
			sunCascade = directionalLightShadows[ i ];
			sunHere = getShadow( directionalShadowMap[ i ], sunCascade.shadowMapSize, sunCascade.shadowIntensity, sunCascade.shadowBias, sunCascade.shadowRadius, vDirectionalShadowCoord[ i ] );
			sunCascadeShadow = mix( sunCascadeShadow, sunHere, sunBlend );
			sunBlend = 0.0;
		}
		sunPrevFar = sunCascadeFar[ i ];
	}
	#pragma unroll_loop_end
}
#endif
`;
 return chunk.replace(loopStart,pick+loopStart)
  .replace(info,info+`
		#if defined( SUN_CASCADES ) && defined( USE_SHADOWMAP ) && ( NUM_DIR_LIGHT_SHADOWS >= ${count} ) && ( UNROLLED_LOOP_INDEX >= ${count} )
		if ( dot( directionalLight.direction, directionalLights[ 0 ].direction ) > 0.9999 ) directLight.color *= receiveShadow ? sunCascadeShadow : 1.0;
		#endif`)
  .replace(own,own.replace('< NUM_DIR_LIGHT_SHADOWS )','< NUM_DIR_LIGHT_SHADOWS ) && !defined( SUN_CASCADES )'));
}
export function createSunCascades(THREE,{scene,camera,sun,renderer,count=CASCADES,mapSize=0,shadowRadius=1}){
 const chunk=cascadeChunk(THREE,count);if(!chunk)return null;
 const big=(renderer.capabilities?.maxTextureSize||2048)>=8192,maxSize=renderer.capabilities?.maxTextureSize||4096;
 const sizes=Array.from({length:count},(_,i)=>Math.min(maxSize,mapSize||(i===count-1&&big?4096:2048)));
 const group=new THREE.Group();group.name='Sun shadow cascades';scene.add(group);
 const lights=sizes.map(size=>{const l=new THREE.DirectionalLight(0xffffff,0);l.castShadow=true;l.shadow.mapSize.set(size,size);l.shadow.radius=Math.max(0,Number(shadowRadius)||0);l.shadow.autoUpdate=false;group.add(l,l.target);return l;});
 const far=new Float32Array(count),uniform={value:far},toward={value:new THREE.Vector3(0,1,0)},patched=new WeakSet();
 const offsetChunk=THREE.ShaderChunk.shadowmap_vertex;
 const bounds=new THREE.Box3(),casters=new THREE.Box3(),reach=new THREE.Box3(),corner=new THREE.Vector3(),f=new THREE.Vector3(),r=new THREE.Vector3(),u=new THREE.Vector3(),up=new THREE.Vector3(0,1,0);
 const last=lights.map(()=>''),wait=lights.map(()=>0),fits=lights.map(()=>null);let lastSun='',biasScale=1;
 function patch(material){
  if(!material||!(material.isMeshStandardMaterial||material.isMeshLambertMaterial||material.isMeshPhongMaterial))return;
  // Already patched, unless the app replaced the material's shader hook since.
  if(patched.has(material)&&material.onBeforeCompile===material.userData.sunCascadeHook)return;
  patched.add(material);
  const before=material.onBeforeCompile,key=material.customProgramCacheKey;
  const hook=function(shader,renderer){
   before?.call(this,shader,renderer);
   if(shader.fragmentShader.includes('sunCascadeFar'))return;   // already wrapped once (another hook was chained in between)
   let f=shader.fragmentShader;
   f=f.includes('#include <lights_fragment_begin>')?f.replace('#include <lights_fragment_begin>',chunk):cascadeTransform(f,count);
   if(!f)return;   // unknown lighting code: the sun lights it without a shadow
   shader.uniforms.sunCascadeFar=uniform;shader.defines=shader.defines||{};shader.defines.SUN_CASCADES=count;
   shader.fragmentShader=f.replace('#include <common>','#include <common>\nuniform float sunCascadeFar[ '+count+' ];');
   const v=towardSunOffset(shader.vertexShader,offsetChunk,count);if(v){shader.vertexShader=v;shader.uniforms.sunCascadeToward=toward;}
  };
  // Only the fragment shader changes: safe for objects drawn together (batch-draw.js), if what it wraps is.
  hook.rtaBatchSafe=!before||before===THREE.Material.prototype.onBeforeCompile||before.rtaBatchSafe===true;
  material.onBeforeCompile=hook;material.userData.sunCascadeHook=hook;
  if(!String(key?.call?.(material)||'').includes('|sun-cascades-'))material.customProgramCacheKey=function(){return (key?key.call(this):'')+'|sun-cascades-'+count;};
  material.needsUpdate=true;
 }
 // Slope-scaled depth offset in the shadow render: surfaces the sun hits at a shallow angle are
 // pushed back in proportion to their slope, so they never shadow themselves in stripes.
 // Front faces still cast, so open and single-sided objects keep their shadows; cut-outs keep
 // working (three copies alpha, maps and side onto it per object).
 const slope=new THREE.MeshDepthMaterial({polygonOffset:true,polygonOffsetFactor:2,polygonOffsetUnits:2});
 let meshCount=-1;
 // Patches new materials and casters; objects added or removed since: the bounds are measured again.
 function patchScene(){let count=0;scene.traverse(n=>{if(!n.isMesh)return;count++;if(n.castShadow&&!n.customDepthMaterial){n.customDepthMaterial=slope;n.userData.slopeShadow=true;}for(const m of [].concat(n.material||[]))patch(m);});
  if(count!==meshCount){meshCount=count;if(typeof setBounds==='function'){setBounds();last.fill('');}}}
 function setBounds(){
  bounds.makeEmpty();casters.makeEmpty();scene.updateWorldMatrix(true,true);
  scene.traverseVisible(n=>{if(!n.isMesh||n.userData.webSelectionOverlay||(n.name==='ground'&&n.geometry?.type==='CircleGeometry'))return;bounds.expandByObject(n);if(n.castShadow)casters.expandByObject(n);});
 }
 sun.castShadow=false;sun.userData.sunCascades=true;
 patchScene();setBounds();
 return {lights,group,patchScene,
  refresh(){patchScene();setBounds();last.fill('');},
  // Fit each cascade to its slice of the view; returns whether a shadow map must be redrawn.
  // budget: while the view moves, how many cascades may take a new fit (and be redrawn) this frame,
  // the one waiting longest first (the nearest a little sooner); a waiting cascade keeps its previous
  // fit and picture together, so its shadows stay right. margin: extra room round each fit, so a
  // waiting cascade still covers the view's edges. 0 / default: every cascade, the usual margin.
  // reuse (while the view moves): a cascade whose last fit still covers its slice (and is not more
  // than 25% coarser than the slice needs) keeps that fit and picture: the picture is still right (same
  // scene, same sun); it is redrawn only when the view leaves it. At rest (no reuse) every fit is fresh.
  update({budget=0,margin=1.02,reuse=false}={}){
   if(bounds.isEmpty())return false;
   f.copy(sun.target.position).sub(sun.position).normalize();
   // Where shadows can fall: the casters, plus their shadows' length on the ground (height over
   // the tangent of the sun's height, up to 10 heights). A huge ground plane does not count.
   if(casters.isEmpty())reach.copy(bounds);else{
    const height=Math.max(casters.max.y-Math.min(casters.min.y,bounds.min.y),.1),rise=Math.max(-f.y,1e-3),run=Math.hypot(f.x,f.z)||1e-3;
    const length=Math.min(height*10,height*run/rise);
    reach.copy(casters);reach.min.y=Math.min(casters.min.y,bounds.min.y);reach.expandByVector(corner.set(length,0,length));
    // Not clipped to the scene's other bounds: a long shadow can fall on ground that is not a
    // mesh of the scene (the 3D tab's ground disc is left out of the bounds).
   }
   if(Math.abs(f.y)>.9999)f.x+=1e-4;
   toward.value.copy(f).negate();
   r.crossVectors(up,f.clone().negate()).normalize();u.crossVectors(f.clone().negate(),r);
   const sunKey=f.toArray().map(v=>v.toFixed(5)).join();
   // The scene's extent across the light, and the casters' nearest depth (towards the sun): a
   // caster outside a slice still casts into it. Each slice's depth ends at what it shows, so
   // a huge ground plane does not stretch the depth range (coarse depth makes walls stripe).
   let czmin=Infinity,bx0=Infinity,bx1=-Infinity,by0=Infinity,by1=-Infinity;
   for(let i=0;i<8;i++){corner.set(i&1?reach.max.x:reach.min.x,i&2?reach.max.y:reach.min.y,i&4?reach.max.z:reach.min.z);const x=corner.dot(r),y=corner.dot(u);bx0=Math.min(bx0,x);bx1=Math.max(bx1,x);by0=Math.min(by0,y);by1=Math.max(by1,y);}
   const shadowing=casters.isEmpty()?bounds:casters;
   for(let i=0;i<8;i++){corner.set(i&1?shadowing.max.x:shadowing.min.x,i&2?shadowing.max.y:shadowing.min.y,i&4?shadowing.max.z:shadowing.min.z);czmin=Math.min(czmin,corner.dot(f));}
   camera.updateMatrixWorld();
   let farthest=0;for(let i=0;i<8;i++){corner.set(i&1?reach.max.x:reach.min.x,i&2?reach.max.y:reach.min.y,i&4?reach.max.z:reach.min.z);farthest=Math.max(farthest,corner.distanceTo(camera.position));}
   const isOrtho=!!camera.isOrthographicCamera;
   const near=isOrtho?Math.max(.05,Math.abs(camera.near)<1000?Math.max(camera.near,.05):.05):Math.max(camera.near,.05);
   const shadowFar=Math.max(near*2,Math.min(camera.far,farthest));
   const splits=cascadeSplits(near,shadowFar,count),tan=Math.tan(THREE.MathUtils.degToRad(camera.fov||45)/2);
   const orthoHW=isOrtho?(camera.right-camera.left)/(2*(camera.zoom||1)):0;
   const orthoHH=isOrtho?(camera.top-camera.bottom)/(2*(camera.zoom||1)):0;
   let redraw=false,from=near;const pend=[];const keep=reuse&&sunKey===lastSun&&!last.includes('');
   lights.forEach((light,i)=>{
    const to=splits[i];
    let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity,sz0=Infinity,sz1=-Infinity;
    for(const d of [from,to])for(const sx of [-1,1])for(const sy of [-1,1]){
     if(isOrtho)corner.set(sx*orthoHW,sy*orthoHH,-d).applyMatrix4(camera.matrixWorld);
     else corner.set(sx*d*tan*camera.aspect,sy*d*tan,-d).applyMatrix4(camera.matrixWorld);
     const x=corner.dot(r),y=corner.dot(u),z=corner.dot(f);x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);sz0=Math.min(sz0,z);sz1=Math.max(sz1,z);
    }
    // Clip the slice's depth to the scene: nothing to shadow beyond it.
    let bz0=Infinity,bz1=-Infinity;for(let k=0;k<8;k++){corner.set(k&1?reach.max.x:reach.min.x,k&2?reach.max.y:reach.min.y,k&4?reach.max.z:reach.min.z);const z=corner.dot(f);bz0=Math.min(bz0,z);bz1=Math.max(bz1,z);}
    const zmin=Math.min(czmin,Math.max(sz0,bz0)),zmax=Math.max(zmin+1,Math.min(sz1,bz1));
    // Only where there is something: the slice clipped to the scene.
    x0=Math.max(x0,bx0);x1=Math.min(x1,bx1);y0=Math.max(y0,by0);y1=Math.min(y1,by1);
    if(x1<=x0||y1<=y0){x0=bx0;x1=bx0+1;y0=by0;y1=by0+1;}
    const size=light.shadow.mapSize.x,half=Math.max(x1-x0,y1-y0)/2*margin+1,step=Math.max(half/32,.01),h=Math.ceil(half/step)*step,texel=2*h/size;
    const cx=Math.round((x0+x1)/2/texel)*texel,cy=Math.round((y0+y1)/2/texel)*texel;
    const key=[cx,cy,h,zmin.toFixed(1),zmax.toFixed(1),sunKey].join();
    if(key===last[i]){wait[i]=0;far[i]=to;from=to;return;}
    const s=fits[i];
    if(keep&&s&&x0>=s.x0&&x1<=s.x1&&y0>=s.y0&&y1<=s.y1&&zmin>=s.z0-1&&zmax<=s.z1+1&&s.h<=(Math.max(x1-x0,y1-y0)/2+1)*1.25){wait[i]=0;far[i]=to;from=to;return;}
    pend.push({i,wait:++wait[i]+(i===0?1:0),fit:()=>{
     last[i]=key;redraw=true;wait[i]=0;far[i]=to;fits[i]={x0:cx-h,x1:cx+h,y0:cy-h,y1:cy+h,z0:zmin,z1:zmax,h};
     light.position.copy(r).multiplyScalar(cx).addScaledVector(u,cy).addScaledVector(f,zmin-2);
     light.target.position.copy(light.position).add(f);light.target.updateMatrixWorld();light.updateMatrixWorld();
     const c=light.shadow.camera;c.left=-h;c.right=h;c.top=h;c.bottom=-h;c.near=0;c.far=zmax-zmin+4;c.updateProjectionMatrix();
     const bias=shadowBias(texel,c.far-c.near,biasScale);light.shadow.normalBias=bias.normalBias;light.shadow.bias=bias.bias;
     light.shadow.needsUpdate=true;
    }});
    from=to;
   });
   // A new sun direction, or a cascade without a fit yet (start, scene change), takes every fit at once.
   if(sunKey!==lastSun||last.includes(''))budget=0;
   if(budget>0)pend.sort((a,b)=>b.wait-a.wait);
   pend.slice(0,budget>0?budget:pend.length).forEach(p=>p.fit());
   if(sunKey!==lastSun){lastSun=sunKey;redraw=true;}
   return redraw;
  },
  redrawAll(){for(const l of lights)l.shadow.needsUpdate=true;},
  setBiasScale(scale){
   const next=Math.max(.25,Math.min(1,Number(scale)||1));
   if(next!==biasScale){biasScale=next;last.fill('');lights.forEach(l=>l.shadow.needsUpdate=true);}
  },
  // Shadow quality: each slice's map size (the nearest first) and its edge softness in texels.
  setQuality(mapSizes,radius){const max=renderer.capabilities?.maxTextureSize||4096;
   lights.forEach((l,i)=>{const size=Math.min(max,mapSizes[i]||mapSizes[mapSizes.length-1]||2048);
    if(l.shadow.mapSize.x!==size){l.shadow.mapSize.set(size,size);if(l.shadow.map){l.shadow.map.depthTexture?.dispose();l.shadow.map.dispose();l.shadow.map=null;}}
    l.shadow.radius=Math.max(0,Number(radius)||0);l.shadow.needsUpdate=true;});
   last.fill('');},
  dispose(){for(const l of lights){l.shadow.map?.dispose();}scene.traverse(n=>{if(n.userData.slopeShadow){delete n.customDepthMaterial;delete n.userData.slopeShadow;}});slope.dispose();scene.remove(group);sun.castShadow=true;delete sun.userData.sunCascades;}};
}

// A still scene's sun shadow (phone bakes): one shadow map over the whole scene, redrawn when
// lighting/objects change or shortly after camera movement. Dynamic actors use a bounded cadence.
function createStaticSunShadow(THREE,scene,renderer,camera,sun,{mapSize=2048,cameraSettleMs=80,dynamicInterval=100,biasScale=1,now:nowFn}={}){
 scene.getObjectByName('Sun shadow cascades')?.removeFromParent();
 const size=Math.min(mapSize,renderer.capabilities.maxTextureSize||mapSize);
 const bScale=Math.max(0.25,Math.min(1,Number(biasScale)||1));
 sun.castShadow=true;delete sun.userData.sunCascades;sun.shadow.map?.dispose();sun.shadow.map=null;
 sun.shadow.mapSize.set(size,size);sun.shadow.autoUpdate=false;sun.shadow.needsUpdate=true;
 const box=new THREE.Box3(),corner=new THREE.Vector3(),view=new THREE.Matrix4(),lastDir=new THREE.Vector3(),lastCam=new THREE.Matrix4();
 const nowOf=typeof nowFn==='function'?nowFn:()=>performance.now();
 const settleDelay=Math.max(0,Number(cameraSettleMs)||0),dynamicDelay=Math.max(0,Number(dynamicInterval)||0);
 let lastIntensity=-1,lastDraw=0,stillSince=null,pending=true;
 const casters=()=>{box.makeEmpty();scene.traverseVisible(o=>{if(!o.isMesh||!o.castShadow||!o.geometry)return;
   if(!o.geometry.boundingBox)o.geometry.computeBoundingBox();const b=o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld),s=b.getSize(corner);
   if(o.isInstancedMesh&&o.count===0)return;if(s.y<0.05*Math.max(s.x,s.z)&&s.x*s.z>250000)return;box.union(b);});};
 const fit=()=>{
  if(box.isEmpty())return;sun.updateMatrixWorld();sun.target.updateMatrixWorld();
  view.lookAt(sun.position,sun.target.position,new THREE.Vector3(0,1,0)).setPosition(sun.position).invert();
  let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity;
  for(let i=0;i<8;i++){corner.set(i&1?box.max.x:box.min.x,i&2?box.max.y:box.min.y,i&4?box.max.z:box.min.z).applyMatrix4(view);
   x0=Math.min(x0,corner.x);x1=Math.max(x1,corner.x);y0=Math.min(y0,corner.y);y1=Math.max(y1,corner.y);z0=Math.min(z0,corner.z);z1=Math.max(z1,corner.z);}
  const c=sun.shadow.camera,m=Math.max(x1-x0,y1-y0)*0.02+1;c.left=x0-m;c.right=x1+m;c.bottom=y0-m;c.top=y1+m;c.near=-z1-50;c.far=-z0+50;c.updateProjectionMatrix();
  const texel=Math.max(x1-x0,y1-y0)/size;
  sun.shadow.bias=-Math.max(0.00015,texel*0.002/Math.max(1,(c.far-c.near)/1000)*bScale);
  sun.shadow.normalBias=Math.min(1.5,Math.max(0.008,texel*1.2*bScale));
  sun.shadow.needsUpdate=true;lastDraw=nowOf();pending=false;
 };
  let lastTransShadow = -Infinity;
  casters();
  return {static:true,invalidate(){casters();pending=true;},tick({dynamic=false}={}){
   const now=nowOf(),dir=corner.subVectors(sun.position,sun.target.position).normalize().clone(),moved=!lastCam.equals(camera.matrixWorld);
   if(moved){lastCam.copy(camera.matrixWorld);stillSince=now;}
   else if(stillSince!==null&&now-stillSince>=settleDelay){stillSince=null;casters();pending=true;}
   const sunMoved=dir.distanceToSquared(lastDir)>1e-8||Math.abs(sun.intensity-lastIntensity)>1e-6;
   const transitioning=!!sun.userData?._rtaTimeTransition;
   if(sunMoved&&(!transitioning||now-lastTransShadow>=220)){lastDir.copy(dir);lastIntensity=sun.intensity;pending=true;if(transitioning)lastTransShadow=now;}
   if(dynamic&&now-lastDraw>=dynamicDelay)pending=true;
   if(pending){fit();return true;}
   return false;
  },dispose(){sun.shadow.map?.dispose();sun.shadow.autoUpdate=true;}};
}

// Limit camera-dependent cascade fitting on phones; rebuilding the maps every animation frame is costly.
export function createShadowUpdateThrottle(interval = 0) {
 const ms = Math.max(0, Number(interval) || 0); let last = -Infinity;
 return now => { if (ms && now - last < ms) return false; last = now; return true; };
}

// options (phones): {count, mapSize, updateInterval} throttles camera-dependent cascade fitting, {off:true} no sun shadows,
// {static:{mapSize}} one shadow map over the whole scene, drawn again only when needed.
export function createWebShadowController(THREE,scene,renderer,camera,controls,options={}) {
 const sun=scene.children.find(o=>o.isDirectionalLight&&(o.castShadow||o.userData.sunCascades));
 if(!sun||options.off)return {tick(){return false;},invalidate(){}};
 if(options.static){scene.traverse(n=>{for(const m of [].concat(n.material||[]))m.shadowSide=THREE.FrontSide;});flatGroundCastsNoShadow(THREE,scene);return createStaticSunShadow(THREE,scene,renderer,camera,sun,options.static);}
 setSunShadowSides(THREE,scene);
 flatGroundCastsNoShadow(THREE,scene);
 if(sun.shadow.map){sun.shadow.map.dispose();sun.shadow.map=null;}
 scene.getObjectByName('Sun shadow cascades')?.removeFromParent();
 const cascades=createSunCascades(THREE,{scene,camera,sun,renderer,...(options.count?{count:options.count}:{}),...(options.mapSize?{mapSize:options.mapSize}:{}),...(options.shadowRadius!==undefined?{shadowRadius:options.shadowRadius}:{})});
 if(!cascades)return {tick(){return false;},invalidate(){}};
 if(options.biasScale!=null)cascades.setBiasScale?.(options.biasScale);
 let wasDynamic=false,lastDynamicDraw=0,lastTransDraw=-Infinity;
 const cascadeUpdateDue=createShadowUpdateThrottle(options.updateInterval);
 // Mobile GPUs should keep the last completed shadows while the camera is moving.
 // Fit and redraw the cascades once the camera has been still for cameraSettleMs.
 const cameraSettleMs=Math.max(0,Number(options.cameraSettleMs)||0),nowOf=typeof options.now==='function'?options.now:()=>performance.now();
 const lastCamera=new THREE.Matrix4();let cameraSeen=false,lastCameraChange=-Infinity;
 const sunSeen=new THREE.Vector3(),lastSunSeen=new THREE.Vector3();
 // A caller may set dynamicInterval (ms); desktop keeps its original every-frame behavior.
 const dynamicInterval=Math.max(0,Number(options.dynamicInterval)||0);
 // Objects loaded later (patches, linked scenes) are checked when the shadows are invalidated.
 return {cascades,dispose(){cascades.dispose();},invalidate(){flatGroundCastsNoShadow(THREE,scene);cascades.refresh();cascades.redrawAll();lastDynamicDraw=nowOf();},tick({dynamic=false}={}){
  const now=nowOf();camera.updateMatrixWorld();
  if(!cameraSeen){lastCamera.copy(camera.matrixWorld);cameraSeen=true;lastCameraChange=now-cameraSettleMs;}
  else if(!lastCamera.equals(camera.matrixWorld)){lastCamera.copy(camera.matrixWorld);lastCameraChange=now;}
  const cameraSettled=now-lastCameraChange>=cameraSettleMs;
  // A turned sun is followed in this very frame during slider drags, but throttled during
  // animated time-of-day transitions so 3 large shadow cascades never stall the GPU at 60 Hz.
  sunSeen.subVectors(sun.target.position,sun.position).normalize();
  const sunTurned=!sunSeen.equals(lastSunSeen);
  const transitioning=!!sun.userData?._rtaTimeTransition;
  const sunDue=sunTurned&&(!transitioning||now-lastTransDraw>=220);
  const due=cameraSettled&&cascadeUpdateDue(now),changed=(due||sunDue)?cascades.update():false;
  if(sunDue){lastSunSeen.copy(sunSeen);if(transitioning)lastTransDraw=now;}
  const dynamicDue=cameraSettled&&dynamic&&(!dynamicInterval||now-lastDynamicDraw>=dynamicInterval);
  // Do not let the dynamic-object path bypass the camera settle gate: it redraws
  // every cascade and otherwise makes building shadows pop onto streets during orbit.
  if(cameraSettled&&(dynamicDue||dynamic!==wasDynamic)){cascades.redrawAll();lastDynamicDraw=now;}
  wasDynamic=dynamic;return changed||dynamicDue;
 }};
}


// ---------------------------------------------------------------- night: blue hour
// Night as architectural renders show it: the "blue hour" after sunset, a deep blue sky still
// bright enough to read the buildings, lighter towards the horizon, and warm light from inside
// glowing through the windows. The same sky and the same window light in the 3D tab and in
// every exported viewer.
export function blueHourCanvas(width = 1024, height = 512) {
  const c = document.createElement('canvas'); c.width = width; c.height = height;
  const g = c.getContext('2d'), grad = g.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0.0, '#071431'); grad.addColorStop(0.3, '#0f2654'); grad.addColorStop(0.46, '#2a4d8f');
  grad.addColorStop(0.5, '#4d6aa3'); grad.addColorStop(0.52, '#1a2340'); grad.addColorStop(1.0, '#080b14');
  g.fillStyle = grad; g.fillRect(0, 0, width, height);
  return c;
}
// Glass: what light from inside shows through at night. Found by what it is (see-through, or
// transmissive) or by its name (glass, glazing, window, in a few languages).
const GLASS_NAME = /glass|glaz|window|vitr|verre|fenster|cristal|vidrio|زجاج|نافذة/i;
export function isGlass(material) {
  return !!material && (material.isMeshStandardMaterial || material.isMeshPhysicalMaterial) && !material.userData?.water_surface &&
    ((material.transparent && material.opacity < 0.95) || material.transmission > 0 || GLASS_NAME.test(material.name || ''));
}
// The windows' warm light: level 0 (day) to 1 (night). The glass keeps its own colour and
// shine; an emissive warm white (about 2700 K) is added, and taken away again by day.
// the blue hour's light: the moon, the sky's fill, the haze
export const NIGHT = {moon: 0.5, env: 7, exposure: 0.9, fog: 0x1a2a4d};
export const WINDOW_GLOW = {color: 0xffb46e, intensity: 2.4};
// ---------------------------------------------------------------- rooms behind the glass (parallax maps)
// Interior mapping: behind a glass surface the building is cut into rooms of ROOM metres (wide,
// high; the depth from the map), and the view through the glass is traced into its room's box.
// The rooms come from room maps (wParallax / jiWindowBox layout), one image of 3 x 3 tiles:
//   furniture 1 | ceiling | furniture 2
//   left wall   | back    | right wall
//   curtain     | floor   | people
// Each glass surface (a mesh) gets the maps assigned to it in the Parallax maps window: its ids in
// userData.rta_rooms (exported with the scene). With several maps each room picks one, always the
// same. Glass with no map shows no room. The facade's direction comes from the glass itself, so
// any building at any angle works; flat glass (roofs, skylights) shows no room.
export const ROOM_MAPS_MAX = 4;
export const INTERIOR = {room: [4.0, 3.0, 4.0], light: {value: 0}, renderer: null, paused: false,
  // the room maps known here: id -> {day, night, depth} (textures; depth in window widths, S 1, M 1.75, L 3.25)
  library: new Map(),
  // which cut-outs show: furniture 1, furniture 2, people, curtains
  layers: {value: [1, 0, 0, 1]}};
const interiorScale = {get value() { return 1 / Math.max(INTERIOR.renderer?.toneMappingExposure || 1, 1e-6); }};
export function setInteriorRenderer(renderer) { INTERIOR.renderer = renderer; }
function interiorGLSL(maps) {
  const samplers = Array.from({length: maps}, (_, i) => `uniform sampler2D rtaMap${i};`).join('\n');
  const pick = Array.from({length: maps}, (_, i) => `if(k == ${i}) return textureLod(rtaMap${i}, uv, lod);`).join('\n  ');
  return `
uniform float rtaRoomOn, rtaInteriorLight, rtaInteriorScale;
uniform vec4 rtaMapDepth; uniform float rtaMapCount, rtaTexelsPerMetre; uniform vec4 rtaLayers;
varying vec3 vRtaWorld;
${samplers}
float rtaHash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
vec4 rtaTex(int k, vec2 uv, float lod){
  ${pick}
  return vec4(0.0);
}
vec3 rtaInterior(vec3 P, vec3 N, vec3 eye, out float ok){
  ok = 0.0;
  if(rtaRoomOn < 0.5 || abs(N.y) > 0.6) return vec3(0.0);
  vec3 Rt = normalize(cross(vec3(0.0, 1.0, 0.0), N)), V = normalize(P - eye);
  vec3 size = vec3(\${ROOM});
  vec2 cf = vec2(dot(P, Rt), P.y) / size.xy, cell = floor(cf);
  vec3 nq = floor(N * 2.0 + 0.5);
  vec3 id = vec3(cell, nq.x * 7.0 + nq.z * 13.0 + nq.y * 3.0);
  float r1 = rtaHash(id + 1.3), r3 = rtaHash(id + 13.7);
  int k = int(min(floor(r1 * rtaMapCount), rtaMapCount - 1.0));
  float depthMult = k == 0 ? rtaMapDepth.x : k == 1 ? rtaMapDepth.y : k == 2 ? rtaMapDepth.z : rtaMapDepth.w;
  size.z = size.x * depthMult;
  vec3 ld = vec3(dot(V, Rt), V.y, max(dot(V, -N), 0.02));     // grazing views still enter the room
  vec3 o = vec3(fract(cf), 0.0), d = ld / size;
  float tx = d.x >= 0.0 ? (1.0 - o.x) / max(d.x, 1e-5) : -o.x / min(d.x, -1e-5);
  float ty = d.y >= 0.0 ? (1.0 - o.y) / max(d.y, 1e-5) : -o.y / min(d.y, -1e-5);
  float tz = 1.0 / d.z, t = min(tx, min(ty, tz));
  vec3 h = clamp(o + d * t, 0.0, 1.0);
  bool back = tz <= t + 1e-4, onFloor = !back && ty <= t + 1e-4;
  float lit = step(0.2, r3);
  ok = 1.0;
  // the map's tiles (uv from the bottom left; the image's top row is v 2/3 to 1)
  float lod = log2(max(max(length(dFdx(vRtaWorld)), length(dFdy(vRtaWorld))) * rtaTexelsPerMetre, 1e-4));
  vec2 uv;
  if(back) uv = vec2(1.0 + h.x, 1.0 + h.y) / 3.0;
  else if(onFloor) uv = d.y < 0.0 ? vec2(1.0 + h.x, h.z) / 3.0 : vec2(1.0 + h.x, 3.0 - h.z) / 3.0;
  else uv = d.x < 0.0 ? vec2(h.z, 1.0 + h.y) / 3.0 : vec2(3.0 - h.z, 1.0 + h.y) / 3.0;
  vec3 col = rtaTex(k, uv, lod).rgb;
  // furniture and people: cut-outs standing at their depth (in window widths), in front of the walls
  vec4 lay = rtaLayers;
  for(int j = 0; j < 3; j++){
    float on = j == 0 ? lay.x : j == 1 ? lay.y : lay.z;
    float dep = (j == 0 ? 0.25 : j == 1 ? 0.5 : 0.75) / depthMult;
    if(on < 0.5 || dep >= 1.0) continue;
    float tp = dep / d.z;
    if(tp > t) continue;
    vec2 q = (o + d * tp).xy;
    if(any(lessThan(q, vec2(0.0))) || any(greaterThan(q, vec2(1.0)))) continue;
    vec2 base = j == 0 ? vec2(0.0, 2.0) : j == 1 ? vec2(2.0, 2.0) : vec2(2.0, 0.0);
    vec4 m = rtaTex(k, (base + clamp(q, 0.002, 0.998)) / 3.0, lod);
    col = mix(col, m.rgb, m.a);
  }
  // the curtain, on the glass itself
  if(lay.w > 0.5){ vec4 cu = rtaTex(k, clamp(o.xy, 0.002, 0.998) / 3.0, lod); col = mix(col, cu.rgb, cu.a); }
  // the map holds the room's own light: dimmer by day, glowing at night, some rooms dark
  col *= mix(0.6, 1.5 * lit + 0.06, rtaInteriorLight);
  return col * rtaInteriorScale;
}`;
}
// patched materials, in memory (a flag in userData would be exported, and the viewer would then
// take the glass for patched already and draw no rooms)
// A patch that chains onto this one keeps its tag in the cache key; one that replaces it (the 3D
// tab's bake step) drops the tag, and the material is wrapped again.
const interiorPatched = new WeakSet(), ROOM_TAG = '|rta-interior-v3-';
export const hasInterior = material => interiorPatched.has(material) && String(material.customProgramCacheKey?.call(material) || '').includes(ROOM_TAG);
// each glass material's own rooms: ids, maps and uniforms
const roomState = new WeakMap();
function roomsOf(material) {
  let s = roomState.get(material);
  if (!s) {
    s = {ids: [], maps: [], u: {rtaRoomOn: {value: 0}, rtaMapDepth: {value: [1, 1, 1, 1]}, rtaMapCount: {value: 0}, rtaTexelsPerMetre: {value: 128},
      ...Object.fromEntries(Array.from({length: ROOM_MAPS_MAX}, (_, i) => ['rtaMap' + i, {value: null}]))}};
    roomState.set(material, s);
  }
  return s;
}
export const roomsOfMaterial = material => [...(roomState.get(material)?.ids || [])];
function interiorShader(material) {
  if (hasInterior(material)) return;
  const before = material.onBeforeCompile, key = material.customProgramCacheKey;
  delete material.userData.rtaInterior;
  material.onBeforeCompile = function (shader, r) {
    before?.call(this, shader, r);
    const s = roomsOf(this), maps = s.maps.length;
    if (!maps || !shader.fragmentShader.includes('#include <opaque_fragment>') || shader.fragmentShader.includes('vec3 rtaInterior(')) return;   // once per shader
    Object.assign(shader.uniforms, {rtaInteriorLight: INTERIOR.light, rtaInteriorScale: interiorScale, rtaLayers: INTERIOR.layers, ...s.u});
    shader.vertexShader = 'varying vec3 vRtaWorld;\n' + shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vec4 rtaW = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        rtaW = instanceMatrix * rtaW;
      #endif
      vRtaWorld = (modelMatrix * rtaW).xyz;`);
    shader.fragmentShader = interiorGLSL(maps).replace('vec3(${ROOM})', 'vec3(' + INTERIOR.room.map(v => v.toFixed(2)).join(', ') + ')') + '\n' +
      shader.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>
      {
        vec3 rtaN = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
        float rtaOk; vec3 rtaIn = rtaInterior(vRtaWorld, rtaN, cameraPosition, rtaOk);
        float rtaCos = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), rtaF = 0.04 + 0.96 * pow(1.0 - rtaCos, 5.0);
        gl_FragColor.rgb += rtaIn * (1.0 - rtaF) * rtaOk;
        gl_FragColor.a = mix(gl_FragColor.a, 1.0, rtaOk);
      }`);
  };
  material.customProgramCacheKey = function () { const k = key ? String(key.call(this)) : ''; return k.includes(ROOM_TAG) ? k : k + ROOM_TAG + roomsOf(this).maps.length; };
  interiorPatched.add(material);
  material.needsUpdate = true;
}
const interiorMaterials = new Set();
// a material's rooms: the library's maps for these ids (another number of maps compiles it again)
function setRooms(material, ids) {
  const s = roomsOf(material), maps = ids.map(id => INTERIOR.library.get(id)).filter(m => m && (m.day || m.night)).slice(0, ROOM_MAPS_MAX);
  if (maps.length !== s.maps.length) material.needsUpdate = true;
  s.ids = [...ids]; s.maps = maps;
  s.u.rtaRoomOn.value = maps.length && !INTERIOR.paused ? 1 : 0; s.u.rtaMapCount.value = maps.length;
  s.u.rtaMapDepth.value = [0, 1, 2, 3].map(i => maps[i]?.depth || 1);
  const first = maps[0]?.day || maps[0]?.night;
  s.u.rtaTexelsPerMetre.value = first?.image?.width ? first.image.width / 3 / INTERIOR.room[0] : 128;
  pickTextures(material);
}
// day or night version of each map, for the light now
function pickTextures(material) {
  const s = roomsOf(material);
  for (let i = 0; i < ROOM_MAPS_MAX; i++) { const m = s.maps[i]; s.u['rtaMap' + i].value = m ? (INTERIOR.light.value > 0.5 ? m.night || m.day : m.day || m.night) : null; }
}
function pickInteriorTextures() { for (const material of interiorMaterials) pickTextures(material); }
// The room maps known here, [{id, day, night, depth}] (textures); every glass picks its own again.
export function setRoomLibrary(entries = [], layers = null) {
  INTERIOR.library = new Map(entries.filter(e => e && e.id && (e.day || e.night)).map(e => [e.id, {day: e.day || null, night: e.night || null, depth: e.depth || 1}]));
  if (layers) setRoomLayers(layers);
  for (const material of interiorMaterials) setRooms(material, roomsOf(material).ids);
}
// Walking inside a unit: the rooms behind the glass are taken away (the glass is plain glass), and
// put back after.
export function pauseRooms(on) {
  INTERIOR.paused = !!on;
  for (const material of interiorMaterials) { const s = roomsOf(material); s.u.rtaRoomOn.value = s.maps.length && !INTERIOR.paused ? 1 : 0; }
}
export function setRoomLayers(layers) { INTERIOR.layers.value = [+!!layers.furniture1, +!!layers.furniture2, +!!layers.people, +!!layers.curtains]; }
// the glass surfaces of a scene: meshes with a glass material, in scene order
export function glassSurfaces(root) {
  const out = [];
  root?.traverse?.(o => { if (o.isMesh && !o.userData?.rta_runtime && [].concat(o.material || []).some(isGlass)) out.push(o); });
  return out;
}
// Every glass surface takes the maps in its userData.rta_rooms. A material shared by surfaces with
// other maps is copied: the surfaces most of its users share keep it, the others get one copy per set of maps.
export function applyRooms(root) {
  const uses = new Map();     // material -> Map(key -> [{o, slot, ids}])
  for (const o of glassSurfaces(root)) {
    const ids = Array.isArray(o.userData.rta_rooms) ? o.userData.rta_rooms.filter(id => typeof id === 'string').slice(0, ROOM_MAPS_MAX) : [];
    [].concat(o.material).forEach((m, slot) => {
      if (!isGlass(m)) return;
      if (m.userData.rtaWindowGlow) { m.emissive.setHex(m.userData.rtaWindowGlow.emissive); m.emissiveIntensity = m.userData.rtaWindowGlow.intensity; delete m.userData.rtaWindowGlow; }   // an earlier version lit the glass itself
      interiorShader(m); interiorMaterials.add(m);
      const byKey = uses.get(m) || uses.set(m, new Map()).get(m), key = ids.join('|');
      (byKey.get(key) || byKey.set(key, []).get(key)).push({o, slot, ids});
    });
  }
  for (const [material, byKey] of uses) {
    const groups = [...byKey.values()].sort((a, b) => b.length - a.length);
    groups.forEach((group, i) => {
      let m = material;
      if (i > 0) {
        m = material.clone(); m.onBeforeCompile = material.onBeforeCompile; m.customProgramCacheKey = material.customProgramCacheKey;
        interiorPatched.add(m); interiorMaterials.add(m);
        for (const {o, slot} of group) { if (Array.isArray(o.material)) { o.material = [...o.material]; o.material[slot] = m; } else o.material = m; }
      }
      setRooms(m, group[0].ids);
    });
  }
  return uses.size;
}
// what the rooms were last applied to, per scene: the glass, its materials (and whether they are still
// wrapped) and its assigned rooms. Unchanged, a time switch does not apply them again (no freeze);
// rooms assigned, glass added or a material replaced since, they are applied again.
const roomsAppliedRoots = new WeakMap();
const roomsSignature = root => glassSurfaces(root).map(o => o.uuid + ':' + [].concat(o.material).map(m => m ? m.uuid + (hasInterior(m) ? '+' : '-') : '').join(',') + ':' + (Array.isArray(o.userData.rta_rooms) ? o.userData.rta_rooms.join('|') : '')).join(';');
// The glass of a scene: its rooms drawn behind it, lit for the time of day (level 0 day, 1 night;
// with the lamps). The glass's own colour and emissive stay as they are. Returns the glass materials.
export function setWindowGlow(THREE, root, level = 0, { rescan = false } = {}) {
  INTERIOR.light.value = Math.max(0, Math.min(1.5, level)); pickInteriorTextures();
  if (!root?.traverse) return 0;
  if (!rescan && roomsAppliedRoots.get(root) === roomsSignature(root)) return interiorMaterials.size;
  const count = applyRooms(root);
  roomsAppliedRoots.set(root, roomsSignature(root));
  return count;
}

export function kelvinToRGB(kelvin = 3200) {
  const t = Math.max(2000, Math.min(10000, Number(kelvin) || 3200)) / 100;
  let r, g, b;
  if (t <= 66) {
    r = 255;
    g = Math.max(0, Math.min(255, 99.4708025861 * Math.log(t) - 161.1195681661));
    b = t <= 19 ? 0 : Math.max(0, Math.min(255, 138.5177312231 * Math.log(t - 10) - 305.0447927307));
  } else {
    r = Math.max(0, Math.min(255, 329.698727446 * Math.pow(t - 60, -0.1332047592)));
    g = Math.max(0, Math.min(255, 288.1221695283 * Math.pow(t - 60, -0.0755148492)));
    b = 255;
  }
  return [r / 255, g / 255, b / 255];
}

export async function setupWebLighting({THREE, scene, renderer, camera, controls, data, libs, moduleURL,skyScheduler}) {
  const $ = id => document.getElementById(id) || (typeof window !== 'undefined' ? window.__roadClientDoc?.getElementById(id) : null);
  setInteriorRenderer(renderer);
  const sun = scene.children.find(o => o.isDirectionalLight);
  if (!sun) { if ($('lightingToggle')) $('lightingToggle').hidden = true; return null; }
  // Pre-compile equirectangular skies into CubeUV PMREM once when cached so switching
  // between Dawn, Golden hour, Day, Night, and HDRIs never stalls the GPU or recompiles shaders.
  let pmrem = null;
  try {
    if (typeof THREE.PMREMGenerator === 'function' && renderer?.capabilities) {
      pmrem = new THREE.PMREMGenerator(renderer);
      pmrem.compileEquirectangularShader?.();
    }
  } catch (_) { pmrem = null; }
  const prefilterEnv = (rawTex, keepRaw = false) => {
    if (!pmrem || !rawTex) return { env: rawTex, envRT: null };
    try {
      const rt = pmrem.fromEquirectangular(rawTex);
      if (!keepRaw) rawTex.dispose?.();
      return { env: rt.texture, envRT: rt };
    } catch (_) {
      return { env: rawTex, envRT: null };
    }
  };
  const saved = {background: scene.background, environment: scene.environment, bg: scene.backgroundIntensity, env: scene.environmentIntensity,
    br: scene.backgroundRotation.clone(), er: scene.environmentRotation.clone(), exposure: renderer.toneMappingExposure, fog: scene.fog && scene.fog.clone(),
    sun: sun.intensity, color: sun.color.clone(), position: sun.position.clone(), target: sun.target.position.clone()};
  const fills = scene.children.filter(o => o.isHemisphereLight || o.isAmbientLight);
  const savedFills = fills.map(o => o.intensity);
  const stars = scene.getObjectByName('stars'), starsVisible = stars && stars.visible;
  const lampGroup = scene.getObjectByName('Street lamps'), lamps = [];
  if (lampGroup) lampGroup.traverse(o => lamps.push({o, visible: o.visible, intensity: o.intensity, emissive: o.material && o.material.emissiveIntensity, opacity: o.material && o.material.opacity}));
  const definitions = data.lighting && data.lighting.lamps || [];
  const pool = lamps.filter(item => item.o.isSpotLight).map(item => item.o);
  if (lampGroup && !pool.length) for (let i = 0; i < Math.min(32, definitions.length); i++) {
    const s = new THREE.SpotLight(0xffcf96, 0, 60, 1.15, 0.85, 2); s.visible = false;
    lampGroup.add(s, s.target); pool.push(s); lamps.push({o:s, visible:false, intensity:0});
  }
  let poolAt = null, rain = null, baseFog = saved.fog ? { color: saved.fog.color.clone(), density: saved.fog.density ?? 0.00035 } : { color: new THREE.Color('#b6d4e4'), density: 0.00035 };
  const weather = { mode: ['sky','clear','haze','dust','fog','dense','rain'].includes(data.weather?.mode) ? data.weather.mode : 'sky', density: Number.isFinite(+data.weather?.density) ? Math.max(0, Math.min(200, +data.weather.density)) : 100 };
  const WEATHER_PRESETS = { sky: { mult: 1, tint: null }, clear: { mult: 0, tint: null }, haze: { mult: 2.2, tint: 0xd8e2ec }, dust: { mult: 3.0, tint: 0xd9b38c }, fog: { mult: 5.5, tint: 0xcbd5e1 }, dense: { mult: 12.0, tint: 0x94a3b8 }, rain: { mult: 4.5, tint: 0x7c8ea3 } };
  const ensureRain = () => {
    if (rain) return rain;
    const count = 900, pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) { pos[i * 3] = (Math.random() - 0.5) * 90; pos[i * 3 + 1] = Math.random() * 45; pos[i * 3 + 2] = (Math.random() - 0.5) * 90; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color: 0xcbe3ff, size: 0.22, transparent: true, opacity: 0.45, depthWrite: false });
    rain = new THREE.Points(geo, mat); rain.name = 'WeatherRain'; rain.frustumCulled = false; rain.visible = false; scene.add(rain);
    return rain;
  };
  const tmpTintColor = new THREE.Color();
  const applyWeather = () => {
    const preset = WEATHER_PRESETS[weather.mode] || WEATHER_PRESETS.sky;
    const d = Math.max(0, baseFog.density * preset.mult * (weather.density / 100));
    // Keep a single persistent FogExp2 instance and vary density (0 when clear) rather than
    // toggling scene.fog = null, which triggers a full shader recompile across every material.
    if (!scene.fog || !scene.fog.isFogExp2) {
      scene.fog = new THREE.FogExp2(baseFog.color.clone(), d);
    } else {
      scene.fog.density = d;
    }
    scene.fog.color.copy(baseFog.color);
    if (preset.tint != null) {
      tmpTintColor.setHex(preset.tint);
      scene.fog.color.lerp(tmpTintColor, 0.55);
    }
    if (weather.mode === 'rain' && weather.density > 0) { const r = ensureRain(); r.visible = true; r.material.opacity = Math.min(0.65, 0.25 + 0.3 * (weather.density / 100)); }
    else if (rain) rain.visible = false;
  };
  const tick = () => {
    phone?.update();
    if (rain && rain.visible) {
      const attr = rain.geometry.attributes.position, arr = attr.array, cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 1] -= 0.75;
        if (arr[i + 1] < cy - 12) arr[i + 1] = cy + 32;
      }
      rain.position.set(cx, 0, cz);
      attr.needsUpdate = true;
    }
    if (!definitions.length || (poolAt && poolAt.distanceToSquared(camera.position) < 16)) return;
    poolAt = camera.position.clone();
    const nearest = definitions.map(d => ({d, distance: new THREE.Vector3().fromArray(d.foot).distanceToSquared(camera.position)})).sort((a,b) => a.distance - b.distance);
    pool.forEach((s, i) => {const entry = nearest[i]; if (!entry) {s.visible = false; return;} const d = entry.d;
      s.position.fromArray(d.head); s.target.position.fromArray(d.head).addScaledVector(new THREE.Vector3().fromArray(d.dir),2).setY(d.foot[1]-1); s.target.updateMatrixWorld();});
  };
  const direction = saved.position.clone().sub(saved.target).normalize();
  const savedPhysical = !data.initialHDRI && (!data.skyCurrent || data.skyCurrent === 'physical');   // the file opens in Road Agent's physical sky
  let initialAzimuth = (THREE.MathUtils.radToDeg(Math.atan2(direction.x, -direction.z)) + 360) % 360;
  let initialElevation = THREE.MathUtils.radToDeg(Math.asin(direction.y));
  const settings = {mode: 'saved', azimuth: initialAzimuth, elevation: initialElevation, rotation: 0, sun: 100, sky: 0, lamps: 100, lampTemp: Number(data.lighting?.lampTemp) || 3200};
  const ids = {azimuth: 'sunAzimuth', elevation: 'sunElevation', rotation: 'skyRotate', sun: 'sunPower', sky: 'skyPower', lamps: 'lampPower'};
  let uniforms = null, activeSky = null, generated = null, timer = null, revision = 0, lightDirty = false, scheduler=skyScheduler, disposed=false;
  const physicalCache=new Map();
  // Preserve the initial HDRI source and controls when Restore returns to the exported lighting.
  let savedHDRIControls=null;
  const disposeSkyEntry = value => {
    if (!value) return;
    value.bg?.dispose?.();
    if (value.envRT) value.envRT.dispose();
    else if (value.env && value.env !== value.bg) value.env.dispose?.();
  };
  const trimPhysicalCache=()=>{for(const [key,value] of physicalCache){if(physicalCache.size<=8)break;if(value.bg===scene.background||value.bg===saved.background||value.env===scene.environment)continue;disposeSkyEntry(value);physicalCache.delete(key);}};
  const decodeMap = map => {
    const bin = atob(map.pixels), len = bin.length, bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
    const t = new THREE.DataTexture(new globalThis[map.array](bytes.buffer), map.width, map.height, THREE.RGBAFormat, map.type);
    t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; return t;
  };
  const skyEntries = new Map((data.skies || []).map(entry=>[entry.id,entry])), skyCache = new Map();
  for(const entry of skyEntries.values()) {const option=document.createElement('option');option.value=entry.id;option.textContent=entry.name;$('skyPreset').appendChild(option);}
  const skyLabel = id => {
    $('skyPreset').value=id;const entry=skyEntries.get(id);$('skyPreview').hidden=!entry;
    if(entry)$('skyPreview').src=entry.thumb;
  };
  const baked = !!data.bake;
  // Every bake in the file: the exported light's (data.bake), and those of other lights (data.bakes,
  // from Bake light's window), each used when the visitor picks its time of the physical sky or its HDRI
  const allBakes = [data.bake, ...(data.bakes || [])].filter(Boolean);
  const findBake = c => allBakes.find(b => b.light && b.light.sky === c.sky && (c.sky !== 'physical' || b.light.time === c.time)) || null;
  let bakeHere = data.bake || null;                                     // the bake of the light shown now
  // a picked time or sky with a bake: its light set as baked (sky turn and strength, sun, lamps)
  const pickBake = c => {
    bakeHere = findBake(c); phone?.use?.(c);
    if (bakeHere) { const l = bakeHere.light; settings.rotation = l.rotation || 0; settings.sky = l.strength || 0; settings.sun = Math.round((l.sun ?? 1) * 100); settings.lamps = Math.round((l.lamps ?? 1) * 100); }
    lightDirty = !bakeHere; return bakeHere;
  };
  const shownBake = new Map();
  const showBake = b => {
    if (!uniforms || !b) return;
    let d = shownBake.get(b); if (!d) { d = {map: decodeMap(b.map), walls: b.walls ? decodeMap(b.walls.map) : null}; shownBake.set(b, d); }
    const w = b.walls; uniforms.bakeMap.value = d.map; uniforms.bakeMatrix.value.fromArray(b.matrix); uniforms.bakeTol.value.fromArray(b.tol);
    uniforms.vbOn.value = w ? 1 : 0; uniforms.vbMap.value = d.walls; uniforms.vbN.value = w ? w.mats.length : 0; uniforms.vbPos.value.fromArray(w ? w.pos : [0, 0, 0]);
    for (let i = 0; i < 4; i++) { uniforms.vbMat.value[i].fromArray(w && w.mats[i] || new THREE.Matrix4().toArray()); uniforms.vbRect.value[i].fromArray(w && w.rects[i] || [0, 0, 0, 0]); }
  };
  const setBake = on => {
    on = !!on && !!bakeHere;
    if (uniforms) { if (on) showBake(bakeHere); uniforms.bakeOn.value = on ? 1 : 0; }
    // a file exported with Baked light (export window): its light maps are always on, the sun live
    const maps = !allBakes.length && !!data.phoneBake, mapNames = [data.phoneBake, ...(data.phoneBakes || [])].map(x => x?.light?.name).filter(Boolean);
    $('bakedLight').checked = on || maps; $('bakedLight').disabled = !bakeHere || lightDirty;
    const others = allBakes.filter(b => b !== bakeHere).map(b => b.light?.name).filter(Boolean);
    const hint = others.length ? ` Also baked in this file: ${others.join(', ')}. Pick that time or sky to use its bake.` : '';
    $('lightingStatus').textContent = maps ? 'Baked light from the export: the sky\'s light, soft shadows and light bounced off walls are saved in this file. The sun stays live, so it can still be moved.' + (mapNames.length > 1 ? ` Light maps for ${mapNames.join(', ')}: pick that time or sky to use its own.` : '')
      : (on ? `Saved baked light${bakeHere.light?.name ? ' (' + bakeHere.light.name + ')' : ''}. Change a light to use live lighting.` + (bakeHere === data.bake ? ' Restore exported light brings the bake back.' : '')
        : bakeHere && !lightDirty ? 'Live lighting. Tick Use exported baked light to use the saved bake.' : baked ? 'Live lighting. Restore exported light to use the saved bake.' : allBakes.length ? 'Live lighting.' : 'Live lighting. Bake light in Road Agent before exporting to include a saved bake.') + hint;
  };
  // Phone bake (phone-bake.js): the sky's light, with its occlusion and bounce, comes from the
  // light map instead of the live sky, scaled with the sky's strength now; the sun stays live
  // (with the static shadow of web-export's viewer), so it can still be turned and moved.
  let phone = null;
  if (data.phoneBake) {
    let base = data.phoneBake.envIntensity || 1; const withSun = !!data.phoneBake.withSun;
    phone = {rtaSkyScale: {value: 1}, update() { this.rtaSkyScale.value = withSun ? 1 : Math.min(4, Math.max(0, (scene.environmentIntensity ?? base) / base)); }};
    const maps = THREE.ShaderChunk.lights_fragment_maps
      .replace('irradiance += lightMapIrradiance;', 'irradiance += lightMapIrradiance * rtaSkyScale;')
      .replace('iblIrradiance += getIBLIrradiance( geometryNormal );', '/* the sky\'s diffuse light is in the light map */');
    const materials = new Set(); scene.traverse(o => { for (const m of [].concat(o.material || [])) if (m.userData?.rta_phone_bake && m.lightMap) materials.add(m); });
    for (const material of materials) {
      const previous = material.onBeforeCompile, cacheKey = material.customProgramCacheKey();
      material.onBeforeCompile = (shader, r) => {
        previous.call(material, shader, r);
        shader.uniforms.rtaSkyScale = phone.rtaSkyScale;
        let fragment = 'uniform float rtaSkyScale;\n' + shader.fragmentShader.replace('#include <lights_fragment_maps>', maps);
        // a fixed-sun bake holds the sun as well: the live sun then adds nothing to these surfaces
        if (withSun) fragment = fragment.replace('#include <aomap_fragment>', 'reflectedLight.directDiffuse *= 0.0;\nreflectedLight.directSpecular *= 0.0;\n#include <aomap_fragment>');
        shader.fragmentShader = fragment;
      };
      material.customProgramCacheKey = () => cacheKey + (withSun ? 'rta-phone-bake-sun-v1' : 'rta-phone-bake-sky-v1'); material.needsUpdate = true;
    }
    // Light maps of other lights (Bake now's window): the pages of the time or sky picked, laid on
    // each material where the bake put it (its page and place); the file's own maps for its light
    const sets = [{...data.phoneBake, primary: true}, ...(data.phoneBakes || [])];
    const own = new Map([...materials].map(m => [m, {map: m.lightMap, intensity: m.lightMapIntensity}])), loaded = new Map();
    let setNow = sets[0];
    const pagesOf = set => {
      if (!loaded.has(set)) loaded.set(set, Promise.all(set.pages.map(url => new Promise((ok, no) => {
        const image = new Image(); image.onerror = () => no(new Error('a light map could not be read'));
        image.onload = () => { const t = new THREE.Texture(image); t.colorSpace = THREE.SRGBColorSpace; t.channel = 1; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true; ok(t); };
        image.src = url;
      }))));
      return loaded.get(set);
    };
    phone.sets = sets;
    phone.use = async c => {
      const set = c ? sets.find(x => x.light && x.light.sky === c.sky && (c.sky !== 'physical' || x.light.time === c.time)) : sets[0];
      if (!set || set === setNow) return;
      setNow = set; let pages = null;
      if (!set.primary) { try { pages = await pagesOf(set); } catch (error) { console.warn(error); return; } if (setNow !== set) return; }
      for (const m of materials) {
        if (set.primary) { const o = own.get(m); m.lightMap = o.map; m.lightMapIntensity = o.intensity; continue; }
        const page = m.userData.rta_phone_page, rect = m.userData.rta_phone_rect, size = set.size || 1024;
        if (!Number.isInteger(page) || !Array.isArray(rect) || !pages[page]) continue;
        const t = pages[page].clone(); t.offset.set(rect[0] / size, rect[1] / size); t.repeat.set(rect[2] / size, rect[3] / size); t.updateMatrix();
        m.lightMap = t; m.lightMapIntensity = set.scale ?? own.get(m).intensity;
      }
      base = set.envIntensity || 1; phone.update();
    };
  }
  if (allBakes.length) {
    const texture = decodeMap;
    const bake = {...(data.bakeShader || {}), ...allBakes[0]}, walls = bake.walls;
    if (allBakes[0] !== data.bake) bake.vertex = data.bakeShader.vertex, bake.fragment = data.bakeShader.fragment;
    uniforms = {bakeOn: {value: data.bake ? 1 : 0}, bakeMap: {value: texture(bake.map)}, bakeMatrix: {value: new THREE.Matrix4().fromArray(bake.matrix)}, bakeTol: {value: new THREE.Vector4().fromArray(bake.tol)},
      vbOn: {value: walls ? 1 : 0}, vbMap: {value: walls ? texture(walls.map) : null}, vbN: {value: walls ? walls.mats.length : 0}, vbPos: {value: new THREE.Vector3().fromArray(walls ? walls.pos : [0,0,0])},
      vbMat: {value: [0,1,2,3].map(i => new THREE.Matrix4().fromArray(walls && walls.mats[i] || new THREE.Matrix4().toArray()))},
      vbRect: {value: [0,1,2,3].map(i => new THREE.Vector4().fromArray(walls && walls.rects[i] || [0,0,0,0]))}};
    const materials = new Set(); scene.traverse(o => { for (const m of [].concat(o.material || [])) if (m.isMeshStandardMaterial) materials.add(m); });
    for (const material of materials) {
      const previous=material.onBeforeCompile,cacheKey=material.customProgramCacheKey();
      material.onBeforeCompile = shader => {
        previous.call(material,shader);
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = 'varying vec3 vBakeWorld;\nvarying float vBakeUp;\nvarying vec3 vBakeN;\n' + shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + bake.vertex + '\nvBakeN = normalize((vec4(transformedNormal,0.0)*viewMatrix).xyz); vBakeUp = vBakeN.y;');
        const bakeFrag = bake.fragment.replace('bakeOn > 0.5', 'bakeOn > 0.001').replace('float tw = vw + bw * ( 1.0 - vw );', 'float tw = (vw + bw * ( 1.0 - vw )) * clamp(bakeOn, 0.0, 1.0);');
        shader.fragmentShader = 'uniform highp sampler2D bakeMap; uniform mat4 bakeMatrix; uniform float bakeOn; uniform vec4 bakeTol;\nuniform highp sampler2D vbMap; uniform float vbOn; uniform int vbN; uniform vec3 vbPos; uniform mat4 vbMat[4]; uniform vec4 vbRect[4];\nvarying vec3 vBakeWorld; varying float vBakeUp; varying vec3 vBakeN;\n' + shader.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + bakeFrag);
      };
      material.customProgramCacheKey = () => cacheKey+'road-web-bake-v1'; material.needsUpdate = true;
    }
  }
  const sync = () => {
    const night=settings.mode==='night' || (settings.mode==='hdri' && activeSky && activeSky.kind==='night')
      || (settings.mode==='saved' && ((data.lighting && data.lighting.time==='night') || (skyEntries.get(data.skyCurrent) || {}).kind==='night'));
    const name=night?'Moon':'Sun';
    $('lightHeading').textContent=name+' & sky';$('lightingPanel').setAttribute('aria-label',name+' and sky controls');
    for(const [id,suffix] of [['sunAzimuth','direction'],['sunElevation','height'],['sunPower','strength']]){
      $(id+'Label').textContent=name+' '+suffix;$(id).setAttribute('aria-label',name+' '+suffix);
    }
    for (const [key, id] of Object.entries(ids)) {$(id).value = settings[key]; $(id + 'Value').textContent = Math.round(settings[key] * 10) / 10 + (['azimuth','elevation','rotation'].includes(key) ? '°' : key === 'sky' ? ' EV' : '%');}
    const activeTime = settings.mode === 'saved' ? (data.lighting?.time || '') : settings.mode;
    for (const b of document.querySelectorAll('[data-light-time]')) {
      const m = b.dataset.lightTime;
      if (m === 'saved') continue;
      b.setAttribute('aria-pressed', String(m === activeTime));
    }
  };
  const moveSun = () => {
    const az = THREE.MathUtils.degToRad(settings.azimuth - settings.rotation), el = THREE.MathUtils.degToRad(settings.elevation);
    const distance = Math.max(saved.position.distanceTo(saved.target), 100);
    sun.target.position.copy(saved.target);
    sun.position.copy(saved.target).add(new THREE.Vector3(Math.sin(az)*Math.cos(el), Math.sin(el), -Math.cos(az)*Math.cos(el)).multiplyScalar(distance));
    sun.target.updateMatrixWorld(); sun.shadow.needsUpdate = true;
  };
  const applyStrength = () => {
    const base = activeSky || {sun: saved.sun, env: saved.env, bg: saved.bg};
    const skyAffectsSun = settings.mode === 'hdri' || (settings.mode === 'saved' && data.skyCurrent && data.skyCurrent !== 'physical');
    sun.intensity = base.sun * settings.sun / 100 * (skyAffectsSun ? Math.pow(2,settings.sky) : 1);
    scene.environmentIntensity = base.env * Math.pow(2, settings.sky); scene.backgroundIntensity = base.bg * Math.pow(2, settings.sky);
    // Physical skies are generated once at north, then rotated to the current bearing.
    const rotate = THREE.MathUtils.degToRad(settings.rotation-(activeSky?.physical?settings.azimuth:settings.mode==='saved'&&savedPhysical?settings.azimuth-initialAzimuth:0));
    scene.backgroundRotation.y = (settings.mode === 'saved' ? saved.br.y : 0) + rotate;
    scene.environmentRotation.y = (settings.mode === 'saved' ? saved.er.y : 0) + rotate;
    const level = (settings.mode === 'hdri' ? activeSky.lamps : settings.mode === 'night' ? 1 : settings.mode === 'dawn' ? 0.6 : settings.mode === 'golden' ? 0 : settings.mode === 'saved' ? (data.lighting && data.lighting.lampLevel || 0) : 0) * settings.lamps / 100;
    // the rooms behind the glass: lit at night, softer at dawn, as exported in the saved light; the Lamps slider dims them
    const windows = settings.mode === 'hdri' ? activeSky.lamps : settings.mode === 'night' ? 1 : settings.mode === 'dawn' ? 0.6 : settings.mode === 'saved' ? (data.lighting?.windowLevel ?? data.lighting?.lampLevel ?? 0) : 0;
    setWindowGlow(THREE, scene, windows * settings.lamps / 100);
    if (stars) stars.visible = settings.mode === 'saved' ? starsVisible : settings.mode === 'night';
    const [lr, lg, lb] = kelvinToRGB(settings.lampTemp);
    for (const item of lamps) {
      const o = item.o;
      if (o.isSpotLight) {o.visible = level > 0; o.intensity = 320 * level; o.color.setRGB(lr, lg, lb);}
      if (o.material && o.material.emissive) {o.material.emissive.setRGB(lr, lg, lb); o.material.emissiveIntensity = 30 * Math.min(level, 1.5);}
      if (o.material && o.material.transparent && o.material.map) {o.material.color.setRGB(lr, lg, lb); o.material.opacity = Math.min(0.3 * level, 0.9); o.visible = level > 0 && !(uniforms && uniforms.bakeOn.value);}
    }
    if (level > 0) { poolAt = null; tick(); }
    moveSun(); sync();
  };
  const makeNight = () => {
    // Match physical-map dimensions so night does not force a different PMREM
    // cube size and another scene-wide material shader variant on first use.
    const t = new THREE.CanvasTexture(blueHourCanvas(256, 128)); t.colorSpace = THREE.SRGBColorSpace; t.mapping = THREE.EquirectangularReflectionMapping; return t;
  };
  // the night sky (made here, no worker): ready at once, kept
  const nightSky = () => {
    let cached = physicalCache.get('night');
    if (!cached) {
      const bg = makeNight();
      const { env, envRT } = prefilterEnv(bg, true);
      cached = { bg, env, envRT, color: new THREE.Color(0xa8c0ff), base: { sun: NIGHT.moon, env: NIGHT.env, bg: 1, physical: true }, fog: new THREE.Color(NIGHT.fog), irradiance: 1 };
      physicalCache.set('night', cached);
    }
    return cached;
  };
  const preparePhysicalSky = async (mode, rawEl) => {
    const elevation = Math.round(rawEl * 10) / 10;
    const key = mode === 'night' ? 'night' : 'physical:' + elevation;
    let cached = physicalCache.get(key) || (mode === 'night' ? nightSky() : null);
    if (!cached && (scheduler || libs.sky)) {
      scheduler ||= createSkyScheduler({ source: libs.sky, moduleURL });
      const sky = await scheduler.request({ elevation: THREE.MathUtils.degToRad(elevation), azimuth: 0, width: 256, height: 128, discScale: 1e-3 });
      if (!sky || disposed) return null;
      const tex = pixels => { const t = new THREE.DataTexture(pixels, sky.width, sky.height, THREE.RGBAFormat, THREE.HalfFloatType); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.LinearSRGBColorSpace; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
      const bg = tex(sky.disc), rawEnv = tex(sky.plain);
      const { env, envRT } = prefilterEnv(rawEnv, false);
      const color = new THREE.Color().fromArray(sky.sun.color);
      const base = { sun: sky.sun.irradiance, env: 1, bg: 1, physical: true };
      const Y = sky.skyIrradiance[0] * 0.2126 + sky.skyIrradiance[1] * 0.7152 + sky.skyIrradiance[2] * 0.0722;
      const fog = new THREE.Color().fromArray(sky.horizon);
      cached = { bg, env, envRT, color, base, fog, irradiance: Y };
      physicalCache.set(key, cached);
    }
    return cached || null;
  };
  const rebuildSky = async token => {
    try {
      if (settings.mode === 'saved') return;
      const mode = settings.mode,elevation=Math.round(settings.elevation*10)/10;
      const key=mode==='night'?'night':'physical:'+elevation;
      if(!physicalCache.has(key))$('lightingStatus').textContent='Updating sky… You can keep moving around the scene.';
      // a sky made before (or the night) is used at once; only a new one waits for the worker
      const cached=physicalCache.get(key)||(mode==='night'?nightSky():await preparePhysicalSky(mode,elevation));
      if(token!==revision||!cached)return;
      const {bg,env,color,base,fog}=cached;
      const exposure=mode==='night'?NIGHT.exposure:(mode==='dawn'?.7:mode==='golden'?.85:1)*Math.PI/Math.max(base.sun*Math.sin(THREE.MathUtils.degToRad(elevation))+cached.irradiance,1e-6);
      const fromColor = sun.color.clone(), fromExp = renderer.toneMappingExposure || 1;
      const fromFogColor = (baseFog?.color || fog).clone(), fromFogDensity = baseFog?.density ?? 0.00035;
      const toFogDensity = mode === 'night' ? 0.0005 : 0.00035;
      scene.background = bg; scene.environment = env; activeSky = base;
      fills.forEach(o => o.intensity = mode === 'night' ? 0.06 : 0);
      generated = {bg, env};
      applyStrength();trimPhysicalCache();setBake(!!uniforms && uniforms.bakeOn.value === 1);
      if (typeof requestAnimationFrame === 'function' && !reducedMotion()) {
        stopAnim();
        const startAt = performance.now(), dur = 420;
        const stepBlend = now => {
          if (token !== revision) { animRaf = 0; return; }
          const t = Math.min(1, (now - startAt) / dur);
          const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
          sun.color.copy(fromColor).lerp(color, ease);
          renderer.toneMappingExposure = fromExp + (exposure - fromExp) * ease;
          baseFog.color.copy(fromFogColor).lerp(fog, ease);
          baseFog.density = fromFogDensity + (toFogDensity - fromFogDensity) * ease;
          applyWeather();
          if (t < 1) animRaf = requestAnimationFrame(stepBlend);
          else animRaf = 0;
        };
        animRaf = requestAnimationFrame(stepBlend);
      } else {
        sun.color.copy(color);
        renderer.toneMappingExposure = exposure;
        baseFog.color.copy(fog);
        baseFog.density = toFogDensity;
        applyWeather();
      }
    } catch (error) {if(token===revision)$('lightingStatus').textContent = 'Could not update sky: ' + error.message; console.error(error);}
  };
  const restore = () => {
    stopAnim();
    lightDirty = false;
    revision++; clearTimeout(timer); settings.mode = 'saved'; settings.azimuth = initialAzimuth; settings.elevation = initialElevation;
    settings.rotation = 0; settings.sun = settings.lamps = 100; settings.sky = 0; activeSky = null;
    scene.background = saved.background; scene.environment = saved.environment; scene.backgroundIntensity = saved.bg; scene.environmentIntensity = saved.env;
    scene.backgroundRotation.copy(saved.br); scene.environmentRotation.copy(saved.er); baseFog = saved.fog ? { color: saved.fog.color.clone(), density: saved.fog.density ?? 0.00035 } : { color: new THREE.Color('#b6d4e4'), density: 0.00035 }; applyWeather();
    renderer.toneMappingExposure = saved.exposure; sun.color.copy(saved.color); sun.intensity = saved.sun; sun.position.copy(saved.position); sun.target.position.copy(saved.target);
    fills.forEach((o,i) => o.intensity = savedFills[i]);
    if (stars) stars.visible = starsVisible;
    lamps.forEach(({o, visible, intensity, emissive, opacity}) => {o.visible = visible; if (intensity !== undefined) o.intensity = intensity; if (emissive !== undefined) o.material.emissiveIntensity = emissive; if (opacity !== undefined) o.material.opacity = opacity;});
    skyLabel(data.skyCurrent || 'physical');bakeHere = data.bake || (data.initialPhysical ? findBake({sky: 'physical', time: 'day'}) : null);phone?.use?.(null);setBake(!!bakeHere); sync();
    setWindowGlow(THREE, scene, data.lighting?.windowLevel ?? data.lighting?.lampLevel ?? 0);   // the rooms behind the glass, lit as exported
  };
  const selectSky = async id => {
    if(id !== 'physical' && !skyEntries.has(id))throw new Error('That HDRI was not included in this export.');
    stopAnim();
    clearTimeout(timer);const token=++revision;lightDirty=true;setBake(false);
    settings.rotation=0;settings.sun=settings.lamps=100;settings.sky=0;
    if(id==='physical'){
      skyLabel('physical');settings.mode='day';settings.azimuth=215;settings.elevation=52;pickBake({sky:'physical',time:'day'});setBake(!!bakeHere);sync();await rebuildSky(token);return;
    }
    const entry=skyEntries.get(id);if(!entry)throw new Error('That HDRI was not included in this export.');
    let maps=skyCache.get(id);
    if(!maps){
      const texture = map=>{const t=decodeMap(map);t.mapping=THREE.EquirectangularReflectionMapping;t.colorSpace=THREE.LinearSRGBColorSpace;t.wrapS=THREE.RepeatWrapping;t.minFilter=t.magFilter=THREE.LinearFilter;return t;};
      const bgTex=texture(entry.background), rawEnv=texture(entry.environment);
      const { env, envRT } = prefilterEnv(rawEnv, false);
      maps={bg:bgTex,env,envRT};skyCache.set(id,maps);
    }
    skyLabel(id);settings.mode='hdri';
    settings.azimuth=(THREE.MathUtils.radToDeg(Math.atan2(entry.sun.dir[0],-entry.sun.dir[2]))+360)%360;
    settings.elevation=THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(entry.sun.dir[1],-1,1)));
    const kinds={day:{bias:0.9,lamps:0,fog:0.00035},overcast:{bias:0.5,lamps:0,fog:0.0005},sunset:{bias:0.4,lamps:0.6,fog:0.00035},night:{exposure:0.9,lamps:1,fog:0.0005}};
    const kind=kinds[entry.kind] || kinds.day, scale=entry.scale, y=entry.sun.Y || 1;
    scene.background=maps.bg;scene.environment=maps.env;scene.backgroundRotation.set(0,0,0);scene.environmentRotation.set(0,0,0);
    sun.color.setRGB(entry.sun.rgb[0]/y,entry.sun.rgb[1]/y,entry.sun.rgb[2]/y,THREE.LinearSRGBColorSpace);
    activeSky={sun:settings.elevation>-1 ? entry.sun.Y*scale : 0,env:scale,bg:scale,lamps:kind.lamps,kind:entry.kind};
    renderer.toneMappingExposure=kind.exposure || kind.bias*Math.PI/Math.max(entry.level*scale,1e-6);
    baseFog.color.fromArray(entry.horizon).multiplyScalar(scale); baseFog.density=kind.fog; applyWeather();
    fills.forEach(o=>o.intensity=0);pickBake({sky:id});setBake(!!bakeHere);applyStrength();
  };
  $('skyPreset').onchange=()=>selectSky($('skyPreset').value).catch(error=>{$('lightingStatus').textContent=error.message;});
  const setLightOpen = open => {
    const lp = $('lightingPanel'), lt = $('lightingToggle');
    if (lp) lp.hidden = !open;
    if (lt) lt.setAttribute('aria-expanded', String(open));
  };
  if ($('lightingToggle')) $('lightingToggle').onclick = e => { e?.stopPropagation?.(); setLightOpen(!!$('lightingPanel')?.hidden); $('lightingToggle').blur(); };
  if ($('lightingClose')) $('lightingClose').onclick = () => setLightOpen(false);
  const onLightOutside = e => {
    const lp = $('lightingPanel');
    if (!lp || lp.hidden) return;
    if (e.target.closest?.('#lightingPanel,#lightQuickBar')) return;
    setLightOpen(false);
  };
  const onLightKey = e => {
    if (e.key === 'Escape' && $('lightingPanel') && !$('lightingPanel').hidden) setLightOpen(false);
  };
  document.addEventListener?.('pointerdown', onLightOutside, true);
  if (typeof window !== 'undefined') window.addEventListener?.('keydown', onLightKey);
  // Staggered background warm-up: pre-computes physical skies + PMREM env maps and any baked
  // maps with breathing room between each step so page startup stays smooth and time clicks are instant.
  if (typeof setTimeout === 'function' && libs.sky) {
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    setTimeout(async () => {
      try {
        for (const [m, el] of [['night', 38], ['day', 52], ['dawn', 4], ['golden', 10]]) {
          if (disposed) return;
          await preparePhysicalSky(m, el);
          await sleep(220);
        }
        for (const b of allBakes) {
          if (disposed) return;
          if (b && !shownBake.has(b)) {
            shownBake.set(b, { map: decodeMap(b.map), walls: b.walls ? decodeMap(b.walls.map) : null });
            await sleep(80);
          }
        }
      } catch (_) {}
    }, 450);
  }
  let animRaf = 0;
  const stopAnim = () => {
    if (animRaf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(animRaf);
    animRaf = 0;
    if (sun?.userData) sun.userData._rtaTimeTransition = false;
  };
  const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  for (const button of document.querySelectorAll('[data-light-time]')) button.onclick = async () => {
    const mode = button.dataset.lightTime;
    stopAnim();
    if (mode === 'saved') {restore(); return;}
    skyLabel('physical');
    lightDirty = true;
    const toEl = mode === 'dawn' ? 4 : mode === 'golden' ? 10 : mode === 'night' ? 38 : 52;
    const toAz = mode === 'dawn' ? 100 : mode === 'golden' ? 255 : mode === 'night' ? 300 : 215;
    const fromEl = settings.elevation, fromAz = settings.azimuth;
    const fromColor = sun.color.clone(), fromExp = renderer.toneMappingExposure;
    const fromFogColor = baseFog.color.clone(), fromFogDensity = baseFog.density;
    const fromBake = uniforms ? uniforms.bakeOn.value : 0;
    let dAz = ((toAz - fromAz + 540) % 360) - 180;
    clearTimeout(timer);
    const token = ++revision;
    const target = physicalCache.get(mode === 'night' ? 'night' : 'physical:' + toEl) || (mode === 'night' ? nightSky() : await preparePhysicalSky(mode, toEl));
    if (token !== revision) return;
    settings.mode = mode; settings.rotation = 0; settings.sun = settings.lamps = 100; settings.sky = 0;
    pickBake({sky: 'physical', time: mode});
    const toBake = bakeHere ? 1 : 0;
    if (uniforms && toBake > 0) showBake(bakeHere);
    const toExp = target ? (mode === 'night' ? NIGHT.exposure : (mode === 'dawn' ? .7 : mode === 'golden' ? .85 : 1) * Math.PI / Math.max(target.base.sun * Math.sin(THREE.MathUtils.degToRad(toEl)) + target.irradiance, 1e-6)) : fromExp;
    const toFogDensity = mode === 'night' ? 0.0005 : 0.00035;
    if (reducedMotion() || typeof requestAnimationFrame !== 'function') {
      settings.elevation = toEl; settings.azimuth = toAz;
      if (target) {
        scene.background = target.bg; scene.environment = target.env; activeSky = target.base;
        fills.forEach(o => o.intensity = mode === 'night' ? 0.06 : 0);
        generated = { bg: target.bg, env: target.env };
        sun.color.copy(target.color); renderer.toneMappingExposure = toExp;
        baseFog.color.copy(target.fog); baseFog.density = toFogDensity;
        applyWeather(); applyStrength(); trimPhysicalCache(); setBake(!!bakeHere);
      } else {
        sync(); await rebuildSky(token); setBake(!!bakeHere);
      }
      return;
    }
    let skySwapped = false;
    const start = performance.now(), duration = 760;
    sun.userData._rtaTimeTransition = true;
    const step = now => {
      if (token !== revision) { sun.userData._rtaTimeTransition = false; return; }
      const t = Math.min(1, (now - start) / duration);
      const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      settings.elevation = fromEl + (toEl - fromEl) * ease;
      settings.azimuth = (fromAz + dAz * ease + 360) % 360;
      if (target) {
        sun.color.copy(fromColor).lerp(target.color, ease);
        renderer.toneMappingExposure = fromExp + (toExp - fromExp) * ease;
        baseFog.color.copy(fromFogColor).lerp(target.fog, ease);
        baseFog.density = fromFogDensity + (toFogDensity - fromFogDensity) * ease;
        applyWeather();
        if (!skySwapped && ease >= 0.45) {
          skySwapped = true;
          scene.background = target.bg; scene.environment = target.env;
          activeSky = target.base;
          fills.forEach(o => o.intensity = mode === 'night' ? 0.06 : 0);
          generated = { bg: target.bg, env: target.env };
        }
      }
      if (uniforms) uniforms.bakeOn.value = fromBake + (toBake - fromBake) * ease;
      applyStrength();
      if (t < 1) {
        animRaf = requestAnimationFrame(step);
      } else {
        animRaf = 0;
        sun.userData._rtaTimeTransition = false;
        settings.elevation = toEl; settings.azimuth = toAz;
        if (target) {
          if (!skySwapped) {
            scene.background = target.bg; scene.environment = target.env;
            activeSky = target.base;
            fills.forEach(o => o.intensity = mode === 'night' ? 0.06 : 0);
            generated = { bg: target.bg, env: target.env };
          }
          sun.color.copy(target.color);
          renderer.toneMappingExposure = toExp;
          baseFog.color.copy(target.fog);
          baseFog.density = toFogDensity;
          applyWeather();
          applyStrength();
          trimPhysicalCache();
          setBake(!!bakeHere);
        } else {
          sync();
          rebuildSky(token).then(() => { if (token === revision) setBake(!!bakeHere); });
        }
      }
    };
    animRaf = requestAnimationFrame(step);
  };
  for (const [key, id] of Object.entries(ids)) $(id).oninput = () => {
    stopAnim();
    settings[key] = Number($(id).value);
    lightDirty = true;
    if ((key === 'azimuth' || key === 'elevation') && settings.mode === 'saved') {
      if (savedHDRIControls) {
        settings.mode = 'hdri'; activeSky = {...savedHDRIControls.activeSky};
        settings.rotation = savedHDRIControls.rotation; settings.sun = savedHDRIControls.sun;
        settings.sky = savedHDRIControls.sky; settings.lamps = savedHDRIControls.lamps;
      } else if (key === 'elevation' || !savedPhysical) {
        // a new height needs the sky worked out again: the exported time of day, with the exported
        // sun, lamp and sky strengths (Road Agent's sky strength brightens its physical sun too)
        const ed = data.editorLight || {}, es = data.editorSky || {}, ev = Number(es.strength) || 0;
        settings.mode = ['dawn', 'golden', 'day', 'night'].includes(data.lighting?.time) ? data.lighting.time : 'day';
        settings.sun = Math.round((ed.sun ?? 1) * Math.pow(2, ev) * 100); settings.lamps = Math.round((ed.lamps ?? 1) * 100); settings.sky = ev;
      }
      // a new direction alone keeps the exported sky and light: the sun moves, the sky turns with it
    }
    // Any lighting edit invalidates the saved bake, including rotation and strength.
    setBake(false); $('bakedLight').disabled = true; applyStrength();
    if ((key === 'elevation'||key === 'azimuth'&&!activeSky?.physical) && !['hdri','night'].includes(settings.mode)) {clearTimeout(timer); const token = ++revision; timer = setTimeout(() => rebuildSky(token), 120);}
  };
  $('bakedLight').onchange = () => {setBake($('bakedLight').checked); applyStrength();};
  restore();
  if(data.initialPhysical || data.initialHDRI){
    const initial=data.initialHDRI;
    await selectSky(initial ? initial.id : 'physical');
    if(initial){settings.rotation=initial.rotation;settings.sky=initial.strength;settings.sun=initial.sun;settings.lamps=initial.lamps;applyStrength();
      savedHDRIControls={activeSky:{...activeSky},rotation:settings.rotation,sky:settings.sky,sun:settings.sun,lamps:settings.lamps};
    }
    Object.assign(saved,{background:scene.background,environment:scene.environment,bg:scene.backgroundIntensity,env:scene.environmentIntensity,
      br:scene.backgroundRotation.clone(),er:scene.environmentRotation.clone(),exposure:renderer.toneMappingExposure,fog:scene.fog&&scene.fog.clone(),
      sun:sun.intensity,color:sun.color.clone(),position:sun.position.clone(),target:sun.target.position.clone()});
    initialAzimuth=settings.azimuth;initialElevation=settings.elevation;
    fills.forEach((o,i)=>savedFills[i]=o.intensity);
    for(const item of lamps){item.visible=item.o.visible;item.intensity=item.o.intensity;if(item.o.material){item.emissive=item.o.material.emissiveIntensity;item.opacity=item.o.material.opacity;}}
    if(data.lighting && !initial)data.lighting.lampLevel=0;
    if(data.bake)for(const item of lamps)if(item.o.material&&item.o.material.transparent&&item.o.material.map)item.visible=false;
    generated=null;restore();
  }
  applyWeather();
  const dispose=()=>{disposed=true;document.removeEventListener?.('pointerdown',onLightOutside,true);if(typeof window!=='undefined')window.removeEventListener?.('keydown',onLightKey);stopAnim();revision++;clearTimeout(timer);scheduler?.dispose();pmrem?.dispose?.();if(rain){scene.remove(rain);rain.geometry.dispose();rain.material.dispose();rain=null;}uniforms?.bakeMap.value?.dispose();uniforms?.vbMap.value?.dispose();for(const value of physicalCache.values())disposeSkyEntry(value);physicalCache.clear();for(const value of skyCache.values())disposeSkyEntry(value);skyCache.clear();};
  const applyLevelLightingRules = async (rules = null) => {
    const allowedTimes = Array.isArray(rules?.times) ? new Set(rules.times) : null;
    const allowedHdris = Array.isArray(rules?.hdris) ? new Set(rules.hdris) : null;
    const presetSel = $('skyPreset');
    const physicalAllowed = !allowedTimes || allowedTimes.size > 0;
    const qAll = sel => {
      const a = [...document.querySelectorAll(sel)];
      const b = typeof window !== 'undefined' && window.__roadClientDoc ? [...window.__roadClientDoc.querySelectorAll(sel)] : [];
      return a.length ? a : b;
    };
    for (const btn of qAll('[data-light-time]')) {
      const m = btn.dataset.lightTime;
      if (m === 'saved') continue;
      const ok = !allowedTimes || allowedTimes.has(m);
      btn.hidden = !ok;
      btn.disabled = !ok;
    }
    if (presetSel) {
      for (const opt of [...presetSel.options]) {
        if (opt.value === 'physical') {
          opt.hidden = !physicalAllowed;
          opt.disabled = !physicalAllowed;
        } else {
          const ok = !allowedHdris || allowedHdris.has(opt.value);
          opt.hidden = !ok;
          opt.disabled = !ok;
        }
      }
    }
    // If current sky or time is disallowed in this level, switch to the first allowed option
    const curSky = presetSel?.value || 'physical';
    const clickTime = t => (document.querySelector(`[data-light-time="${t}"]`) || (typeof window !== 'undefined' ? window.__roadClientDoc?.querySelector(`[data-light-time="${t}"]`) : null))?.click();
    if (curSky === 'physical') {
      if (!physicalAllowed) {
        const firstHdri = presetSel && [...presetSel.options].find(o => o.value !== 'physical' && !o.disabled);
        if (firstHdri) await selectSky(firstHdri.value);
      } else if (allowedTimes) {
        const curTime = settings.mode === 'saved' ? (data.lighting?.time || 'day') : settings.mode;
        if (!allowedTimes.has(curTime)) {
          const nextTime = ['day', 'golden', 'dawn', 'night'].find(t => allowedTimes.has(t));
          if (nextTime) clickTime(nextTime);
        }
      }
    } else if (allowedHdris && !allowedHdris.has(curSky)) {
      const firstHdri = presetSel && [...presetSel.options].find(o => o.value !== 'physical' && !o.disabled);
      if (firstHdri) await selectSky(firstHdri.value);
      else if (physicalAllowed) {
        await selectSky('physical');
        if (allowedTimes && !allowedTimes.has('day')) {
          const nextTime = ['day', 'golden', 'dawn', 'night'].find(t => allowedTimes.has(t));
          if (nextTime) clickTime(nextTime);
        }
      }
    }
  };
  return {settings, restore, tick, selectSky, dispose, applyLevelLightingRules,
    isAnimating: () => !!animRaf,
    setPreset: mode => (document.querySelector('[data-light-time="' + mode + '"]') || (typeof window !== 'undefined' ? window.__roadClientDoc?.querySelector('[data-light-time="' + mode + '"]') : null))?.click(),
    hasBake: baked,
    setLampTemp: k => { settings.lampTemp = Math.max(2000, Math.min(10000, Number(k) || 3200)); applyStrength(); return settings.lampTemp; },
    getLampTemp: () => settings.lampTemp,
    setWeather: (patch = {}) => { if (patch.mode && WEATHER_PRESETS[patch.mode]) weather.mode = patch.mode; if (patch.density !== undefined) weather.density = Math.max(0, Math.min(200, Number(patch.density) || 0)); applyWeather(); return {...weather}; },
    getWeather: () => ({...weather}),
    kelvinToRGB};
}
