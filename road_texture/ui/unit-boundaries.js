// Shared source-local X/Z polygon operations for imported apartment authoring.
(()=>{
 const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
 const on=(p,a,b)=>Math.abs(cross(a,b,p))<1e-8&&p[0]>=Math.min(a[0],b[0])-1e-8&&p[0]<=Math.max(a[0],b[0])+1e-8&&p[1]>=Math.min(a[1],b[1])-1e-8&&p[1]<=Math.max(a[1],b[1])+1e-8;
 const area=p=>p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a[0]*b[1]-a[1]*b[0];},0)/2;
 const edges=p=>p.map((a,i)=>[a,p[(i+1)%p.length]]);
 const contains=(p,shape,strict=false)=>{if(edges(shape).some(([a,b])=>on(p,a,b)))return !strict;let yes=false;for(const [a,b] of edges(shape))if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])yes=!yes;return yes;};
 const proper=(a,b,c,d)=>cross(a,b,c)*cross(a,b,d)<-1e-12&&cross(c,d,a)*cross(c,d,b)<-1e-12;
 const valid=p=>Array.isArray(p)&&p.length>=3&&p.length<=128&&p.every(a=>Array.isArray(a)&&a.length===2&&a.every(v=>Number.isFinite(v)&&Math.abs(v)<=50000))&&Math.abs(area(p))>=.01&&!edges(p).some(([a,b],i)=>Math.hypot(a[0]-b[0],a[1]-b[1])<1e-7||edges(p).some(([c,d],j)=>j>i+1&&!(i===0&&j===p.length-1)&&(proper(a,b,c,d)||on(c,a,b)||on(d,a,b)||on(a,c,d)||on(b,c,d))));
 const insidePoint=p=>{const direction=Math.sign(area(p));for(let i=0;i<p.length;i++){const a=p[(i+p.length-1)%p.length],b=p[i],c=p[(i+1)%p.length];if(cross(a,b,c)*direction<=0)continue;const point=[(a[0]+b[0]+c[0])/3,(a[1]+b[1]+c[1])/3];if(contains(point,p,true))return point;}return p[0];};
 const overlap=(a,b)=>edges(a).some(([p,q])=>edges(b).some(([r,s])=>proper(p,q,r,s)))||a.some(p=>contains(p,b,true))||b.some(p=>contains(p,a,true))||contains(insidePoint(a),b,true)||contains(insidePoint(b),a,true);
 const rectangle=b=>[[b[0],b[1]],[b[2],b[1]],[b[2],b[3]],[b[0],b[3]]];
 const bounds=p=>[Math.min(...p.map(a=>a[0])),Math.min(...p.map(a=>a[1])),Math.max(...p.map(a=>a[0])),Math.max(...p.map(a=>a[1]))];
 window.UnitBoundaries={area,contains,valid,insidePoint,overlap,rectangle,bounds};
})();
