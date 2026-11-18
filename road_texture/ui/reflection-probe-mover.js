// Editor-only translation handles. Nothing in this group belongs to the exported world.
export function createProbeMover(THREE,{scene,camera,canvas,controls,onMove,onScale=()=>{},onRotate=()=>{},onCommit}){
 const group=new THREE.Group();group.name='Reflection probe move handles';group.visible=false;scene.add(group);
 const axes=[new THREE.Vector3(1,0,0),new THREE.Vector3(0,1,0),new THREE.Vector3(0,0,1)];
 const picks=[];
 axes.forEach((axis,i)=>{
  const arrow=new THREE.ArrowHelper(axis,new THREE.Vector3(),1,[0xff6464,0x6cdd83,0x649fff][i],.22,.12);
  arrow.line.material.depthTest=false;arrow.cone.material.depthTest=false;arrow.line.renderOrder=1000;arrow.cone.renderOrder=1000;group.add(arrow);
  const handle=new THREE.Mesh(new THREE.CylinderGeometry(.085,.085,.95,8),new THREE.MeshBasicMaterial({visible:false}));
  handle.position.copy(axis).multiplyScalar(.525);handle.quaternion.setFromUnitVectors(axes[1],axis);handle.userData.axis=i;group.add(handle);picks.push(handle);
 });
 const ring=new THREE.Mesh(new THREE.TorusGeometry(.7,.035,8,64),new THREE.MeshBasicMaterial({color:0xffcd65,depthTest:false,depthWrite:false}));ring.renderOrder=1000;ring.visible=false;group.add(ring);
 group.traverse(o=>{o.userData.reflectionProbeHelper=true;});
 let drag=null,id=null,mode='move',radius=1,rotation=0;
 const ray=new THREE.Raycaster();
 function rayAt(e){const r=canvas.getBoundingClientRect();ray.setFromCamera({x:(e.clientX-r.left)/r.width*2-1,y:1-(e.clientY-r.top)/r.height*2},camera);return ray;}
 function tick(){if(!group.visible)return;const height=canvas.getBoundingClientRect().height||1;
  const size=camera.isOrthographicCamera?(camera.top-camera.bottom)/camera.zoom:2*camera.position.distanceTo(group.position)*Math.tan(camera.fov*Math.PI/360);
  group.scale.setScalar(Math.max(.01,size*90/height));ring.quaternion.copy(camera.quaternion);group.updateMatrixWorld(true);
 }
 function finish(e){if(!drag)return;const previous=drag;drag=null;controls.enabled=previous.controlsEnabled;if(canvas.hasPointerCapture?.(previous.pointerId))canvas.releasePointerCapture(previous.pointerId);onCommit(id);}
 function attach(probe){if(drag)finish();id=probe?.id;group.visible=!!probe;if(probe){group.position.fromArray(probe.position);radius=probe.radius??1;rotation=probe.rotation??0;}tick();}
 function setMode(value){if(!['move','scale','rotate'].includes(value))return;if(drag)finish();mode=value;for(const child of group.children)child.visible=value!=='rotate';ring.visible=value==='rotate';}
 function start(e){if(!group.visible||e.button!==0)return false;tick();const hit=rayAt(e).intersectObjects(mode==='rotate'?[ring]:picks,false)[0];if(!hit)return false;
  if(mode==='rotate'){drag={mode,clientX:e.clientX,rotation,controlsEnabled:controls.enabled,pointerId:e.pointerId};controls.enabled=false;canvas.setPointerCapture?.(e.pointerId);return true;}
  const axis=axes[hit.object.userData.axis],normal=camera.getWorldDirection(new THREE.Vector3());normal.addScaledVector(axis,-normal.dot(axis));if(normal.lengthSq()<1e-8)return false;normal.normalize();
  const plane=new THREE.Plane().setFromNormalAndCoplanarPoint(normal,group.position),point=ray.ray.intersectPlane(plane,new THREE.Vector3());if(!point)return false;
  drag={mode,axis,plane,start:point.clone(),origin:group.position.clone(),radius,size:group.scale.x,controlsEnabled:controls.enabled,pointerId:e.pointerId};controls.enabled=false;canvas.setPointerCapture?.(e.pointerId);return true;
 }
 function move(e){if(!drag||e.pointerId!==drag.pointerId)return;
  if(drag.mode==='rotate'){rotation=((drag.rotation+(e.clientX-drag.clientX)*.6)%360+360)%360;onRotate(id,rotation);}
  else {const point=rayAt(e).ray.intersectPlane(drag.plane,new THREE.Vector3());if(!point)return;const distance=point.sub(drag.start).dot(drag.axis);
   if(drag.mode==='scale'){radius=Math.max(.1,Math.min(1e7,drag.radius*Math.exp(Math.max(-20,Math.min(20,distance/drag.size)))));onScale(id,radius);}
   else {group.position.copy(drag.origin).addScaledVector(drag.axis,distance);onMove(id,group.position.toArray());}}
  e.preventDefault();e.stopImmediatePropagation();
 }
 const end=e=>{if(!drag||e.pointerId!==drag.pointerId)return;e.preventDefault();e.stopImmediatePropagation();finish(e);};
 canvas.addEventListener('pointermove',move,true);canvas.addEventListener('pointerup',end,true);canvas.addEventListener('pointercancel',end,true);canvas.addEventListener('lostpointercapture',finish);
 return {attach,start,tick,setMode,get dragging(){return !!drag;},dispose(){finish();canvas.removeEventListener('pointermove',move,true);canvas.removeEventListener('pointerup',end,true);canvas.removeEventListener('pointercancel',end,true);canvas.removeEventListener('lostpointercapture',finish);group.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});group.removeFromParent();}};
}
