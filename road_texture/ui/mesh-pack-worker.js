import {packGeometry} from './mesh-pack.js';

self.onmessage=async({data})=>{
  try{const packed=await packGeometry(data.geometry,data.worldScale,data.options);self.postMessage({id:data.id,packed});}
  catch(error){self.postMessage({id:data.id,error:error.message});}
};
