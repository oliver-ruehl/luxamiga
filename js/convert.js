/* Luxamiga — image to Amiga indexed-colour converter
 * Quantization: nearest RGB / YUV / OKLab / Bayer dithering; palette selection;
 * output: IFF .iff, PNG, animated GIF, or "Open in Editor".
 */
(function () {
'use strict';
const D = window.LA_DATA, E = window.LAEngine;
const $ = id => document.getElementById(id);

let srcImg = null, srcName = '';
let outW = 320, outH = 200, outPix = null;

function paletteFor(name) {
  const p = D.PALETTES.find(x => x.name === name) || D.PALETTES[0];
  return p.rgb.slice();
}
function rgb2oklab(r, g, b) {
  const f = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  r = f(r); g = f(g); b = f(b);
  const l = Math.cbrt(0.4122214708*r + 0.5363325363*g + 0.0514459929*b);
  const m = Math.cbrt(0.2119034982*r + 0.6806995451*g + 0.1073969566*b);
  const s = Math.cbrt(0.0883024619*r + 0.2817188376*g + 0.6299787005*b);
  return [0.2104542553*l + 0.7936177850*m - 0.0040720468*s,
          1.9779984951*l - 2.4285922050*m + 0.4505937099*s,
          0.0259040371*l + 0.7827717662*m - 0.8086757660*s];
}
function rgb2yuv(r, g, b) {
  return [0.299*r + 0.587*g + 0.114*b, -0.14713*r - 0.28886*g + 0.436*b, 0.615*r - 0.51499*g - 0.10001*b];
}
function buildLUT(pal, metric) {
  return pal.map(c => metric === 'oklab' ? rgb2oklab(c[0], c[1], c[2])
                : metric === 'yuv' ? rgb2yuv(c[0], c[1], c[2]) : c);
}
function nearest(r, g, b, lut, metric) {
  const t = metric === 'oklab' ? rgb2oklab(r, g, b)
          : metric === 'yuv' ? rgb2yuv(r, g, b) : [r, g, b];
  let best = 0, bd = Infinity;
  for (let i = 0; i < lut.length; i++) {
    const c = lut[i], dr = c[0]-t[0], dg = c[1]-t[1], db = c[2]-t[2];
    const d = metric === 'yuv' ? dr*dr + 0.6*dg*dg + 0.6*db*db : dr*dr + dg*dg + db*db;
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}
const BAYER2 = [[0,2],[3,1]];
const BAYER4 = [[0,8,2,10],[12,4,14,6],[3,11,1,9],[15,7,13,5]];
const BAYER8 = [
  [0,32,8,40,2,34,10,42],[48,16,56,24,50,18,58,26],
  [12,44,4,36,14,46,6,38],[60,28,52,20,62,30,54,22],
  [3,35,11,43,1,33,9,41],[51,19,59,27,49,17,57,25],
  [15,47,7,39,13,45,5,37],[63,31,55,23,61,29,53,21]
];
function bayerMatrix(n) { return n === 2 ? BAYER2 : n === 4 ? BAYER4 : BAYER8; }

function convert() {
  if (!srcImg) return;
  const palSel = $('palette').value;
  const pal = palSel === 'custom' ? parseCustomPalette($('customPal').value) : paletteFor(palSel);
  const metric = $('metric').value;
  const dither = parseInt($('dither').value, 10);
  const bright = parseFloat($('bright').value);
  const contrast = parseFloat($('contrast').value);
  const sat = parseFloat($('sat').value);

  const fit = $('fit').value;
  const sm = D.SCREEN_MODES.find(m => m.name === fit);
  if (sm) { outW = sm.w; outH = sm.h; }
  else if (fit === 'source') { outW = srcImg.naturalWidth; outH = srcImg.naturalHeight; }
  else { const parts = fit.split('x').map(Number); outW = parts[0]; outH = parts[1]; }

  const cv = document.createElement('canvas');
  cv.width = outW; cv.height = outH;
  const c = cv.getContext('2d');
  c.imageSmoothingEnabled = $('smooth').checked;
  c.drawImage(srcImg, 0, 0, outW, outH);
  const data = c.getImageData(0, 0, outW, outH).data;
  const lut = buildLUT(pal, metric);
  const out = new Uint8Array(outW * outH);
  const bayer = dither ? bayerMatrix(dither) : null;
  const dn = bayer ? bayer.length : 0;
  const scale = dither ? 255 / (dn * dn) : 0;
  for (let y = 0; y < outH; y++) {
    for (let x = 0; x < outW; x++) {
      const i = y * outW + x, o = i * 4;
      let r = (data[o] - 128) * contrast + 128;
      let g = (data[o+1] - 128) * contrast + 128;
      let b = (data[o+2] - 128) * contrast + 128;
      const lum = 0.299*r + 0.587*g + 0.114*b;
      r = lum + (r - lum) * sat; g = lum + (g - lum) * sat; b = lum + (b - lum) * sat;
      r = Math.max(0, Math.min(255, r * bright));
      g = Math.max(0, Math.min(255, g * bright));
      b = Math.max(0, Math.min(255, b * bright));
      if (bayer) {
        const t = (bayer[y % dn][x % dn] + 0.5) * scale - 127.5;
        r = Math.max(0, Math.min(255, r + t));
        g = Math.max(0, Math.min(255, g + t));
        b = Math.max(0, Math.min(255, b + t));
      }
      out[i] = nearest(r, g, b, lut, metric);
    }
  }
  outPix = out;
  const pv = $('preview');
  pv.width = outW; pv.height = outH;
  pv.getContext('2d').putImageData(new ImageData(E.renderRGBA(out, outW, outH, pal), outW, outH), 0, 0);
  $('outInfo').textContent = `${outW}×${outH} · ${pal.length} colours · ${metric}${dither ? ' · Bayer ' + dither + '×' + dither : ''}`;
}

function parseCustomPalette(str) {
  const out = [];
  for (const tok of str.trim().split(/[\s,;]+/)) {
    const h = tok.replace(/^#/, '');
    if (/^[0-9a-f]{6}$/i.test(h))
      out.push([parseInt(h.slice(0,2),16), parseInt(h.slice(2,4),16), parseInt(h.slice(4,6),16)]);
  }
  return out.length >= 2 ? out : D.AMIGA32;
}

function loadFile(file) {
  if (!file) return;
  const name = file.name.toLowerCase();
  if (/\.(iff|ilbm|anim)$/.test(name)) {
    file.arrayBuffer().then(ab => {
      const buf = new Uint8Array(ab);
      const d = E.loadIFF(buf);
      const first = (d.frames || [d])[0];
      const cv = document.createElement('canvas');
      cv.width = first.w; cv.height = first.h;
      cv.getContext('2d').putImageData(new ImageData(E.renderRGBA(first.pix, first.w, first.h, d.pal), first.w, first.h), 0, 0);
      srcImg = cv; srcName = file.name;
      $('fileName').textContent = file.name;
      convert();
    }).catch(err => $('fileName').textContent = 'IFF error: ' + err.message);
    return;
  }
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    URL.revokeObjectURL(url);
    srcImg = img; srcName = file.name;
    $('fileName').textContent = `${file.name} (${img.naturalWidth}×${img.naturalHeight})`;
    convert();
  };
  img.onerror = () => { URL.revokeObjectURL(url); $('fileName').textContent = 'Cannot decode image'; };
  img.src = url;
}

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function init() {
  const ps = $('palette');
  for (const p of D.PALETTES) ps.add(new Option(p.name, p.name));
  ps.add(new Option('Custom hex list…', 'custom'));
  $('customPal').hidden = true;
  ps.onchange = () => { $('customPal').hidden = ps.value !== 'custom'; convert(); };
  for (const m of D.SCREEN_MODES) $('fit').add(new Option(m.name, m.name));
  $('fit').add(new Option('Source size', 'source'));
  $('fit').value = 'Lo-Res NTSC 320×200';
  $('file').onchange = e => loadFile(e.target.files[0]);
  for (const id of ['mode','metric','dither','bright','contrast','sat','smooth','fit']) {
    $(id).addEventListener('input', convert);
  }
  for (const id of ['bright','contrast','sat']) {
    $(id).addEventListener('input', () => { $(id + 'Out').textContent = $(id).value; });
  }
  $('customPal').addEventListener('input', convert);
  $('btnIFF').onclick = () => {
    if (!outPix) return;
    const pal = $('palette').value === 'custom' ? parseCustomPalette($('customPal').value) : paletteFor($('palette').value);
    const np = Math.max(1, Math.min(8, Math.round(Math.log2(pal.length))));
    download(new Blob([E.saveIFF(outW, outH, outPix, pal, np, D.SCREEN_MODES[0].camg, 0, null)], {type:'application/octet-stream'}),
             (srcName.replace(/\.[^.]+$/, '') || 'image') + '.iff');
  };
  $('btnPNG').onclick = () => {
    if (!outPix) return;
    const pal = $('palette').value === 'custom' ? parseCustomPalette($('customPal').value) : paletteFor($('palette').value);
    E.rgbaToPNGBlob(E.renderRGBA(outPix, outW, outH, pal), outW, outH)
      .then(b => download(b, (srcName.replace(/\.[^.]+$/, '') || 'image') + '.png'));
  };
  $('btnEditor').onclick = () => {
    if (!outPix) return;
    const pal = $('palette').value === 'custom' ? parseCustomPalette($('customPal').value) : paletteFor($('palette').value);
    localStorage.setItem('luxamiga_import', JSON.stringify({
      w: outW, h: outH, pix: Array.from(outPix), pal, mode: $('fit').value
    }));
    location.href = 'index.html?import=1';
  };
  /* Drag & drop */
  document.addEventListener('dragover', e => e.preventDefault());
  document.addEventListener('drop', e => { e.preventDefault(); loadFile(e.dataTransfer.files[0]); });
}
init();
})();
