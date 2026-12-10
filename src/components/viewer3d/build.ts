import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { Opening, SceneGraph, SceneObject } from "@/types/room";
import { fabric, parquet, plaster, repeated, woodGrain } from "./textures";

export const WALL_T = 0.1;

function col(c: string, fallback = "#9aa0a8") {
  try {
    return new THREE.Color(c);
  } catch {
    return new THREE.Color(fallback);
  }
}
const hex = (c: THREE.Color) => `#${c.getHexString()}`;

type MatOpts = Partial<THREE.MeshPhysicalMaterialParameters>;

function mat(color: THREE.Color | string, opts: MatOpts = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0, ...(opts as THREE.MeshStandardMaterialParameters) });
}
/** Painted / lacquered wood with visible grain. */
function wood(c: THREE.Color, rough = 0.55) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, map: repeated(woodGrain(hex(c)), 1, 1), roughness: rough });
  m.map!.userData.owned = true;
  return m;
}
/** Soft woven fabric with sheen (bedding, upholstery). */
function cloth(c: THREE.Color) {
  const m = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, map: repeated(fabric(hex(c)), 3, 3), roughness: 0.92,
    sheen: 0.6, sheenRoughness: 0.8, sheenColor: c.clone().lerp(new THREE.Color("#ffffff"), 0.5),
  });
  m.map!.userData.owned = true;
  return m;
}
const metal = (c = "#2b2d31") => mat(c, { roughness: 0.35, metalness: 0.85 });

function add(g: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) {
  const mesh = new THREE.Mesh(geo, m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  g.add(mesh);
  return mesh;
}
const box = (g: THREE.Object3D, w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) =>
  add(g, new THREE.BoxGeometry(Math.max(w, 0.005), Math.max(h, 0.005), Math.max(d, 0.005)), m, x, y, z);
const rbox = (g: THREE.Object3D, w: number, h: number, d: number, r: number, m: THREE.Material, x: number, y: number, z: number) => {
  const rr = Math.max(0.002, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001));
  return add(g, new RoundedBoxGeometry(Math.max(w, 0.01), Math.max(h, 0.01), Math.max(d, 0.01), 3, rr), m, x, y, z);
};
const cyl = (g: THREE.Object3D, rt: number, rb: number, h: number, m: THREE.Material, x: number, y: number, z: number, seg = 24) =>
  add(g, new THREE.CylinderGeometry(rt, rb, h, seg), m, x, y, z);

function legs(g: THREE.Object3D, w: number, d: number, h: number, m: THREE.Material, inset = 0.05, r = 0.02) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(g, r, r * 0.8, h, m, sx * (w / 2 - inset), h / 2, sz * (d / 2 - inset), 12);
}

export function buildObject(o: SceneObject): THREE.Group {
  const g = new THREE.Group();
  const base = col(o.color);
  const dark = base.clone().multiplyScalar(0.6);
  const W = Math.max(o.width, 0.05), D = Math.max(o.depth, 0.05), H = Math.max(o.height, 0.01);
  switch (o.category) {
    case "bed": {
      const frameH = Math.min(0.3, H * 0.45);
      const mattH = Math.min(0.24, Math.max(0.12, H - frameH));
      const frame = wood(new THREE.Color("#6b4f3a"));
      rbox(g, W + 0.06, frameH, D + 0.06, 0.02, frame, 0, frameH / 2, 0);
      rbox(g, W + 0.06, Math.max(H, frameH + mattH) + 0.35, 0.07, 0.02, frame, 0, (Math.max(H, frameH + mattH) + 0.35) / 2, -D / 2 - 0.035);
      rbox(g, W, mattH, D, 0.05, mat("#f4f1ea", { roughness: 0.95 }), 0, frameH + mattH / 2, 0);
      // duvet covering the lower 70% and draping over the sides
      const duvet = cloth(base);
      rbox(g, W + 0.04, 0.07, D * 0.7, 0.03, duvet, 0, frameH + mattH + 0.02, D * 0.15 + 0.01);
      rbox(g, 0.03, mattH * 0.9, D * 0.7, 0.012, duvet, -W / 2 - 0.02, frameH + mattH * 0.55, D * 0.15 + 0.01);
      rbox(g, 0.03, mattH * 0.9, D * 0.7, 0.012, duvet, W / 2 + 0.02, frameH + mattH * 0.55, D * 0.15 + 0.01);
      const pillow = cloth(new THREE.Color("#f7f4ee"));
      const n = W > 1.2 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const px = n === 1 ? 0 : (i === 0 ? -1 : 1) * W * 0.24;
        rbox(g, n === 1 ? W * 0.7 : W * 0.42, 0.13, 0.4, 0.06, pillow, px, frameH + mattH + 0.06, -D / 2 + 0.27);
      }
      break;
    }
    case "desk":
    case "table": {
      const t = 0.035;
      const top = wood(base, 0.45);
      rbox(g, W, t, D, 0.008, top, 0, H - t / 2, 0);
      if (o.category === "desk") {
        const leg = wood(dark);
        box(g, 0.03, H - t, D * 0.9, leg, -W / 2 + 0.03, (H - t) / 2, 0);
        box(g, 0.03, H - t, D * 0.9, leg, W / 2 - 0.03, (H - t) / 2, 0);
        box(g, W - 0.06, 0.25, 0.015, leg, 0, H - t - 0.15, -D / 2 + 0.04);
      } else {
        legs(g, W, D, H - t, wood(dark), 0.06, 0.022);
      }
      break;
    }
    case "chair": {
      const seat = Math.min(0.47, H * 0.55);
      const up = cloth(base);
      rbox(g, W * 0.9, 0.07, D * 0.85, 0.025, up, 0, seat, 0.02);
      rbox(g, W * 0.86, Math.max(0.1, H - seat - 0.05), 0.06, 0.025, up, 0, seat + (H - seat) / 2 + 0.03, -D / 2 + 0.06);
      if (W < 0.75 && D < 0.75) {
        // office chair: gas lift + 5-star base
        const m = metal();
        cyl(g, 0.025, 0.025, seat - 0.08, m, 0, (seat - 0.08) / 2 + 0.05, 0, 12);
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          const arm = box(g, 0.28, 0.03, 0.04, m, Math.cos(a) * 0.14, 0.05, Math.sin(a) * 0.14);
          arm.rotation.y = -a;
          add(g, new THREE.SphereGeometry(0.025, 10, 8), m, Math.cos(a) * 0.27, 0.025, Math.sin(a) * 0.27);
        }
      } else {
        legs(g, W * 0.9, D * 0.85, seat - 0.035, wood(dark), 0.04, 0.016);
      }
      break;
    }
    case "sofa": {
      const seat = H * 0.48;
      const up = cloth(base);
      rbox(g, W, seat * 0.55, D, 0.04, up, 0, seat * 0.275 + 0.06, 0);
      rbox(g, W - 0.3, seat * 0.45, D * 0.72, 0.06, up, 0, seat * 0.55 + seat * 0.225 + 0.06, D * 0.12);
      rbox(g, W - 0.1, H - seat + 0.05, D * 0.25, 0.06, up, 0, seat + (H - seat) / 2 - 0.02, -D / 2 + D * 0.125);
      rbox(g, 0.16, H * 0.68, D, 0.05, up, -W / 2 + 0.08, (H * 0.68) / 2 + 0.03, 0);
      rbox(g, 0.16, H * 0.68, D, 0.05, up, W / 2 - 0.08, (H * 0.68) / 2 + 0.03, 0);
      legs(g, W, D, 0.06, metal("#3a3a3a"), 0.08, 0.015);
      break;
    }
    case "bookshelf": {
      const t = 0.022;
      const m = wood(base);
      box(g, t, H, D, m, -W / 2 + t / 2, H / 2, 0);
      box(g, t, H, D, m, W / 2 - t / 2, H / 2, 0);
      box(g, W, H, 0.008, wood(dark), 0, H / 2, -D / 2 + 0.004);
      const n = Math.max(1, Math.round(H / 0.36));
      const bookCols = ["#a4493a", "#2f4a6b", "#d9b26a", "#5d6e58", "#e8e2d4", "#3b3b3b"];
      for (let i = 0; i <= n; i++) {
        const y = (i / n) * (H - t) + t / 2;
        box(g, W - t * 2, t, D, m, 0, y, 0);
        if (i < n && H > 0.3) {
          const shelfH = (H - t) / n;
          let x = -W / 2 + t + 0.02;
          let k = i * 7;
          while (x < W / 2 - t - 0.06) {
            const bw = 0.025 + ((k * 37) % 5) * 0.007;
            const bh = shelfH * (0.55 + ((k * 13) % 4) * 0.08);
            if ((k * 11) % 9 !== 0) box(g, bw, bh, D * 0.78, mat(bookCols[k % bookCols.length], { roughness: 0.8 }), x + bw / 2, y + t / 2 + bh / 2, 0.01);
            x += bw + 0.003;
            k++;
          }
        }
      }
      break;
    }
    case "wardrobe": {
      const m = wood(base, 0.5);
      rbox(g, W, H, D, 0.01, m, 0, H / 2, 0);
      box(g, 0.004, H * 0.96, 0.004, mat(hex(dark)), 0, H / 2, D / 2 + 0.002);
      const hm = metal("#8d8f93");
      box(g, 0.012, 0.25, 0.025, hm, -0.04, H * 0.52, D / 2 + 0.013);
      box(g, 0.012, 0.25, 0.025, hm, 0.04, H * 0.52, D / 2 + 0.013);
      break;
    }
    case "lamp": {
      const r = Math.min(W, D) / 2;
      const m = metal("#2e2e2e");
      cyl(g, r * 0.55, r * 0.6, 0.025, m, 0, 0.0125, 0);
      cyl(g, 0.01, 0.01, H * 0.8, m, 0, H * 0.4, 0, 8);
      const shade = new THREE.MeshStandardMaterial({ color: base, emissive: new THREE.Color("#ffcf8a"), emissiveIntensity: 0.8, roughness: 0.9, side: THREE.DoubleSide, transparent: true, opacity: 0.92 });
      cyl(g, r * 0.6, r, H * 0.22, shade, 0, H - H * 0.11, 0, 32).castShadow = false;
      const light = new THREE.PointLight(0xffc27a, 1.2, 4, 2);
      light.position.set(0, H * 0.82, 0);
      g.add(light);
      break;
    }
    case "plant": {
      const r = Math.min(W, D) / 2;
      const potH = Math.min(H * 0.32, 0.4);
      cyl(g, r * 0.7, r * 0.52, potH, mat("#c9c3b8", { roughness: 0.6 }), 0, potH / 2, 0, 32);
      const leaf = mat(base, { roughness: 0.6, side: THREE.DoubleSide });
      const fh = H - potH;
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2 + i;
        const lh = fh * (0.45 + ((i * 7) % 5) * 0.11);
        const l = add(g, new THREE.SphereGeometry(1, 10, 6), leaf, Math.cos(a) * r * 0.35, potH + lh * 0.55, Math.sin(a) * r * 0.35);
        l.scale.set(r * 0.28, lh * 0.5, r * 0.08);
        l.rotation.set(Math.sin(a) * 0.4, -a, Math.cos(a) * 0.4);
      }
      break;
    }
    case "rug": {
      const m = cloth(base);
      const mesh = box(g, W, Math.max(H, 0.012), D, m, 0, Math.max(H, 0.012) / 2, 0);
      mesh.castShadow = false;
      break;
    }
    case "tv": {
      const screen = mat("#0b0c10", { roughness: 0.15, metalness: 0.4 });
      const t = Math.min(D, 0.05);
      rbox(g, W, H, t, 0.008, mat("#15161a", { roughness: 0.4 }), 0, H / 2, 0);
      box(g, W * 0.97, H * 0.94, 0.004, screen, 0, H / 2, t / 2 + 0.002);
      if (o.y < 0.2) {
        box(g, 0.05, 0.4, 0.05, metal(), 0, -0.2, 0);
        box(g, W * 0.4, 0.02, 0.25, metal(), 0, -0.39, 0);
      }
      break;
    }
    default:
      rbox(g, W, H, D, Math.min(0.03, Math.min(W, D, H) * 0.15), mat(base, { roughness: 0.6 }), 0, H / 2, 0);
  }
  g.position.set(o.x, o.y, o.z);
  g.rotation.y = o.rotationY;
  g.userData.objectId = o.id;
  g.traverse((c) => {
    c.userData.objectId = o.id;
  });
  return g;
}

export type WallInfo = { side: "north" | "south" | "east" | "west"; normal: THREE.Vector3; center: THREE.Vector3; materials: THREE.Material[]; opacity: number };

export function buildRoom(scene: SceneGraph) {
  const root = new THREE.Group();
  const { width: w, depth: d, height: H } = scene.dimensions;

  const floorMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: repeated(parquet(scene.floorColor), w + WALL_T * 2, d + WALL_T * 2), roughness: 0.5 });
  floorMat.map!.userData.owned = true;
  const floorGeo = new THREE.BoxGeometry(w + WALL_T * 2, 0.05, d + WALL_T * 2);
  // map UVs of the top face to world metres so planks stay 12.5 cm wide
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.position.y = -0.025;
  floor.receiveShadow = true;
  root.add(floor);

  const walls: WallInfo[] = [];
  const sides: WallInfo["side"][] = ["north", "south", "east", "west"];
  for (const side of sides) {
    const along = side === "north" || side === "south";
    const L = along ? w + WALL_T * 2 : d;
    const g = new THREE.Group();
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: repeated(plaster(scene.wallColor), L / 2, H / 2), roughness: 0.92, transparent: true, side: THREE.DoubleSide });
    wallMat.map!.userData.owned = true;
    const glass = new THREE.MeshPhysicalMaterial({ color: "#dfeef5", roughness: 0.02, metalness: 0, transmission: 0.0, transparent: true, opacity: 0.18 });
    const frameMat = mat("#f4f2ee", { transparent: true, roughness: 0.4 });
    const doorMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: repeated(woodGrain("#ece6db"), 1, 1), roughness: 0.45, transparent: true });
    doorMat.map!.userData.owned = true;
    const skirtMat = mat("#f7f5f0", { transparent: true, roughness: 0.35 });
    const mats: THREE.Material[] = [wallMat, frameMat, doorMat, skirtMat, glass];
    const ops = scene.openings
      .filter((o: Opening) => o.wall === side)
      .map((o) => {
        // The south and west wall groups rotate 180°/90° so their local +z
        // faces into the room; that also reverses their local x axis. Convert
        // world-axis offsets and hinge endpoints into each wall's local frame.
        const reversed = side === "south" || side === "west";
        const localOffset = reversed ? -o.offset : o.offset;
        const localHinge = reversed
          ? (o.hinge === "start" ? "end" : "start")
          : o.hinge;
        const a = Math.max(-L / 2, localOffset - o.width / 2);
        const b = Math.min(L / 2, localOffset + o.width / 2);
        const h = Math.min(o.height, H - 0.05);
        const sill = o.type === "door" ? 0 : Math.max(0.2, Math.min(0.9, H - h - 0.15));
        return { o: { ...o, hinge: localHinge }, a, b, sill, top: Math.min(H, sill + h) };
      })
      .sort((p, q) => p.a - q.a);
    let cur = -L / 2;
    const piece = (a: number, b: number, y0: number, y1: number, skirt: boolean) => {
      if (b - a < 0.005 || y1 - y0 < 0.005) return;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(b - a, y1 - y0, WALL_T), wallMat);
      mesh.position.set((a + b) / 2, (y0 + y1) / 2, 0);
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      g.add(mesh);
      if (skirt && y0 === 0) {
        const s = new THREE.Mesh(new THREE.BoxGeometry(b - a, 0.08, 0.015), skirtMat);
        s.position.set((a + b) / 2, 0.04, WALL_T / 2 + 0.0075);
        s.receiveShadow = true;
        g.add(s);
      }
    };
    for (const p of ops) {
      if (p.a > cur) piece(cur, p.a, 0, H, true);
      piece(p.a, p.b, 0, p.sill, true);
      piece(p.a, p.b, p.top, H, false);
      cur = Math.max(cur, p.b);
      const cx = (p.a + p.b) / 2;
      const ow = p.b - p.a;
      const oh = p.top - p.sill;
      const fr = (x: number, y: number, fw: number, fh: number, fd = WALL_T + 0.02) => {
        const f = new THREE.Mesh(new THREE.BoxGeometry(fw, fh, fd), frameMat);
        f.position.set(x, y, 0);
        f.castShadow = true;
        g.add(f);
      };
      if (p.o.type === "window") {
        const pane = new THREE.Mesh(new THREE.BoxGeometry(ow, oh, 0.01), glass);
        pane.position.set(cx, p.sill + oh / 2, 0);
        g.add(pane);
        fr(cx, p.sill + 0.03, ow + 0.04, 0.06, WALL_T + 0.08); // sill
        fr(cx, p.top - 0.025, ow, 0.05);
        fr(p.a + 0.025, p.sill + oh / 2, 0.05, oh);
        fr(p.b - 0.025, p.sill + oh / 2, 0.05, oh);
        fr(cx, p.sill + oh / 2, 0.035, oh, 0.06);
      } else {
        fr(p.a + 0.02, oh / 2, 0.04, oh, WALL_T + 0.03);
        fr(p.b - 0.02, oh / 2, 0.04, oh, WALL_T + 0.03);
        fr(cx, oh - 0.02, ow, 0.04, WALL_T + 0.03);
        const leafWidth = Math.max(0.1, ow - 0.08);
        const leafHeight = Math.max(0.1, oh - 0.05);
        const hingeAtStart = p.o.hinge === "start";
        const swingIn = p.o.swing === "in";
        const pivot = new THREE.Group();
        pivot.position.set(hingeAtStart ? p.a + 0.02 : p.b - 0.02, 0, 0);
        pivot.rotation.y = (hingeAtStart ? -1 : 1) * (swingIn ? 1 : -1) * Math.PI / 2;
        const leaf = new THREE.Mesh(new THREE.BoxGeometry(leafWidth, leafHeight, 0.04), doorMat);
        leaf.position.set((hingeAtStart ? 1 : -1) * leafWidth / 2, leafHeight / 2, 0);
        leaf.castShadow = true;
        pivot.add(leaf);
        const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.13, 12), mat("#b9bcc0", { roughness: 0.25, metalness: 0.9, transparent: true }));
        knob.rotation.z = Math.PI / 2;
        knob.position.set((hingeAtStart ? 1 : -1) * (leafWidth - 0.14), Math.min(1, leafHeight - 0.08), 0.05);
        mats.push(knob.material as THREE.Material);
        pivot.add(knob);
        g.add(pivot);
      }
    }
    if (cur < L / 2) piece(cur, L / 2, 0, H, true);
    const normal = new THREE.Vector3();
    // group local +z faces into the room for each wall
    if (side === "north") { g.position.set(0, 0, -d / 2 - WALL_T / 2); normal.set(0, 0, -1); }
    if (side === "south") { g.position.set(0, 0, d / 2 + WALL_T / 2); g.rotation.y = Math.PI; normal.set(0, 0, 1); }
    if (side === "east") { g.position.set(w / 2 + WALL_T / 2, 0, 0); g.rotation.y = -Math.PI / 2; normal.set(1, 0, 0); }
    if (side === "west") { g.position.set(-w / 2 - WALL_T / 2, 0, 0); g.rotation.y = Math.PI / 2; normal.set(-1, 0, 0); }
    root.add(g);
    for (const m of mats) m.userData.base = (m as THREE.MeshStandardMaterial).opacity ?? 1;
    walls.push({ side, normal, center: g.position.clone().setY(H / 2), materials: mats, opacity: 1 });
  }

  const objects = new THREE.Group();
  const objectMap = new Map<string, THREE.Group>();
  for (const o of scene.objects) {
    const og = buildObject(o);
    objects.add(og);
    objectMap.set(o.id, og);
  }
  root.add(objects);
  return { root, walls, objects, objectMap };
}

export function disposeObject(obj: THREE.Object3D) {
  obj.traverse((c) => {
    const m = c as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    const mm = m.material as THREE.Material | THREE.Material[] | undefined;
    const list = Array.isArray(mm) ? mm : mm ? [mm] : [];
    for (const x of list) {
      const map = (x as THREE.MeshStandardMaterial).map;
      if (map?.userData.owned) map.dispose(); // per-mesh clone; the cached source stays
      x.dispose();
    }
  });
}
