import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const ui=resolve(process.env.RTA_TEST_APP||'road_texture','ui');
const THREE=await import(pathToFileURL(resolve(ui,'vendor/three/three.module.min.js')));
const {createLocalMaterialEditor}=await import(pathToFileURL(resolve(ui,'local-materials.js')));
const source=await readFile(resolve(ui,'original-slot-editor.js'),'utf8');
const {originalSlotAdapter}=await import('data:text/javascript;base64,'+Buffer.from(source.split('\n').filter(line=>!line.includes("from './original-slot-api.js'")&&!line.includes("from './material-dialog-tasks.js'")).join('\n').replace("from 'three'","from "+JSON.stringify(pathToFileURL(resolve(ui,'vendor/three/three.module.min.js')).href))).toString('base64'));

function fixture(){
 const material=new THREE.MeshStandardMaterial({name:'Original concrete',roughness:.73,metalness:.12});material.color.setRGB(.123456,.4,.6);
 material.map=new THREE.DataTexture(new Uint8Array([120,130,140,255]),1,1);material.map.offset.set(.125,.25);material.map.repeat.set(2,3);material.map.channel=1;material.normalScale.set(1,-1);
 const a=new THREE.Group(),b=new THREE.Group(),geometry=new THREE.BoxGeometry(1,1,1);a.add(new THREE.Mesh(geometry,material));b.add(new THREE.Mesh(geometry,material));
 return {material,a,b,first:createLocalMaterialEditor(THREE,a),second:createLocalMaterialEditor(THREE,b)};
}
test('editing one original slot preserves a neighboring object and source texture inputs',async()=>{
 const f=fixture(),adapter=originalSlotAdapter(f.first,0),record=await adapter.read();
 await adapter.save({revision:record.revision,values:{...record.values,roughness:.21},maps:{}},[]);
 const edited=f.a.children[0].material;assert.notEqual(edited,f.material);assert.equal(edited.roughness,.21);assert.equal(f.b.children[0].material,f.material);assert.equal(f.material.roughness,.73);
 assert.equal(edited.map,f.material.map);assert.equal(edited.map.channel,1);assert.deepEqual(edited.map.repeat.toArray(),[2,3]);assert.equal(edited.color.r,.123456);assert.deepEqual(edited.normalScale.toArray(),[1,-1]);
 assert.equal(createLocalMaterialEditor(THREE,f.a),f.first);
 const exported=f.a.toJSON();const reopened=await new THREE.ObjectLoader().parseAsync(exported);assert.equal(reopened.children[0].material.roughness,.21);assert.equal(reopened.children[0].material.color.getHex(),edited.color.getHex());
});
test('removing a map affects only this object and session restore recovers the starting material',async()=>{
 const f=fixture(),adapter=originalSlotAdapter(f.first,0),record=await adapter.read();
 const edited=await adapter.save({revision:record.revision,values:record.values,maps:{base_color:null}},[]);
 assert.equal(f.a.children[0].material.map,null);assert.ok(f.b.children[0].material.map);
 await adapter.reset(edited.revision);assert.equal(f.a.children[0].material,f.material);assert.equal((await adapter.read()).values.roughness,.73);
});
test('local stale saves and invalid numeric values leave the material unchanged',async()=>{
 const f=fixture(),adapter=originalSlotAdapter(f.first,0),record=await adapter.read();
 await assert.rejects(adapter.save({revision:record.revision,values:{...record.values,roughness:7},maps:{}},[]),/range|allowed|Roughness|Material/i);assert.equal(f.a.children[0].material,f.material);
 await adapter.save({revision:record.revision,values:record.values,maps:{}},[]);
 await assert.rejects(adapter.save({revision:record.revision,values:record.values,maps:{}},[]),/changed/);
});
test('tiling clones textures per object and repeated saves do not compound the scale',async()=>{
 const f=fixture(),adapter=originalSlotAdapter(f.first,0);let record=await adapter.read();
 for(let i=0;i<2;i++){record=await adapter.save({revision:record.revision,values:{...record.values,tile_x:8,tile_y:4},maps:{}},[]);assert.deepEqual(f.a.children[0].material.map.repeat.toArray(),[16,12]);assert.deepEqual(f.material.map.repeat.toArray(),[2,3]);assert.notEqual(f.a.children[0].material.map,f.material.map);}
 await adapter.reset(record.revision);assert.equal(f.a.children[0].material.map,f.material.map);
});
