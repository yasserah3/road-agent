import test from 'node:test';import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
const {assetsFolderName,isDatasmith,resolveAssetsFileList,packDatasmith,describeSize}=await import('../road_texture/ui/datasmith-package.js');

const fileAt=(path,text)=>{const f=new File([text],path.split('/').pop());Object.defineProperty(f,'webkitRelativePath',{value:path});return f;};

test('the assets folder is named after the scene file',()=>{
 assert.equal(assetsFolderName('building.udatasmith'),'building_Assets');assert.equal(assetsFolderName('My City.UDATASMITH'),'My City_Assets');
 assert.equal(isDatasmith('a.udatasmith'),true);assert.equal(isDatasmith('a.zip'),false);
});

test('a chosen folder is taken as the assets folder itself, or the folder holding it; another folder is refused',()=>{
 const own=resolveAssetsFileList([fileAt('building_Assets/Wall.udsmesh','m'),fileAt('building_Assets/Textures/brick.png','p')],'building.udatasmith');
 assert.equal(own.name,'building_Assets');assert.deepEqual(own.files.map(f=>f.path),['Wall.udsmesh','Textures/brick.png']);
 const parent=resolveAssetsFileList([fileAt('Exports/building.udatasmith','s'),fileAt('Exports/building_Assets/Wall.udsmesh','m'),fileAt('Exports/Other/x.png','x')],'building.udatasmith');
 assert.deepEqual(parent.files.map(f=>f.path),['Wall.udsmesh']);
 assert.throws(()=>resolveAssetsFileList([fileAt('Other/x.png','x')],'building.udatasmith'),/“Other” is not building_Assets/);
});

test('the package holds the scene at the top and its assets under <name>_Assets, names in UTF-8',async()=>{
 const scene=new File(['<DatasmithUnrealScene/>'],'مبنى.udatasmith');
 const zip=await packDatasmith(scene,[{path:'Wall.udsmesh',file:new File(['m'],'Wall.udsmesh')},{path:'Textures/طوب.png',file:new File(['p'],'طوب.png')}]);
 assert.equal(zip.name,'مبنى.zip');
 const bytes=new Uint8Array(await zip.arrayBuffer()),dv=new DataView(bytes.buffer),names=[];
 for(let i=0;i+46<bytes.length;i++)if(dv.getUint32(i,true)===0x02014b50){assert.equal(dv.getUint16(i+8,true)&0x800,0x800,'UTF-8 flag');const n=dv.getUint16(i+28,true);names.push(new TextDecoder().decode(bytes.subarray(i+46,i+46+n)));}
 assert.deepEqual(names,['مبنى.udatasmith','مبنى_Assets/Wall.udsmesh','مبنى_Assets/Textures/طوب.png']);
 if(process.env.RTA_DATASMITH_ZIP_OUT)await writeFile(process.env.RTA_DATASMITH_ZIP_OUT,bytes);
});

test('sizes read as people do',()=>{assert.equal(describeSize(500),'1 KB');assert.equal(describeSize(380*1048576),'380 MB');assert.equal(describeSize(3.5*1073741824),'3.5 GB');});
