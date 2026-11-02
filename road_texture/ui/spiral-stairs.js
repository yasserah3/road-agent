import {stairRailings} from './stair-railings.js';
import {openingRailSegments} from './stair-opening-rails.js';
// One full revolution, with a reserved upper landing over the first low treads.
export function spiralLayout(s,height,base=0){
 const R=s.spiral_radius_m??1.5,w=s.width_m,inner=R-w,L=s.landing_m;
 if(!Number.isFinite(R)||R<.75||R>5||inner<.12-1e-8)throw new Error('Spiral radius must be 0.75–5 m and at least flight width + 0.12 m.');
 if(s.steps<8)throw new Error('Spiral stairs need at least 8 steps per turn.');
 const tread=2*Math.PI*(inner+w*2/3)/s.steps;if(tread<.1)throw new Error('Increase the spiral radius or reduce the step count.');
 const mirror=s.turn==='left'?-1:1,point=(u,v)=>{u*=mirror;switch(s.rotation_deg){case 90:return[s.x-v,s.z+u];case 180:return[s.x-u,s.z-v];case 270:return[s.x+v,s.z-u];default:return[s.x+u,s.z+v];}},polar=(r,a)=>[r*Math.sin(a),-r*Math.cos(a)];
 const rect=r=>{const ps=[[r[0],r[2]],[r[1],r[2]],[r[1],r[3]],[r[0],r[3]]].map(p=>point(...p));return[Math.min(...ps.map(p=>p[0])),Math.max(...ps.map(p=>p[0])),Math.min(...ps.map(p=>p[1])),Math.max(...ps.map(p=>p[1]))];};
 const pieces=[],rise=height/s.steps,thickness=Math.min(.12,rise*.6);
 function prism(id,role,polygon,y0,y1){
  let ps=polygon.map(p=>point(...p));let area=ps.reduce((v,p,i)=>v+p[0]*ps[(i+1)%ps.length][1]-ps[(i+1)%ps.length][0]*p[1],0);if(area<0)ps.reverse();
  const lower=ps.map(p=>[p[0],base+y0,p[1]]),upper=ps.map(p=>[p[0],base+y1,p[1]]),faces=[lower,[...upper].reverse()];for(let i=0;i<ps.length;i++){const j=(i+1)%ps.length;faces.push([lower[i],upper[i],upper[j],lower[j]]);}
  pieces.push({id:s.id+'_'+id,stair_id:s.id,role,material_id:s.material_id,rail_faces:faces,bounds:[Math.min(...ps.map(p=>p[0])),Math.max(...ps.map(p=>p[0])),base+y0,base+y1,Math.min(...ps.map(p=>p[1])),Math.max(...ps.map(p=>p[1]))]});
 }
 const subdivisions=Math.max(1,Math.ceil(360/s.steps/5));
 for(let i=0;i<s.steps;i++)for(let j=0;j<subdivisions;j++){const a=2*Math.PI*(i+j/subdivisions)/s.steps,b=2*Math.PI*(i+(j+1)/subdivisions)/s.steps;prism(`step_${i}_sector_${j}`,'stair-step',[polar(inner,a),polar(R,a),polar(R,b),polar(inner,b)],(i+1)*rise-thickness,(i+1)*rise);}
 prism('core','stair-core',Array.from({length:72},(_,i)=>polar(inner,2*Math.PI*i/72)),0,height);
 const localHoles=[[-R,0,-R,R],[0,R,-inner,R]],localExit=[0,R+L,-R,-inner],holes=localHoles.map(rect),exit=rect(localExit),entry=rect([-L,0,-R,-inner]),footprint=[rect([-R,R,-R,R])];
 if([...holes,exit,entry,...footprint].some(r=>r.some(v=>Math.abs(v)>5000)))throw new Error('Spiral stairs exceed the building coordinate range.');
 const sideNames=s.railing?.sides==='both'?['left','right']:[s.railing?.sides||'right'],segments=[];
 for(const side of sideNames){const innerSide=(side==='left')===(s.turn==='right'),radius=innerSide?inner+.035:R-.035;for(let i=0;i<72;i++){const a=polar(radius,2*Math.PI*i/72),b=polar(radius,2*Math.PI*(i+1)/72);segments.push([[a[0],rise+(height-rise)*i/72,a[1]],[b[0],rise+(height-rise)*(i+1)/72,b[1]]]);}}
 pieces.push(...stairRailings(s,height,base,point,null,segments),...stairRailings(s,height,base,point,openingRailSegments(localHoles,localExit,height)));
 return {pieces,holes,exit,entry,footprint,upper_landing:rect([0,R,-R,-inner]),riser_m:rise,tread_m:tread};
}
