/* Luxamiga — Amiga palettes, screen modes and built-in Deluxe Paint brushes
 * Palette data derived from PyDPainter (mriale/PyDPainter, GPLv3), libs/config.py.
 */
(function () {
'use strict';

/* Classic Amiga OCS/ECS 32-colour Workbench/Deluxe Paint default palette (RGB 0-255) */
const AMIGA32 = [
  [0,0,0], [224,192,160], [224,0,0], [160,0,0], [208,128,0], [240,224,0],
  [128,240,0], [0,128,0], [0,196,96], [0,208,208], [0,160,240], [0,112,192],
  [0,0,240], [112,0,240], [192,0,224], [198,0,128], [96,32,0], [224,80,32],
  [160,80,32], [240,192,160], [48,48,48], [64,64,64], [80,80,80], [96,96,96],
  [112,112,112], [128,128,128], [144,144,144], [160,160,160], [192,192,192],
  [208,208,208], [224,224,224], [240,240,240]
];

/* Extra Half-Bright: 32 base + 32 half-brightness */
function ehb(p32) {
  const p = p32.slice(0, 32);
  for (let i = 0; i < 32; i++) p.push([p[i][0] >> 1, p[i][1] >> 1, p[i][2] >> 1]);
  return p;
}

/* 256-colour palette = 32 Amiga base + Windows 216 web-safe cube + greys/primaries */
function amiga256() {
  const p = AMIGA32.slice();
  for (let r = 0; r < 6; r++)
    for (let g = 0; g < 6; g++)
      for (let b = 0; b < 6; b++)
        p.push([r * 51, g * 51, b * 51]);
  while (p.length < 256) p.push([0, 0, 0]);
  p[246] = [255,251,240]; p[247] = [160,160,164]; p[248] = [128,128,128];
  p[249] = [255,0,0]; p[250] = [0,255,0]; p[251] = [255,255,0];
  p[252] = [0,0,255]; p[253] = [255,0,255]; p[254] = [0,255,255]; p[255] = [255,255,255];
  return p;
}

/* Amiga 4096-colour RGB4 -> RGB8 helper (each channel 0..15) */
function rgb4(r, g, b) { return [r * 17, g * 17, b * 17]; }

/* Deluxe Paint classic 32-colour "rainbow" / DPaint III palette approximations */
const DPAINT32 = [
  [0,0,0], [255,255,255], [238,204,170], [204,136,102], [170,102,68], [136,68,34],
  [255,0,0], [204,0,0], [153,0,0], [255,102,0], [204,68,0], [255,204,0],
  [204,153,0], [153,102,0], [204,255,0], [153,204,0], [102,153,0], [0,204,0],
  [0,153,0], [0,102,0], [0,255,153], [0,204,102], [0,153,68], [0,255,255],
  [0,204,204], [0,153,153], [0,153,255], [0,102,204], [0,68,153], [102,0,255],
  [68,0,170], [204,0,153]
];

/* 16-colour Amiga "King Tut" style earth palette */
const EARTH16 = [
  [0,0,0], [17,17,17], [51,34,34], [85,51,34], [119,68,51], [153,102,68],
  [187,136,102], [221,187,153], [255,221,187], [68,17,17], [136,34,17],
  [204,68,34], [153,136,34], [204,170,68], [68,119,68], [102,153,102]
];

const PALETTES = [
  { name: 'Amiga Workbench 32', rgb: AMIGA32, ehb: true },
  { name: 'Amiga 32 + EHB (64)', rgb: ehb(AMIGA32), ehb: true },
  { name: 'Amiga 256', rgb: amiga256(), ehb: false },
  { name: 'Deluxe Paint 32', rgb: DPAINT32, ehb: true },
  { name: 'Earth 16', rgb: EARTH16, ehb: false }
];

/* Screen modes from PyDPainter libs/displayinfo.py — CAMG, size, page size, pixel aspect */
const SCREEN_MODES = [
  { name: 'Lo-Res NTSC 320×200',  camg: 0x00011000, w: 320, h: 200, aspect: 0.909090909090909, monitor: 'NTSC' },
  { name: 'Med-Res NTSC 640×200', camg: 0x00019000, w: 640, h: 200, aspect: 0.454545454545455, monitor: 'NTSC' },
  { name: 'Interlace NTSC 320×400', camg: 0x00011004, w: 320, h: 400, aspect: 1.81818181818182, monitor: 'NTSC' },
  { name: 'Hi-Res NTSC 640×400',  camg: 0x00019004, w: 640, h: 400, aspect: 0.909090909090909, monitor: 'NTSC' },
  { name: 'Lo-Res PAL 320×256',   camg: 0x00021000, w: 320, h: 256, aspect: 1.09259259259259, monitor: 'PAL' },
  { name: 'Med-Res PAL 640×256',  camg: 0x00029000, w: 640, h: 256, aspect: 0.546296296296296, monitor: 'PAL' },
  { name: 'Interlace PAL 320×512', camg: 0x00021004, w: 320, h: 512, aspect: 2.18518518518519, monitor: 'PAL' },
  { name: 'Hi-Res PAL 640×512',   camg: 0x00029004, w: 640, h: 512, aspect: 1.09259259259259, monitor: 'PAL' },
  { name: 'VGA 320×200',          camg: 0x00031000, w: 320, h: 200, aspect: 0.909090909090909, monitor: 'VGA' },
  { name: 'Web 320×180',          camg: 0x00041001, w: 320, h: 180, aspect: 1, monitor: 'Web' }
];

/* 10 built-in DPaint brushes (circle1..4, square2..5, spray2..3) as bitmaps */
function brushFromRows(rows) {
  const h = rows.length, w = rows[0].length;
  const bits = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) bits[y * w + x] = rows[y][x] === '#' ? 1 : 0;
  return { w, h, bits };
}
const BRUSHES = [
  { name: 'Dot (1×1)', ...brushFromRows(['#']) },
  { name: 'Circle 3×3', ...brushFromRows(['.#.', '###', '.#.']) },
  { name: 'Circle 5×5', ...brushFromRows(['.###.', '#####', '#####', '#####', '.###.']) },
  { name: 'Circle 7×7', ...brushFromRows(['..###..', '.#####.', '#######', '#######', '#######', '.#####.', '..###..']) },
  { name: 'Square 2×2', ...brushFromRows(['##', '##']) },
  { name: 'Square 3×3', ...brushFromRows(['###', '###', '###']) },
  { name: 'Square 4×4', ...brushFromRows(['####', '####', '####', '####']) },
  { name: 'Square 5×5', ...brushFromRows(['#####', '#####', '#####', '#####', '#####']) },
  { name: 'Spray 5×5', ...brushFromRows(['#.#.#', '.....', '#.#.#', '.....', '#.#.#']) },
  { name: 'Spray 9×7', ...brushFromRows(['#..#..#..', '.........', '..#.#.#..', '.........', '#..#..#..', '.........', '..#.#.#..']) }
];

/* 16 8×8 dither patterns (each row is an 8-bit mask, MSB = leftmost pixel) */
const PATTERNS = [
  [0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00], /* solid */
  [0xaa,0x55,0xaa,0x55,0xaa,0x55,0xaa,0x55], /* 50% checker */
  [0x88,0x44,0x22,0x11,0x88,0x44,0x22,0x11], /* 25% diagonal */
  [0x11,0x22,0x44,0x88,0x11,0x22,0x44,0x88],
  [0x80,0x00,0x00,0x00,0x80,0x00,0x00,0x00], /* 12.5% dense */
  [0x20,0x00,0x00,0x00,0x20,0x00,0x00,0x00],
  [0x08,0x00,0x00,0x00,0x08,0x00,0x00,0x00],
  [0x02,0x00,0x00,0x00,0x02,0x00,0x00,0x00],
  [0xf0,0xf0,0xf0,0xf0,0x00,0x00,0x00,0x00], /* horizontal bands */
  [0xcc,0xcc,0xcc,0xcc,0x33,0x33,0x33,0x33],
  [0xaa,0xaa,0x55,0x55,0xaa,0xaa,0x55,0x55],
  [0x80,0x40,0x20,0x10,0x08,0x04,0x02,0x01], /* diagonal lines */
  [0x01,0x02,0x04,0x08,0x10,0x20,0x40,0x80],
  [0x88,0x88,0x88,0x88,0x88,0x88,0x88,0x88], /* vertical stripes */
  [0x44,0x44,0x44,0x44,0x44,0x44,0x44,0x44],
  [0x22,0x22,0x22,0x22,0x22,0x22,0x22,0x22]
];

window.LA_DATA = {
  PALETTES, SCREEN_MODES, BRUSHES, PATTERNS,
  AMIGA32, AMIGA256: amiga256(), ehb, rgb4
};
})();
