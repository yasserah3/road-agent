// Rail geometry is kept inside the stair footprint; opening and access geometry stay unchanged.
export function stairRailings(s,height,base,point,openingSegments=null,flightSegments=null){
 const r=openingSegments?s.opening_railing:s.railing;if(!r)return [];
 if(!['none','pickets','horizontal','panel'].includes(r.style)||!['both','left','right'].includes(r.sides)||!Number.isFinite(r.height_m)||r.height_m<.4||r.height_m>2)throw new Error('Choose a railing style, side and height between 0.4 and 2 m.');
 if(r.style==='none')return [];
 const postKeys=new Set(),pieces=[],w=s.width_m,F=s.run_m/(s.type==='straight'?1:2),L=s.landing_m,n=s.type==='straight'?s.steps:Math.ceil(s.steps/2),mid=height*n/s.steps,t=.04;
 function beam(a,b,thickness,depth,material,role){
  if(Math.hypot(b[0]-a[0],b[2]-a[2])<1e-6)return;
  const dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz),ux=-dz/len*thickness/2,uz=dx/len*thickness/2;
  const local=[[a[0]+ux,a[1],a[2]+uz],[a[0]-ux,a[1],a[2]-uz],[a[0]-ux,a[1]+depth,a[2]-uz],[a[0]+ux,a[1]+depth,a[2]+uz],[b[0]+ux,b[1],b[2]+uz],[b[0]-ux,b[1],b[2]-uz],[b[0]-ux,b[1]+depth,b[2]-uz],[b[0]+ux,b[1]+depth,b[2]+uz]];
  // The local axes above form a right-handed box: horizontal width, Y, flight direction.
  const vertices=local.map(p=>{const q=point(p[0],p[2]);return[q[0],base+p[1],q[1]];});
  // Mirroring reverses winding, rotation does not.
  const mirrored=s.type!=='straight'&&s.turn==='left';
  const quads=[[4,5,6,7],[1,0,3,2],[5,1,2,6],[0,4,7,3],[3,7,6,2],[0,1,5,4]].map(q=>mirrored?q.toReversed():q);
  pieces.push({id:s.id+'_railing_'+pieces.length,stair_id:s.id,role,material_id:material,rail_faces:quads.map(q=>q.map(i=>vertices[i])),bounds:[Math.min(...vertices.map(p=>p[0])),Math.max(...vertices.map(p=>p[0])),Math.min(...vertices.map(p=>p[1])),Math.max(...vertices.map(p=>p[1])),Math.min(...vertices.map(p=>p[2])),Math.max(...vertices.map(p=>p[2]))]});
 }
 function segment(a,b,startPost=true,endPost=true){
  const H=r.height_m,len=Math.hypot(b[0]-a[0],b[2]-a[2]);if(len<.07)return;
  const at=(u,y=0)=>a.map((v,k)=>v+(b[k]-v)*u+(k===1?y:0));
  beam(at(0,H-t),at(1,H-t),.055,t,r.material_id,'stair-handrail');
  const count=Math.max(1,Math.ceil(len/1.2));
  for(let i=0;i<=count;i++){if(i===0&&!startPost||i===count&&!endPost)continue;const p=at(i/count),key=p.map(v=>v.toFixed(8)).join(',');if(postKeys.has(key))continue;postKeys.add(key);beam([p[0],p[1],p[2]-.02],[p[0],p[1],p[2]+.02],.04,H-t,r.material_id,'stair-post');}
  if(r.style==='pickets'){const n=Math.ceil(len/.12);for(let i=1;i<n;i++){if(Math.abs(i/n*count-Math.round(i/n*count))<.03)continue;const p=at(i/n);beam([p[0],p[1],p[2]-.01],[p[0],p[1],p[2]+.01],.02,H-t,r.infill_material_id,'stair-infill');}}
  if(r.style==='horizontal')for(const frac of [.25,.5,.75])beam(at(0,H*frac),at(1,H*frac),.025,.025,r.infill_material_id,'stair-infill');
  if(r.style==='panel')beam(at(0,.1),at(1,.1),.025,H-.18,r.infill_material_id,'stair-infill');
 }
 if(openingSegments){for(const [a,b] of openingSegments)segment(a,b);return pieces.map(p=>({...p,id:p.id.replace('_railing_','_opening_guard_'),role:p.role.replace('stair-','stair-opening-'),opening_guard:true}));}
 if(flightSegments){flightSegments.forEach(([a,b],i)=>{segment(a,b,i%9===0,(i+1)%9===0);if(r.style==='pickets'&&i%9)beam([a[0],a[1],a[2]-.01],[a[0],a[1],a[2]+.01],.02,r.height_m-t,r.infill_material_id,'stair-infill');});return pieces;}
 const sides=(r.sides==='both'?[-1,1]:[r.sides==='left'?-1:1]).map(sign=>s.type!=='straight'&&s.turn==='left'?-sign:sign);
 for(const sign of sides){const x=sign*(w/2-.035);segment([x,height/s.steps,0],[x,mid,F]);
  if(s.type==='l'){const u=L-w/2,v=F+L-w;segment([u,mid,v+w/2-sign*(w/2-.035)],[u+F,height,v+w/2-sign*(w/2-.035)]);}
  if(s.type==='u'){const x2=w+s.gap_m-sign*(w/2-.035);segment([x2,mid,F],[x2,height,0]);}
 }
 if(s.type!=='straight'){
  const right=s.type==='l'?L-w/2:1.5*w+s.gap_m,left=-w/2,z0=F,z1=F+L,e=.035;
  segment([left+e,mid,z0],[left+e,mid,z1-e]);segment([left+e,mid,z1-e],[right-e,mid,z1-e]);
  if(s.type==='u'){segment([right-e,mid,z1-e],[right-e,mid,z0]);if(s.gap_m>.07)segment([w/2,mid,z0+e],[w/2+s.gap_m,mid,z0+e]);}
  else {const end=F+L-w;if(end>z0+.07)segment([right-e,mid,z0],[right-e,mid,end]);if(right>w/2+.07)segment([w/2,mid,z0+e],[right-e,mid,z0+e]);}
 }
 return pieces;
}
