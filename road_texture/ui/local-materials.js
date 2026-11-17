const editors=new WeakMap();
// Editable slots for linked HTML, including scenes whose source object is elsewhere.
export function createLocalMaterialEditor(THREE,root){
 if(editors.has(root))return editors.get(root);
 const slots=[],byMaterial=new Map(),nodes=[],replacements=new Map(),originalGeometry=new Map();
 root.traverse(node=>{if(!node.isMesh)return;const materials=[].concat(node.material);nodes.push({node,slots:materials.map(m=>{if(!byMaterial.has(m)){byMaterial.set(m,slots.length);slots.push({id:slots.length,name:m.name||'Material '+(slots.length+1),original:m,sourceOriginal:m,pieces:0});}const id=byMaterial.get(m);slots[id].pieces++;return id;})});originalGeometry.set(node,node.geometry);});
 const catalog=()=>({slots:slots.map(s=>({id:s.id,name:s.name,pieces:s.pieces,replacement:replacements.get(s.id)?.id||null})),revision:0});
 function rebuild(){for(const {node,slots:ids} of nodes){
  const base=originalGeometry.get(node),needsUV=ids.some(id=>replacements.get(id)?.meta.kind==='udim');
  if(node.geometry!==base)node.geometry.dispose();
  node.geometry=needsUV?(base.index?base.toNonIndexed():base.clone()):base;
  if(needsUV){const uv=node.geometry.getAttribute('uv');if(!uv)throw new Error('UDIM assignment needs UV coordinates.');const groups=node.geometry.groups.length?node.geometry.groups:[{start:0,count:uv.count,materialIndex:0}];for(const g of groups){const replacement=replacements.get(ids[g.materialIndex]);if(replacement?.meta.kind!=='udim')continue;for(let i=g.start;i<Math.min(uv.count,g.start+g.count);i++){uv.setXY(i,uv.getX(i)/replacement.meta.columns,(uv.getY(i)+replacement.meta.rows-1)/replacement.meta.rows);}}uv.needsUpdate=true;}
  const materials=ids.map(id=>replacements.get(id)?.material||slots[id].original);node.material=Array.isArray(node.material)?materials:materials[0];
 }}
 async function assign(slot,meta){
  if(!slots[slot])throw new Error('Unknown material slot.');
  if(meta?.kind==='udim'&&nodes.some(n=>n.slots.includes(slot)&&!originalGeometry.get(n.node).getAttribute('uv')))throw new Error('This material slot has no UV coordinates.');
  let material;
  if(meta){const loader=new THREE.TextureLoader(),load=async(channel,srgb=false)=>{if(!meta.channels.includes(channel))return null;const texture=await loader.loadAsync('/api/object-materials/'+meta.id+'/'+channel);texture.flipY=false;texture.colorSpace=srgb?THREE.SRGBColorSpace:THREE.NoColorSpace;texture.wrapS=texture.wrapT=meta.kind==='udim'?THREE.ClampToEdgeWrapping:THREE.RepeatWrapping;return texture;};const [map,normalMap,mr,specularColorMap,aoMap]=await Promise.all([load('base_color',true),load('normal'),load('metallic_roughness'),load('specular',true),load('ambient_occlusion')]);material=new THREE.MeshPhysicalMaterial({name:meta.name,map,normalMap,roughnessMap:mr,metalnessMap:mr,metalness:0,roughness:1,specularColorMap,aoMap,transparent:meta.has_alpha||meta.input_channels?.includes('opacity')||false,side:THREE.DoubleSide});material.userData.object_material_id=meta.id;}
  const previous=replacements.get(slot);if(meta)replacements.set(slot,{id:meta.id,meta,material});else replacements.delete(slot);rebuild();
  if(previous){for(const v of new Set(Object.values(previous.material).filter(v=>v?.isTexture)))v.dispose();previous.material.dispose();}
  return catalog();
 }
 function preview(){const clone=root.clone(true),originals=[],copies=[];root.traverse(n=>originals.push(n));clone.traverse(n=>copies.push(n));for(let i=0;i<copies.length;i++){const n=copies[i],source=originals[i];if(!n.isMesh)continue;n.geometry=n.geometry.clone();const record=nodes.find(r=>r.node===source),materials=[].concat(n.material).map((m,j)=>{const c=m.clone();c.userData={...c.userData,preview_slot:record.slots[j]};return c;});n.material=Array.isArray(n.material)?materials:materials[0];}return clone;}

 function originalSlot(slot){const s=slots[slot];if(!s?.sourceOriginal)throw new Error('This HTML did not save the original material. Assign a replacement instead.');return s.original;}
 function editOriginal(slot,material){originalSlot(slot);slots[slot].original=material;replacements.delete(slot);rebuild();return catalog();}
 function resetOriginal(slot){originalSlot(slot);slots[slot].original=slots[slot].sourceOriginal;replacements.delete(slot);rebuild();return catalog();}
 const editor={catalog,assign,preview,originalSlot,editOriginal,resetOriginal};editors.set(root,editor);return editor;
}
