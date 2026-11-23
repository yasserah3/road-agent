import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {MeshoptSimplifier} from '../road_texture/ui/vendor/meshoptimizer/meshopt_simplifier.js';
import {simplifiedForPhone} from '../road_texture/ui/web-mobile-lite.js';

test('phone simplification passes every UV channel into the attribute error metric', async () => {
  await MeshoptSimplifier.ready;
  const geometry = new THREE.PlaneGeometry(100, 100, 72, 72);
  geometry.setAttribute('uv1', geometry.attributes.uv.clone());
  const originalCount = geometry.index.count;
  const simplifyWithAttributes = MeshoptSimplifier.simplifyWithAttributes;
  const simplifyPositionOnly = MeshoptSimplifier.simplify;
  let received = null;
  MeshoptSimplifier.simplifyWithAttributes = (...args) => {
    received = args;
    return [args[0].slice(0, args[7]), 0];
  };
  MeshoptSimplifier.simplify = () => {
    throw new Error('textured geometry must use attribute-aware simplification');
  };
  try {
    const reduced = simplifiedForPhone(THREE, geometry);
    assert(reduced, 'the test mesh produces a reduced phone geometry');
    assert(received, 'the attribute-aware simplifier was called');
    assert.equal(received[1].length, geometry.attributes.position.count * 3);
    assert.equal(received[2], 3, 'position stride');
    assert.equal(received[4], 7, 'normal, UV0 and UV1 are all included');
    assert.equal(received[3].length, geometry.attributes.position.count * 7);
    assert.equal(received[5].length, 7, 'one error weight per attribute component');
    assert(received[5].filter(weight => weight >= 10).length >= 4,
      'both UV channels receive texture-preservation weights');
    assert(reduced.index.count < originalCount);
    assert.equal(reduced.attributes.uv, geometry.attributes.uv, 'UV data remains attached to its original vertices');
    assert.equal(reduced.attributes.uv1, geometry.attributes.uv1, 'the second UV channel remains attached');
  } finally {
    MeshoptSimplifier.simplifyWithAttributes = simplifyWithAttributes;
    MeshoptSimplifier.simplify = simplifyPositionOnly;
    geometry.dispose();
  }
});


function mockMobileImageAPIs() {
  const names = ['createImageBitmap','OffscreenCanvas','FileReader','fetch'];
  const previous = Object.fromEntries(names.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  const bitmapCalls = [];
  globalThis.fetch = async () => ({blob: async () => new Blob([new Uint8Array([0xff,0xd8,0xff])], {type:'image/jpeg'})});
  globalThis.createImageBitmap = async (_blob, options = {}) => {
    bitmapCalls.push(options);
    return {width: options.resizeWidth || 4096, height: options.resizeHeight || 2048, close() {}};
  };
  globalThis.OffscreenCanvas = class {
    constructor(width,height){this.width=width;this.height=height;}
    getContext(){return {drawImage(){}};}
    async convertToBlob(){return new Blob([new Uint8Array([1])],{type:'image/jpeg'});}
  };
  globalThis.FileReader = class {
    readAsDataURL(){this.result='data:image/jpeg;base64,AQ==';this.onload?.();}
  };
  return {bitmapCalls,restore(){
    for(const name of names){
      if(previous[name])Object.defineProperty(globalThis,name,previous[name]);
      else delete globalThis[name];
    }
  }};
}

test('Original images option is respected by both mobile texture-resize paths', async () => {
  const {lightenForPhone} = await import('../road_texture/ui/web-mobile-lite.js');
  const mock = mockMobileImageAPIs(), original='data:image/jpeg;base64,AAAA';
  const state = {
    scene:{object:{children:[],userData:{}},geometries:[],images:[{uuid:'scene-texture',url:original}],textures:[],materials:[]},
    propertyImages:{building:original}
  };
  try {
    const lite=await lightenForPhone(state,null,()=>{},{maxImageSize:Infinity});
    assert.equal(lite.scene.images[0].url,original);
    assert.equal(lite.propertyImages.building,original);
    assert.equal(lite.phone.imagesResized,0);
    assert.equal(mock.bitmapCalls.length,2,'scene texture and building image both pass through the mobile image function');
    assert(mock.bitmapCalls.every(options=>options.resizeWidth===undefined),
      'Original images must never request a resized bitmap');
  } finally {mock.restore();}
});

test('the selected mobile maximum is applied to both texture and building images', async () => {
  const {lightenForPhone} = await import('../road_texture/ui/web-mobile-lite.js');
  const mock=mockMobileImageAPIs(),original='data:image/jpeg;base64,AAAA';
  const state={
    scene:{object:{children:[],userData:{}},geometries:[],images:[{uuid:'scene-texture',url:original}],textures:[],materials:[]},
    propertyImages:{building:original}
  };
  try{
    const lite=await lightenForPhone(state,null,()=>{},{maxImageSize:2048});
    const resized=mock.bitmapCalls.filter(options=>options.resizeWidth!==undefined);
    assert.deepEqual(resized.map(options=>[options.resizeWidth,options.resizeHeight]),[[2048,1024],[2048,1024]]);
    assert.equal(lite.phone.imagesResized,2);
    assert.equal(lite.scene.images[0].url,'data:image/jpeg;base64,AQ==');
    assert.equal(lite.propertyImages.building,'data:image/jpeg;base64,AQ==');
  } finally {mock.restore();}
});
