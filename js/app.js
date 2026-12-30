/* Luxamiga — UI, input, animation preview, server persistence & sharing */
(function () {
'use strict';
const D = window.LA_DATA, E = window.LAEngine;
const eng = new E.Engine();
const $ = id => document.getElementById(id);
const canvas = $('canvas'), ctx = canvas.getContext('2d');
const shapePreview = document.createElement('canvas');
const shapePreviewCtx = shapePreview.getContext('2d');
let zoom = 3, camX = 0, camY = 0;
let drawing = false, rightBtn = false, panning = false;
let dragX0 = 0, dragY0 = 0, dragX1 = 0, dragY1 = 0, dragActive = false;
let polyPts = [], spaceDown = false, shiftDown = false;
let lastPanX = 0, lastPanY = 0;
let hoverX = -1, hoverY = -1;
let grabMarquee = null;   /* {x0,y0,x1,y1} while dragging Grab Brush */
let previewPlaying = false, previewTimer = null, previewIdx = 0;

const TOOLS = [
  { id: 'dot',   name: 'Dot',        key: 's' },
  { id: 'draw',  name: 'Draw',       key: 'd' },
  { id: 'line',  name: 'Line',       key: 'v' },
  { id: 'curve', name: 'Curve',      key: 'q' },
  { id: 'fill',  name: 'Fill',       key: 'f' },
  { id: 'rect',  name: 'Rectangle',  key: 'r' },
  { id: 'circle',name: 'Circle',     key: 'c' },
  { id: 'ellipse',name:'Ellipse',    key: 'e' },
  { id: 'poly',  name: 'Polygon',    key: 'w' },
  { id: 'brush', name: 'Grab Brush', key: 'b' },
  { id: 'text',  name: 'Text',       key: 't' }
];

function toast(msg) { $('status').textContent = msg; }
function aspectX() {
  if (!eng.aspect) return 1;
  const m = D.SCREEN_MODES.find(s => (s.camg & 0x00070000) === (eng.camg & 0x00070000));
  return m ? Math.max(0.25, Math.min(4, m.aspect / 0.909090909090909)) : 1;
}
function dispW() { return eng.w * zoom * aspectX(); }
function dispH() { return eng.h * zoom; }

function refreshPalette() {
  const box = $('palette');
  box.innerHTML = '';
  const n = 1 << eng.nPlanes;
  box.style.gridTemplateColumns = `repeat(${n > 32 ? 16 : 8}, 1fr)`;
  for (let i = 0; i < n; i++) {
    const b = document.createElement('button');
    b.className = 'cswatch' + (i === eng.fg ? ' fg' : '') + (i === eng.bk ? ' bk' : '');
    const c = eng.pal[i] || [0,0,0];
    b.style.background = `rgb(${c[0]},${c[1]},${c[2]})`;
    b.title = `Colour ${i} — rgb(${c[0]},${c[1]},${c[2]})`;
    b.onclick = e => { if (e.shiftKey) { eng.bk = i; } else { eng.fg = i; } refreshPalette(); };
    b.oncontextmenu = e => { e.preventDefault(); eng.bk = i; refreshPalette(); };
    box.appendChild(b);
  }
  const fc = eng.pal[eng.fg] || [0,0,0], bc = eng.pal[eng.bk] || [0,0,0];
  $('fgSwatch').style.background = `rgb(${fc[0]},${fc[1]},${fc[2]})`;
  $('bkSwatch').style.background = `rgb(${bc[0]},${bc[1]},${bc[2]})`;
  $('numColors').value = String(n);
  $('palEditor').value = '#' + fc.map(v => v.toString(16).padStart(2,'0')).join('');
  window.dispatchEvent(new Event('luxamiga:ui'));
}
function refreshTools() {
  const box = $('tools');
  box.innerHTML = '';
  for (const t of TOOLS) {
    const b = document.createElement('button');
    b.className = 'tool' + (eng.tool === t.id ? ' active' : '');
    b.textContent = t.name;
    b.dataset.tool = t.id;
    b.title = `${t.name} (${t.key})`;
    b.onclick = () => {
      eng.tool = t.id; polyPts = []; grabMarquee = null; refreshTools(); render();
      if (t.id === 'brush') toast('Grab Brush: drag a rectangle to select, then click to stamp');
    };
    box.appendChild(b);
  }
  $('chkAspect').checked = eng.aspect;
  $('chkFilled').checked = eng.filled;
  $('chkGrid').checked = eng.gridOn;
  $('chkOnion').checked = eng.onion;
  $('brushSel').value = eng.brush ? 'custom' : String(eng.brushIdx);
  $('brushSize').value = eng.brushSize; $('sizeOut').textContent = eng.brushSize;
  $('lineStep').value = 1; $('stepOut').textContent = 1;
  $('fillSel').value = eng.fillType; $('modeSel').value = eng.drawMode;
  $('symmSel').value = eng.symmetry;
  $('undoInfo').textContent = `Undo: ${eng.undoStack.length}  Redo: ${eng.redoStack.length}  Frame: ${eng.w}×${eng.h}`;
  window.dispatchEvent(new Event('luxamiga:ui'));
}
function refreshPatterns() {
  const box = $('patterns');
  box.innerHTML = '';
  for (let i = 0; i < D.PATTERNS.length; i++) {
    const b = document.createElement('button');
    b.className = 'pat' + (i === eng.pattern ? ' active' : '');
    const rows = D.PATTERNS[i];
    b.innerHTML = rows.map(byte => Array.from({length:8}, (_, k) =>
      `<i style="background:${(byte >> (7 - k)) & 1 ? '#fff' : '#333'}"></i>`).join('')).join('');
    b.title = 'Pattern ' + (i + 1);
    b.onclick = () => { eng.pattern = i; refreshPatterns(); };
    box.appendChild(b);
  }
}
function refreshFrameLabel() {
  $('frameLabel').textContent = `Frame ${eng.frame + 1} / ${eng.frames.length}`;
}

function render() {
  if (canvas.width !== eng.w || canvas.height !== eng.h) {
    canvas.width = eng.w; canvas.height = eng.h;
  }
  canvas.style.width = dispW() + 'px';
  canvas.style.height = dispH() + 'px';
  canvas.style.left = camX + 'px';
  canvas.style.top = camY + 'px';
  const f = eng.current;
  ctx.putImageData(new ImageData(E.renderRGBA(f.pix, f.w, f.h, eng.pal), f.w, f.h), 0, 0);
  const ov = ensureOverlay();
  ov.style.width = dispW() + 'px'; ov.style.height = dispH() + 'px';
  ov.style.left = camX + 'px'; ov.style.top = camY + 'px';
  drawOverlay();
  $('zoomLabel').textContent = `Zoom ${zoom.toFixed(1)}×`;
  refreshFrameLabel();
  $('undoInfo').textContent = `Undo: ${eng.undoStack.length}  Redo: ${eng.redoStack.length}  Frame: ${eng.w}×${eng.h}`;
}
function ensureOverlay() {
  let ov = $('overlay');
  if (!ov) {
    ov = document.createElement('canvas');
    ov.id = 'overlay';
    ov.style.cssText = 'position:absolute;pointer-events:none;image-rendering:pixelated;z-index:2';
    $('viewport').appendChild(ov);
  }
  const vp = $('viewport');
  const nw = Math.max(1280, vp.clientWidth), nh = Math.max(800, vp.clientHeight);
  if (ov.width !== nw || ov.height !== nh) { ov.width = nw; ov.height = nh; }
  return ov;
}
function drawOverlay() {
  const ov = ensureOverlay(), octx = ov.getContext('2d');
  octx.clearRect(0, 0, ov.width, ov.height);
  octx.save();
  octx.scale(zoom * aspectX(), zoom);
  if (eng.gridOn) {
    octx.strokeStyle = 'rgba(255,255,255,.22)'; octx.lineWidth = 1 / zoom;
    for (let x = 0; x <= eng.w; x += eng.gridW) {
      octx.beginPath(); octx.moveTo(x + 0.5/zoom, 0); octx.lineTo(x + 0.5/zoom, eng.h); octx.stroke();
    }
    for (let y = 0; y <= eng.h; y += eng.gridH) {
      octx.beginPath(); octx.moveTo(0, y + 0.5/zoom); octx.lineTo(eng.w, y + 0.5/zoom); octx.stroke();
    }
  }
  if (dragActive && (eng.tool === 'line' || eng.tool === 'rect' || eng.tool === 'circle' || eng.tool === 'ellipse')) {
    /* Preview by drawing the exact shape onto a temporary frame, then overlay only
       the pixels that changed — guarantees preview matches the committed result. */
    const orig = eng.current;
    const tmp = { w: orig.w, h: orig.h, pix: new Uint8Array(orig.pix) };
    eng.frames[eng.frame] = tmp;
    try { drawShape(dragX0, dragY0, dragX1, dragY1, rightBtn, eng.filled || shiftDown); }
    finally { eng.frames[eng.frame] = orig; }
    if (shapePreview.width !== orig.w || shapePreview.height !== orig.h) {
      shapePreview.width = orig.w; shapePreview.height = orig.h;
    }
    const img = shapePreviewCtx.createImageData(orig.w, orig.h);
    const out = img.data, a = orig.pix, b = tmp.pix, pal = eng.pal;
    let changed = 0;
    for (let i = 0; i < a.length; i++) {
      if (a[i] === b[i]) continue;
      const c = pal[b[i]] || [0,0,0], o = i * 4;
      out[o] = c[0]; out[o+1] = c[1]; out[o+2] = c[2]; out[o+3] = 220;
      changed++;
    }
    if (changed) {
      shapePreviewCtx.putImageData(img, 0, 0);
      octx.drawImage(shapePreview, 0, 0);
    }
    /* Thin dashed boundary so the shape extent stays clear */
    const col = eng.pal[rightBtn ? eng.bk : eng.fg] || [255,255,255];
    octx.strokeStyle = changed ? 'rgba(255,255,255,.75)' : `rgb(${col[0]},${col[1]},${col[2]})`;
    octx.setLineDash([3 / zoom, 2 / zoom]);
    octx.lineWidth = 1 / zoom;
    if (eng.tool === 'line') {
      let ex = dragX1, ey = dragY1;
      if (shiftDown) { if (Math.abs(ex - dragX0) > Math.abs(ey - dragY0)) ey = dragY0; else ex = dragX0; }
      octx.beginPath(); octx.moveTo(dragX0 + 0.5, dragY0 + 0.5); octx.lineTo(ex + 0.5, ey + 0.5); octx.stroke();
    } else if (eng.tool === 'rect') {
      let ex = dragX1, ey = dragY1;
      if (shiftDown) { const s = Math.max(Math.abs(ex - dragX0), Math.abs(ey - dragY0)); ex = dragX0 + Math.sign(ex - dragX0 || 1) * s; ey = dragY0 + Math.sign(ey - dragY0 || 1) * s; }
      const ax = Math.min(dragX0, ex), ay = Math.min(dragY0, ey);
      octx.strokeRect(ax, ay, Math.abs(ex - dragX0), Math.abs(ey - dragY0));
    } else {
      const cx = dragX0, cy = dragY0;
      const rx = eng.tool === 'circle' ? Math.hypot(dragX1 - cx, dragY1 - cy) : Math.max(1, Math.abs(dragX1 - cx));
      const ry = eng.tool === 'circle' ? rx : Math.max(1, Math.abs(dragY1 - cy));
      octx.beginPath(); octx.ellipse(cx + 0.5, cy + 0.5, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2); octx.stroke();
    }
    octx.setLineDash([]);
  }
  if (polyPts.length) {
    octx.strokeStyle = '#ff0'; octx.lineWidth = 1 / zoom;
    octx.beginPath();
    octx.moveTo(polyPts[0][0] + 0.5, polyPts[0][1] + 0.5);
    for (let i = 1; i < polyPts.length; i++) octx.lineTo(polyPts[i][0] + 0.5, polyPts[i][1] + 0.5);
    octx.stroke();
  }
  /* Grab Brush marquee while dragging */
  if (grabMarquee) {
    const ax = Math.min(grabMarquee.x0, grabMarquee.x1), ay = Math.min(grabMarquee.y0, grabMarquee.y1);
    const bw = Math.abs(grabMarquee.x1 - grabMarquee.x0) + 1;
    const bh = Math.abs(grabMarquee.y1 - grabMarquee.y0) + 1;
    octx.fillStyle = 'rgba(112,192,255,.18)';
    octx.fillRect(ax, ay, bw, bh);
    octx.strokeStyle = '#fff';
    octx.lineWidth = 1 / zoom;
    octx.setLineDash([4 / zoom, 3 / zoom]);
    octx.strokeRect(ax, ay, bw, bh);
    octx.setLineDash([]);
    /* corner handles */
    octx.fillStyle = '#ffb84d';
    for (const [cx, cy] of [[ax,ay],[ax+bw,ay],[ax,ay+bh],[ax+bw,ay+bh]])
      octx.fillRect(cx - 1.5/zoom, cy - 1.5/zoom, 3/zoom, 3/zoom);
    const label = `${bw}×${bh}`;
    octx.font = `${Math.max(9, 11/zoom)}px monospace`;
    const tw = octx.measureText(label).width;
    octx.fillStyle = 'rgba(16,19,28,.85)';
    octx.fillRect(ax, Math.max(0, ay - 14/zoom), tw + 8/zoom, 13/zoom);
    octx.fillStyle = '#ffb84d';
    octx.fillText(label, ax + 4/zoom, Math.max(10/zoom, ay - 3/zoom));
  }
  /* Brush preview ghost when a custom brush is active */
  if (!grabMarquee && eng.brush && hoverX >= 0 && hoverY >= 0 &&
      (eng.tool === 'brush' || ['draw','dot','line','rect','circle','ellipse','poly'].includes(eng.tool))) {
    const b = eng.brush, ox = hoverX - (b.w >> 1), oy = hoverY - (b.h >> 1);
    const c = eng.pal[eng.fg] || [255,255,255];
    octx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},.55)`;
    octx.strokeStyle = 'rgba(255,184,77,.85)';
    octx.lineWidth = 1 / zoom;
    for (let by = 0; by < b.h; by++)
      for (let bx = 0; bx < b.w; bx++)
        if (b.bits[by * b.w + bx]) octx.fillRect(ox + bx, oy + by, 1, 1);
    octx.strokeRect(ox, oy, b.w, b.h);
  }
  octx.restore();
  /* Onion skin: previous frame at 50% under the canvas is drawn via CSS instead */
  updateOnion();
}
function updateOnion() {
  let ov = $('onionCanvas');
  if (!eng.onion || eng.frame === 0) { if (ov) ov.hidden = true; return; }
  if (!ov) {
    ov = document.createElement('canvas');
    ov.id = 'onionCanvas';
    ov.style.cssText = 'position:absolute;pointer-events:none;opacity:.5;image-rendering:pixelated';
    $('viewport').appendChild(ov);
  }
  const prev = eng.frames[eng.frame - 1];
  ov.width = prev.w; ov.height = prev.h;
  ov.getContext('2d').putImageData(new ImageData(E.renderRGBA(prev.pix, prev.w, prev.h, eng.pal), prev.w, prev.h), 0, 0);
  ov.hidden = false;
  ov.style.width = dispW() + 'px'; ov.style.height = dispH() + 'px';
  ov.style.left = camX + 'px'; ov.style.top = camY + 'px';
}
function fitCanvas() {
  const vp = $('viewport');
  const availW = vp.clientWidth;
  zoom = Math.min((availW - 24) / (eng.w * aspectX()), (vp.clientHeight - 24) / eng.h);
  zoom = Math.max(0.5, Math.min(16, zoom));
  camX = Math.round((availW - dispW()) / 2);
  camY = Math.round((vp.clientHeight - dispH()) / 2);
  render();
}
function screenToCanvas(sx, sy) {
  const x = Math.floor((sx - camX) / (zoom * aspectX()));
  const y = Math.floor((sy - camY) / zoom);
  return { x, y, inside: x >= 0 && x < eng.w && y >= 0 && y < eng.h };
}
function screenToCanvasFloat(sx, sy) {
  return { x: (sx - camX) / (zoom * aspectX()), y: (sy - camY) / zoom };
}
function pointerToViewport(e) {
  const r = $('viewport').getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}
function drawShape(x0, y0, x1, y1, right, filled) {
  filled = filled || eng.filled;
  const col = right ? eng.bk : eng.fg;
  if (eng.tool === 'line') {
    let ex = x1, ey = y1;
    if (shiftDown) { if (Math.abs(x1 - x0) > Math.abs(y1 - y0)) ey = y0; else ex = x0; }
    eng.line(x0, y0, ex, ey, col, 1);
  } else if (eng.tool === 'rect') {
    if (shiftDown) { const s = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)); x1 = x0 + Math.sign(x1 - x0 || 1) * s; y1 = y0 + Math.sign(y1 - y0 || 1) * s; }
    eng.rect(x0, y0, x1, y1, col, filled || shiftDown);
  } else if (eng.tool === 'circle') {
    eng.circle(x0, y0, Math.round(Math.hypot(x1 - x0, y1 - y0)), col, filled || shiftDown);
  } else if (eng.tool === 'ellipse') {
    eng.ellipse(x0, y0, Math.max(1, Math.abs(x1 - x0)), Math.max(1, Math.abs(y1 - y0)), col, filled || shiftDown);
  }
}
function startDraw(x, y, right) {
  const col = right ? eng.bk : eng.fg;
  eng.begin();
  if (eng.tool === 'fill') { eng.fillAt(x, y, col, false); return false; }
  if (eng.tool === 'brush') {
    /* Dragging grabs a rectangle; a click stamps the current custom brush */
    dragActive = true; dragX0 = dragX1 = x; dragY0 = dragY1 = y;
    grabMarquee = { x0: x, y0: y, x1: x, y1: y };
    return true;
  }
  if (eng.tool === 'text') {
    const txt = prompt('Text to draw:');
    if (txt) {
      let cx = x, cy = y;
      for (const ch of txt.toUpperCase()) {
        const glyph = FONT[ch];
        if (glyph) for (let r = 0; r < glyph.length; r++) for (let c = 0; c < glyph[r].length; c++)
          if (glyph[r][c] === '#') eng.put(cx + c, cy + r, col);
        cx += 6;
      }
    }
    return false;
  }
  if (['line','rect','circle','ellipse'].includes(eng.tool)) {
    dragActive = true; dragX0 = dragX1 = x; dragY0 = dragY1 = y;
    return true;
  }
  if (eng.tool === 'dot') { eng.stamp(x, y, col); return true; }
  if (eng.tool === 'poly') {
    polyPts.push([x, y]); render();
    return false;
  }
  eng.stamp(x, y, col);
  return true;
}
const FONT = {
  A:['.###.','#...#','#...#','#####','#...#','#...#','#...#'],
  B:['####.','#...#','#...#','####.','#...#','#...#','####.'],
  C:['.####','#....','#....','#....','#....','#....','.####'],
  D:['####.','#...#','#...#','#...#','#...#','#...#','####.'],
  E:['#####','#....','#....','####.','#....','#....','#####'],
  F:['#####','#....','#....','####.','#....','#....','#....'],
  G:['.####','#....','#....','#..##','#...#','#...#','.###.'],
  H:['#...#','#...#','#...#','#####','#...#','#...#','#...#'],
  I:['#####','..#..','..#..','..#..','..#..','..#..','#####'],
  J:['..###','...#.','...#.','...#.','#..#.','#..#.','.##..'],
  K:['#...#','#..#.','#.#..','##...','#.#..','#..#.','#...#'],
  L:['#....','#....','#....','#....','#....','#....','#####'],
  M:['#...#','##.##','#.#.#','#...#','#...#','#...#','#...#'],
  N:['#...#','##..#','#.#.#','#..##','#...#','#...#','#...#'],
  O:['.###.','#...#','#...#','#...#','#...#','#...#','.###.'],
  P:['####.','#...#','#...#','####.','#....','#....','#....'],
  Q:['.###.','#...#','#...#','#...#','#.#.#','#..#.','.##.#'],
  R:['####.','#...#','#...#','####.','#.#..','#..#.','#...#'],
  S:['.####','#....','#....','.###.','....#','....#','####.'],
  T:['#####','..#..','..#..','..#..','..#..','..#..','..#..'],
  U:['#...#','#...#','#...#','#...#','#...#','#...#','.###.'],
  V:['#...#','#...#','#...#','#...#','#...#','.#.#.','..#..'],
  W:['#...#','#...#','#...#','#.#.#','#.#.#','##.##','#...#'],
  X:['#...#','#...#','.#.#.','..#..','.#.#.','#...#','#...#'],
  Y:['#...#','#...#','.#.#.','..#..','..#..','..#..','..#..'],
  Z:['#####','....#','...#.','..#..','.#...','#....','#####'],
  '0':['.###.','#..##','#.#.#','#.#.#','##..#','#...#','.###.'],
  '1':['..#..','.##..','..#..','..#..','..#..','..#..','.###.'],
  '2':['.###.','#...#','....#','...#.','..#..','.#...','#####'],
  '3':['####.','....#','....#','.###.','....#','....#','####.'],
  '4':['#...#','#...#','#...#','#####','....#','....#','....#'],
  '5':['#####','#....','####.','....#','....#','#...#','.###.'],
  '6':['.###.','#....','####.','#...#','#...#','#...#','.###.'],
  '7':['#####','....#','...#.','..#..','.#...','.#...','.#...'],
  '8':['.###.','#...#','#...#','.###.','#...#','#...#','.###.'],
  '9':['.###.','#...#','#...#','.####','....#','....#','.###.'],
  ' ':['.....','.....','.....','.....','.....','.....','.....']
};

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
async function serverSave(name, data) {
  try {
    const r = await fetch('api.php', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, data })
    });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || 'save failed');
    toast('Saved ' + name + ' to server');
  } catch (e) { toast('Server save failed: ' + e.message); }
}
async function serverLoad(name) {
  try {
    const r = await fetch('api.php?get=' + encodeURIComponent(name), { cache: 'no-store' });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || 'load failed');
    const bin = Uint8Array.from(atob(j.data), c => c.charCodeAt(0));
    if (name === 'luxamiga.iff' || name === 'luxamiga.anim') loadBinaryAsFrames(bin);
    else toast('Loaded ' + name);
  } catch (e) { toast('Server load failed: ' + e.message); }
}
function base64Encode(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function base64Decode(b64) {
  const s = atob(b64), out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/* ---- Import pipeline ---- */
function loadBinaryAsFrames(buf) {
  try {
    const form = E.loadIFF(buf);
    eng.begin();
    eng.w = form.w; eng.h = form.h;
    eng.frames = (form.frames || [form]).map(f => ({ w: f.w, h: f.h, pix: f.pix }));
    eng.frame = 0;
    eng.setPalette(form.pal, form.nPlanes);
    eng.camg = form.camg;
    eng.commit();
    refreshPalette(); fitCanvas();
    toast(`Imported ${form.frames ? 'ANIM (' + form.frames.length + ' frames)' : 'IFF'} ${form.w}×${form.h} (${1 << form.nPlanes} colours)`);
  } catch (e) { toast('IFF import failed: ' + e.message); }
}
function importImageFile(file) {
  if (!file) return;
  const name = file.name.toLowerCase();
  if (/\.(iff|ilbm|anim)$/.test(name)) {
    file.arrayBuffer().then(ab => loadBinaryAsFrames(new Uint8Array(ab)));
    return;
  }
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    URL.revokeObjectURL(url);
    const fit = $('screenSel').value;
    const sm = D.SCREEN_MODES.find(m => m.name === fit) || D.SCREEN_MODES[0];
    eng.begin();
    eng.w = sm.w; eng.h = sm.h;
    eng.frames = [{ w: sm.w, h: sm.h, pix: E.quantizeImage(img, eng.pal, sm.w, sm.h) }];
    eng.frame = 0;
    eng.commit();
    fitCanvas();
    toast(`Imported ${file.name} → ${sm.w}×${sm.h} (${1 << eng.nPlanes} colours)`);
  };
  img.onerror = () => { URL.revokeObjectURL(url); toast('Cannot decode image: ' + file.name); };
  img.src = url;
}

/* ---- Sharing ---- */
async function createShareLink() {
  try {
    const bin = E.saveIFF(eng.w, eng.h, eng.current.pix, eng.pal, eng.nPlanes, eng.camg, eng.bk, null);
    const r = await fetch('api.php', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ share: base64Encode(bin), palette: eng.paletteIdx, frame: eng.frames.length })
    });
    const j = await r.json();
    if (!r.ok || !j.id) throw new Error(j.error || 'share failed');
    const url = new URL(location.href);
    url.search = '?id=' + j.id;
    history.replaceState(null, '', url.pathname + url.search);
    try { await navigator.clipboard.writeText(url.toString()); toast('Share link copied: ' + url); }
    catch (e) { toast('Share link: ' + url); }
  } catch (e) { toast('Share failed: ' + e.message); }
}
async function loadShared(id) {
  try {
    const r = await fetch('api.php?share=' + encodeURIComponent(id), { cache: 'no-store' });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || 'not_found');
    loadBinaryAsFrames(base64Decode(j.data));
    if (typeof j.palette === 'number' && D.PALETTES[j.palette]) {
      eng.paletteIdx = j.palette;
      eng.setPalette(D.PALETTES[j.palette].rgb.slice(0, 1 << eng.nPlanes), eng.nPlanes);
      $('paletteSel').value = D.PALETTES[j.palette].name;
      refreshPalette();
    }
    toast('Shared drawing loaded (' + id + ')');
  } catch (e) { toast('Shared link unavailable (' + id + ') — address kept'); }
}

/* ---- Animation preview ---- */
function openPreview() {
  const m = $('previewModal'); m.hidden = false;
  previewIdx = 0; previewPlaying = true;
  $('previewPlayPause').textContent = 'Pause';
  tickPreview();
}
function tickPreview() {
  if (!previewPlaying) return;
  const f = eng.frames[previewIdx % eng.frames.length];
  const cv = $('previewCanvas');
  cv.width = f.w; cv.height = f.h;
  cv.getContext('2d').putImageData(new ImageData(E.renderRGBA(f.pix, f.w, f.h, eng.pal), f.w, f.h), 0, 0);
  $('previewFrameInfo').textContent = `Frame ${previewIdx + 1} / ${eng.frames.length}`;
  previewIdx = (previewIdx + 1) % eng.frames.length;
  clearTimeout(previewTimer);
  previewTimer = setTimeout(tickPreview, Math.max(20, parseInt($('previewDelay').value, 10) * 10));
}

/* ---- Wiring ---- */
function initUI() {
  for (const p of D.PALETTES) $('paletteSel').add(new Option(p.name, p.name));
  for (const m of D.SCREEN_MODES) $('screenSel').add(new Option(m.name, m.name));
  for (let i = 0; i < D.BRUSHES.length; i++) $('brushSel').add(new Option(D.BRUSHES[i].name, String(i)));
  $('brushSel').add(new Option('Custom (grabbed)', 'custom'));
  $('screenSel').onchange = () => {
    const m = D.SCREEN_MODES.find(s => s.name === $('screenSel').value);
    if (m) { eng.setScreenMode(m, true); refreshPalette(); fitCanvas(); toast('Screen: ' + m.name); }
  };
  $('paletteSel').onchange = () => {
    const p = D.PALETTES.find(x => x.name === $('paletteSel').value) || D.PALETTES[0];
    eng.paletteIdx = D.PALETTES.indexOf(p);
    eng.nPlanes = p.plane;
    eng.setPalette(p.rgb, p.plane);
    $('numColors').value = String(1 << p.plane);
    refreshPalette(); render();
  };
  $('numColors').onchange = () => {
    const n = parseInt($('numColors').value, 10);
    eng.nPlanes = Math.max(1, Math.min(8, Math.round(Math.log2(n))));
    const want = D.PALETTES.find(p => p.plane === eng.nPlanes && (eng.paletteIdx < 0 || p.ehb));
    const src = want || D.PALETTES.find(p => p.rgb.length >= 1 << eng.nPlanes) || D.PALETTES[0];
    eng.paletteIdx = D.PALETTES.indexOf(src);
    $('paletteSel').value = src.name;
    eng.setPalette(src.rgb, eng.nPlanes);
    eng.fg = Math.min(eng.fg, (1 << eng.nPlanes) - 1);
    eng.bk = Math.min(eng.bk, (1 << eng.nPlanes) - 1);
    refreshPalette(); render();
  };
  $('btnEditPal').onclick = () => { $('palEditor').hidden = !$('palEditor').hidden; };
  $('palEditor').oninput = () => {
    const h = $('palEditor').value;
    eng.pal[eng.fg] = [parseInt(h.slice(1,3),16), parseInt(h.slice(3,5),16), parseInt(h.slice(5,7),16)];
    refreshPalette(); render();
  };
  $('brushSel').onchange = () => {
    if ($('brushSel').value === 'custom') { if (eng.brush) eng.brushIdx = -1; }
    else { eng.brush = null; eng.brushIdx = parseInt($('brushSel').value, 10); }
    render();
  };
  $('brushSize').oninput = () => { eng.brushSize = parseInt($('brushSize').value, 10); $('sizeOut').textContent = eng.brushSize; };
  $('lineStep').oninput = () => { $('stepOut').textContent = $('lineStep').value; };
  $('fillSel').onchange = () => {
    eng.fillType = $('fillSel').value;
    if (eng.fillType === 'pattern' && D.PATTERNS[eng.pattern].every(v => v === 0)) {
      eng.pattern = 1;
      refreshPatterns();
    }
    if (eng.fillType !== 'solid' && !eng.filled) {
      eng.filled = true;
      $('chkFilled').checked = true;
    }
    toast('Fill: ' + $('fillSel').selectedOptions[0].textContent);
  };
  $('chkFilled').onchange = () => { eng.filled = $('chkFilled').checked; };
  $('modeSel').onchange = () => { eng.drawMode = $('modeSel').value; };
  $('symmSel').onchange = () => { eng.symmetry = $('symmSel').value; };
  $('chkAspect').onchange = e => { eng.aspect = e.target.checked; fitCanvas(); };
  $('chkGrid').onchange = e => { eng.gridOn = e.target.checked; render(); };
  $('chkOnion').onchange = e => { eng.onion = e.target.checked; render(); };

  $('btnLoad').onclick = () => $('fileInput').click();
  $('fileInput').onchange = e => { importImageFile(e.target.files[0]); e.target.value = ''; };
  $('btnNew').onclick = () => eng.clearFrame(eng.bk);
  $('btnSaveIFF').onclick = () => {
    const bin = E.saveIFF(eng.w, eng.h, eng.current.pix, eng.pal, eng.nPlanes, eng.camg, eng.bk, null);
    download(new Blob([bin], {type:'application/octet-stream'}), 'luxamiga.iff');
  };
  $('btnSavePNG').onclick = () => {
    E.rgbaToPNGBlob(E.renderRGBA(eng.current.pix, eng.w, eng.h, eng.pal), eng.w, eng.h)
      .then(b => download(b, 'luxamiga.png'));
  };
  $('btnSaveGIF').onclick = () => {
    if (eng.frames.length === 1) { toast('Add more frames ( + Frame ) to export an animated GIF'); return; }
    const bin = E.saveGIF(eng.frames.map(f => f.pix), eng.w, eng.h, eng.pal, parseInt($('gifDelay').value, 10), true);
    download(new Blob([bin], {type:'image/gif'}), 'luxamiga.gif');
  };
  $('btnServerSave').onclick = () => {
    const bin = E.saveIFF(eng.w, eng.h, eng.current.pix, eng.pal, eng.nPlanes, eng.camg, eng.bk, null);
    serverSave('luxamiga.iff', base64Encode(bin));
  };
  $('btnServerLoad').onclick = () => serverLoad('luxamiga.iff');
  $('btnShare').onclick = createShareLink;
  $('btnPrev').onclick = () => { eng.frame = Math.max(0, eng.frame - 1); render(); };
  $('btnNext').onclick = () => { eng.frame = Math.min(eng.frames.length - 1, eng.frame + 1); render(); };
  $('btnAdd').onclick = () => { if (eng.addFrame(true)) render(); else toast('Max 48 frames'); };
  $('btnDel').onclick = () => { if (eng.deleteFrame()) render(); };
  $('btnUndo').onclick = () => { if (eng.undo()) render(); };
  $('btnRedo').onclick = () => { if (eng.redo()) render(); };
  $('btnFit').onclick = fitCanvas;
  $('btnPreview').onclick = openPreview;
  $('previewClose').onclick = () => { $('previewModal').hidden = true; previewPlaying = false; clearTimeout(previewTimer); };
  $('previewPlayPause').onclick = () => {
    previewPlaying = !previewPlaying;
    $('previewPlayPause').textContent = previewPlaying ? 'Pause' : 'Play';
    if (previewPlaying) tickPreview(); else clearTimeout(previewTimer);
  };
  $('previewDelay').onchange = e => { $('gifDelay').value = e.target.value; };
  $('previewDownload').onclick = () => {
    const bin = E.saveGIF(eng.frames.map(f => f.pix), eng.w, eng.h, eng.pal, parseInt($('previewDelay').value, 10), true);
    download(new Blob([bin], {type:'image/gif'}), 'luxamiga.gif');
  };

  /* Pointer input */
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  $('viewport').addEventListener('pointerdown', e => {
    if (e.button === 1 || spaceDown) {
      panning = true; lastPanX = e.clientX; lastPanY = e.clientY;
      $('viewport').setPointerCapture(e.pointerId); return;
    }
    if (e.button !== 0 && e.button !== 2) return;
    const v = pointerToViewport(e);
    const p = screenToCanvas(v.x, v.y);
    if (!p.inside) return;
    rightBtn = e.button === 2;
    drawing = true;
    $('viewport').setPointerCapture(e.pointerId);
    if (startDraw(p.x, p.y, rightBtn)) { dragActive = true; dragX0 = dragX1 = p.x; dragY0 = dragY1 = p.y; }
    render();
  });
  $('viewport').addEventListener('pointermove', e => {
    if (panning) {
      camX += e.clientX - lastPanX; camY += e.clientY - lastPanY;
      lastPanX = e.clientX; lastPanY = e.clientY; render(); return;
    }
    const v = pointerToViewport(e);
    const p = screenToCanvas(v.x, v.y);
    const prevX = hoverX, prevY = hoverY;
    hoverX = p.inside ? p.x : -1; hoverY = p.inside ? p.y : -1;
    if (!drawing) { if (hoverX !== prevX || hoverY !== prevY || eng.brush) render(); return; }
    if (!p.inside) return;
    if (dragActive) {
      let x = p.x, y = p.y;
      if (shiftDown) { if (Math.abs(x - dragX0) > Math.abs(y - dragY0)) y = dragY0; else x = dragX0; }
      if (eng.tool === 'brush' && shiftDown) {
        const s = Math.max(Math.abs(x - dragX0), Math.abs(y - dragY0));
        x = dragX0 + Math.sign(x - dragX0 || 1) * s;
        y = dragY0 + Math.sign(y - dragY0 || 1) * s;
      }
      dragX1 = x; dragY1 = y;
      if (grabMarquee) { grabMarquee.x1 = x; grabMarquee.y1 = y; }
      if (eng.tool === 'draw' || eng.tool === 'dot') {
        eng.line(dragX0, dragY0, x, y, rightBtn ? eng.bk : eng.fg, 1);
        dragX0 = x; dragY0 = y;
      }
      render();
    }
  });
  $('viewport').addEventListener('pointerleave', () => { hoverX = hoverY = -1; if (eng.brush) render(); });
  function endDraw() {
    panning = false;
    if (!drawing) return;
    drawing = false;
    if (eng.tool === 'brush') {
      if (grabMarquee) {
        const ax = Math.min(grabMarquee.x0, grabMarquee.x1), bx = Math.max(grabMarquee.x0, grabMarquee.x1);
        const ay = Math.min(grabMarquee.y0, grabMarquee.y1), by = Math.max(grabMarquee.y0, grabMarquee.y1);
        if (bx - ax >= 1 || by - ay >= 1) {
          const b = eng.grabBrush(ax, ay, bx, by);
          eng.brushSize = 1; $('brushSize').value = '1'; $('sizeOut').textContent = '1';
          $('brushSel').value = 'custom';
          toast(`Brush grabbed: ${b.w}×${b.h} — click or paint to stamp`);
        } else if (eng.brush) {
          /* Click without drag stamps the grabbed brush */
          eng.begin(); eng.stamp(grabMarquee.x0, grabMarquee.y0, rightBtn ? eng.bk : eng.fg); eng.commit();
        } else {
          toast('Drag a rectangle to grab a brush');
        }
      }
      grabMarquee = null; dragActive = false; render(); return;
    }
    if (dragActive && ['line','rect','circle','ellipse'].includes(eng.tool)) {
      const filled = eng.tool !== 'line' && (eng.filled || shiftDown);
      drawShape(dragX0, dragY0, dragX1, dragY1, rightBtn, filled);
    }
    dragActive = false;
    eng.commit();
    render();
  }
  $('viewport').addEventListener('pointerup', endDraw);
  $('viewport').addEventListener('pointercancel', endDraw);
  $('viewport').addEventListener('wheel', e => {
    e.preventDefault();
    const v = pointerToViewport(e);
    const before = screenToCanvasFloat(v.x, v.y);
    zoom = Math.max(0.5, Math.min(16, zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
    camX = Math.round(v.x - before.x * zoom * aspectX());
    camY = Math.round(v.y - before.y * zoom);
    render();
  }, { passive: false });

  /* Keyboard */
  window.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') return;
    if (e.key === 'Shift') shiftDown = true;
    if (e.key === ' ') { spaceDown = true; e.preventDefault(); }
    const k = e.key, K = e.key.toUpperCase();
    if ((e.ctrlKey || e.metaKey) && K === 'Z') { e.preventDefault(); e.shiftKey ? eng.redo() : eng.undo(); render(); return; }
    if ((e.ctrlKey || e.metaKey) && K === 'Y') { e.preventDefault(); eng.redo(); render(); return; }
    if ((e.ctrlKey || e.metaKey) && K === 'S') { e.preventDefault(); $('btnServerSave').click(); return; }
    if ((e.ctrlKey || e.metaKey) && K === 'O') { e.preventDefault(); $('fileInput').click(); return; }
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && K === 'I') { e.preventDefault(); $('btnSaveIFF').click(); return; }
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && K === 'P') { e.preventDefault(); $('btnSavePNG').click(); return; }
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && K === 'G') { e.preventDefault(); $('btnSaveGIF').click(); return; }
    if (e.ctrlKey || e.metaKey) return;
    const map = { S:'dot', D:'draw', V:'line', Q:'curve', F:'fill', R:'rect',
                  C:'circle', E:'ellipse', W:'poly', B:'brush', T:'text' };
    if (map[K]) {
      eng.tool = map[K]; polyPts = []; grabMarquee = null; refreshTools(); render();
      if (map[K] === 'brush') toast('Grab Brush: drag a rectangle to select, then click to stamp');
      return;
    }
    if (k === '[') { eng.fg = (eng.fg + eng.pal.length - 1) % eng.pal.length; refreshPalette(); return; }
    if (k === ']') { eng.fg = (eng.fg + 1) % eng.pal.length; refreshPalette(); return; }
    if (k === '+' || k === '=') { eng.brushSize = Math.min(16, eng.brushSize + 1); $('brushSize').value = eng.brushSize; $('sizeOut').textContent = eng.brushSize; return; }
    if (k === '-') { eng.brushSize = Math.max(1, eng.brushSize - 1); $('brushSize').value = eng.brushSize; $('sizeOut').textContent = eng.brushSize; return; }
    if (k === '.') { eng.brush = null; eng.brushIdx = 0; eng.brushSize = 1; $('brushSel').value = '0'; $('brushSize').value = '1'; $('sizeOut').textContent = '1'; return; }
    if (K === 'G') { eng.gridOn = !eng.gridOn; $('chkGrid').checked = eng.gridOn; render(); return; }
    if (K === 'K') { eng.clearFrame(eng.bk); return; }
    if (K === 'U') { eng.undo(); render(); return; }
    if (k === 'PageUp') { eng.frame = Math.min(eng.frames.length - 1, eng.frame + 1); render(); return; }
    if (k === 'PageDown') { eng.frame = Math.max(0, eng.frame - 1); render(); return; }
    if (k === 'Escape' && polyPts.length) { polyPts = []; render(); return; }
    if (k === 'Enter' && polyPts.length >= 3) {
      eng.begin(); eng.polygon(polyPts, eng.fg, eng.filled || shiftDown); eng.commit(); polyPts = []; render(); return;
    }
    if (k === ',') {
      const v = pointerToViewport(e);
      const p = screenToCanvas(v.x, v.y);
      if (p.inside) { eng.fg = eng.current.pix[p.y * eng.w + p.x]; refreshPalette(); }
      return;
    }
    const modes = { F1:'matte', F2:'color', F3:'repl', F6:'blend', F8:'smooth' };
    if (modes[k]) { eng.drawMode = modes[k]; $('modeSel').value = eng.drawMode; toast('Mode: ' + eng.drawMode); }
  });
  window.addEventListener('keyup', e => { if (e.key === 'Shift') shiftDown = false; if (e.key === ' ') spaceDown = false; });

  /* Drag & drop */
  document.addEventListener('dragover', e => e.preventDefault());
  document.addEventListener('drop', e => { e.preventDefault(); importImageFile(e.dataTransfer.files[0]); });

  window.addEventListener('blur', () => {
    panning = false; drawing = false; dragActive = false; grabMarquee = null;
    spaceDown = false; shiftDown = false;
  });
  window.addEventListener('resize', fitCanvas);
}

function applyImport() {
  const raw = localStorage.getItem('luxamiga_import');
  if (!raw) return;
  localStorage.removeItem('luxamiga_import');
  try {
    const o = JSON.parse(raw);
    eng.begin();
    eng.w = o.w; eng.h = o.h;
    eng.frames = [{ w: o.w, h: o.h, pix: Uint8Array.from(o.pix) }];
    eng.frame = 0;
    eng.setPalette(o.pal);
    eng.camg = (D.SCREEN_MODES.find(m => m.name === o.mode) || D.SCREEN_MODES[0]).camg;
    eng.commit();
    const sm = D.SCREEN_MODES.find(m => m.name === o.mode);
    if (sm) $('screenSel').value = sm.name;
    refreshPalette(); fitCanvas();
    toast(`Imported from converter (${o.w}×${o.h})`);
  } catch (e) { toast('Converter import failed: ' + e.message); }
}

function init() {
  initUI();
  refreshPalette(); refreshTools(); refreshPatterns(); fitCanvas();
  const params = new URLSearchParams(location.search);
  if (params.get('import') === '1') applyImport();
  const shareId = params.get('id');
  if (shareId && /^[0-9a-f]{8}$/i.test(shareId)) loadShared(shareId.toLowerCase());
  else if (shareId) toast('Invalid share ID — address kept');
}
init();
})();
