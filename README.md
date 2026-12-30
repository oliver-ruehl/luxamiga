# Luxamiga — Amiga Pixel Studio

A browser-based Deluxe Paint / Amiga pixel art editor, independently ported from the
ideas and formats of [PyDPainter](https://github.com/mriale/PyDPainter) (GPLv3).
Luxamiga is a separate application from Creapix64 (C64 Koala) — different palette
depth, screen modes, coordinate model, file codecs and UI.

Live: `https://tools.packologe.de/luxamiga/`
Converter: `https://tools.packologe.de/luxamiga/convert.html`

## Features

- **Amiga colour depth**: 2, 4, 8, 16, 32, 64 (Extra Half-Bright) or 256 (AGA) colours,
  editable palette, 4 historically accurate Amiga/Deluxe Paint palettes:
  Amiga Workbench / Deluxe Paint 32 & EHB 64 and AGA 256 (PyDPainter's canonical
  `get_default_palette`), plus Deluxe Paint IV 32 (Lospec `dpaint-32c`).
  Switching a palette auto-selects its native colour depth (32 / 64 / 256).
- **Screen formats**: Lo/Med/Interlace/Hi-Res, NTSC/PAL, VGA, Web — with authentic
  non-square Amiga pixel aspect ratio toggle.
- **Tools**: Dot, Draw, Line, Curve, Fill, Rectangle, Circle, Ellipse, Polygon,
  Grab Brush, Text — with live shape preview, filled variants, Shift constraint.
- **Deluxe Paint features**: 10 built-in brushes + custom grabbed brushes, 16 dither
  patterns, gradient & pattern fills, drawing modes (Color/Matte/Replace/Blend/Smooth),
  symmetry (Mirror X/Y, 4-way, Tile), grid, onion skin, 256-level undo/redo.
- **Animation**: up to 48 frames, delay setting, animated preview overlay, animated GIF export.
- **Image import**: drag & drop or **Import Image** — PNG, JPEG, GIF, WebP, BMP,
  IFF/ILBM, ANIM; screen-format-aware quantization to the active palette.
- **Standalone Image Converter** (`convert.html`): OKLab/YUV/RGB quantization,
  Bayer 2×2/4×4/8×8 dithering, brightness/contrast/saturation, custom palette,
  IFF/PNG download and "Open in Editor →".
- **File formats**: Amiga IFF/ILBM (1–8 bitplanes, PackBits compression, BMHD/CMAP/CAMG/CRNG),
  ANIM5, PNG, animated GIF89a.
- **Server persistence & sharing**: `api.php` with `flock` + atomic rename; short
  `?id=<8hex>` share links that preserve URL identity, no login required.
- **Donation heart**: PayPal hosted button matching poitopack.

## Shortcuts

| Key | Action |
| :-- | :-- |
| S / D / V / Q / F | Dot / Draw / Line / Curve / Fill |
| R / C / E / W / B / T | Rectangle / Circle / Ellipse / Polygon / Brush / Text |
| Filled shapes checkbox | Fill interiors of rectangle/circle/ellipse/polygon (auto-enabled for pattern/gradient fills) |
| Shift + drag | Constrain line/rectangle, filled shape |
| `+` / `-` / `.` | Brush size / 1px dot |
| `[` / `]` / `,` | Prev / next colour / pick colour from canvas |
| F1 / F2 / F3 / F6 / F8 | Matte / Color / Replace / Blend / Smooth |
| G / K / U | Grid / Clear frame / Undo |
| PgUp / PgDn | Next / previous frame |
| Ctrl+Z / Ctrl+Y | Undo / redo |
| Ctrl+O / Ctrl+S | Import image / server save |
| Ctrl+Shift+I / P / G | Save IFF / PNG / GIF |

## API

- `GET api.php?get=luxamiga.iff|luxamiga.png|settings.json|list`
- `POST api.php` with `{"name":"luxamiga.iff","data":"<base64>"}`
- `GET api.php?share=<8hex>` — load shared IFF + palette
- `POST api.php` with `{"share":"<base64 IFF>","palette":0..4}` → `{"id":"<8hex>"}`

Palette/screen-mode data derived from PyDPainter (Copyright Mark Riale, GPLv3).
