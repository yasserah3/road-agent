import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {createWebShadowController,cascadeSplits} from '../road_texture/ui/web-lighting.js';
import {physicalSkyPose} from '../road_texture/ui/physical-sky-controls.js';

test('physical sky rotates sun and sky consistently and EV strength changes actual illumination',()=>{
 const day={azim:215},pose=physicalSkyPose(day,{rotation:90,strength:1});assert.equal(pose.azimuth,125);assert.equal(pose.rotation,Math.PI/2);assert.equal(pose.gain,2);
 assert.equal(physicalSkyPose(day,{rotation:0,strength:-1}).gain,.5);
 assert.equal(physicalSkyPose({azim:300},{rotation:90,strength:0}).azimuth,210);
});

// A city of boxes, 1.6 km across, for the cascade tests.
function city(){
 const scene=new THREE.Scene(),sun=new THREE.DirectionalLight();sun.castShadow=true;sun.position.set(-500,400,-300);scene.add(sun,sun.target);
 const material=new THREE.MeshStandardMaterial({side:THREE.DoubleSide});
 for(let i=0;i<5;i++)for(let j=0;j<5;j++){const b=new THREE.Mesh(new THREE.BoxGeometry(14,12,10),material);b.position.set(-800+i*400,6,-800+j*400);b.castShadow=b.receiveShadow=true;scene.add(b);}
 const camera=new THREE.PerspectiveCamera(45,1.6,.5,6000);return {scene,sun,material,camera};
}
const lightSpace=(light,p)=>p.clone().applyMatrix4(light.shadow.camera.matrixWorldInverse);
const covers=(light,p)=>{light.shadow.updateMatrices(light);const q=lightSpace(light,p),c=light.shadow.camera;return q.x>=c.left-1e-6&&q.x<=c.right+1e-6&&q.y>=c.bottom-1e-6&&q.y<=c.top+1e-6&&-q.z>=c.near-1e-6&&-q.z<=c.far+1e-6;};

test('cascaded shadows cover the whole view: sharp near the camera, out to the farthest building',()=>{
 const {scene,sun,material,camera}=city();
 // Street level, orbit point a few metres ahead, looking down the city.
 camera.position.set(-830,6,-790);camera.lookAt(800,0,800);camera.updateMatrixWorld();
 const shadows=createWebShadowController(THREE,scene,{capabilities:{maxTextureSize:8192}},camera,{target:new THREE.Vector3(-815,3,-780)});
 shadows.tick();const lights=shadows.cascades.lights;
 assert.equal(lights.length,3);assert.equal(sun.castShadow,false,'the sun lights; the cascades cast');assert(lights.every(l=>l.intensity===0&&l.castShadow));
 assert.equal(material.shadowSide,THREE.DoubleSide);
 const sizes=lights.map(l=>l.shadow.camera.right-l.shadow.camera.left);
 assert(sizes[0]<sizes[1]&&sizes[1]<sizes[2],'each cascade covers more ground: '+sizes.map(v=>v.toFixed(0)));
 assert(sizes[0]/lights[0].shadow.mapSize.x<.1,'the near cascade is sharp (under 10 cm per texel)');
 // The far building is inside the last cascade, and its whole height casts (no cut shadows).
 const far=new THREE.Vector3(800,12,800),base=new THREE.Vector3(800,0,800);
 assert(covers(lights[2],far)&&covers(lights[2],base),'the farthest building is shadowed');
 for(const l of lights)assert(l.shadow.normalBias>=.02&&l.shadow.normalBias<=1.5&&l.shadow.bias<0);
});

test('cascades follow the sun direction and every lit material reads them',()=>{
 const {scene,sun,material,camera}=city();camera.position.set(0,300,900);camera.lookAt(0,0,0);camera.updateMatrixWorld();
 const shadows=createWebShadowController(THREE,scene,{capabilities:{maxTextureSize:2048}},camera,{target:new THREE.Vector3()});shadows.tick();
 const dir=()=>shadows.cascades.lights[0].target.position.clone().sub(shadows.cascades.lights[0].position).normalize();
 assert(dir().distanceTo(sun.target.position.clone().sub(sun.position).normalize())<1e-9);
 sun.position.set(400,300,0);assert.equal(shadows.tick(),true,'a new sun direction redraws');
 assert(dir().distanceTo(sun.target.position.clone().sub(sun.position).normalize())<1e-9);
 assert.equal(shadows.cascades.lights[2].shadow.mapSize.x,2048,'no 4096 map without large texture support');
 // The material's shader gets the cascade selection; its own earlier hook still runs.
 const shader={uniforms:{},defines:{},fragmentShader:'#include <common>\n#include <lights_fragment_begin>',vertexShader:''};
 let own=0;const second=new THREE.MeshStandardMaterial();second.onBeforeCompile=()=>{own++;};scene.add(new THREE.Mesh(new THREE.BoxGeometry(),second));shadows.invalidate();
 second.onBeforeCompile(shader);assert.equal(own,1);assert.ok(shader.uniforms.sunCascadeFar);assert.match(shader.fragmentShader,/sunCascadeShadow/);assert.equal(shader.defines.SUN_CASCADES,3);
 material.onBeforeCompile({uniforms:{},defines:{},fragmentShader:'',vertexShader:''});
 assert.match(material.customProgramCacheKey(),/sun-cascades-3/);
});

test('static city shadows are reused; camera moves, lighting and moving actors redraw them',()=>{
 const {scene,sun,camera}=city();camera.position.set(0,300,900);camera.lookAt(0,0,0);camera.updateMatrixWorld();
 const shadows=createWebShadowController(THREE,scene,{capabilities:{maxTextureSize:4096}},camera,{target:new THREE.Vector3()});
 const lights=shadows.cascades.lights;assert(lights.every(l=>l.shadow.autoUpdate===false));
 assert.equal(shadows.tick(),true);for(const l of lights)l.shadow.needsUpdate=false;
 assert.equal(shadows.tick(),false,'nothing changed: no redraw');assert(lights.every(l=>!l.shadow.needsUpdate));
 assert.equal(shadows.tick({dynamic:true}),true);assert(lights.every(l=>l.shadow.needsUpdate));
 for(const l of lights)l.shadow.needsUpdate=false;camera.position.x+=40;camera.updateMatrixWorld();assert.equal(shadows.tick(),true);
 for(const l of lights)l.shadow.needsUpdate=false;sun.position.x+=50;assert.equal(shadows.tick(),true);
});

test('desktop cascades keep the last completed shadows during orbit and refresh every 33 ms',()=>{
 const {scene,camera}=city();camera.position.set(0,300,900);camera.lookAt(0,0,0);camera.updateMatrixWorld();
 let now=0;
 const shadows=createWebShadowController(THREE,scene,{capabilities:{maxTextureSize:4096}},camera,{target:new THREE.Vector3()},{updateInterval:33,dynamicInterval:80,now:()=>now});
 const lights=shadows.cascades.lights;
 assert.equal(shadows.tick(),true,'the initial shadow maps are created immediately');
 for(const l of lights)l.shadow.needsUpdate=false;
 camera.position.x+=400;camera.updateMatrixWorld();now=16;
 assert.equal(shadows.tick(),false,'orbiting does not refit the cascades every frame');
 assert(lights.every(l=>l.visible&&!l.shadow.needsUpdate),'the last completed shadows remain visible between refreshes');
 now=32;
 assert.equal(shadows.tick(),false,'the refresh interval has not elapsed');
 now=33;
 assert.equal(shadows.tick(),true,'the cascades refresh after the short 33 ms interval');
 assert(lights.every(l=>l.visible&&l.shadow.needsUpdate),'the existing shadow lights refresh without being hidden');
});

test('mobile cascades follow the camera during orbit at the throttled cadence',()=>{
 const {scene,camera}=city();camera.position.set(0,300,900);camera.lookAt(0,0,0);camera.updateMatrixWorld();
 let now=0;
 const shadows=createWebShadowController(THREE,scene,{capabilities:{maxTextureSize:4096}},camera,{target:new THREE.Vector3()},{cameraSettleMs:0,updateInterval:33,now:()=>now});
 const lights=shadows.cascades.lights;
 assert.equal(shadows.tick(),true,'the initial shadow maps are created immediately');
 for(const l of lights)l.shadow.needsUpdate=false;
 camera.position.x+=400;camera.updateMatrixWorld();now=16;
 assert.equal(shadows.tick(),false,'the 33 ms throttle avoids a redraw on every animation frame');
 assert(lights.every(l=>!l.shadow.needsUpdate),'the last completed maps are retained until the next throttled refresh');
 now=32;
 assert.equal(shadows.tick(),false,'the 33 ms interval has not elapsed');
 now=33;
 assert.equal(shadows.tick(),true,'the cascades refit while the camera is still moving');
 assert(lights.some(l=>l.shadow.needsUpdate),'the current orbit view requests refreshed shadow maps');
});

test('dynamic traffic shadows refresh on cadence without waiting for the camera to settle',()=>{
 const {scene,camera}=city();camera.position.set(0,300,900);camera.lookAt(0,0,0);camera.updateMatrixWorld();
 let now=0;
 const shadows=createWebShadowController(THREE,scene,{capabilities:{maxTextureSize:4096}},camera,{target:new THREE.Vector3()},{cameraSettleMs:0,updateInterval:33,dynamicInterval:100,now:()=>now});
 const lights=shadows.cascades.lights;
 assert.equal(shadows.tick({dynamic:true}),true,'initial dynamic maps are rendered');
 for(const l of lights)l.shadow.needsUpdate=false;
 camera.position.x+=400;camera.updateMatrixWorld();now=16;
 assert.equal(shadows.tick({dynamic:true}),false,'the 33 ms cadence still avoids a redraw on every frame');
 assert(lights.every(l=>!l.shadow.needsUpdate),'no unnecessary redraw happens before the next cadence slot');
 now=33;
 assert.equal(shadows.tick({dynamic:true}),true,'the camera-dependent cascades refresh during orbit');
 assert(lights.some(l=>l.shadow.needsUpdate),'the moving view receives updated cascade maps');
 for(const l of lights)l.shadow.needsUpdate=false;
 now=100;
 assert.equal(shadows.tick({dynamic:true}),true,'dynamic traffic shadows refresh at their 100 ms cadence');
 assert(lights.every(l=>l.shadow.needsUpdate),'the dynamic refresh redraws every cascade');
});

test('cascade splits run from the camera to the farthest object, closer together near the camera',()=>{
 const s=cascadeSplits(.5,1500);assert.equal(s.length,3);assert.equal(s[2],1500);assert(s[0]<s[1]-s[0]&&s[1]-s[0]<s[2]-s[1]);
});

test('flat ground layers receive but do not cast shadows; shadow offsets follow the texel', async () => {
  const THREE = await import('../road_texture/ui/vendor/three/three.module.min.js');
  const {flatGroundCastsNoShadow, shadowBias, isFlatGround} = await import('../road_texture/ui/web-lighting.js');
  const root = new THREE.Group();
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200, 50, 50)); ground.rotation.x = -Math.PI / 2;
  const kerb = new THREE.Mesh(new THREE.BoxGeometry(80, .15, .3));
  const house = new THREE.Mesh(new THREE.BoxGeometry(10, 9, 10)); house.position.y = 4.5;
  const pole = new THREE.Mesh(new THREE.BoxGeometry(.2, 6, .2));
  for (const m of [ground, kerb, house, pole]) { m.castShadow = m.receiveShadow = true; root.add(m); }
  assert.equal(flatGroundCastsNoShadow(THREE, root), 2);
  assert.equal(ground.castShadow, false); assert.equal(kerb.castShadow, false); assert.equal(ground.receiveShadow, true);
  assert.equal(house.castShadow, true); assert.equal(pole.castShadow, true);
  assert.equal(flatGroundCastsNoShadow(THREE, root), 0, 'already checked meshes are skipped');
  assert.ok(!isFlatGround(THREE, house));
  // A city-wide shadow map (1.5 km, 4096 px): the offset covers more than a texel, not 4 cm.
  const texel = 3000 / 4096, b = shadowBias(texel, 9000);
  assert.ok(b.normalBias >= texel && b.normalBias <= 1.5); assert.ok(b.bias < 0);
  assert.ok(shadowBias(.01, 100).normalBias >= .02, 'close views keep a minimum offset');
});

test('a flat roof plane above the ground keeps its shadow (open building shells)', async () => {
  const THREE = await import('../road_texture/ui/vendor/three/three.module.min.js');
  const {flatGroundCastsNoShadow} = await import('../road_texture/ui/web-lighting.js');
  const root = new THREE.Group();
  const site = new THREE.Mesh(new THREE.PlaneGeometry(200, 200)); site.rotation.x = -Math.PI / 2;
  const pavement = new THREE.Mesh(new THREE.BoxGeometry(40, .15, 3)); pavement.position.y = .1;
  const roof = new THREE.Mesh(new THREE.PlaneGeometry(12, 10)); roof.rotation.x = -Math.PI / 2; roof.position.y = 9;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(30, .3, 8)); deck.position.y = 5;
  for (const m of [site, pavement, roof, deck]) { m.castShadow = m.receiveShadow = true; root.add(m); }
  assert.equal(flatGroundCastsNoShadow(THREE, root), 2);
  assert.equal(site.castShadow, false); assert.equal(pavement.castShadow, false);
  assert.equal(roof.castShadow, true, 'the roof shades the ground under the shell');
  assert.equal(deck.castShadow, true, 'a raised deck or bridge casts its shadow');
  // a roof loaded later is checked against the ground already found
  const later = new THREE.Mesh(new THREE.PlaneGeometry(8, 8)); later.rotation.x = -Math.PI / 2; later.position.y = 12; later.castShadow = true; root.add(later);
  assert.equal(flatGroundCastsNoShadow(THREE, root), 0); assert.equal(later.castShadow, true);
});

test('a huge ground plane does not stretch the cascades, and casters get a slope-scaled shadow offset',()=>{
 const scene=new THREE.Scene(),sun=new THREE.DirectionalLight();sun.castShadow=true;scene.add(sun,sun.target);
 // Dawn: the sun 4° above the horizon.
 const el=4*Math.PI/180;sun.position.set(Math.cos(el)*100,Math.sin(el)*100,0);
 const ground=new THREE.Mesh(new THREE.PlaneGeometry(12000,12000),new THREE.MeshStandardMaterial());ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;scene.add(ground);
 const house=new THREE.Mesh(new THREE.BoxGeometry(8,24,8),new THREE.MeshStandardMaterial());house.position.set(0,12,0);house.castShadow=house.receiveShadow=true;scene.add(house);
 const camera=new THREE.PerspectiveCamera(45,1.6,1,9000);camera.position.set(60,30,40);camera.lookAt(0,10,0);camera.updateMatrixWorld();
 const shadows=createWebShadowController(THREE,scene,{capabilities:{maxTextureSize:8192}},camera,{target:new THREE.Vector3()});shadows.tick();
 const widths=shadows.cascades.lights.map(l=>l.shadow.camera.right-l.shadow.camera.left);
 // The house's shadow is at most 10 heights long, so nothing needs to reach kilometres away.
 assert(widths[2]<700,'the far cascade covers the shadows, not the 12 km ground: '+widths.map(v=>v.toFixed(0)));
 assert(widths[1]/2048<.1,'the middle cascade stays sharp: '+(widths[1]/2048).toFixed(3)+' m per texel');
 assert.equal(ground.castShadow,false,'the flat ground does not cast');
 assert.ok(house.customDepthMaterial?.polygonOffset&&house.customDepthMaterial.polygonOffsetFactor>0,'casters render with a slope-scaled offset');
 assert.equal(ground.customDepthMaterial,undefined);
});

test('cascades also patch shaders whose lighting step another hook already expanded (the road relief)',async()=>{
 const {cascadeTransform,createSunCascades}=await import('../road_texture/ui/web-lighting.js');
 // As the 3D tab's road material does: the chunk expanded, with its own line after the light info.
 const road=THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );','getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= pomShadow( directionalLight.direction );');
 const out=cascadeTransform('#include <common>\nvoid main(){\n'+road+'\n}');
 assert.ok(out&&out.includes('sunCascadeShadow')&&out.includes('pomShadow'),'both the relief shadow and the cascades');
 assert.equal(cascadeTransform('void main(){}'),null,'unknown lighting code is left alone');
 // A material whose hook expands the chunk first still receives the cascades.
 const scene=new THREE.Scene(),sun=new THREE.DirectionalLight();sun.castShadow=true;scene.add(sun,sun.target);
 const material=new THREE.MeshStandardMaterial();material.onBeforeCompile=shader=>{shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_begin>',road);};
 scene.add(new THREE.Mesh(new THREE.BoxGeometry(),material));
 const cascades=createSunCascades(THREE,{scene,camera:new THREE.PerspectiveCamera(),sun,renderer:{capabilities:{maxTextureSize:4096}}});
 const shader={uniforms:{},defines:{},fragmentShader:'#include <common>\nvoid main(){\n#include <lights_fragment_begin>\n}',vertexShader:''};
 material.onBeforeCompile(shader);assert.match(shader.fragmentShader,/sunCascadeShadow/);assert.match(shader.fragmentShader,/pomShadow/);
 // The app replaces the hook later: the next scan patches it again.
 material.onBeforeCompile=shader=>{shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_begin>',road);};
 cascades.patchScene();const again={uniforms:{},defines:{},fragmentShader:'#include <common>\nvoid main(){\n#include <lights_fragment_begin>\n}',vertexShader:''};
 material.onBeforeCompile(again);assert.match(again.fragmentShader,/sunCascadeShadow/);
});

test('a long low-sun shadow over the 3D tab ground disc (outside the scene bounds) is not cut',()=>{
 const scene=new THREE.Scene(),sun=new THREE.DirectionalLight();sun.castShadow=true;scene.add(sun,sun.target);
 const el=4*Math.PI/180;sun.position.set(Math.cos(el)*100,Math.sin(el)*100,0);   // dawn: sun in the east
 const ground=new THREE.Mesh(new THREE.CircleGeometry(3000,64).rotateX(-Math.PI/2),new THREE.MeshStandardMaterial());ground.name='ground';ground.receiveShadow=true;scene.add(ground);
 const house=new THREE.Mesh(new THREE.BoxGeometry(8,12,8),new THREE.MeshStandardMaterial());house.position.set(0,6,0);house.castShadow=house.receiveShadow=true;scene.add(house);
 const camera=new THREE.PerspectiveCamera(45,1.6,1,9000);camera.position.set(-60,40,90);camera.lookAt(-60,0,0);camera.updateMatrixWorld();
 const shadows=createWebShadowController(THREE,scene,{capabilities:{maxTextureSize:4096}},camera,{target:new THREE.Vector3(-60,0,0)});shadows.tick();
 // The shadow runs west about 14 heights; 100 m west of the house is still in it.
 const ground100=new THREE.Vector3(-100,0,0);
 assert.ok(shadows.cascades.lights.some(l=>covers(l,ground100)&&covers(l,new THREE.Vector3(0,12,0))),'the shadow 100 m away and its caster are in one cascade');
});


test('static phone-bake shadows refresh 80 ms after the camera stops',()=>{
  const {scene,camera,sun}=city();camera.position.set(0,300,900);camera.lookAt(0,0,0);camera.updateMatrixWorld();
  let now=1;
  const shadows=createWebShadowController(THREE,scene,{capabilities:{maxTextureSize:4096}},camera,{target:new THREE.Vector3()},
    {static:{mapSize:1024,cameraSettleMs:80,dynamicInterval:100,now:()=>now}});
  assert.equal(shadows.static,true);
  assert.equal(shadows.tick(),true,'initial static shadow map is fitted immediately');
  sun.shadow.needsUpdate=false;
  camera.position.x+=40;camera.updateMatrixWorld();now=16;
  assert.equal(shadows.tick(),false,'the previous baked-light shadow remains during movement');
  assert.equal(sun.shadow.needsUpdate,false);
  now=95;
  assert.equal(shadows.tick(),false,'the static shadow has not reached the 80 ms settle time');
  now=96;
  assert.equal(shadows.tick(),true,'the static shadow map refreshes after 80 ms of stillness');
  assert.equal(sun.shadow.needsUpdate,true);
  shadows.dispose();
});
