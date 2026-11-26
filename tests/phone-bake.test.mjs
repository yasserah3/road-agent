import test from 'node:test';import assert from 'node:assert/strict';import {registerHooks} from 'node:module';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
registerHooks({resolve(specifier,context,next){if(specifier==='three')return {url:new URL('../road_texture/ui/vendor/three/three.module.min.js',import.meta.url).href,shortCircuit:true};return next(specifier,context);}});
const {chartGeometry,packCharts,shelfPack,layoutScene,bakedGeometry,groundRegions,finishPage,brightnessScale,bakeTargets,sceneFingerprint,groundTilesFor,joinGroundTiles,occluderGeometry,surfaceColour,PAGE,PAD}=await import('../road_texture/ui/phone-bake.js');

const mesh=(g,x=0,z=0)=>{const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial());m.position.set(x,0,z);m.updateMatrixWorld(true);return m;};

test('a box is six flat charts with its whole area; a sphere a few curved ones',()=>{
 const box=chartGeometry(new THREE.BoxGeometry(10,20,8));assert.equal(box.charts.length,6);assert(Math.abs(box.area-2*(10*20+10*8+20*8))<1e-6);
 const sphere=chartGeometry(new THREE.SphereGeometry(5,48,32));assert(sphere.charts.length>6&&sphere.charts.length<60,String(sphere.charts.length));
 // every triangle keeps its corners at the same places, in the same order
 const g=new THREE.BoxGeometry(2,3,4),l=chartGeometry(g),p=g.attributes.position;
 for(let k=0;k<g.index.count;k++){const a=g.index.getX(k),b=l.orig[l.index[k]];assert.equal(p.getX(a),p.getX(b));assert.equal(p.getY(a),p.getY(b));assert.equal(p.getZ(a),p.getZ(b));}
});

test('charts pack into a block without overlapping, with a gap round each',()=>{
 const l=chartGeometry(new THREE.SphereGeometry(5,32,24)),b=packCharts(l,6);
 assert(b.width<=PAGE&&b.height<=PAGE);
 const rect=c=>{let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(let i=c.first;i<c.first+c.count;i++){x0=Math.min(x0,b.uv[i*2]);x1=Math.max(x1,b.uv[i*2]);y0=Math.min(y0,b.uv[i*2+1]);y1=Math.max(y1,b.uv[i*2+1]);}return [x0,y0,x1,y1];};
 const rects=l.charts.map(rect);
 for(let i=0;i<rects.length;i++)for(let j=i+1;j<rects.length;j++){const [a,c,e,f]=rects[i],[g,h,k,m]=rects[j];assert(!(a<k+PAD&&g<e+PAD&&c<m+PAD&&h<f+PAD),`charts ${i} and ${j} overlap`);}
 assert(rects.every(([x0,y0,x1,y1])=>x0>=PAD&&y0>=PAD&&x1<=b.width-PAD+1&&y1<=b.height-PAD+1));
});

test('a block too big for a page is made to fit',()=>{
 const l=chartGeometry(new THREE.PlaneGeometry(5000,5000,4,4)),b=packCharts(l,12);
 assert(b&&b.width<=PAGE-2&&b.height<=PAGE-2&&b.density<1);
});

test('shelf packing places every item inside its width',()=>{
 const items=Array.from({length:40},(_,i)=>({w:10+(i*7)%30,h:5+(i*11)%25})),p=shelfPack(items,100);
 items.forEach((it,i)=>{const [x,y]=p.at[i];assert(x>=0&&x+it.w<=100&&y>=0);});
});

test('the phone geometry keeps triangles, groups and attributes, with uv1 inside its block',()=>{
 const g=new THREE.BoxGeometry(4,4,4);g.clearGroups();g.addGroup(0,18,0);g.addGroup(18,18,1);
 const l=chartGeometry(g),b=packCharts(l,8),out=bakedGeometry(THREE,g,l,b);
 assert.equal(out.index.count,g.index.count);assert.deepEqual(out.groups.map(x=>[x.start,x.count,x.materialIndex]),[[0,18,0],[18,18,1]]);
 assert.deepEqual(Object.keys(out.attributes).sort(),['normal','position','uv','uv1']);
 const uv1=out.attributes.uv1.array;assert(uv1.every(v=>v>0&&v<1));assert(out.userData.rta_phone_ready);
});

test('the scene is laid out on its pages; a ground for kilometres round gets its own page over the scene',async()=>{
 const houses=Array.from({length:30},(_,i)=>mesh(new THREE.BoxGeometry(8,10,8),(i%6)*20,Math.floor(i/6)*20));
 const ground=mesh(new THREE.PlaneGeometry(20000,20000).rotateX(-Math.PI/2));
 const regions=groundRegions(THREE,[...houses,ground]);assert.deepEqual(regions.flatBig,[...houses.map(()=>false),true]);
 assert(regions.box.size<400,`region ${regions.box.size}`);
 const lay=await layoutScene(THREE,[...houses,ground],{pages:4,simplify:false});
 assert(lay.pages<=4);const g=lay.entries.find(e=>e.mesh===ground);assert(g.kind.region);assert.deepEqual(g.rect,[0,0,PAGE,PAGE]);
 assert(lay.entries.filter(e=>e.page===g.page).length===1,'the ground has its page to itself');
 // houses get real detail, not the ground's
 assert(lay.density>1,`density ${lay.density}`);
 const rects=lay.entries.filter(e=>!e.kind.region).map(e=>[e.page,...e.rect]);
 for(let i=0;i<rects.length;i++)for(let j=i+1;j<rects.length;j++){const [p,x,y,w,h]=rects[i],[q,a,c,W,H]=rects[j];assert(!(p===q&&x<a+W&&a<x+w&&y<c+H&&c<y+h),'blocks overlap');}
 // the ground's uv1 covers the scene inside 0 to 1
 const uv=g.kind.geometry.attributes.uv1;assert(uv.count===ground.geometry.attributes.position.count);
});

test('a ground gets several pages joined into one sharper texture, never more than half the budget',async()=>{
 assert.deepEqual([4,8,16,32,64].map(groundTilesFor),[1,1,2,2,4]);
 const houses=[0,1,2].map(i=>mesh(new THREE.BoxGeometry(8,12,8),i*30,0)),ground=()=>mesh(new THREE.PlaneGeometry(20000,20000).rotateX(-Math.PI/2));
 const g1=ground(),lay=await layoutScene(THREE,[...houses,g1],{pages:16,simplify:false,groundTiles:2});
 const g=lay.entries.find(e=>e.mesh===g1);assert.equal(g.tiles,2);assert.equal(lay.groundTiles,2);assert.equal(lay.pages,lay.objectPages+4);assert.equal(g.page,lay.objectPages);
 assert(lay.entries.every(e=>e===g||e.page<lay.objectPages),'objects keep their own pages');
 // too many grounds for the budget: back to one page each
 const two=[ground(),ground()],small=await layoutScene(THREE,[...houses,...two],{pages:8,simplify:false,groundTiles:2});assert.equal(small.groundTiles,1);
 // joining: tile k at column k%n, row from the bottom; the ground's entry then names the joined texture
 const drawn=[];const canvas={width:0,height:0,getContext:()=>({drawImage:(c,x,y)=>drawn.push([c,x,y])})};globalThis.document={createElement:()=>canvas};
 try{const pages=Array.from({length:lay.pages},(_,i)=>'page'+i),out=joinGroundTiles(lay,pages);
  assert.equal(out.length,lay.objectPages+1);assert.equal(out.at(-1),canvas);assert.equal(canvas.width,2*PAGE);assert.equal(g.page,lay.objectPages);assert.equal(g.tiles,1);
  const o=lay.objectPages;assert.deepEqual(drawn,[['page'+o,0,PAGE],['page'+(o+1),PAGE,PAGE],['page'+(o+2),0,0],['page'+(o+3),PAGE,0]]);}
 finally{delete globalThis.document;}
});

test('bounced light takes the colour of the surface it leaves: material colour, by group, plants green',()=>{
 const red=new THREE.MeshStandardMaterial({color:0xff2020}),blue=new THREE.MeshStandardMaterial({color:0x2020ff});
 const r=surfaceColour(THREE,red);assert.equal(r[0],0.85,'bright red capped at what real surfaces reflect');assert(r[1]<0.05&&r[2]<0.05&&r[1]>=0.02,String(r));
 const g=new THREE.BoxGeometry(1,1,1),two=new THREE.Mesh(g,[red,blue,red,blue,red,blue]);two.updateMatrixWorld(true);
 const occ=occluderGeometry(THREE,[two],[]),col=occ.attributes.color;assert.equal(col.count,occ.attributes.position.count);
 // the first face group (material 0) is red, the second (material 1) blue
 const ix=g.index,first=ix.getX(g.groups[0].start),second=ix.getX(g.groups[1].start);
 assert(col.getX(first)>col.getZ(first),'red face red');assert(col.getZ(second)>col.getX(second),'blue face blue');
 for(let i=0;i<col.count;i++)for(const v of [col.getX(i),col.getY(i),col.getZ(i)])assert(v>=0.0199&&v<=0.8501,'within what real surfaces reflect');
});

test('copies of a mesh share one phone geometry and get their own blocks',async()=>{
 const g=new THREE.BoxGeometry(6,6,6),a=mesh(g,0,0),b=mesh(g,30,0);
 const lay=await layoutScene(THREE,[a,b],{pages:2,simplify:false});
 assert.equal(lay.kinds.size,1);const [ea,eb]=lay.entries;assert.equal(ea.kind.geometry,eb.kind.geometry);assert.notDeepEqual([ea.page,...ea.rect],[eb.page,...eb.rect]);
});

test('finishing a page averages, keeps edges and fills the gaps round charts',()=>{
 const n=8,sum=new Float32Array(n*n*4),pos=new Float32Array(n*n*4),nor=new Float32Array(n*n*4);
 for(let y=2;y<6;y++)for(let x=2;x<6;x++){const i=y*n+x;sum.set([4,8,12,4],i*4);pos.set([x,0,y,1],i*4);nor.set([0,1,0,1],i*4);}
 const page=finishPage(sum,pos,nor,n);
 assert.deepEqual([...page.light.slice((3*n+3)*3,(3*n+3)*3+3)],[1,2,3]);
 assert.deepEqual([...page.light.slice(0,3)].map(v=>+v.toFixed(3)),[1,2,3],'filled from the chart');
 assert.equal(brightnessScale([page]),3);
});

test('what is baked: opaque standard meshes; plants, glass and water keep live light',()=>{
 const root=new THREE.Group(),glass=new THREE.MeshStandardMaterial({transparent:true}),water=new THREE.MeshStandardMaterial();water.userData.water_surface=true;
 const wall=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial()),win=new THREE.Mesh(new THREE.BoxGeometry(),glass),pond=new THREE.Mesh(new THREE.PlaneGeometry(),water),basic=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial());
 const plant=new THREE.Group();plant.userData.rta_foliage={instances:''};plant.add(new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial()));
 root.add(wall,win,pond,basic,plant);
 const t=bakeTargets([root]);assert.deepEqual(t.receivers,[wall]);assert(t.occluders.includes(wall)&&t.occluders.includes(pond)&&!t.occluders.includes(win));assert.deepEqual(t.plants,[plant]);
});

test('the fingerprint changes when a mesh moves or the sky changes',()=>{
 const root=new THREE.Group(),m=mesh(new THREE.BoxGeometry());root.add(m);
 const a=sceneFingerprint([root],'sky');m.position.x=1;m.updateMatrixWorld(true);
 assert.notEqual(sceneFingerprint([root],'sky'),a);assert.notEqual(sceneFingerprint([root],'other'),sceneFingerprint([root],'sky'));
});

test('a city of many detailed house copies fits every light map size',async()=>{
 const {mergeGeometries}=await import('../road_texture/ui/vendor/three/addons/utils/BufferGeometryUtils.js');
 const parts=[new THREE.BoxGeometry(10,9,8).translate(0,4.5,0),new THREE.BoxGeometry(11,1,9).translate(0,9.5,0)];
 for(let i=0;i<80;i++)parts.push(new THREE.BoxGeometry(0.9,1.3,0.15).translate(-4+(i%8)*1.1,1.5+Math.floor(i/8)%3*2.6,4.1*(i<40?1:-1)));
 const house=mergeGeometries(parts.map(p=>p.toNonIndexed()),false),houses=Array.from({length:600},(_,i)=>mesh(house,(i%30)*20,Math.floor(i/30)*20));
 for(const pages of [4,8,16]){const lay=await layoutScene(THREE,houses,{pages,simplify:false});assert(lay.pages<=pages&&lay.density>0.5,`${pages}: ${lay.pages} pages at ${lay.density}`);}
});

test('a mesh with hundreds of thousands of separate pieces lays out (no call stack overflow)',async()=>{
 // 200,000 separate triangles facing every way: one chart each
 const n=200000,pos=new Float32Array(n*9);
 for(let i=0;i<n;i++){const x=(i%500)*2,z=Math.floor(i/500)*2,a=i*2.399;pos.set([x,0,z,x+Math.cos(a),1,z+Math.sin(a),x,1.3,z+0.4],i*9);}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(pos,3));
 const lay=await layoutScene(THREE,[mesh(g)],{pages:8,simplify:false});
 assert(lay.pages>=1&&lay.pages<=8);
});

test('every plant copy casts shadow in the bake as a 24-triangle crown and trunk of its size',async()=>{
 const {occluderGeometry}=await import('../road_texture/ui/phone-bake.js');const {encodeInstances}=await import('../road_texture/ui/foliage-field.js');
 const tree=new THREE.Group(),lod=new THREE.Group();lod.name='LOD0';
 lod.add(new THREE.Mesh(new THREE.SphereGeometry(2,64,48).translate(0,6,0),new THREE.MeshStandardMaterial()));tree.add(lod);
 const copies=[];for(let i=0;i<5000;i++)copies.push((i%100)*5,0,Math.floor(i/100)*5,i*0.3,1+(i%3)*0.2);
 tree.userData.rta_foliage={instances:encodeInstances(copies),height:8};tree.updateMatrixWorld(true);
 const g=occluderGeometry(THREE,[],[tree]);
 assert.equal(g.index.count/3,5000*24);
 g.computeBoundingBox();assert(g.boundingBox.max.y>7&&g.boundingBox.max.y<8*1.4+0.1,`top ${g.boundingBox.max.y}`);
});
