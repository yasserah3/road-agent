import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from '../gltf-loader.js';

const CSS = `
.ag-model-preview{position:relative;width:100%;height:270px;min-height:220px;overflow:hidden;border:1px solid var(--line,#334155);border-radius:10px;background:radial-gradient(ellipse at 50% 35%,#34465b,#111827 72%);margin:10px 0}
.ag-model-preview canvas{display:block;width:100%;height:100%;touch-action:none}
.ag-model-preview .ag-mp-hint{position:absolute;left:10px;bottom:8px;padding:4px 7px;border-radius:5px;background:#0b1220bb;color:#cbd5e1;font:11px system-ui;pointer-events:none}
.ag-model-preview .ag-mp-error{position:absolute;inset:0;display:grid;place-items:center;padding:18px;color:#fca5a5;font:12px system-ui;text-align:center}
`;
if (!document.getElementById('agModelPreviewCss')) {
  const style = document.createElement('style'); style.id = 'agModelPreviewCss'; style.textContent = CSS; document.head.append(style);
}

export function mountModelPreview(host, model) {
  host.classList.add('ag-model-preview');
  host.replaceChildren();
  const hint = document.createElement('div'); hint.className = 'ag-mp-hint'; hint.textContent = 'Drag to orbit · Scroll to zoom · Right-drag to pan';
  host.append(hint);
  let renderer, controls, root, raf = 0, dead = false;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x182435);
  scene.add(new THREE.HemisphereLight(0xe5f2ff, 0x586273, 2.0));
  const key = new THREE.DirectionalLight(0xffffff, 2.5); key.position.set(4,8,6); scene.add(key);
  const fill = new THREE.DirectionalLight(0x9dbbff, 0.8); fill.position.set(-5,3,-4); scene.add(fill);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.01, 100000);
  camera.position.set(3,2.4,4);
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    host.insertBefore(renderer.domElement, hint);
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; controls.dampingFactor = 0.07; controls.minDistance = 0.02;
    const resize = () => {
      if (dead) return;
      const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight);
      renderer.setSize(w,h,false); camera.aspect = w/h; camera.updateProjectionMatrix(); render();
    };
    const render = () => { if (!dead) renderer.render(scene,camera); };
    controls.addEventListener('change',render);
    const observer = new ResizeObserver(resize); observer.observe(host);
    const cleanup = () => {
      if (dead) return; dead = true; observer.disconnect(); controls?.dispose();
      if (root) root.traverse(n=>{n.geometry?.dispose(); for(const m of [].concat(n.material||[])){for(const v of Object.values(m||{}))if(v?.isTexture)v.dispose();m?.dispose?.();}});
      renderer?.dispose(); renderer?.forceContextLoss();
    };
    const detachObserver = new MutationObserver(() => { if (!host.isConnected) { cleanup(); detachObserver.disconnect(); } });
    detachObserver.observe(document.body,{childList:true,subtree:true});
    resize();
    new GLTFLoader().loadAsync(model.glb_url).then(gltf=>{
      if(dead){gltf.scene.traverse(n=>n.geometry?.dispose());return;}
      root=gltf.scene; scene.add(root);
      const bounds=new THREE.Box3().setFromObject(root), center=bounds.getCenter(new THREE.Vector3()), sphere=bounds.getBoundingSphere(new THREE.Sphere());
      const radius=Math.max(sphere.radius,0.1), distance=radius/Math.sin(THREE.MathUtils.degToRad(camera.fov/2))*1.15;
      camera.near=Math.max(0.001,radius/10000); camera.far=Math.max(100,radius*100); camera.position.copy(center).add(new THREE.Vector3(distance*.8,distance*.55,distance*.9));
      camera.updateProjectionMatrix(); controls.target.copy(center); controls.maxDistance=radius*100; controls.update(); render();
    }).catch(error=>{
      const err=document.createElement('div');err.className='ag-mp-error';err.textContent='3D preview could not load: '+(error.message||error);host.append(err);
    });
    const animate=()=>{if(dead)return;raf=requestAnimationFrame(animate);controls.update();render();}; animate();
    const oldCleanup=host._rtaModelPreviewCleanup; oldCleanup?.(); host._rtaModelPreviewCleanup=()=>{cancelAnimationFrame(raf);cleanup();detachObserver.disconnect();};
  } catch(error) {
    const err=document.createElement('div');err.className='ag-mp-error';err.textContent='WebGL preview is unavailable: '+(error.message||error);host.append(err);
  }
}
