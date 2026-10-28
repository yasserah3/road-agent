// Parametric rectangular roofs. Units are metres and degrees, Y up.
export const roofDefaults=()=>({type:'gable',pitch_deg:30,eave_height_m:.2,axis:'x',reverse:false,overhang_m:.25,material_id:'slate'});
export function roofRun(rect,roof){const w=rect.w+2*roof.overhang_m,l=rect.l+2*roof.overhang_m;return roof.type==='hip'?Math.min(w,l)/2:(roof.axis==='x'?l:w)/(roof.type==='shed'?1:2);}
export function roofHeight(rect,roof){return roof.eave_height_m+(roof.type==='flat'?0:Math.tan(roof.pitch_deg*Math.PI/180)*roofRun(rect,roof));}
export function validateRoof(s){
 const r=s.roof;if(!r)return;
 if(s.kind!=='roof'||s.walls.length||s.rooms.length||s.openings.length||s.features?.length)throw new Error('Roof settings belong to an empty roof storey.');
 if(!['flat','gable','hip','shed'].includes(r.type)||!['x','z'].includes(r.axis))throw new Error('Choose a supported roof type and direction.');
 if(![r.pitch_deg,r.eave_height_m,r.overhang_m].every(Number.isFinite)||r.eave_height_m<.1||r.eave_height_m>10||r.overhang_m<0||r.overhang_m>3||r.type==='flat'&&r.pitch_deg!==0||r.type!=='flat'&&(r.pitch_deg<1||r.pitch_deg>75))throw new Error('Use pitch 1–75 degrees, eaves 0.1–10 m and overhang 0–3 m.');
 if(r.reverse!==undefined&&typeof r.reverse!=='boolean')throw new Error('Choose a valid roof high side.');
 if(!s.footprint)return;
 const rect=s.footprint.rect;if(![rect.x,rect.z,rect.w,rect.l].every(Number.isFinite)||rect.w<.5||rect.l<.5)throw new Error('Draw a valid rectangular roof footprint.');
 const h=roofHeight(rect,r);if(h>100||Math.abs(h-s.height_m)>1e-6)throw new Error('Roof height must match its footprint and pitch, and stay below 100 m.');
}
export function setRoof(s,patch={},height=null){
 const next=structuredClone(s),r={...(s.roof||roofDefaults()),...patch};
 if(r.type==='flat'){r.pitch_deg=0;if(height!==null)r.eave_height_m=height;}
 else{if(patch.type&&patch.pitch_deg===undefined&&(!s.roof||s.roof.type==='flat'))r.pitch_deg=30;if(height!==null){if(!s.footprint)throw new Error('Draw the roof footprint before setting its height.');r.pitch_deg=Math.atan((height-r.eave_height_m)/roofRun(s.footprint.rect,r))*180/Math.PI;}}
 next.roof=r;if(next.footprint)next.height_m=roofHeight(next.footprint.rect,r);validateRoof(next);Object.assign(s,next);return s;
}
export function roofGeometry(s,base=0){
 validateRoof(s);if(!s.roof||!s.footprint)return null;
 const r=s.roof,rect=s.footprint.rect,axis=r.type==='hip'?(rect.w>=rect.l?'x':'z'):r.axis,L=(axis==='x'?rect.w:rect.l)+2*r.overhang_m,W=(axis==='x'?rect.l:rect.w)+2*r.overhang_m;
 const e=base+r.eave_height_m,top=base+s.height_m,local=[[-L/2,base,-W/2],[L/2,base,-W/2],[L/2,base,W/2],[-L/2,base,W/2],[-L/2,e,-W/2],[L/2,e,-W/2],[L/2,e,W/2],[-L/2,e,W/2]];
 let faces=[[3,2,1,0],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]];
 if(r.type==='gable'||r.type==='hip'){const inset=r.type==='hip'?W/2:0;local.push([-L/2+inset,top,0],[L/2-inset,top,0]);faces.push([4,5,9,8],[8,9,6,7],[4,8,7],[5,6,9]);}
 else{if(r.type==='shed'){local[r.reverse?4:6][1]=top;local[r.reverse?5:7][1]=top;}faces.push([4,5,6,7]);}
 const positions=local.map(([u,y,v])=>[rect.x+(axis==='x'?u:v),y,rect.z+(axis==='x'?v:u)]),center=positions.reduce((a,p)=>a.map((v,i)=>v+p[i]/positions.length),[0,0,0]);
 faces=faces.map(ids=>{const ps=ids.filter((id,i)=>!ids.slice(0,i).some(j=>positions[j].every((v,k)=>Math.abs(v-positions[id][k])<1e-9)));if(ps.length<3)return null;const [a,b,c]=ps.map(i=>positions[i]),u=b.map((v,i)=>v-a[i]),v=c.map((v,i)=>v-a[i]),n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];return n.reduce((sum,v,i)=>sum+v*(a[i]-center[i]),0)<0?ps.reverse():ps;}).filter(Boolean);
 const bounds=[Math.min(...positions.map(p=>p[0])),Math.max(...positions.map(p=>p[0])),base,top,Math.min(...positions.map(p=>p[2])),Math.max(...positions.map(p=>p[2]))];
 return {id:s.id,positions,faces,bounds,material_id:r.material_id};
}

export function roofSurfaces(mesh,tile=[1,1]){
 return mesh.faces.map((ids,i)=>{const points=ids.map(j=>mesh.positions[j]),a=points[0],u=points[1].map((v,k)=>v-a[k]),len=Math.hypot(...u);for(let k=0;k<3;k++)u[k]/=len;const w=points[2].map((v,k)=>v-a[k]),n=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]],nl=Math.hypot(...n);for(let k=0;k<3;k++)n[k]/=nl;const v=[n[1]*u[2]-n[2]*u[1],n[2]*u[0]-n[0]*u[2],n[0]*u[1]-n[1]*u[0]];return {id:`${mesh.id}_roof_face_${i}`,points,normal:n,uv:points.map(p=>[p.reduce((s,x,k)=>s+(x-a[k])*u[k],0)/tile[0],p.reduce((s,x,k)=>s+(x-a[k])*v[k],0)/tile[1]])};});
}
