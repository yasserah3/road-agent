// Baked ERT: light baked in 3ds Max (an .ert file per floor, see app/ert_format.py) laid on the
// floor's own objects, only while a floor is shown from above or a unit is walked through. Each
// object of the file is found by its name in the building; its bake UVs are carried over onto the
// object's own triangles (by where they are, so a re-triangulated or simplified copy still takes
// them), and while the bake is on the object shows the baked light alone: no sun, no sky.
// A layered bake (version 2): the base light (HDR) plus one light layer per lamp, added while the
// lamp is on (lamp(names, on), with a short fade), and a movable object's soft shadow on a card under
// it that moves with it. colour = diffuse x (base + sum of the lit lamps' layers) x ambient occlusion.
// Self-contained: embedded verbatim in the HTML viewer (no imports; THREE is passed in).

const MAGIC=[0x89,0x45,0x52,0x54,0x0d,0x0a,0x1a,0x0a],HEADER=64,ROW=48;

// white space becomes _, [ ] . : / are taken out: how three.js keeps a loaded object's name
export const nameKey=name=>String(name??'').replace(/\s/g,'_').replace(/[\[\]\.:\/]/g,'');

const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
async function sha256(bytes){const c=globalThis.crypto?.subtle;return c?new Uint8Array(await c.digest('SHA-256',bytes)):null;}

// The file: its object list (checked against its checksum) and its parts, each checked when used.
export async function parseERT(buffer){
  const bytes=buffer instanceof Uint8Array?buffer:new Uint8Array(buffer),view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(bytes.length<HEADER||MAGIC.some((b,i)=>bytes[i]!==b))throw new Error('This is not an .ert file.');
  const version=view.getUint32(8,true),length=view.getUint32(16,true),count=view.getUint32(20,true),total=Number(view.getBigUint64(24,true));
  if(version!==1&&version!==2)throw new Error('This .ert file is version '+version+'; this viewer reads versions 1 and 2.');
  if(total!==bytes.length)throw new Error('The .ert file is incomplete.');
  const pad=n=>(8-n%8)%8,tableAt=HEADER+length+pad(length);
  if(length<2||tableAt+ROW*count>bytes.length)throw new Error('The .ert file header is damaged.');
  const text=bytes.subarray(HEADER,HEADER+length),digest=await sha256(text);
  if(digest&&hex(digest)!==hex(bytes.subarray(32,64)))throw new Error('The .ert file is damaged.');
  const manifest=JSON.parse(new TextDecoder().decode(text));
  if(manifest?.format!=='ert'||!Array.isArray(manifest.objects))throw new Error('This is not an .ert file.');
  const table=[];
  for(let i=0;i<count;i++){const at=tableAt+i*ROW,offset=Number(view.getBigUint64(at,true)),size=Number(view.getBigUint64(at+8,true));if(offset+size>bytes.length)throw new Error('The .ert file is damaged.');table.push({offset,size,digest:hex(bytes.subarray(at+16,at+48))});}
  const checked=new Set();
  const chunk=async index=>{
    const row=table[index];if(!row)throw new Error('The .ert file is damaged.');
    const data=bytes.subarray(row.offset,row.offset+row.size);
    if(!checked.has(index)){const d=await sha256(data);if(d&&hex(d)!==row.digest)throw new Error('The .ert file is damaged (a part does not match its checksum).');checked.add(index);}
    return data;
  };
  return {manifest,chunk,bytes:bytes.length};
}

// Radiance HDR (RGBE, flat or run-length scanlines) -> {width, height, data: Float32Array RGB},
// rows from the bottom (as a texture with UV v up reads them)
export function decodeRGBE(bytes){
  bytes=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes);
  let at=0;const line=()=>{let s='';while(at<bytes.length&&bytes[at]!==10)s+=String.fromCharCode(bytes[at++]);at++;return s;};
  if(!line().startsWith('#?'))throw new Error('An HDR map is not a Radiance image.');
  let format='';for(let l=line();l!=='';l=line()){if(at>=bytes.length)throw new Error('An HDR map is incomplete.');if(l.startsWith('FORMAT='))format=l.slice(7);}
  if(format&&format!=='32-bit_rle_rgbe')throw new Error('An HDR map is not RGBE.');
  const m=/^-Y (\d+) \+X (\d+)$/.exec(line().trim());if(!m)throw new Error('An HDR map is not stored top to bottom.');
  const height=+m[1],width=+m[2],data=new Float32Array(width*height*3),row=new Uint8Array(width*4);
  for(let y=0;y<height;y++){
    if(width>=8&&width<32768&&bytes[at]===2&&bytes[at+1]===2&&((bytes[at+2]<<8)|bytes[at+3])===width){
      at+=4;for(let c=0;c<4;c++)for(let x=0;x<width;){let n=bytes[at++];if(n>128){n-=128;const v=bytes[at++];while(n--)row[(x++)*4+c]=v;}else while(n--)row[(x++)*4+c]=bytes[at++];}
    }else{row.set(bytes.subarray(at,at+width*4));at+=width*4;}
    if(at>bytes.length)throw new Error('An HDR map is incomplete.');
    const out=(height-1-y)*width*3;
    for(let x=0;x<width;x++){const e=row[x*4+3],f=e?Math.pow(2,e-136):0;data[out+x*3]=row[x*4]*f;data[out+x*3+1]=row[x*4+1]*f;data[out+x*3+2]=row[x*4+2]*f;}
  }
  return {width,height,data};
}

// base + sum of factor x layer (a layer may be smaller: read with bilinear filtering) -> half floats RGBA
export function combineLight(THREE,base,layers,out=null){
  const w=base?.width||layers[0]?.[0].width||1,h=base?.height||layers[0]?.[0].height||1,sum=new Float32Array(w*h*3);
  if(base)sum.set(base.data.subarray(0,w*h*3));
  for(const [layer,k] of layers){
    if(!k)continue;const lw=layer.width,lh=layer.height,d=layer.data;
    for(let y=0;y<h;y++){const fy=Math.min(lh-1,Math.max(0,(y+.5)*lh/h-.5)),y0=Math.floor(fy),y1=Math.min(lh-1,y0+1),ty=fy-y0;
      for(let x=0;x<w;x++){const fx=Math.min(lw-1,Math.max(0,(x+.5)*lw/w-.5)),x0=Math.floor(fx),x1=Math.min(lw-1,x0+1),tx=fx-x0,o=(y*w+x)*3;
        for(let c=0;c<3;c++){const a=d[(y0*lw+x0)*3+c],b=d[(y0*lw+x1)*3+c],e=d[(y1*lw+x0)*3+c],f=d[(y1*lw+x1)*3+c];sum[o+c]+=k*((a*(1-tx)+b*tx)*(1-ty)+(e*(1-tx)+f*tx)*ty);}}}
  }
  const half=out||new Uint16Array(w*h*4),toHalf=THREE.DataUtils.toHalfFloat,one=toHalf(1);
  for(let i=0,j=0;i<w*h;i++,j+=3){half[i*4]=toHalf(Math.min(65000,sum[j]));half[i*4+1]=toHalf(Math.min(65000,sum[j+1]));half[i*4+2]=toHalf(Math.min(65000,sum[j+2]));half[i*4+3]=one;}
  return {width:w,height:h,data:half};
}

async function inflate(data){
  if(typeof DecompressionStream!=='function')throw new Error('This browser cannot open baked light files.');
  return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
}

// one object's triangles (9 floats each) and bake UVs (6 floats each)
export async function objectGeometry(ert,object){
  let raw=await ert.chunk(object.geometry.chunk);if(object.geometry.encoding==='deflate')raw=await inflate(raw);
  const t=object.triangles;if(raw.byteLength!==t*60)throw new Error(object.name+': its geometry is incomplete.');
  const copy=raw.slice().buffer;return {positions:new Float32Array(copy,0,t*9),uvs:new Float32Array(copy,t*36,t*6)};
}

// ------------------------------------------------------------ carrying the bake UVs over
// tri: the file's triangles already in the mesh's own coordinates; uv: their bake UVs.
// Each triangle of the mesh takes, at each corner, the UV of the file's triangle that covers a
// point just inside that corner (same plane, facing the same way); vertices whose triangles
// disagree (a seam) are split. -> {geometry (with uv1), matched, total} or null.
export function transferUVs(THREE,geometry,tri,uv,{tolerance=null}={}){
  const position=geometry.getAttribute('position');if(!position||!tri.length)return null;
  const index=geometry.getIndex(),count=index?index.count:position.count,triangles=Math.floor(count/3),T=tri.length/9;
  // the file's triangles: normals, a grid of cells over them
  const normal=new Float32Array(T*3);let lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity],edges=0;
  for(let t=0;t<T;t++){const o=t*9;const ux=tri[o+3]-tri[o],uy=tri[o+4]-tri[o+1],uz=tri[o+5]-tri[o+2],vx=tri[o+6]-tri[o],vy=tri[o+7]-tri[o+1],vz=tri[o+8]-tri[o+2];let nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;const l=Math.hypot(nx,ny,nz);if(l>1e-20){nx/=l;ny/=l;nz/=l;}normal[t*3]=nx;normal[t*3+1]=ny;normal[t*3+2]=nz;edges+=Math.hypot(ux,uy,uz);for(let k=0;k<9;k+=3)for(let a=0;a<3;a++){const v=tri[o+k+a];if(v<lo[a])lo[a]=v;if(v>hi[a])hi[a]=v;}}
  const diag=Math.hypot(hi[0]-lo[0],hi[1]-lo[1],hi[2]-lo[2])||1,tol=tolerance??Math.max(.01*diag,.002),cell=Math.max(edges/T*1.5,diag/256,1e-6);
  const cells=new Map(),big=[],key=(x,y,z)=>x+','+y+','+z,cellOf=v=>Math.floor(v/cell);
  for(let t=0;t<T;t++){const o=t*9;const x0=cellOf(Math.min(tri[o],tri[o+3],tri[o+6])),x1=cellOf(Math.max(tri[o],tri[o+3],tri[o+6])),y0=cellOf(Math.min(tri[o+1],tri[o+4],tri[o+7])),y1=cellOf(Math.max(tri[o+1],tri[o+4],tri[o+7])),z0=cellOf(Math.min(tri[o+2],tri[o+5],tri[o+8])),z1=cellOf(Math.max(tri[o+2],tri[o+5],tri[o+8]));
    if((x1-x0+1)*(y1-y0+1)*(z1-z0+1)>512){big.push(t);continue;}
    for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++)for(let z=z0;z<=z1;z++){const k=key(x,y,z);let list=cells.get(k);if(!list)cells.set(k,list=[]);list.push(t);}}
  const reach=Math.max(1,Math.ceil(tol/cell)),bary=[0,0,0];
  // barycentric coordinates of p (projected on triangle t's plane)
  const weights=(t,px,py,pz)=>{const o=t*9;const ax=tri[o],ay=tri[o+1],az=tri[o+2];const e0x=tri[o+3]-ax,e0y=tri[o+4]-ay,e0z=tri[o+5]-az,e1x=tri[o+6]-ax,e1y=tri[o+7]-ay,e1z=tri[o+8]-az,qx=px-ax,qy=py-ay,qz=pz-az;
    const d00=e0x*e0x+e0y*e0y+e0z*e0z,d01=e0x*e1x+e0y*e1y+e0z*e1z,d11=e1x*e1x+e1y*e1y+e1z*e1z,d20=qx*e0x+qy*e0y+qz*e0z,d21=qx*e1x+qy*e1y+qz*e1z,den=d00*d11-d01*d01;
    if(Math.abs(den)<1e-30)return false;const v=(d11*d20-d01*d21)/den,w=(d00*d21-d01*d20)/den;bary[0]=1-v-w;bary[1]=v;bary[2]=w;return true;};
  const seen=new Set();
  // facing the same way (a mirrored object in 3ds Max comes with its faces turned: the second try)
  const find=(px,py,pz,nx,ny,nz)=>{const t=look(px,py,pz,nx,ny,nz,1);return t>=0?t:look(px,py,pz,nx,ny,nz,-1);};
  const look=(px,py,pz,nx,ny,nz,facing)=>{
    let best=-1,score=Infinity;seen.clear();
    const test=t=>{if(seen.has(t))return;seen.add(t);const o=t*9,mx=normal[t*3],my=normal[t*3+1],mz=normal[t*3+2];if((nx*mx+ny*my+nz*mz)*facing<.5)return;
      const d=Math.abs((px-tri[o])*mx+(py-tri[o+1])*my+(pz-tri[o+2])*mz);if(d>tol)return;if(!weights(t,px,py,pz))return;
      const outside=Math.max(0,-Math.min(bary[0],bary[1],bary[2]));const s=d+outside*cell*4;if(s<score){score=s;best=t;}};
    const cx=cellOf(px),cy=cellOf(py),cz=cellOf(pz);
    for(let x=cx-reach;x<=cx+reach;x++)for(let y=cy-reach;y<=cy+reach;y++)for(let z=cz-reach;z<=cz+reach;z++){const list=cells.get(key(x,y,z));if(list)for(const t of list)test(t);}
    for(const t of big)test(t);
    return score<=tol*2?best:-1;
  };
  const corner=new Uint32Array(triangles*3),cornerUV=new Float32Array(triangles*6),p=new THREE.Vector3(),a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3();
  let matched=0;
  for(let f=0;f<triangles;f++){
    const ia=index?index.getX(f*3):f*3,ib=index?index.getX(f*3+1):f*3+1,ic=index?index.getX(f*3+2):f*3+2;corner[f*3]=ia;corner[f*3+1]=ib;corner[f*3+2]=ic;
    a.fromBufferAttribute(position,ia);b.fromBufferAttribute(position,ib);c.fromBufferAttribute(position,ic);
    const ux=b.x-a.x,uy=b.y-a.y,uz=b.z-a.z,vx=c.x-a.x,vy=c.y-a.y,vz=c.z-a.z;let nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;const l=Math.hypot(nx,ny,nz);if(l<1e-20)continue;nx/=l;ny/=l;nz/=l;
    const gx=(a.x+b.x+c.x)/3,gy=(a.y+b.y+c.y)/3,gz=(a.z+b.z+c.z)/3;let all=true;
    [a,b,c].forEach((q,k)=>{
      // a point a little inside the triangle from this corner: the file's triangle covering it
      // gives the corner's UV (extended the last step to the corner)
      p.set(q.x+(gx-q.x)*.02,q.y+(gy-q.y)*.02,q.z+(gz-q.z)*.02);let t=find(p.x,p.y,p.z,nx,ny,nz);
      if(t<0){t=find(gx,gy,gz,nx,ny,nz);all=false;}
      if(t<0){all=false;return;}
      weights(t,q.x,q.y,q.z);const o=t*6;cornerUV[f*6+k*2]=bary[0]*uv[o]+bary[1]*uv[o+2]+bary[2]*uv[o+4];cornerUV[f*6+k*2+1]=bary[0]*uv[o+1]+bary[1]*uv[o+3]+bary[2]*uv[o+5];
    });
    if(all)matched++;
  }
  // vertices: one per (old vertex, bake UV); a seam splits it
  const remap=new Map(),source=[],uvs=[],indices=new (triangles*3>65535?Uint32Array:Uint16Array)(triangles*3);
  for(let i=0;i<triangles*3;i++){const u=cornerUV[i*2],v=cornerUV[i*2+1],k=corner[i]+':'+Math.round(u*262144)+':'+Math.round(v*262144);let n=remap.get(k);if(n===undefined){n=source.length;remap.set(k,n);source.push(corner[i]);uvs.push(u,v);}indices[i]=n;}
  if(source.length>65535&&indices instanceof Uint16Array)return null;
  const out=new THREE.BufferGeometry();
  for(const [name,attribute] of Object.entries(geometry.attributes)){
    if(name==='uv1')continue;
    const size=attribute.itemSize,array=new Float32Array(source.length*size);
    for(let n=0;n<source.length;n++)for(let k=0;k<size;k++)array[n*size+k]=attribute.getComponent?attribute.getComponent(source[n],k):attribute.array[source[n]*size+k];
    out.setAttribute(name,new THREE.BufferAttribute(array,size));
  }
  out.setAttribute('uv1',new THREE.BufferAttribute(new Float32Array(uvs),2));
  out.setIndex(new THREE.BufferAttribute(source.length>65535?Uint32Array.from(indices):indices,1));
  for(const g of geometry.groups)out.addGroup(g.start,g.count,g.materialIndex);
  out.computeBoundingBox();out.computeBoundingSphere();out.name=(geometry.name||'')+' (baked)';out.userData.rtaBaked=true;
  return {geometry:out,matched,total:triangles};
}

// ------------------------------------------------------------ the look while baked
// complete: the finished look from 3ds Max; otherwise the object's own colours (or the baked
// diffuse) under the baked light (lighting, else shadows) and ambient occlusion. Lit by nothing else.
// The bake already holds the finished light as 3ds Max rendered it: the screen should show it as it
// is, whatever the viewer's exposure and tone curve (AgX) do to live light. The baked colour is
// sent through the inverse of that curve, so after it the screen shows the baked colour.
// display: {exposure:{value}, mode:{value}}  mode 0: no tone mapping, 1: AgX, 2: another curve.
const DISPLAY_GLSL=`uniform float rtaExposure,rtaGain;uniform int rtaToneMode;
float rtaAgxCurve(float x){float x2=x*x,x4=x2*x2;return 15.5*x4*x2-40.14*x4*x+31.96*x4-6.868*x2*x+.4298*x2+.1191*x-.00232;}
float rtaAgxInverse(float y){float p=pow(clamp(y,0.,.999),1./2.2),lo=0.,hi=1.;for(int i=0;i<16;i++){float m=.5*(lo+hi);if(rtaAgxCurve(m)<p)lo=m;else hi=m;}return exp2(.5*(lo+hi)*16.499999-12.47393);}
vec3 rtaDisplay(vec3 c){c*=rtaGain;if(rtaToneMode==0)return c;if(rtaToneMode==2)return c/max(rtaExposure,1e-6);return vec3(rtaAgxInverse(c.r),rtaAgxInverse(c.g),rtaAgxInverse(c.b))/max(rtaExposure,1e-6);}
`;
// A layered bake also has maps.light (the combined light) and maps.from ({value}: the light it fades
// from, while display.fade goes 0 -> 1). Material maps (glossiness, roughness, metalness, normal) make a
// standard material that adds reflections of the environment; it takes no live light either.
const LIGHT_FETCH='vec4 lightMapTexel = texture2D( lightMap, vLightMapUv );';
export function bakedMaterial(THREE,original,maps,display=null){
  const m=original||{},complete=maps.complete,light=maps.light||maps.lighting||maps.shadows,layered=!!(maps.light&&maps.from);
  const shiny=!complete&&!!(maps.glossiness||maps.roughness||maps.metalness||maps.normal);
  const Kind=shiny?THREE.MeshStandardMaterial:THREE.MeshBasicMaterial;
  const out=new Kind({name:(m.name||'')+' (baked)',color:complete?0xffffff:(m.color?.clone?.()||0xffffff),map:complete||maps.diffuse||m.map||null,
    transparent:!!m.transparent||!!maps.opacity,opacity:m.opacity??1,alphaMap:maps.opacity||m.alphaMap||null,alphaTest:m.alphaTest||0,side:m.side??THREE.FrontSide,depthWrite:m.depthWrite??true,vertexColors:!complete&&!!m.vertexColors});
  if(complete||maps.diffuse){out.color.set(0xffffff);}
  if(!complete&&light){out.lightMap=light;out.lightMapIntensity=Math.PI;}
  if(!complete&&maps.ambient_occlusion){out.aoMap=maps.ambient_occlusion;out.aoMapIntensity=1;}
  if(shiny){out.roughness=1;out.metalness=maps.metalness?1:0;out.roughnessMap=maps.roughness||maps.glossiness||null;out.metalnessMap=maps.metalness||null;out.normalMap=maps.normal||null;out.envMapIntensity=1;}
  out.userData={rtaBaked:true};
  if(display){
    out.onBeforeCompile=shader=>{shader.uniforms.rtaExposure=display.exposure;shader.uniforms.rtaToneMode=display.mode;shader.uniforms.rtaGain=display.gain||{value:1};
      let f=DISPLAY_GLSL+shader.fragmentShader.replace('#include <opaque_fragment>','outgoingLight=rtaDisplay(outgoingLight);\n#include <opaque_fragment>');
      if(layered){shader.uniforms.rtaLightFrom=maps.from;shader.uniforms.rtaFade=display.fade;f='uniform sampler2D rtaLightFrom;uniform float rtaFade;\n'+f.replace(LIGHT_FETCH,'vec4 lightMapTexel = mix( texture2D( rtaLightFrom, vLightMapUv ), texture2D( lightMap, vLightMapUv ), rtaFade );');}
      if(shiny){
        // no live light: only the baked light (diffuse) and the environment's reflections
        f=f.replace('#include <lights_fragment_begin>','#undef RE_Direct\n#include <lights_fragment_begin>\nirradiance = vec3( 0.0 );').replace('#include <lights_fragment_maps>','#include <lights_fragment_maps>\niblIrradiance = vec3( 0.0 );');
        if(maps.glossiness&&!maps.roughness)f=f.replace('roughnessFactor *= texelRoughness.g;','roughnessFactor *= 1.0 - texelRoughness.g;');
      }
      shader.fragmentShader=f;};
    out.customProgramCacheKey=()=>'rta-baked-display'+(layered?'-layers':'')+(shiny?(maps.glossiness&&!maps.roughness?'-gloss':'-rough'):'');
  }
  return out;
}

// a movable object's shadow: a card under it (corners in the mesh's own coordinates), multiplied
// onto what is drawn under it; a child of the mesh, so it moves with the object
export function shadowCard(THREE,corners,texture){
  const g=new THREE.BufferGeometry(),p=corners.flatMap(c=>[c.x,c.y,c.z]);
  const n=new THREE.Vector3().subVectors(corners[1],corners[0]).cross(new THREE.Vector3().subVectors(corners[2],corners[0]));
  g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setAttribute('uv',new THREE.Float32BufferAttribute([0,0,1,0,1,1,0,1],2));
  g.setIndex(n.y>=0?[0,1,2,0,2,3]:[0,2,1,0,3,2]);g.computeBoundingSphere();
  const card=new THREE.Mesh(g,new THREE.MeshBasicMaterial({map:texture,transparent:true,premultipliedAlpha:true,blending:THREE.MultiplyBlending,depthWrite:false,toneMapped:false,
    polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,side:THREE.DoubleSide}));
  card.name='Baked shadow';card.renderOrder=2;card.userData={rtaOverlay:true,rtaBakedShadow:true};card.raycast=()=>{};card.castShadow=card.receiveShadow=false;
  return card;
}

async function decodeImage(bytes,mime){
  const blob=new Blob([bytes],{type:mime});
  if(typeof createImageBitmap==='function')return createImageBitmap(blob,{imageOrientation:'flipY'});
  throw new Error('This browser cannot show baked maps.');
}

// Name keys an object could go by: its own names and its parents' up to the building (three.js
// adds _1, _2… to repeated names).
function keysOf(mesh,stop){
  const out=new Set();
  for(let n=mesh;n&&n!==stop&&!n.userData?.road_object;n=n.parent)for(const v of [n.userData?.name,n.name])if(v){const k=nameKey(v);out.add(k);out.add(k.replace(/_\d+$/,''));}
  return out;
}

// ------------------------------------------------------------ the controller
// load(objectId, floorNumber) -> {buffer|bytes, placement (16 numbers: the file's coordinates to
// the building's), hash} or null. apply() lays a floor's bake on the meshes under root; restore()
// takes it off (the meshes get their own geometry and materials back).
export function createBakedLight(THREE,{load,decode=decodeImage,onStatus=()=>{},onChange=()=>{}}={}){
  const swapped=new Map();   // mesh -> {geometry, material, onBeforeRender, card}
  const display={exposure:{value:1},mode:{value:0},gain:{value:1},fade:{value:1}};   // gain: the floor's brightness (2^stops); fade: a lamp switched
  const wanted=new Map();    // lamp object name key -> on (asked before or after its floor was opened)
  // each baked mesh, just before it is drawn, reads the viewer's exposure and tone curve
  const follow=renderer=>{display.exposure.value=renderer.toneMappingExposure??1;display.mode.value=renderer.toneMapping===THREE.NoToneMapping?0:renderer.toneMapping===THREE.AgXToneMapping?1:2;};
  let current=null,serial=0;  // the floor whose data is kept: {id, ert, placement, objects, textures, geometries}
  const DATA=new Set(['ambient_occlusion','shadows','glossiness','roughness','metalness','normal','opacity']);
  const picture=(image,kind)=>{const t=new THREE.Texture(image);t.flipY=false;t.channel=1;t.colorSpace=DATA.has(kind)?THREE.NoColorSpace:THREE.SRGBColorSpace;t.generateMipmaps=true;t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;t.anisotropy=4;t.needsUpdate=true;return t;};
  const hdr=async(entry,ref)=>decodeRGBE(await entry.ert.chunk(ref.chunk));
  const lightTexture=size=>{const t=new THREE.DataTexture(size.data,size.width,size.height,THREE.RGBAFormat,THREE.HalfFloatType);t.flipY=false;t.channel=1;t.colorSpace=THREE.LinearSRGBColorSpace;t.generateMipmaps=false;t.minFilter=THREE.LinearFilter;t.magFilter=THREE.LinearFilter;t.needsUpdate=true;return t;};
  const factors=(entry,set)=>Object.entries(set.layers).map(([id,layer])=>[layer,entry.lamps.get(id)?1:0]);
  const textures=async(entry,index)=>{
    const object=entry.ert.manifest.objects[index],key=index;if(entry.textures.has(key))return entry.textures.get(key);
    const job=(async()=>{
      const out={},layers={};let base=null;
      for(const [kind,ref] of Object.entries(object.maps||{})){if(ref.mime==='image/vnd.radiance'){if(kind==='light')base=await hdr(entry,ref);continue;}out[kind]=picture(await decode(await entry.ert.chunk(ref.chunk),ref.mime),kind);}
      for(const [id,ref] of Object.entries(object.layers||{}))layers[id]=await hdr(entry,ref);
      if(object.shadow&&object.movable)out.shadow=picture(await decode(await entry.ert.chunk(object.shadow.chunk),object.shadow.mime),'diffuse');
      if(base||Object.keys(layers).length){
        // the light: base + the lit lamps' layers, in one of two textures (the other is what a switch fades from)
        const set={base,layers,materials:[],at:0};set.state=Object.entries(layers).map(([id])=>entry.lamps.get(id)?1:0).join('');
        const first=combineLight(THREE,base,factors(entry,set));set.tex=[lightTexture(first),lightTexture({...first,data:first.data.slice()})];
        set.from={value:set.tex[0]};out.light=set.tex[0];out.from=set.from;out.lit=set;entry.lit.set(index,set);
      }
      return out;})();
    entry.textures.set(key,job);return job;
  };
  // a lamp switched: each object it lights takes its new light in the other texture and fades to it
  let fading=0;
  const relight=entry=>{
    let changed=false;
    for(const set of entry.lit.values()){
      const state=Object.keys(set.layers).map(id=>entry.lamps.get(id)?1:0).join('');if(state===set.state)continue;set.state=state;
      const next=set.tex[1-set.at];combineLight(THREE,set.base,factors(entry,set),next.image.data);next.needsUpdate=true;
      set.from.value=set.tex[set.at];set.at=1-set.at;for(const m of set.materials)m.lightMap=next;changed=true;
    }
    if(!changed)return;display.fade.value=0;const start=performance.now(),id=++fading;
    const step=now=>{if(id!==fading)return;display.fade.value=Math.min(1,(now-start)/300);onChange();if(display.fade.value<1)requestAnimationFrame(step);};requestAnimationFrame(step);
  };
  const lampKeys=names=>{const out=new Set();for(const n of names||[])if(n){const k=nameKey(n);out.add(k);out.add(k.replace(/_\d+$/,''));}return out;};
  const drop=entry=>{if(!entry)return;for(const job of entry.textures.values())job.then(set=>{for(const [k,t] of Object.entries(set)){if(k==='from'||k==='lit')continue;t.image?.close?.();t.dispose();}set.lit?.tex.forEach(t=>t.dispose());}).catch(()=>{});for(const g of entry.geometries.values())g?.geometry?.dispose();for(const m of entry.materials.values())m.dispose();};
  const open=async(objectId,floor)=>{
    const id=objectId+':'+floor;if(current?.id===id){display.gain.value=Math.pow(2,current.exposure);return current;}
    const got=await load(objectId,floor);if(!got)return null;
    const ert=await parseERT(got.bytes||got.buffer);
    const placement=new THREE.Matrix4();if(Array.isArray(got.placement)&&got.placement.length===16)placement.fromArray(got.placement);
    // each object's box in the building's coordinates (where the file's object should be)
    const objects=ert.manifest.objects.map((o,i)=>{const box=new THREE.Box3(new THREE.Vector3(...o.bounds[0]),new THREE.Vector3(...o.bounds[1])).applyMatrix4(placement);return {index:i,object:o,key:nameKey(o.name),box,centre:box.getCenter(new THREE.Vector3()),size:box.getSize(new THREE.Vector3())};});
    const byKey=new Map();for(const o of objects){if(!byKey.has(o.key))byKey.set(o.key,[]);byKey.get(o.key).push(o);}
    display.gain.value=Math.pow(2,Math.min(3,Math.max(-3,+got.exposure||0)));
    const entry={id,ert,placement,objects,byKey,hash:got.hash||'',exposure:+got.exposure||0,textures:new Map(),geometries:new Map(),materials:new Map(),file:new Map(),lit:new Map(),lamps:new Map(),lampKeys:new Map()};
    // the lamps: on as baked, unless the walk already switched one
    for(const l of ert.manifest.lamps||[]){const keys=lampKeys(l.objects);entry.lampKeys.set(l.id,keys);let on=!!l.on;for(const k of keys)if(wanted.has(k))on=wanted.get(k);entry.lamps.set(l.id,on);}
    if(current?.id!==id){restore();drop(current);}current=entry;return entry;
  };
  // the file's object for a mesh: by name (the nearest when a name repeats), or for a mesh renamed by
  // the floor view (an Auto unit: rtaunit-…) by its box
  const objectFor=(entry,mesh,stop,box)=>{
    const centre=box.getCenter(new THREE.Vector3()),size=box.getSize(new THREE.Vector3()),near=list=>list.reduce((a,b)=>a.centre.distanceTo(centre)<=b.centre.distanceTo(centre)?a:b);
    const named=[];for(const k of keysOf(mesh,stop))for(const o of entry.byKey.get(k)||[])named.push(o);
    if(named.length)return near(named);
    if(!String(mesh.name||'').startsWith('rtaunit-')&&!String(mesh.parent?.name||'').startsWith('rtaunit-'))return null;
    const fits=entry.objects.filter(o=>{const t=Math.max(.03,.02*o.size.length());return o.centre.distanceTo(centre)<=t*2&&Math.abs(o.size.x-size.x)<=t*2&&Math.abs(o.size.y-size.y)<=t*2&&Math.abs(o.size.z-size.z)<=t*2;});
    return fits.length?near(fits):null;
  };
  // frame: building coordinates -> world; within(box in building coordinates) -> bool (a unit's objects)
  async function apply({objectId,floor,root,frame,within=null}){
    const token=++serial;
    let entry;try{entry=await open(objectId,floor);}catch(error){onStatus('Baked light could not be opened: '+error.message);return {applied:0,error:error.message};}
    if(!entry||token!==serial)return {applied:0};
    const toBuilding=frame.clone().invert(),jobs=[],meshes=[];
    const roots=[].concat(root).filter(Boolean);
    for(const r of roots){r.updateWorldMatrix(true,true);r.traverse(n=>{if(n.isMesh&&!n.isInstancedMesh&&!n.isSkinnedMesh&&n.geometry?.getAttribute?.('position')&&!n.userData?.rtaOverlay)meshes.push(n);});}
    let applied=0,triangles=0,covered=0;
    for(const mesh of meshes){
      if(swapped.has(mesh))continue;
      if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();
      const box=mesh.geometry.boundingBox.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(toBuilding,mesh.matrixWorld));
      if(within&&!within(box))continue;
      const match=objectFor(entry,mesh,roots.find(r=>{for(let n=mesh;n;n=n.parent)if(n===r)return true;return false;}),box);if(!match)continue;
      jobs.push((async()=>{
        let done=entry.geometries.get(mesh.uuid);
        if(done===undefined){
          const g=await objectGeometry(entry.ert,match.object);
          const toMesh=new THREE.Matrix4().copy(mesh.matrixWorld).invert().multiply(frame).multiply(entry.placement),e=toMesh.elements,tri=new Float32Array(g.positions.length);
          for(let i=0;i<tri.length;i+=3){const x=g.positions[i],y=g.positions[i+1],z=g.positions[i+2];tri[i]=e[0]*x+e[4]*y+e[8]*z+e[12];tri[i+1]=e[1]*x+e[5]*y+e[9]*z+e[13];tri[i+2]=e[2]*x+e[6]*y+e[10]*z+e[14];}
          done=transferUVs(THREE,mesh.geometry,tri,g.uvs);entry.geometries.set(mesh.uuid,done);
        }
        if(!done||token!==serial||swapped.has(mesh))return;
        const maps=await textures(entry,match.index);if(token!==serial||swapped.has(mesh))return;
        // the floor's cut (its clipping plane) stays on the baked look
        const materials=[].concat(mesh.material).map(m=>{const k=match.index+':'+(m?.uuid||'');let b=entry.materials.get(k);if(!b){b=bakedMaterial(THREE,m,maps,display);entry.materials.set(k,b);maps.lit?.materials.push(b);}if(maps.lit)b.lightMap=maps.lit.tex[maps.lit.at];if(b.clippingPlanes!==(m?.clippingPlanes||null)){b.clippingPlanes=m?.clippingPlanes||null;b.needsUpdate=true;}return b;});
        // a movable object's own shadow, on a card under it that moves with it
        let card=null;
        if(maps.shadow&&match.object.shadow?.corners){const toMesh=new THREE.Matrix4().copy(mesh.matrixWorld).invert().multiply(frame).multiply(entry.placement);card=shadowCard(THREE,match.object.shadow.corners.map(c=>new THREE.Vector3(...c).applyMatrix4(toMesh)),maps.shadow);mesh.add(card);}
        const own=mesh.onBeforeRender;swapped.set(mesh,{geometry:mesh.geometry,material:mesh.material,onBeforeRender:own,card});
        mesh.geometry=done.geometry;mesh.material=Array.isArray(mesh.material)?materials:materials[0];swapped.get(mesh).mine=mesh.material;
        mesh.onBeforeRender=function(renderer,...rest){follow(renderer);return own.call(this,renderer,...rest);};
        applied++;triangles+=done.total;covered+=done.matched;
      })().catch(error=>console.warn('Baked light:',match.object.name,error)));
    }
    await Promise.all(jobs);
    if(token!==serial)return {applied:0};
    return {applied,triangles,covered,objects:entry.objects.length};
  }
  // takes the bake off (all meshes, or those under root); what was worked out stays for next time
  function restore(root=null){
    for(const [mesh,was] of [...swapped]){
      if(root){let inside=false;for(let n=mesh;n;n=n.parent)if(n===root){inside=true;break;}if(!inside)continue;}
      // a material changed by someone else meanwhile (the walk's lamp glow put back) stays
      mesh.geometry=was.geometry;if(mesh.material===was.mine)mesh.material=was.material;mesh.onBeforeRender=was.onBeforeRender;if(was.card){was.card.removeFromParent();was.card.geometry.dispose();was.card.material.dispose();}swapped.delete(mesh);
    }
  }
  const cancel=()=>{serial++;};
  const dispose=()=>{cancel();restore();drop(current);current=null;};
  // the shown floor's brightness changed (stops): at once, without reading the file again
  const setExposure=(objectId,floor,stops)=>{if(current?.id===objectId+':'+floor){current.exposure=Math.min(3,Math.max(-3,+stops||0));display.gain.value=Math.pow(2,current.exposure);}};
  // a lamp of the walk (its objects' names) switched: true when the shown bake has a light layer for it
  // (then that layer is its light, not a real light); the wish is kept for a floor opened later
  const lamp=(names,on)=>{
    const keys=lampKeys(names);for(const k of keys)wanted.set(k,!!on);
    if(!current)return false;let found=false;
    for(const [id,lampKeysOf] of current.lampKeys){if([...keys].some(k=>lampKeysOf.has(k))){found=true;current.lamps.set(id,!!on);}}
    if(found)relight(current);return found;
  };
  const lamps=()=>current?(current.ert.manifest.lamps||[]).map(l=>({id:l.id,name:l.name,on:!!current.lamps.get(l.id)})):[];
  return {apply,restore,cancel,dispose,setExposure,lamp,lamps,get active(){return swapped.size;},get floor(){return current?.id||null;}};
}
