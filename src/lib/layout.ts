import type { SceneGraph, SceneObject } from "@/types/room";

/**
 * Automatic clean-up for AI-produced layouts:
 *  1. Pieces whose footprint is within SNAP of a wall are pushed flush against it
 *     (models routinely leave 5–25 cm gaps that read as "floating" furniture).
 *  2. Overlapping solid floor pieces are separated along the axis of least
 *     penetration, moving the smaller / AI-changed piece first, staying inside the room.
 * Only applied to analysis and AI edits — manual saves are respected as-is.
 */

const SNAP = 0.3;
const GAP = 0.01;

type Box = { minX: number; maxX: number; minZ: number; maxZ: number };

function half(o: SceneObject) {
  const c = Math.abs(Math.cos(o.rotationY));
  const s = Math.abs(Math.sin(o.rotationY));
  return {
    hx: (o.width * c + o.depth * s) / 2,
    hz: (o.width * s + o.depth * c) / 2,
  };
}

function bounds(o: SceneObject): Box {
  const { hx, hz } = half(o);
  return { minX: o.x - hx, maxX: o.x + hx, minZ: o.z - hz, maxZ: o.z + hz };
}

/** Rugs, wall-mounted and raised items never collide with floor furniture. */
function isSolidFloor(o: SceneObject) {
  return o.category !== "rug" && o.y < 0.3;
}

/** Chairs legitimately tuck under desks/tables; small items can sit beside each other loosely. */
function mayOverlap(a: SceneObject, b: SceneObject) {
  const pair = new Set([a.category, b.category]);
  if (pair.has("chair") && (pair.has("desk") || pair.has("table"))) return true;
  return false;
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;

export function resolveLayout(
  scene: SceneGraph,
  opts: { preferMove?: Set<string> } = {},
): SceneGraph {
  const { width: W, depth: D } = scene.dimensions;
  const objs = scene.objects.map((o) => ({ ...o }));
  const pinned = new Set<string>(); // ids flush against a wall (moved last)

  const clampInside = (o: SceneObject) => {
    const { hx, hz } = half(o);
    o.x = Math.min(W / 2 - hx, Math.max(-W / 2 + hx, o.x));
    o.z = Math.min(D / 2 - hz, Math.max(-D / 2 + hz, o.z));
    if (hx * 2 > W) o.x = 0;
    if (hz * 2 > D) o.z = 0;
  };

  // 1. wall snapping
  for (const o of objs) {
    clampInside(o);
    if (o.category === "rug" || o.category === "chair") continue;
    const b = bounds(o);
    const { hx, hz } = half(o);
    const gaps = [
      { d: b.minX + W / 2, apply: () => (o.x = -W / 2 + hx + GAP) },
      { d: W / 2 - b.maxX, apply: () => (o.x = W / 2 - hx - GAP) },
      { d: b.minZ + D / 2, apply: () => (o.z = -D / 2 + hz + GAP) },
      { d: D / 2 - b.maxZ, apply: () => (o.z = D / 2 - hz - GAP) },
    ];
    let snapped = false;
    for (const g of gaps) {
      if (g.d < SNAP) {
        g.apply();
        snapped = true;
      }
    }
    if (snapped) pinned.add(o.id);
  }

  // 2. overlap separation
  const prefer = opts.preferMove ?? new Set<string>();
  const area = (o: SceneObject) => o.width * o.depth;
  const moveScore = (o: SceneObject) =>
    (prefer.has(o.id) ? 0 : 10) + (pinned.has(o.id) ? 5 : 0) + area(o);

  const solid = objs.filter(isSolidFloor);
  for (let pass = 0; pass < 40; pass++) {
    let changed = false;
    for (let i = 0; i < solid.length; i++) {
      for (let j = i + 1; j < solid.length; j++) {
        const a = solid[i];
        const b = solid[j];
        if (mayOverlap(a, b)) continue;
        const ba = bounds(a);
        const bb = bounds(b);
        const px = Math.min(ba.maxX, bb.maxX) - Math.max(ba.minX, bb.minX);
        const pz = Math.min(ba.maxZ, bb.maxZ) - Math.max(ba.minZ, bb.minZ);
        if (px <= 0.005 || pz <= 0.005) continue;

        // mover = lower score (preferred / unpinned / smaller)
        const [mover, other] = moveScore(a) <= moveScore(b) ? [a, b] : [b, a];
        const tryPush = (m: SceneObject, o: SceneObject, axis: "x" | "z") => {
          const bm = bounds(m);
          const bo = bounds(o);
          const before = m[axis];
          if (axis === "x") {
            const dir = m.x >= o.x ? 1 : -1;
            m.x += dir > 0 ? bo.maxX - bm.minX + GAP : -(bm.maxX - bo.minX + GAP);
          } else {
            const dir = m.z >= o.z ? 1 : -1;
            m.z += dir > 0 ? bo.maxZ - bm.minZ + GAP : -(bm.maxZ - bo.minZ + GAP);
          }
          clampInside(m);
          const nb = bounds(m);
          const ob = bounds(o);
          const stillX = Math.min(nb.maxX, ob.maxX) - Math.max(nb.minX, ob.minX);
          const stillZ = Math.min(nb.maxZ, ob.maxZ) - Math.max(nb.minZ, ob.minZ);
          const ok = stillX <= 0.005 || stillZ <= 0.005;
          if (!ok) m[axis] = before;
          return ok;
        };
        const first: "x" | "z" = px < pz ? "x" : "z";
        const second: "x" | "z" = first === "x" ? "z" : "x";
        const resolved =
          tryPush(mover, other, first) ||
          tryPush(other, mover, first) ||
          tryPush(mover, other, second) ||
          tryPush(other, mover, second);
        if (resolved) changed = true;
      }
    }
    if (!changed) break;
  }

  return {
    ...scene,
    objects: objs.map((o) => ({ ...o, x: r3(o.x), z: r3(o.z) })),
  };
}
