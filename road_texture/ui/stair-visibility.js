// Camera restoration and temporary floor isolation have different lifetimes.
// Keep the original visibility until Finish/Escape, even after placement restores the camera.
export function createStairVisibility(state){
 let saved=null;
 function capture(){if(!saved){const s=state();saved={mode:s.storeyVisibility,hidden:new Set(s.hiddenStoreys||[])};}}
 return {capture,active:()=>!!saved,
  isolate(id){capture();const s=state();s.storeyVisibility='active';s.hiddenStoreys?.delete(id);},
  connection(ids){capture();const s=state();s.storeyVisibility='connection';for(const id of ids)s.hiddenStoreys?.delete(id);},
  restore(){if(!saved)return false;const s=state();s.storeyVisibility=saved.mode;s.hiddenStoreys=new Set(saved.hidden);saved=null;return true;}
 };
}
