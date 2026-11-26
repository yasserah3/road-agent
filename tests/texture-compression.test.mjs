import test from 'node:test';import assert from 'node:assert/strict';
import {textureCompressionPlan,LIGHT_MAP_MODE} from '../road_texture/ui/texture-compression-plan.js';
import {compressStateTextures} from '../road_texture/ui/texture-compression.js';
const url=seed=>'data:image/png;base64,'+seed.repeat(40000);
function fixture(source=url('A')){return {scene:{object:{},images:[{uuid:'image',url:source}],textures:[{uuid:'texture',image:'image',flipY:true,repeat:[3,4],offset:[.1,.2]}],materials:[{uuid:'mat',map:'texture'}]}};}
test('compression classifies colour and normal maps, preserves height data, and resolves floor images',()=>{
 const state=fixture();state.scene.materials[0].normalMap='texture';let plan=textureCompressionPlan(state);assert.equal(plan[0].mode,'uastc');assert.equal(plan[0].normal,true);assert.equal(plan[0].flipY,true);
 state.scene.materials[0].userData={surface_relief:{channel:3}};assert.equal(textureCompressionPlan(state)[0].eligible,false);
 const floor=fixture(url('B')).scene;floor.images[0].url='floor-image:shared';state.floorImages={shared:url('B')};state.floorCatalog={building:{floors:[{scene:floor}]}};plan=textureCompressionPlan(state);assert(plan.some(p=>p.targets[0].floor==='shared'&&p.eligible));
});
test('layout textures receive a 2K minimum while ordinary textures keep the selected limit',()=>{
 const state=fixture();state.scene.object={uuid:'root',type:'Scene',children:[{uuid:'layout',type:'Mesh',material:'mat',userData:{road_object:{id:'site',scene_role:'layout'}}}]};
 const plan=textureCompressionPlan(state,{maxSize:1024});assert.equal(plan[0].preserveDetail,true);assert.equal(plan[0].maxSize,2048);
 const ordinary=fixture();assert.equal(textureCompressionPlan(ordinary,{maxSize:1024})[0].maxSize,undefined);
 const road=fixture();road.scene.object={uuid:'root',type:'Scene',children:[{uuid:'road',type:'Mesh',material:'mat',userData:{rta_system_road:true}}]};
 const roadPlan=textureCompressionPlan(road,{maxSize:1024});assert.equal(roadPlan[0].preserveDetail,true);assert.equal(roadPlan[0].maxSize,2048);
});

test('worker output is cached, UV transforms survive, and originals remain when not worthwhile',async()=>{
 const originalWorker=globalThis.Worker;let calls=0;
 globalThis.Worker=class{postMessage({id}){calls++;setTimeout(()=>this.onmessage({data:{id,bytes:new Uint8Array(100),width:512,height:512,elapsed:1}}),0);}terminate(){}};
 try{const a=fixture(url('C')),b=fixture(url('C')),original=a.scene.images[0].url;
  const cold=await compressStateTextures(a,{minSavings:0}),warm=await compressStateTextures(b,{minSavings:0});assert.equal(calls,1);assert.equal(cold.compressed,1);assert.equal(warm.cacheHits,1);assert(a.scene.images[0].url.startsWith('data:image/ktx2;'));assert.equal(a.scene.textures[0].flipY,false);assert.deepEqual(a.scene.textures[0].repeat,[3,4]);assert.deepEqual(a.scene.textures[0].offset,[.1,.2]);
  const small=fixture(original);const report=await compressStateTextures(small,{quality:'small'});assert.equal(report.compressed,0);assert.equal(small.scene.images[0].url,original);assert.equal(small.scene.textures[0].flipY,true);
 }finally{globalThis.Worker=originalWorker;}
});
test('zero time budget and user skip do not start encoding or break an export',async()=>{
 const originalWorker=globalThis.Worker;globalThis.Worker=class{constructor(){throw new Error('Must not encode');}};
 try{for(const options of [{budgetMs:-1},{cancelled:()=>true}]){const state=fixture(url('D')),before=state.scene.images[0].url;const report=await compressStateTextures(state,options);assert.equal(state.scene.images[0].url,before);assert.equal(report.compressed,0);assert.equal(report.skipped,1);}}finally{globalThis.Worker=originalWorker;}
});
test('an in-flight encode cannot extend the export deadline or mutate the returned snapshot later',async()=>{
 const originalWorker=globalThis.Worker;globalThis.Worker=class{postMessage({id}){setTimeout(()=>this.onmessage({data:{id,bytes:new Uint8Array(100),width:512,height:512,elapsed:50}}),50);}terminate(){}};
 try{const {compressStateTextures:bounded}=await import('../road_texture/ui/texture-compression.js?budget-test'),state=fixture(url('E')),before=state.scene.images[0].url,start=performance.now();
  const cold=await bounded(state,{budgetMs:2,minSavings:0});assert(performance.now()-start<250);assert.equal(cold.compressed,0);assert.equal(state.scene.images[0].url,before);
  await new Promise(resolve=>setTimeout(resolve,80));assert.equal(state.scene.images[0].url,before);const next=fixture(before),warm=await bounded(next,{minSavings:0});assert.equal(warm.cacheHits,1);assert.equal(warm.compressed,1);
 }finally{globalThis.Worker=originalWorker;}
});
test('colour textures keep near-original quality by default; the smallest setting uses ETC1S',()=>{
 const state=fixture(url('F'));
 const high=textureCompressionPlan(state)[0],small=textureCompressionPlan(state,{quality:'small'})[0];
 assert.equal(high.mode,'uastc');assert.equal(high.srgb,true,'colour stays sRGB in UASTC');
 assert.equal(small.mode,'etc1s');assert.equal(small.srgb,true);
 state.scene.materials[0].roughnessMap='texture';const data=textureCompressionPlan(state,{quality:'small'})[0];
 assert.equal(data.mode,'uastc');assert.equal(data.srgb,false,'data maps stay linear');
});

test('phone light maps stay sRGB during KTX2 compression while numeric maps stay linear',()=>{
 const state=fixture();
 state.scene.materials[0]={uuid:'mat',lightMap:'texture'};
 const light=textureCompressionPlan(state)[0];
 assert.equal(light.mode,LIGHT_MAP_MODE);
 assert.equal(light.mips,false,'light maps are drawn without mipmaps: none are made');
 assert.equal(light.maxSize,8192,'a ground light map keeps its size (2048 or 4096 px)');
 assert.equal(light.srgb,true,'phone-bake canvas pixels were converted to sRGB before export');
 const data=fixture();
 data.scene.materials[0]={uuid:'mat',roughnessMap:'texture'};
 const roughness=textureCompressionPlan(data)[0];
 assert.equal(roughness.mode,'uastc');
 assert.equal(roughness.srgb,false,'roughness remains linear data');
});

test('high quality compresses every texture, even when its JPEG is smaller; smallest keeps the smaller original',async()=>{
 const originalWorker=globalThis.Worker;globalThis.Worker=class{postMessage({id,rdo}){setTimeout(()=>this.onmessage({data:{id,bytes:new Uint8Array(400000),width:512,height:512,elapsed:1,rdo}}),0);}terminate(){}};
 try{const {compressStateTextures:fresh}=await import('../road_texture/ui/texture-compression.js?high-test'),high=fixture(url('G')),report=await fresh(high);assert.equal(report.quality,'high');assert.equal(report.compressed,1);assert(high.scene.images[0].url.startsWith('data:image/ktx2;'));assert(report.afterBytes>report.beforeBytes,'larger on disk, kept compressed');
  const small=fixture(url('H')),before=small.scene.images[0].url,r2=await fresh(small,{quality:'small'});assert.equal(r2.compressed,0);assert.equal(small.scene.images[0].url,before);
  assert.equal(textureCompressionPlan(fixture(url('I')))[0].rdo,.5);assert.equal(textureCompressionPlan(fixture(url('I')),{quality:'small'})[0].rdo,0);
 }finally{globalThis.Worker=originalWorker;}
});
