import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {createSkyScheduler,setupWebLighting,skyWorkerSource} from '../road_texture/ui/web-lighting.js';

test('sky worker keeps only the latest pending calculation and reuses computed elevations',async()=>{
 const instances=[];class Worker{constructor(url,options){this.url=url;this.options=options;this.sent=[];instances.push(this);}postMessage(data){this.sent.push(data);}terminate(){this.closed=true;}finish(value){this.onmessage({data:{id:this.sent.at(-1).id,maps:value}});}}
 const sources=[],jobs=createSkyScheduler({source:'sky module',moduleURL:s=>{sources.push(s);return 'blob:local'+sources.length;},WorkerClass:Worker});
 const args=elevation=>({elevation,azimuth:0,width:256,height:128,discScale:.001});
 const a=jobs.request(args(1)),b=jobs.request(args(2)),c=jobs.request(args(3));assert.equal(await b,null);assert.equal(instances.length,1);const worker=instances[0];assert.equal(worker.sent.length,1);
 assert.equal(sources.length,1);assert(sources[0].includes('maps.plain.buffer,maps.disc.buffer'));assert.equal(worker.options.type,'classic');assert(!sources[0].includes('import {'));
 worker.finish({name:'day'});assert.equal((await a).name,'day');assert.equal(worker.sent.length,2);assert.equal(worker.sent[1].elevation,3);
 worker.finish({name:'dawn'});assert.equal((await c).name,'dawn');assert.equal((await jobs.request(args(1))).name,'day');assert.equal(worker.sent.length,2);
 jobs.dispose();assert(worker.closed);
});

test('worker failure keeps errors asynchronous and permits retry without a synchronous fallback',async()=>{
 const instances=[];class Worker{constructor(){instances.push(this);}postMessage(data){this.data=data;}terminate(){this.closed=true;}}
 const jobs=createSkyScheduler({source:'x',moduleURL:()=>'',WorkerClass:Worker});
 const a=jobs.request({elevation:1}),b=jobs.request({elevation:2});const checks=Promise.all([assert.rejects(a,/current sky has been kept/),assert.rejects(b,/current sky has been kept/)]);
 instances[0].onerror({preventDefault(){}});await checks;assert(instances[0].closed);
 const retry=jobs.request({elevation:3});assert.equal(instances.length,2);instances[1].onmessage({data:{id:instances[1].data.id,maps:{ok:true}}});assert((await retry).ok);jobs.dispose();
 const unavailable=createSkyScheduler({source:'x',moduleURL:()=>'',WorkerClass:null});await assert.rejects(unavailable.request({}),/background/);unavailable.dispose();
});

test('physical bearing rotates cached sky and preset changes reuse textures while stale work is ignored',async()=>{
 const before=globalThis.document,nodes=new Map();const node=id=>{if(!nodes.has(id))nodes.set(id,{value:'',textContent:'',setAttribute(){},appendChild(){}});return nodes.get(id);};
 const buttons=['day','dawn','night','saved'].map(mode=>({dataset:{lightTime:mode}}));
 globalThis.document={getElementById:node,querySelectorAll:()=>buttons,querySelector:selector=>buttons.find(b=>selector.includes('"'+b.dataset.lightTime+'"')),createElement:tag=>tag==='canvas'?{getContext:()=>({createLinearGradient:()=>({addColorStop(){}}),fillRect(){}})}:{}};
 const calls=[],deferred=[];const scheduler={request:args=>{calls.push(args);return new Promise(resolve=>deferred.push(resolve));},dispose(){}};
 const maps=()=>({width:2,height:1,plain:new Uint16Array(8),disc:new Uint16Array(8),sun:{color:[1,.9,.8],irradiance:2},skyIrradiance:[1,1,1],horizon:[.2,.3,.4]});
 try{
  const scene=new THREE.Scene(),sun=new THREE.DirectionalLight();sun.position.set(10,20,30);scene.add(sun,sun.target,new THREE.HemisphereLight());
  const lighting=await setupWebLighting({THREE,scene,renderer:{toneMappingExposure:1},camera:new THREE.PerspectiveCamera(),controls:{},data:{},libs:{},moduleURL:()=>assert.fail('Use injected background scheduler'),skyScheduler:scheduler});
  const pendingDay=lighting.selectSky('physical');assert.equal(calls.length,1);assert.equal(calls[0].azimuth,0);assert(node('lightingStatus').textContent.includes('Updating sky'));
  deferred.shift()(maps());await pendingDay;const day=scene.environment;
  node('sunAzimuth').value='90';node('sunAzimuth').oninput();assert.equal(calls.length,1);assert.equal(scene.environment,day);assert.equal(scene.backgroundRotation.y,-Math.PI/2);
  const direction=sun.position.clone().sub(sun.target.position).normalize();assert(direction.x>0&&Math.abs(direction.z)<1e-8);
  buttons.find(b=>b.dataset.lightTime==='dawn').onclick();assert.equal(calls.length,2);
  buttons.find(b=>b.dataset.lightTime==='night').onclick();const night=scene.environment;assert.notEqual(night,day);assert.equal(node('sunPowerLabel').textContent,'Moon strength');
  deferred.shift()(maps());await Promise.resolve();await Promise.resolve();assert.equal(scene.environment,night);
  buttons.find(b=>b.dataset.lightTime==='day').onclick();assert.equal(scene.environment,day);assert.equal(calls.length,2);
  // the dawn sky made while night was chosen is kept (stale for that click, not thrown away): used again, no new request
  buttons.find(b=>b.dataset.lightTime==='dawn').onclick();assert.equal(calls.length,2);const dawn=scene.environment;assert.notEqual(dawn,day);
  buttons.find(b=>b.dataset.lightTime==='night').onclick();buttons.find(b=>b.dataset.lightTime==='dawn').onclick();assert.equal(scene.environment,dawn);assert.equal(calls.length,2);
  lighting.dispose();
 }finally{globalThis.document=before;}
});

test('standalone worker contains the real sky implementation and runs with no module loader',async()=>{
 const {readFile}=await import('node:fs/promises'),{Worker}=await import('node:worker_threads');
 const source=await readFile(new URL('../road_texture/ui/sky_blender.js',import.meta.url),'utf8'),script=skyWorkerSource(source);
 assert(!/^\s*(import\s|export\s)/m.test(script));assert(!script.includes('importScripts('));new Function(script);
 const shim="const {parentPort}=require('node:worker_threads');globalThis.self={postMessage:(data,buffers)=>parentPort.postMessage(data,buffers)};parentPort.on('message',data=>self.onmessage({data}));\n";
 const worker=new Worker(shim+script,{eval:true});
 let heartbeat=false;const alive=new Promise(resolve=>setTimeout(()=>{heartbeat=true;resolve();},0));
 try{
  const result=new Promise((resolve,reject)=>{worker.once('message',resolve);worker.once('error',reject);});
  worker.postMessage({id:7,elevation:.9,azimuth:0,width:8,height:4,discScale:.001});await alive;
  const reply=await result;assert(heartbeat);assert.equal(reply.id,7);assert.equal(reply.maps.width,8);assert.equal(reply.maps.plain.length,128);assert(reply.maps.sun.irradiance>0);
 }finally{await worker.terminate();}
});
