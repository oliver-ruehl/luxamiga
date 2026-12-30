# Luxamiga — Amiga Pixel Studio

**An Amiga / Deluxe Paint–inspired pixel art studio that runs entirely in your browser.**
No install, no account, no server-side rendering — just open a tab and paint in 32, 64 EHB or 256 AGA colours.

Live demo: **https://tools.packologe.de/luxamiga/**

![Luxamiga editor with Tut Ench Amun](screenshots/editor.png)

> A homage to *Deluxe Paint* and the iconic *Tut Ench Amun* demo image by Avril Harrison (Electronic Arts, 1986).

## Screenshots

| Editor | Image Converter |
| :-- | :-- |
| ![Luxamiga editor](screenshots/editor.png) | ![Luxamiga converter](screenshots/converter.png) |

---

## Why Luxamiga?

Classic Amiga graphics had a character all their own: 12-bit OCS/ECS colour, half-bright palettes,
AGA's 256-colour depth, interlaced screen modes, and the unmistakable 1.2x pixel aspect.
Luxamiga brings those constraints — and that feel — into a clean, modern browser UI:

- **Historically accurate palettes**: Amiga Workbench / Deluxe Paint 32, Amiga EHB 64,
  Deluxe Paint IV 32 (Lospec `dpaint-32c`), and the canonical PyDPainter AGA 256.
  Switching a palette selects its native colour depth automatically.
- **10 authentic Amiga screen modes**: Lo-Res / Hi-Res, PAL / NTSC, interlaced,
  plus an optional Amiga pixel-aspect toggle.
- **Indexed-colour engine**: 2–256 colours, editable palette, 16 classic 8x8 dither patterns,
  solid / pattern / gradient fills, 5 drawing modes (Color, Matte, Replace, Blend, Smooth),
  5 symmetry modes, and 256 levels of undo/redo.
- **Deluxe Paint tools**: Dot, Draw, Line, Curve, Flood Fill, Rectangle, Circle, Ellipse,
  Polygon, Grab Brush, and Text — with live shape previews that *are* the committed pixels.
- **Animation**: up to 48 frames, onion skin, frame preview, animated GIF89a export,
  and IFF/ILBM/ANIM5 read/write.
- **Real Amiga file formats**: IFF/ILBM (including HAM and EHB), ANIM5/DLTA deltas,
  PNG, and animated GIF — verified against real PyDPainter sample files with pixel-perfect round-trips.

## Image Import & Converter

Drop a PNG, JPEG, GIF, WebP, BMP, IFF/ILBM or ANIM onto the editor (`Ctrl+O`), or send it
through the standalone **Image Converter** (`convert.html`): OKLab / YUV / RGB quantization,
Bayer 2x2 / 4x4 / 8x8 dithering, brightness / contrast / saturation, custom palettes,
and one-click **Open in Editor**.

## Share & Save

- **Per-artwork server IDs**: every **Server Save** (or **Share Link**) creates its own
  immutable 8-hex ID in `data/shares/<id>.json` and puts `?id=<8hex>` in the URL — so
  multiple visitors never overwrite each other's artwork. No login; **the URL is the identity**
  and is never silently reset.
- **My Saves** dropdown lists the IDs created in this browser (stored in `localStorage`) for
  one-click reload; **Server Load** restores the URL's ID (or your most recent save, with a
  fallback to the legacy `luxamiga.iff` slot).
- **Owner tokens per browser**: a random token in `localStorage` is hashed (`SHA-256`) into
  `owner_hash` in the share JSON. Only its creator can overwrite or delete that saved ID
  (**Delete Save** button); public `?id=` links remain readable by anyone.
- **Live Paint**: click **Live Paint** (or open `?room=<8hex>`) to paint together in real time.
  A dependency-free Node WebSocket server (`collab/server.js` on `tools.packologe.de/ws`)
  holds the authoritative 320×200 indexed buffer, syncs pixel deltas, palette changes and
  live peer cursors, and snapshots each room to `data/live/<room>.bin`.
- Explicit **Save IFF**, **Save PNG**, **Save GIF**, **Server Save** and **Share Link** buttons.

## Quick keys

| Key | Action |
| :-- | :-- |
| `S D V Q F R C E W B T` | Dot · Draw · Line · Curve · Fill · Rect · Circle · Ellipse · Polygon · Grab Brush · Text |
| `Shift` + drag | Snap Draw/Line to straight line (H/V/45°), square rect, filled shape |
| `Q` (Curve) | Click start, click end, move/drag to bend, click to finish (`Esc` cancels) |
| `W` (Polygon) | Click vertices, `Enter` or double-click to finish (`Esc` cancels) |
| `+` / `-` / `.` | Brush size / 1 px dot |
| `[` `]` `,` | Prev / next colour / pick colour from canvas |
| `F1 F2 F3 F6 F8` | Matte · Color · Replace · Blend · Smooth |
| `G K U` | Grid · Clear frame · Undo |
| `→` / `←` (or `PgUp` / `PgDn`) | Next / previous frame |
| `Ctrl+O` / `Ctrl+S` | Import image / server save |
| `Ctrl+Shift+I / P / G` | Save IFF / PNG / GIF |

## Tech

Pure HTML / CSS / JavaScript + a small PHP storage endpoint (`api.php`).
No build step, no dependencies, no CDN. Written as an independent sibling to
[Creapix64](https://github.com/oliver-ruehl/creapix64) (the C64 pixel studio).

Palette data and IFF codecs follow the canonical tables from
[PyDPainter](https://github.com/mriale/PyDPainter) and Lospec's `dpaint-32c`.

## About

Luxamiga began as a browser-based homage to Electronic Arts' *Deluxe Paint* (1985) and the
legendary *Tut Ench Amun* demo image by Avril Harrison. Where its sibling
[Creapix64](https://github.com/oliver-ruehl/creapix64) recreates the C64's 16-colour VIC-II
world, Luxamiga explores the Amiga's richer 12-bit OCS/ECS palette, Extra Half-Bright mode,
and 256-colour AGA depth — while keeping the same idea: historically faithful constraints,
a fast indexed-colour canvas, and files you can actually open in emulators and on real hardware.

The palette tables and IFF/ILBM/ANIM codecs follow the canonical references from
[PyDPainter](https://github.com/mriale/PyDPainter) and Lospec's `dpaint-32c`; every shipped
palette is a documented historical Amiga/Deluxe Paint palette, not an invented one.
The app is deliberately self-contained: no build tooling, no CDN, no login, no tracking.
Drawings are saved through a small PHP endpoint to the operator's Uberspace host and can be
shared with a short `?id=<8hex>` URL.

Made for everyone who still remembers the smell of a floppy disk and the glow of a 1084S monitor.

## Part of Packologe Park

See also [Packologe Park](https://tools.packologe.de/) — hiking apps and retro pixel studios.
