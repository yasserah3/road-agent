// Export selection and HDR packing, independent of the live editor's sky state.
export function selectedExportSkies(entries, selected) {
  const ids = new Set(selected);
  return entries.filter(entry => ids.has(entry.id));
}

export function captureWebSky(THREE, renderer, h, entry) {
  const encode = (pixels, width, height) => {
    const bytes = new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength); let binary = '';
    for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return {width, height, array: pixels.constructor.name, type: THREE.HalfFloatType, pixels: btoa(binary)};
  };
  const pixels = new Uint16Array(h.bg.width * h.bg.height * 4);
  renderer.readRenderTargetPixels(h.bg, 0, 0, h.bg.width, h.bg.height, pixels);
  const image = h.env.image, width = Math.min(512, image.width), height = Math.round(image.height * width / image.width);
  const env = new Uint16Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const from = (Math.min(image.height-1, Math.floor((y+0.5)*image.height/height))*image.width + Math.min(image.width-1, Math.floor((x+0.5)*image.width/width))) * 4;
    env.set(image.data.subarray(from, from+4), (y*width+x)*4);
  }
  const canvas = document.createElement('canvas'); canvas.width = 160; canvas.height = 80;
  const context = canvas.getContext('2d'), thumb = context.createImageData(160,80);
  for (let y=0;y<80;y++) for(let x=0;x<160;x++) {
    const from = (Math.floor((79-y)*h.bg.height/80)*h.bg.width + Math.floor(x*h.bg.width/160))*4, to=(y*160+x)*4;
    for(let c=0;c<3;c++) {const v=Math.max(0,THREE.DataUtils.fromHalfFloat(pixels[from+c])*h.scale);thumb.data[to+c]=Math.round(255*Math.pow(v/(1+v),1/2.2));}
    thumb.data[to+3]=255;
  }
  context.putImageData(thumb,0,0);
  return {id:entry.id,name:entry.name,kind:h.kind,background:encode(pixels,h.bg.width,h.bg.height),environment:encode(env,width,height),
    thumb:canvas.toDataURL('image/jpeg',0.8),sun:h.sun,scale:h.scale,level:h.level,horizon:h.horizon,
    attribution:{title:entry.title || entry.name,authors:entry.authors || [],source:entry.source || '',licence:entry.licence || ''}};
}
