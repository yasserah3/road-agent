import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {setupWebFloors} from '../road_texture/ui/web-floors.js';

const walkCase=async(zUp=false,raised=0)=>{
  const saved={innerWidth:globalThis.innerWidth,innerHeight:globalThis.innerHeight,document:globalThis.document,window:globalThis.window,performance:globalThis.performance,requestAnimationFrame:globalThis.requestAnimationFrame,matchMedia:globalThis.matchMedia};
  globalThis.innerWidth=1280;globalThis.innerHeight=720;
  let clock=0;const frames=[],elements=new Map(),events=new Map();
  class Element{
    constructor(){this.hidden=false;this.style={};this.children=[];this.value='';this.listeners=new Map();}
    addEventListener(type,fn){if(!this.listeners.has(type))this.listeners.set(type,[]);this.listeners.get(type).push(fn);}
    replaceChildren(...v){this.children=v;}append(...v){this.children.push(...v);}setAttribute(){}focus(){}setPointerCapture(){}closest(){return null;}
  }
  const el=id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id);};
  globalThis.document={getElementById:el,createElement:()=>new Element(),addEventListener(){}};
  globalThis.window={addEventListener(type,fn){if(!events.has(type))events.set(type,[]);events.get(type).push(fn);}};
  globalThis.performance={now:()=>clock};globalThis.requestAnimationFrame=fn=>frames.push(fn);globalThis.matchMedia=()=>({matches:false});
  const emit=(type,event)=>{for(const fn of events.get(type)||[])fn(event);};
  const pump=async()=>{for(let i=0;i<120;i++){await Promise.resolve();await Promise.resolve();if(frames.length){clock+=100;const pending=frames.splice(0);for(const fn of pending)fn(clock);}}};
  try{
    const plan={bounds:[0,0,10,8],rooms:[{id:'living',name:'Living',points:[[.1,.1],[4.9,.1],[4.9,7.9],[.1,7.9]],holes:[],label:[2,4],area_m2:37},{id:'bed',name:'Bedroom',points:[[5.1,.1],[9.9,.1],[9.9,7.9],[5.1,7.9]],holes:[],label:[7,4],area_m2:37}],walls:[],openings:[],holes:zUp?[[0,5,0,8]]:[]};   // imported: a rough traced plan that marks the whole room unwalkable (slicing can)
    const catalog=[0,1,2].map(i=>{const root=new THREE.Group(),mesh=new THREE.Mesh(zUp?new THREE.BoxGeometry(10,8,.2):new THREE.BoxGeometry(10,.2,8),new THREE.MeshStandardMaterial());if(zUp)mesh.rotation.x=-Math.PI/2;   // Z-up inside, turned upright by its node (as Unreal/3ds Max models come)
mesh.position.set(5,i*3,4);root.add(mesh);
      // cut at set heights, a model's slabs end up with the floor below: floor i holds the slab of floor i+1 (and the ground floor its own)
      if(zUp){mesh.position.y=(i+1)*3+raised;if(i===0){const ground=mesh.clone();ground.position.y=0;root.add(ground);}}
      root.updateMatrixWorld(true);return {id:'floor_'+i,name:'Floor '+(i+1),elevation_m:i*3,height_m:3,plan,scene:root.toJSON()};});
    const object=new THREE.Group();for(const f of catalog){const root=await new THREE.ObjectLoader().parseAsync(f.scene);object.add(root);}
    const scene=new THREE.Scene();scene.add(object);scene.updateMatrixWorld(true);
    const info={id:'copy',object_id:'source',name:'Test apartments',format:zUp?'imported':'building',floor_scale:[1,1,1],floor_origin:[0,0,0],floor_pose:{position:[0,0,0],quaternion:[0,0,0,1]},properties:{units:[{id:'a',number:'201',floor_id:'floor_1',room_ids:['living'],status:'available',gallery:[]},{id:'b',number:'202',floor_id:'floor_1',room_ids:['bed'],status:'unavailable',gallery:[]}]}};
    const selection={selected:info,isFocusing:false,roots:()=>[object],bounds:()=>new THREE.Box3().setFromObject(object),setInteractive(value){this.interactive=value;}};
    const camera=new THREE.PerspectiveCamera(45,1,.2,1000);camera.position.set(30,30,30);
    const controls=new THREE.EventDispatcher();Object.assign(controls,{target:new THREE.Vector3(5,3,4),enabled:true,enableZoom:false,maxDistance:200,mouseButtons:{LEFT:null},update(){camera.lookAt(this.target);}});
    const canvas=new Element();const api=setupWebFloors({THREE,selection,data:{floorCatalog:{source:{floors:catalog}}},city:{scene,camera,controls,renderer:{domElement:canvas},isFree:()=>false}});
    emit('road-building-focused',{detail:{id:'copy'}});
    const opening=api.selectFloor('floor_1');await pump();await opening;
    assert.equal(api.selectedFloor.id,'floor_1');assert.equal(object.visible,false);assert.equal(controls.enabled,true);assert.equal(controls.enableZoom,true);assert.equal(api.isLocked,false);
    const floorGroup=scene.children.find(n=>n!==object&&!n.userData.webSelectionOverlay);
    assert.deepEqual(floorGroup.children.map(n=>n.visible),[true,true,false]);
    assert.equal(el('floorUnitFields').children.map(n=>n.textContent).includes('Units available'),true);
    api.selectUnit('a');assert.equal(api.selectedUnit.number,'201');assert.equal(api.isWalking,false);
    const entering=api.enterUnit();await pump();await entering;
    assert.equal(api.isWalking,true);assert.equal(controls.enabled,false);const eyeY=zUp?3.1+raised+1.65:4.65;assert(Math.abs(camera.position.y-eyeY)<1e-6,'eyes 1.65 m over the floor (an imported model: over its real floor, the slab top at 3.1 m)');
    const before=camera.position.clone();emit('keydown',{key:'w',target:canvas,preventDefault(){},stopImmediatePropagation(){}});
    for(let i=0;i<250;i++){clock+=50;api.tick(clock);}
    assert(camera.position.distanceTo(before)>.5);assert(camera.position.z>=.1);assert(Math.abs(camera.position.y-eyeY)<1e-6);
    emit('keyup',{key:'w'});api.exitUnit();await pump();assert.equal(api.isWalking,false);assert.equal(controls.enabled,true);
    api.close();assert.equal(object.visible,true);assert.equal(selection.interactive,true);assert.equal(api.handlesCamera,false);assert.equal(controls.enableZoom,false);assert.equal(camera.near,.2);
    // A unit click only chooses the unit (its information shows), even the only one on a floor; the
    // walk starts from one of its pins or Explore unit.
    info.properties.units=[];const ground=api.selectFloor('floor_0');await pump();await ground;
    api.selectUnit('floor_0_unit');await pump();assert.equal(api.selectedUnit.id,'floor_0_unit');assert.equal(api.isWalking,false);
    const walk=api.enterUnit();await pump();await walk;assert.equal(api.isWalking,true);api.close();
  }finally{for(const [key,value] of Object.entries(saved)){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}
};
test('floor cutaway releases orbit, unit entry walks at eye height, and exit restores the building',()=>walkCase(false));
test('a Z-up imported model (Unreal, 3ds Max): the floor under the entry point is found and the walk starts',()=>walkCase(true));
test('slices that miss the real floor levels: the walk stands 1.65 m over the real floor, not over the slice',()=>walkCase(true,1));
