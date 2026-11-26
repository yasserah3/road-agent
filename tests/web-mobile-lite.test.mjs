import test from 'node:test';import assert from 'node:assert/strict';import {registerHooks} from 'node:module';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
registerHooks({resolve(specifier,context,next){if(specifier==='three')return {url:new URL('../road_texture/ui/vendor/three/three.module.min.js',import.meta.url).href,shortCircuit:true};return next(specifier,context);}});
const {simplifiedForPhone,packPhoneMeshes,lightenForPhone,phoneMemoryMB,PHONE}=await import('../road_texture/ui/web-mobile-lite.js');
const {accelerateWebPicking}=await import('../road_texture/ui/web-picking.js');
const {keepGeometryForPhone,protectedExportImageIds}=await import('../road_texture/ui/export-detail.js');
const {MeshoptSimplifier}=await import('../road_texture/ui/vendor/meshoptimizer/meshopt_simplifier.js');
const bvh=await import('../road_texture/ui/vendor/three-mesh-bvh/index.module.js');
await MeshoptSimplifier.ready;

test('a finely divided flat mesh is simplified for the phone; the original is untouched',()=>{
 const plane=new THREE.PlaneGeometry(40,30,80,60),before=plane.index.array.slice(),positions=plane.attributes.position.array.slice();
 const phone=simplifiedForPhone(THREE,plane,1);
 assert(phone,'simplified');
 assert(phone.index.count<plane.index.count*0.5,`${phone.index.count} of ${plane.index.count}`);
 assert.deepEqual(plane.index.array,before);assert.deepEqual(plane.attributes.position.array,positions);
 // the same vertex data, the outline kept: the same bounds
 assert.equal(phone.attributes.position,plane.attributes.position);
 const box=a=>{const b=new THREE.Box3();const idx=a.index.array;for(let i=0;i<a.index.count;i++)b.expandByPoint(new THREE.Vector3().fromBufferAttribute(a.attributes.position,idx[i]));return b;};
 assert(box(phone).equals(box(plane)));
});

test('a curved mesh is changed by no more than a few millimetres, or kept',()=>{
 const sphere=new THREE.SphereGeometry(5,96,64),phone=simplifiedForPhone(THREE,sphere,1);
 if(!phone)return;
 // every remaining triangle corner is an original vertex on the sphere: the surface stays within the error
 const p=new THREE.Vector3();
 for(let i=0;i<phone.index.count;i++){p.fromBufferAttribute(phone.attributes.position,phone.index.getX(i));assert(Math.abs(p.length()-5)<1e-4);}
 // triangle centres stay within the error of the true surface
 const a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3();let worst=0;
 for(let t=0;t<phone.index.count;t+=3){a.fromBufferAttribute(phone.attributes.position,phone.index.getX(t));b.fromBufferAttribute(phone.attributes.position,phone.index.getX(t+1));c.fromBufferAttribute(phone.attributes.position,phone.index.getX(t+2));
  worst=Math.max(worst,5-a.add(b).add(c).divideScalar(3).length());}
 assert(worst<0.03,`worst ${worst}`);
});

test('material groups stay in order with their materials',()=>{
 const g=new THREE.PlaneGeometry(20,20,80,80),n=g.index.count;g.addGroup(0,n/2,0);g.addGroup(n/2,n/2,1);
 const phone=simplifiedForPhone(THREE,g,1);
 assert(phone);assert.equal(phone.groups.length,2);assert.deepEqual(phone.groups.map(x=>x.materialIndex),[0,1]);
 assert.equal(phone.groups[0].start,0);assert.equal(phone.groups[1].start,phone.groups[0].count);assert.equal(phone.groups[0].count+phone.groups[1].count,phone.index.count);
});

test('small meshes, plants and road layers are not simplified',async()=>{
 assert.equal(simplifiedForPhone(THREE,new THREE.PlaneGeometry(4,4,10,10),1),null);
 const big=()=>new THREE.PlaneGeometry(40,30,80,60);
 const pending=new Map([['a',{geometry:big(),worldScale:1,reorder:true,keep:false}],['plant',{geometry:big(),worldScale:1,reorder:true,keep:true}]]);
 const out=await packPhoneMeshes(THREE,pending);
 assert.deepEqual(Object.keys(out.packs),['a']);assert(out.after<out.before);assert.equal(pending.size,2);
});

test('the phone state leaves out plant full-detail levels and keeps the desktop state as it was',async()=>{
 const template={uuid:'t',type:'Group',name:'Oak',userData:{rta_foliage:{name:'Oak',height:10,distances:[80,200,450,2500],impostor:{}}},children:[
  {uuid:'l0',type:'Group',name:'LOD0',children:[{uuid:'m0',type:'Mesh',geometry:'g0',material:'mat'}]},
  {uuid:'l1',type:'Group',name:'LOD1',children:[{uuid:'m1',type:'Mesh',geometry:'g1',material:'mat'}]},
  {uuid:'l2',type:'Group',name:'LOD2',children:[{uuid:'m2',type:'Mesh',geometry:'g2',material:'mat'},{uuid:'m2b',type:'Mesh',geometry:'shared',material:'mat'}]},
  {uuid:'imp',type:'Mesh',name:'Impostor',geometry:'gi',material:'mat'}]};
 template.children[0].children.push({uuid:'m0b',type:'Mesh',geometry:'shared',material:'mat'});
 const house={uuid:'h',type:'Mesh',name:'House',geometry:'gh',material:'mat',matrix:[1,0,0,0,0,1,0,0,0,0,1,0,10,0,20,1],userData:{road_object:{id:'h1'}}};
 const state={format:'road-agent-web',propertyImages:{h1:'data:image/jpeg;base64,AAAA'},scene:{object:{uuid:'root',type:'Scene',children:[template,house]},
  geometries:['g0','g1','g2','gi','gh','shared'].map(uuid=>({uuid,type:'BufferGeometry',userData:{rtaMesh:'k'+uuid}})),
  rtaMeshes:Object.fromEntries(['g0','g1','g2','gi','gh','shared'].map(u=>['k'+u,{v:1,data:'desktop-'+u}])),images:[{uuid:'i',url:'data:image/png;base64,AAAA'}]}};
 const desktop=JSON.stringify(state);
 const lite=await lightenForPhone(state,{packs:{kgh:{v:1,data:'phone-gh'}},before:100,after:40});
 assert.equal(JSON.stringify(state),desktop,'desktop state unchanged');
 const oak=lite.scene.object.children[0];
 assert.deepEqual(oak.children.map(c=>c.name),['LOD1','LOD2','Impostor']);
 assert.deepEqual(oak.userData.rta_foliage.distances,[200,450,2500]);
 assert.deepEqual(lite.scene.geometries.map(g=>g.uuid).sort(),['g1','g2','gh','gh__rta_lod_low','gi','shared']);
 assert.equal(lite.scene.rtaMeshes.kg0,undefined);assert.equal(lite.scene.rtaMeshes.kshared.data,'desktop-shared');
 const housePair=lite.scene.object.children[1];
 assert.equal(housePair.userData.road_object.id,'h1');
 assert.equal(housePair.userData.rta_lod_pair.full,housePair.children[0].uuid);
 assert.equal(housePair.userData.rta_lod_pair.low,housePair.children[1].uuid);
 assert.deepEqual(housePair.matrix,house.matrix,'the logical object retains its world transform');
 assert.deepEqual(housePair.children[0].matrix,[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],'the full mesh is identity-local under the wrapper');
 assert.equal(housePair.children[0].name,'House','the original full-detail mesh name is preserved');
 assert.equal(housePair.children[1].name,'House · Low detail');
 assert.equal(housePair.children[1].visible,false);
 assert.equal(lite.scene.rtaMeshes.kgh.data,'desktop-gh','full detail keeps its original packed geometry');
 assert.equal(lite.scene.rtaMeshes.kgh__rta_lod_low.data,'phone-gh','the low proxy uses the simplified packed geometry');
 assert.equal(lite.scene.rtaMeshes.kg1.data,'desktop-g1');
 assert.deepEqual(lite.phone,{simplifiedMeshes:1,trianglesBefore:100,trianglesAfter:40,pairedLodObjects:1,pairedLodMeshes:1,imagesResized:0,plantsLighter:1,geometriesLeftOut:1});
});

test('layout and road scene tags protect their geometry from mobile simplification',async()=>{
 const g=new THREE.PlaneGeometry(40,30,80,60);
 const layout={userData:{road_object:{scene_role:'layout'}}},mesh={parent:layout,userData:{}};
 const road={userData:{rta_system_road:true}},roadMesh={parent:road,userData:{}};
 assert.equal(keepGeometryForPhone(g,[mesh]),true);
 assert.equal(keepGeometryForPhone(g,[roadMesh]),true);
 assert.equal(keepGeometryForPhone(g,[{userData:{}}]),false);
 const pending=new Map([['terrain',{geometry:g,worldScale:1,reorder:true,keep:keepGeometryForPhone(g,[mesh])}]]);
 const packed=await packPhoneMeshes(THREE,pending);
 assert.deepEqual(Object.keys(packed.packs),[],'terrain is excluded from mobile mesh simplification');
});

test('layout and road material texture references are found and protected from phone resizing',async()=>{
 const scene={object:{uuid:'root',children:[{uuid:'site',material:'mat',userData:{road_object:{scene_role:'layout'}}}]},
  materials:[{uuid:'mat',map:'tex'}],textures:[{uuid:'tex',image:'img'}],images:[{uuid:'img',url:'data:image/jpeg;base64,AAAA'}]};
 assert.deepEqual([...protectedExportImageIds(scene)],['img']);
 const state={scene:{...scene,geometries:[]}};
 const lite=await lightenForPhone(state,null);
 assert.equal(lite.scene.images[0].url,scene.images[0].url,'layout image stays at its source resolution');
 assert.equal(lite.phone.imagesResized,0);
});

test('a plant with one level keeps it',async()=>{
 const one={uuid:'t',type:'Group',userData:{rta_foliage:{height:2}},children:[{uuid:'l0',type:'Group',name:'LOD0',children:[{uuid:'m',type:'Mesh',geometry:'g0'}]}]};
 const lite=await lightenForPhone({scene:{object:{uuid:'r',type:'Scene',children:[one]},geometries:[{uuid:'g0'}],images:[]}},null);
 assert.deepEqual(lite.scene.object.children[0].children.map(c=>c.name),['LOD0']);assert.equal(lite.phone.plantsLighter,0);
});

test('phone memory estimate grows with the file',()=>{
 assert(phoneMemoryMB(10*1048576)<phoneMemoryMB(100*1048576));assert(phoneMemoryMB(0)>0);
});

test('lazy picking builds a mesh index only when a ray reaches it, with the same hits',async()=>{
 const make=x=>{const m=new THREE.Mesh(new THREE.PlaneGeometry(10,10,64,64),new THREE.MeshBasicMaterial());m.position.x=x;m.updateMatrixWorld(true);return m;};
 const near=make(0),far=make(100),root=new THREE.Group();root.add(near,far);root.updateMatrixWorld(true);
 const ray=new THREE.Raycaster(new THREE.Vector3(1,2,10),new THREE.Vector3(0,0,-1));
 const expected=ray.intersectObjects([near,far],false)[0];
 assert.equal(await accelerateWebPicking(root,bvh,{lazy:true}),0);
 assert(!near.geometry.boundsTree&&!far.geometry.boundsTree,'nothing built at load');
 const actual=ray.intersectObjects([near,far],false)[0];
 assert(actual.point.distanceTo(expected.point)<1e-9);assert.equal(actual.object,near);
 assert(near.geometry.boundsTree,'built when reached');assert(!far.geometry.boundsTree,'never reached, never built');
});

test('reading with release gives the same scene, removes each part and reports progress',async()=>{
 const {readWebState}=await import('../road_texture/ui/web-state.js');const {buildWebHTMLBlob}=await import('../road_texture/ui/web-export.js');
 const state={format:'road-agent-web',version:1,scene:{object:{children:[]}},values:Array.from({length:60000},(_,i)=>i*1.5),text:'x'.repeat(200000)};
 const html=await (await buildWebHTMLBlob(state,{})).text();
 const page=release=>{const removed=[];const scripts=new Map([...html.matchAll(/<script\b[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/script>/g)].map(m=>[m[1],{textContent:m[2],remove(){removed.push(m[1]);scripts.delete(m[1]);}}]));return {doc:{getElementById:id=>scripts.get(id)},removed,scripts};};
 const plain=page(),kept=await readWebState(plain.doc);
 const freed=page(),shares=[],read=await readWebState(freed.doc,f=>shares.push(f),{release:true});
 assert.deepEqual(read,kept);assert.equal(plain.removed.length,0);
 assert(freed.removed.length>0&&freed.removed.every(id=>id.startsWith('road-payload-')));assert(![...freed.scripts.keys()].some(id=>id.startsWith('road-payload-')));
 assert.equal(shares.at(-1),1);assert(shares.every((f,i)=>!i||f>=shares[i-1]));
});

test('unpacking with release decodes the same meshes, a mesh shared by two geometries included',async()=>{
 const {packGeometry,unpackMeshes}=await import('../road_texture/ui/mesh-pack.js');
 const packed=await packGeometry(new THREE.PlaneGeometry(10,10,80,80));assert(packed);
 const json=()=>({geometries:[{uuid:'a',userData:{rtaMesh:'k'}},{uuid:'b',userData:{rtaMesh:'k'}}],rtaMeshes:{k:{...packed}}});
 const plain=await unpackMeshes(json()),source=json(),progress=[],freed=await unpackMeshes(source,f=>progress.push(f),{release:true});
 assert.deepEqual(freed,plain);assert.equal(freed.geometries[1].data,freed.geometries[0].data);assert.equal(source.rtaMeshes,undefined);
});

test('paired LOD skips instanced and skinned object roots',async()=>{
 const object={uuid:'instance',type:'InstancedMesh',name:'Repeated assets',geometry:'g',material:'m',userData:{road_object:{id:'repeated'}}};
 const state={scene:{object:{uuid:'root',type:'Scene',children:[object]},geometries:[{uuid:'g',type:'BufferGeometry',userData:{rtaMesh:'mesh'}}],rtaMeshes:{mesh:{data:'full'}},images:[]}};
 const lite=await lightenForPhone(state,{packs:{mesh:{data:'simplified'}},before:100,after:25});
 assert.equal(lite.phone.pairedLodObjects,0);
 assert.equal(lite.scene.object.children[0].type,'InstancedMesh');
 assert.equal(lite.scene.object.children[0].userData.road_object.id,'repeated');
 assert.equal(lite.scene.rtaMeshes.mesh.data,'simplified','unsupported roots retain the existing phone simplification path');
});
