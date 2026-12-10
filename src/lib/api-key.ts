import { useSyncExternalStore } from "react";

/**
 * User-supplied Gemini API key and optional model overrides.
 * The key stays strictly in the user's browser (sessionStorage or localStorage)
 * and is sent only directly to Google's Gemini API over HTTPS.
 */
const KEY_STORAGE = "roomgraph.geminiKey";
const PERSIST_STORAGE = "roomgraph.geminiKey.persist";
const TEXT_MODEL_STORAGE = "roomgraph.model.textVision";
const IMAGE_MODEL_STORAGE = "roomgraph.model.image";

export const DEFAULT_TEXT_VISION_MODEL = "gemini-3.5-flash";
export const DEFAULT_IMAGE_MODEL = "gemini-nano-banana-3";

export type KeyStorageMode = "local" | "session";

const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((l) => l());
}

function safeGet(storage: Storage | undefined, key: string): string {
  try {
    return storage?.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function safeSet(storage: Storage | undefined, key: string, value: string) {
  try {
    if (value) storage?.setItem(key, value);
    else storage?.removeItem(key);
  } catch {
    // Storage unavailable (e.g. private browsing restrictions) — stays in memory for this session.
  }
}

function readInitialKey(): { key: string; mode: KeyStorageMode } {
  const sessionKey = safeGet(typeof sessionStorage !== "undefined" ? sessionStorage : undefined, KEY_STORAGE);
  if (sessionKey) return { key: sessionKey, mode: "session" };
  const localKey = safeGet(typeof localStorage !== "undefined" ? localStorage : undefined, KEY_STORAGE);
  if (localKey) return { key: localKey, mode: "local" };
  const savedMode = safeGet(typeof localStorage !== "undefined" ? localStorage : undefined, PERSIST_STORAGE);
  return { key: "", mode: savedMode === "session" ? "session" : "local" };
}

function sanitizeModelId(raw: string, fallback: string): string {
  const trimmed = raw.trim();
  return /^[a-zA-Z0-9._-]{3,80}$/.test(trimmed) ? trimmed : fallback;
}

const initial = readInitialKey();
let currentKey = initial.key;
let currentMode: KeyStorageMode = initial.mode;
let currentTextModel = sanitizeModelId(
  safeGet(typeof localStorage !== "undefined" ? localStorage : undefined, TEXT_MODEL_STORAGE),
  DEFAULT_TEXT_VISION_MODEL,
);
let currentImageModel = sanitizeModelId(
  safeGet(typeof localStorage !== "undefined" ? localStorage : undefined, IMAGE_MODEL_STORAGE),
  DEFAULT_IMAGE_MODEL,
);

let snapshot = {
  key: currentKey,
  mode: currentMode,
  textVisionModel: currentTextModel,
  imageModel: currentImageModel,
};

function emitChange() {
  snapshot = {
    key: currentKey,
    mode: currentMode,
    textVisionModel: currentTextModel,
    imageModel: currentImageModel,
  };
  notify();
}

export function isValidGeminiKeyFormat(key: string): boolean {
  const trimmed = key.trim();
  return /^[\w-]{20,200}$/.test(trimmed);
}

export function getUserApiKey(): string {
  return currentKey;
}

export function getModelConfig(): { textVisionModel: string; imageModel: string } {
  return {
    textVisionModel: currentTextModel,
    imageModel: currentImageModel,
  };
}

export function setUserApiKey(key: string, mode: KeyStorageMode = currentMode) {
  const trimmed = key.trim();
  currentKey = trimmed;
  currentMode = mode;

  const ls = typeof localStorage !== "undefined" ? localStorage : undefined;
  const ss = typeof sessionStorage !== "undefined" ? sessionStorage : undefined;

  safeSet(ls, PERSIST_STORAGE, mode);
  if (!trimmed) {
    safeSet(ls, KEY_STORAGE, "");
    safeSet(ss, KEY_STORAGE, "");
  } else if (mode === "session") {
    safeSet(ls, KEY_STORAGE, "");
    safeSet(ss, KEY_STORAGE, trimmed);
  } else {
    safeSet(ss, KEY_STORAGE, "");
    safeSet(ls, KEY_STORAGE, trimmed);
  }
  emitChange();
}

export function setModelConfig(textModel: string, imageModel: string) {
  currentTextModel = sanitizeModelId(textModel, DEFAULT_TEXT_VISION_MODEL);
  currentImageModel = sanitizeModelId(imageModel, DEFAULT_IMAGE_MODEL);
  const ls = typeof localStorage !== "undefined" ? localStorage : undefined;
  safeSet(ls, TEXT_MODEL_STORAGE, currentTextModel === DEFAULT_TEXT_VISION_MODEL ? "" : currentTextModel);
  safeSet(ls, IMAGE_MODEL_STORAGE, currentImageModel === DEFAULT_IMAGE_MODEL ? "" : currentImageModel);
  emitChange();
}

export function resetModelConfig() {
  setModelConfig(DEFAULT_TEXT_VISION_MODEL, DEFAULT_IMAGE_MODEL);
}

export function useApiKeyState() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => snapshot,
  );
}

export function useUserApiKey(): string {
  return useApiKeyState().key;
}

export function maskKey(k: string): string {
  return k.length > 8 ? `${k.slice(0, 4)}…${k.slice(-4)}` : "••••";
}
