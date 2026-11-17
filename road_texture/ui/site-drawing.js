import * as THREE from 'three';
import {siteGesture} from './site-drawing-model.js';
import {siteOf} from './site-model.js';
export function createSiteDrawing({state,scene,canvas,controls,onPlane,cancelDrawing,pushUndo,changed,renderAll,showError,ensureBuilding}){
 const properties=document.createElement('section');properties.id='dcPlotProperties';properties.className='panel';properties.hidden=true;
 const heading=document.createElement('div');heading.className='panel-h';heading.textContent='Plot boundary';properties.append(heading);
 const fields={};for(const [key,label] of [['w','Width'],['l','Length'],['x','Centre X'],['z','Centre Z']]){const row=document.createElement('label');row.className='field';row.textContent=label+' (m)';const input=document.createElement('input');input.type='number';input.step='.5';input.setAttribute('aria-label','Plot '+label.toLowerCase());row.append(input);properties.append(row);fields[key]=input;input.onchange=()=>{if(stroke||state().exporting)return;try{const r=Object.fromEntries(Object.entries(fields).map(([k,el])=>[k,Number(el.value)])),next=siteGesture(state().cur,'plot',{x:r.x-r.w/2,z:r.z-r.l/2},{x:r.x+r.w/2,z:r.z+r.l/2},{step:.01});pushUndo();state().cur.site=next.site;changed();}catch(error){showError(error.message);render();}};}
 const note=document.createElement('p');note.className='note';note.textContent='Drag to resize the plot. Existing rooms, decks and fences are kept.';properties.append(note);document.querySelector('#dcInspector > .dc-pane-heading').after(properties);
 const group=new THREE.Group();scene.add(group);let stroke=null;
 const signature=()=>JSON.stringify({id:state().cur?.id,site:state().cur?.site,storeys:state().cur?.storeys});
 const clear=()=>{group.traverse(n=>{n.geometry?.dispose();n.material?.dispose();});group.clear();};
 function cancel(){if(stroke)controls.enabled=stroke.enabled;stroke=null;state().siteDragging=false;state().siteTool=null;clear();}
 function begin(kind){cancelDrawing();ensureBuilding();state().siteTool=kind;renderAll();}
 function feedback(text){document.getElementById('dcGestureHelp').textContent=text;}
 function pointerDown(e){const B=state();if(!B.siteTool||B.exporting||!B.cur||e.button!==0||e.target!==canvas)return false;const p=onPlane(e,0);if(!p)return true;e.preventDefault();B.press=null;stroke={kind:B.siteTool,start:p,enabled:controls.enabled,source:signature(),building:structuredClone(B.cur),result:null};controls.enabled=false;B.siteDragging=true;return true;}
 function candidate(e){if(!stroke)return;const p=onPlane(e,0);if(!p)return;clear();try{stroke.result=siteGesture(stroke.building,stroke.kind,stroke.start,p,{step:e.altKey?.01:.5,rectangle:e.shiftKey});const {start,end,rect}=stroke.result;let points;
  if(stroke.kind==='fence'&&!e.shiftKey)points=[start,end];else points=[{x:rect.x-rect.w/2,z:rect.z-rect.l/2},{x:rect.x+rect.w/2,z:rect.z-rect.l/2},{x:rect.x+rect.w/2,z:rect.z+rect.l/2},{x:rect.x-rect.w/2,z:rect.z+rect.l/2},{x:rect.x-rect.w/2,z:rect.z-rect.l/2}];
  const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints(points.map(v=>new THREE.Vector3(v.x,.06,v.z))),new THREE.LineBasicMaterial({color:0x61df9b,depthTest:false}));line.renderOrder=60;group.add(line);feedback(stroke.kind==='fence'?`${Math.hypot(end.x-start.x,end.z-start.z).toFixed(1)} m · release to build fence`:`${rect.w.toFixed(1)} × ${rect.l.toFixed(1)} m · release to ${stroke.kind==='plot'?'set plot':'build platform'}`);
 }catch(error){stroke.result=null;feedback(error.message);}}
 function pointerMove(e){if(!stroke)return false;candidate(e);return true;}
 function pointerUp(e){if(!stroke)return false;candidate(e);const drawn=stroke;stroke=null;state().siteDragging=false;controls.enabled=drawn.enabled;clear();if(drawn.source!==signature()){showError('The building changed during drawing. Draw again.');return true;}if(drawn.result){pushUndo();state().cur.site=drawn.result.site;changed();}else showError(document.getElementById('dcGestureHelp').textContent);return true;}
 function render(){properties.hidden=state().siteTool!=='plot';if(stroke)return;clear();const plot=siteOf(state().cur).plot;for(const [key,input] of Object.entries(fields))if(document.activeElement!==input)input.value=(plot||{x:0,z:0,w:30,l:30})[key];if(!plot)return;const {x,z,w,l}=plot,points=[[x-w/2,z-l/2],[x+w/2,z-l/2],[x+w/2,z+l/2],[x-w/2,z+l/2],[x-w/2,z-l/2]];const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints(points.map(([x,z])=>new THREE.Vector3(x,.035,z))),new THREE.LineBasicMaterial({color:state().siteTool==='plot'?0x61df9b:0x718897,transparent:true,opacity:.7}));group.add(line);}
 canvas.addEventListener('pointercancel',()=>{cancel();renderAll();});
 return {begin,cancel,pointerDown,pointerMove,pointerUp,render};
}
