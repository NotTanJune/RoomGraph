import { createContext, useContext, useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import {
  Plus,
  LayoutGrid,
  AlertTriangle,
  KeyRound,
  ShieldCheck,
  CheckCircle2,
  Loader2,
  ChevronDown,
  RotateCcw,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { useGetAiStatus } from "@/lib/api";
import {
  DEFAULT_IMAGE_MODEL,
  DEFAULT_TEXT_VISION_MODEL,
  isValidGeminiKeyFormat,
  maskKey,
  resetModelConfig,
  setModelConfig,
  setUserApiKey,
  useApiKeyState,
  type KeyStorageMode,
} from "@/lib/api-key";
import { verifyGeminiKey } from "@/lib/gemini";
import { cn } from "@/lib/utils";

const ApiKeyModalContext = createContext<(() => void) | null>(null);

export function useOpenApiKeyModal() {
  return useContext(ApiKeyModalContext);
}

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect
        x="3"
        y="3"
        width="26"
        height="26"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
      />
      <path
        d="M3 17 H15 V29"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <path
        d="M15 11 A6 6 0 0 1 21 17"
        fill="none"
        stroke="hsl(var(--primary))"
        strokeWidth="1.6"
      />
      <circle cx="22.5" cy="9.5" r="2.6" fill="hsl(var(--primary))" />
    </svg>
  );
}

function AiStatusPill({ onOpen }: { onOpen: () => void }) {
  const { data } = useGetAiStatus();
  const { mode } = useApiKeyState();
  return (
    <button
      data-testid="button-api-key"
      onClick={onOpen}
      title={
        data.configured
          ? `Vision: ${data.textVisionModel} / Image: ${data.imageModel}`
          : "Add your Gemini API key"
      }
      className={cn(
        "inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs transition-colors hover:border-primary hover:text-foreground",
        data.configured
          ? "border-border text-muted-foreground"
          : "border-destructive/40 text-destructive bg-destructive/5",
      )}
    >
      <span
        className={cn(
          "h-1.5 w-1.5 rounded-full",
          data.configured ? "bg-chart-4" : "bg-destructive",
        )}
      />
      <KeyRound className="h-3 w-3" />
      {data.configured
        ? mode === "session"
          ? "Key (tab)"
          : "Your key"
        : "Add API key"}
    </button>
  );
}

function ApiKeyDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const { key: userKey, mode: savedMode, textVisionModel, imageModel } =
    useApiKeyState();
  const [value, setValue] = useState("");
  const [mode, setMode] = useState<KeyStorageMode>(savedMode);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verified, setVerified] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [textModelInput, setTextModelInput] = useState(textVisionModel);
  const [imageModelInput, setImageModelInput] = useState(imageModel);

  const handleOpenChange = (next: boolean) => {
    if (next) {
      setMode(savedMode);
      setError(null);
      setVerified(false);
      setTextModelInput(textVisionModel);
      setImageModelInput(imageModel);
    } else {
      setValue("");
      setError(null);
      setVerified(false);
    }
    onOpenChange(next);
  };

  const removeKey = () => {
    setUserApiKey("", mode);
    setValue("");
    setError(null);
    setVerified(false);
  };

  const saveKey = async (verify: boolean) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    if (!isValidGeminiKeyFormat(trimmed)) {
      setError(
        "That does not look like a valid Gemini API key (expected 20–200 letters, numbers, dashes or underscores).",
      );
      return;
    }
    setError(null);
    if (verify) {
      setVerifying(true);
      const result = await verifyGeminiKey(trimmed);
      setVerifying(false);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setVerified(true);
    }
    setUserApiKey(trimmed, mode);
    setValue("");
    setTimeout(() => handleOpenChange(false), verify ? 450 : 0);
  };

  const handleModeSwitch = (nextMode: KeyStorageMode) => {
    setMode(nextMode);
    if (userKey && !value.trim()) {
      setUserApiKey(userKey, nextMode);
    }
  };

  const saveModels = () => {
    setModelConfig(textModelInput, imageModelInput);
  };

  const modelsModified =
    textModelInput.trim() !== textVisionModel ||
    imageModelInput.trim() !== imageModel;

  const isNonDefaultModels =
    textVisionModel !== DEFAULT_TEXT_VISION_MODEL ||
    imageModel !== DEFAULT_IMAGE_MODEL;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="bg-card">
        <DialogTitle className="font-display text-3xl font-normal">
          Gemini API key
        </DialogTitle>
        <DialogDescription className="flex items-start gap-2 text-xs leading-relaxed">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-chart-4" />
          <span>
            Bring your own Google Gemini API key. It stays strictly in your
            browser and connects directly to Google&apos;s API — never stored on
            any server.
          </span>
        </DialogDescription>

        {userKey && (
          <div className="flex items-center justify-between rounded border border-border bg-background/60 px-3 py-2 text-sm">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-3.5 w-3.5 text-chart-4" />
              <span className="font-mono">{maskKey(userKey)}</span>
              <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                {savedMode === "session" ? "This tab only" : "Saved"}
              </span>
            </div>
            <button
              data-testid="button-remove-key"
              type="button"
              onClick={removeKey}
              className="text-xs text-muted-foreground hover:text-destructive"
            >
              Remove
            </button>
          </div>
        )}

        <div className="space-y-2">
          <input
            autoFocus
            type="password"
            autoComplete="off"
            spellCheck={false}
            data-testid="input-api-key"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && value.trim() && !verifying) {
                void saveKey(true);
              }
            }}
            placeholder={
              userKey ? "Replace with a new key" : "Paste your Gemini key (AIza…)"
            }
            className="w-full rounded border border-input bg-background/60 px-3 py-2 font-mono text-sm outline-none focus:border-primary"
          />

          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-muted-foreground">Storage:</span>
            <div className="inline-flex rounded border border-border bg-background/60 p-0.5">
              {(
                [
                  ["local", "Remember in browser"],
                  ["session", "This tab only"],
                ] as const
              ).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => handleModeSwitch(m)}
                  className={cn(
                    "rounded-sm px-2.5 py-1 text-[11px] transition-colors",
                    mode === m
                      ? "bg-secondary text-secondary-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <p className="rounded border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
              {error}
            </p>
          )}
          {verified && (
            <p className="flex items-center gap-1.5 text-xs text-chart-4">
              <CheckCircle2 className="h-3.5 w-3.5" /> Key verified and saved.
            </p>
          )}
        </div>

        <div className="flex items-center justify-between gap-2">
          <a
            href="https://aistudio.google.com/apikey"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-primary hover:underline"
          >
            Get a free Gemini key ↗
          </a>
          <div className="flex items-center gap-2">
            {error && value.trim() && isValidGeminiKeyFormat(value) && (
              <button
                type="button"
                onClick={() => void saveKey(false)}
                className="rounded border border-border px-3 py-2 text-xs text-muted-foreground hover:text-foreground"
              >
                Save anyway
              </button>
            )}
            <button
              data-testid="button-save-key"
              type="button"
              disabled={!value.trim() || verifying}
              onClick={() => void saveKey(true)}
              className="inline-flex items-center gap-1.5 rounded bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-40"
            >
              {verifying && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {verifying ? "Verifying…" : "Verify & save"}
            </button>
          </div>
        </div>

        <div className="border-t border-border pt-3">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="flex w-full items-center justify-between text-xs text-muted-foreground hover:text-foreground"
          >
            <span>
              Model settings
              {isNonDefaultModels ? " (custom)" : ""}
            </span>
            <ChevronDown
              className={cn(
                "h-3.5 w-3.5 transition-transform",
                showAdvanced && "rotate-180",
              )}
            />
          </button>
          {showAdvanced && (
            <div className="mt-3 space-y-2.5 text-xs">
              <label className="block space-y-1">
                <span className="tick-label text-muted-foreground">
                  Analysis &amp; editing model
                </span>
                <input
                  value={textModelInput}
                  onChange={(e) => setTextModelInput(e.target.value)}
                  className="w-full rounded border border-input bg-background/60 px-2.5 py-1.5 font-mono text-xs outline-none focus:border-primary"
                />
              </label>
              <label className="block space-y-1">
                <span className="tick-label text-muted-foreground">
                  Image render model
                </span>
                <input
                  value={imageModelInput}
                  onChange={(e) => setImageModelInput(e.target.value)}
                  className="w-full rounded border border-input bg-background/60 px-2.5 py-1.5 font-mono text-xs outline-none focus:border-primary"
                />
              </label>
              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => {
                    resetModelConfig();
                    setTextModelInput(DEFAULT_TEXT_VISION_MODEL);
                    setImageModelInput(DEFAULT_IMAGE_MODEL);
                  }}
                  className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
                >
                  <RotateCcw className="h-3 w-3" /> Reset defaults
                </button>
                <button
                  type="button"
                  disabled={!modelsModified}
                  onClick={saveModels}
                  className="rounded border border-border px-2.5 py-1 text-xs hover:border-primary hover:text-primary disabled:opacity-40"
                >
                  Apply models
                </button>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function AiNotice() {
  const { data } = useGetAiStatus();
  const openModal = useOpenApiKeyModal();
  if (data.configured) return null;
  return (
    <div
      data-testid="notice-ai"
      className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-destructive/30 bg-destructive/5 px-4 py-2.5 text-sm"
    >
      <span className="flex items-center gap-2">
        <AlertTriangle className="h-4 w-4 text-destructive shrink-0" />
        Add your own Gemini API key to analyze photos, edit with AI, and
        generate renders.
      </span>
      {openModal && (
        <button
          type="button"
          onClick={openModal}
          className="inline-flex items-center gap-1.5 rounded bg-primary px-3 py-1 text-xs font-medium text-primary-foreground hover:brightness-105"
        >
          <KeyRound className="h-3 w-3" /> Add API key
        </button>
      )}
    </div>
  );
}

export function useAiReady() {
  const { data } = useGetAiStatus();
  return data.configured;
}

export function Shell({ children }: { children: ReactNode }) {
  const [loc] = useLocation();
  const [keyOpen, setKeyOpen] = useState(false);
  const nav = [
    { href: "/", label: "Studio", icon: LayoutGrid, active: loc === "/" },
    {
      href: "/new",
      label: "New analysis",
      icon: Plus,
      active: loc === "/new",
    },
  ];
  return (
    <ApiKeyModalContext.Provider value={() => setKeyOpen(true)}>
      <div className="min-h-[100dvh] flex flex-col">
        <header className="sticky top-0 z-40 border-b border-border/80 bg-background/85 backdrop-blur">
          <div className="mx-auto flex h-14 max-w-[1600px] items-center gap-6 px-4 md:px-6">
            <Link
              href="/"
              data-testid="link-home"
              className="flex items-center gap-2.5 text-foreground"
            >
              <LogoMark className="h-6 w-6" />
              <span className="font-display text-[22px] leading-none">
                RoomGraph
              </span>
            </Link>
            <nav className="flex items-center gap-1">
              {nav.map((n) => (
                <Link
                  key={n.href}
                  href={n.href}
                  data-testid={`link-nav-${n.label.toLowerCase().replace(" ", "-")}`}
                  className={cn(
                    "relative flex items-center gap-1.5 rounded px-3 py-1.5 text-sm transition-colors",
                    n.active
                      ? "text-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <n.icon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{n.label}</span>
                  {n.active && (
                    <span className="absolute -bottom-[11px] left-3 right-3 h-[2px] bg-primary" />
                  )}
                </Link>
              ))}
            </nav>
            <div className="ml-auto flex items-center gap-3">
              <AiStatusPill onOpen={() => setKeyOpen(true)} />
            </div>
          </div>
        </header>
        <main className="flex-1">{children}</main>
      </div>
      <ApiKeyDialog open={keyOpen} onOpenChange={setKeyOpen} />
    </ApiKeyModalContext.Provider>
  );
}
