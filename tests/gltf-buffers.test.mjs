import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {accessorSpan,bufferViewAccessors,checkedBufferView} from '../road_texture/ui/gltf-buffers.js';

// Resolve the browser's existing import map for the actual bundled loader in Node.
registerHooks({resolve(specifier, context, next) {
  if (specifier === 'three') return next(new URL('../road_texture/ui/vendor/three/three.module.min.js',import.meta.url).href,context);
  if (specifier.startsWith('three/addons/')) return next(new URL('../road_texture/ui/vendor/three/addons/'+specifier.slice(13),import.meta.url).href,context);
  return next(specifier,context);
}});
const {GLTFLoader} = await import('../road_texture/ui/gltf-loader.js');

function fixture(count = 29353) {
  const stride = 24, positionBytes = (count - 1) * stride + 12, indexCount = Math.floor(count / 3) * 3;
  const bytes = new ArrayBuffer(positionBytes + indexCount * 2), view = new DataView(bytes);
  for (let i = 0; i < count; i++) {
    view.setFloat32(i*stride,(i%173)*.1,true);
    view.setFloat32(i*stride+4,1,true);
    view.setFloat32(i*stride+8,Math.floor(i/173)*.1,true);
  }
  new Uint16Array(bytes,positionBytes,indexCount).forEach((_,i,a)=>a[i]=i);
  const json = {asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],
    meshes:[{primitives:[{attributes:{POSITION:0},indices:1}]}],buffers:[{byteLength:bytes.byteLength}],
    bufferViews:[{buffer:0,byteOffset:0,byteLength:positionBytes,byteStride:stride},{buffer:0,byteOffset:positionBytes,byteLength:indexCount*2}],
    accessors:[{bufferView:0,componentType:5126,type:'VEC3',count,min:[0,1,0],max:[17.2,1,Math.floor((count-1)/173)*.1]},
      {bufferView:1,componentType:5123,type:'SCALAR',count:indexCount}]};
  return {json,bytes,count,indexCount};
}
function glb({json,bytes}) {
  const text = new TextEncoder().encode(JSON.stringify(json)), size = Math.ceil(text.length/4)*4, binarySize=Math.ceil(bytes.byteLength/4)*4;
  const out = new ArrayBuffer(28+size+binarySize), header = new DataView(out);
  for (const [offset,value] of [[0,0x46546c67],[4,2],[8,out.byteLength],[12,size],[16,0x4e4f534a],[20+size,binarySize],[24+size,0x004e4942]]) header.setUint32(offset,value,true);
  new Uint8Array(out,20,size).fill(32);new Uint8Array(out,20,text.length).set(text);new Uint8Array(out,28+size,bytes.byteLength).set(new Uint8Array(bytes));
  return out;
}

test('short final interleaved stride loads through the real Three.js loader without changing vertices',async()=>{
  const source=fixture(),original=new Uint8Array(source.bytes).slice();
  // The previous loader allocated count * stride / 4 = 176118 floats here.
  assert.equal(source.count*24/4,176118);
  const loaded=await new GLTFLoader().parseAsync(glb(source),'');
  const mesh=loaded.scene.children[0],position=mesh.geometry.attributes.position;
  assert.equal(position.count,source.count);assert.equal(mesh.geometry.index.count,source.indexCount);
  for(const i of [0,1,100,source.count-1]) {
    assert(Math.abs(position.getX(i)-(i%173)*.1)<1e-5);assert.equal(position.getY(i),1);
    assert(Math.abs(position.getZ(i)-Math.floor(i/173)*.1)<1e-5);
  }
  assert.deepEqual(new Uint8Array(source.bytes),original,'padding never changes the source or the following index data');
  assert.equal(mesh.geometry.index.getX(source.indexCount-1),source.indexCount-1);
});

test('incomplete geometry is rejected with accessor and byte counts, never padded into invented vertices',async()=>{
  const source=fixture();source.json.accessors[1].count=176118;
  await assert.rejects(new GLTFLoader().parseAsync(glb(source),''),/GLB accessor 1 needs 352236 bytes.*58704.*incomplete/);
  const {json,bytes}=fixture(3);json.bufferViews[0].byteLength-=4;
  assert.throws(()=>checkedBufferView(json,0,bytes),/GLB accessor 0 needs 60 bytes.*56/);
});

test('packed views, offsets and shared interleaved attributes keep their exact data',()=>{
  const json={buffers:[{byteLength:68}],bufferViews:[{buffer:0,byteOffset:4,byteLength:64,byteStride:24}],accessors:[
    {bufferView:0,byteOffset:0,type:'VEC3',componentType:5126,count:2},
    {bufferView:0,byteOffset:12,type:'VEC3',componentType:5126,count:2},
    {bufferView:0,byteOffset:48,type:'VEC3',componentType:5126,count:1}]};
  const buffer=new Uint8Array(68);for(let i=0;i<buffer.length;i++)buffer[i]=i;
  const out=new Uint8Array(checkedBufferView(json,0,buffer.buffer));
  assert.equal(out.length,72);assert.deepEqual(out.slice(0,64),buffer.slice(4));assert(out.slice(64).every(v=>v===0));
  delete json.bufferViews[0].byteStride;json.accessors=[{bufferView:0,type:'VEC3',componentType:5126,count:5}];
  assert.deepEqual(new Uint8Array(checkedBufferView(json,0,buffer.buffer)),buffer.slice(4));
});

test('view bounds and sparse data are checked against their declared buffers',()=>{
  const json={buffers:[{byteLength:12}],bufferViews:[{buffer:0,byteOffset:4,byteLength:12}],accessors:[]};
  assert.throws(()=>checkedBufferView(json,0,new ArrayBuffer(16)),/buffer view 0 extends beyond/);
  const sparse={buffers:[{byteLength:16}],bufferViews:[{buffer:0,byteLength:4},{buffer:0,byteOffset:4,byteLength:12}],accessors:[
    {componentType:5126,type:'VEC3',count:3,sparse:{count:1,indices:{bufferView:0,componentType:5121},values:{bufferView:1}}}]};
  const refs=bufferViewAccessors(sparse);assert.equal(refs.get(1)[0].accessor.count,1);
  sparse.bufferViews[1].byteLength=8;
  assert.throws(()=>checkedBufferView(sparse,1,new ArrayBuffer(16)),/sparse values needs 12 bytes/);
});

test('matrix spans account for the column alignment without demanding trailing padding',()=>{
  assert.equal(accessorSpan({type:'MAT3',componentType:5121,count:2},{byteLength:23}).end,23);
  assert.throws(()=>accessorSpan({type:'VEC3',componentType:5126,count:2},{byteStride:8,byteLength:32}),/stride/);
  assert.throws(()=>accessorSpan({type:'VEC3',componentType:5126,count:1},{byteStride:1e10,byteLength:12}),/stride/);
});
