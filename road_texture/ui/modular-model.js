// Portable construction records; mesh output is shared with app/workshop.py.
export const outline=(a,b)=>[{x:Math.min(a.x,b.x),z:Math.min(a.z,b.z)},{x:Math.max(a.x,b.x),z:Math.min(a.z,b.z)},{x:Math.max(a.x,b.x),z:Math.max(a.z,b.z)},{x:Math.min(a.x,b.x),z:Math.max(a.z,b.z)}];
export function columnProfile(a,b,point,{inner=.4,outer=.4,innerShift=0,outerShift=0,depth=.4,thickness=.2,subtract=false,side=1}={}){
 const length=Math.hypot(b.x-a.x,b.z-a.z);if(length<.1)throw new Error('The host wall is too short.');const dx=(b.x-a.x)/length,dz=(b.z-a.z)/length,station=Math.max(Math.max(inner,outer)/2,Math.min(length-Math.max(inner,outer)/2,(point.x-a.x)*dx+(point.z-a.z)*dz));
 const p=(u,d)=>({x:a.x+u*dx-dz*d*side,z:a.z+u*dz+dx*d*side}),face=thickness/2,end=face+(subtract?-depth:depth);
 return [p(station-inner/2+innerShift,face),p(station+inner/2+innerShift,face),p(station+outer/2+outerShift,end),p(station-outer/2+outerShift,end)];
}
export function moveOutlineEdge(points,index,delta){const out=structuredClone(points),next=(index+1)%out.length;for(const i of [index,next]){out[i].x+=delta.x;out[i].z+=delta.z;}return out;}
export function moveWallEndpoint(item,index,point){const out=structuredClone(item);out.points[index]={x:point.x,z:point.z};if(Math.hypot(out.points[1].x-out.points[0].x,out.points[1].z-out.points[0].z)<.1)throw new Error('Keep wall endpoints at least 0.1 m apart.');return out;}
export function validateModularItem(item){
 if(item.deform)validateModularItem({kind:'column',points:item.deform});
 const points=item.points||[];if(points.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.z)))throw new Error('Use finite edge coordinates.');
 if(item.kind==='wall'&&(points.length!==2||Math.hypot(points[1].x-points[0].x,points[1].z-points[0].z)<.1))throw new Error('Keep wall endpoints at least 0.1 m apart.');
 if(['slab','column'].includes(item.kind)){
  const area=Math.abs(points.reduce((sum,p,i)=>{const q=points[(i+1)%points.length];return sum+p.x*q.z-q.x*p.z;},0))/2;
  if(points.length<3||area<.005)throw new Error('Draw a slab or column with a visible area.');
  const cross=(a,b,c)=>(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x);
  for(let i=0;i<points.length;i++)for(let j=i+2;j<points.length;j++){if(i===0&&j===points.length-1)continue;const a=points[i],b=points[(i+1)%points.length],c=points[j],d=points[(j+1)%points.length];if(cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0)throw new Error('Outline edges cannot cross.');}
 }
 return item;
}
