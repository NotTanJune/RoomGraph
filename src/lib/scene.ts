import type { ObjectCategory, SceneGraph, SceneObject, Opening } from "@/types/room";
import { normalizeScene } from "./scene-engine";

export const CATEGORIES: ObjectCategory[] = [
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
];

export const CATEGORY_LABEL: Record<ObjectCategory, string> = {
  desk: "Desk",
  bed: "Bed",
  chair: "Chair",
  sofa: "Sofa",
  table: "Table",
  bookshelf: "Bookshelf",
  wardrobe: "Wardrobe",
  lamp: "Lamp",
  plant: "Plant",
  rug: "Rug",
  tv: "TV / Screen",
  generic: "Object",
};

const DEFAULTS: Record<
  ObjectCategory,
  { width: number; depth: number; height: number; color: string; y?: number }
> = {
  desk: { width: 1.4, depth: 0.7, height: 0.75, color: "#a47a52" },
  bed: { width: 1.52, depth: 1.9, height: 0.95, color: "#d9cbb3" },
  chair: { width: 0.5, depth: 0.52, height: 0.85, color: "#3e4a63" },
  sofa: { width: 2.1, depth: 0.9, height: 0.82, color: "#7b8a6f" },
  table: { width: 1.2, depth: 0.8, height: 0.74, color: "#b08d64" },
  bookshelf: { width: 0.9, depth: 0.32, height: 1.9, color: "#8c6a4a" },
  wardrobe: { width: 1.2, depth: 0.6, height: 2.1, color: "#e2d8c6" },
  lamp: { width: 0.35, depth: 0.35, height: 1.55, color: "#e1a84a" },
  plant: { width: 0.45, depth: 0.45, height: 1.1, color: "#4d7a52" },
  rug: { width: 2.0, depth: 1.4, height: 0.01, color: "#c46a4a" },
  tv: { width: 1.2, depth: 0.08, height: 0.7, color: "#22262e", y: 0.6 },
  generic: { width: 0.6, depth: 0.6, height: 0.6, color: "#9aa0a8" },
};

/** Standard Singapore mattress sizes (all 190 cm long). Matches scene-engine snapping. */
export const BED_SIZES = [
  { name: "Single", width: 0.91, length: 1.9 },
  { name: "Super single", width: 1.07, length: 1.9 },
  { name: "Queen", width: 1.52, length: 1.9 },
  { name: "King", width: 1.83, length: 1.9 },
] as const;

export function nearestBed(width: number) {
  return BED_SIZES.reduce((a, b) =>
    Math.abs(b.width - width) < Math.abs(a.width - width) ? b : a,
  );
}

export function newId(prefix = "obj") {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}`;
}

export function makeObject(category: ObjectCategory, scene: SceneGraph): SceneObject {
  const d = DEFAULTS[category];
  const count = scene.objects.filter((o) => o.category === category).length;
  return {
    id: newId(category),
    label: `${CATEGORY_LABEL[category]}${count ? ` ${count + 1}` : ""}`,
    category,
    x: 0,
    y: d.y ?? 0,
    z: 0,
    width: d.width,
    depth: d.depth,
    height: d.height,
    rotationY: 0,
    color: d.color,
    description: "",
  };
}

export function makeOpening(type: "window" | "door"): Opening {
  return type === "window"
    ? { type, wall: "north", offset: 0, width: 1.2, height: 1.3, hinge: "start", swing: "in" }
    : { type, wall: "south", offset: 0, width: 0.9, height: 2.05, hinge: "start", swing: "in" };
}

export const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
export const round = (n: number, step = 0.01) => Math.round(n / step) * step;
export const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
export const fmt = (n: number, d = 2) => (Number.isFinite(n) ? n.toFixed(d) : "—");
export const radToDeg = (r: number) => ((Math.round((r * 180) / Math.PI) % 360) + 360) % 360;
export const degToRad = (d: number) => (d * Math.PI) / 180;
export function normRad(r: number) {
  const t = Math.PI * 2;
  let v = r % t;
  if (v < 0) v += t;
  if (v > Math.PI) v -= t;
  return v;
}

/** Axis aligned half extents of a rotated footprint. */
export function halfExtents(o: SceneObject) {
  const c = Math.abs(Math.cos(o.rotationY));
  const s = Math.abs(Math.sin(o.rotationY));
  return { hx: (c * o.width + s * o.depth) / 2, hz: (s * o.width + c * o.depth) / 2 };
}

export function isSceneGraph(v: unknown): v is SceneGraph {
  if (!v || typeof v !== "object") return false;
  const s = v as Record<string, unknown>;
  const d = s.dimensions as Record<string, unknown> | undefined;
  return (
    typeof s.roomName === "string" &&
    !!d &&
    typeof d.width === "number" &&
    typeof d.depth === "number" &&
    typeof d.height === "number" &&
    Array.isArray(s.openings) &&
    Array.isArray(s.objects)
  );
}

const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
const UNSAFE_JSON_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/** Safely parse and normalize an untrusted RoomGraph JSON file. */
export async function parseImportedSceneFile(file: File): Promise<SceneGraph> {
  if (file.size > MAX_IMPORT_BYTES) {
    throw new Error("Scene file is too large (max 2 MB).");
  }
  const text = await file.text();
  const parsed: unknown = JSON.parse(text, (key, val: unknown) =>
    UNSAFE_JSON_KEYS.has(key) ? undefined : val,
  );
  const candidate = isSceneGraph(parsed)
    ? parsed
    : isSceneGraph((parsed as { scene?: unknown })?.scene)
      ? (parsed as { scene: unknown }).scene
      : null;
  if (!candidate) {
    throw new Error("That file is not a valid RoomGraph scene graph.");
  }
  return normalizeScene(candidate);
}

export function errMsg(e: unknown): string {
  if (e instanceof Error && e.message) {
    return e.message.replace(/AIza[0-9A-Za-z_-]{10,}/g, "[REDACTED_KEY]");
  }
  if (e && typeof e === "object") {
    const m = (e as { message?: unknown }).message;
    if (typeof m === "string" && m) {
      return m.replace(/AIza[0-9A-Za-z_-]{10,}/g, "[REDACTED_KEY]");
    }
  }
  return "Something went wrong";
}

const MAX_RAW_IMAGE_BYTES = 25 * 1024 * 1024;

export async function downscaleImage(
  file: File,
  max = 1600,
  quality = 0.85,
): Promise<{ dataBase64: string; preview: string }> {
  if (!file.type.startsWith("image/") || file.type === "image/svg+xml") {
    throw new Error(`Unsupported image format (${file.type || file.name}). Use JPG, PNG, WebP or HEIC.`);
  }
  if (file.size > MAX_RAW_IMAGE_BYTES) {
    throw new Error(`${file.name} is over 25 MB. Please choose a smaller photo.`);
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error(`Could not read ${file.name}`));
      i.src = url;
    });
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable");
    ctx.drawImage(img, 0, 0, w, h);
    const dataUrl = canvas.toDataURL("image/jpeg", quality);
    return { dataBase64: dataUrl.replace(/^data:[^;]+;base64,/, ""), preview: dataUrl };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function downloadBlob(name: string, content: string | Blob, type = "application/json") {
  const blob = typeof content === "string" ? new Blob([content], { type }) : content;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function slug(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "room";
}
