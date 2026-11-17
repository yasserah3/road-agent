import test from 'node:test';import assert from 'node:assert/strict';import * as T from '../road_texture/ui/vendor/three/three.module.min.js';import {applyOriginalMaterialValues} from '../road_texture/ui/original-material-values.js';
test('tiling updates reuse geometry and image sources and isolate neighboring objects',()=>{
 const root=new T.Group(),geometry=new T.BoxGeometry(),material=new T.MeshStandardMaterial();geometry.clone=()=>{throw new Error('Geometry must not be cloned');};material.userData.original_material={key:'original'};material.map=new T.DataTexture(new Uint8Array([255,255,255,255]),1,1);
 const a=new T.Mesh(geometry,material),b=new T.Mesh(geometry,material);a.userData.road_object={object_id:'a'};b.userData.road_object={object_id:'b'};root.add(a,b);
 const values={tile_x:3,tile_y:2,base_color:[1,1,1,1],roughness:.5,metallic:0,emissive:[0,0,0],normal_scale:1,occlusion_strength:1,alpha_mode:'OPAQUE',double_sided:true};
 assert.equal(applyOriginalMaterialValues(T,root,{objectId:'a',originalKey:'original',values}),1);assert.equal(a.geometry,geometry);assert.equal(a.material.map.source,material.map.source);assert.equal(b.material,material);assert.deepEqual(a.material.map.repeat.toArray(),[3,2]);
 const texture=a.material.map,version=texture.version;applyOriginalMaterialValues(T,root,{objectId:'a',originalKey:'original',values:{...values,tile_x:.5}});assert.equal(a.material.map,texture);assert.equal(texture.version,version);assert.deepEqual(texture.repeat.toArray(),[.5,2]);
});
