import { z } from "zod";
import type {
  SceneGraph,
  SceneObject,
  RoomInsights,
  LayoutWarning,
  ObjectCategory,
} from "@/types/room";

export const CATEGORIES = [
  "desk",
  "bed",
  "chair",
  "sofa",
  "table",
  "bookshelf",
  "wardrobe",
  "lamp",
  "plant",
  "rug",
  "tv",
  "generic",
] as const;

const WALLS = ["north", "south", "east", "west"] as const;

const num = (fallback: number) =>
  z.preprocess(
    (v) => (typeof v === "string" ? Number(v) : v),
    z.number().finite().catch(fallback),
  );

const color = (fallback: string) =>
  z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .catch(fallback);

const looseOpening = z.object({
  type: z.enum(["window", "door"]).catch("window"),
  wall: z.enum(WALLS).catch("north"),
  offset: num(0),
  width: num(1),
  height: num(1.2),
  hinge: z.enum(["start", "end"]).catch("start"),
  swing: z.enum(["in", "out"]).catch("in"),
});

/** Typical real-world size per category, used when the model omits a dimension. */
const CATEGORY_DEFAULTS: Record<(typeof CATEGORIES)[number], [number, number, number]> = {
  desk: [1.2, 0.6, 0.75],
  bed: [1.07, 1.9, 0.5],
  chair: [0.5, 0.5, 0.9],
  sofa: [2.0, 0.9, 0.85],
  table: [1.2, 0.8, 0.75],
  bookshelf: [0.8, 0.3, 1.8],
  wardrobe: [1.0, 0.6, 2.0],
  lamp: [0.35, 0.35, 1.5],
  plant: [0.4, 0.4, 0.9],
  rug: [2.0, 1.4, 0.01],
  tv: [1.2, 0.08, 0.7],
  generic: [0.5, 0.5, 0.5],
};

/**
 * Standard Singapore mattress sizes (all 190 cm long): single 91, super single 107,
 * queen 152, king 183 cm wide. Beds are always snapped to the nearest one.
 */
export const BED_SIZES = [
  { name: "Single", width: 0.91, length: 1.9 },
  { name: "Super single", width: 1.07, length: 1.9 },
  { name: "Queen", width: 1.52, length: 1.9 },
  { name: "King", width: 1.83, length: 1.9 },
] as const;

function snapBed(width: number, depth: number): { width: number; depth: number } {
  // width = across the headboard, depth = mattress length; tolerate swapped axes
  const across = Math.min(width, depth);
  const best = BED_SIZES.reduce((a, b) =>
    Math.abs(b.width - across) < Math.abs(a.width - across) ? b : a,
  );
  return { width: best.width, depth: best.length };
}

/** Missing / invalid numbers become NaN so category defaults can fill them in. */
const optNum = z.preprocess(
  (v) => (typeof v === "string" ? Number(v) : v),
  z.number().finite().positive().catch(Number.NaN),
);

const looseObject = z.object({
  id: z.string().catch(""),
  label: z.string().catch("Object"),
  category: z.preprocess(
    (v) => (typeof v === "string" ? v.toLowerCase() : v),
    z.enum(CATEGORIES).catch("generic"),
  ),
  x: num(0),
  y: num(0),
  z: num(0),
  width: optNum,
  depth: optNum,
  height: optNum,
  rotationY: num(0),
  color: color("#9A8F84"),
  description: z.string().catch(""),
});

const looseScene = z.object({
  roomName: z.string().catch("Untitled Room"),
  dimensions: z
    .object({ width: num(4), depth: num(4), height: num(2.7) })
    .catch({ width: 4, depth: 4, height: 2.7 }),
  style: z.string().catch("contemporary"),
  floorColor: color("#C8A986"),
  wallColor: color("#F3F1EC"),
  openings: z.array(looseOpening).catch([]),
  objects: z.array(looseObject).catch([]),
});

const clamp = (v: number, min: number, max: number) =>
  Math.min(max, Math.max(min, v));
const round = (v: number, digits = 3) => {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
};

function slug(s: string): string {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 24) || "object"
  );
}

/**
 * Coerce arbitrary (AI or client) JSON into a valid SceneGraph:
 * clamps dimensions to sane ranges, keeps objects inside the room,
 * and guarantees unique object ids.
 */
export function normalizeScene(raw: unknown): SceneGraph {
  const parsed = looseScene.parse(raw ?? {});
  const width = round(clamp(parsed.dimensions.width, 1, 30), 2);
  const depth = round(clamp(parsed.dimensions.depth, 1, 30), 2);
  const height = round(clamp(parsed.dimensions.height, 1.8, 8), 2);

  const openings = parsed.openings.slice(0, 24).map((o) => {
    const wallLen = o.wall === "north" || o.wall === "south" ? width : depth;
    const w = round(clamp(o.width, 0.3, wallLen), 2);
    const maxOffset = Math.max(0, wallLen / 2 - w / 2);
    return {
      type: o.type,
      wall: o.wall,
      offset: round(clamp(o.offset, -maxOffset, maxOffset), 2),
      width: w,
      height: round(clamp(o.height, 0.3, height), 2),
      hinge: o.hinge,
      swing: o.swing,
    };
  });

  const usedIds = new Set<string>();
  const objects: SceneObject[] = parsed.objects.slice(0, 120).map((o) => {
    const [dw, dd, dh] = CATEGORY_DEFAULTS[o.category];
    let rw = Number.isNaN(o.width) ? dw : o.width;
    let rd = Number.isNaN(o.depth) ? dd : o.depth;
    if (o.category === "bed") ({ width: rw, depth: rd } = snapBed(rw, rd));
    const ow = round(clamp(rw, 0.05, width), 3);
    const od = round(clamp(rd, 0.05, depth), 3);
    const oh = round(clamp(Number.isNaN(o.height) ? dh : o.height, 0.005, height), 3);
    let id = o.id.trim() ? slug(o.id) : `${slug(o.category)}_1`;
    if (usedIds.has(id)) {
      const base = id.replace(/_\d+$/, "");
      let n = 1;
      while (usedIds.has(`${base}_${n}`)) n++;
      id = `${base}_${n}`;
    }
    usedIds.add(id);
    return {
      id,
      label: o.label.trim() || "Object",
      category: o.category as ObjectCategory,
      x: round(clamp(o.x, -width / 2, width / 2)),
      y: round(clamp(o.y, 0, height - oh)),
      z: round(clamp(o.z, -depth / 2, depth / 2)),
      width: ow,
      depth: od,
      height: oh,
      rotationY: round(normalizeAngle(o.rotationY), 4),
      color: o.color,
      description: o.description,
    };
  });

  return {
    roomName: parsed.roomName.trim() || "Untitled Room",
    dimensions: { width, depth, height },
    style: parsed.style.trim() || "contemporary",
    floorColor: parsed.floorColor,
    wallColor: parsed.wallColor,
    openings,
    objects,
  };
}

function normalizeAngle(a: number): number {
  const twoPi = Math.PI * 2;
  let r = a % twoPi;
  if (r > Math.PI) r -= twoPi;
  if (r < -Math.PI) r += twoPi;
  return r;
}

export function diffScenes(
  before: SceneGraph,
  after: SceneGraph,
): { addedIds: string[]; removedIds: string[]; modifiedIds: string[] } {
  const prev = new Map(before.objects.map((o) => [o.id, o]));
  const next = new Map(after.objects.map((o) => [o.id, o]));
  const addedIds: string[] = [];
  const removedIds: string[] = [];
  const modifiedIds: string[] = [];
  for (const [id, o] of next) {
    const p = prev.get(id);
    if (!p) addedIds.push(id);
    else if (!sameObject(p, o)) modifiedIds.push(id);
  }
  for (const id of prev.keys()) if (!next.has(id)) removedIds.push(id);
  return { addedIds, removedIds, modifiedIds };
}

/** Compare objects ignoring tiny numeric noise and equivalent angles (e.g. +π vs -π). */
function sameObject(a: SceneObject, b: SceneObject): boolean {
  const eps = 0.005;
  const numKeys = ["x", "y", "z", "width", "depth", "height"] as const;
  if (numKeys.some((k) => Math.abs(a[k] - b[k]) > eps)) return false;
  const da = Math.abs(normalizeAngle(a.rotationY - b.rotationY));
  if (Math.min(da, Math.PI * 2 - da) > 0.01) return false;
  return (
    a.label === b.label &&
    a.category === b.category &&
    a.color.toLowerCase() === b.color.toLowerCase() &&
    a.description === b.description
  );
}

interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** Axis-aligned bounds of a rotated object footprint. */
function footprintBounds(o: SceneObject): Rect {
  const c = Math.abs(Math.cos(o.rotationY));
  const s = Math.abs(Math.sin(o.rotationY));
  const hx = (o.width * c + o.depth * s) / 2;
  const hz = (o.width * s + o.depth * c) / 2;
  return { minX: o.x - hx, maxX: o.x + hx, minZ: o.z - hz, maxZ: o.z + hz };
}

function overlapArea(a: Rect, b: Rect): number {
  const w = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
  const d = Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ);
  return w > 0 && d > 0 ? w * d : 0;
}

const FLOOR_COVERINGS = new Set(["rug"]);
const SMALL_ITEMS = new Set(["lamp", "plant", "tv"]);

export function computeInsights(scene: SceneGraph): RoomInsights {
  const { width, depth, height } = scene.dimensions;
  const floorArea = width * depth;
  const volume = floorArea * height;

  const solid = scene.objects.filter(
    (o) => !FLOOR_COVERINGS.has(o.category) && o.y < 0.5,
  );
  const occupiedArea = solid.reduce((s, o) => s + o.width * o.depth, 0);
  const occupancyPercent = floorArea > 0 ? (occupiedArea / floorArea) * 100 : 0;

  const windows = scene.openings.filter((o) => o.type === "window");
  const doors = scene.openings.filter((o) => o.type === "door");
  const glazingArea = windows.reduce((s, w) => s + w.width * w.height, 0);

  const counts = new Map<ObjectCategory, number>();
  for (const o of scene.objects)
    counts.set(o.category, (counts.get(o.category) ?? 0) + 1);
  const categoryCounts = [...counts.entries()]
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count);

  const warnings: LayoutWarning[] = [];
  const tol = 0.02;

  // Out of bounds
  for (const o of scene.objects) {
    const b = footprintBounds(o);
    if (
      b.minX < -width / 2 - tol ||
      b.maxX > width / 2 + tol ||
      b.minZ < -depth / 2 - tol ||
      b.maxZ > depth / 2 + tol
    ) {
      warnings.push({
        severity: "warning",
        message: `${o.label} extends beyond the room walls.`,
        objectIds: [o.id],
      });
    }
    if (o.y + o.height > height + tol) {
      warnings.push({
        severity: "warning",
        message: `${o.label} is taller than the ceiling.`,
        objectIds: [o.id],
      });
    }
  }

  // Overlaps between solid pieces (ignore tiny items that may sit on furniture)
  const overlapCandidates = solid.filter((o) => !SMALL_ITEMS.has(o.category));
  for (let i = 0; i < overlapCandidates.length; i++) {
    for (let j = i + 1; j < overlapCandidates.length; j++) {
      const a = overlapCandidates[i];
      const b = overlapCandidates[j];
      const area = overlapArea(footprintBounds(a), footprintBounds(b));
      const smaller = Math.min(a.width * a.depth, b.width * b.depth);
      if (area > 0.05 * smaller && area > 0.01) {
        warnings.push({
          severity: "warning",
          message: `${a.label} and ${b.label} overlap.`,
          objectIds: [a.id, b.id],
        });
      }
    }
  }

  // Door swing clearance (0.9m zone in front of each door)
  for (const door of doors) {
    const clearance = 0.9;
    let zone: Rect;
    if (door.wall === "north" || door.wall === "south") {
      const zWall = door.wall === "north" ? -depth / 2 : depth / 2;
      const zIn = door.wall === "north" ? zWall + clearance : zWall - clearance;
      zone = {
        minX: door.offset - door.width / 2,
        maxX: door.offset + door.width / 2,
        minZ: Math.min(zWall, zIn),
        maxZ: Math.max(zWall, zIn),
      };
    } else {
      const xWall = door.wall === "west" ? -width / 2 : width / 2;
      const xIn = door.wall === "west" ? xWall + clearance : xWall - clearance;
      zone = {
        minX: Math.min(xWall, xIn),
        maxX: Math.max(xWall, xIn),
        minZ: door.offset - door.width / 2,
        maxZ: door.offset + door.width / 2,
      };
    }
    const blockers = solid.filter(
      (o) => overlapArea(footprintBounds(o), zone) > 0.02,
    );
    if (blockers.length > 0) {
      warnings.push({
        severity: "warning",
        message: `The ${door.wall} door swing is blocked by ${blockers
          .map((b) => b.label)
          .join(", ")}.`,
        objectIds: blockers.map((b) => b.id),
      });
    }
  }

  // Windows blocked by tall furniture
  for (const win of windows) {
    const near = solid.filter((o) => {
      if (o.height < 1.2) return false;
      const b = footprintBounds(o);
      if (win.wall === "north" || win.wall === "south") {
        const wallZ = win.wall === "north" ? -depth / 2 : depth / 2;
        const dist = win.wall === "north" ? b.minZ - wallZ : wallZ - b.maxZ;
        return (
          dist < 0.3 &&
          b.maxX > win.offset - win.width / 2 &&
          b.minX < win.offset + win.width / 2
        );
      }
      const wallX = win.wall === "west" ? -width / 2 : width / 2;
      const dist = win.wall === "west" ? b.minX - wallX : wallX - b.maxX;
      return (
        dist < 0.3 &&
        b.maxZ > win.offset - win.width / 2 &&
        b.minZ < win.offset + win.width / 2
      );
    });
    if (near.length > 0) {
      warnings.push({
        severity: "info",
        message: `Tall furniture partially blocks the ${win.wall} window: ${near
          .map((n) => n.label)
          .join(", ")}.`,
        objectIds: near.map((n) => n.id),
      });
    }
  }

  if (occupancyPercent > 55) {
    warnings.push({
      severity: "warning",
      message: `Furniture covers ${occupancyPercent.toFixed(0)}% of the floor; circulation may feel cramped.`,
      objectIds: [],
    });
  } else if (scene.objects.length > 0 && occupancyPercent < 12) {
    warnings.push({
      severity: "info",
      message: `Only ${occupancyPercent.toFixed(0)}% of the floor is furnished; there is room for more pieces.`,
      objectIds: [],
    });
  }

  if (windows.length === 0) {
    warnings.push({
      severity: "info",
      message: "No windows detected; consider extra lighting.",
      objectIds: [],
    });
  }

  return {
    floorArea: round(floorArea, 2),
    volume: round(volume, 2),
    occupiedArea: round(occupiedArea, 2),
    occupancyPercent: round(occupancyPercent, 1),
    freeArea: round(Math.max(0, floorArea - occupiedArea), 2),
    windowCount: windows.length,
    doorCount: doors.length,
    glazingArea: round(glazingArea, 2),
    categoryCounts,
    warnings,
  };
}

/** Human-readable description used in image-generation prompts. */
export function describeScene(scene: SceneGraph): string {
  const { width, depth, height } = scene.dimensions;
  const lines = [
    `Room: "${scene.roomName}", style: ${scene.style}.`,
    `Size: ${width}m wide (west-east) x ${depth}m deep (north-south), ceiling ${height}m.`,
    `Floor color ${scene.floorColor}, wall color ${scene.wallColor}.`,
  ];
  for (const o of scene.openings) {
    lines.push(
      `- ${o.type} on the ${o.wall} wall, ${o.width}m wide x ${o.height}m tall, centered ${o.offset}m from the wall midpoint${o.type === "door" ? `, hinged at the ${o.hinge === "start" ? "first" : "second"} jamb and swinging ${o.swing === "in" ? "into" : "out of"} the room` : ""}.`,
    );
  }
  for (const o of scene.objects) {
    lines.push(
      `- ${o.label} (${o.category}, ${o.color}): ${o.width}m x ${o.depth}m x ${o.height}m tall, center at x=${o.x}, z=${o.z}, rotated ${Math.round(
        (o.rotationY * 180) / Math.PI,
      )} degrees. ${o.description}`,
    );
  }
  return lines.join("\n");
}

export const SCENE_SCHEMA_PROMPT = `Return ONLY a JSON object with exactly this shape:
{
  "roomName": string,
  "dimensions": { "width": number, "depth": number, "height": number },
  "style": string,                     // e.g. "minimalist", "scandinavian", "industrial"
  "floorColor": "#RRGGBB",
  "wallColor": "#RRGGBB",
  "openings": [ { "type": "window" | "door", "wall": "north" | "south" | "east" | "west", "offset": number, "width": number, "height": number } ],
  "objects": [ {
    "id": string,                      // snake_case unique id, e.g. "desk_1"
    "label": string,
    "category": "desk" | "bed" | "chair" | "sofa" | "table" | "bookshelf" | "wardrobe" | "lamp" | "plant" | "rug" | "tv" | "generic",
    "x": number, "y": number, "z": number,
    "width": number, "depth": number, "height": number,
    "rotationY": number,               // radians
    "color": "#RRGGBB",
    "description": string
  } ]
}

COORDINATE SYSTEM (meters):
- Origin is the center of the floor. x runs west (-) to east (+); z runs north (-) to south (+); y is up.
- dimensions.width spans x, dimensions.depth spans z, dimensions.height is the ceiling height.
- North wall is at z = -depth/2, south wall z = +depth/2, west wall x = -width/2, east wall x = +width/2.
- Object x/z is the center of its footprint; y is its bottom elevation (0 for things on the floor; e.g. a wall-mounted TV might have y = 1.0).
- Object width is along its local x axis, depth along its local z axis, before rotationY is applied. rotationY = 0 means the object's front faces south (+z).
- Opening offset is the center of the opening measured along the wall from the wall's midpoint (x for north/south walls, z for east/west walls).
- Every object must fit inside the room. Use realistic real-world furniture dimensions; ALWAYS give width, depth AND height.

PLACEMENT FORMULAS (rotationY must be a multiple of π/2 for anything against a wall):
- Back against NORTH wall: rotationY = 0,      z = -depth_room/2 + object.depth/2
- Back against SOUTH wall: rotationY = π,      z = +depth_room/2 - object.depth/2
- Back against WEST wall:  rotationY = π/2,    x = -width_room/2 + object.depth/2
- Back against EAST wall:  rotationY = -π/2,   x = +width_room/2 - object.depth/2
- Beds use ONLY these mattress sizes (width x length): Single 0.91x1.90, Super single 1.07x1.90, Queen 1.52x1.90, King 1.83x1.90.
  width is across the headboard, depth is the length.
- A bed's headboard counts as its back. A bed with its long side along a wall still has its headboard against the wall it points away from.
- Footprints of floor-standing objects must NOT overlap (a chair tucked under a desk is the only exception).
  Items between two pieces of furniture must fit in the actual free gap between them.`;

// ---------------------------------------------------------------------------
// Structured-output JSON Schemas (Gemini responseJsonSchema). Every field is
// required so the model can never silently omit a size and fall back to defaults.
// ---------------------------------------------------------------------------
const HEX = { type: "string", pattern: "^#[0-9A-Fa-f]{6}$" };

const OBJECT_JSON_SCHEMA = {
  type: "object",
  properties: {
    id: { type: "string" },
    label: { type: "string" },
    category: { type: "string", enum: [...CATEGORIES] },
    against: {
      type: "string",
      enum: ["north", "south", "east", "west", "none"],
      description: "Wall the object's back is against, or none if free-standing",
    },
    x: { type: "number" },
    y: { type: "number" },
    z: { type: "number" },
    width: { type: "number" },
    depth: { type: "number" },
    height: { type: "number" },
    rotationY: { type: "number" },
    color: HEX,
    description: { type: "string" },
  },
  required: [
    "id", "label", "category", "against", "x", "y", "z",
    "width", "depth", "height", "rotationY", "color", "description",
  ],
};

export const SCENE_JSON_SCHEMA = {
  type: "object",
  properties: {
    roomName: { type: "string" },
    dimensions: {
      type: "object",
      properties: {
        width: { type: "number" },
        depth: { type: "number" },
        height: { type: "number" },
      },
      required: ["width", "depth", "height"],
    },
    style: { type: "string" },
    floorColor: HEX,
    wallColor: HEX,
    openings: {
      type: "array",
      items: {
        type: "object",
        properties: {
          type: { type: "string", enum: ["window", "door"] },
          wall: { type: "string", enum: [...WALLS] },
          offset: { type: "number" },
          width: { type: "number" },
          height: { type: "number" },
        },
        required: ["type", "wall", "offset", "width", "height"],
      },
    },
    objects: { type: "array", items: OBJECT_JSON_SCHEMA },
  },
  required: ["roomName", "dimensions", "style", "floorColor", "wallColor", "openings", "objects"],
};

export const ANALYSIS_JSON_SCHEMA = {
  type: "object",
  properties: {
    survey: {
      type: "string",
      description:
        "Reasoning notes written BEFORE the scene: for each photo, where the camera stands and which walls are visible; then every object, the wall it is against and its neighbours in order along that wall.",
    },
    scene: SCENE_JSON_SCHEMA,
  },
  required: ["survey", "scene"],
};

export const EDIT_JSON_SCHEMA = {
  type: "object",
  properties: {
    scene: SCENE_JSON_SCHEMA,
    summary: { type: "string" },
  },
  required: ["scene", "summary"],
};
