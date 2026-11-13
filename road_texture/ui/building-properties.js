// Shared property form for source objects and individually selected scene copies.
(function(){
  let sharedEditor;
  window.createBuildingPropertyEditor=function(){
    if(sharedEditor)return sharedEditor;
    const dialog=document.createElement('dialog');dialog.id='buildingPropertiesDialog';dialog.setAttribute('aria-labelledby','bpTitle');
    dialog.innerHTML=`<form id="bpForm">
      <h2 id="bpTitle">Building properties</h2><p id="bpScope" class="note"></p>
      <label>Name<input id="bpName" maxlength="160"></label>
      <label>Description<textarea id="bpDescription" maxlength="4000" rows="4"></textarea></label>
      <div class="bp-pair"><label>Category<input id="bpCategory" maxlength="100" placeholder="e.g. Villa"></label>
      <label>Status<input id="bpStatus" maxlength="100" placeholder="e.g. Available"></label></div>
      <label>Image<input id="bpImageFile" type="file" accept="image/png,image/jpeg,image/webp"></label>
      <img id="bpImagePreview" alt="Building image preview" hidden>
      <button id="bpRemoveImage" class="btn secondary" type="button">Remove image</button>
      <p class="note">PNG, JPEG or WebP, up to 5 MB. Images are resized and included in the HTML export.</p>
      <h3>Units / apartments</h3><p class="note">Save imported floors independently, then optionally define apartments, availability and gallery images.</p><div id="bpUnits"></div><h3>Custom fields</h3><div id="bpCustom"></div>
      <button id="bpAddField" class="btn secondary" type="button">Add custom field</button>
      <p id="bpError" role="alert"></p><p class="note">After saving, update the 3D view and export a new HTML file.</p>
      <div class="bp-actions"><button id="bpReset" type="button" class="btn secondary">Use shared properties</button>
      <button id="bpCancel" type="button" class="btn secondary">Cancel</button><button id="bpSave" class="btn primary" type="submit">Save properties</button></div>
    </form>`;
    const style=document.createElement('style');style.textContent=`#buildingPropertiesDialog{color:var(--text);background:var(--panel);border:1px solid var(--line);border-radius:12px;width:580px;max-width:calc(100vw - 32px);max-height:85vh;padding:22px;overflow:auto}#buildingPropertiesDialog::backdrop{background:#0009}#buildingPropertiesDialog h2{font-size:18px;margin:0 0 8px}#buildingPropertiesDialog h3{font-size:14px;margin-bottom:8px}#buildingPropertiesDialog label{display:flex;flex-direction:column;gap:5px;font-size:13px;margin:12px 0}#buildingPropertiesDialog input,#buildingPropertiesDialog textarea,#buildingPropertiesDialog select{box-sizing:border-box;width:100%;background:var(--field);color:var(--text);border:1px solid var(--line);border-radius:5px;padding:8px;font:inherit}#buildingPropertiesDialog .bp-pair{display:grid;grid-template-columns:1fr 1fr;gap:12px}#bpImagePreview{max-width:100%;max-height:160px;border-radius:6px;margin:8px 0}#bpCustom>div{display:grid;grid-template-columns:1fr 1.5fr auto;gap:6px;margin:6px 0}#bpCustom button{color:var(--text);background:var(--field);border:1px solid var(--line);border-radius:5px;cursor:pointer}.bp-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:18px}.bp-actions .btn{width:auto;flex:1}#bpError{color:var(--amber);font-size:13px}@media(max-width:500px){#buildingPropertiesDialog .bp-pair{grid-template-columns:1fr;gap:0}}`;
    document.head.append(style);document.body.append(dialog);
    const $=id=>dialog.querySelector('#'+id);let target=null,image='',busy=false;
    const unitEditor=window.createUnitEditor($('bpUnits'),()=>({...target?.object,...target?.model}),message=>$('bpError').textContent=message);
    const showImage=()=>{$('bpImagePreview').hidden=!image;$('bpRemoveImage').hidden=!image;if(image)$('bpImagePreview').src=target?.propertyImages?.[image]||'/api/property-images/'+image;else $('bpImagePreview').removeAttribute('src');};
    const lock=on=>{busy=on;for(const button of dialog.querySelectorAll('button'))button.disabled=on;$('bpImageFile').disabled=on;};
    const row=field=>{
      if($('bpCustom').children.length>=30)return;
      const wrapper=document.createElement('div'),label=document.createElement('input'),value=document.createElement('input'),remove=document.createElement('button');
      label.placeholder='Field name';label.setAttribute('aria-label','Custom field name');label.maxLength=100;label.value=field.label||'';
      value.placeholder='Value';value.setAttribute('aria-label','Custom field value');value.maxLength=2000;value.value=field.value||'';
      remove.type='button';remove.textContent='×';remove.setAttribute('aria-label','Remove custom field');remove.onclick=()=>wrapper.remove();
      wrapper.append(label,value,remove);$('bpCustom').append(wrapper);
    };
    const read=()=>({name:$('bpName').value,description:$('bpDescription').value,category:$('bpCategory').value,status:$('bpStatus').value,image,
      units:unitEditor.read(),floors:unitEditor.readFloors(),custom:[...$('bpCustom').children].map(r=>({label:r.children[0].value,value:r.children[1].value})).filter(f=>f.label.trim())});
    const save=async reset=>{
      if(busy)return;if(unitEditor.busy){$('bpError').textContent='Wait for gallery uploads to finish.';return;}lock(true);$('bpError').textContent='';
      try{await (reset?target.onReset():target.onSave(read()));dialog.close();}
      catch(error){$('bpError').textContent=error.message;}
      finally{lock(false);}
    };
    $('bpForm').onsubmit=event=>{event.preventDefault();save(false);};
    $('bpCancel').onclick=()=>dialog.close();$('bpReset').onclick=()=>save(true);
    dialog.addEventListener('cancel',event=>{if(busy||unitEditor.busy)event.preventDefault();});
    $('bpAddField').onclick=()=>row({});$('bpRemoveImage').onclick=()=>{image='';$('bpImageFile').value='';showImage();};
    $('bpImageFile').onchange=async()=>{
      const file=$('bpImageFile').files[0];if(!file)return;
      if(file.size>5*1048576){$('bpError').textContent='Choose an image smaller than 5 MB';return;}
      lock(true);$('bpError').textContent='Uploading image…';
      try{const body=new FormData();body.append('file',file);const response=await fetch('/api/property-images',{method:'POST',body});const data=await response.json();if(!response.ok)throw new Error(data.detail||'Image upload failed');image=data.id;showImage();$('bpError').textContent='';}
      catch(error){$('bpError').textContent=error.message;}
      finally{lock(false);}
    };
    return sharedEditor={open(options){
      if(dialog.open)return;target=options;const properties=options.properties||{};unitEditor.open(properties.units||[],properties.floors||[]);
      $('bpTitle').textContent=options.title||'Building properties';$('bpScope').textContent=options.note||'';
      for(const key of ['Name','Description','Category','Status'])$('bp'+key).value=properties[key.toLowerCase()]||'';
      $('bpCustom').replaceChildren();for(const field of properties.custom||[])row(field);
      image=properties.image||'';showImage();$('bpImageFile').value='';$('bpError').textContent='';$('bpReset').hidden=!options.onReset;
      lock(false);dialog.showModal();$('bpName').focus();
    }};
  };
})();
