// A generated silhouette is an input, not a finished textured surface.
export function layoutInputsReady({image,plane,shape,maps}){return !!(image||maps)&&!!(plane||shape);}
export function createLayoutWorkflow(build){
 let selected=null,pending=null,version=0;
 return {
  get selected(){return selected;},
  select(item){version++;selected=item;},
  invalidate(){version++;selected=null;},
  async ensure(){
   if(selected)return selected;if(pending)return pending;
   const at=version;
   pending=(async()=>{const item=await build();if(version!==at)throw new Error('Layout inputs changed while building. Generate the surface again.');selected=item;return item;})();
   try{return await pending;}finally{pending=null;}
  }
 };
}
