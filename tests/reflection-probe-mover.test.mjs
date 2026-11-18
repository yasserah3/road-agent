import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {createProbeMover} from '../road_texture/ui/reflection-probe-mover.js';

test('axis drag moves only the chosen coordinate, restores orbit, and commits once',()=>{
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(50,800/600,.1,1000);camera.position.set(5,4,10);camera.lookAt(0,0,0);camera.updateMatrixWorld();
 const canvas=new EventTarget();canvas.getBoundingClientRect=()=>({left:0,top:0,width:800,height:600});let captured=null;canvas.setPointerCapture=id=>captured=id;canvas.hasPointerCapture=id=>captured===id;canvas.releasePointerCapture=()=>{captured=null;};
 const controls={enabled:true};let moved,commits=0;
 const mover=createProbeMover(THREE,{scene,camera,canvas,controls,onMove:(id,p)=>{assert.equal(id,'one');moved=p;},onCommit:()=>commits++});
 mover.attach({id:'one',position:[0,0,0]});const group=scene.getObjectByName('Reflection probe move handles');scene.updateMatrixWorld(true);
 function pointer(type,point){const p=point.clone().project(camera),e=new Event(type,{cancelable:true});Object.assign(e,{clientX:(p.x+1)*400,clientY:(1-p.y)*300,button:0,pointerId:1});return e;}
 const start=new THREE.Vector3(.65,0,0).multiplyScalar(group.scale.x);
 assert.equal(mover.start(pointer('pointerdown',start)),true);assert.equal(controls.enabled,false);
 canvas.dispatchEvent(pointer('pointermove',start.clone().add(new THREE.Vector3(2,0,0))));
 assert(Math.abs(moved[0]-2)<1e-6);assert.equal(moved[1],0);assert.equal(moved[2],0);assert.equal(commits,0);
 canvas.dispatchEvent(pointer('pointerup',start));assert.equal(commits,1);assert.equal(controls.enabled,true);assert.equal(captured,null);
 controls.enabled=false;mover.attach({id:'one',position:[0,0,0]});assert(mover.start(pointer('pointerdown',start)));mover.attach(null);assert.equal(controls.enabled,false);assert.equal(commits,2);assert.equal(mover.start(pointer('pointerdown',start)),false);
 mover.dispose();assert.equal(scene.children.length,0);
});

test('scale changes the radius uniformly and the rotation ring changes HDRI yaw',()=>{
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(50,800/600,.1,1000);camera.position.set(5,4,10);camera.lookAt(0,0,0);camera.updateMatrixWorld();
 const canvas=new EventTarget();canvas.getBoundingClientRect=()=>({left:0,top:0,width:800,height:600});canvas.setPointerCapture=()=>{};
 const controls={enabled:true};let radius=10,rotation=0,moves=0,commits=0;
 const mover=createProbeMover(THREE,{scene,camera,canvas,controls,onMove:()=>moves++,onScale:(id,value)=>radius=value,onRotate:(id,value)=>rotation=value,onCommit:()=>commits++});
 mover.attach({id:'one',position:[0,0,0],radius,rotation});const group=scene.getObjectByName('Reflection probe move handles');scene.updateMatrixWorld(true);
 function pointer(type,point,dx=0){const p=point.clone().project(camera),e=new Event(type,{cancelable:true});Object.assign(e,{clientX:(p.x+1)*400+dx,clientY:(1-p.y)*300,button:0,pointerId:1});return e;}
 mover.setMode('scale');const start=new THREE.Vector3(.65,0,0).multiplyScalar(group.scale.x);assert(mover.start(pointer('pointerdown',start)));
 canvas.dispatchEvent(pointer('pointermove',start.clone().add(new THREE.Vector3(group.scale.x,0,0))));assert(Math.abs(radius-10*Math.E)<1e-6);assert.equal(moves,0);
 canvas.dispatchEvent(pointer('pointerup',start));assert.equal(controls.enabled,true);assert.equal(commits,1);
 mover.setMode('rotate');mover.tick();const ringPoint=new THREE.Vector3(.7,0,0).applyQuaternion(camera.quaternion).multiplyScalar(group.scale.x);assert(mover.start(pointer('pointerdown',ringPoint)));
 canvas.dispatchEvent(pointer('pointermove',ringPoint,60));assert(Math.abs(rotation-36)<1e-6);assert.equal(moves,0);
 canvas.dispatchEvent(pointer('pointerup',ringPoint,60));assert.equal(commits,2);assert.equal(controls.enabled,true);mover.dispose();
});
