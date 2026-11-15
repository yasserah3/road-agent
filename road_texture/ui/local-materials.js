// Editable slots for linked HTML, including scenes whose source object is elsewhere.
// One editor per object: a new editor on every open took already remapped UVs as the
// originals, so each UDIM assignment squeezed the texture further.
const editors=new WeakMap();
// A saved UDIM remap is recorded on the mesh, so original UVs are recovered exactly later.
function unmapped(node){const record=node.userData?.rta_udim;if(!Array.isArray(record)||!node.geometry.getAttribute('uv'))return node.geometry;const g=node.geometry.clone(),uv=g.getAttribute('uv');for(const r of record){for(let i=r.start;i<Math.min(uv.count,r.start+r.count);i++)uv.setXY(i,uv.getX(i)*r.columns,uv.getY(i)*r.rows-(r.rows-1));}uv.needsUpdate=true;delete node.userData.rta_udim;return g;}
export function createLocalMaterialEditor(THREE,root){
 if(editors.has(root))return editors.get(root);
 const slots=[],byMaterial=new Map(),nodes=[],replacements=new Map(),originalGeometry=new Map();
 root.traverse(node=>{if(!node.isMesh)return;node.geometry=unmapped(node);const materials=[].concat(node.material);nodes.push({node,slots:materials.map(m=>{if(!byMaterial.has(m)){byMaterial.set(m,slots.length);slots.push({id:slots.length,name:m.name||'Material '+(slots.length+1),original:m,pieces:0});}const id=byMaterial.get(m);slots[id].pieces++;return id;})});originalGeometry.set(node,node.geometry);});
 const catalog=()=>({slots:slots.map(s=>({id:s.id,name:s.name,pieces:s.pieces,replacement:replacements.get(s.id)?.id||null})),revision:0});
 function rebuild(){for(const {node,slots:ids} of nodes){
  const base=originalGeometry.get(node),needsUV=ids.some(id=>replacements.get(id)?.meta.kind==='udim');
  if(node.geometry!==base)node.geometry.dispose();
  node.geometry=needsUV?(base.index?base.toNonIndexed():base.clone()):base;
  if(needsUV){const uv=node.geometry.getAttribute('uv');if(!uv)throw new Error('UDIM assignment needs UV coordinates.');const groups=node.geometry.groups.length?node.geometry.groups:[{start:0,count:uv.count,materialIndex:0}];const record=[];for(const g of groups){const replacement=replacements.get(ids[g.materialIndex]);if(replacement?.meta.kind!=='udim')continue;const {columns,rows}=replacement.meta,count=Math.min(uv.count,g.start+g.count)-g.start;for(let i=g.start;i<g.start+count;i++){uv.setXY(i,uv.getX(i)/columns,(uv.getY(i)+rows-1)/rows);}record.push({start:g.start,count,columns,rows});}uv.needsUpdate=true;node.userData.rta_udim=record;}else delete node.userData.rta_udim;
  const materials=ids.map(id=>replacements.get(id)?.material||slots[id].original);node.material=Array.isArray(node.material)?materials:materials[0];
 }}
 async function assign(slot,meta){
  if(!slots[slot])throw new Error('Unknown material slot.');
  if(meta?.kind==='udim'&&nodes.some(n=>n.slots.includes(slot)&&!originalGeometry.get(n.node).getAttribute('uv')))throw new Error('This material slot has no UV coordinates.');
  let material;
  if(meta){const loader=new THREE.TextureLoader(),load=async(channel,srgb=false)=>{if(!meta.channels.includes(channel))return null;const texture=await loader.loadAsync('/api/object-materials/'+meta.id+'/'+channel);texture.flipY=false;texture.colorSpace=srgb?THREE.SRGBColorSpace:THREE.NoColorSpace;texture.wrapS=texture.wrapT=meta.kind==='udim'?THREE.ClampToEdgeWrapping:THREE.RepeatWrapping;return texture;};const [map,normalMap,mr,specularColorMap,aoMap,bumpMap]=await Promise.all([load('base_color',true),load('normal'),load('metallic_roughness'),load('specular',true),load('ambient_occlusion'),load('height')]);material=new THREE.MeshPhysicalMaterial({name:meta.name,map,normalMap,roughnessMap:mr,metalnessMap:mr,metalness:meta.metallic?1:0,bumpMap,roughness:1,specularColorMap,aoMap,transparent:meta.has_alpha||meta.input_channels?.includes('opacity')||false,side:THREE.DoubleSide});material.userData.object_material_id=meta.id;}
  const previous=replacements.get(slot);if(meta)replacements.set(slot,{id:meta.id,meta,material});else replacements.delete(slot);rebuild();
  if(previous){for(const v of new Set(Object.values(previous.material).filter(v=>v?.isTexture)))v.dispose();previous.material.dispose();}
  return catalog();
 }
 function preview(){const clone=root.clone(true),originals=[],copies=[];root.traverse(n=>originals.push(n));clone.traverse(n=>copies.push(n));for(let i=0;i<copies.length;i++){const n=copies[i],source=originals[i];if(!n.isMesh)continue;n.geometry=n.geometry.clone();const record=nodes.find(r=>r.node===source),materials=[].concat(n.material).map((m,j)=>{const c=m.clone();c.userData={...c.userData,preview_slot:record.slots[j]};return c;});n.material=Array.isArray(n.material)?materials:materials[0];}return clone;}
 const editor={catalog,assign,preview};editors.set(root,editor);return editor;
}
