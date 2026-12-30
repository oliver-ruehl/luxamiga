/* Luxamiga — donation heart (PayPal hosted button, same endpoint as poitopack) */
(function () {
'use strict';
const btn = document.getElementById('donateBtn');
const slot = document.getElementById('paypal-container-3K6URLWRGBZY8');
if (!btn || !slot) return;

const CLIENT_ID = 'BAAhXuvBPFSBl7MQ2h-sSBiTqMpxfrxYsIg9K4dRPQ0a-HdogVo_DTF5k5Fn8BPAiu7nf5FZRUEKYKsSws';
const HOSTED_ID = '3K6URLWRGBZY8';
const HEART_PATH = 'M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z';
let loaded = false, loading = false;

function position() {
  const r = btn.getBoundingClientRect();
  const w = slot.getBoundingClientRect().width || Math.min(460, innerWidth - 40);
  slot.style.top = Math.round(r.bottom + 10) + 'px';
  slot.style.left = Math.max(8, Math.min(Math.round(r.left - 40), innerWidth - Math.round(w) - 8)) + 'px';
  slot.style.right = 'auto';
}
function render() {
  if (!window.paypal || !paypal.HostedButtons) return;
  slot.innerHTML = '';
  try { paypal.HostedButtons({ hostedButtonId: HOSTED_ID }).render('#paypal-container-3K6URLWRGBZY8'); }
  catch (e) { slot.innerHTML = '<p class="paypal-msg">Donation button could not be loaded.</p>'; }
}
function open() {
  slot.hidden = false;
  position();
  btn.setAttribute('aria-expanded', 'true');
  if (loaded) { render(); return; }
  if (loading) return;
  loading = true;
  const s = document.createElement('script');
  s.src = 'https://www.paypal.com/sdk/js?client-id=' + encodeURIComponent(CLIENT_ID) +
          '&components=hosted-buttons&disable-funding=venmo,paylater&currency=EUR';
  s.onload = () => { loaded = true; loading = false; render(); };
  s.onerror = () => { loading = false; slot.innerHTML = '<p class="paypal-msg">PayPal could not be loaded.</p>'; };
  document.head.appendChild(s);
}
function close() {
  slot.hidden = true;
  slot.innerHTML = '';
  btn.setAttribute('aria-expanded', 'false');
}
btn.addEventListener('click', e => { e.stopPropagation(); slot.hidden ? open() : close(); });
document.addEventListener('click', e => { if (!slot.hidden && !slot.contains(e.target)) close(); });
window.addEventListener('resize', () => { if (!slot.hidden) position(); });

/* On hover, small hearts float up from the heart button */
function emit() {
  const h = document.createElement('span');
  h.className = 'heart-float';
  h.setAttribute('aria-hidden', 'true');
  h.style.setProperty('--hs', (8 + Math.round(Math.random() * 5)) + 'px');
  h.style.setProperty('--hd', (900 + Math.round(Math.random() * 500)) + 'ms');
  const a = Math.random() * Math.PI * 2, d = 24 + Math.round(Math.random() * 20);
  h.style.setProperty('--hx', Math.round(Math.cos(a) * d) + 'px');
  h.style.setProperty('--hy', Math.round(Math.sin(a) * d) + 'px');
  h.style.setProperty('--hr', (Math.round(Math.random() * 80) - 40) + 'deg');
  h.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + HEART_PATH + '"/></svg>';
  h.addEventListener('animationend', () => h.remove());
  btn.appendChild(h);
}
btn.addEventListener('mouseenter', () => { emit(); setTimeout(emit, 120); setTimeout(emit, 260); });
})();
