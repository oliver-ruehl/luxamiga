/* Luxamiga — Amiga Deluxe Paint skin toggle (persisted) */
(function () {
'use strict';
const KEY = 'luxamiga_skin';
function apply(on) {
  document.body.classList.toggle('skin-dpaint', on);
  document.querySelectorAll('.skin-toggle').forEach(b => {
    b.textContent = on ? 'Modern Skin' : 'DPaint Skin';
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
}
let on = localStorage.getItem(KEY) === 'dpaint';
apply(on);
document.querySelectorAll('.skin-toggle').forEach(b => {
  b.addEventListener('click', () => {
    on = !on;
    localStorage.setItem(KEY, on ? 'dpaint' : 'modern');
    apply(on);
  });
});
})();
