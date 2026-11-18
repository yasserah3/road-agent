export function setupProbeWindow(dialog,button){
 const style=document.createElement('style');style.textContent=`
 .studio-dialog.reflection-probe-window{position:fixed;inset:auto;margin:0;width:480px;max-width:calc(100vw - 24px);height:auto;max-height:min(640px,calc(100vh - 32px));padding:14px;overflow:auto;z-index:1100;box-shadow:0 12px 38px #0008;font:13px/1.4 system-ui}
 .reflection-probe-window header{position:sticky;top:-14px;background:#1e2933;z-index:1;cursor:move;touch-action:none;padding:8px 0}
 .reflection-probe-window h2{font-size:16px;margin:0}.reflection-probe-window p{font-size:12px;color:#b7cbdc}
 .reflection-probe-window [data-fields] input{min-width:0}.reflection-probe-window [data-fields] label{min-width:0}
 .reflection-probe-window [data-list]{display:flex;flex-wrap:wrap;gap:5px;margin-bottom:8px}
 .reflection-probe-window [data-list] [aria-pressed=true]{border-color:#6edfff;background:#24536b}
 .reflection-probe-window [data-fields]>div{flex-wrap:wrap}.reflection-probe-window [data-fields]>div>label{flex:1;min-width:90px}
 .reflection-probe-toolbar{position:fixed;z-index:1090;display:flex;align-items:center;gap:5px;padding:7px 9px;border:1px solid #607d92;border-radius:9px;background:#1e2933;box-shadow:0 4px 18px #0007;color:#e7f1fa;font:12px system-ui;max-width:calc(100vw - 20px);flex-wrap:wrap}
 .reflection-probe-toolbar[hidden]{display:none}.reflection-probe-toolbar button{padding:6px 9px;border:1px solid #607d92;border-radius:5px;color:#e7f1fa;background:#304c61;cursor:pointer;font:inherit}
 .reflection-probe-toolbar button[aria-pressed=true]{background:#087eac;border-color:#6edfff}.reflection-probe-toolbar span{max-width:130px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
 `;document.head.append(style);dialog.classList.add('reflection-probe-window');dialog.style.cssText='';
 const layout=dialog.querySelector('[data-fields]').parentElement;layout.style.cssText='display:grid;gap:12px';
 let positioned=false,drag=null;
 function clamp(x,y){const rect=dialog.getBoundingClientRect();dialog.style.left=Math.max(12,Math.min(x,innerWidth-rect.width-12))+'px';dialog.style.top=Math.max(12,Math.min(y,innerHeight-rect.height-12))+'px';}
 function open(){if(!dialog.open)dialog.show();if(!positioned){const anchor=button.getBoundingClientRect();clamp(anchor.right+12,Math.min(anchor.top,80));positioned=true;}else {const rect=dialog.getBoundingClientRect();clamp(rect.left,rect.top);}}
 const header=dialog.querySelector('header');
 const down=e=>{if(e.button!==0||e.target.closest('button'))return;const rect=dialog.getBoundingClientRect();drag={x:e.clientX,y:e.clientY,left:rect.left,top:rect.top,id:e.pointerId};header.setPointerCapture(e.pointerId);e.preventDefault();};
 const move=e=>{if(!drag||drag.id!==e.pointerId)return;clamp(drag.left+e.clientX-drag.x,drag.top+e.clientY-drag.y);};
 const up=e=>{if(drag?.id!==e.pointerId)return;drag=null;if(header.hasPointerCapture(e.pointerId))header.releasePointerCapture(e.pointerId);};
 const resize=()=>{if(dialog.open){const rect=dialog.getBoundingClientRect();clamp(rect.left,rect.top);}};
 header.addEventListener('pointerdown',down);header.addEventListener('pointermove',move);header.addEventListener('pointerup',up);header.addEventListener('pointercancel',up);addEventListener('resize',resize);
 return {open,dispose(){header.removeEventListener('pointerdown',down);header.removeEventListener('pointermove',move);header.removeEventListener('pointerup',up);header.removeEventListener('pointercancel',up);removeEventListener('resize',resize);style.remove();}};
}
