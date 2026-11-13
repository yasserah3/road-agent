// Render at the target page resolution, then scale the whole iframe to fit.
export function previewViewport(mode, viewport, display, host){
 const preset=/^(\d+)x(\d+)$/.exec(mode),target=mode==='screen'?display:viewport;
 const width=Math.max(1,Math.round(preset?Number(preset[1]):target.width));
 const height=Math.max(1,Math.round(preset?Number(preset[2]):target.height));
 const scale=Math.min(host.width/width,host.height/height,1);
 return {width,height,scale,left:Math.max(0,(host.width-width*scale)/2),top:Math.max(0,(host.height-height*scale)/2)};
}
export function setupPreviewViewport(){
 const stage=document.getElementById('previewStage'),frame=document.getElementById('preview'),choice=document.getElementById('previewSize');
 function resize(){
  const r=stage.getBoundingClientRect(),v=previewViewport(choice.value,{width:window.innerWidth,height:window.innerHeight},{width:screen.width,height:screen.height},r);
  Object.assign(frame.style,{width:v.width+'px',height:v.height+'px',left:v.left+'px',top:v.top+'px',transform:'scale('+v.scale+')'});
  document.getElementById('previewDimensions').textContent=v.width+' × '+v.height+' · '+Math.round(v.scale*100)+'% preview';
 }
 new ResizeObserver(resize).observe(stage);window.addEventListener('resize',resize);choice.addEventListener('change',resize);resize();
}
