// Classic worker: expensive image decoding/encoding never runs on the UI thread.
importScripts('./vendor/basis/basis_encoder.js');
const ready=BASIS({locateFile:name=>new URL('./vendor/basis/'+name,self.location.href).href,print:()=>{},printErr:()=>{}}).then(module=>{module.initializeBasis();return module;});
self.onmessage=async({data})=>{const {id,url,mode='etc1s',maxSize=2048,flipY=false,normal=false}=data,srgb=data.srgb??mode==='etc1s',rdo=Math.max(0,Number(data.rdo)||0);let encoder,bitmap;
 try{
  const start=performance.now();bitmap=data.bitmap;
  if(!bitmap){const blob=await(await fetch(url)).blob();
  const header=new Uint8Array(await blob.slice(0,32).arrayBuffer());let resize={};
  if(header.length>=24&&header[0]===137&&header[1]===80&&header[2]===78&&header[3]===71){const view=new DataView(header.buffer),w=view.getUint32(16),h=view.getUint32(20),factor=Math.min(1,maxSize/Math.max(w,h));resize={resizeWidth:Math.max(4,Math.ceil(w*factor/4)*4),resizeHeight:Math.max(4,Math.ceil(h*factor/4)*4),resizeQuality:'high'};}
  bitmap=await createImageBitmap(blob,{...resize,premultiplyAlpha:'none',colorSpaceConversion:'none'});
  }
  const factor=Math.min(1,maxSize/Math.max(bitmap.width,bitmap.height));
  // Basis requires block-aligned dimensions. Never crop: resize the complete image.
  const width=Math.max(4,Math.ceil(bitmap.width*factor/4)*4),height=Math.max(4,Math.ceil(bitmap.height*factor/4)*4);
  const canvas=new OffscreenCanvas(width,height),context=canvas.getContext('2d',{willReadFrequently:true});if(flipY){context.translate(0,height);context.scale(1,-1);}context.drawImage(bitmap,0,0,width,height);bitmap.close();bitmap=null;
  const pixels=context.getImageData(0,0,width,height).data,module=await ready;
  encoder=new module.BasisEncoder();encoder.setCreateKTX2File(true);encoder.setKTX2UASTCSupercompression(true);encoder.setKTX2SRGBTransferFunc(srgb);
  encoder.setFormatMode(mode==='uastc'?module.basis_tex_format.cUASTC4x4.value:module.basis_tex_format.cETC1S.value);
  // colour (sRGB) images: perceptual error and sRGB mipmaps; ETC1S at full quality with a
  // thorough search (its blocks hold few colours, so the fastest setting bands smooth surfaces)
  encoder.setPerceptual(srgb);encoder.setMipSRGB(srgb);encoder.setQualityLevel(mode==='etc1s'?255:128);encoder.setCompressionLevel(mode==='etc1s'?2:0);encoder.setPackUASTCFlags(0);encoder.setRDOUASTC(mode==='uastc'&&rdo>0);if(mode==='uastc'&&rdo>0)encoder.setRDOUASTCQualityScalar(rdo);encoder.setMipGen(data.mips!==false);encoder.setDebug(false);encoder.setComputeStats(false);
  if(normal)encoder.setNormalMap();
  encoder.setSliceSourceImage(0,new Uint8Array(pixels.buffer),width,height,module.ldr_image_type.cRGBA32.value);
  const output=new Uint8Array(width*height*4+65536),size=encoder.encode(output);if(!size)throw new Error('Basis could not encode the image.');const bytes=output.slice(0,size);
  postMessage({id,bytes,width,height,mode,elapsed:performance.now()-start},[bytes.buffer]);
 }catch(error){postMessage({id,error:error.message});}finally{encoder?.delete();bitmap?.close();}
};
