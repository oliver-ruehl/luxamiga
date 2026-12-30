/* Luxamiga — real-time collaborative painting over WebSocket.
 * Room identity lives in ?room=<8hex>; the WebSocket server is authoritative
 * for the 320x200 indexed frame buffer and persists it to data/live/<room>.bin.
 */
(function () {
'use strict';
const WS_URL = (location.protocol === 'https:' ? 'wss://' : 'ws://') +
  location.host + '/ws?app=luxamiga&room=';
const ROOM_RE = /^[0-9a-f]{8}$/i;
const PEER_COLORS = ['#ff6b6b', '#4ecdc4', '#ffe66d', '#a78bfa', '#69db7c', '#ff9f43'];

function randomHex(n) {
  const b = new Uint8Array(n);
  if (crypto.getRandomValues) crypto.getRandomValues(b);
  return Array.from(b, v => v.toString(16).padStart(2, '0')).join('');
}
function b64enc(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function b64dec(b64) {
  const s = atob(b64), out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

let eng, render, toast, hooks;
let ws = null, room = '', myId = randomHex(6), peers = new Map(), count = 0;
let lastSent = null, syncTimer = null, reconnectTimer = null, renderQueued = false;
let lastCursorAt = 0, stopped = false;

function urlWithRoom(r) {
  const u = new URL(location.href);
  if (r) u.searchParams.set('room', r);
  else u.searchParams.delete('room');
  history.replaceState(null, '', u.pathname + u.search);
}
function currentRoom() {
  return (new URLSearchParams(location.search).get('room') || '').toLowerCase();
}
function setStatus() {
  if (hooks.setStatus) hooks.setStatus(room ? { room, count, peers: peers.size } : null);
}
function scheduleRender() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => { renderQueued = false; render(); });
}
function send(obj) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    try { ws.send(JSON.stringify(obj)); return true; } catch (e) {}
  }
  return false;
}
function applyBuffer(pixB64) {
  const b = b64dec(pixB64);
  if (b.length !== eng.w * eng.h) return;
  eng.current.pix.set(b);
  lastSent = new Uint8Array(b);
  scheduleRender();
}
function applyOps(ops) {
  const f = eng.current;
  for (const o of ops) {
    if (!Array.isArray(o) || o.length < 3) continue;
    const x = o[0] | 0, y = o[1] | 0, c = o[2] | 0;
    if (x < 0 || x >= f.w || y < 0 || y >= f.h || c < 0 || c > 255) continue;
    const i = y * f.w + x;
    f.pix[i] = c;
    if (lastSent) lastSent[i] = c;
  }
  scheduleRender();
}
function sync() {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  const pix = eng.current.pix;
  if (!lastSent || lastSent.length !== pix.length) { lastSent = new Uint8Array(pix); return; }
  const ops = [];
  for (let i = 0; i < pix.length; i++) {
    if (pix[i] !== lastSent[i]) {
      ops.push([i % eng.w, (i / eng.w) | 0, pix[i]]);
      lastSent[i] = pix[i];
    }
  }
  if (!ops.length) return;
  if (ops.length > 6000) send({ type: 'full', pix: b64enc(pix) });
  else send({ type: 'op', ops });
}
function connect(r) {
  disconnect(false);
  stopped = false;
  room = r;
  urlWithRoom(room);
  const sock = new WebSocket(WS_URL + room);
  ws = sock;
  let seeded = false;
  sock.onopen = () => {
    lastSent = null;
    peers = new Map();
    setStatus();
    if (hooks.onConnect) hooks.onConnect();
    toast('Live Paint connected — room ' + room);
  };
  sock.onmessage = e => {
    let m;
    try { m = JSON.parse(e.data); } catch (err) { return; }
    if (m.type === 'init') {
      const b = b64dec(m.pix);
      let empty = true;
      for (let i = 0; i < b.length; i++) if (b[i]) { empty = false; break; }
      if (empty && !seeded) {
        let mine = false;
        for (let i = 0; i < eng.current.pix.length; i++) if (eng.current.pix[i]) { mine = true; break; }
        if (mine) {
          send({ type: 'full', pix: b64enc(eng.current.pix) });
          lastSent = new Uint8Array(eng.current.pix);
        } else lastSent = new Uint8Array(eng.w * eng.h);
      } else applyBuffer(m.pix);
      seeded = true;
      if (typeof m.pal === 'number' && hooks.onPalette) hooks.onPalette(m.pal);
      count = m.count || 1;
      setStatus();
    } else if (m.type === 'op') {
      applyOps(m.ops || []);
    } else if (m.type === 'full') {
      applyBuffer(m.pix);
    } else if (m.type === 'clear') {
      eng.current.pix.fill(m.c | 0);
      if (lastSent) lastSent.fill(m.c | 0);
      scheduleRender();
    } else if (m.type === 'pal') {
      if (hooks.onPalette) hooks.onPalette(m.pal);
    } else if (m.type === 'peers') {
      count = m.count || 1;
      setStatus();
    } else if (m.type === 'cursor') {
      if (m.id && m.id !== myId) {
        peers.set(m.id, { x: m.x, y: m.y, c: m.c, at: Date.now() });
        scheduleRender();
      }
    }
  };
  sock.onclose = () => {
    if (ws === sock) ws = null;
    peers.clear(); count = 0; setStatus();
    if (!stopped && room) {
      clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(() => { if (!stopped && room) connect(room); }, 2000);
    }
  };
  sock.onerror = () => {};
}
function disconnect(clearUrl) {
  stopped = true;
  clearTimeout(reconnectTimer);
  if (ws) { try { ws.close(); } catch (e) {} ws = null; }
  peers.clear(); count = 0; room = '';
  lastSent = null;
  if (clearUrl) urlWithRoom(null);
  setStatus();
}
function toggle() {
  if (room) { disconnect(true); toast('Left Live Paint'); }
  else connect(randomHex(4));
}
function onCursor(x, y, c) {
  if (!room || !ws || ws.readyState !== WebSocket.OPEN) return;
  const now = Date.now();
  if (now - lastCursorAt < 45) return;
  lastCursorAt = now;
  send({ type: 'cursor', id: myId, x, y, c });
}
function drawCursors(octx, zoom, aspectX) {
  const now = Date.now();
  let k = 0;
  for (const [id, p] of peers) {
    if (now - p.at > 4000) { peers.delete(id); continue; }
    const col = PEER_COLORS[k++ % PEER_COLORS.length];
    octx.save();
    octx.scale(zoom * aspectX, zoom);
    octx.strokeStyle = col;
    octx.fillStyle = col;
    octx.lineWidth = 1 / zoom;
    octx.strokeRect(p.x - 2 / zoom, p.y - 2 / zoom, 4 / zoom, 4 / zoom);
    octx.fillRect(p.x - 0.5 / zoom, p.y - 0.5 / zoom, 1 / zoom, 1 / zoom);
    octx.font = `${Math.max(7, 8 / zoom)}px monospace`;
    octx.fillText(id.slice(0, 2).toUpperCase(), p.x + 4 / zoom, p.y - 3 / zoom);
    octx.restore();
  }
}
function onPaletteChanged(idx) {
  if (room) send({ type: 'pal', pal: idx });
}

function init(api) {
  eng = api.eng; render = api.render; toast = api.toast; hooks = api;
  syncTimer = setInterval(sync, 55);
  const r = currentRoom();
  if (ROOM_RE.test(r)) connect(r);
  else setStatus();
}

window.LACollab = { init, toggle, connect, disconnect, onCursor, drawCursors, onPaletteChanged,
  get room() { return room; } };
})();
