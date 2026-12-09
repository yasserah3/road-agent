import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {animateFloorCamera,floorLift,setupWebFloors} from '../road_texture/ui/web-floors.js';

test('lift keeps the upper slice intact while rising, then fades, without altering source assets',()=>{
 const mesh=new THREE.Mesh(new THREE.BoxGeometry(8,12,6),new THREE.MeshStandardMaterial({opacity:.8}));mesh.position.set(10,6,4);mesh.updateMatrixWorld();
 let disposed=false;mesh.geometry.addEventListener('dispose',()=>disposed=true);
 const lift=floorLift(THREE,[mesh],6,3),copy=lift.root.children[0];
 assert.equal(copy.geometry,mesh.geometry);assert.notEqual(copy.material,mesh.material);assert.equal(copy.matrix.elements[12],10);
 lift.update(.2);assert(lift.root.position.y>0);assert.equal(copy.material.opacity,.8);
 const plane=copy.material.clippingPlanes.at(-1);assert.equal(plane.distanceToPoint(new THREE.Vector3(0,6+lift.root.position.y,0)),0);
 lift.update(.6);assert(copy.material.opacity>0&&copy.material.opacity<.8);assert.equal(mesh.position.y,6);assert.equal(mesh.material.transparent,false);
 lift.update(1);assert.equal(copy.material.opacity,0);assert.equal(lift.root.position.y,2.7);lift.reveal(.5,2);assert.equal(copy.material.opacity,.4);assert.equal(lift.root.position.y,1);lift.dispose();assert(!disposed);mesh.visible=false;const reveal=floorLift(THREE,[mesh],-1,0);assert(reveal.root.children[0].visible);assert.equal(mesh.visible,false);reveal.dispose();
});

test('camera and floor reveal share easing with zero start/end velocity and cancellation stops both',async()=>{
 const camera=new THREE.PerspectiveCamera(),controls={target:new THREE.Vector3()},queue=[],updates=[];
 const args={camera,controls,position:new THREE.Vector3(100,30,0),target:new THREE.Vector3(5,0,0),duration:1000,now:()=>0,frame:fn=>queue.push(fn),onUpdate:(e,t)=>updates.push([e,t])};
 const flight=animateFloorCamera(args);queue.shift()(0);assert.equal(camera.position.x,0);queue.shift()(100);assert(camera.position.x<1);queue.shift()(500);assert.equal(camera.position.x,50);queue.shift()(900);assert(camera.position.x>99);queue.shift()(1000);assert.equal(await flight,true);assert.deepEqual(updates.at(-1),[1,1]);
 const controller=new AbortController(),cancel=animateFloorCamera({...args,signal:controller.signal});const length=updates.length;controller.abort();queue.shift()(100);assert.equal(await cancel,false);assert.equal(updates.length,length);
});

test('floor entry and switching coordinate camera and slices; closing cancels and restores the building',async()=>{
 const names=['document','window','innerWidth','innerHeight','requestAnimationFrame','matchMedia'],saved=Object.fromEntries(names.map(n=>[n,globalThis[n]])),queue=[],events={},elements=new Map();
 class Element{constructor(){this.style={};this.value='1';this.children=[];}addEventListener(){}replaceChildren(){this.children=[];}append(...v){this.children.push(...v);}setAttribute(){} }
 const el=id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id);};
 Object.assign(globalThis,{document:{getElementById:el,createElement:()=>new Element(),addEventListener(){}},window:{addEventListener:(name,fn)=>events[name]=fn},innerWidth:1200,innerHeight:800,requestAnimationFrame:fn=>queue.push(fn),matchMedia:()=>({matches:false})});
 try{
  const scene=new THREE.Scene(),original=new THREE.Group();scene.add(original);
  const floors=Array.from({length:3},(_,i)=>{const root=new THREE.Mesh(new THREE.BoxGeometry(8,3,6),new THREE.MeshStandardMaterial());root.position.y=i*3+1.5;original.add(root);return {id:'f'+i,name:'Floor '+i,elevation_m:i*3,height_m:3,plan:{bounds:[-4,-3,4,3],rooms:[],units_defined:false},scene:root.toJSON()};});
  const selected={id:'placed',object_id:'building',floor_origin:[0,0,0]},selection={selected,roots:()=>[original],bounds:()=>new THREE.Box3().setFromObject(original),setInteractive(value){this.interactive=value;}};
  const camera=new THREE.PerspectiveCamera(45,1.5,.1,1000);camera.position.set(20,15,20);
  const controls={target:new THREE.Vector3(0,4,0),enableDamping:true,mouseButtons:{},maxDistance:1000,update(){},addEventListener(){}};
  const viewer=setupWebFloors({THREE,selection,data:{floorCatalog:{building:{floors}},floorImages:{}},city:{scene,camera,controls,renderer:{domElement:new Element()}}});
  events['road-building-focused']({detail:{id:'placed'}});
  const start=camera.position.clone(),first=viewer.selectFloor('f1');
  for(let i=0;i<30&&!queue.length;i++)await Promise.resolve();assert(queue.length);const t=performance.now();queue.shift()(t);assert(camera.position.distanceTo(start)<.1);assert(camera.view.offsetX> -1);assert.equal(original.visible,false);
  // no lifting copy: the floors above are simply gone; the camera moves to a view from above
  queue.shift()(t+825);assert(!scene.children.some(n=>n.userData.webSelectionOverlay));assert(camera.position.distanceTo(start)>1);queue.shift()(t+1800);await first;assert(!viewer.isLocked);assert(controls.enabled);
  const over=camera.position.clone().sub(controls.target);assert(over.y>Math.hypot(over.x,over.z)*5,'a top view');
  const floorGroup=scene.children.find(n=>n!==original&&!n.userData.webSelectionOverlay);assert.deepEqual(floorGroup.children.map(n=>n.visible),[true,true,false]);
  // the chosen floor is cut 20 cm under its top (world y 6 - 0.2); the floor under it is whole
  const planes=root=>{const ps=[];root.traverse(n=>{for(const m of [].concat(n.material||[]))ps.push(...(m.clippingPlanes||[]));});return ps;};
  assert.equal(planes(floorGroup.children[0]).length,0);const [cut]=planes(floorGroup.children[1]);assert(cut&&cut.normal.y<0);assert(Math.abs(cut.constant-5.8)<1e-6);
  const before=camera.position.clone(),down=viewer.selectFloor('f0'),t2=performance.now();for(let i=0;i<30&&!queue.length;i++)await Promise.resolve();queue.shift()(t2);assert(camera.position.distanceTo(before)<.1);assert(!scene.children.some(n=>n.userData.webSelectionOverlay));queue.shift()(t2+1800);await down;assert.deepEqual(floorGroup.children.map(n=>n.visible),[true,false,false]);assert.equal(planes(floorGroup.children[1]).length,0);assert.equal(planes(floorGroup.children[0]).length,1);
  const up=viewer.selectFloor('f2'),t3=performance.now();for(let i=0;i<30&&!queue.length;i++)await Promise.resolve();queue.shift()(t3+800);assert(viewer.isLocked);viewer.close();queue.shift()(t3+1800);await up;assert.equal(original.visible,true);assert(!scene.children.some(n=>n.userData.webSelectionOverlay));assert.equal(viewer.selectedFloor,null);assert(camera.position.distanceTo(start)<.1);
 }finally{for(const n of names){if(saved[n]===undefined)delete globalThis[n];else globalThis[n]=saved[n];}}
});
