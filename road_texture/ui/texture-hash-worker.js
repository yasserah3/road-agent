// Fingerprint of a picture's pixels, read back exactly as the graphics card receives them
// (no premultiplying, no colour conversion), so two pictures with the same fingerprint draw the same.
// Used by batch-draw.js to treat duplicate texture images (the same picture loaded twice) as one.
let gl = null;
self.onmessage = e => {
  const { id, bmp } = e.data;
  let hash = null;
  try {
    const w = bmp.width, h = bmp.height;
    gl ||= new OffscreenCanvas(1, 1).getContext('webgl2');
    if (gl && w > 0 && h > 0 && w <= gl.getParameter(gl.MAX_TEXTURE_SIZE) && h <= gl.getParameter(gl.MAX_TEXTURE_SIZE)) {
      const tex = gl.createTexture(), fb = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) {
        const px = new Uint8Array(w * h * 4);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
        if (!gl.getError()) {
          const u = new Uint32Array(px.buffer);
          let a = 0x811c9dc5, b = 0x9747b28c;
          for (let i = 0; i < u.length; i++) { const v = u[i]; a = Math.imul(a ^ v, 16777619); b = Math.imul(b ^ v, 0x5bd1e995); b ^= b >>> 13; }
          hash = w + 'x' + h + ':' + (a >>> 0).toString(36) + '.' + (b >>> 0).toString(36);
        }
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.deleteFramebuffer(fb); gl.deleteTexture(tex);
    }
  } catch { hash = null; }
  try { bmp.close(); } catch {}
  self.postMessage({ id, hash });
};
