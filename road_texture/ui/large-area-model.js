// Map-space metres, X right and Y down, shared by coordinates and alpha maps.
export function rowMajor(patches){return [...patches].sort((a,b)=>a.row-b.row||a.col-b.col);}
export function pointOnMap(rect,clientX,clientY,width,height){const scale=Math.min(rect.width/width,rect.height/height),ox=(rect.width-width*scale)/2,oy=(rect.height-height*scale)/2;return {x:(clientX-rect.left-ox)/scale,y:(clientY-rect.top-oy)/scale,scale,ox,oy};}
export function hitActive(areas,x,y,tolerance=0){return [...areas].reverse().find(a=>Math.abs(x-a.x)<=a.width/2+tolerance&&Math.abs(y-a.y)<=a.height/2+tolerance)||null;}
export function clampArea(a,width,height){return {...a,x:Math.max(0,Math.min(width,Number(a.x))),y:Math.max(0,Math.min(height,Number(a.y))),width:Math.max(.1,Math.min(width*2,Number(a.width))),height:Math.max(.1,Math.min(height*2,Number(a.height)))};}
export function selectedIds(patches,ids){return rowMajor(patches).filter(p=>ids.has(p.id)).map(p=>p.id);}

// Only completed map downloads can be opened; model/checkbox selection is independent.
export function mapPatchNavigation(project,mask){
  const patches=rowMajor(project?.patches||[]).filter(p=>p.state==='ready'&&p.mask?.id&&p.mask?.url);
  const index=patches.findIndex(p=>p.mask.id===mask?.id||(mask?.large_area?.project===project?.id&&mask?.large_area?.patch===p.id));
  return {patches,index,previous:index>0?patches[index-1]:null,next:patches[index+1]||null};
}
