import {createStudioNavigation} from './studio-navigation.js';
import {createModularEditor} from './modular-editor.js';
import {createUnitBuilding} from './unit-preset.js';
import {createPartInspector} from './part-inspector.js';
import {generateStorey,outlineOf,unitList,cleanOutline,newSeed,HEIGHTS as APT_HEIGHTS} from './apartment-generator.js';
import {createStairEditor} from './stair-editor.js';
import {roofGeometry,roofSurfaces,setRoof} from './roof-model.js';
import {createRoofEditor} from './roof-editor.js';
import {createFeatureEditor} from './feature-editor.js';
// The Dynamic creation tab: buildings made level by level (app/buildings.py keeps them).
// A building is a stack of levels from the ground up: legacy boxes or hollow rooms. The ground
// floor first, then the first floor, the second, and so on, and the roof always on top.
// A level is drawn as a rectangle in the viewport, on the ground for the ground floor and
// on the top of the level below for the others; its height, width, length and position
// are set on the right, where every level also has its floor plan. Levels are named by
// where they stand, so deleting or moving one names the others again. Metres, Y up; the
// building's front is towards -Z, the top of the plans: the side an object faces the
// street with. Saved as it changes; Use as object makes it an object layer for the map.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createBuildingShell } from './building-shell.js';
import { createBuildingWorkflow } from './building-workflow.js';
import { newFloorFromOutline } from './floor-workflow.js';
import { createStarterHouse } from './building-presets.js';
import { structural, rectangleRoom, setRectangleRoom, setRoomHeight, roomBoxes, storeyRoomBoxes, geometryError } from './room-geometry.js';
import {foundationHeight,siteBoxes} from './site-model.js';
import {createSiteDrawing} from './site-drawing.js';
import {createWallTool} from './wall-tool.js';
import {createRoomWidget} from './room-widget.js';
import {siteOf} from './site-model.js';
import {isRun} from './wall-graph.js';
import {createSurfacePainter} from './surface-paint-editor.js';
import {createSiteEditor} from './site-editor.js';
import {createWallEditor} from './wall-editor.js';
import {createPlanEditor} from './plan-editor.js';
import {roomRegion,isJoinedPlan} from './plan-model.js';
import { createOpeningEditor } from './opening-editor.js';
import { wallBox } from './opening-model.js';
import {configureCatalog,needsFinishes,surfaceFaces,getMaterial} from './style-model.js';
import {createStyleEditor} from './style-editor.js';
const catalogResponse=await fetch('/building-catalog.json');
if(!catalogResponse.ok)throw new Error('Building style catalog could not be loaded.');
configureCatalog(await catalogResponse.json());
import { createBuilding, createStorey, readBuilding, rectOf, setFootprint, elevation, snapshot as designSnapshot, restore, takeHistory, createSaveQueue } from './building-model.js';

const $ = s => document.querySelector(s);
const host = $('#bdView'), msgEl = $('#bdMsg');
const say = (text, kind) => window.dispatchEvent(new CustomEvent('rta-log', { detail: Object.assign(new String(text), { kind }) }));

// ----------------------------------------------------------------- levels (as app/buildings.py)
const ORDINALS = ['Ground', 'First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth',
                  'Tenth', 'Eleventh', 'Twelfth', 'Thirteenth', 'Fourteenth', 'Fifteenth', 'Sixteenth',
                  'Seventeenth', 'Eighteenth', 'Nineteenth', 'Twentieth'];
const levelName = (lv, i) => lv[i].kind === 'roof' ? 'Roof' : lv[i].generator?.kind === 'roof' ? 'Roof terrace' : i < ORDINALS.length ? `${ORDINALS[i]} floor` : `Floor ${i}`;
const COLOURS = { ground: 0xccb08c, floors: [0xdbd9d1, 0xc2c9d4], roof: 0x737880 };
const colourOf = (lv, i) => lv[i].kind === 'roof' ? COLOURS.roof : i === 0 ? COLOURS.ground : COLOURS.floors[(i - 1) % 2];
const hex = c => '#' + c.toString(16).padStart(6, '0');
const HEIGHT = { ground: 4, floor: 3, roof: 1 };            // a new level's height (m): shops on the ground floor
const SNAP_M = 0.5, MIN_M = 1;
// Snapping while drawing, kept in this browser: to the edges of the floor below (within reach,
// metres) and to the half-metre grid. Ctrl or Alt held while drawing: free, to the centimetre
const SNAP = { below: false, reach: 1.0, grid: true };   // the Snap choice: Grid
try{ Object.assign(SNAP, JSON.parse(localStorage.getItem('rta.building.snap') || '{}')); }catch(_){}
const saveSnap = () => { try{ localStorage.setItem('rta.building.snap', JSON.stringify(SNAP)); }catch(_){} };
const SIDES = { x0: 'left', x1: 'right', z0: 'front', z1: 'back' };
const free = e => e.altKey || e.ctrlKey;                      // Alt or Ctrl held: no snapping
const hasRoof = lv => lv.length > 0 && lv[lv.length - 1].kind === 'roof';
const baseOf = (storeys,index)=>foundationHeight(B.cur)+elevation(storeys,index);
const objectSource = b => JSON.stringify({name:b.name,defaults:b.defaults,storeys:b.storeys,site:b.site,properties:b.properties});
const m = v => `${+(Math.round(v * 100) / 100).toFixed(2)}`;
const rectBox = r => ({ x0: r.x - r.w / 2, x1: r.x + r.w / 2, z0: r.z - r.l / 2, z1: r.z + r.l / 2 });
// the parts of a level's rectangle past the one below it: rectangles (x0, x1, z0, z1), and how far it sticks out
function overhang(r, below){
  if(!r || !below) return { parts: [], most: 0 };
  const a = rectBox(r), b = rectBox(below);
  const ix0 = Math.max(a.x0, b.x0), ix1 = Math.min(a.x1, b.x1), iz0 = Math.max(a.z0, b.z0), iz1 = Math.min(a.z1, b.z1);
  const most = Math.max(b.x0 - a.x0, a.x1 - b.x1, b.z0 - a.z0, a.z1 - b.z1, 0);
  if(ix0 >= ix1 || iz0 >= iz1) return { parts: [a], most, all: true };
  const parts = [[a.x0, ix0, a.z0, a.z1], [ix1, a.x1, a.z0, a.z1], [ix0, ix1, a.z0, iz0], [ix0, ix1, iz1, a.z1]]
    .filter(([x0, x1, z0, z1]) => x1 - x0 > 0.005 && z1 - z0 > 0.005).map(([x0, x1, z0, z1]) => ({ x0, x1, z0, z1 }));
  return { parts, most: parts.length ? most : 0 };
}
// the drawn level below (the next one down with a rectangle), if any
function belowOf(lv, i){
  for(let k = i - 1; k >= 0; k--) if(rectOf(lv[k])) return { k, rect: rectOf(lv[k]) };
  return null;
}

// ----------------------------------------------------------------- state
const B = { list: [], cur: null, sel: -1, draw: null, undo: [], redo: [], timer: null, saving: null, visible: false, sent: null,
            editVersion: 0, loadedLegacy: false, exportRevision: null, exporting: false, openingTool:null, openingDragging:false, openingId:null,roomId:null,storeyVisibility:'below',hiddenStoreys:new Set(),hideFloorSlabs:false,wallTool:false,featureTool:null,featureDragging:false,stairTool:false,stairPanelOpen:false,stairDragging:false };
let siteDrawing=null,wallTool=null,roomWidget=null,painter=null,workflow = null, modularEditor=null, editorShell = null, openingEditor = null, styleEditor=null, planEditor=null, siteEditor=null, featureEditor=null, wallEditor=null, roofEditor=null, stairEditor=null, gridVisible = true;
const snapshot=(model,index)=>({...designSnapshot(model,index),selected_opening_id:B.openingId,selected_room_id:B.roomId});
const saveQueue = createSaveQueue(async payload => {
  const response = await fetch('/api/buildings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  const result = await response.json();
  if(!response.ok){ const error = new Error(result.detail || response.statusText); error.status = response.status; throw error; }
  return result;
});

// ----------------------------------------------------------------- the viewport
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
host.appendChild(renderer.domElement);
renderer.domElement.style.display = 'block';
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x2b3137);
scene.fog = new THREE.Fog(0x2b3137, 60, 220);                 // the grid fades away, never a shimmer at the horizon
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 6000);
camera.position.set(32, 26, -38);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 3, 0);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.495;                     // never under the ground
scene.add(new THREE.HemisphereLight(0xe3ebf4, 0x3b352c, 1.15));
const sun = new THREE.DirectionalLight(0xffffff, 1.7);
sun.position.set(45, 70, 30);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0005;
scene.add(sun, sun.target);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000), new THREE.MeshStandardMaterial({ color: 0x485057, roughness: 1 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);
const grid = new THREE.Group();
const fine = new THREE.GridHelper(400, 400, 0x58616a, 0x515960), coarse = new THREE.GridHelper(400, 40, 0x7a8590, 0x7a8590);
fine.position.y = 0.01; coarse.position.y = 0.015;
grid.add(fine, coarse);
scene.add(grid);
// the front: an arrow on the ground towards -Z, past the building
const front = (() => {
  const c = document.createElement('canvas'); c.width = 256; c.height = 320;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(143,182,242,.95)';
  g.beginPath(); g.moveTo(128, 10); g.lineTo(230, 130); g.lineTo(165, 130); g.lineTo(165, 210); g.lineTo(91, 210); g.lineTo(91, 130); g.lineTo(26, 130); g.closePath(); g.fill();
  g.font = 'bold 56px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText('FRONT', 128, 290);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(4, 5), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.03;
  scene.add(mesh);
  return mesh;
})();
// the drawing plane: a grid at the height being drawn on, and the outline of the level below
let drawGrid = null;
function showDrawGrid(y, around){
  if(drawGrid){ scene.remove(drawGrid); drawGrid.geometry.dispose(); drawGrid.material.dispose(); drawGrid = null; }
  if(y === null) return;
  // half-metre lines over the building and some way round it, not out to the horizon
  const c = around.isEmpty() ? new THREE.Vector3() : around.getCenter(new THREE.Vector3());
  const span = Math.ceil((around.isEmpty() ? 20 : Math.max(around.max.x - around.min.x, around.max.z - around.min.z)) * 1.6 / 10 + 2) * 10;
  drawGrid = new THREE.GridHelper(span, span * 2, 0x3d7be0, 0x2f5fae);
  drawGrid.material.transparent = true; drawGrid.material.opacity = 0.4; drawGrid.material.depthWrite = false;
  drawGrid.position.set(Math.round(c.x), y + 0.02, Math.round(c.z));
  drawGrid.visible = gridVisible;
  scene.add(drawGrid);
}
const belowLine = new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xd9a441 }));
belowLine.visible = false;
scene.add(belowLine);
// the edges of the rectangle being drawn that sit on the floor below's edges: bright green strips,
// seen through the boxes (a line would hide under the new box and is one pixel wide)
const snapLines = new THREE.Group();
snapLines.visible = false;
scene.add(snapLines);
const snapMat = new THREE.MeshBasicMaterial({ color: 0x4fe08a, depthTest: false, transparent: true, opacity: 0.95 });
const levelsGroup = new THREE.Group();
scene.add(levelsGroup);

function resize(){
  const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight);
  renderer.setSize(w, h, false);
  renderer.domElement.style.width = w + 'px'; renderer.domElement.style.height = h + 'px';
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(host);
resize();
function tick(){modularEditor?.animate(performance.now()*.001); controls.update(); renderer.render(scene, camera); roomWidget?.render(); }
window.addEventListener('create-tab', e => {
  B.visible = !!e.detail;
  if(!B.visible&&(B.wallTool||B.featureTool||B.featureDragging||B.openingTool||B.openingDragging||B.stairTool||B.stairDragging||stairEditor?.active()))cancelDraw();
  renderer.setAnimationLoop(B.visible ? tick : null);
  if(B.visible){ resize(); if(!B.list.length) loadList(); }
});

const finishTextures=new Map();
function finishedMesh(piece,storey,base,selected,selectedOpening){
  const faces=surfaceFaces(piece,storey,base), positions=[],normals=[],uv=[],indices=[],materials=[],bindings=new Map();
  const geometry=new THREE.BufferGeometry();
  for(const face of faces){
    const offset=positions.length/3;
    positions.push(...face.points.flat());normals.push(...face.points.flatMap(()=>face.normal));uv.push(...face.uv.flat());
    const key=JSON.stringify([face.material_id,face.colour,face.roughness]);
    if(!bindings.has(key)){
      let texture=null;
      if(face.image){
        if(!finishTextures.has(face.image)){
          const t=new THREE.TextureLoader().load('/'+face.image);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.flipY=false;finishTextures.set(face.image,t);
        }
        texture=finishTextures.get(face.image);
      }
      const alpha=face.colour[3] ?? 1;
      const material=new THREE.MeshStandardMaterial({map:texture,color:texture?0xffffff:new THREE.Color(...face.colour.slice(0,3)),roughness:face.roughness,opacity:alpha,transparent:alpha<1,depthWrite:alpha>=1,emissive:selected?0x1d4f9a:0,emissiveIntensity:selectedOpening?.3:selected?.025:0});
      bindings.set(key,materials.length);materials.push(material);
    }
    geometry.addGroup(indices.length,(face.points.length-2)*3,bindings.get(key));for(let j=1;j<face.points.length-1;j++)indices.push(offset,offset+j,offset+j+1);
  }
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geometry.setIndex(indices);
  return new THREE.Mesh(geometry,materials);
}

function realRoofMesh(storey,base,selected){
 const mesh=roofGeometry(storey,base),material=getMaterial(mesh.material_id),positions=[],uv=[],indices=[];let texture=null;
 if(material?.image){if(!finishTextures.has(material.image)){const t=new THREE.TextureLoader().load('/'+material.image);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.flipY=false;finishTextures.set(material.image,t);}texture=finishTextures.get(material.image);}
 for(const f of roofSurfaces(mesh,material?.tile_m)){const offset=positions.length/3;positions.push(...f.points.flat());uv.push(...f.uv.flat());for(let j=1;j<f.points.length-1;j++)indices.push(offset,offset+j,offset+j+1);}
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geometry.setIndex(indices);geometry.computeVertexNormals();
 return new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({map:texture,color:texture?0xffffff:material?new THREE.Color(...material.colour.slice(0,3)):0x48505b,roughness:material?.roughness??.85,emissive:selected?0x1d4f9a:0,emissiveIntensity:selected?.06:0}));
}

// every drawn level as a box, on the levels below it; the selected one tinted blue
function build(){
  levelsGroup.children.forEach(o => { o.geometry.dispose(); (Array.isArray(o.material)?o.material:[o.material]).forEach(mat=>mat.dispose()); });
  levelsGroup.clear();
  const lv = B.cur ? B.cur.storeys : [];
  if(geometryError(B.cur)) return new THREE.Box3();
  let base = foundationHeight(B.cur);
  const all = new THREE.Box3();
  lv.forEach((l, i) => {
    if(l.roof&&rectOf(l)){
      const mesh=realRoofMesh(l,base,i===B.sel);mesh.castShadow=mesh.receiveShadow=true;mesh.userData={level:i,entity_id:l.id,role:'roof'};levelsGroup.add(mesh);all.expandByObject(mesh);
      const edges=new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry),new THREE.LineBasicMaterial({color:i===B.sel?0x8fb6f2:0x555b62}));edges.userData.level=i;levelsGroup.add(edges);
    }else if((l.free_build||l.workshop!=null&&['modular','foliage','assets'].includes(B.cur.preset))&&!structural(l)){
      // Individual workshop walls and slabs are rendered by the modular editor.
    }else if(structural(l)){
      for(const piece of storeyRoomBoxes(B.cur,i,base)){
        const [x0,x1,y0,y1,z0,z1] = piece.bounds, sel = i === B.sel, selectedOpening=piece.opening_id && piece.opening_id===B.openingId;
        const rgba=piece.colour;
        const finished=needsFinishes(l)||!!piece.stair_id;
        const mesh = finished ? finishedMesh(piece,l,base,sel,selectedOpening) : new THREE.Mesh(new THREE.BoxGeometry(x1-x0,y1-y0,z1-z0), new THREE.MeshStandardMaterial({
          color: rgba ? new THREE.Color(...rgba.slice(0,3)) : piece.role === 'slab' ? 0x928775 : 0xdbd9d1, roughness:piece.role==='glass' ? .15 : .85,
          transparent:piece.role==='glass',opacity:rgba?.[3] ?? 1,depthWrite:piece.role!=='glass',
          emissive:sel ? 0x1d4f9a : 0, emissiveIntensity:selectedOpening ? .6 : sel ? .12 : 0 }));
        if(!finished)mesh.position.set((x0+x1)/2,(y0+y1)/2,(z0+z1)/2);
        mesh.castShadow = mesh.receiveShadow = piece.role!=='glass';
        mesh.userData = {level:i,entity_id:piece.id,wall_id:piece.wall_id,opening_id:piece.opening_id,role:piece.role,feature_id:piece.feature_id,stair_id:piece.stair_id,room_id:piece.room_id||l.rooms.find(r=>piece.id.startsWith(r.id+'_'))?.id};
        levelsGroup.add(mesh);
        // Slab tiles are implementation cells, not room boundaries or extra walls.
        if(!piece.rail_faces&&!(piece.role==='slab'&&isJoinedPlan(l))&&(piece.role!=='wall' || piece.id===piece.wall_id)){
          const edges = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry),new THREE.LineBasicMaterial({color:selectedOpening ? 0x4fe08a : sel ? 0x8fb6f2 : 0x555b62}));
          edges.position.copy(mesh.position); edges.userData={level:i,role:piece.role};levelsGroup.add(edges);
        }
        all.expandByObject(mesh);
      }
    }else if(!rectOf(l)&&!(l.workshop||[]).some(isRun)){
      // not drawn yet: a ghost of its height on the footprint of the level below, so what stands
      // above it (the roof) does not seem to float
      const fb = belowOf(lv, i), r = fb ? fb.rect : { x: 0, z: 0, w: 6, l: 6 }, sel = i === B.sel;
      const g = new THREE.BoxGeometry(r.w, l.height_m, r.l);
      const ghost = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: sel ? 0x3d7be0 : 0xd9a441, transparent: true, opacity: 0.1, depthWrite: false }));
      ghost.position.set(r.x, base + l.height_m / 2, r.z);
      ghost.userData.level = i;
      levelsGroup.add(ghost);
      const ed = new THREE.LineSegments(new THREE.EdgesGeometry(g), new THREE.LineDashedMaterial({ color: sel ? 0x8fb6f2 : 0xd9a441, dashSize: 0.5, gapSize: 0.35 }));
      ed.computeLineDistances(); ed.position.copy(ghost.position);ed.userData.level=i;
      levelsGroup.add(ed);
    }
    if(rectOf(l) && !l.free_build && !structural(l) && !l.roof && (l.workshop==null||!['modular','foliage','assets'].includes(B.cur.preset))){
      const r = rectOf(l), sel = i === B.sel;
      const mat = new THREE.MeshStandardMaterial({ color: colourOf(lv, i), roughness: 0.85,
        emissive: sel ? 0x1d4f9a : 0x000000, emissiveIntensity: sel ? 0.45 : 0 });
      const box = new THREE.Mesh(new THREE.BoxGeometry(r.w, l.height_m, r.l), mat);
      box.position.set(r.x, base + l.height_m / 2, r.z);
      box.castShadow = box.receiveShadow = true;
      box.userData.level = i;
      levelsGroup.add(box);
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(box.geometry),
        new THREE.LineBasicMaterial({ color: sel ? 0x8fb6f2 : 0x22272c }));
      edges.position.copy(box.position);edges.userData.level=i;
      levelsGroup.add(edges);
      all.expandByObject(box);
    }
    base += l.height_m;
  });
  if(B.cur)for(const piece of siteBoxes(B.cur)){
    const mesh=finishedMesh(piece,{rooms:[],walls:[],openings:[]},0,false,false);
    mesh.castShadow=mesh.receiveShadow=true;mesh.userData={site:true,site_id:piece.entity_id,role:piece.role};
    mesh.visible=B.storeyVisibility!=='active'||B.sel<=0;levelsGroup.add(mesh);all.expandByObject(mesh);
  }
  levelsGroup.children.forEach(o=>{const i=o.userData.level; if(i!==undefined)o.visible=!B.hiddenStoreys.has(lv[i].id)&&!(B.hideFloorSlabs&&o.userData.role==='slab')&&(B.storeyVisibility==='all'||i===B.sel||B.storeyVisibility==='connection'&&i===B.sel+1||B.storeyVisibility==='below'&&i<B.sel);});
  // the front arrow just past the building; the sun's shadows cover it
  ground.position.y = Math.min(0, all.isEmpty() ? 0 : all.min.y) - 0.03;
  const c = all.isEmpty() ? new THREE.Vector3() : all.getCenter(new THREE.Vector3());
  const size = all.isEmpty() ? new THREE.Vector3(10, 3, 10) : all.getSize(new THREE.Vector3());
  front.position.set(c.x, 0.03, (all.isEmpty() ? -5 : all.min.z) - 4);
  const reach = Math.max(size.x, size.y, size.z) * 0.8 + 20;
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: reach * 4 + 100 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.target.position.copy(c); sun.position.set(c.x + 45, 70 + size.y, c.z + 30);
  return all;
}
function fit(){
  const all = build();
  if(modularEditor?.hasParts())all.union(modularEditor.bounds());
  const c = all.isEmpty() ? new THREE.Vector3(0, 2, 0) : all.getCenter(new THREE.Vector3());
  const r = all.isEmpty() ? 12 : Math.max(8, all.getSize(new THREE.Vector3()).length() * 0.75);
  controls.target.copy(c);
  camera.position.set(c.x + r * 1.05, c.y + r * 0.85, c.z - r * 1.25);       // its front, and its right side
  camera.near = Math.max(0.05, r / 500); camera.far = r * 60 + 1000; camera.updateProjectionMatrix();
  scene.fog.near = r * 4; scene.fog.far = r * 4 + 160;
}
$('#btnBdFit').addEventListener('click', fit);
// Top: look straight down on the active floor, north (−Z) up, for drawing plans.
{const top=document.createElement('button');top.type='button';top.className='dc-tool';top.id='btnBdTop';top.title='Look straight down on the building (plan view)';
 top.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="4" y="4" width="16" height="16" rx="1"/><path d="M4 12h16M12 4v16"/></svg><span>Top</span>';
 $('#btnBdFit').after(top);
 top.addEventListener('click',()=>{const all=build(),plot=B.cur?siteOf(B.cur).plot:null,y=B.cur&&B.sel>=0?baseOf(B.cur.storeys,B.sel):0;let x=0,z=0,size=30;if(plot){x=plot.x;z=plot.z;size=Math.max(plot.w,plot.l)*1.1;}else if(!all.isEmpty()){const c=all.getCenter(new THREE.Vector3()),d=all.getSize(new THREE.Vector3());x=c.x;z=c.z;size=Math.max(d.x,d.z)*1.4+4;}const h=size/2/Math.tan(camera.fov*Math.PI/360)/Math.min(1,camera.aspect);controls.target.set(x,y,z);camera.position.set(x,y+h,z+1e-3);camera.near=Math.max(.05,h/500);camera.far=h*60+1000;camera.updateProjectionMatrix();controls.update();});}
function renderSnap(){
  $('#btnSnap').setAttribute('aria-pressed', SNAP.below ? 'true' : 'false');
  $('#snapBelow').checked = SNAP.below; $('#snapGrid').checked = SNAP.grid;
  if(document.activeElement !== $('#snapReach')) $('#snapReach').value = SNAP.reach;
  $('#snapReach').disabled = !SNAP.below;
}
function setSnap(key, v){
  SNAP[key] = v; saveSnap(); renderSnap(); renderMsg();
  if(key === 'below') say(v ? `Snap on: a rectangle's edges within ${m(SNAP.reach)} m of the floor below's edges go onto them.` : 'Snap off: rectangles are drawn without the floor below\'s edges.');
}
$('#btnSnap').addEventListener('click', () => setSnap('below', !SNAP.below));
// Snap (one mode at a time), in the View toolbar group and shared with Free build:
// Grid (0.5 m), Edges or Points of the walls and the floor below, or Off.
const snapMode=document.createElement('label');snapMode.className='dc-check';snapMode.title='Snap while drawing. Hold Ctrl or Alt to draw freely.';
snapMode.innerHTML='Snap <select id="snapMode"><option value="grid">Grid (0.5 m)</option><option value="edges">Edges</option><option value="points">Points (corners)</option><option value="off">Off</option></select>';
$('#btnSnap').before(snapMode);$('#btnSnap').hidden=true;
$('#snapMode').addEventListener('change',()=>{const v=$('#snapMode').value;SNAP.grid=v==='grid';SNAP.below=v==='edges'||v==='points';renderAll();});
let partInspector=null;
$('#snapBelow').addEventListener('change', () => setSnap('below', $('#snapBelow').checked));
$('#snapGrid').addEventListener('change', () => setSnap('grid', $('#snapGrid').checked));
$('#snapReach').addEventListener('input', () => {
  const v = parseFloat($('#snapReach').value);
  if(Number.isFinite(v)){ SNAP.reach = Math.min(20, Math.max(0.05, v)); saveSnap(); renderMsg(); }
});
renderSnap();

// ----------------------------------------------------------------- drawing a level's rectangle
const ray = new THREE.Raycaster();
function ndc(e){
  const r = renderer.domElement.getBoundingClientRect();
  return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
}
// where the pointer meets the plane at height y
function onPlane(e, y){
  camera.updateMatrixWorld();                                    // where it is now, even between frames
  ray.setFromCamera(ndc(e), camera);
  const p = new THREE.Vector3();
  return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), p) ? p : null;
}
// a coordinate snapped: to the nearest edge of the floor below within reach (Snap to the floor
// below), else to the half metre (Snap to the grid), else to the centimetre; Ctrl or Alt held: free
function snap(v, edges, free){
  if(!free && SNAP.below){
    let best = null;
    for(const [key, e] of edges) if(Math.abs(v - e) <= SNAP.reach && (!best || Math.abs(v - e) < Math.abs(v - best[1]))) best = [key, e];
    if(best) return { v: best[1], edge: best[0] };
  }
  return { v: !free && SNAP.grid ? Math.round(v / SNAP_M) * SNAP_M : Math.round(v * 100) / 100, edge: null };
}
// the sides of the rectangle on the floor below's edges, and those edges lit in the viewport
function showSnapped(d, y){
  const r = rectOf(B.cur.storeys[d.i]), below = belowOf(B.cur.storeys, d.i);
  d.snapped = [];
  if(r && below){
    const a = rectBox(r), b = rectBox(below.rect), on = (u, v) => Math.abs(u - v) < 1e-6;
    for(const k of ['x0', 'x1', 'z0', 'z1']) if(on(a[k], b[k])) d.snapped.push(k);
  }
  snapLines.children.forEach(o => o.geometry.dispose());
  snapLines.clear();
  if(r && d.snapped.length){
    const a = rectBox(r), t = Math.max(0.08, Math.max(r.w, r.l) / 120);    // thick enough to see at any size
    d.snapped.forEach(k => {
      const alongX = k[0] === 'z', len = alongX ? a.x1 - a.x0 : a.z1 - a.z0;
      const strip = new THREE.Mesh(new THREE.BoxGeometry(alongX ? len + t : t, t, alongX ? t : len + t), snapMat);
      strip.position.set(alongX ? (a.x0 + a.x1) / 2 : a[k], y + t / 2, alongX ? a[k] : (a.z0 + a.z1) / 2);
      strip.renderOrder = 10;
      snapLines.add(strip);
    });
  }
  snapLines.visible = snapLines.children.length > 0;
}
const snappedText = (d, belowName) => !d.snapped || !d.snapped.length ? ''
  : d.snapped.length === 4 ? `the same rectangle as the ${belowName}`
  : `on the ${belowName}'s ${d.snapped.map(k => SIDES[k]).join(d.snapped.length === 2 ? ' and ' : ', ')} edge${d.snapped.length > 1 ? 's' : ''}`;
function startDraw(i, mode = null){
  stairEditor?.cancel(false);openingEditor?.cancel(); B.openingId=null;
  const lv = B.cur.storeys;
  B.draw = { i, start: null, before: null, mode: mode || (structural(lv[i]) ? 'room' : 'footprint'), thickness: structural(lv[i]) ? rectangleRoom(lv[i]).thickness : B.cur.defaults.wall_thickness_m };
  const y = baseOf(lv, i), below = belowOf(lv, i);
  showDrawGrid(y, build());
  const bc = below && rectBox(below.rect);
  if(bc){
    belowLine.geometry.dispose();
    belowLine.geometry = new THREE.BufferGeometry().setFromPoints([[bc.x0, bc.z0], [bc.x1, bc.z0], [bc.x1, bc.z1], [bc.x0, bc.z1]]
      .map(([x, z]) => new THREE.Vector3(x, y + 0.05, z)));
  }
  belowLine.visible = !!bc;
  renderAll();
}
function endDraw(){ polyLine.visible = false; B.draw = null; showDrawGrid(null); belowLine.visible = false; snapLines.visible = false; renderAll(); }
function cancelDraw(){
  const surfaceActive=B.siteTool||B.paintTool||B.siteDragging||B.paintDragging||B.wallGraphTool;siteDrawing?.cancel();wallTool?.cancel();roomWidget?.cancel();painter?.cancel();
  modularEditor?.cancel();
  const stairActive=B.stairTool||B.stairDragging||stairEditor?.active(),openingActive=B.openingTool||B.openingDragging,wallActive=B.wallTool,featureActive=B.featureTool||B.featureDragging;stairEditor?.cancel(false);featureEditor?.cancel(false);wallEditor?.cancel(false);openingEditor?.cancel();
  if(!B.draw){if(surfaceActive||stairActive||openingActive||wallActive||featureActive)renderAll();return;}
  const d = B.draw;
  if(d.start){ B.cur.storeys[d.i] = JSON.parse(JSON.stringify(d.before)); if(!d.created) B.undo.pop(); }
  if(d.created){ B.sel = restore(B.cur, d.creation); B.undo.pop(); }
  B.press = null; endDraw();
  if(d.created) changed();
}
function selectLevel(index){
  if(!B.cur || !Number.isInteger(index) || index < 0 || index >= B.cur.storeys.length) return;
  const id=B.cur.storeys[index].id;
  cancelDraw();
  const found=B.cur.storeys.findIndex(storey=>storey.id===id);
  if(found>=0) B.sel=found;
  B.openingId=null; B.roomId=null; renderAll();
}
function drawMessage(){
  if(!B.draw) return null;
  const lv = B.cur.storeys, i = B.draw.i, name = levelName(lv, i), below = i > 0 ? levelName(lv, i - 1) : null;
  const r = rectOf(lv[i]), fb = belowOf(lv, i);
  if(B.draw.start && r){
    const on = fb ? snappedText(B.draw, levelName(lv, fb.k)) : '';
    return `${name}: ${m(r.w)} × ${m(r.l)} m${on ? ', ' + on + ' (green)' : ''}. Let go to keep it${SNAP.below || SNAP.grid ? '; hold Ctrl or Alt to draw freely' : ''}.`;
  }
  return i === 0 ? `Draw the ${name}: press and drag on the ground. Esc to stop.`
    : `Draw the ${name}: press and drag on the top of the ${below}${fb ? ` (its outline in orange${SNAP.below ? `; edges within ${m(SNAP.reach)} m snap to it` : ''})` : ''}. Esc to stop.`;
}
host.addEventListener('pointerdown', e => {
  if(!B.cur || e.button !== 0 || e.target.closest('.dc-modes, .vp-tools')) return;
  if(siteDrawing?.pointerDown(e))return;
  if(wallTool?.pointerDown(e))return;
  if(roomWidget?.pointerDown(e))return;
  if(painter?.pointerDown(e))return;
  if(modularEditor?.pointerDown(e))return;
  if(stairEditor?.pointerDown(e))return;
  if(featureEditor?.pointerDown(e))return;
  if(wallEditor?.pointerDown(e))return;
  if(openingEditor?.pointerDown(e))return;
  if(B.draw){
    const lv = B.cur.storeys, y = baseOf(lv, B.draw.i), p = onPlane(e, y);
    if(!p) return;
    e.stopPropagation(); e.preventDefault();                      // not a turn of the view
    const below = belowOf(lv, B.draw.i), bc = below && rectBox(below.rect);
    B.draw.edges = bc ? { x: [['x0', bc.x0], ['x1', bc.x1]], z: [['z0', bc.z0], ['z1', bc.z1]] } : { x: [], z: [] };
    B.draw.start = [snap(p.x, B.draw.edges.x, free(e)).v, snap(p.z, B.draw.edges.z, free(e)).v];
    B.draw.moved = false;
    B.draw.before = JSON.parse(JSON.stringify(lv[B.draw.i]));
    if(!B.draw.created) pushUndo();
    return;
  }
  B.press = { x: e.clientX, y: e.clientY };                       // a click (not a drag) picks a level
}, true);
window.addEventListener('pointermove', e => {
  if(siteDrawing?.pointerMove(e))return;
  if(wallTool?.pointerMove(e))return;
  if(roomWidget?.pointerMove(e))return;
  if(painter?.pointerMove(e))return;
  if(modularEditor?.pointerMove(e))return;
  if(stairEditor?.pointerMove(e))return;
  if(featureEditor?.pointerMove(e))return;
  if(wallEditor?.pointerMove(e))return;
  if(openingEditor?.dragMove(e))return;
  const d = B.draw;
  if(d && !d.start && d.mode === 'apartment' && d.poly?.length){ showPoly(e); return; }
  if(!d || !d.start) return;
  const lv = B.cur.storeys, p = onPlane(e, baseOf(lv, d.i));
  if(!p) return;
  d.moved = true;
  const x = snap(p.x, d.edges.x, free(e)).v, z = snap(p.z, d.edges.z, free(e)).v;
  const [x0, x1] = [Math.min(d.start[0], x), Math.max(d.start[0], x)], [z0, z1] = [Math.min(d.start[1], z), Math.max(d.start[1], z)];
  d.tooSmall = x1-x0 < Math.max(MIN_M,2*d.thickness+0.5) || z1-z0 < Math.max(MIN_M,2*d.thickness+0.5);
  const r = {x:(x0+x1)/2,z:(z0+z1)/2,w:Math.max(d.mode !== 'footprint' ? 2*d.thickness+0.5 : 0.5,x1-x0),l:Math.max(d.mode !== 'footprint' ? 2*d.thickness+0.5 : 0.5,z1-z0)};
  if(d.mode === 'apartment' && d.poly?.length) return;
  try { if(d.mode === 'room' || d.mode === 'apartment') setRectangleRoom(lv[d.i],r,d.thickness); else setFootprint(lv[d.i],r);lv[d.i].free_build=false;siteBoxes(B.cur); } catch(error) { d.tooSmall = true; }
  build(); showSnapped(d, baseOf(lv, d.i)); renderMsg();
});
window.addEventListener('pointerup', e => {
  if(siteDrawing?.pointerUp(e))return;
  if(wallTool?.pointerUp(e))return;
  if(roomWidget?.pointerUp(e))return;
  if(painter?.pointerUp(e))return;
  if(modularEditor?.pointerUp(e))return;
  if(stairEditor?.pointerUp(e))return;
  if(featureEditor?.pointerUp(e))return;
  if(wallEditor?.pointerUp(e))return;
  if(openingEditor?.dragUp(e))return;
  const d = B.draw;
  if(d && d.start && d.mode === 'apartment'){
    const lv = B.cur.storeys, r = rectOf(lv[d.i]);
    d.start = null;
    if(!d.moved || d.poly.length){ lv[d.i] = JSON.parse(JSON.stringify(d.before)); build(); apartmentCorner(e); renderMsg(); return; }
    lv[d.i] = JSON.parse(JSON.stringify(d.before));
    if(!r || d.tooSmall){ say(`Too small: drag a rectangle at least ${MIN_M} m each way.`, 'bad'); build(); renderMsg(); return; }
    finishApartmentDraw([[r.x-r.w/2,r.z-r.l/2],[r.x+r.w/2,r.z-r.l/2],[r.x+r.w/2,r.z+r.l/2],[r.x-r.w/2,r.z+r.l/2]]);
    return;
  }
  if(d && d.start){
    const lv = B.cur.storeys, r = rectOf(lv[d.i]), name = levelName(lv, d.i);
    d.start = null;
    if(!r || d.tooSmall || !d.moved){
      lv[d.i] = JSON.parse(JSON.stringify(d.before)); if(!d.created) B.undo.pop();
      say(`Too small: drag a rectangle at least ${MIN_M} m each way.`, 'bad');
      build(); renderMsg();
      return;
    }
    const first = !rectOf(d.before), fb = belowOf(lv, d.i), on = fb ? snappedText(d, levelName(lv, fb.k)) : '';
    endDraw(); changed();
    say(`${name}: ${m(r.w)} × ${m(r.l)} m, ${m(lv[d.i].height_m)} m high${on ? ', ' + on : ''}${first && d.i === 0 ? '. Add floor adds the First floor on top of it' : ''}.`, 'ok');
    if(first && B.cur.storeys.filter(l => rectOf(l)).length === 1) fit();
    return;
  }
  if(B.press && B.cur && !B.draw){
    const moved = Math.hypot(e.clientX - B.press.x, e.clientY - B.press.y);
    B.press = null;
    if(moved > 4 || e.target !== renderer.domElement) return;
    if(B.openingTool){openingEditor.place(e);return;}
    const hit=hitAt(e);
    partInspector?.select(hit);
    if(hit){if(stairEditor?.selectHit(hit))return;if(featureEditor?.selectHit(hit)){renderAll();return;}if(siteEditor?.selectHit(hit))return;openingEditor.selectHit(hit);renderAll();}
  }
});
function hitAt(e){camera.updateMatrixWorld();ray.setFromCamera(ndc(e),camera);return ray.intersectObjects(levelsGroup.children.filter(o=>o.isMesh&&o.visible),false)[0] || null;}
host.addEventListener('pointermove',e=>openingEditor?.pointerMove(e));
host.addEventListener('pointerleave',()=>{openingEditor?.leave();stairEditor?.leave();});
window.addEventListener('pointercancel',()=>cancelDraw());
window.addEventListener('keydown', e => {
  if(!B.visible || B.exporting) return;
  if(wallTool?.key(e))return;
  if(roomWidget?.key(e))return;
  if(e.key==='Escape'&&B.wallGraphTool&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)){e.preventDefault();cancelDraw();renderAll();return;}
  if(e.key.toLowerCase()==='f'&&(B.openingTool||B.openingId)&&!B.paintTool&&!B.siteTool&&!B.wallTool&&!B.featureTool&&!B.stairTool&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)){e.preventDefault();if(B.openingTool)openingEditor.flipPending();else $('#btnOpeningFlip').click();return;}
  if(e.key==='Escape'&&(B.siteTool||B.paintTool)&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)){e.preventDefault();cancelDraw();renderAll();return;}
  if((e.key==='Escape'||e.key==='Enter')&&B.wallTool&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)){e.preventDefault();cancelDraw();return;}
  if(e.key==='Escape'&&(B.featureTool||B.featureDragging)){e.preventDefault();cancelDraw();return;}
  if(e.key==='Escape'&&stairEditor?.active()){e.preventDefault();cancelDraw();return;}
  if(e.key==='Delete'&&stairEditor?.hasSelection()&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)){e.preventDefault();$('#btnStairDelete').click();return;}
  if(e.key==='Delete'&&featureEditor?.hasSelection()&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) {e.preventDefault();$('#btnFeatureDelete').click();return;}
  if(e.key==='Escape' && (B.openingTool||B.openingDragging)){e.preventDefault();cancelDraw();return;}
  if(e.key==='Delete' && B.openingId && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)){e.preventDefault();$('#btnOpeningDelete').click();return;}
  if(e.key === 'Escape' && B.draw){
    e.preventDefault(); cancelDraw(); return;
  }
  if((e.ctrlKey || e.metaKey) && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)){
    const key = e.key.toLowerCase();
    if(key === 'z'){ e.preventDefault(); if(e.shiftKey) redo(); else undo(); }
    else if(key === 'y'){ e.preventDefault(); redo(); }
  }
});

// ----------------------------------------------------------------- changes, undo, saving
function pushUndo(){
  if(!B.cur) return;
  B.undo.push(snapshot(B.cur, B.sel));
  B.redo = [];
  if(B.undo.length > 60) B.undo.shift();
}
const deletedBuildingTrash = [];
window.addEventListener('rta-cleanup-done', () => { deletedBuildingTrash.length = 0; });
async function undoDeletedBuilding(){
  const entry = deletedBuildingTrash.pop();
  if(!entry) return;
  try{
    const res = await fetch('/api/session-trash/undo', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ entry_id: entry.tid, kinds: ['building'] }) });
    const data = await res.json().catch(() => ({}));
    if(!res.ok) throw new Error(data.detail || res.statusText);
    await loadList(true);
    if(data.id) await open(data.id);
    say(`Restored building “${data.name || entry.name}” from session trash.`, 'ok');
  }catch(error){
    say('Could not restore building: ' + error.message, 'bad');
  }
}
function undo(){
  if(!B.cur){
    if(deletedBuildingTrash.length) undoDeletedBuilding();
    return;
  }
  if(B.siteDragging || B.paintDragging || B.draw || B.openingTool || B.openingDragging || B.featureDragging || B.stairTool || B.stairDragging){ cancelDraw(); return; }
  if(!B.undo.length){
    if(deletedBuildingTrash.length) undoDeletedBuilding();
    return;
  }
  const previous = takeHistory(B.undo, B.cur);
  if(!previous){ renderAll(); return; }
  B.redo.push(snapshot(B.cur, B.sel));
  B.sel = restore(B.cur, previous); B.openingId=previous.selected_opening_id || null; B.roomId=previous.selected_room_id||null;
  say('Undone.');partInspector?.render();
  wallEditor?.clearFeedback();
  changed();
}
$('#btnBdUndo').addEventListener('click', undo);
function redo(){
  if(!B.cur) return;
  if(B.siteDragging || B.paintDragging || B.draw || B.openingTool || B.openingDragging || B.featureDragging || B.stairTool || B.stairDragging){cancelDraw();return;}
  if(!B.redo.length) return;
  const next = takeHistory(B.redo, B.cur);
  if(!next){ renderAll(); return; }
  B.undo.push(snapshot(B.cur, B.sel));
  B.sel = restore(B.cur, next); B.openingId=next.selected_opening_id || null; B.roomId=next.selected_room_id||null;
  say('Redone.');partInspector?.render();wallEditor?.clearFeedback(); changed();
}
$('#btnBdRedo').addEventListener('click', redo);
function changed(){
  openingEditor?.clearError();
  B.editVersion += 1;
  renderAll();
  $('#bdSaved').textContent = 'saving…';
  clearTimeout(B.timer);
  B.timer = setTimeout(save, 400);
}
async function save(){
  clearTimeout(B.timer); B.timer = null;
  const b = B.cur;
  if(!b) return true;
  if(B.draw?.start){ B.timer = setTimeout(save, 400); return false; }
  const editVersion = B.editVersion;
  try{
    B.saving = saveQueue.save(b);
    await B.saving;
    if(B.cur === b){
      B.loadedLegacy = false;
      window.dispatchEvent(new Event('building-source-saved'));
      renderObjectNote();
      $('#bdSaved').removeAttribute('title');
      $('#bdSaved').textContent = B.editVersion === editVersion ? 'saved' : 'unsaved changes';
    }
    await loadList(true);
    return true;
  }catch(err){
    say('Building not saved: ' + err.message, 'bad');
    if(B.cur === b) $('#bdSaved').textContent = err.status === 409 ? 'reload required' : 'not saved';
    return false;
  }
}
async function flushSaves(){
  if(B.timer && !await save()) return false;
  try{ await saveQueue.drain(); return true; }catch(_){ return false; }
}

// ----------------------------------------------------------------- buildings: list, new, open, delete
async function loadList(quiet){
  try{
    const r = await fetch('/api/buildings');
    B.list = (await r.json()).buildings || [];
  }catch(_){ B.list = []; }
  renderList();
  if(!quiet&&modularEditor?.documents){await modularEditor.initializeDocuments();if(!B.cur&&B.list.length&&!modularEditor.documents.hasSession){const found=B.list.find(b=>(b.categories||['building']).includes(modularEditor.documents.category));if(found)await open(found.id);}}
  else if(!quiet && !B.cur && B.list.length) open(B.list[0].id);
}
async function open(id){
  if(modularEditor?.documents)return modularEditor.documents.openSaved(id);
  wallEditor?.cancel(false);
  if(!await flushSaves()) return;
  try{
    const r = await fetch('/api/buildings/' + id);
    if(!r.ok) throw new Error((await r.json()).detail || r.statusText);
    const response = await r.json();
    B.loadedLegacy = !!response.migration_required;
    B.exportRevision = response.export_revision ?? null;
    B.cur = readBuilding(response);
  }catch(err){ say('Building not opened: ' + err.message, 'bad'); return; }
  B.sel = B.cur.storeys.length ? B.cur.storeys.length - 1 : -1; B.undo = []; B.redo = []; B.sent = B.cur.object ? objectSource(B.cur) : null;
  if(B.draw) endDraw();
  $('#bdSaved').textContent = B.loadedLegacy ? 'legacy layout' : 'saved';
  $('#bdSaved').title = B.loadedLegacy ? 'Opens unchanged. Your first edit saves model v2 and keeps a backup of the original.' : '';
  renderAll(); fit();
}
function renderList(){
  const box = $('#bdList'); box.innerHTML = '';
  B.list.filter(b=>(b.categories||[b.preset==='assets'?'assets':b.preset==='foliage'?'foliage':'building']).includes(B.studioCategory||'building')).forEach(b => {
    const it = document.createElement('button');
    it.type = 'button'; it.className = 'bd-item'; it.disabled = B.exporting;
    it.setAttribute('aria-pressed', B.cur && B.cur.id === b.id ? 'true' : 'false');
    it.innerHTML = `<span></span><small>${b.levels} level${b.levels === 1 ? '' : 's'}${b.object ? ' · object' : ''}</small>`;
    it.firstChild.textContent = b.name;
    it.addEventListener('click', () => { if(!B.cur || B.cur.id !== b.id) open(b.id); });
    box.appendChild(it);
  });
  editorShell?.render();
  siteDrawing?.render();
  workflow?.render();
}
$('#btnBdNew').addEventListener('click', async () => {
  if(modularEditor?.documents){await modularEditor.documents.newTab();return;}
  wallEditor?.cancel(false);
  if(!await flushSaves()) return;
  if(B.draw) endDraw();
  B.cur = null; B.sel = -1; B.undo = []; B.redo = []; B.sent = null;
  B.loadedLegacy = false; B.exportRevision = null;
  $('#bdSaved').textContent = '';
  renderAll(); fit();
  say('New building: pick a preset in the catalog to start it.');
});
$('#btnBdDelete').addEventListener('click', async () => {
  const b = B.cur; if(!b) return;
  const wasLegacy = B.loadedLegacy;
  if(!confirm(`Delete the building "${b.name}"?` + (b.object ? ' The object made from it stays in the Objects panel.' : ''))) return;
  clearTimeout(B.timer); B.timer = null;
  let trashId = null;
  try{
    await saveQueue.drain();
    if(b.revision > 0 || wasLegacy){
      const response = await fetch('/api/buildings/' + b.id, { method: 'DELETE' });
      const body = await response.json().catch(() => ({}));
      if(!response.ok) throw new Error(body.detail || response.statusText);
      trashId = body.trash_entry_id || null;
    }
  }catch(error){ say('Building not deleted: ' + error.message, 'bad'); return; }
  if(trashId) deletedBuildingTrash.push({ tid: trashId, name: b.name });
  if(B.cur !== b){ await loadList(true); return; }
  if(B.draw) endDraw();
  B.cur = null; B.sel = -1; B.undo = []; B.redo = [];
  say(trashId ? `Deleted building ${b.name} (saved in session trash — press Ctrl+Z to undo).` : `Deleted the building ${b.name}.`);
  $('#bdSaved').textContent = '';
  await loadList(true);if(modularEditor?.documents)await modularEditor.documents.closeTab(modularEditor.documents.active.key);renderAll();fit();
});
$('#bdName').addEventListener('input', () => {
  if(!B.cur) return;
  B.cur.name = $('#bdName').value.trim() || 'Building';if(B.cur.properties)B.cur.properties.name=B.cur.name;
  changed();
});
$('#bdName').addEventListener('focus', pushUndo);

const unitPropertiesButton=document.createElement('button');unitPropertiesButton.type='button';unitPropertiesButton.className='btn secondary';unitPropertiesButton.id='btnBuildingUnits';unitPropertiesButton.textContent='Building & units · galleries';
$('#btnBdObject').before(unitPropertiesButton);
const buildingPropertiesEditor=window.createBuildingPropertyEditor();
unitPropertiesButton.onclick=()=>{if(!B.cur||B.exporting)return;buildingPropertiesEditor.open({title:'Building & units',model:B.cur,properties:{...(B.cur.properties||{}),name:B.cur.properties?.name||B.cur.name},note:'Assign rooms to each apartment. Publish with Use as object / Update object and export a new HTML scene.',onSave:async properties=>{pushUndo();B.cur.properties=properties;if(properties.name)B.cur.name=properties.name.slice(0,80);changed();}});};

// ----------------------------------------------------------------- presets
const PRESETS = [{id:'starter-house',name:'Starter house',title:'Ready to edit: two floors, door, windows, stone finishes and a gable roof'},{id:'apartments',name:'Apartment building',title:'Three floors, two apartments per floor, editable room assignments and galleries'},{id:'room',name:'Rectangular room',title:'Draw four real walls and a floor slab'}, { id: 'block', name: 'Simple block', title: 'Every level a box: draw its rectangle, set its height' }];
const presetIcon = '<svg viewBox="0 0 54 44" aria-hidden="true"><path d="M8 38 L8 26 L46 26 L46 38 Z" fill="#ccb08c"/><path d="M12 26 L12 15 L42 15 L42 26 Z" fill="#dbd9d1"/>'
  + '<path d="M12 15 L12 7 L42 7 L42 15 Z" fill="#c2c9d4"/><path d="M10 7 L10 4 L44 4 L44 7 Z" fill="#737880"/></svg>';
function renderPresets(){
  const box = $('#bdPresets'); box.innerHTML = '';
  PRESETS.forEach(p => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'bd-preset'; b.title = p.title; b.disabled = B.exporting || !!B.draw || !!geometryError(B.cur);
    b.setAttribute('aria-pressed', B.cur && B.cur.preset === p.id ? 'true' : 'false');
    b.innerHTML = presetIcon + `<span>${p.name}</span>`;
    const note=document.createElement('small');note.textContent={ 'starter-house':'Ready to edit · 2 floors + roof',apartments:'Generate shops and apartments',room:'Draw walls and a floor slab',block:'Simple solid volumes'}[p.id];b.append(note);
    b.addEventListener('click', () => usePreset(p));
    box.appendChild(b);
  });
}
function usePreset(p){
  if(p.id==='starter-house'){
    if(B.exporting||B.draw)return;
    if(B.cur?.storeys.length){say('Choose New building before adding a starter house. Your current design is kept.');return;}
    cancelDraw();const previous=B.cur,next=createStarterHouse('Starter house '+(B.list.length+1));
    if(previous){next.id=previous.id;next.revision=previous.revision;next.defaults.wall_asset_id=previous.defaults.wall_asset_id||null;}
    B.cur=previous||{...next,storeys:[]};pushUndo();Object.assign(B.cur,next);
    B.sel=0;B.sent=null;B.loadedLegacy=false;B.exportRevision=null;changed();fit();
    say('Starter house ready: two floors, door, windows, finishes and a gable roof. Select a floor, then use Details or Finish.','ok');return;
  }
  if(p.id==='apartments'){if(B.exporting||B.draw)return;if(B.cur?.storeys.length){say('Choose New building before creating the apartment preset.');return;}const previous=B.cur;B.cur=createBuilding('Apartment building '+(B.list.length+1),'apartments');B.cur.properties={units:[]};if(previous){B.cur.id=previous.id;B.cur.revision=previous.revision;B.cur.defaults.wall_asset_id=previous.defaults.wall_asset_id||null;}B.cur.storeys=[createStorey('floor',APT_HEIGHTS.ground)];B.sel=0;B.undo=[];B.redo=[];B.sent=null;B.loadedLegacy=false;B.exportRevision=null;changed();fit();beginApartmentDraw(0);return;}
  if(p.id === 'room'){ beginRoom(); return; }
  if(!B.cur){
    const n = B.list.length + 1;
    B.cur = createBuilding(`Building ${n}`, p.id);
    B.loadedLegacy = false; B.exportRevision = null;
    B.sel = -1; B.undo = []; B.redo = [];
    say(`${B.cur.name}: ${p.name}. Press Add floor: the Ground floor comes first, then draw its rectangle.`, 'ok');
    changed();
    return;
  }
  if(B.cur.preset !== p.id){ B.cur.preset = p.id; changed(); }
}

// ----------------------------------------------------------------- apartment preset
// The ground floor (and any later redraw) is drawn like a room: drag two corners for a
// rectangle, or click corner after corner for an L or other right-angled shape. Each storey is
// then filled: shops facing the front, apartments above, a roof terrace with rooftop items.
const polyLine=new THREE.Line(new THREE.BufferGeometry(),new THREE.LineBasicMaterial({color:0x4fe08a,depthTest:false}));polyLine.renderOrder=40;polyLine.visible=false;
function beginApartmentDraw(i){
  if(!B.cur||B.exporting)return;cancelDraw();
  const lv=B.cur.storeys,creation=snapshot(B.cur,B.sel);pushUndo();
  const original=lv[i];lv[i]={...createStorey('floor',original.height_m||APT_HEIGHTS.ground),id:original.id};B.sel=i;
  startDraw(i,'apartment');Object.assign(B.draw,{created:true,creation,poly:[],kind:original.generator?.kind||(i===0?'ground':'apartments')});
  if(!polyLine.parent)scene.add(polyLine);
  say(`${levelName(lv,i)}: drag two outside corners for a rectangle, or click corner after corner for an L or other shape and click the first corner to close it. Esc cancels.`);
}
function apartmentContext(i,kind){const lv=B.cur.storeys,ground=lv.find(s=>s.generator?.kind==='ground');return {thickness:B.cur.defaults.wall_thickness_m||.2,core:kind==='ground'?null:ground?.generator?.core||null,number:i};}
function generateLevel(i,kind,outline,seed=newSeed()){
  const lv=B.cur.storeys,{storey}=generateStorey(kind,outline,{seed,...apartmentContext(i,kind)});
  lv[i]={...storey,id:lv[i]?.id||storey.id};
  B.cur.properties={...(B.cur.properties||{}),units:unitList(B.cur)};return lv[i];
}
function describeLevel(lv,i){const s=lv[i],k=s.generator?.kind,count=(n,one,many)=>`${n} ${n===1?one:many}`,shops=s.rooms.filter(r=>/^Shop \d+$/.test(r.name)).length,flats=new Set(s.rooms.map(r=>/^Apt (\d+)/.exec(r.name)?.[1]).filter(Boolean)).size,extras=(s.features||[]).length;return k==='ground'?count(shops,'shop','shops')+(s.rooms.some(r=>/lobby/i.test(r.name))?', the entrance lobby':''):k==='apartments'?count(flats,'apartment','apartments')+', '+count(extras,'balcony','balconies'):'parapet and '+count(extras,'rooftop item','rooftop items');}
function finishApartmentDraw(outline){
  const d=B.draw,lv=B.cur.storeys;
  try{generateLevel(d.i,d.kind,outline);}catch(error){say(error.message,'bad');return false;}
  polyLine.visible=false;endDraw();B.sel=d.i;changed();fit();
  say(`${levelName(lv,d.i)}: ${describeLevel(lv,d.i)}. ${d.i===0?'Add floor stacks apartments above it, Roof adds the roof terrace. ':''}Randomize layout gives a new arrangement.`,'ok');return true;
}
function apartmentCorner(e){
  const d=B.draw,lv=B.cur.storeys,y=baseOf(lv,d.i),p=onPlane(e,y);if(!p)return;
  let c=[snap(p.x,[],free(e)).v,snap(p.z,[],free(e)).v];const last=d.poly.at(-1),first=d.poly[0];
  // Closing is checked on the click itself (within 0.6 m, or 14 screen pixels of the first corner).
  const r=renderer.domElement.getBoundingClientRect(),v=first&&new THREE.Vector3(first[0],y,first[1]).project(camera);
  const closes=first&&d.poly.length>=3&&(Math.hypot(c[0]-first[0],c[1]-first[1])<Math.max(.6,SNAP_M)||v.z<1&&Math.hypot((v.x+1)/2*r.width+r.left-e.clientX,(1-v.y)/2*r.height+r.top-e.clientY)<14);
  if(closes){
    const poly=[...d.poly];if(!(Math.abs(last[0]-first[0])<1e-6||Math.abs(last[1]-first[1])<1e-6))poly.push([first[0],last[1]]);
    try{cleanOutline(poly);}catch(error){say(error.message,'bad');return;}
    finishApartmentDraw(poly);return;
  }
  if(last){if(Math.abs(c[0]-last[0])>Math.abs(c[1]-last[1]))c[1]=last[1];else c[0]=last[0];}
  if(last&&Math.hypot(c[0]-last[0],c[1]-last[1])<.5)return;
  d.poly.push(c);showPoly(e);say(`${d.poly.length} corner${d.poly.length===1?'':'s'}. Click the next corner; click the first corner to close the outline. Esc cancels.`);
}
function showPoly(e){
  const d=B.draw;if(!d||d.mode!=='apartment'||!d.poly?.length){polyLine.visible=false;return;}
  const y=baseOf(B.cur.storeys,d.i)+.06,pts=d.poly.map(([x,z])=>new THREE.Vector3(x,y,z));
  const p=e&&onPlane(e,y-.06);if(p){const last=d.poly.at(-1);let c=[p.x,p.z];if(Math.abs(c[0]-last[0])>Math.abs(c[1]-last[1]))c[1]=last[1];else c[0]=last[0];pts.push(new THREE.Vector3(c[0],y,c[1]));}
  polyLine.geometry.dispose();polyLine.geometry=new THREE.BufferGeometry().setFromPoints(pts);polyLine.visible=true;
}
function beginRoom(){
  if(B.cur?.storeys[B.sel]?.rooms.length&&!B.exporting){
    cancelDraw();$('#wallDrawingMode').value='room';$('#wallDrawingMode').dispatchEvent(new Event('change'));$('#btnWallStart').click();return;
  }
  if(B.exporting || geometryError(B.cur)) return;
  cancelDraw();
  if(B.cur?.storeys[B.sel]?.rooms.length){$('#bdPlanProperties').scrollIntoView({block:'nearest'});say('Use Add joined room to extend this storey, or Add floor / Duplicate storey above for another level.');return;}
  if(!B.cur){ B.cur = createBuilding(`Building ${B.list.length+1}`, 'room'); B.loadedLegacy = false; B.exportRevision = null; B.undo=[]; B.redo=[]; }
  const creation = snapshot(B.cur,B.sel);
  pushUndo();
  const lv=B.cur.storeys, empty=lv[B.sel]?.kind==='floor'&&!rectOf(lv[B.sel]),at=empty?B.sel:hasRoof(lv)?lv.length-1:lv.length;
  if(!empty)lv.splice(at,0,createStorey('floor',3));B.sel=at;
  startDraw(at,'room'); B.draw.created=!empty; B.draw.creation=creation;
  say('Room tool: drag two outside corners. Escape cancels the new room.');
}
$('#btnRoom').addEventListener('click',beginRoom);

// ----------------------------------------------------------------- levels: create, delete, move, roof
$('#btnGroundFloor').addEventListener('click', () => {
  if(B.exporting || B.draw || geometryError(B.cur)) return;
  const ground=B.cur?.storeys.findIndex(s=>s.kind==='floor') ?? -1;
  if(ground>=0){selectLevel(ground);fit();if(!rectOf(B.cur.storeys[ground]))startDraw(ground,'room');return;}
  cancelDraw();
  if(!B.cur){B.cur=createBuilding(`Building ${B.list.length+1}`,'room');B.loadedLegacy=false;B.exportRevision=null;B.undo=[];B.redo=[];}
  pushUndo();B.cur.storeys.unshift(createStorey('floor',HEIGHT.ground));B.sel=0;
  changed();startDraw(0,'room');
  say('Ground floor: drag two corners to create walls and a floor. Then Add floor or Roof.');
});
$('#btnLvAdd').addEventListener('click', () => {
  if(!B.cur || B.exporting || B.draw || geometryError(B.cur) || B.cur.storeys.length>=200) return;
  if(B.cur.preset === 'apartments' && B.cur.storeys.some(s => s.generator)){ addApartmentFloor(); return; }
  const lv=B.cur.storeys,at=hasRoof(lv)?lv.length-1:lv.length,below=lv[at-1];
  if(!below || !rectOf(below)){say('Draw the ground floor first.','bad');return;}
  const freeBuild=!!modularEditor?.active(),draw=$('#dcFloorStart').value==='draw';
  const next=newFloorFromOutline(B.cur,below,{height:HEIGHT.floor,freeBuild,draw});
  // Clear tool selection before switching levels so old selections cannot edit the new floor.
  cancelDraw();pushUndo();lv.splice(at,0,next);B.sel=at;B.roomId=null;B.openingId=null;
  changed();fit();
  if(draw){startDraw(at,structural(below)?'room':undefined);say(`${levelName(lv,at)}: drag two corners. The outline below is your guide.`);}
  else say(`${levelName(lv,at)} added on the outline below${hasRoof(lv)?', under the roof':''}. ${freeBuild?'Use Free build to draw its walls.':'Use Walls to divide rooms, or Redraw footprint for another shape.'}`,'ok');
});
$('#btnRoof').addEventListener('click', () => {
  const lv=B.cur?.storeys;if(!lv?.length||B.exporting)return;cancelDraw();featureEditor?.clearSelection();
  if(B.cur.preset==='apartments'&&lv.some(s=>s.generator)){addApartmentRoof();return;}
  if(hasRoof(lv)){B.sel=lv.length-1;renderAll();roofEditor?.show();return;}
  const below=[...lv].reverse().find(s=>rectOf(s));if(!below){say('Draw a floor before adding a roof.','bad');return;}
  const roof=createStorey('roof',HEIGHT.roof);setFootprint(roof,rectOf(below));try{setRoof(roof);}catch(error){say(error.message,'bad');return;}pushUndo();lv.push(roof);B.sel=lv.length-1;changed();roofEditor?.show();say('Roof added. Choose its type, height and pitch in Roof properties.');
});
$('#btnLvDelete').addEventListener('click', () => {
  const lv = B.cur && B.cur.storeys, i = B.sel;
  if(!lv || i < 0 || i >= lv.length) return;
  try{siteBoxes({...B.cur,storeys:lv.filter((s,k)=>k!==i)});}catch(error){say(error.message,'bad');return;}
  if(B.draw) endDraw();
  pushUndo();
  const name = levelName(lv, i);
  lv.splice(i, 1);
  B.sel = lv.length ? Math.min(i, lv.length - 1) : -1;
  const moved = lv.slice(i).filter(l => l.kind !== 'roof').length;
  say(`Deleted the ${name}.` + (moved ? ` The ${moved} level${moved > 1 ? 's' : ''} above moved down and ${moved > 1 ? 'were' : 'was'} named again.` : ''));
  changed();
});
// Apartment floors stack on the outline below; the roof terrace closes the top.
function addApartmentFloor(){
  if(B.draw) endDraw();
  const lv=B.cur.storeys,terrace=lv.findIndex(s=>s.generator?.kind==='roof'),at=terrace>=0?terrace:hasRoof(lv)?lv.length-1:lv.length,below=lv[at-1],outline=outlineOf(below);
  if(!outline){say('Draw the ground floor first.','bad');return;}
  pushUndo();lv.splice(at,0,{...createStorey('floor',APT_HEIGHTS.apartments)});
  try{generateLevel(at,'apartments',outline);}catch(error){lv.splice(at,1);B.undo.pop();say(error.message,'bad');return;}
  B.sel=at;changed();say(`${levelName(lv,at)}: ${describeLevel(lv,at)}, on the outline of the floor below. Randomize layout gives a new arrangement; Redraw outline reshapes it.`,'ok');
}
function addApartmentRoof(){
  const lv=B.cur.storeys,existing=lv.findIndex(s=>s.generator?.kind==='roof');
  if(existing>=0){B.sel=existing;renderAll();say('The roof terrace is selected. Randomize layout moves its rooftop items.');return;}
  const top=[...lv].reverse().find(s=>s.kind==='floor'&&outlineOf(s));if(!top){say('Draw a floor before adding the roof.','bad');return;}
  pushUndo();lv.push(createStorey('floor',APT_HEIGHTS.roof));const at=lv.length-1;
  try{generateLevel(at,'roof',outlineOf(top));}catch(error){lv.pop();B.undo.pop();say(error.message,'bad');return;}
  B.sel=at;changed();say(`Roof terrace: ${describeLevel(lv,at)}. Randomize layout moves them.`,'ok');
}
$('#btnLvRandomize').addEventListener('click',()=>{
  const lv=B.cur?.storeys,s=lv?.[B.sel];if(!s?.generator||B.exporting)return;cancelDraw();pushUndo();
  try{generateLevel(B.sel,s.generator.kind,s.generator.outline);}catch(error){B.undo.pop();say(error.message,'bad');return;}
  changed();say(`${levelName(lv,B.sel)}: new layout, ${describeLevel(lv,B.sel)}.`,'ok');
});
// up (+1) or down (-1) the building: the levels swap places, names and heights follow
function moveLevel(i, d){
  const lv = B.cur.storeys, j = i + d;
  if(j < 0 || j >= lv.length || lv[i].kind === 'roof' || lv[j].kind === 'roof') return;
  try{const ordered=[...lv];[ordered[i],ordered[j]]=[ordered[j],ordered[i]];siteBoxes({...B.cur,storeys:ordered});}catch(error){say(error.message,'bad');return;}
  if(B.draw) endDraw();
  pushUndo();
  const was = levelName(lv, i), other = levelName(lv, j);
  [lv[i], lv[j]] = [lv[j], lv[i]];
  B.sel = j;
  say(`The ${was} moved ${d > 0 ? 'up' : 'down'}: it is now the ${levelName(lv, j)}, and the ${other} is now the ${levelName(lv, i)}.`);
  changed();
}

// ----------------------------------------------------------------- the selected level's options
function renderRoomProperties(storey){
  const error=geometryError(B.cur), room=storey && !error ? rectangleRoom(storey,B.roomId) : null;
  $('#bdRoomProperties').hidden=!room;
  if(!room) return;
  const values={roomName:room.room.name,roomWallThickness:room.thickness,roomSlabThickness:B.cur.defaults.slab_thickness_m};
  for(const [id,value] of Object.entries(values)){
    const el=$('#'+id); el.disabled=B.exporting || !!B.draw || B.wallTool;
    if(document.activeElement !== el) el.value=value;
  }
  const r=room.rect;
  $('#roomWallThickness').disabled=B.exporting||!!B.draw||B.wallTool||isJoinedPlan(storey);
  $('#bdRoomInterior').textContent=room.rectangular===false?'Shaped room: independent floor finish. Slab thickness applies to every room.':`Clear interior: ${m(r.w-2*room.thickness)} × ${m(r.l-2*room.thickness)} m. Slab thickness applies to all rooms in this building.`;
}
for(const id of ['roomName','roomWallThickness','roomSlabThickness']){
  const el=$('#'+id);
  el.addEventListener('focus',pushUndo);
  el.addEventListener('input',()=>{
    const storey=B.cur?.storeys[B.sel]; if(!storey || geometryError(B.cur) || B.exporting) return;
    const room=rectangleRoom(storey,B.roomId); if(!room) return;
    try{
      if(id==='roomName') room.room.name=el.value.trim() || 'Room';
      else{
        const v=parseFloat(el.value); if(!Number.isFinite(v)) return;
        const thickness=Math.min(5,Math.max(0.02,v));
        if(id==='roomWallThickness') setRectangleRoom(storey,rectOf(storey),thickness);
        else {siteBoxes({...B.cur,defaults:{...B.cur.defaults,slab_thickness_m:thickness}});B.cur.defaults.slab_thickness_m=thickness;}
      }
      el.setCustomValidity(''); changed();
    }catch(error){ el.setCustomValidity(error.message); openingEditor?.showError(error.message); say(error.message,'bad'); }
  });
  el.addEventListener('blur',()=>{el.setCustomValidity('');renderAll();});
}
const FIELDS = [['#lvH', 'height_m'], ['#lvW', 'w'], ['#lvL', 'l'], ['#lvX', 'x'], ['#lvZ', 'z']];
FIELDS.forEach(([id, key]) => {
  const el = $(id);
  el.addEventListener('focus', () => pushUndo());
  el.addEventListener('blur',()=>renderAll());
  el.addEventListener('input', () => {
    const l = B.cur && B.cur.storeys[B.sel]; if(!l) return;
    const before=structuredClone(l);
    const v = parseFloat(el.value); if(!Number.isFinite(v)) return;
    try {
      if(key === 'height_m') { const height=Math.min(100,Math.max(.1,v));if(structural(l)) setRoomHeight(l,height);else if(l.roof)setRoof(l,{},height);else l.height_m=height; }
      else if(rectOf(l)){
        const r={...rectOf(l)}, room=rectangleRoom(l);
        r[key]=key === 'w' || key === 'l' ? Math.min(2000,Math.max(room ? 2*room.thickness+0.5 : 0.5,v)) : Math.min(5000,Math.max(-5000,v));
        if(room) setRectangleRoom(l,r,room.thickness); else setFootprint(l,r);
      }
      siteBoxes(B.cur);
    } catch(error){Object.assign(l,before);openingEditor?.showError(error.message);say(error.message,'bad');return;}
    changed();
  });
});
$('#btnLvDraw').addEventListener('click', () => { if(!B.cur || B.sel < 0) return; if(B.cur.storeys[B.sel].generator) beginApartmentDraw(B.sel); else startDraw(B.sel); });
$('#btnLvSame').addEventListener('click', () => {
  const lv = B.cur && B.cur.storeys, below = lv && belowOf(lv, B.sel);
  if(lv?.[B.sel]?.generator && B.sel > 0){ const outline = outlineOf(lv[B.sel-1]); if(!outline) return; pushUndo(); try{ generateLevel(B.sel, lv[B.sel].generator.kind, outline); }catch(error){ B.undo.pop(); say(error.message,'bad'); return; } changed(); say(`${levelName(lv,B.sel)}: the outline of the ${levelName(lv,B.sel-1)}, ${describeLevel(lv,B.sel)}.`,'ok'); return; }
  if(!below) return;
  pushUndo();
  try { const room=rectangleRoom(lv[B.sel]); if(room) setRectangleRoom(lv[B.sel],below.rect,room.thickness); else setFootprint(lv[B.sel],below.rect); } catch(error){ B.undo.pop(); say(error.message,'bad'); return; }
  if(B.draw) endDraw();
  say(`${levelName(lv, B.sel)}: the same rectangle as the ${levelName(lv, below.k)}, ${m(below.rect.w)} × ${m(below.rect.l)} m.`, 'ok');
  changed();
});
$('#btnBdObject').addEventListener('click', async () => {
  const b = B.cur; if(!b) return;
  cancelDraw();
  B.exporting = true; renderAll();
  if(!await save()){ B.exporting = false; renderAll(); return; }
  try{
    const r = await fetch(`/api/buildings/${b.id}/object`, { method: 'POST' });
    const res = await r.json();
    if(!r.ok) throw new Error(res.detail || r.statusText);
    b.object = res.id; b.revision = res.building_revision; B.exportRevision = res.source_revision;
    B.sent = objectSource(b);
    say(res.updated ? `${res.name}: its object updated, ${m(res.width_m)} × ${m(res.depth_m)} × ${m(res.height_m)} m; its placements follow.`
      : `${res.name} is now an object in the Generate tab (Objects): ${m(res.width_m)} × ${m(res.depth_m)} × ${m(res.height_m)} m. `
        + 'Place it, put it in a package, or press Place automatically on islands.', 'ok');
    window.dispatchEvent(new Event('objects-changed'));
    await loadList(true);
  }catch(err){ say('Not made an object: ' + err.message, 'bad'); }
  B.exporting = false; renderAll();
});

$('#btnBuildingRoadPreview').addEventListener('click',async()=>{
  const b=B.cur;if(!b || B.exporting)return;
  cancelDraw();B.exporting=true;renderAll();
  try{
    if(!await save())throw new Error('Save the building before making the road preview.');
    $('#roadPreviewNote').textContent='Building the styled road scene…';
    const r=await fetch(`/api/buildings/${b.id}/road-preview`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({count:Number($('#roadPreviewCount').value),gap_m:Number($('#roadPreviewGap').value)})});
    const result=await r.json();if(!r.ok)throw new Error(result.detail || r.statusText);
    b.object=result.object;b.revision=result.building_revision;B.exportRevision=result.source_revision;B.sent=objectSource(b);
    await loadList(true);window.dispatchEvent(new Event('objects-changed'));
    if(!window.openBuildingRoadScene)throw new Error('The 3D viewer is still loading; try again.');
    await window.openBuildingRoadScene(result);
    $('#roadPreviewNote').textContent='Road preview opened in 3D. Update view keeps its placements; download its self-contained GLB there.';
  }catch(error){$('#roadPreviewNote').textContent='Road preview failed: '+error.message;say(error.message,'bad');}
  finally{B.exporting=false;renderAll();}
});
window.addEventListener('building-open',event=>open(event.detail));

// ----------------------------------------------------------------- drawing the panels
function renderMsg(){
  const t = !B.cur&&B.studioCategory==='foliage'?'Choose a trunk, complete crown, grass patch or whole plant. Click to place it in this document.':!B.cur&&B.studioCategory==='assets'?'Choose a court or pool, then click to place it in this document.':!B.cur ? 'Start with Ground floor: drag two corners for walls and a slab. Or choose a preset below.'
    : geometryError(B.cur) ? geometryError(B.cur)
    : B.stairTool ? 'Stairs: click to place; drag to size. Escape finishes.'
    : B.featureTool ? 'Architecture: drag to draw; drag an addition to move it. Escape finishes.'
    : B.wallTool ? wallEditor?.message()
    : B.openingTool ? openingEditor?.message()
    : B.draw ? drawMessage()
    : !B.cur.storeys.length ? 'Choose Ground floor to begin, or choose a preset below.'
    : structural(B.cur.storeys[B.sel]) ? `${(B.cur.storeys[B.sel].rooms.find(r=>r.id===B.roomId)||B.cur.storeys[B.sel].rooms[0]).name}: ${m(rectangleRoom(B.cur.storeys[B.sel],B.roomId).rect.w)} × ${m(rectangleRoom(B.cur.storeys[B.sel],B.roomId).rect.l)} m outside · ${m(B.cur.storeys[B.sel].height_m)} m walls${rectangleRoom(B.cur.storeys[B.sel],B.roomId).rectangular===false?' · shaped room bounds':''}` : null;
  msgEl.hidden = !t; if(t) msgEl.textContent = t;
}
function renderLevels(){
  const lv = B.cur ? B.cur.storeys : [], box = $('#bdLevels');
  box.innerHTML = '';
  $('#bdLevelCount').textContent = lv.length ? `${lv.length}, ${m(baseOf(lv, lv.length))} m high` : '';
  for(let i = lv.length - 1; i >= 0; i--){
    const l = lv[i], below = belowOf(lv, i), oh = overhang(rectOf(l), below && below.rect);
    const row = document.createElement('div');
    row.className = 'bd-lv'; row.setAttribute('role', 'option'); row.setAttribute('aria-selected', i === B.sel ? 'true' : 'false');
    row.dataset.level = i;
    const sub = !rectOf(l) ? '<small class="warn">not drawn yet</small>'
      : `<small${oh.most > 0 ? ' class="warn"' : ''}>${m(rectOf(l).w)} × ${m(rectOf(l).l)} m · ${m(l.height_m)} m high${oh.most > 0 ? ' · sticks out' : ''}</small>`;
    const roof = l.kind === 'roof';
    const editable = !geometryError(B.cur) && !B.exporting && !B.draw;
    const up = editable && !roof && i + 1 < lv.length && lv[i + 1].kind !== 'roof', down = editable && !roof && i > 0;
    row.innerHTML = `<span class="sw" style="background:${hex(colourOf(lv, i))}"></span><span><b></b>${sub}</span>`
      + `<button type="button" class="up" title="Move up the building" aria-label="Move ${levelName(lv, i)} up" ${up ? '' : 'disabled'}>↑</button>`
      + `<button type="button" class="down" title="Move down the building" aria-label="Move ${levelName(lv, i)} down" ${down ? '' : 'disabled'}>↓</button>`;
    row.querySelector('b').textContent = levelName(lv, i);
    const visibility=document.createElement('button'),hidden=B.hiddenStoreys.has(l.id);visibility.type='button';visibility.className='level-visibility';visibility.textContent=hidden?'Show':'Hide';visibility.title=`${hidden?'Show':'Hide'} ${levelName(lv,i)}`;visibility.setAttribute('aria-label',visibility.title);visibility.setAttribute('aria-pressed',String(hidden));visibility.addEventListener('click',()=>{if(hidden)B.hiddenStoreys.delete(l.id);else B.hiddenStoreys.add(l.id);renderAll();});row.append(visibility);
    row.addEventListener('click', ev => {
      if(ev.target.closest('button')) return;
      selectLevel(i);
    });
    row.querySelector('.up').addEventListener('click', () => moveLevel(i, +1));
    row.querySelector('.down').addEventListener('click', () => moveLevel(i, -1));
    box.appendChild(row);
  }
  const has = !!B.cur;
  unitPropertiesButton.disabled=!has||B.exporting||!!B.draw;
  const locked = !!geometryError(B.cur) || B.exporting || !!B.draw || B.wallTool;
  $('#btnGroundFloor').disabled = locked || (!lv.some(s=>s.kind==='floor') && lv.length>=200);
  $('#btnGroundFloor').setAttribute('aria-pressed',String(has && B.sel===0));
  $('#btnLvAdd').disabled = !has || locked || !lv.some(s=>s.kind==='floor'&&rectOf(s)) || lv.length>=200;
  $('#dcFloorStart').disabled = $('#btnLvAdd').disabled || B.cur?.preset==='apartments';
  $('#btnLvDelete').disabled = !has || B.sel < 0 || locked;
  $('#btnLvDelete').textContent = B.sel >= 0 && lv[B.sel] && lv[B.sel].kind === 'roof' ? 'Delete roof' : 'Delete floor level';
  $('#btnRoof').disabled = !has || !lv.some(s=>rectOf(s)) || locked || (!hasRoof(lv)&&lv.length>=200);
  $('#btnRoof').title = !lv.length ? 'Create a floor level first' : hasRoof(lv) ? 'Select and edit the roof' : 'Add a real roof over the top floor';
  $('#btnBdUndo').disabled = !B.undo.length || !!geometryError(B.cur) || B.exporting;
  $('#btnBdRedo').disabled = !B.redo.length || B.exporting || !!B.draw || !!geometryError(B.cur);
}
function renderLevelBox(){
  const lv = B.cur ? B.cur.storeys : [], l = lv[B.sel];
  FIELDS.forEach(([id, key]) => {
    const el = $(id);
    el.disabled = !l || geometryError(B.cur) || B.exporting || !!B.draw || B.wallTool || B.stairTool || B.stairDragging || (key !== 'height_m' && (!rectOf(l)||isJoinedPlan(l)));
    if(document.activeElement !== el) el.value = !l ? '' : key === 'height_m' ? m(l.height_m) : rectOf(l) ? m((structural(l)&&!geometryError(B.cur)?rectangleRoom(l,B.roomId).rect:rectOf(l))[key]) : '';
  });
  const generated = !!l?.generator;
  $('#btnLvDraw').disabled = !l || geometryError(B.cur) || B.exporting || !!B.draw || B.wallTool || (isJoinedPlan(l) && !generated);
  $('#btnLvDraw').textContent = generated ? 'Redraw outline' : structural(l) ? 'Redraw room' : !l || !rectOf(l) ? 'Draw footprint' : 'Redraw footprint';
  $('#btnLvRandomize').hidden = !generated; $('#btnLvRandomize').disabled = B.exporting || !!B.draw;
  const below = l && belowOf(lv, B.sel);
  $('#btnLvSame').disabled = !below || geometryError(B.cur) || B.exporting || !!B.draw || B.wallTool || (isJoinedPlan(l) && !generated);
  if(!l){ $('#bdRoomProperties').hidden=true; $('#bdLvTitle').textContent = 'No level selected'; $('#bdLvRange').textContent = ''; $('#bdLvNote').textContent = ''; return; }
  renderRoomProperties(l);
  const y0 = baseOf(lv, B.sel);
  $('#bdLvTitle').textContent = levelName(lv, B.sel) + (structural(l) ? ' · Room' : '');
  $('#bdLvRange').textContent = `${m(y0)} to ${m(y0 + l.height_m)} m`;
  const oh = overhang(rectOf(l), below && below.rect);
  $('#bdLvNote').textContent = !rectOf(l) ? 'Not drawn yet: press Draw footprint, then press and drag in the viewport.'
    + (below ? ` Match below copies the ${levelName(lv, below.k)}.` : '')
    : oh.all ? `It stands wholly off the ${levelName(lv, below.k)}: nothing holds it up (orange on its plan).`
    : oh.most > 0 ? `It sticks out past the ${levelName(lv, below.k)} by up to ${m(oh.most)} m (orange on its plan).`
    : B.sel > 0 && !below ? 'The levels below it are not drawn yet.' : '';
  if(structural(l) && !geometryError(B.cur)) $('#bdLvNote').textContent = isJoinedPlan(l)?'Joined rooms share wall geometry. Select a room to edit its name and finishes. Duplicate the storey for another independent level.':'Outside dimensions. Open top; floor slab sits below finished floor level. Resize keeps all four wall identities.';
}
function renderPlans(){
  const lv = B.cur ? B.cur.storeys : [], box = $('#bdPlans');
  box.innerHTML = '';
  const drawn = lv.map(l => rectOf(l)).filter(Boolean);
  if(!drawn.length){ box.innerHTML = '<div class="note">Each level\'s plan shows here once it is drawn.</div>'; return; }
  // one scale for every plan, so sizes compare; the top of each plan is the front
  const bs = drawn.map(rectBox);
  let x0 = Math.min(...bs.map(b => b.x0)), x1 = Math.max(...bs.map(b => b.x1)), z0 = Math.min(...bs.map(b => b.z0)), z1 = Math.max(...bs.map(b => b.z1));
  const pad = Math.max(x1 - x0, z1 - z0) * 0.08 + 0.5;
  x0 -= pad; x1 += pad; z0 -= pad; z1 += pad;
  const aspect = Math.min(1.2, Math.max(0.35, (z1 - z0) / (x1 - x0)));
  for(let i = lv.length - 1; i >= 0; i--){
    const l = lv[i], below = belowOf(lv, i), oh = overhang(rectOf(l), below && below.rect);
    const card = document.createElement('div');
    card.className = 'bd-plan'; card.setAttribute('aria-selected', i === B.sel ? 'true' : 'false');
    const R = (b, attrs) => `<rect x="${b.x0}" y="${b.z0}" width="${b.x1 - b.x0}" height="${b.z1 - b.z0}" vector-effect="non-scaling-stroke" ${attrs}/>`;
    let svg = `<svg viewBox="${x0} ${z0} ${x1 - x0} ${z1 - z0}" preserveAspectRatio="xMidYMid meet" style="aspect-ratio:${1 / aspect}">`;
    if(below) svg += R(rectBox(below.rect), 'fill="none" stroke="#98A0A8" stroke-width="1.2" stroke-dasharray="4 3"');
    if(rectOf(l)){
      if(!structural(l))svg += R(rectBox(rectOf(l)), `fill="${hex(colourOf(lv, i))}" fill-opacity=".85" stroke="${i === B.sel ? '#8FB6F2' : '#E4E7EA'}" stroke-width="${i === B.sel ? 2 : 1.2}"`);
      if(structural(l) && !geometryError(B.cur)){
        const t=rectangleRoom(l).thickness, b=rectBox(rectOf(l));
        for(const room of l.rooms){const r=roomRegion(l,room);svg+=`<polygon points="${r.points.map(p=>p.join(',')).join(' ')}" fill="${room.id===B.roomId?'#546478':'#444b53'}" stroke="#dbd9d1" stroke-width="${t}"/>`;}
        for(const o of l.openings){
          const wall=l.walls.find(w=>w.id===o.wall_id), bounds=wallBox(wall,o.offset_m,o.offset_m+o.width_m,0,1,t+.02);
          svg+=R({x0:bounds[0],x1:bounds[1],z0:bounds[4],z1:bounds[5]},'fill="#444b53" stroke="none"');
        }
        for(const piece of roomBoxes(l,0,B.cur.defaults.slab_thickness_m).filter(p=>p.opening_id && p.bounds[2]<=1.2 && p.bounds[3]>=1.2)){
          const v=piece.bounds;
          svg+=R({x0:v[0],x1:v[1],z0:v[4],z1:v[5]},`fill="${piece.role==='glass'?'#83b7d9':piece.role==='door-leaf'?'#a98255':'#303943'}" stroke="#b6c6d6" stroke-width=".6"`);
        }
      }
      oh.parts.forEach(p => { svg += R(p, 'fill="#D9A441" fill-opacity=".75" stroke="none"'); });
    }
    svg += '</svg>';
    const head = rectOf(l) ? `${m(rectOf(l).w)} × ${m(rectOf(l).l)} m · ${m(l.height_m)} m high` : 'not drawn yet';
    card.innerHTML = `<div class="h"><b></b><small>${head}</small></div>${svg}`
      + (oh.most > 0 ? `<div class="w">Sticks out ${m(oh.most)} m past the ${levelName(lv, below.k)}${oh.all ? ', wholly off it' : ''}.</div>` : '');
    card.querySelector('b').textContent = levelName(lv, i);
    card.addEventListener('click', () => selectLevel(i));
    box.appendChild(card);
  }
}
function renderObjectNote(){
  $('#bdObjNote').textContent = !B.cur ? 'Its front, towards the top of the plans, is the object\'s front (+Y): the side that faces the street.'
    : B.cur.object ? (B.exportRevision !== null && B.exportRevision !== B.cur.revision || B.sent && B.sent !== objectSource(B.cur) ? 'Changed since it was made an object: press Update object; its placements follow.'
                       : 'An object in the Generate tab (Objects). Update object after changes; its placements follow.')
    : 'Its front, towards the top of the plans, is the object\'s front (+Y): the side that faces the street.';
}
function renderAll(){
  const has = !!B.cur;
  unitPropertiesButton.disabled=!has||B.exporting||!!B.draw;
  $('#btnRoom').disabled = B.exporting || !!geometryError(B.cur);
  $('#btnRoom').setAttribute('aria-pressed',String(B.draw?.mode === 'room'));
  $('#bdName').disabled = !has || B.exporting;
  if(document.activeElement !== $('#bdName')) $('#bdName').value = has ? B.cur.name : '';
  $('#btnBdDelete').disabled = !has || B.exporting;
  $('#btnBdNew').disabled = B.exporting;
  const drawnAny = has && !B.draw && !geometryError(B.cur) && !B.exporting && B.cur.storeys.some(l => rectOf(l));
  $('#btnBdObject').disabled = !drawnAny;
  $('#bdRoadSceneProperties').hidden=!has || !B.cur.storeys.some(l=>structural(l));
  $('#btnBuildingRoadPreview').disabled=!drawnAny;
  $('#roadPreviewCount').disabled=$('#roadPreviewGap').disabled=B.exporting;
  $('#btnBdObject').textContent = has && B.cur.object ? 'Update object' : 'Use as object';
  renderObjectNote();
  if(!B.cur?.storeys[B.sel]?.openings.some(o=>o.id===B.openingId)) B.openingId=null;
  stairEditor?.render();featureEditor?.render();siteEditor?.render();planEditor?.render();renderPresets(); renderList(); renderLevels(); renderLevelBox(); renderPlans(); openingEditor?.render(); styleEditor?.render(); wallEditor?.render(); roofEditor?.render(); renderMsg();
  build();
  modularEditor?.render();
  editorShell?.render();
  siteDrawing?.render();
  workflow?.render();
}
const slabToggle=document.createElement('button');slabToggle.type='button';slabToggle.id='btnFloorSlabs';slabToggle.className=$('#btnBdGrid').className;slabToggle.textContent='Hide floor slabs';slabToggle.title='Hide or show floor slabs in this editor; exports keep every floor';slabToggle.setAttribute('aria-pressed','false');$('#btnBdGrid').after(slabToggle);slabToggle.addEventListener('click',()=>{B.hideFloorSlabs=!B.hideFloorSlabs;slabToggle.textContent=B.hideFloorSlabs?'Show floor slabs':'Hide floor slabs';slabToggle.setAttribute('aria-pressed',String(B.hideFloorSlabs));renderAll();});
editorShell = createBuildingShell({
  state: () => B, cancelDrawing: cancelDraw, selectLevel, levelName,
  toggleGrid: visible => { gridVisible = visible; grid.visible = visible; if(drawGrid) drawGrid.visible = visible; }
});
partInspector=createPartInspector({state:()=>B,pushUndo,changed,say,host:$('#dcInspector')});
roomWidget=createRoomWidget({state:()=>B,scene,camera,canvas:renderer.domElement,controls,onPlane,baseOf,snapStep:e=>e.altKey||!SNAP.grid? .01:.5,pushUndo,changed,renderAll,say,selection:()=>partInspector.selection,select:id=>partInspector.selectRoom(B.sel,id),addFloor:()=>$('#btnLvAdd').click()});
openingEditor=createOpeningEditor({state:()=>B,pushUndo,changed,renderAll,renderMsg,cancelDrawing:cancelDraw,hitAt,scene,controls,onPlane,clearArchitectureSelection:()=>{featureEditor?.clearSelection();stairEditor?.clearSelection();},baseOf,snapStation:(value,event)=>!free(event) && SNAP.grid ? Math.round(value*10)/10 : Math.round(value*100)/100});
featureEditor=createFeatureEditor({state:()=>B,pushUndo,changed,renderAll,cancelDrawing:cancelDraw,scene,camera,controls,canvas:renderer.domElement,onPlane,hitAt,baseOf,snapOptions:event=>({step:(!free(event)&&SNAP.grid)?.5:.01}),onStairs:()=>stairEditor?.begin(),clearStairSelection:()=>stairEditor?.clearSelection(),showError:message=>say(message,'bad')});
siteEditor=createSiteEditor({state:()=>B,pushUndo,changed,cancelDrawing:cancelDraw,showError:message=>say(message,'bad')});
planEditor=createPlanEditor({state:()=>B,pushUndo,changed,renderAll,cancelDrawing:cancelDraw,fit,beginSharedDoor:id=>openingEditor.beginSharedDoor(id),showError:message=>say(message,'bad')});
wallEditor=createWallEditor({state:()=>B,pushUndo,changed,renderAll,renderMsg,cancelDrawing:cancelDraw,scene,camera,controls,canvas:renderer.domElement,onPlane,hitAt,baseOf,snapOptions:event=>({step:(!free(event)&&SNAP.grid)? .5:.01,reach:(!free(event)&&SNAP.below)? .18:0}),showError:message=>say(message,'bad')});
styleEditor=createStyleEditor({state:()=>B,pushUndo,changed,renderAll,cancelDrawing:cancelDraw,showStyles:()=>editorShell.showStyles()});
stairEditor=createStairEditor({state:()=>B,pushUndo,changed,renderAll,cancelDrawing:cancelDraw,clearArchitectureSelection:()=>featureEditor?.clearSelection(),showError:message=>say(message,'bad'),scene,camera,controls,canvas:renderer.domElement,onPlane,hitAt,baseOf,snapOptions:event=>({step:(!free(event)&&SNAP.grid)?.5:.01}),levelName});
modularEditor=createModularEditor({state:()=>B,changed,pushUndo,flushSaves,cancelDrawing:cancelDraw,renderAll,scene,camera,controls,canvas:renderer.domElement,onPlane,baseOf,nativeGroup:levelsGroup,fit,showError:message=>say(message,'bad')});
roofEditor=createRoofEditor({state:()=>B,pushUndo,changed,renderAll,showError:message=>say(message,'bad')});
siteDrawing=createSiteDrawing({state:()=>B,scene,canvas:renderer.domElement,controls,onPlane,cancelDrawing:cancelDraw,pushUndo,changed,renderAll,showError:message=>say(message,'bad'),ensureBuilding:()=>{if(!B.cur){B.cur=createBuilding('Building '+(B.list.length+1),'room');B.sel=-1;B.undo=[];B.redo=[];B.loadedLegacy=false;B.exportRevision=null;}}});
painter=createSurfacePainter({state:()=>B,scene,canvas:renderer.domElement,controls,hitAt,cancelDrawing:cancelDraw,pushUndo,changed,renderAll,baseOf});
wallTool=createWallTool({state:()=>B,scene,canvas:renderer.domElement,controls,onPlane,baseOf,snapStep:e=>e.altKey||!SNAP.grid? .01:.5,cancelDrawing:cancelDraw,pushUndo,changed,renderAll,say,ensureBuilding:()=>{if(!B.cur){B.cur=createBuilding('Building '+(B.list.length+1),'room');B.sel=-1;B.undo=[];B.redo=[];B.loadedLegacy=false;B.exportRevision=null;}}});
workflow=createBuildingWorkflow({state:()=>B,cancelDrawing:cancelDraw,renderAll,showCatalog:name=>editorShell.showCatalog(name),siteDrawing,painter,wallTool});
// The editors add their sections to the level box; file each in its folded group, and open the
// group when its tool starts, so the panel stays short until something needs it.
{const group=title=>[...document.querySelectorAll('#bdLvBox > details.dc-more')].find(d=>d.querySelector('summary').textContent===title);
 for(const [id,title] of [['bdPlanProperties','Rooms on this floor'],['bdWallProperties','Interior walls'],['bdOpeningProperties','Doors & windows']]){const el=document.getElementById(id),g=group(title);if(el&&g)g.append(el);}
 for(const [button,title] of [['#btnWalls','Interior walls'],['#btnDoor','Doors & windows'],['#btnWindow','Doors & windows'],['#btnStyles','Finishes']])$(button)?.addEventListener('click',()=>{const g=group(title);if(g)g.open=true;});}
const studioNavigation=createStudioNavigation(THREE,camera,controls,{pickRoots:()=>[levelsGroup,modularEditor.pickGroup],groundY:()=>0});
renderer.domElement.addEventListener('wheel',event=>{if(!B.visible||!controls.enabled)return;event.preventDefault();event.stopImmediatePropagation();studioNavigation.zoom(event.deltaY,event.deltaMode,event.clientX,event.clientY,renderer.domElement.getBoundingClientRect());},{capture:true,passive:false});
renderAll();
loadList();
// for the console and tests: the state, Fit, and where a point (metres) shows on the page
window.buildingEditor = { state: B, fit,tools:workflow, modular:modularEditor, saveIfCurrent:id=>B.cur?.id===id?save():Promise.resolve(true), toScreen: (x, y, z) => {
  camera.updateMatrixWorld();
  const v = new THREE.Vector3(x, y, z).project(camera), r = renderer.domElement.getBoundingClientRect();
  return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height];
} };
