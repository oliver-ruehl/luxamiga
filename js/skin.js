/* Luxamiga — authentic Deluxe Paint I skin toggle (persisted) */
(function () {
'use strict';
const KEY = 'luxamiga_skin';
/* 16×16 pixel-style Deluxe Paint tool icons (SVG, crisp black/white) */
const ICON = {
  dot:   '<rect x="7" y="7" width="2" height="2"/>',
  draw:  '<path d="M2 12 L5 8 L8 10 L12 3" fill="none" stroke="currentColor" stroke-width="2"/><rect x="11" y="2" width="3" height="3"/>',
  line:  '<path d="M2 13 L13 3" fill="none" stroke="currentColor" stroke-width="2"/><rect x="1" y="12" width="3" height="3"/><rect x="12" y="2" width="3" height="3"/>',
  curve: '<path d="M2 12 Q8 1 14 11" fill="none" stroke="currentColor" stroke-width="2"/><rect x="1" y="11" width="3" height="3"/><rect x="12" y="10" width="3" height="3"/>',
  fill:  '<path d="M3 7 L8 2 L13 7 L8 13 Z" fill="currentColor"/><path d="M13 9 L15 12" stroke="currentColor" stroke-width="2"/>',
  rect:  '<rect x="2" y="3" width="12" height="10" fill="none" stroke="currentColor" stroke-width="2"/>',
  circle:'<circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-width="2"/>',
  ellipse:'<ellipse cx="8" cy="8" rx="6.5" ry="4" fill="none" stroke="currentColor" stroke-width="2"/>',
  poly:  '<path d="M8 2 L14 12 L2 12 Z" fill="none" stroke="currentColor" stroke-width="2"/>',
  brush: '<rect x="9" y="2" width="5" height="5"/><rect x="3" y="7" width="5" height="5"/><rect x="8" y="9" width="4" height="4"/>',
  text:  '<path d="M3 3h10v2H9v8H7V5H3z" fill="currentColor"/>'
};
const TOOLS = [
  ['dot','Dot'], ['draw','Draw'], ['line','Line'], ['curve','Curve'], ['fill','Fill'],
  ['rect','Rectangle'], ['circle','Circle'], ['ellipse','Ellipse'], ['poly','Polygon'],
  ['brush','Grab Brush'], ['text','Text']
];
let on = localStorage.getItem(KEY) === 'dpaint';

function buildDPaintPanels() {
  const dt = document.getElementById('dpTools');
  const dp = document.getElementById('dpPalette');
  if (!dt || !dp) return;
  const canvas = document.getElementById('canvas');
  dt.innerHTML = '';
  for (const [id, glyph] of TOOLS) {
    const b = document.createElement('button');
    b.className = 'dp-btn';
    b.innerHTML = `<svg viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">${ICON[id]}</svg>`;
    b.title = glyph + ' tool';
    b.dataset.tool = id;
    b.onclick = () => {
      const t = document.querySelector(`#tools .tool[data-tool="${id}"]`);
      if (t) t.click();
    };
    dt.appendChild(b);
  }
  function syncPalette() {
    dp.innerHTML = '';
    const sw = [...document.querySelectorAll('#palette .cswatch')];
    if (!sw.length) return;
    for (let i = 0; i < sw.length; i++) {
      const b = document.createElement('button');
      b.className = 'dp-col' + (sw[i].classList.contains('fg') ? ' fg' : '') +
                    (sw[i].classList.contains('bk') ? ' bk' : '');
      b.style.background = sw[i].style.background;
      b.title = 'Colour ' + i;
      b.onclick = e => sw[i].dispatchEvent(new MouseEvent(e.shiftKey ? 'click' : 'click', { bubbles: true }));
      b.oncontextmenu = e => { e.preventDefault(); sw[i].dispatchEvent(new MouseEvent('contextmenu', { bubbles: true })); };
      dp.appendChild(b);
    }
  }
  function syncTools() {
    const active = document.querySelector('#tools .tool.active');
    const id = active ? active.dataset.tool : 'draw';
    dt.querySelectorAll('.dp-btn').forEach(b => b.classList.toggle('active', b.dataset.tool === id));
  }
  window.addEventListener('luxamiga:ui', () => { syncPalette(); syncTools(); });
  syncPalette(); syncTools();
  /* Keep right strip clear of the canvas when fitting/zooming */
  const vp = document.getElementById('viewport');
  const obs = new MutationObserver(() => {});
  obs.observe(dp, { childList: true });
}

function apply(state) {
  document.body.classList.toggle('skin-dpaint', state);
  document.querySelectorAll('.skin-toggle').forEach(b => {
    b.textContent = state ? 'Modern Skin' : 'DPaint Skin';
    b.setAttribute('aria-pressed', state ? 'true' : 'false');
  });
  if (state) buildDPaintPanels();
}

apply(on);
document.querySelectorAll('.skin-toggle').forEach(b => {
  b.addEventListener('click', () => {
    on = !on;
    localStorage.setItem(KEY, on ? 'dpaint' : 'modern');
    apply(on);
    window.dispatchEvent(new Event('resize'));
  });
});
})();
