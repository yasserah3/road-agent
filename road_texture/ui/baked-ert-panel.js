// The 3D tab's Baked ERT section: the floors of each building of the open scene (as set in the
// import window), and for each floor its .ert file (light baked in 3ds Max) to upload, replace or
// remove. The server checks each file against the building and keeps it (app/baked_ert.py).

const MAP_NAMES={complete:'Complete',lighting:'Lighting',shadows:'Shadows',ambient_occlusion:'Ambient occlusion',diffuse:'Diffuse',light:'Light in layers',glossiness:'Glossiness',roughness:'Roughness',metalness:'Metalness',specular:'Specular',normal:'Normal',opacity:'Opacity'};
const size=b=>b>=1048576?(b/1048576).toFixed(b>=10485760?0:1)+' MB':Math.max(1,Math.round(b/1024))+' KB';
const plural=(n,one,many=one+'s')=>n+' '+(n===1?one:many);

export function bakedSummary(baked){
  if(!baked)return 'Not baked';
  const r=baked.report||{},maps=(baked.maps||[]).map(m=>MAP_NAMES[m]||m).join(', ');
  return `${r.matched??0} of ${plural(r.objects??0,'object')} · ${maps||'no maps'} · ${size(baked.bytes||0)}`;
}

// what the check found, in a few short lines (none when every object is found as it is)
export function bakedProblems(baked){
  const r=baked?.report||{},out=[],list=(names,count)=>names.slice(0,4).join(', ')+(count>4?' and '+(count-4)+' more':'');
  if(r.missing_count)out.push({kind:'bad',text:`Not in this building (${r.missing_count}): ${list(r.missing||[],r.missing_count)}. These keep the live light; check their names in 3ds Max.`});
  if(r.changed_count)out.push({kind:'warn',text:`Shape changed since the bake (${r.changed_count}): ${list(r.changed||[],r.changed_count)}. Their baked light may not sit right.`});
  if(r.other_floor_count)out.push({kind:'warn',text:`On another floor (${r.other_floor_count}): ${list(r.other_floor||[],r.other_floor_count)}.`});
  if(r.duplicates?.length)out.push({kind:'warn',text:`Names used twice: ${list(r.duplicates,r.duplicates.length)}. Each takes the nearest object of its name.`});
  const inFile=baked?.floor_in_file;if(inFile?.name&&inFile.name!==baked.name)out.push({kind:'info',text:`Baked in 3ds Max as "${inFile.name}".`});
  // a layered bake (version 2): its units, lamps and movable objects, and what the plugin warned about
  if(r.units?.length){const lost=r.units.filter(u=>!u.unit);out.push({kind:lost.length?'warn':'info',text:`${plural(r.units.length,'unit')}: `+r.units.slice(0,4).map(u=>u.unit?`${u.name} → ${u.unit}`:`${u.name} (no unit here)`).join(', ')+(r.units.length>4?' and '+(r.units.length-4)+' more':'')+(lost.length?'. Units not found keep their bake; only the walk start needs a unit.':'.')});}
  if(r.lamps?.length){const lost=r.lamps.filter(l=>!l.found);out.push({kind:lost.length?'warn':'info',text:`${plural(r.lamps.length,'lamp')} switch their own light: ${list(r.lamps.map(l=>l.name),r.lamps.length)}.`+(lost.length?` Not in this building: ${list(lost.map(l=>l.name),lost.length)} (their light stays as baked).`:'')});}
  if(r.movables)out.push({kind:'info',text:`${plural(r.movables,'movable object')}, ${r.cards||0} with a shadow of ${r.cards===1?'its':'their'} own.`});
  for(const w of (r.warnings||[]).slice(0,3))out.push({kind:'warn',text:'3ds Max: '+w});
  if((r.warnings||[]).length>3)out.push({kind:'warn',text:`and ${r.warnings.length-3} more warnings from 3ds Max.`});
  return out;
}

const CSS=`#bakedErtPanel .be-empty{color:var(--muted);font-size:12.5px;margin:0 0 8px}
#bakedErtPanel .be-building{margin:0 0 12px}#bakedErtPanel .be-building:last-child{margin-bottom:6px}
#bakedErtPanel .be-name{font-weight:600;font-size:12.5px;margin:0 0 6px;color:var(--ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#bakedErtPanel .be-floor{display:grid;grid-template-columns:1fr auto;gap:2px 8px;align-items:center;padding:7px 9px;border:1px solid var(--line);border-radius:var(--r-sm);background:var(--field);margin-bottom:5px}
#bakedErtPanel .be-floor[data-baked]{border-color:rgba(52,211,153,.35)}
#bakedErtPanel .be-floor-name{font-size:12.5px;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#bakedErtPanel .be-state{grid-column:1;font-size:11.5px;color:var(--muted);font-variant-numeric:tabular-nums}
#bakedErtPanel .be-floor[data-baked] .be-state::before{content:"";display:inline-block;width:6px;height:6px;border-radius:50%;background:var(--green);margin-right:6px;vertical-align:1px}
#bakedErtPanel .be-actions{grid-column:2;grid-row:1/3;display:flex;gap:4px}
#bakedErtPanel .be-actions button{font:inherit;font-size:11.5px;padding:4px 9px;border-radius:6px;border:1px solid var(--line);background:var(--panel-2);color:var(--ink);cursor:pointer;white-space:nowrap}
#bakedErtPanel .be-actions button:hover:not(:disabled){border-color:var(--sel-line)}
#bakedErtPanel .be-actions button:focus-visible{outline:2px solid var(--sel-line);outline-offset:1px}
#bakedErtPanel .be-actions button:disabled{opacity:.5;cursor:default}
#bakedErtPanel .be-actions .be-remove{color:var(--muted);padding:4px 7px}
#bakedErtPanel .be-report{grid-column:1/3;font-size:11.5px;line-height:1.4;margin:4px 0 0;padding:0;list-style:none}
#bakedErtPanel .be-report li{margin-top:3px;padding-left:9px;border-left:2px solid var(--line);color:var(--muted)}
#bakedErtPanel .be-report li[data-kind=bad]{border-color:var(--red);color:#fecaca}#bakedErtPanel .be-report li[data-kind=warn]{border-color:var(--amber)}
#bakedErtPanel .be-bright{grid-column:1/3;display:grid;grid-template-columns:auto 1fr 52px;gap:8px;align-items:center;margin-top:6px;font-size:11.5px;color:var(--muted)}
#bakedErtPanel .be-bright input{width:100%;accent-color:var(--blue)}#bakedErtPanel .be-bright output{text-align:right;color:var(--ink);font-variant-numeric:tabular-nums}
#bakedErtPanel .be-bar{grid-column:1/3;height:3px;border-radius:2px;background:var(--line);overflow:hidden;margin-top:5px}#bakedErtPanel .be-bar i{display:block;height:100%;width:0;background:var(--grad)}`;

export function setupBakedErtPanel({host,after=null,world=()=>window.view3dControl?.world?.(),fetcher=fetch}={}){
  if(!host&&!after)return null;
  const panel=document.createElement('section');panel.className='panel';panel.id='bakedErtPanel';
  panel.innerHTML='<div class="panel-h">Baked ERT <small>light baked in 3ds Max</small></div><div class="panel-b"><div class="be-list" aria-live="polite"></div><input type="file" accept=".ert" hidden><div class="note">One .ert file per floor, made with the Road Agent ERT plugin for 3ds Max. It is used only inside the building: with a floor open from above, or walking through a unit. Outside, the building keeps the live sun.</div></div>';
  const style=document.createElement('style');style.textContent=CSS;document.head.append(style);
  if(after)after.after(panel);else host.append(panel);
  const list=panel.querySelector('.be-list'),input=panel.querySelector('input[type=file]');let pending=null,serial=0;
  const buildings=()=>{
    const out=new Map();world()?.traverse(n=>{const info=n.userData?.road_object;if(!info?.object_id||out.has(info.object_id))return;if(info.scene_role!=='building'&&info.kind!=='building')return;
      const floors=(info.properties?.floors||[]).filter(f=>f.kind!=='roof');if(floors.length&&['glb','fbx'].includes(info.format))out.set(info.object_id,{id:info.object_id,name:info.properties?.name||info.name||'Building',floors});});
    return [...out.values()];
  };
  async function render(){
    const token=++serial,found=buildings();
    if(!found.length){list.innerHTML='<p class="be-empty">Open an imported scene with a building that has floors (set in its import window).</p>';return;}
    const rows=await Promise.all(found.map(async b=>{try{const r=await fetcher('/api/objects/'+b.id+'/baked-ert');return r.ok?{...b,floors:(await r.json()).floors}:{...b,error:true};}catch{return {...b,error:true};}}));
    if(token!==serial)return;
    list.replaceChildren(...rows.map(b=>{
      const box=document.createElement('div');box.className='be-building';const name=document.createElement('div');name.className='be-name';name.textContent=b.name;name.title=b.name;box.append(name);
      if(b.error){const p=document.createElement('p');p.className='be-empty';p.textContent='The baked light of this building could not be read.';box.append(p);return box;}
      for(const f of b.floors)box.append(row(b,f));
      return box;
    }));
  }
  function row(b,f){
    const el=document.createElement('div');el.className='be-floor';if(f.baked)el.dataset.baked='';
    el.innerHTML='<span class="be-floor-name"></span><span class="be-state"></span><span class="be-actions"><button type="button" class="be-upload"></button><button type="button" class="be-remove" hidden aria-label="Remove">Remove</button></span>';
    el.querySelector('.be-floor-name').textContent=f.name||('Floor '+f.number);el.querySelector('.be-floor-name').title=f.name||'';
    el.querySelector('.be-state').textContent=bakedSummary(f.baked);
    const up=el.querySelector('.be-upload'),remove=el.querySelector('.be-remove');
    up.textContent=f.baked?'Replace':'Upload .ert';up.title=(f.baked?'Replace the baked light of ':'Upload the .ert file of ')+(f.name||'this floor')+' (from the 3ds Max plugin)';
    remove.hidden=!f.baked;remove.title='Remove the baked light of '+(f.name||'this floor');remove.setAttribute('aria-label',remove.title);
    up.onclick=()=>{pending={b,f,el};input.value='';input.click();};
    remove.onclick=async()=>{remove.disabled=up.disabled=true;try{const r=await fetcher('/api/objects/'+b.id+'/baked-ert/'+f.number+'/delete',{method:'POST'});if(!r.ok)throw new Error((await r.json()).detail||'Could not remove it.');changed(b.id,f.number);await render();}catch(e){report(el,[{kind:'bad',text:e.message}]);remove.disabled=up.disabled=false;}};
    const problems=bakedProblems(f.baked);if(problems.length)report(el,problems);
    if(f.baked)el.append(brightness(b,f));
    return el;
  }
  // the floor's baked light brighter or darker, in stops, when it doesn't match 3ds Max's
  function brightness(b,f){
    const row=document.createElement('label');row.className='be-bright';
    const value=+f.baked.exposure||0,shown=v=>(v>0?'+':'')+v.toFixed(1)+' EV';
    row.innerHTML='<span>Brightness</span><input type="range" min="-3" max="3" step="0.1"><output></output>';
    const input=row.querySelector('input'),out=row.querySelector('output');input.value=value;out.textContent=shown(value);
    input.title='Brighter or darker than 3ds Max rendered it, in stops (double-click: as baked). Shows at once on the open floor; goes out with the HTML export';
    input.setAttribute('aria-label','Brightness of the baked light of '+(f.name||'this floor'));
    let timer=null;
    const send=v=>{clearTimeout(timer);timer=setTimeout(async()=>{try{const r=await fetcher('/api/objects/'+b.id+'/baked-ert/'+f.number+'/brightness',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({exposure:v})});if(!r.ok)throw new Error((await r.json()).detail||'Not saved.');f.baked.exposure=v;}catch(e){out.textContent='Not saved';}},250);};
    const set=v=>{out.textContent=shown(v);window.dispatchEvent(new CustomEvent('rta-baked-ert-brightness',{detail:{object_id:b.id,floor:f.number,exposure:v}}));send(v);};
    input.oninput=()=>set(+input.value);input.ondblclick=()=>{input.value=0;set(0);};
    return row;
  }
  function report(el,items){el.querySelector('.be-report')?.remove();if(!items.length)return;const ul=document.createElement('ul');ul.className='be-report';for(const i of items){const li=document.createElement('li');li.dataset.kind=i.kind;li.textContent=i.text;ul.append(li);}el.append(ul);}
  const changed=(id,number)=>window.dispatchEvent(new CustomEvent('rta-baked-ert-changed',{detail:{object_id:id,floor:number}}));
  input.onchange=()=>{const file=input.files?.[0],job=pending;pending=null;if(!file||!job)return;upload(job,file);};
  function upload({b,f,el},file){
    const state=el.querySelector('.be-state'),buttons=el.querySelectorAll('button');buttons.forEach(x=>x.disabled=true);report(el,[]);
    if(!/\.ert$/i.test(file.name)){report(el,[{kind:'bad',text:'Choose an .ert file (made by the 3ds Max plugin).'}]);buttons.forEach(x=>x.disabled=false);return;}
    const bar=document.createElement('div');bar.className='be-bar';bar.innerHTML='<i></i>';el.append(bar);
    const xhr=new XMLHttpRequest();xhr.open('POST','/api/objects/'+b.id+'/baked-ert/'+f.number);xhr.setRequestHeader('x-file-name',encodeURIComponent(file.name));
    xhr.upload.onprogress=e=>{if(e.lengthComputable){const k=e.loaded/e.total;bar.firstChild.style.width=(k*100).toFixed(1)+'%';state.textContent=k<1?'Uploading '+Math.round(k*100)+' %…':'Checking its objects against the building…';}};
    xhr.onload=async()=>{bar.remove();let body={};try{body=JSON.parse(xhr.responseText);}catch{}
      if(xhr.status!==200){state.textContent=bakedSummary(f.baked);report(el,[{kind:'bad',text:body.detail||'The file could not be uploaded.'}]);buttons.forEach(x=>x.disabled=false);return;}
      changed(b.id,f.number);await render();};
    xhr.onerror=()=>{bar.remove();state.textContent=bakedSummary(f.baked);report(el,[{kind:'bad',text:'The upload stopped. Check the connection to Road Agent and try again.'}]);buttons.forEach(x=>x.disabled=false);};
    state.textContent='Uploading…';xhr.send(file);
  }
  window.addEventListener('rta-scene-shown',()=>render());
  window.addEventListener('imported-scene-open',()=>render());
  render();
  return {render,element:panel};
}
