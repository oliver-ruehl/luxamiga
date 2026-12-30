/* Luxamiga — authentic Deluxe Paint I skin toggle (persisted) */
(function () {
'use strict';
const KEY = 'luxamiga_skin';
const TOOLS = [
  ['dot','·'], ['draw','/'], ['line','╱'], ['curve','∿'], ['fill','▧'],
  ['rect','□'], ['circle','○'], ['ellipse','▭'], ['poly','△'],
  ['brush','✥'], ['text','A']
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
    b.textContent = glyph;
    b.title = id + ' tool';
    b.dataset.tool = id;
    b.onclick = () => {
      const t = [...document.querySelectorAll('#tools .tool')].find(x => x.textContent.toLowerCase() === id);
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
    const id = active ? active.textContent.trim().toLowerCase() : 'draw';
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
