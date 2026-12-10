import { ApiError, GoogleGenAI, Modality, ThinkingLevel } from "@google/genai";
import type { PhotoUpload, RenderKind, SceneGraph } from "@/types/room";
import { getModelConfig, getUserApiKey, isValidGeminiKeyFormat } from "./api-key";
import { resolveLayout } from "./layout";
import {
  ANALYSIS_JSON_SCHEMA,
  describeScene,
  diffScenes,
  EDIT_JSON_SCHEMA,
  normalizeScene,
  SCENE_SCHEMA_PROMPT,
} from "./scene-engine";

export interface InlineImage {
  data: string; // raw base64
  mimeType: string;
}

type Part = { text: string } | { inlineData: InlineImage };

export class AiNotConfiguredError extends Error {
  constructor() {
    super("No Gemini API key configured. Click \"Add API key\" in the top bar to enter your own key.");
    this.name = "AiNotConfiguredError";
  }
}

export class AiResponseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiResponseError";
  }
}

const ANALYSIS_SYSTEM = `You are RoomGraph, an expert spatial analyst and interior surveyor.
You receive several photos of ONE room taken from different viewpoints. Fuse them into a single, consistent
3D spatial scene graph of the room.

Work in two steps and write both into the JSON:
1. "survey": careful reasoning notes. For EACH photo: where the camera stands, which direction it faces and
   which walls/corners are visible. Then list every wall (north/east/south/west) with the windows, doors and
   furniture along it IN ORDER from one corner to the other, with estimated widths that must add up to at most
   the wall length. Note what sits in the free floor between furniture.
2. "scene": the scene graph derived strictly from the survey.

Rules:
- Cross-reference all photos. The same physical object seen in several photos must appear ONCE.
- Treat the wall the camera faces in the FIRST photo as the NORTH wall; derive the other walls from that
  (turning right from north is east).
- Estimate real dimensions in meters from reference cues: doors are about 2.0-2.1m tall and 0.8-0.9m wide,
  standard ceilings 2.4-2.8m, desks/tables ~0.75m tall, chair seats ~0.45m (backrest top ~0.9m),
  wardrobes 1.8-2.2m tall, sofas ~0.85m deep.
- Include every significant item: furniture, rugs, lamps, plants, TVs, fans, storage boxes, baskets.
  Use "generic" for anything not in the category list.
- Every object needs a realistic width, depth AND height. Never leave a size at a placeholder value.
- Place objects where they actually are. Objects that touch a wall must be flush against it using the placement formulas.
- Footprints must not overlap. If two items look close, place them side by side along the wall.
- Colors must be the actual dominant colors you observe, as hex.
- Descriptions: short and specific (material, shape, where it sits).
- roomName: short and descriptive (e.g. "Sunlit Studio Bedroom").

${SCENE_SCHEMA_PROMPT}`;

const EDIT_SYSTEM = `You are RoomGraph's scene editor. You receive the current spatial scene graph of a room as JSON
and an instruction from the user. Apply the instruction by editing the JSON.

Rules:
- Return { "scene": <the full updated scene graph>, "summary": "<one sentence describing what changed>" }.
- Keep EVERY object that the instruction does not affect EXACTLY as it is, with the same id. Never drop objects.
- Modified objects keep their id. New objects get a new unique snake_case id (e.g. "armchair_2").
- Use realistic dimensions and keep everything inside the room, not overlapping other furniture, and clear of door swings.
- "Against a wall" means the object's back is flush to that wall (use the placement formulas).
- You may change room-level fields (style, colors, openings, dimensions) only if asked.

${SCENE_SCHEMA_PROMPT}`;

function getClient(overrideKey?: string): GoogleGenAI {
  const apiKey = (overrideKey ?? getUserApiKey()).trim();
  if (!apiKey || !isValidGeminiKeyFormat(apiKey)) {
    throw new AiNotConfiguredError();
  }
  return new GoogleGenAI({ apiKey });
}

function stripFences(text: string): string {
  const trimmed = text.trim();
  const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/);
  return match ? match[1] : trimmed;
}

/** Strip anything that might resemble an API key from error strings before surfacing to UI. */
function redactSecrets(msg: string): string {
  return msg.replace(/AIza[0-9A-Za-z_-]{10,}/g, "[REDACTED_KEY]");
}

function shortGeminiMessage(msg: string): string {
  let clean = msg;
  try {
    const parsed = JSON.parse(msg) as { error?: { message?: string } };
    if (parsed.error?.message) clean = parsed.error.message;
  } catch {
    // not JSON
  }
  return redactSecrets(clean).slice(0, 280);
}

export function formatGeminiError(err: unknown): Error {
  if (err instanceof AiNotConfiguredError || err instanceof AiResponseError) {
    return err;
  }
  if (err instanceof ApiError) {
    if (err.status === 429) {
      return new Error("Gemini rate limit reached. Wait a moment and try again.");
    }
    if (err.status === 401 || err.status === 403) {
      return new Error(`Gemini API key rejected: ${shortGeminiMessage(err.message)}`);
    }
    if (err.status === 404) {
      return new Error(
        `Model not available for this API key (${shortGeminiMessage(err.message)}). You can change the model in API key settings.`,
      );
    }
    if (err.status === 400) {
      return new Error(`Gemini rejected the request: ${shortGeminiMessage(err.message)}`);
    }
    return new Error(`Gemini request failed: ${shortGeminiMessage(err.message)}`);
  }
  if (err instanceof Error) {
    return new Error(redactSecrets(err.message));
  }
  return new Error("Gemini request failed.");
}

async function withRetry<T>(fn: () => Promise<T>, attempts = 2): Promise<T> {
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      last = err;
      const transient =
        err instanceof AiResponseError ||
        (err instanceof ApiError && err.status >= 500);
      if (!transient || i === attempts - 1) throw formatGeminiError(err);
      await new Promise((r) => setTimeout(r, 1200));
    }
  }
  throw formatGeminiError(last);
}

async function generateJson(
  parts: Part[],
  systemInstruction: string,
  opts: { schema?: unknown; deepThinking?: boolean } = {},
): Promise<unknown> {
  const { textVisionModel } = getModelConfig();
  return withRetry(async () => {
    const ai = getClient();
    const response = await ai.models.generateContent({
      model: textVisionModel,
      contents: [{ role: "user", parts }],
      config: {
        systemInstruction,
        responseMimeType: "application/json",
        ...(opts.schema ? { responseJsonSchema: opts.schema } : {}),
        ...(opts.deepThinking
          ? { thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH } }
          : {}),
        maxOutputTokens: 32768,
        temperature: 0.2,
      },
    });
    const text = response.text;
    if (!text) {
      throw new AiResponseError("Gemini returned an empty response.");
    }
    try {
      return JSON.parse(stripFences(text));
    } catch {
      throw new AiResponseError("Gemini returned malformed JSON.");
    }
  });
}

async function generateImageFromParts(parts: Part[]): Promise<InlineImage> {
  const { imageModel } = getModelConfig();
  return withRetry(async () => {
    const ai = getClient();
    const response = await ai.models.generateContent({
      model: imageModel,
      contents: [{ role: "user", parts }],
      config: {
        responseModalities: [Modality.TEXT, Modality.IMAGE],
      },
    });
    const imagePart = response.candidates?.[0]?.content?.parts?.find(
      (p) => p.inlineData?.data,
    );
    if (!imagePart?.inlineData?.data) {
      throw new AiResponseError(
        "Gemini did not return an image. Try again or adjust the direction.",
      );
    }
    const rawMime = imagePart.inlineData.mimeType || "image/png";
    const safeMime =
      rawMime === "image/jpeg" || rawMime === "image/webp" || rawMime === "image/png"
        ? rawMime
        : "image/png";
    return {
      data: imagePart.inlineData.data,
      mimeType: safeMime,
    };
  });
}

/** Verify a user-provided API key against Gemini's model list endpoint. */
export async function verifyGeminiKey(apiKey: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const trimmed = apiKey.trim();
  if (!isValidGeminiKeyFormat(trimmed)) {
    return { ok: false, message: "Key format looks invalid. Gemini keys usually start with AIza…" };
  }
  try {
    const ai = getClient(trimmed);
    const pager = await ai.models.list({ config: { pageSize: 1 } });
    // Touch the page to ensure the HTTP request completed and succeeded.
    void pager.page;
    return { ok: true };
  } catch (err) {
    return { ok: false, message: formatGeminiError(err).message };
  }
}

export async function analyzePhotosWithGemini(
  photos: PhotoUpload[],
  notes?: string,
): Promise<SceneGraph> {
  const parts: Part[] = [];
  photos.forEach((p, i) => {
    parts.push({ text: `Photo ${i + 1}${i === 0 ? " (defines NORTH)" : ""}:` });
    parts.push({ inlineData: { data: p.dataBase64, mimeType: p.mimeType } });
  });
  parts.push({
    text:
      `Analyze these ${photos.length} photo(s) of the same room. Write the survey first, then the scene graph.` +
      (notes?.trim()
        ? `\nUser notes (trust these over your own estimates): ${notes.trim().slice(0, 2000)}`
        : ""),
  });

  const raw = (await generateJson(parts, ANALYSIS_SYSTEM, {
    schema: ANALYSIS_JSON_SCHEMA,
    deepThinking: true,
  })) as { scene?: unknown };

  return resolveLayout(normalizeScene(raw.scene ?? raw));
}

export async function editSceneWithGemini(
  before: SceneGraph,
  instruction: string,
): Promise<{
  scene: SceneGraph;
  summary: string;
  addedIds: string[];
  removedIds: string[];
  modifiedIds: string[];
}> {
  const cleanInstruction = instruction.trim().slice(0, 2000);
  const raw = (await generateJson(
    [
      { text: `CURRENT SCENE GRAPH:\n${JSON.stringify(before, null, 2)}` },
      { text: `INSTRUCTION: ${cleanInstruction}` },
    ],
    EDIT_SYSTEM,
    { schema: EDIT_JSON_SCHEMA },
  )) as { scene?: unknown; summary?: unknown };

  const edited = normalizeScene(raw.scene ?? raw);
  const firstDiff = diffScenes(before, edited);
  const after = resolveLayout(edited, {
    preferMove: new Set([...firstDiff.addedIds, ...firstDiff.modifiedIds]),
  });
  const diff = diffScenes(before, after);
  const summary =
    typeof raw.summary === "string" && raw.summary.trim()
      ? raw.summary.trim().slice(0, 300)
      : cleanInstruction;

  return { scene: after, summary, ...diff };
}

export async function renderRoomWithGemini(
  scene: SceneGraph,
  kind: RenderKind,
  instruction: string | null,
  referencePhotos: InlineImage[],
): Promise<InlineImage> {
  const cleanInstruction = instruction?.trim().slice(0, 1000) || null;
  const description = describeScene(scene);
  const parts: Part[] = [];

  if (kind === "floorplan") {
    parts.push({
      text: `Create a clean, professional top-down ARCHITECTURAL FLOORPLAN drawing of this room.
Orthographic plan view, north at the top. Crisp black wall lines with proper wall thickness, door swing arcs,
window symbols drawn in the walls, furniture drawn as labeled plan symbols at the exact positions and sizes below,
dimension lines showing the overall width and depth in meters, a small north arrow and a scale bar.
White or light paper background, subtle muted fill colors hinting at each item's color. No perspective, no 3D.
Label each furniture piece with its short name only, spelled correctly. Never write hex color codes, coordinates
or per-item measurements on the drawing; the only numbers allowed are the overall room dimensions and the scale bar.
Coordinates: origin at room center, x increases to the east (right), z increases to the south (down on the plan).

${description}${cleanInstruction ? `\n\nAdditional direction: ${cleanInstruction}` : ""}`,
    });
  } else {
    if (referencePhotos.length > 0) {
      parts.push({
        text: "Reference photos of the ORIGINAL room (use them for architecture, materials, lighting character and camera feel):",
      });
      for (const p of referencePhotos.slice(0, 3)) {
        parts.push({ inlineData: p });
      }
    }
    parts.push({
      text: `Generate a PHOTOREALISTIC interior photograph of this room exactly as described by the scene graph below
(which may differ from the reference photos because the user has rearranged, added or removed furniture).
Eye-level wide-angle shot from a corner, natural light through the windows, realistic materials and shadows,
architectural-digest quality. Furniture positions, sizes, colors and the window/door placement must match the description.
No text, labels or watermarks.

${description}${cleanInstruction ? `\n\nAdditional direction: ${cleanInstruction}` : ""}`,
    });
  }

  return generateImageFromParts(parts);
}
