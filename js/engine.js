/* Luxamiga engine — Amiga indexed-colour pixel art model (Deluxe Paint / PyDPainter)
 * Frames: w*h Uint8Array of palette indices (1..8 bitplanes = 2..256 colours).
 * Anim: up to 48 frames; undo: 256 levels; drawing modes; symmetry; gradient fills.
 */
(function () {
'use strict';

const D = window.LA_DATA;
const MAX_FRAMES = 48, UNDO_DEPTH = 256;
const MODE_EXTRA_HALFBRIGHT = 0x0080, MODE_HAM = 0x0800;
const MONITOR_ID_MASK = 0x00071000, NTSC_MONITOR_ID = 0x00011000;

/* ---- IFF byterun (PackBits-style Amiga compression) ---- */
function byterunDecode(src, expected) {
  const out = new Uint8Array(expected);
  let bi = 0, bo = 0;
  while (bi < src.length && bo < expected) {
    const raw = src[bi++];
    const n = raw > 127 ? raw - 256 : raw;
    if (n >= 0) {
      const len = n + 1;
      for (let i = 0; i < len && bo < expected && bi < src.length; i++) out[bo++] = src[bi++];
    } else if (n > -128) {
      const len = -n + 1;
      const v = src[bi++];
      for (let i = 0; i < len && bo < expected; i++) out[bo++] = v;
    }
    /* -128 = NOP */
  }
  return out;
}
function byterunEncode(ia) {
  const n = ia.length;
  if (!n) return new Uint8Array(0);
  /* Compute run lengths of identical bytes (same as PyDPainter's byterun_encode) */
  const z = [];
  const vals = [];
  for (let i = 0; i < n;) {
    let j = i + 1;
    while (j < n && ia[j] === ia[i]) j++;
    z.push(j - i); vals.push(ia[i]); i = j;
  }
  z.push(0);
  const out = [];
  let j = 0;
  while (j < z.length) {
    if (z[j] >= 128) {
      out.push(129, vals[j]);
      z[j] -= 128;
    } else if (z[j] > 2) {
      out.push(257 - z[j], vals[j]);
      j++;
    } else if (z[j] === 1 || z[j] === 2) {
      let copyCount = 0;
      const copyBytes = [];
      while (j < z.length && (z[j] === 1 || z[j] === 2) && copyCount + z[j] <= 127) {
        copyCount += z[j];
        copyBytes.push(vals[j]);
        if (z[j] === 2) copyBytes.push(vals[j]);
        j++;
      }
      out.push(copyCount - 1, ...copyBytes);
    } else {
      j++;
    }
  }
  return new Uint8Array(out);
}

function w2b(w) { return (w + 15) & ~15; }
function maskSafe(w) { return w + (w & 1); }

/* Chunky <-> planar (Amiga bitplane order: MSB of plane 0 first) */
function c2p(idx, w, h, nPlanes) {
  const rowBytes = w2b(w) / 8;
  const planes = new Uint8Array(h * nPlanes * rowBytes);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w2b(w); x++) {
      const v = x < w ? idx[y * w + x] : 0;
      for (let p = 0; p < nPlanes; p++) {
        const bit = (v >> p) & 1;
        planes[y * nPlanes * rowBytes + p * rowBytes + (x >> 3)] |= bit << (7 - (x & 7));
      }
    }
  }
  return planes;
}
function p2c(planes, w, h, nPlanes) {
  const rowBytes = w2b(w) / 8;
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let v = 0;
      for (let p = 0; p < nPlanes; p++)
        v |= ((planes[y * nPlanes * rowBytes + p * rowBytes + (x >> 3)] >> (7 - (x & 7))) & 1) << p;
      out[y * w + x] = v;
    }
  }
  return out;
}

/* ---- IFF chunks ---- */
function parseIFF(buf, allowAnim) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const u32 = o => dv.getUint32(o, false);
  if (u32(0) !== 0x464f524d) throw new Error('Not an IFF FORM');
  const formType = String.fromCharCode(buf[8], buf[9], buf[10], buf[11]);
  if (formType === 'ANIM' && allowAnim !== false) {
    /* ANIM contains embedded FORM ILBM frames; subsequent frames may use DLTA deltas */
    const frames = [];
    let p = 12;
    while (p + 8 <= buf.length) {
      if (u32(p) !== 0x464f524d) { const s = u32(p + 4); p += 8 + s + (s & 1); continue; }
      const sz = u32(p + 4);
      if (String.fromCharCode(buf[p+8],buf[p+9],buf[p+10],buf[p+11]) === 'ILBM')
        frames.push(loadIFF(buf.subarray(p, p + 8 + sz)));
      p += 8 + sz + (sz & 1);
    }
    if (!frames.length) throw new Error('ANIM has no ILBM frames');
    /* Decode DLTA chunks into full frames where present */
    const out = [frames[0]];
    for (let i = 1; i < frames.length; i++) {
      const f = frames[i];
      if (!f.dlta) { out.push(f); continue; }
      const prev = out[out.length - 1];
      const planes = c2p(prev.pix, prev.w, prev.h, prev.nPlanes);
      const rb = w2b(prev.w) / 8, rowLen = rb * prev.nPlanes;
      const d = f.dlta, nd = new DataView(d.buffer, d.byteOffset, d.byteLength);
      let pos = 0;
      while (pos + 2 <= d.length) {
        const count = nd.getUint16(pos, false); pos += 2;
        for (let k = 0; k < count; k++) {
          if (pos + 4 > d.length) break;
          const op = d[pos++], plane = d[pos++], off = nd.getUint16(pos, false); pos += 2;
          const start = off * rowLen + plane * rb;
          if (op === 0) break;
          else if (op === 1) { /* XOR packed */ }
          else if (op === 2) { /* clear then XOR packed */ planes.fill(0, start, start + rb); }
          else if (op === 3) { /* copy unpacked */ }
          if (op >= 1 && op <= 2) {
            const enc = [];
            while (pos < d.length) {
              const b = d[pos++];
              enc.push(b);
              const n = b > 127 ? b - 256 : b;
              if (n >= 0) { for (let j = 0; j <= n; j++) { if (pos >= d.length) break; enc.push(d[pos++]); } }
              else if (n > -128) { enc.push(d[pos++]); }
              else continue;
              if (enc.length >= rb + 2) break;
            }
            const dec = byterunDecode(new Uint8Array(enc), rb);
            for (let x = 0; x < rb; x++) planes[start + x] ^= dec[x];
          } else if (op === 3) {
            for (let x = 0; x < rb && pos < d.length; x++) planes[start + x] = d[pos++];
          }
        }
      }
      out.push({ w: prev.w, h: prev.h, pix: p2c(planes, prev.w, prev.h, prev.nPlanes),
                 pal: frames[0].pal, nPlanes: prev.nPlanes, camg: frames[0].camg });
    }
    return { ...out[0], frames: out };
  }
  const chunks = [];
  let pos = 12, end = Math.min(buf.length, 8 + u32(4));
  while (pos + 8 <= end) {
    const id = String.fromCharCode(buf[pos], buf[pos+1], buf[pos+2], buf[pos+3]);
    const size = u32(pos + 4);
    const data = buf.subarray(pos + 8, Math.min(end, pos + 8 + size));
    chunks.push({ id, data });
    pos += 8 + size + (size & 1);
  }
  return { formType, chunks };
}
function chunk(id, data) {
  const out = new Uint8Array(8 + data.length + (data.length & 1));
  out.set([id.charCodeAt(0), id.charCodeAt(1), id.charCodeAt(2), id.charCodeAt(3)], 0);
  new DataView(out.buffer).setUint32(4, data.length, false);
  out.set(data, 8);
  return out;
}
function assembleFORM(formType, chunks) {
  let bodyLen = 4;
  for (const c of chunks) bodyLen += c.length;
  const out = new Uint8Array(8 + bodyLen);
  out.set([0x46,0x4f,0x52,0x4d], 0);
  new DataView(out.buffer).setUint32(4, bodyLen, false);
  out.set([...formType].map(ch => ch.charCodeAt(0)), 8);
  let pos = 12;
  for (const c of chunks) { out.set(c, pos); pos += c.length; }
  return out;
}
function bytesConcat(arrs) {
  let n = 0; for (const a of arrs) n += a.length;
  const out = new Uint8Array(n); let p = 0;
  for (const a of arrs) { out.set(a, p); p += a.length; }
  return out;
}

/* ---- ILBM / PBM load ---- */
function loadIFF(buf) {
  const parsed = parseIFF(buf);
  if (parsed.frames) return parsed;
  const { formType, chunks } = parsed;
  let w = 320, h = 200, nPlanes = 5, compression = 1, transparentColor = -1;
  let xAspect = 10, yAspect = 11, pageW = 320, pageH = 200;
  let cmap = null, camg = NTSC_MONITOR_ID, body = null, deltaData = null;
  const crngs = [];
  for (const c of chunks) {
    const dv = new DataView(c.data.buffer, c.data.byteOffset, c.data.byteLength);
    if (c.id === 'BMHD' && c.data.length >= 20) {
      w = dv.getUint16(0, false); h = dv.getUint16(2, false);
      nPlanes = c.data[8]; compression = c.data[10];
      transparentColor = dv.getUint16(12, false);
      xAspect = c.data[14]; yAspect = c.data[15];
      pageW = dv.getInt16(16, false); pageH = dv.getInt16(18, false);
    } else if (c.id === 'CMAP') {
      cmap = [];
      for (let i = 0; i + 2 < c.data.length; i += 3)
        cmap.push([c.data[i], c.data[i+1], c.data[i+2]]);
    } else if (c.id === 'CAMG' && c.data.length >= 4) {
      camg = dv.getUint32(0, false);
    } else if (c.id === 'BODY') {
      body = c.data;
    } else if (c.id === 'DLTA') {
      deltaData = c.data;
    } else if (c.id === 'CRNG' && c.data.length >= 8) {
      crngs.push({ rate: dv.getUint16(2, false), flags: c.data[6],
                   low: c.data[7], high: c.data[6] });
    }
  }
  if (!body && !deltaData) throw new Error('IFF missing BODY');
  nPlanes = Math.max(1, Math.min(8, nPlanes));
  const nColors = 1 << nPlanes;
  let pal = cmap ? cmap.slice(0, nColors) : D.AMIGA32.slice(0, nColors);
  while (pal.length < nColors) pal.push([0, 0, 0]);
  if (camg & MODE_EXTRA_HALFBRIGHT && nPlanes === 6) {
    for (let i = 0; i < 32; i++) pal[i + 32] = [pal[i][0] >> 1, pal[i][1] >> 1, pal[i][2] >> 1];
  }
  const isPBM = formType === 'PBM ';
  let pix;
  if (deltaData && !body) {
    pix = new Uint8Array(w * h);
  } else if (isPBM) {
    const raw = compression ? byterunDecode(body, maskSafe(w) * h) : body;
    pix = new Uint8Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) pix[y * w + x] = raw[y * maskSafe(w) + x] & (nColors - 1);
  } else {
    const rowBytes = w2b(w) / 8;
    const need = rowBytes * h * nPlanes;
    const raw = compression ? byterunDecode(body, need) : body;
    pix = p2c(raw.length >= need ? raw.subarray(0, need) : raw, w, h, nPlanes);
  }
  /* Normalize monitor ID (Amiga IFFs often omit it) */
  if ((camg & MONITOR_ID_MASK) === 0) camg |= NTSC_MONITOR_ID;
  const aspect = xAspect && yAspect ? (yAspect / xAspect) * 0.909090909090909 : 0.909090909090909;

  /* HAM (Hold And Modify): 6 bitplanes, top 2 bits = operation,
   * bottom 4 bits = new channel value (or palette index for op 0). */
  let hamPal = pal;
  if (!isPBM && nPlanes === 6 && (camg & MODE_HAM)) {
    const out = new Uint8Array(w * h);
    const hamPal8 = [];
    for (let i = 0; i < 64; i++) {
      const c = pal[i] || [0, 0, 0];
      const q = v => Math.min(255, v * 17);
      hamPal8.push(i < 16 ? c : [q((i >> 4) & 15), q((i >> 2) & 3), q(i & 3)]);
    }
    const pal256 = D.AMIGA256;
    let r = 0, g = 0, b = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const v = pix[y * w + x], op = v >> 4, n = v & 15;
        if (op === 0) { const c = hamPal8[n]; r = c[0]; g = c[1]; b = c[2]; }
        else if (op === 1) b = n * 17;
        else if (op === 2) g = n * 17;
        else r = n * 17;
        out[y * w + x] = nearestColor(pal256, r, g, b);
      }
    }
    pix = out; hamPal = pal256; camg &= ~MODE_HAM; nPlanes = 8;
  }
  return { w, h, pix, pal: hamPal, camg, nPlanes, transparentColor, aspect, crngs, dlta: deltaData };
}

/* ---- ILBM save ---- */
function saveIFF(w, h, pix, pal, nPlanes, camg, bgcolor, crngs) {
  nPlanes = Math.max(1, Math.min(8, nPlanes || Math.max(1, Math.round(Math.log2(pal.length)))));
  const nColors = 1 << nPlanes;
  const bmhd = new Uint8Array(20);
  const dv = new DataView(bmhd.buffer);
  dv.setUint16(0, w, false); dv.setUint16(2, h, false);
  dv.setInt16(4, 0, false); dv.setInt16(6, 0, false);
  bmhd[8] = nPlanes; bmhd[9] = 0; bmhd[10] = 1; bmhd[11] = 0;
  dv.setUint16(12, Math.max(0, bgcolor | 0), false);
  bmhd[14] = 10; bmhd[15] = 11;
  dv.setInt16(16, w, false); dv.setInt16(18, h, false);
  const cmap = new Uint8Array(nColors * 3);
  for (let i = 0; i < nColors; i++) {
    const c = pal[i] || [0, 0, 0];
    cmap[i*3] = c[0] & 255; cmap[i*3+1] = c[1] & 255; cmap[i*3+2] = c[2] & 255;
  }
  const camgBuf = new Uint8Array(4);
  new DataView(camgBuf.buffer).setUint32(0, camg >>> 0, false);
  const parts = [chunk('BMHD', bmhd), chunk('CMAP', cmap), chunk('CAMG', camgBuf)];
  for (const cr of (crngs || [])) {
    const b = new Uint8Array(8);
    b[2] = cr.rate >> 8; b[3] = cr.rate & 255;
    b[6] = cr.flags; b[7] = cr.high;
    parts.push(chunk('CRNG', b));
  }
  const planes = c2p(pix, w, h, nPlanes);
  const rowBytes = w2b(w) / 8;
  const rawRows = [];
  for (let y = 0; y < h; y++)
    for (let p = 0; p < nPlanes; p++)
      rawRows.push(planes.subarray(y * nPlanes * rowBytes + p * rowBytes,
                                   (y * nPlanes + p + 1) * rowBytes));
  parts.push(chunk('BODY', byterunEncode(bytesConcat(rawRows))));
  return assembleFORM('ILBM', parts);
}

/* ---- ANIM5 IFF (one ILBM per frame, plus ANIM header chunks) ---- */
function saveANIM(frames, w, h, pal, nPlanes, camg, delayCs) {
  const parts = [];
  const ahdr = new Uint8Array(12);
  const dv = new DataView(ahdr.buffer);
  dv.setUint16(0, 0x0005, false);            /* ANIM5 */
  dv.setUint16(2, frames.length, false);     /* frames */
  dv.setUint32(4, 0, false);                 /* flags */
  dv.setUint16(8, 0, false);                 /* framesPerSec (unused) */
  dv.setUint16(10, 0, false);
  parts.push(chunk('ANHD', ahdr));
  /* First frame is a full ILBM inside FORM ANIM */
  for (let f = 0; f < frames.length; f++) {
    const ilbm = saveIFF(w, h, frames[f], pal, nPlanes, camg, 0, null);
    parts.push(chunk('FORM', ilbm));
  }
  return assembleFORM('ANIM', parts);
}

/* ---- GIF89a encoder with correct 2^(N+1) colour table size ---- */
function lzwEncode(indices, minCodeSize) {
  const clear = 1 << minCodeSize, eoi = clear + 1;
  let codeSize = minCodeSize + 1, next = eoi + 1;
  let dict = new Map();
  const out = [], sub = [];
  let bitBuf = 0, bitCnt = 0;
  function emit(code) {
    bitBuf |= code << bitCnt; bitCnt += codeSize;
    while (bitCnt >= 8) { sub.push(bitBuf & 255); bitBuf >>= 8; bitCnt -= 8; }
  }
  function flushSub() {
    while (sub.length) {
      const n = Math.min(255, sub.length);
      out.push(n, ...sub.splice(0, n));
    }
  }
  emit(clear);
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = (prefix << 8) | k;
    if (dict.has(key)) { prefix = dict.get(key); }
    else {
      emit(prefix);
      if (next < 4096) {
        dict.set(key, next++);
        if (next > (1 << codeSize) && codeSize < 12) codeSize++;
      } else {
        emit(clear);
        dict = new Map();
        next = eoi + 1;
        codeSize = minCodeSize + 1;
      }
      prefix = k;
    }
  }
  emit(prefix);
  emit(eoi);
  flushSub();
  out.push(0);
  return new Uint8Array(out);
}
function gifSizeBits(n) { let b = 0; while ((1 << b) < n) b++; return Math.max(1, b); }
function saveGIF(frames, w, h, pal, delayCs, loop) {
  const nColors = Math.min(256, Math.max(2, pal.length));
  const sizeBits = gifSizeBits(nColors);
  const tableSize = 1 << sizeBits;
  const out = [];
  const push = a => { for (let i = 0; i < a.length; i++) out.push(a[i]); };
  push([0x47,0x49,0x46,0x38,0x39,0x61]); /* GIF89a */
  push([w & 255, w >> 8, h & 255, h >> 8, 0x80 | 0x70 | (sizeBits - 1), 0, 0]);
  for (let i = 0; i < tableSize; i++) {
    const c = pal[i] || [0, 0, 0];
    push([c[0] & 255, c[1] & 255, c[2] & 255]);
  }
  if (loop) push([0x21,0xff,0x0b, ...[...'NETSCAPE2.0'].map(c => c.charCodeAt(0)), 0x03, 0x01, 0x00, 0x00, 0x00]);
  const minCodeSize = Math.max(2, sizeBits);
  for (const pix of frames) {
    push([0x21,0xf9,0x04,0x04, delayCs & 255, (delayCs >> 8) & 255, 0x00, 0x00]);
    push([0x2c, 0,0, 0,0, w & 255, w >> 8, h & 255, h >> 8, 0x00]);
    push([minCodeSize]);
    const idx = new Uint8Array(pix.length);
    for (let i = 0; i < pix.length; i++) idx[i] = Math.min(nColors - 1, pix[i]);
    push(lzwEncode(idx, minCodeSize));
  }
  push([0x3b]);
  return new Uint8Array(out);
}

/* ---- Colour helpers ---- */
function nearestColor(pal, r, g, b) {
  let best = 0, bd = 1 << 30;
  for (let i = 0; i < pal.length; i++) {
    const dr = pal[i][0] - r, dg = pal[i][1] - g, db = pal[i][2] - b;
    const d = dr*dr + dg*dg + db*db;
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}
function quantizeImage(img, pal, w, h) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const c = cv.getContext('2d');
  c.drawImage(img, 0, 0, w, h);
  const data = c.getImageData(0, 0, w, h).data;
  const out = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) out[i] = nearestColor(pal, data[i*4], data[i*4+1], data[i*4+2]);
  return out;
}
function renderRGBA(pix, w, h, pal) {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const c = pal[pix[i]] || [0, 0, 0];
    out[i*4] = c[0]; out[i*4+1] = c[1]; out[i*4+2] = c[2]; out[i*4+3] = 255;
  }
  return out;
}
function rgbaToPNGBlob(rgba, w, h) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  cv.getContext('2d').putImageData(new ImageData(rgba, w, h), 0, 0);
  return new Promise((res, rej) => cv.toBlob(b => b ? res(b) : rej(new Error('PNG encode failed')), 'image/png'));
}

/* ---- Frame / undo snapshot ---- */
function cloneFrame(f) { return { w: f.w, h: f.h, pix: new Uint8Array(f.pix) }; }
function framesEqual(a, b) {
  if (a.w !== b.w || a.h !== b.h || a.pix.length !== b.pix.length) return false;
  for (let i = 0; i < a.pix.length; i++) if (a.pix[i] !== b.pix[i]) return false;
  return true;
}

class Engine {
  constructor() {
    this.w = 320; this.h = 200;
    this.pal = D.PALETTES[0].rgb.slice();
    this.nPlanes = 5;
    this.camg = D.SCREEN_MODES[0].camg;
    this.frames = [this.newFrame()];
    this.frame = 0;
    this.fg = 2; this.bk = 0;
    this.tool = 'draw';
    this.brush = null;          /* {w,h,bits} custom brush, else built-in */
    this.brushIdx = 0;          /* built-in brush index */
    this.brushSize = 1;
    this.sizeBrush = false;   /* true when Size slider drives a generated brush */
    this.pattern = 0;           /* fill pattern index */
    this.fillType = 'solid';    /* solid | pattern | gradient-circular | gradient-linear | gradient-vertical */
    this.filled = false;        /* fill interiors of rect/circle/ellipse/polygon */
    this.fillStart = 1; this.fillEnd = 0;
    this.drawMode = 'color';    /* color | matte | repl | blend | smooth */
    this.symmetry = 'none';     /* none | mirrorX | mirrorY | tile | quad */
    this.gridOn = false; this.gridW = 16; this.gridH = 16;
    this.onion = false;
    this.aspect = false;        /* authentic Amiga pixel aspect */
    this.delayCs = 10;
    this.undoStack = []; this.redoStack = [];
    this.before = null; this.beforeFrame = 0;
  }
  newFrame() { return { w: this.w, h: this.h, pix: new Uint8Array(this.w * this.h) }; }
  get current() { return this.frames[this.frame]; }
  setPalette(pal, nPlanes) {
    this.pal = pal.slice();
    if (nPlanes) this.nPlanes = nPlanes;
    else this.nPlanes = Math.max(1, Math.min(8, Math.round(Math.log2(this.pal.length))));
    const max = (1 << this.nPlanes) - 1;
    this.fg = Math.min(this.fg, max); this.bk = Math.min(this.bk, max);
  }
  setScreenMode(mode, resize) {
    this.camg = mode.camg;
    if (resize) {
      this.resize(mode.w, mode.h);
    }
  }
  resize(nw, nh) {
    /* Scale existing frames to new dimensions (nearest neighbour) */
    for (const f of this.frames) {
      const pix = new Uint8Array(nw * nh);
      for (let y = 0; y < nh; y++) {
        const sy = Math.min(f.h - 1, Math.floor(y * f.h / nh));
        for (let x = 0; x < nw; x++) {
          const sx = Math.min(f.w - 1, Math.floor(x * f.w / nw));
          pix[y * nw + x] = f.pix[sy * f.w + sx];
        }
      }
      f.w = nw; f.h = nh; f.pix = pix;
    }
    this.w = nw; this.h = nh;
    this.undoStack.length = 0; this.redoStack.length = 0;
  }
  begin() { this.before = cloneFrame(this.current); this.beforeFrame = this.frame; }
  commit() {
    if (!this.before) return false;
    const before = this.before, fi = this.beforeFrame;
    this.before = null;
    const cur = this.frames[fi];
    if (framesEqual(cur, before)) return false;
    this.undoStack.push({ frame: fi, before, after: cloneFrame(cur) });
    if (this.undoStack.length > UNDO_DEPTH) this.undoStack.shift();
    this.redoStack.length = 0;
    return true;
  }
  undo() {
    const e = this.undoStack.pop(); if (!e) return false;
    this.frames[e.frame] = cloneFrame(e.before);
    this.frame = e.frame; this.redoStack.push(e); return true;
  }
  redo() {
    const e = this.redoStack.pop(); if (!e) return false;
    this.frames[e.frame] = cloneFrame(e.after);
    this.frame = e.frame; this.undoStack.push(e); return true;
  }
  addFrame(afterCurrent) {
    if (this.frames.length >= MAX_FRAMES) return false;
    const f = this.newFrame();
    this.frames.splice(afterCurrent ? this.frame + 1 : this.frame, 0, f);
    if (!afterCurrent) this.frame = Math.min(this.frame + 1, this.frames.length - 1);
    else this.frame++;
    this.undoStack.length = 0; this.redoStack.length = 0;
    return true;
  }
  deleteFrame() {
    if (this.frames.length <= 1) return false;
    this.frames.splice(this.frame, 1);
    this.frame = Math.min(this.frame, this.frames.length - 1);
    this.undoStack.length = 0; this.redoStack.length = 0;
    return true;
  }
  clearFrame(color) {
    this.begin();
    this.current.pix.fill(color === undefined ? this.bk : color);
    this.commit();
  }
  /* ---- Drawing ---- */
  fillColor(x, y, col, sx, sy) {
    if (this.fillType === 'pattern') {
      const pat = D.PATTERNS[this.pattern] || D.PATTERNS[0];
      const on = (pat[y % 8] >> (7 - (x % 8))) & 1;
      const c0 = col === this.bk ? this.fg : this.bk;
      return on ? col : c0;
    }
    if (this.fillType.startsWith('gradient')) {
      const maxC = (1 << this.nPlanes) - 1;
      let t;
      if (this.fillType === 'gradient-circular') {
        t = Math.min(1, Math.hypot(x - sx, y - sy) / Math.max(1, Math.hypot(this.w, this.h) / 3));
      } else if (this.fillType === 'gradient-vertical') {
        t = y / Math.max(1, this.h - 1);
      } else {
        t = (x / Math.max(1, this.w - 1) + y / Math.max(1, this.h - 1)) / 2;
      }
      return Math.max(0, Math.min(maxC, this.fillStart + Math.round(t * (this.fillEnd - this.fillStart))));
    }
    return col;
  }
  putFill(x, y, col, sx, sy) {
    this.put(x, y, this.fillColor(x, y, col, sx, sy));
  }
  put(x, y, col) {
    const f = this.current;
    if (x < 0 || x >= f.w || y < 0 || y >= f.h) return;
    const i = y * f.w + x;
    const old = f.pix[i];
    if (this.drawMode === 'matte' && old === 0) return;
    if (this.drawMode === 'repl' && old !== this.bk) return;
    if (this.drawMode === 'blend') {
      const a = this.pal[col] || [0,0,0], b = this.pal[old] || [0,0,0];
      col = nearestColor(this.pal, (a[0]+b[0])>>1, (a[1]+b[1])>>1, (a[2]+b[2])>>1);
    } else if (this.drawMode === 'smooth') {
      const a = this.pal[col] || [0,0,0], b = this.pal[old] || [0,0,0];
      col = nearestColor(this.pal, (a[0]*3+b[0])>>2, (a[1]*3+b[1])>>2, (a[2]*3+b[2])>>2);
    }
    f.pix[i] = col;
    this.mirrorPut(x, y, col);
  }
  mirrorPut(x, y, col) {
    const s = this.symmetry, f = this.current;
    const set = (px, py) => {
      if (px >= 0 && px < f.w && py >= 0 && py < f.h) f.pix[py * f.w + px] = col;
    };
    if (s === 'mirrorX') set(f.w - 1 - x, y);
    else if (s === 'mirrorY') set(x, f.h - 1 - y);
    else if (s === 'quad') { set(f.w - 1 - x, y); set(x, f.h - 1 - y); set(f.w - 1 - x, f.h - 1 - y); }
    else if (s === 'tile') { set((x + f.w/2) | 0, y); set(x, (y + f.h/2) | 0); set((x + f.w/2) | 0, (y + f.h/2) | 0); }
  }
  stamp(x, y, col) {
    if (this.sizeBrush && this.brushSize > 1) {
      /* Generated brush whose width/height comes from the Size slider */
      const s = this.brushSize, r = s >> 1;
      for (let dy = 0; dy < s; dy++) {
        for (let dx = 0; dx < s; dx++) {
          if (s > 2 && (dx - r) * (dx - r) + (dy - r) * (dy - r) > r * r + r) continue;
          this.put(x - r + dx, y - r + dy, col);
        }
      }
      return;
    }
    let b = this.brush || D.BRUSHES[this.brushIdx] || D.BRUSHES[0];
    if (this.brush && this.brushSize > 1) {
      /* Scale custom brush */
      const s = this.brushSize;
      for (let by = 0; by < b.h; by++) for (let bx = 0; bx < b.w; bx++) {
        if (!b.bits[by * b.w + bx]) continue;
        for (let sy = 0; sy < s; sy++) for (let sx = 0; sx < s; sx++)
          this.put(x - ((b.w * s) >> 1) + bx * s + sx, y - ((b.h * s) >> 1) + by * s + sy, col);
      }
      return;
    }
    const bw = b.w, bh = b.h;
    const ox = x - (bw >> 1), oy = y - (bh >> 1);
    for (let by = 0; by < bh; by++)
      for (let bx = 0; bx < bw; bx++)
        if (b.bits[by * bw + bx]) this.put(ox + bx, oy + by, col);
  }
  line(x0, y0, x1, y1, col, step) {
    step = Math.max(1, step || 1);
    const dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1;
    const dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
    let err = dx + dy, since = step;
    while (true) {
      if (since >= step) { this.stamp(x0, y0, col); since = 0; }
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
      since++;
    }
    if (since > 0) this.stamp(x0, y0, col);
  }
  rect(x0, y0, x1, y1, col, filled) {
    const ax = Math.min(x0, x1), bx = Math.max(x0, x1);
    const ay = Math.min(y0, y1), by = Math.max(y0, y1);
    for (let y = ay; y <= by; y++)
      for (let x = ax; x <= bx; x++) {
        if (!filled && x !== ax && x !== bx && y !== ay && y !== by) continue;
        if (filled && x !== ax && x !== bx && y !== ay && y !== by && this.fillType !== 'solid')
          this.putFill(x, y, col, x0, y0);
        else this.stamp(x, y, col);
      }
  }
  ellipse(cx, cy, rx, ry, col, filled) {
    rx = Math.max(1, rx); ry = Math.max(1, ry);
    const y0 = cy - ry, y1 = cy + ry, x0 = cx - rx, x1 = cx + rx;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
        if (filled ? d <= 1 : Math.abs(Math.sqrt(d) - 1) <= 0.5 / Math.min(rx, ry)) {
          if (filled && d < 0.9 && this.fillType !== 'solid') this.putFill(x, y, col, cx, cy);
          else this.stamp(x, y, col);
        }
      }
  }
  circle(cx, cy, r, col, filled) { this.ellipse(cx, cy, r, r, col, filled); }
  quadCurve(p0, p1, p2, col, step) {
    const len = Math.hypot(p1[0]-p0[0], p1[1]-p0[1]) + Math.hypot(p2[0]-p1[0], p2[1]-p1[1]);
    const n = Math.max(8, Math.ceil(len * 2));
    let px = p0[0], py = p0[1];
    for (let i = 1; i <= n; i++) {
      const t = i / n, u = 1 - t;
      const x = Math.round(u*u*p0[0] + 2*u*t*p1[0] + t*t*p2[0]);
      const y = Math.round(u*u*p0[1] + 2*u*t*p1[1] + t*t*p2[1]);
      this.line(px, py, x, y, col, step || 1);
      px = x; py = y;
    }
  }
  putLine(x0, y0, x1, y1, col) {
    const dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1;
    const dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    while (true) {
      this.put(x0, y0, col);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }
  polygon(pts, col, filled) {
    if (pts.length < 3) return;
    if (filled) {
      let minY = Infinity, maxY = -Infinity;
      for (const p of pts) { minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); }
      for (let y = Math.max(0, minY); y <= Math.min(this.h - 1, maxY); y++) {
        const xs = [];
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i], b = pts[(i + 1) % pts.length];
          if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y))
            xs.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
        }
        xs.sort((p, q) => p - q);
        for (let k = 0; k + 1 < xs.length; k += 2)
          for (let x = Math.ceil(xs[k]); x <= Math.floor(xs[k+1]); x++)
            this.putFill(x, y, col, pts[0][0], pts[0][1]);
      }
    }
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      this.putLine(a[0], a[1], b[0], b[1], col);
    }
  }
  fillAt(sx, sy, col, altBgOnly) {
    const f = this.current;
    if (sx < 0 || sx >= f.w || sy < 0 || sy >= f.h) return;
    const target = f.pix[sy * f.w + sx];
    const nonSolid = this.fillType !== 'solid';
    if (target === col && !nonSolid) return;
    const done = new Uint8Array(f.w * f.h);
    const stack = [sy * f.w + sx];
    while (stack.length) {
      const i = stack.pop();
      if (done[i]) continue;
      done[i] = 1;
      const x = i % f.w, y = (i / f.w) | 0;
      const cur = f.pix[i];
      if (cur !== target && !(altBgOnly && cur === this.fg)) continue;
      f.pix[i] = this.fillColor(x, y, col, sx, sy);
      if (x > 0 && !done[i - 1]) stack.push(i - 1);
      if (x < f.w - 1 && !done[i + 1]) stack.push(i + 1);
      if (y > 0 && !done[i - f.w]) stack.push(i - f.w);
      if (y < f.h - 1 && !done[i + f.w]) stack.push(i + f.w);
    }
  }
  grabBrush(x0, y0, x1, y1) {
    const ax = Math.min(x0, x1), bx = Math.max(x0, x1);
    const ay = Math.min(y0, y1), by = Math.max(y0, y1);
    const w = bx - ax + 1, h = by - ay + 1;
    const bits = new Uint8Array(w * h);
    const f = this.current;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        bits[y * w + x] = f.pix[(ay + y) * f.w + (ax + x)] === this.bk ? 0 : 1;
    this.brush = { w, h, bits };
    return this.brush;
  }
  loadIFFData(data) {
    const d = loadIFF(data);
    this.begin();
    this.w = d.w; this.h = d.h;
    this.frames = [{ w: d.w, h: d.h, pix: d.pix }];
    this.frame = 0;
    this.setPalette(d.pal, d.nPlanes);
    this.camg = d.camg;
    this.commit();
    return d;
  }
  reset() {
    this.frames = [this.newFrame()];
    this.frame = 0;
    this.undoStack.length = 0; this.redoStack.length = 0;
    this.before = null;
  }
}

window.LAEngine = {
  Engine, MAX_FRAMES, UNDO_DEPTH, MODE_EXTRA_HALFBRIGHT, MODE_HAM, NTSC_MONITOR_ID,
  byterunDecode, byterunEncode, c2p, p2c, loadIFF, saveIFF, saveANIM, saveGIF,
  nearestColor, quantizeImage, renderRGBA, rgbaToPNGBlob, cloneFrame, framesEqual
};
})();
