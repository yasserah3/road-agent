import test from 'node:test';import assert from 'node:assert/strict';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {retainEncodedTextures,preserveExportTextures} from '../road_texture/ui/export-textures.js';
import {captureWebScene,packWebMeshes,unpackMeshes} from '../road_texture/ui/web-export.js';

test('texture export selects the smaller encoding and shares identical decoded images',()=>{
 const png='data:image/png;base64,'+'A'.repeat(100),large='data:image/jpeg;base64,'+'B'.repeat(500),small='data:image/jpeg;base64,'+'C'.repeat(20);
 const make=url=>{const texture=new THREE.Texture({width:4,height:4});texture.source.rtaEncodedURL=url;texture.source.toJSON=()=>({uuid:texture.source.uuid,url:png});return new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial({map:texture}));};
 const root=new THREE.Group();root.add(make(large),make(small));preserveExportTextures(THREE,root);const saved=root.toJSON();
 assert.equal(saved.images.length,1);assert.equal(saved.images[0].url,small);assert.equal(saved.textures[0].image,saved.textures[1].image);
 const only=make(large);preserveExportTextures(THREE,only);assert.equal(only.toJSON().images[0].url,png);
});

test('embedded JPEG bytes survive export without a PNG/canvas conversion or live mutation',async()=>{
 const texture=new THREE.Texture({width:1024,height:1024}),bytes=new Uint8Array([255,216,255,217]);
 await retainEncodedTextures({associations:new Map([[texture,{textures:0}]]),json:{textures:[{source:0}],images:[{bufferView:0,mimeType:'image/jpeg'}]},getDependency:async()=>bytes.buffer});
 const mesh=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial({map:texture}));
 const source=texture.source,original=source.toJSON,copy=mesh.clone();preserveExportTextures(THREE,copy);
 const json=copy.toJSON();assert.equal(json.images[0].url,'data:image/jpeg;base64,/9j/2Q==');
 assert.equal(texture.source,source);assert.equal(source.toJSON,original);assert.notEqual(copy.material,mesh.material);
});

test('missing glTF texture associations do not abort scene loading',async()=>{
 const texture=new THREE.Texture({width:2,height:2});
 await assert.doesNotReject(()=>retainEncodedTextures({associations:new Map([[texture,undefined]]),json:{}}));
 await assert.doesNotReject(()=>retainEncodedTextures({associations:new Map([[texture,{}]]),json:{textures:[]}}));
 await assert.doesNotReject(()=>retainEncodedTextures({associations:new Map([[texture,{textures:0}]]),json:{textures:[{source:0}],images:[]}}));
});

test('near-flat city height differences survive export quantization',async()=>{
 const values=[];for(let i=0;i<129;i++)values.push(i*10,i%2?.0001:0,(i%3)*20);
 const geometry=new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(values,3));
 const mesh=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial()),scene=new THREE.Scene();scene.add(mesh);
 const state=captureWebScene(THREE,{scene,world:mesh,camera:new THREE.PerspectiveCamera(),controls:{target:new THREE.Vector3()},renderer:{toneMappingExposure:1}});
 await packWebMeshes(state);const packed=Object.values(state.scene.rtaMeshes)[0],position=packed.attributes.find(a=>a.name==='position');
 assert(position.steps[1]<position.steps[0]/1000);
 const restored=await new THREE.ObjectLoader().parseAsync(await unpackMeshes(structuredClone(state.scene)));
 const p=restored.children[0].geometry.attributes.position;let raised=0;for(let i=0;i<p.count;i++)if(p.getY(i)>.00009)raised++;
 assert(raised>0,'the raised surface must not collapse onto y=0');
});
