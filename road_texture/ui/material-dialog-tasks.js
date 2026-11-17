// Closing an editor must never be held hostage by a slow save or preview refresh.
export function materialDialogTasks(dialog,status){
 let busy=false,closed=false;
 const buttons=()=>[dialog.querySelector('[data-save]'),dialog.querySelector('[data-reset]')];
 const closeButton=dialog.querySelector('[data-close]');
 function close(){if(closed)return;closed=true;dialog.close();dialog.remove();}
 async function run(work){
  if(busy||closed)return;busy=true;buttons().forEach(b=>b.disabled=true);
  closeButton.title='Close this window. A save already submitted will continue in the background.';
  try{await work();}catch(error){if(!closed)status(error.message);}finally{
   busy=false;if(!closed){buttons().forEach(b=>b.disabled=false);closeButton.title='Close material editor';}
  }
 }
 return {close,run,get closed(){return closed;}};
}
