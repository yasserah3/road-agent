import {coverage} from './site-model.js';
const EPS=1e-6;
// Remove upper-floor slab volumes from the solids below them. Exposed portions
// keep their full height when upper floors have setbacks or openings.
export function trimUnderSlabs(pieces,slabs){
 const groups=new Map();
 for(const p of slabs){const b=p.bounds,key=JSON.stringify(b.slice(2,4));if(!groups.has(key))groups.set(key,{y:b.slice(2,4),rects:[]});groups.get(key).rects.push([b[0],b[1],b[4],b[5]]);}
 const masks=[...groups.values()].flatMap(g=>coverage(g.rects).tiles.map(r=>[r[0],r[1],...g.y,r[2],r[3]]));
 return subtractVolumes(pieces,masks,null,'cut_ceiling',['slab','balcony']);
}
export function subtractVolumes(pieces,masks,roles=null,suffix='cut_ceiling',skip=[]){
 return pieces.flatMap(p=>{
  if(skip.includes(p.role)||roles&&!roles.includes(p.role))return [p];
  let boxes=[p.bounds];
  for(const mask of masks)boxes=boxes.flatMap(box=>{
   const lo=[0,2,4].map(k=>Math.max(box[k],mask[k])),hi=[0,2,4].map(k=>Math.min(box[k+1],mask[k+1]));
   if(lo.some((v,i)=>hi[i]-v<=EPS))return [box];
   const out=[],core=[...box];
   for(let axis=0;axis<3;axis++){const k=axis*2;
    if(lo[axis]-core[k]>EPS){const b=[...core];b[k+1]=lo[axis];out.push(b);core[k]=lo[axis];}
    if(core[k+1]-hi[axis]>EPS){const b=[...core];b[k]=hi[axis];out.push(b);core[k+1]=hi[axis];}
   }return out;
  });
  return boxes.map((bounds,i)=>({...p,id:i?`${p.id}_${suffix}_${i}`:p.id,bounds}));
 });
}
