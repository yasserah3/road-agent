import test from 'node:test';import assert from 'node:assert/strict';import {packageResourceCache} from '../road_texture/ui/package-resource-cache.js';
const manifest={cacheKey:'one',initial:'initial',resources:{image:{kind:'images',path:'image'},geometry:{kind:'geometries',path:'geometry'}},sizes:{geometry:100}};
function fixture(){const saved=new Map(),buttons=[],folder={};const factory=()=>({restore:async()=>folder,read:async(_,key)=>saved.get(key),write:async(_,key,value)=>{saved.set(key,structuredClone(value));return {saved:true};},choose:async()=>folder});return {saved,buttons,factory,doc:{createElement:()=>({dataset:{}}),querySelector:()=>({append:b=>buttons.push(b)})},env:{location:{origin:'http://localhost',pathname:'/scene.html'}}};}
test('folder cache reuses small records while large image data stays outside its bounded files',async()=>{
 const f=fixture();let loads=0;const load=async()=>{loads++;return {value:{mesh:'geometry'}};};let cache=await packageResourceCache(f.doc,manifest,f.factory,f.env);
 await cache.read('geometry',load);await cache.read('image',load);await cache.finish();assert.equal(loads,2);assert.equal(cache.stats().records,1);
 cache=await packageResourceCache(f.doc,manifest,f.factory,f.env);await cache.read('geometry',load);await cache.read('image',load);assert.equal(loads,3);assert.equal(cache.stats().hits,1);
 const newer=await packageResourceCache(f.doc,{...manifest,cacheKey:'changed'},f.factory,f.env);await newer.read('geometry',load);assert.equal(loads,4);
});
test('oversized records are skipped and a folder write error stays visible',async()=>{
 const f=fixture(),factory=()=>({...f.factory(),write:async()=>({saved:false,reason:'Disk full'})});const cache=await packageResourceCache(f.doc,manifest,factory,f.env);
 await cache.read('geometry',async()=>({value:'x'.repeat(600000)}));assert.equal(cache.stats().records,0);await cache.finish();assert.match(f.buttons.at(-1).textContent,/Disk full/);
});
