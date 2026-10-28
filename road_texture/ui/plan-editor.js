import {geometryError} from './room-geometry.js';
import {siteBoxes} from './site-model.js';
import {roomPlan,roomRegion,joinRoom,deleteRoom,duplicateStorey,wallLabel} from './plan-model.js';
import {createOpening,addOpening} from './opening-model.js';
export function createPlanEditor({state,pushUndo,changed,renderAll,cancelDrawing,fit,showError}){
 const $=s=>document.querySelector(s),current=()=>state().cur?.storeys[state().sel];let signature='',feedback='';
 $('#bdLvBox').prepend($('#bdPlanProperties'));
 const selected=s=>s?.rooms.find(r=>r.id===state().roomId)||s?.rooms[0];
 function commit(action){
  const B=state();if(!B.cur||B.exporting||B.draw||B.openingTool||B.wallTool)return;
  const copy=structuredClone(B.cur);
  try{const result=action(copy,copy.storeys[B.sel]);siteBoxes(copy);pushUndo();B.cur.storeys=copy.storeys;if(result?.index!==undefined)B.sel=result.index;B.roomId=result?.roomId||selected(current())?.id||null;B.openingId=result?.openingId||null;feedback='';changed();}
  catch(error){feedback=error.message;showError(error.message);render();}
 }
 $('#roomSelect').addEventListener('change',e=>{cancelDrawing();state().roomId=e.target.value;state().openingId=null;feedback='';renderAll();});
 $('#btnJoinRoom').addEventListener('click',()=>commit((b,s)=>({roomId:joinRoom(s,selected(s).id,$('#joinSide').value,Number($('#joinDepth').value),$('#joinSpan').value===''?null:Number($('#joinSpan').value),Number($('#joinOffset').value))})));
 $('#btnRoomDelete').addEventListener('click',()=>commit((b,s)=>{deleteRoom(s,selected(s).id);return {roomId:s.rooms[0].id};}));
 $('#btnStoreyCopy').addEventListener('click',()=>commit(b=>({index:duplicateStorey(b,state().sel)})));
 $('#storeyVisibility').addEventListener('change',e=>{cancelDrawing();state().storeyVisibility=e.target.value;renderAll();});
 $('#btnSharedDoor').addEventListener('click',()=>commit((b,s)=>{
  const wall=s.walls.find(w=>w.id===$('#sharedWallSelect').value);if(!wall)throw new Error('Select a shared wall first.');
  const length=Math.hypot(wall.end.x-wall.start.x,wall.end.z-wall.start.z),o=createOpening('door',wall.id,(length-1)/2);addOpening(s,o);return {openingId:o.id};
 }));
 function render(){
  const B=state(),s=current(),room=selected(s);if(room)B.roomId=room.id;
  const locked=!room||!!geometryError(B.cur)||B.exporting||!!B.draw||!!B.openingTool||B.wallTool;
  $('#bdPlanProperties').hidden=!room;
  $('#btnStoreyCopy').disabled=!s||s.kind!=='floor'||!!geometryError(B.cur)||B.exporting||!!B.draw||!!B.openingTool||B.wallTool;
  $('#storeyVisibility').value=B.storeyVisibility||'all';$('#storeyVisibility').disabled=B.exporting;
  if(!room)return;
  const key=s.id+':'+s.rooms.map(r=>r.id+':'+r.name).join('|');
  if(signature!==key){$('#roomSelect').replaceChildren(...s.rooms.map(r=>new Option(r.name,r.id)));signature=key;}
  $('#roomSelect').value=room.id;
  for(const id of ['roomSelect','joinSide','joinDepth','joinSpan','joinOffset','btnJoinRoom'])$('#'+id).disabled=locked;
  $('#btnRoomDelete').disabled=locked||s.rooms.length<2;
  try{
   const plan=roomPlan(s),shared=s.walls.filter(w=>plan.uses.get(w.id).length===2&&room.boundary.some(e=>e.wall_id===w.id)),picker=$('#sharedWallSelect'),previous=picker.value;
   picker.replaceChildren(...shared.map(w=>new Option(wallLabel(s,w),w.id)));if(shared.some(w=>w.id===previous))picker.value=previous;
   picker.disabled=locked||!shared.length;$('#btnSharedDoor').disabled=locked||!shared.length;
   const r=roomRegion(s,room),span=['front','back'].includes($('#joinSide').value)?r.rect.w:r.rect.l;
   $('#joinSpan').placeholder=String(+span.toFixed(2));
   $('#planFeedback').textContent=feedback||`${s.rooms.length} room${s.rooms.length===1?'':'s'} · ${[...plan.uses.values()].filter(v=>v.length===2).length} shared wall segments. Blank span uses the whole side. Offset is from its lower X or Z end. Joined dimensions stay fixed; remove and rejoin to change the plan.`;
  }catch(error){$('#planFeedback').textContent=error.message;}
 }
 $('#joinSide').addEventListener('change',render);
 return {render};
}
