<div align="center">

# RoomGraph

**Every room, measured and ready to move.**

Turn 1–8 room photos into a measured 2D architectural floorplan and interactive 3D model, then rearrange furniture by hand or by asking in plain English.

[![Live Demo](https://img.shields.io/badge/Live%20Demo-roomgraph--three.vercel.app-e8542a?style=flat-square)](https://roomgraph-three.vercel.app)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178c6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Three.js](https://img.shields.io/badge/Three.js-WebGL-000000?style=flat-square&logo=threedotjs&logoColor=white)](https://threejs.org/)
[![Gemini API](https://img.shields.io/badge/Gemini-BYOK-4285f4?style=flat-square&logo=googlegemini&logoColor=white)](https://aistudio.google.com/apikey)
[![Bun](https://img.shields.io/badge/Bun-Runtime-fbf0df?style=flat-square&logo=bun&logoColor=14151a)](https://bun.sh/)

</div>

---

![RoomGraph split 2D floorplan and 3D model workspace](docs/preview.jpg)

## What it does

- **Multi-photo spatial reconstruction** — Drop 1–8 photos of a room from different corners (client-downscaled to 1600px JPEG) plus optional surveyor notes. Gemini runs a two-stage survey and outputs a normalized, wall-snapped, overlap-resolved 3D scene graph in meters.
- **Interactive 2D floorplan** — Architectural SVG plan view with dimension lines, clearance guides, door swing arcs, and direct manipulation: drag to move, rotate in 15° steps, resize edges, and slide windows/doors across walls.
- **Real-time 3D viewer** — Vanilla Three.js model with procedural wood grain, parquet, plaster, and woven fabric textures, automatic front-wall cutaway as you orbit, and a vertical drag handle for object height.
- **Natural-language room editing** — Ask for layout changes (*"Move the desk to the window"*, *"Add a reading chair"*). RoomGraph diffs the scene graph, resolves collisions, highlights added and modified items, and records a new version.
- **Layout insights & checks** — Live floor area, volume, occupancy ratio, glazing area, inventory breakdown, and spatial warnings (overlaps, out-of-bounds pieces, blocked door swings, obstructed windows).
- **AI architectural & photoreal renders** — Generate clean top-down architectural floorplan sheets or photorealistic interior views reflecting your edited layout, anchored to your original room photos.
- **Version history & JSON portability** — Every analysis, manual save, AI edit, and restore is versioned; export or import validated `.scene.json` files anytime.

## Privacy & Bring Your Own Key

RoomGraph runs **100% client-side** — there is no backend server storing your room photos or API key:

1. Click **Add API key** in the top bar and paste your [Google AI Studio](https://aistudio.google.com/apikey) Gemini key.
2. Choose **Remember in browser** (`localStorage`) or **This tab only** (`sessionStorage`, cleared when you close the tab).
3. Your key is verified directly against `https://generativelanguage.googleapis.com` over HTTPS and never touches any third-party server.
4. Rooms, photos, version history, and renders are stored privately in your browser's **IndexedDB**.

Default models (`gemini-3.5-flash` for spatial vision/editing and `gemini-nano-banana-3` for renders) can be customized under **Model settings** inside the API key dialog.

## Scene coordinate system

Both the 2D SVG plan and 3D WebGL scene share one deterministic metric coordinate frame:

```text
           North (-z)
        ┌──────────────┐
        │              │
West    │   (0, 0)     │  East
(-x)    │ floor center │  (+x)
        │              │
        └──────────────┘
           South (+z)
```

- Units are **meters**; `y` is up (`y = 0` sits on the floor); `rotationY` is in radians (`0` faces south).
- Every AI output and imported JSON file passes through Zod normalization (`src/lib/scene-engine.ts`) and wall-snap / collision resolution (`src/lib/layout.ts`).

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Arrow keys` | Nudge selected object by 5 cm (`Shift` for 25 cm) |
| `R` / `Shift+R` | Rotate selected object ±15° |
| `Delete` / `Backspace` | Remove selected object |
| `⌘Z` / `Ctrl+Z` | Undo |
| `Esc` | Deselect |

## Local development

Requires [Bun](https://bun.sh/).

```bash
git clone https://github.com/NotTanJune/RoomGraph.git
cd RoomGraph
bun install
bun run dev
```

Typecheck and production build:

```bash
bun run typecheck
bun run build
```

## Tech stack

- **Frontend:** React 19, TypeScript 5.9, Vite 7, Tailwind CSS 4, Radix UI, Wouter, TanStack Query
- **3D & 2D:** Vanilla Three.js (`OrbitControls`, `RoomEnvironment`, procedural canvas textures) + custom interactive SVG drafting canvas
- **AI:** `@google/genai` (structured JSON output + image generation directly from browser)
- **Storage & Validation:** IndexedDB (`Blob` image store) + Zod 4 schema normalization
- **Deploy:** Static Vercel build with strict CSP, HSTS, `X-Frame-Options: DENY`, and `Referrer-Policy: no-referrer`
