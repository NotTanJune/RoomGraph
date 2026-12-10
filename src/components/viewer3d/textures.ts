import * as THREE from "three";

/**
 * Procedural, cached canvas textures (parquet, plaster, wood grain, fabric weave).
 * Cached by key so rebuilding the room on every edit never regenerates them —
 * they are intentionally never disposed.
 */
const cache = new Map<string, THREE.CanvasTexture>();

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

function make(key: string, size: number, draw: (g: CanvasRenderingContext2D, r: () => number) => void, color = true) {
  const hit = cache.get(key);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  draw(g, rng(hash(key)));
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  cache.set(key, t);
  return t;
}

function shade(hex: string, f: number) {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.min(1, Math.max(0, hsl.l * f)));
  return `#${c.getHexString()}`;
}

/** Herring-free straight-lay parquet: 1 texture repeat = 1 m. */
export function parquet(hex: string) {
  return make(`parquet:${hex}`, 1024, (g, r) => {
    const rows = 8; // 12.5 cm planks
    const ph = 1024 / rows;
    for (let row = 0; row < rows; row++) {
      let x = -r() * 400;
      while (x < 1024) {
        const len = 300 + r() * 420;
        const f = 0.86 + r() * 0.26;
        g.fillStyle = shade(hex, f);
        g.fillRect(x, row * ph, len, ph);
        // grain
        for (let k = 0; k < 14; k++) {
          g.strokeStyle = `rgba(40,24,10,${0.03 + r() * 0.05})`;
          g.lineWidth = 0.6 + r() * 1.4;
          const y = row * ph + r() * ph;
          g.beginPath();
          g.moveTo(x, y);
          g.bezierCurveTo(x + len * 0.3, y + (r() - 0.5) * 6, x + len * 0.7, y + (r() - 0.5) * 6, x + len, y + (r() - 0.5) * 4);
          g.stroke();
        }
        g.fillStyle = "rgba(20,12,6,0.45)";
        g.fillRect(x, row * ph, 2, ph); // butt joint
        x += len;
      }
      g.fillStyle = "rgba(20,12,6,0.35)";
      g.fillRect(0, row * ph, 1024, 1.5); // long joint
    }
  });
}

/** Subtle matte plaster / paint. 1 repeat = 2 m. */
export function plaster(hex: string) {
  return make(`plaster:${hex}`, 512, (g, r) => {
    g.fillStyle = hex;
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 9000; i++) {
      const v = r() < 0.5 ? 0 : 255;
      g.fillStyle = `rgba(${v},${v},${v},${0.015 + r() * 0.025})`;
      const s = 1 + r() * 3;
      g.fillRect(r() * 512, r() * 512, s, s);
    }
  });
}

/** Wood grain tinted to the object's colour (1 repeat ≈ one face). */
export function woodGrain(hex: string) {
  return make(`wood:${hex}`, 512, (g, r) => {
    g.fillStyle = hex;
    g.fillRect(0, 0, 512, 512);
    for (let k = 0; k < 70; k++) {
      g.strokeStyle = r() < 0.5 ? `rgba(0,0,0,${0.03 + r() * 0.07})` : `rgba(255,255,255,${0.02 + r() * 0.05})`;
      g.lineWidth = 0.8 + r() * 3;
      const y = r() * 512;
      g.beginPath();
      g.moveTo(0, y);
      for (let x = 0; x <= 512; x += 64) g.lineTo(x, y + Math.sin(x / 90 + k) * 4 + (r() - 0.5) * 3);
      g.stroke();
    }
  });
}

/** Fine woven fabric (bedding, upholstery). */
export function fabric(hex: string) {
  return make(`fabric:${hex}`, 256, (g, r) => {
    g.fillStyle = hex;
    g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 2) {
      g.fillStyle = `rgba(0,0,0,${0.02 + r() * 0.03})`;
      g.fillRect(0, y, 256, 1);
    }
    for (let x = 0; x < 256; x += 2) {
      g.fillStyle = `rgba(255,255,255,${0.015 + r() * 0.025})`;
      g.fillRect(x, 0, 1, 256);
    }
  });
}

/** Clone a cached texture with its own repeat (clones share the GPU image). */
export function repeated(t: THREE.Texture, rx: number, ry: number) {
  const c = t.clone();
  c.repeat.set(rx, ry);
  c.needsUpdate = true;
  return c;
}
