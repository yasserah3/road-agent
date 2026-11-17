// Editable slots for linked HTML, including scenes whose source object is elsewhere.
// One editor per object: a new editor on every open took already remapped UVs as the
// originals, so each UDIM assignment squeezed the texture further.
const editors=new WeakMap(),live=new Set(),owners=new WeakMap();
export const PLAIN='plain';
// A plain white principled material: no images, the clean slate for a slot.
export function plainMaterial(THREE){return new THREE.MeshStandardMaterial({name:'Plain white',color:0xffffff,roughness:.8,metalness:0,side:THREE.DoubleSide});}
// A saved UDIM remap is recorded on the mesh, so original UVs are recovered exactly later.
function unmapped(node){const record=node.userData?.rta_udim;if(!Array.isArray(record)||!node.geometry.getAttribute('uv'))return node.geometry;const g=node.geometry.clone(),uv=g.getAttribute('uv');for(const r of record){for(let i=r.start;i<Math.min(uv.count,r.start+r.count);i++)uv.setXY(i,uv.getX(i)*r.columns,uv.getY(i)*r.rows-(r.rows-1));}uv.needsUpdate=true;delete node.userData.rta_udim;return g;}
// Materials already replaced in a saved HTML: their library id is kept on the material, and
// a UDIM remap record on the mesh names the slots it covers (files saved before the id was kept).
function savedReplacements(node){
 const materials=[].concat(node.material),found=new Map();
 materials.forEach((m,i)=>{const info=m.userData?.object_material;if(info?.id)found.set(i,{id:info.id,meta:{id:info.id,kind:info.kind||'standard',columns:info.columns,rows:info.rows,name:m.name}});});
 const record=node.userData?.rta_udim;
 if(Array.isArray(record))for(const r of record){
  const group=node.geometry.groups.find(g=>g.start===r.start),index=group?group.materialIndex:0;
  if(materials[index])found.set(index,{id:found.get(index)?.id||'saved',meta:{...found.get(index)?.meta,kind:'udim',columns:r.columns,rows:r.rows,name:materials[index].name}});
 }
 return found;
}
export function createLocalMaterialEditor(THREE,root){
 if(editors.has(root))return editors.get(root);
 const slots=[],byMaterial=new Map(),nodes=[],replacements=new Map(),originalGeometry=new Map();let plain=null;
 root.traverse(node=>{if(!node.isMesh)return;const saved=savedReplacements(node);node.geometry=unmapped(node);const materials=[].concat(node.material);nodes.push({node,slots:materials.map((m,i)=>{if(!byMaterial.has(m)){const id=slots.length,s=saved.get(i);byMaterial.set(m,id);
   // A replaced slot's original was not saved with the HTML: it restores to plain white.
   slots.push({id,origin:m.userData?.original_material?.key||m.uuid,name:s?(m.name||'Material')+' (original not saved)':m.name||'Material '+(id+1),original:s?null:m,sourceOriginal:s?null:m,pieces:0});if(s)replacements.set(id,{id:s.id,meta:s.meta,material:m,saved:true});}
  const id=byMaterial.get(m);slots[id].pieces++;return id;})});originalGeometry.set(node,node.geometry);});
 const original=id=>slots[id].original||(plain??=plainMaterial(THREE));
 const catalog=()=>({slots:slots.map(s=>({id:s.id,name:s.name,pieces:s.pieces,replacement:replacements.get(s.id)?.id||null,original_saved:!!s.original,original_key:s.origin})),revision:0});
 function rebuild(){for(const {node,slots:ids} of nodes){
  const base=originalGeometry.get(node),needsUV=ids.some(id=>replacements.get(id)?.meta?.kind==='udim');
  if(node.geometry!==base)node.geometry.dispose();
  node.geometry=needsUV?(base.index?base.toNonIndexed():base.clone()):base;
  if(needsUV){const uv=node.geometry.getAttribute('uv');if(!uv)throw new Error('UDIM assignment needs UV coordinates.');const groups=node.geometry.groups.length?node.geometry.groups:[{start:0,count:uv.count,materialIndex:0}];const record=[];for(const g of groups){const replacement=replacements.get(ids[g.materialIndex]);if(replacement?.meta?.kind!=='udim')continue;const {columns,rows}=replacement.meta,count=Math.min(uv.count,g.start+g.count)-g.start;for(let i=g.start;i<g.start+count;i++){uv.setXY(i,uv.getX(i)/columns,(uv.getY(i)+rows-1)/rows);}record.push({start:g.start,count,columns,rows});}uv.needsUpdate=true;node.userData.rta_udim=record;}else delete node.userData.rta_udim;
  const materials=ids.map(id=>replacements.get(id)?.material||original(id));node.material=Array.isArray(node.material)?materials:materials[0];
 }}
 // Saved replacements keep their look: the remap is applied again over the recovered UVs.
 if(replacements.size)rebuild();
 async function assign(slot,meta){
  if(!slots[slot])throw new Error('Unknown material slot.');
  if(meta?.kind==='udim'&&nodes.some(n=>n.slots.includes(slot)&&!originalGeometry.get(n.node).getAttribute('uv')))throw new Error('This material slot has no UV coordinates.');
  let material;
  if(meta===PLAIN){material=plainMaterial(THREE);material.userData.object_material={id:PLAIN,kind:'plain'};}
  else if(meta){const loader=new THREE.TextureLoader(),load=async(channel,srgb=false)=>{if(!meta.channels.includes(channel))return null;const texture=await loader.loadAsync('/api/object-materials/'+meta.id+'/'+channel+(meta.revision?'?v='+meta.revision:''));texture.flipY=false;texture.colorSpace=srgb?THREE.SRGBColorSpace:THREE.NoColorSpace;texture.wrapS=texture.wrapT=meta.kind==='udim'?THREE.ClampToEdgeWrapping:THREE.RepeatWrapping;return texture;};const [map,normalMap,mr,specularColorMap,aoMap,bumpMap]=await Promise.all([load('base_color',true),load('normal'),load('metallic_roughness'),load('specular',true),load('ambient_occlusion'),load('height')]);material=new THREE.MeshPhysicalMaterial({name:meta.name,map,normalMap,roughnessMap:mr,metalnessMap:mr,metalness:meta.metallic?1:0,bumpMap,roughness:1,specularColorMap,aoMap,transparent:(meta.has_alpha||meta.input_channels?.includes('opacity')||false)&&!meta.unlinked?.includes('alpha'),side:THREE.DoubleSide});material.userData.object_material={id:meta.id,kind:meta.kind,...(meta.kind==='udim'?{columns:meta.columns,rows:meta.rows}:{})};}
  if(material)material.userData.original_material={key:slots[slot].origin};
  const previous=replacements.get(slot);if(material)replacements.set(slot,{id:meta===PLAIN?PLAIN:meta.id,meta:meta===PLAIN?{kind:'plain'}:meta,material});else replacements.delete(slot);rebuild();
  if(previous){for(const v of new Set(Object.values(previous.material).filter(v=>v?.isTexture)))v.dispose();previous.material.dispose();}
  return catalog();
 }
 function preview(){const clone=root.clone(true),originals=[],copies=[];root.traverse(n=>originals.push(n));clone.traverse(n=>copies.push(n));for(let i=0;i<copies.length;i++){const n=copies[i],source=originals[i];if(!n.isMesh)continue;n.geometry=n.geometry.clone();const record=nodes.find(r=>r.node===source),materials=[].concat(n.material).map((m,j)=>{const c=m.clone();c.userData={...c.userData,preview_slot:record.slots[j]};return c;});n.material=Array.isArray(n.material)?materials:materials[0];}return clone;}
 // A library material edited in the node editor: slots using it load its new maps.
 async function refresh(meta){for(const [slot,r] of [...replacements])if(r.id===meta.id)await assign(slot,meta);}
 async function applyOriginal(slot){
  const replacement=replacements.get(slot);if(!replacement)throw new Error('Assign a replacement first.');
  let sceneRoot=root;while(sceneRoot.parent)sceneRoot=sceneRoot.parent;
  const candidates=new Set();sceneRoot.traverse(n=>{if(n.isMesh&&!n.userData.webSelectionOverlay)candidates.add(owners.get(n)||createLocalMaterialEditor(THREE,n));});
  const matches=[];for(const editor of candidates)for(const s of editor.catalog().slots)if(s.original_key===slots[slot].origin)matches.push([editor,s.id]);
  for(const [editor,id] of matches)editor.validate(id,replacement.meta);
  for(const [editor,id] of matches)await editor.assign(id,replacement.id===PLAIN?PLAIN:replacement.meta);
  return {count:matches.length};
 }
 const validate=(slot,meta)=>{if(meta?.kind==='udim'&&nodes.some(n=>n.slots.includes(slot)&&!originalGeometry.get(n.node).getAttribute('uv')))throw new Error('A matching object has no UV coordinates.');};

 function originalSlot(slot){const s=slots[slot];if(!s?.sourceOriginal)throw new Error('This HTML did not save the original material. Assign a replacement instead.');return s.original;}
 function editOriginal(slot,material){originalSlot(slot);slots[slot].original=material;replacements.delete(slot);rebuild();return catalog();}
 function resetOriginal(slot){originalSlot(slot);slots[slot].original=slots[slot].sourceOriginal;replacements.delete(slot);rebuild();return catalog();}
 const editor={catalog,assign,preview,refresh,applyOriginal,validate,originalSlot,editOriginal,resetOriginal};for(const {node} of nodes)owners.set(node,editor);editors.set(root,editor);live.add(new WeakRef(editor));return editor;
}
export async function refreshLocalMaterial(meta){for(const ref of [...live]){const editor=ref.deref();if(!editor){live.delete(ref);continue;}await editor.refresh(meta);}}
