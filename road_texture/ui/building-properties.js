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
      <h3>Object classification</h3>
      <div class="bp-pair"><label>Category<select id="bpCategory"></select></label><label>Type<select id="bpType"></select></label></div>
      <div class="bp-pair"><label>Status<input id="bpStatus" maxlength="100" placeholder="e.g. Available"></label><label>Tags<input id="bpTags" maxlength="500" placeholder="e.g. public, heritage, tourist"></label></div>
      <div class="bp-pair"><label>Importance<select id="bpImportance"><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option></select></label>
      <label class="bp-check"><input id="bpPublicAccess" type="checkbox"> Public access</label></div>
      <div class="bp-type-actions"><button id="bpAddType" type="button" class="btn secondary">Add custom type</button><span class="note">Type-specific fields are defined once and reused across objects.</span></div>
      <div id="bpTypeFields"></div>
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
    const style=document.createElement('style');style.textContent=`#buildingPropertiesDialog{color:var(--text);background:var(--panel);border:1px solid var(--line);border-radius:12px;width:580px;max-width:calc(100vw - 32px);max-height:85vh;padding:22px;overflow:auto}#buildingPropertiesDialog::backdrop{background:#0009}#buildingPropertiesDialog h2{font-size:18px;margin:0 0 8px}#buildingPropertiesDialog h3{font-size:14px;margin-bottom:8px}#buildingPropertiesDialog label{display:flex;flex-direction:column;gap:5px;font-size:13px;margin:12px 0}#buildingPropertiesDialog input,#buildingPropertiesDialog textarea,#buildingPropertiesDialog select{box-sizing:border-box;width:100%;background:var(--field);color:var(--text);border:1px solid var(--line);border-radius:5px;padding:8px;font:inherit}#buildingPropertiesDialog .bp-pair{display:grid;grid-template-columns:1fr 1fr;gap:12px}#bpImagePreview{max-width:100%;max-height:160px;border-radius:6px;margin:8px 0}.bp-check{display:flex!important;flex-direction:row!important;align-items:center;gap:8px!important}.bp-check input{width:auto!important}.bp-type-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:8px 0}.bp-type-actions .note{margin:0}#bpTypeFields{display:grid;grid-template-columns:1fr 1fr;gap:0 12px}#bpTypeFields label{margin:6px 0}#bpCustom>div{display:grid;grid-template-columns:1fr 1.5fr auto;gap:6px;margin:6px 0}#bpCustom button{color:var(--text);background:var(--field);border:1px solid var(--line);border-radius:5px;cursor:pointer}.bp-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:18px}.bp-actions .btn{width:auto;flex:1}#bpError{color:var(--amber);font-size:13px}@media(max-width:500px){#buildingPropertiesDialog .bp-pair{grid-template-columns:1fr;gap:0}}`;
    document.head.append(style);document.body.append(dialog);
    const $=id=>dialog.querySelector('#'+id);let target=null,image='',busy=false,typeLibrary={categories:[]},typeValues={};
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
    const slug=value=>String(value||'').toLowerCase().trim().replace(/[^a-z0-9]+/g,'_').replace(/^_+|_+$/g,'').slice(0,80);
    const categoryById=id=>typeLibrary.categories.find(c=>c.id===id);
    const typeById=(cid,id)=>categoryById(cid)?.types.find(t=>t.id===id);
    const renderCategories=(selected='',legacy='')=>{
      const el=$('bpCategory');el.replaceChildren(new Option('Unclassified',''));
      for(const category of typeLibrary.categories)el.add(new Option(category.name,category.id));
      if(legacy&&!typeLibrary.categories.some(c=>c.name.toLowerCase()===legacy.toLowerCase()))el.add(new Option(legacy,'legacy:'+legacy));
      el.value=selected&&categoryById(selected)?selected:(legacy&&!typeLibrary.categories.some(c=>c.name.toLowerCase()===legacy.toLowerCase())?'legacy:'+legacy:'');
    };
    const renderTypes=(selected='')=>{
      const el=$('bpType'),category=categoryById($('bpCategory').value);el.replaceChildren(new Option('No type',''));
      for(const item of category?.types||[])el.add(new Option((item.icon||'')+' '+item.name,item.id));
      el.value=selected&&typeById($('bpCategory').value,selected)?selected:'';
      renderTypeFields(typeValues);
    };
    const renderTypeFields=(values={})=>{
      const host=$('bpTypeFields');host.replaceChildren();const type=typeById($('bpCategory').value,$('bpType').value);
      for(const field of type?.fields||[]){
        const label=document.createElement('label'),control=field.kind==='select'?document.createElement('select'):document.createElement('input');
        label.textContent=field.label;control.dataset.fieldId=field.id;control.dataset.fieldKind=field.kind;
        if(field.kind==='number')control.type='number';
        if(field.kind==='boolean')control.type='checkbox';
        if(field.kind==='select'){control.add(new Option('—',''));for(const option of field.options||[])control.add(new Option(option,option));}
        if(field.kind==='boolean')control.checked=!!values[field.id];else control.value=values[field.id]??'';
        label.append(control);host.append(label);
      }
    };
    const readTyped=()=>{
      const values={};for(const control of $('bpTypeFields').querySelectorAll('[data-field-id]')){
        const kind=control.dataset.fieldKind,id=control.dataset.fieldId;
        if(kind==='boolean')values[id]=control.checked;
        else if(kind==='number'){if(control.value.trim()!==''){const n=Number(control.value);if(Number.isFinite(n))values[id]=n;}}
        else if(control.value!=='')values[id]=control.value.slice(0,1000);
      }return values;
    };
    const addType=async()=>{
      const categoryName=prompt('Category name (existing categories are reused):',categoryById($('bpCategory').value)?.name||'Buildings');
      if(!categoryName?.trim())return;
      const typeName=prompt('New object type name:');if(!typeName?.trim())return;
      const icon=prompt('Type icon or emoji:','◻️')||'◻️';
      const color=prompt('Type colour in hex format:','#7c858d')||'#7c858d';
      const fieldText=prompt('Optional fields. Example: Beds:number, Emergency department:boolean, Seating:select=Indoor|Outdoor|Both','');
      const fields=String(fieldText||'').split(',').map(part=>{
        const bits=part.trim().split(':');const label=bits.shift()?.trim();if(!label)return null;
        const spec=bits.join(':').trim();let kind='text',options=[];
        if(spec==='number'||spec==='boolean')kind=spec;
        else if(spec.startsWith('select=')){kind='select';options=spec.slice(7).split('|').map(v=>v.trim()).filter(Boolean);}
        const id=slug(label);return id?{id,label,kind,...(kind==='select'?{options}:{})}:null;
      }).filter(Boolean);
      const cid=slug(categoryName),tid=slug(typeName);if(!cid||!tid)return;
      const categories=structuredClone(typeLibrary.categories);let category=categories.find(c=>c.id===cid);
      if(!category){category={id:cid,name:categoryName.trim().slice(0,100),types:[]};categories.push(category);}
      if(category.types.some(t=>t.id===tid)){alert('That type already exists in this category.');return;}
      category.types.push({id:tid,name:typeName.trim().slice(0,100),icon:icon.slice(0,12),color:/^#[0-9a-f]{6}$/i.test(color)?color:'#7c858d',fields});
      const response=await fetch('/api/object-types',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({categories})});
      const saved=await response.json();if(!response.ok)throw new Error(saved.detail||'Could not save object types');
      typeLibrary=saved;renderCategories(cid);renderTypes(tid);
    };
    const read=()=>{
      const category=categoryById($('bpCategory').value),type=typeById($('bpCategory').value,$('bpType').value),categoryValue=$('bpCategory').value;
      return {name:$('bpName').value,description:$('bpDescription').value,category:category?.name||(categoryValue.startsWith('legacy:')?categoryValue.slice(7):''),
        category_id:category?.id||'',type_id:type?.id||'',type_name:type?.name||'',type_icon:type?.icon||'',type_color:type?.color||'',
        status:$('bpStatus').value,tags:$('bpTags').value.split(',').map(v=>v.trim()).filter(Boolean).slice(0,20),
        importance:$('bpImportance').value,public_access:$('bpPublicAccess').checked,typed_properties:readTyped(),image,
        units:unitEditor.read(),floors:unitEditor.readFloors(),custom:[...$('bpCustom').children].map(r=>({label:r.children[0].value,value:r.children[1].value})).filter(f=>f.label.trim())};
    };
    const save=async reset=>{
      if(busy)return;if(unitEditor.busy){$('bpError').textContent='Wait for gallery uploads to finish.';return;}lock(true);$('bpError').textContent='';
      try{await (reset?target.onReset():target.onSave(read()));dialog.close();}
      catch(error){$('bpError').textContent=error.message;}
      finally{lock(false);}
    };
    $('bpForm').onsubmit=event=>{event.preventDefault();save(false);};
    $('bpCancel').onclick=()=>dialog.close();$('bpReset').onclick=()=>save(true);
    dialog.addEventListener('cancel',event=>{if(busy||unitEditor.busy)event.preventDefault();});
    $('bpAddField').onclick=()=>row({});$('bpAddType').onclick=()=>addType().catch(error=>$('bpError').textContent=error.message);$('bpCategory').onchange=()=>{typeValues={};renderTypes('');};$('bpType').onchange=()=>{typeValues={};renderTypeFields({});};$('bpRemoveImage').onclick=()=>{image='';$('bpImageFile').value='';showImage();};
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
      $('bpTitle').textContent=options.title||'Object properties';$('bpScope').textContent=options.note||'';
      $('bpName').value=properties.name||'';$('bpDescription').value=properties.description||'';$('bpStatus').value=properties.status||'';
      $('bpTags').value=(properties.tags||[]).join(', ');$('bpImportance').value=properties.importance||'normal';$('bpPublicAccess').checked=!!properties.public_access;
      typeValues=properties.typed_properties||{};
      $('bpCustom').replaceChildren();for(const field of properties.custom||[])row(field);
      image=properties.image||'';showImage();$('bpImageFile').value='';$('bpError').textContent='';$('bpReset').hidden=!options.onReset;
      lock(false);dialog.showModal();$('bpName').focus();
      fetch('/api/object-types').then(r=>r.json()).then(library=>{
        if(!dialog.open||target!==options)return;typeLibrary=library;
        const legacy=String(properties.category||'').toLowerCase();
        const matchedCategory=typeLibrary.categories.find(c=>c.types.some(t=>t.id===properties.type_id||t.name.toLowerCase()===String(properties.type_name||legacy).toLowerCase()));
        const category=properties.category_id||typeLibrary.categories.find(c=>c.name.toLowerCase()===legacy)?.id||matchedCategory?.id||'';
        renderCategories(category,legacy);
        const type=properties.type_id||matchedCategory?.types.find(t=>t.id===properties.type_id||t.name.toLowerCase()===String(properties.type_name||legacy).toLowerCase())?.id||'';
        renderTypes(type);renderTypeFields(typeValues);
      }).catch(error=>{$('bpError').textContent='Could not load object types: '+error.message;});
    }};
  };
})();
