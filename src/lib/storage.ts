import type {
  ActivityItem,
  AiEditResult,
  PhotoUpload,
  Render,
  RenderKind,
  Room,
  RoomInsights,
  RoomSummary,
  SceneGraph,
  SceneVersion,
  SceneVersionSource,
  Stats,
} from "@/types/room";
import { analyzePhotosWithGemini, editSceneWithGemini, renderRoomWithGemini, type InlineImage } from "./gemini";
import { computeInsights, normalizeScene } from "./scene-engine";

const DB_NAME = "roomgraph-studio";
const DB_VERSION = 1;

const ALLOWED_IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_PHOTO_BYTES = 7 * 1024 * 1024;

interface ImageRecord {
  id?: number;
  mimeType: string;
  blob: Blob;
  createdAt: string;
}

interface RoomRecord {
  id?: number;
  name: string;
  scene: SceneGraph;
  currentVersionId: number | null;
  createdAt: string;
  updatedAt: string;
}

interface RoomPhotoRecord {
  id?: number;
  roomId: number;
  imageId: number;
  createdAt: string;
}

interface SceneVersionRecord {
  id?: number;
  roomId: number;
  scene: SceneGraph;
  source: SceneVersionSource;
  summary: string;
  createdAt: string;
}

interface RenderRecord {
  id?: number;
  roomId: number;
  kind: RenderKind;
  instruction: string | null;
  imageId: number;
  createdAt: string;
}

let dbPromise: Promise<IDBDatabase> | null = null;
const objectUrlCache = new Map<number, string>();

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("images")) {
        db.createObjectStore("images", { keyPath: "id", autoIncrement: true });
      }
      if (!db.objectStoreNames.contains("rooms")) {
        db.createObjectStore("rooms", { keyPath: "id", autoIncrement: true });
      }
      if (!db.objectStoreNames.contains("photos")) {
        const s = db.createObjectStore("photos", { keyPath: "id", autoIncrement: true });
        s.createIndex("by_room", "roomId", { unique: false });
      }
      if (!db.objectStoreNames.contains("versions")) {
        const s = db.createObjectStore("versions", { keyPath: "id", autoIncrement: true });
        s.createIndex("by_room", "roomId", { unique: false });
      }
      if (!db.objectStoreNames.contains("renders")) {
        const s = db.createObjectStore("renders", { keyPath: "id", autoIncrement: true });
        s.createIndex("by_room", "roomId", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Could not open local browser storage."));
  });
  return dbPromise;
}

function reqPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB request failed."));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed."));
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted."));
  });
}

function sanitizeMime(mimeType: string): string {
  return ALLOWED_IMAGE_MIMES.has(mimeType) ? mimeType : "image/jpeg";
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const safeMime = sanitizeMime(mimeType);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: safeMime });
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function getImageUrl(db: IDBDatabase, imageId: number): Promise<string> {
  const cached = objectUrlCache.get(imageId);
  if (cached) return cached;
  const tx = db.transaction("images", "readonly");
  const rec = (await reqPromise(tx.objectStore("images").get(imageId))) as ImageRecord | undefined;
  if (!rec) return "";
  const url = URL.createObjectURL(rec.blob);
  objectUrlCache.set(imageId, url);
  return url;
}

function revokeImageUrl(imageId: number) {
  const cached = objectUrlCache.get(imageId);
  if (cached) {
    URL.revokeObjectURL(cached);
    objectUrlCache.delete(imageId);
  }
}

async function saveImageBlob(db: IDBDatabase, base64: string, mimeType: string): Promise<number> {
  const blob = base64ToBlob(base64, mimeType);
  const tx = db.transaction("images", "readwrite");
  const id = await reqPromise(
    tx.objectStore("images").add({
      mimeType: blob.type,
      blob,
      createdAt: new Date().toISOString(),
    } satisfies ImageRecord),
  );
  await txDone(tx);
  return Number(id);
}

async function getAllByIndex<T>(
  db: IDBDatabase,
  storeName: string,
  indexName: string,
  key: IDBValidKey,
): Promise<T[]> {
  const tx = db.transaction(storeName, "readonly");
  const store = tx.objectStore(storeName);
  return (await reqPromise(store.index(indexName).getAll(key))) as T[];
}

async function getAllFromStore<T>(db: IDBDatabase, storeName: string): Promise<T[]> {
  const tx = db.transaction(storeName, "readonly");
  return (await reqPromise(tx.objectStore(storeName).getAll())) as T[];
}

async function getRoomRecord(db: IDBDatabase, roomId: number): Promise<RoomRecord | null> {
  const tx = db.transaction("rooms", "readonly");
  const rec = (await reqPromise(tx.objectStore("rooms").get(roomId))) as RoomRecord | undefined;
  return rec ?? null;
}

async function buildRoom(db: IDBDatabase, rec: RoomRecord): Promise<Room> {
  const roomId = rec.id!;
  const [photos, versions, renders] = await Promise.all([
    getAllByIndex<RoomPhotoRecord>(db, "photos", "by_room", roomId),
    getAllByIndex<SceneVersionRecord>(db, "versions", "by_room", roomId),
    getAllByIndex<RenderRecord>(db, "renders", "by_room", roomId),
  ]);
  photos.sort((a, b) => (a.id ?? 0) - (b.id ?? 0));
  const resolvedPhotos = await Promise.all(
    photos.map(async (p) => ({
      id: p.id!,
      url: await getImageUrl(db, p.imageId),
      createdAt: p.createdAt,
    })),
  );
  return {
    id: roomId,
    name: rec.name,
    scene: normalizeScene(rec.scene),
    photos: resolvedPhotos,
    versionCount: versions.length,
    renderCount: renders.length,
    createdAt: rec.createdAt,
    updatedAt: rec.updatedAt,
  };
}

async function commitScene(
  db: IDBDatabase,
  roomId: number,
  scene: SceneGraph,
  source: SceneVersionSource,
  summary: string,
): Promise<RoomRecord> {
  const now = new Date().toISOString();
  const tx = db.transaction(["rooms", "versions"], "readwrite");
  const roomStore = tx.objectStore("rooms");
  const versionStore = tx.objectStore("versions");
  const existing = (await reqPromise(roomStore.get(roomId))) as RoomRecord | undefined;
  if (!existing) throw new Error("Room not found");

  const versionId = Number(
    await reqPromise(
      versionStore.add({
        roomId,
        scene,
        source,
        summary,
        createdAt: now,
      } satisfies SceneVersionRecord),
    ),
  );
  const updated: RoomRecord = {
    ...existing,
    name: scene.roomName,
    scene,
    currentVersionId: versionId,
    updatedAt: now,
  };
  await reqPromise(roomStore.put(updated));
  await txDone(tx);
  return updated;
}

export async function listRooms(): Promise<RoomSummary[]> {
  const db = await openDb();
  const [rooms, photos, renders] = await Promise.all([
    getAllFromStore<RoomRecord>(db, "rooms"),
    getAllFromStore<RoomPhotoRecord>(db, "photos"),
    getAllFromStore<RenderRecord>(db, "renders"),
  ]);
  rooms.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  const photoCounts = new Map<number, number>();
  const firstPhoto = new Map<number, number>();
  for (const p of [...photos].sort((a, b) => (a.id ?? 0) - (b.id ?? 0))) {
    photoCounts.set(p.roomId, (photoCounts.get(p.roomId) ?? 0) + 1);
    if (!firstPhoto.has(p.roomId)) firstPhoto.set(p.roomId, p.imageId);
  }

  const renderCounts = new Map<number, number>();
  const latestPhotoreal = new Map<number, number>();
  for (const r of [...renders].sort((a, b) => (b.id ?? 0) - (a.id ?? 0))) {
    renderCounts.set(r.roomId, (renderCounts.get(r.roomId) ?? 0) + 1);
    if (r.kind === "photoreal" && !latestPhotoreal.has(r.roomId)) {
      latestPhotoreal.set(r.roomId, r.imageId);
    }
  }

  return Promise.all(
    rooms.map(async (r) => {
      const id = r.id!;
      const scene = normalizeScene(r.scene);
      const coverId = latestPhotoreal.get(id) ?? firstPhoto.get(id);
      return {
        id,
        name: r.name,
        style: scene.style,
        dimensions: scene.dimensions,
        floorColor: scene.floorColor,
        wallColor: scene.wallColor,
        objectCount: scene.objects.length,
        photoCount: photoCounts.get(id) ?? 0,
        renderCount: renderCounts.get(id) ?? 0,
        coverUrl: coverId ? await getImageUrl(db, coverId) : null,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      };
    }),
  );
}

export async function getRoom(roomId: number): Promise<Room> {
  const db = await openDb();
  const rec = await getRoomRecord(db, roomId);
  if (!rec) throw new Error("Room not found");
  return buildRoom(db, rec);
}

export async function analyzeRoom(input: {
  photos: PhotoUpload[];
  notes?: string;
}): Promise<Room> {
  if (!input.photos.length || input.photos.length > 8) {
    throw new Error("Provide between 1 and 8 photos.");
  }
  for (const p of input.photos) {
    if (!ALLOWED_IMAGE_MIMES.has(p.mimeType)) {
      throw new Error(`Unsupported image type: ${p.mimeType}`);
    }
    if ((p.dataBase64.length * 3) / 4 > MAX_PHOTO_BYTES) {
      throw new Error("Each photo must be under 7 MB.");
    }
  }

  const scene = await analyzePhotosWithGemini(input.photos, input.notes);
  const db = await openDb();

  const imageIds: number[] = [];
  for (const p of input.photos) {
    imageIds.push(await saveImageBlob(db, p.dataBase64, p.mimeType));
  }

  const now = new Date().toISOString();
  const tx = db.transaction(["rooms", "photos"], "readwrite");
  const roomId = Number(
    await reqPromise(
      tx.objectStore("rooms").add({
        name: scene.roomName,
        scene,
        currentVersionId: null,
        createdAt: now,
        updatedAt: now,
      } satisfies RoomRecord),
    ),
  );
  const photoStore = tx.objectStore("photos");
  for (const imageId of imageIds) {
    await reqPromise(
      photoStore.add({
        roomId,
        imageId,
        createdAt: now,
      } satisfies RoomPhotoRecord),
    );
  }
  await txDone(tx);

  const summary = `Analyzed ${input.photos.length} photo${input.photos.length === 1 ? "" : "s"}: ${scene.objects.length} objects, ${scene.dimensions.width} x ${scene.dimensions.depth} m`;
  const updated = await commitScene(db, roomId, scene, "analysis", summary);
  return buildRoom(db, updated);
}

export async function updateRoomName(roomId: number, name: string): Promise<Room> {
  const cleanName = name.trim().slice(0, 120);
  if (!cleanName) throw new Error("Room name cannot be empty.");
  const db = await openDb();
  const tx = db.transaction("rooms", "readwrite");
  const store = tx.objectStore("rooms");
  const rec = (await reqPromise(store.get(roomId))) as RoomRecord | undefined;
  if (!rec) throw new Error("Room not found");
  const updated: RoomRecord = {
    ...rec,
    name: cleanName,
    scene: { ...normalizeScene(rec.scene), roomName: cleanName },
    updatedAt: new Date().toISOString(),
  };
  await reqPromise(store.put(updated));
  await txDone(tx);
  return buildRoom(db, updated);
}

export async function deleteRoom(roomId: number): Promise<void> {
  const db = await openDb();
  const [photos, versions, renders] = await Promise.all([
    getAllByIndex<RoomPhotoRecord>(db, "photos", "by_room", roomId),
    getAllByIndex<SceneVersionRecord>(db, "versions", "by_room", roomId),
    getAllByIndex<RenderRecord>(db, "renders", "by_room", roomId),
  ]);
  const imageIds = [
    ...photos.map((p) => p.imageId),
    ...renders.map((r) => r.imageId),
  ];

  const tx = db.transaction(["rooms", "photos", "versions", "renders", "images"], "readwrite");
  tx.objectStore("rooms").delete(roomId);
  for (const p of photos) if (p.id != null) tx.objectStore("photos").delete(p.id);
  for (const v of versions) if (v.id != null) tx.objectStore("versions").delete(v.id);
  for (const r of renders) if (r.id != null) tx.objectStore("renders").delete(r.id);
  for (const id of imageIds) tx.objectStore("images").delete(id);
  await txDone(tx);

  for (const id of imageIds) revokeImageUrl(id);
}

export async function saveRoomScene(
  roomId: number,
  sceneInput: SceneGraph,
  summary?: string,
): Promise<Room> {
  const db = await openDb();
  const scene = normalizeScene(sceneInput);
  const cleanSummary = summary?.trim().slice(0, 300) || "Manual edits";
  const updated = await commitScene(db, roomId, scene, "manual", cleanSummary);
  return buildRoom(db, updated);
}

export async function aiEditRoom(roomId: number, instruction: string): Promise<AiEditResult> {
  const cleanInstruction = instruction.trim();
  if (!cleanInstruction) throw new Error("Provide an instruction.");
  const db = await openDb();
  const rec = await getRoomRecord(db, roomId);
  if (!rec) throw new Error("Room not found");

  const before = normalizeScene(rec.scene);
  const edited = await editSceneWithGemini(before, cleanInstruction);
  const updated = await commitScene(db, roomId, edited.scene, "ai_edit", edited.summary);
  return {
    room: await buildRoom(db, updated),
    summary: edited.summary,
    addedIds: edited.addedIds,
    removedIds: edited.removedIds,
    modifiedIds: edited.modifiedIds,
  };
}

export async function listRoomVersions(roomId: number): Promise<SceneVersion[]> {
  const db = await openDb();
  const rec = await getRoomRecord(db, roomId);
  if (!rec) throw new Error("Room not found");
  const versions = await getAllByIndex<SceneVersionRecord>(db, "versions", "by_room", roomId);
  versions.sort((a, b) => (b.id ?? 0) - (a.id ?? 0));
  return versions.map((v) => ({
    id: v.id!,
    roomId: v.roomId,
    source: v.source,
    summary: v.summary,
    objectCount: Array.isArray(v.scene?.objects) ? v.scene.objects.length : 0,
    isCurrent: v.id === rec.currentVersionId,
    createdAt: v.createdAt,
  }));
}

export async function restoreRoomVersion(roomId: number, versionId: number): Promise<Room> {
  const db = await openDb();
  const tx = db.transaction("versions", "readonly");
  const version = (await reqPromise(tx.objectStore("versions").get(versionId))) as
    | SceneVersionRecord
    | undefined;
  if (!version || version.roomId !== roomId) {
    throw new Error("Version not found");
  }
  const scene = normalizeScene(version.scene);
  const when = version.createdAt.slice(0, 16).replace("T", " ");
  const updated = await commitScene(
    db,
    roomId,
    scene,
    "restore",
    `Restored version from ${when} UTC`,
  );
  return buildRoom(db, updated);
}

export async function getRoomInsights(roomId: number): Promise<RoomInsights> {
  const db = await openDb();
  const rec = await getRoomRecord(db, roomId);
  if (!rec) throw new Error("Room not found");
  return computeInsights(normalizeScene(rec.scene));
}

export async function listRoomRenders(roomId: number): Promise<Render[]> {
  const db = await openDb();
  const renders = await getAllByIndex<RenderRecord>(db, "renders", "by_room", roomId);
  renders.sort((a, b) => (b.id ?? 0) - (a.id ?? 0));
  return Promise.all(
    renders.map(async (r) => ({
      id: r.id!,
      roomId: r.roomId,
      kind: r.kind,
      instruction: r.instruction,
      url: await getImageUrl(db, r.imageId),
      createdAt: r.createdAt,
    })),
  );
}

async function getRoomPhotosInline(db: IDBDatabase, roomId: number, limit: number): Promise<InlineImage[]> {
  const photos = await getAllByIndex<RoomPhotoRecord>(db, "photos", "by_room", roomId);
  photos.sort((a, b) => (a.id ?? 0) - (b.id ?? 0));
  const slice = photos.slice(0, limit);
  const result: InlineImage[] = [];
  for (const p of slice) {
    const tx = db.transaction("images", "readonly");
    const rec = (await reqPromise(tx.objectStore("images").get(p.imageId))) as ImageRecord | undefined;
    if (rec) {
      result.push({
        data: await blobToBase64(rec.blob),
        mimeType: rec.mimeType,
      });
    }
  }
  return result;
}

export async function createRoomRender(
  roomId: number,
  input: { kind: RenderKind; instruction?: string },
): Promise<Render> {
  const db = await openDb();
  const rec = await getRoomRecord(db, roomId);
  if (!rec) throw new Error("Room not found");
  const scene = normalizeScene(rec.scene);
  const refPhotos =
    input.kind === "photoreal" ? await getRoomPhotosInline(db, roomId, 3) : [];
  const generated = await renderRoomWithGemini(
    scene,
    input.kind,
    input.instruction ?? null,
    refPhotos,
  );
  const imageId = await saveImageBlob(db, generated.data, generated.mimeType);
  const createdAt = new Date().toISOString();
  const instruction = input.instruction?.trim() || null;
  const tx = db.transaction("renders", "readwrite");
  const id = Number(
    await reqPromise(
      tx.objectStore("renders").add({
        roomId,
        kind: input.kind,
        instruction,
        imageId,
        createdAt,
      } satisfies RenderRecord),
    ),
  );
  await txDone(tx);
  return {
    id,
    roomId,
    kind: input.kind,
    instruction,
    url: await getImageUrl(db, imageId),
    createdAt,
  };
}

export async function deleteRoomRender(roomId: number, renderId: number): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(["renders", "images"], "readwrite");
  const renderStore = tx.objectStore("renders");
  const rec = (await reqPromise(renderStore.get(renderId))) as RenderRecord | undefined;
  if (!rec || rec.roomId !== roomId) {
    throw new Error("Render not found");
  }
  renderStore.delete(renderId);
  tx.objectStore("images").delete(rec.imageId);
  await txDone(tx);
  revokeImageUrl(rec.imageId);
}

export async function getStats(): Promise<Stats> {
  const db = await openDb();
  const [rooms, renders, versions] = await Promise.all([
    getAllFromStore<RoomRecord>(db, "rooms"),
    getAllFromStore<RenderRecord>(db, "renders"),
    getAllFromStore<SceneVersionRecord>(db, "versions"),
  ]);

  const categories = new Map<string, number>();
  const styles = new Map<string, number>();
  let totalObjects = 0;
  let totalFloorArea = 0;
  for (const r of rooms) {
    const scene = normalizeScene(r.scene);
    totalObjects += scene.objects.length;
    totalFloorArea += scene.dimensions.width * scene.dimensions.depth;
    const style = scene.style.toLowerCase();
    styles.set(style, (styles.get(style) ?? 0) + 1);
    for (const o of scene.objects) {
      categories.set(o.category, (categories.get(o.category) ?? 0) + 1);
    }
  }

  return {
    totalRooms: rooms.length,
    totalObjects,
    totalRenders: renders.length,
    totalFloorArea: Math.round(totalFloorArea * 100) / 100,
    totalEdits: versions.filter((v) => v.source !== "analysis").length,
    categoryCounts: [...categories.entries()]
      .map(([category, count]) => ({
        category: category as Stats["categoryCounts"][number]["category"],
        count,
      }))
      .sort((a, b) => b.count - a.count),
    styleCounts: [...styles.entries()]
      .map(([style, count]) => ({ style, count }))
      .sort((a, b) => b.count - a.count),
  };
}

export async function listActivity(): Promise<ActivityItem[]> {
  const db = await openDb();
  const [rooms, versions, renders] = await Promise.all([
    getAllFromStore<RoomRecord>(db, "rooms"),
    getAllFromStore<SceneVersionRecord>(db, "versions"),
    getAllFromStore<RenderRecord>(db, "renders"),
  ]);
  const roomNames = new Map(rooms.map((r) => [r.id!, r.name]));

  const versionItems: ActivityItem[] = versions
    .filter((v) => roomNames.has(v.roomId))
    .map((v) => ({
      id: `version-${v.id}`,
      type: v.source,
      roomId: v.roomId,
      roomName: roomNames.get(v.roomId)!,
      summary: v.summary,
      imageUrl: null,
      createdAt: v.createdAt,
    }));

  const renderItems: ActivityItem[] = await Promise.all(
    renders
      .filter((r) => roomNames.has(r.roomId))
      .map(async (r) => ({
        id: `render-${r.id}`,
        type: "render" as const,
        roomId: r.roomId,
        roomName: roomNames.get(r.roomId)!,
        summary:
          (r.kind === "floorplan"
            ? "Generated an architectural floorplan"
            : "Generated a photorealistic view") +
          (r.instruction ? ` (${r.instruction})` : ""),
        imageUrl: await getImageUrl(db, r.imageId),
        createdAt: r.createdAt,
      })),
  );

  return [...versionItems, ...renderItems]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 30);
}
