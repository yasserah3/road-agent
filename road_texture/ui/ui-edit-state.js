const keys=['css','style','anchor','text','image','hidden','created','style_source','slider','action','motion','replace_motion','enter'];
function normalized(value={}){
 const result={};
 for(const key of keys){let v=value[key];if((key==='motion'||key==='enter')&&v==='none')v=undefined;if(key==='replace_motion'&&!v)v=undefined;if(key==='style'&&v==='original')v=undefined;if(key==='anchor'&&!v)v=undefined;if(['hidden','created'].includes(key)&&!v)v=undefined;if(key==='css'&&v&&!Object.keys(v).length)v=undefined;if(v!==undefined)result[key]=v;}
 return result;
}
function stable(value){if(!value||typeof value!=='object')return JSON.stringify(value);return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+stable(value[k])).join(',')+'}';}
export function changedUIIds(current,saved){return new Set([...new Set([...Object.keys(current),...Object.keys(saved)])].filter(id=>stable(normalized(current[id]))!==stable(normalized(saved[id]))));}
