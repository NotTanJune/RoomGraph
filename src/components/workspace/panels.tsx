import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import {
  useAiEditRoom,
  useListRoomVersions,
  useRestoreRoomVersion,
  useGetRoomInsights,
  useListRoomRenders,
  useCreateRoomRender,
  useDeleteRoomRender,
  getGetRoomQueryKey,
  getListRoomVersionsQueryKey,
  getGetRoomInsightsQueryKey,
  getListRoomRendersQueryKey,
  getListRoomsQueryKey,
  getGetStatsQueryKey,
  getListActivityQueryKey,
} from "@/lib/api";
import type { AiEditResult, Room, Render, Photo } from "@/types/room";
import { Sparkles, ArrowUp, History, RotateCcw, AlertTriangle, Info, Download, Trash2, Ruler, Camera, Wand2, Hand, ScanLine, ImageOff } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { errMsg, fmt, downloadBlob, CATEGORY_LABEL } from "@/lib/scene";
import { cn } from "@/lib/utils";
import { StagedProgress } from "@/components/staged-progress";
import { FieldLabel } from "@/components/inspector/fields";

export function useInvalidateRoom(roomId: number) {
  const qc = useQueryClient();
  return () => {
    for (const k of [getGetRoomQueryKey(roomId), getListRoomVersionsQueryKey(roomId), getGetRoomInsightsQueryKey(roomId), getListRoomRendersQueryKey(roomId), getListRoomsQueryKey(), getGetStatsQueryKey(), getListActivityQueryKey()]) {
      qc.invalidateQueries({ queryKey: k });
    }
  };
}

const SUGGESTIONS = [
  "Move the desk to the window",
  "Add a reading chair",
];

export function AiEditBox({ roomId, enabled, dirty, onResult }: { roomId: number; enabled: boolean; dirty: boolean; onResult: (r: AiEditResult) => void }) {
  const [text, setText] = useState("");
  const { toast } = useToast();
  const invalidate = useInvalidateRoom(roomId);
  const edit = useAiEditRoom();
  const submit = () => {
    const instruction = text.trim();
    if (!instruction || !enabled) return;
    edit.mutate(
      { roomId, data: { instruction } },
      {
        onSuccess: (r) => {
          onResult(r);
          setText("");
          invalidate();
        },
        onError: (e) => toast({ title: "AI edit failed", description: errMsg(e), variant: "destructive" }),
      },
    );
  };
  if (edit.isPending) {
    return (
      <StagedProgress
        compact
        title="Rearranging the room"
        interval={4000}
        stages={["Reading your instruction", "Checking clearances and walls", "Moving furniture", "Writing the new version"]}
      />
    );
  }
  return (
    <div className="rounded-md border border-border bg-card/90 p-3 shadow-[0_1px_0_hsl(var(--border))]">
      <div className="flex items-start gap-2">
        <Sparkles className="mt-2 h-4 w-4 shrink-0 text-primary" />
        <textarea
          data-testid="input-ai-instruction"
          value={text}
          disabled={!enabled}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          rows={2}
          placeholder={enabled ? "Describe a room change…" : "Add a Gemini key to edit with AI"}
          className="flex-1 resize-none bg-transparent py-1.5 text-sm outline-none placeholder:text-muted-foreground/70 disabled:cursor-not-allowed"
        />
        <button
          data-testid="button-ai-submit"
          onClick={submit}
          disabled={!enabled || !text.trim()}
          className="mt-0.5 flex h-8 w-8 items-center justify-center rounded bg-primary text-primary-foreground transition hover:-translate-y-0.5 disabled:opacity-30 disabled:hover:translate-y-0"
        >
          <ArrowUp className="h-4 w-4" />
        </button>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5 pl-6">
        {SUGGESTIONS.map((s) => (
          <button key={s} disabled={!enabled} onClick={() => setText(s)} data-testid={`button-suggestion-${s.slice(0, 10).replace(/\s/g, "-")}`} className="rounded-full border border-border px-2.5 py-0.5 text-[11px] text-muted-foreground transition hover:border-primary hover:text-primary disabled:opacity-40">
            {s}
          </button>
        ))}
        {dirty && enabled && <span className="ml-auto text-[11px] text-chart-3">AI edits start from the last saved version</span>}
      </div>
    </div>
  );
}

const SOURCE_META: Record<string, { label: string; icon: typeof History }> = {
  analysis: { label: "Analysis", icon: ScanLine },
  manual: { label: "Manual", icon: Hand },
  ai_edit: { label: "AI edit", icon: Wand2 },
  restore: { label: "Restore", icon: RotateCcw },
  render: { label: "Render", icon: Camera },
};
export { SOURCE_META };

export function VersionsPanel({ roomId, onRestored }: { roomId: number; onRestored: (r: Room) => void }) {
  const { data, isLoading, isError, refetch } = useListRoomVersions(roomId, { enabled: !!roomId });
  const restore = useRestoreRoomVersion();
  const invalidate = useInvalidateRoom(roomId);
  const { toast } = useToast();
  if (isLoading) return <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14" />)}</div>;
  if (isError) return <ErrorRow onRetry={() => refetch()} />;
  if (!data?.length) return <p className="text-sm text-muted-foreground">No versions yet.</p>;
  return (
    <ol className="relative space-y-1 border-l border-border pl-4">
      {data.map((v, i) => {
        const meta = SOURCE_META[v.source] ?? SOURCE_META.manual;
        return (
          <li key={v.id} className="rise relative" style={{ animationDelay: `${i * 30}ms` }} data-testid={`row-version-${v.id}`}>
            <span className={cn("absolute -left-[21px] top-3 h-2.5 w-2.5 rounded-full border-2 border-background", v.isCurrent ? "bg-primary" : "bg-muted-foreground/40")} />
            <div className={cn("rounded px-2.5 py-2", v.isCurrent && "bg-primary/5")}>
              <div className="flex items-center gap-2">
                <meta.icon className="h-3 w-3 text-muted-foreground" />
                <span className="tick-label text-muted-foreground">{meta.label} · v{data.length - i}</span>
                <span className="ml-auto text-[11px] text-muted-foreground">{formatDistanceToNow(new Date(v.createdAt), { addSuffix: true })}</span>
              </div>
              <p className="mt-1 text-sm leading-snug">{v.summary || "Untitled change"}</p>
              <div className="mt-1 flex items-center justify-between">
                <span className="font-mono text-[11px] text-muted-foreground">{v.objectCount} objects</span>
                {v.isCurrent ? (
                  <span className="text-[11px] font-medium text-primary">Current</span>
                ) : (
                  <button
                    data-testid={`button-restore-${v.id}`}
                    disabled={restore.isPending}
                    onClick={() =>
                      restore.mutate(
                        { roomId, versionId: v.id },
                        {
                          onSuccess: (r) => { onRestored(r); invalidate(); toast({ title: "Version restored", description: v.summary }); },
                          onError: (e) => toast({ title: "Restore failed", description: errMsg(e), variant: "destructive" }),
                        },
                      )
                    }
                    className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-primary disabled:opacity-40"
                  >
                    <RotateCcw className="h-3 w-3" /> Restore
                  </button>
                )}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function ErrorRow({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="flex items-center justify-between rounded border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm">
      <span>Could not load.</span>
      <button data-testid="button-retry" onClick={onRetry} className="text-primary underline-offset-2 hover:underline">Retry</button>
    </div>
  );
}

export function InsightsPanel({ roomId, dirty, onSelectObjects }: { roomId: number; dirty: boolean; onSelectObjects: (ids: string[]) => void }) {
  const { data, isLoading, isError, refetch } = useGetRoomInsights(roomId, { enabled: !!roomId });
  if (isLoading) return <div className="grid grid-cols-2 gap-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-16" />)}</div>;
  if (isError || !data) return <ErrorRow onRetry={() => refetch()} />;
  const maxCount = Math.max(1, ...data.categoryCounts.map((c) => c.count));
  const metrics = [
    { l: "Floor area", v: fmt(data.floorArea, 1), u: "m²" },
    { l: "Volume", v: fmt(data.volume, 1), u: "m³" },
    { l: "Free floor", v: fmt(data.freeArea, 1), u: "m²" },
    { l: "Glazing", v: fmt(data.glazingArea, 2), u: "m²" },
  ];
  return (
    <div className="space-y-5">
      {dirty && <p className="rounded bg-accent/50 px-2.5 py-1.5 text-[11px]">Insights reflect the last saved version.</p>}
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded border border-border bg-border">
        {metrics.map((m) => (
          <div key={m.l} className="bg-card p-3">
            <FieldLabel>{m.l}</FieldLabel>
            <div className="mt-1 font-display text-3xl leading-none" data-testid={`text-insight-${m.l.replace(" ", "-").toLowerCase()}`}>
              {m.v}<span className="ml-1 font-mono text-xs text-muted-foreground">{m.u}</span>
            </div>
          </div>
        ))}
      </div>
      <div>
        <div className="flex items-baseline justify-between">
          <FieldLabel>Occupancy</FieldLabel>
          <span className="font-mono text-sm" data-testid="text-occupancy">{fmt(data.occupancyPercent, 1)}%</span>
        </div>
        <div className="mt-1.5 h-2 overflow-hidden rounded-sm bg-muted">
          <div className="h-full bg-secondary transition-[width] duration-700" style={{ width: `${Math.min(100, data.occupancyPercent)}%` }} />
        </div>
        <p className="mt-1.5 text-[11px] text-muted-foreground">{fmt(data.occupiedArea, 2)} m² of furniture footprint · {data.windowCount} windows · {data.doorCount} doors</p>
      </div>
      {data.categoryCounts.length > 0 && (
        <div>
          <FieldLabel>Inventory</FieldLabel>
          <ul className="mt-2 space-y-1">
            {data.categoryCounts.map((c) => (
              <li key={c.category} className="flex items-center gap-2 text-xs">
                <span className="w-20 truncate">{CATEGORY_LABEL[c.category] ?? c.category}</span>
                <span className="h-1.5 flex-1 rounded-sm bg-muted"><span className="block h-full rounded-sm bg-primary/70" style={{ width: `${(c.count / maxCount) * 100}%` }} /></span>
                <span className="w-5 text-right font-mono">{c.count}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div>
        <FieldLabel>Layout notes · {data.warnings.length}</FieldLabel>
        {data.warnings.length === 0 ? (
          <p className="mt-2 rounded border border-dashed border-border p-3 text-xs text-muted-foreground">Clear paths, no overlaps. The layout checks out.</p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {data.warnings.map((w, i) => (
              <li key={i}>
                <button
                  data-testid={`button-warning-${i}`}
                  onClick={() => onSelectObjects(w.objectIds)}
                  className={cn(
                    "flex w-full items-start gap-2 rounded border px-2.5 py-2 text-left text-xs transition hover:-translate-y-px",
                    w.severity === "warning" ? "border-primary/30 bg-primary/5" : "border-border bg-background/50",
                  )}
                >
                  {w.severity === "warning" ? <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0 text-primary" /> : <Info className="mt-px h-3.5 w-3.5 shrink-0 text-chart-2" />}
                  <span className="flex-1">{w.message}</span>
                  {w.objectIds.length > 0 && <span className="font-mono text-[10px] text-muted-foreground">{w.objectIds.length} sel</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export function RendersPanel({ roomId, enabled, dirty }: { roomId: number; enabled: boolean; dirty: boolean }) {
  const { data, isLoading, isError, refetch } = useListRoomRenders(roomId, { enabled: !!roomId });
  const create = useCreateRoomRender();
  const del = useDeleteRoomRender();
  const invalidate = useInvalidateRoom(roomId);
  const { toast } = useToast();
  const [kind, setKind] = useState<"floorplan" | "photoreal">("photoreal");
  const [direction, setDirection] = useState("");
  const [open, setOpen] = useState<Render | null>(null);
  const [fresh, setFresh] = useState<number | null>(null);

  const go = () =>
    create.mutate(
      { roomId, data: { kind, instruction: direction.trim() || undefined } },
      {
        onSuccess: (r) => { setFresh(r.id); setDirection(""); invalidate(); toast({ title: kind === "floorplan" ? "Floorplan drawn" : "Render developed", description: "Added to the gallery." }); },
        onError: (e) => toast({ title: "Render failed", description: errMsg(e), variant: "destructive" }),
      },
    );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-1 rounded border border-border p-1">
        {([["photoreal", "Photoreal view", Camera], ["floorplan", "Architectural plan", Ruler]] as const).map(([k, l, I]) => (
          <button key={k} data-testid={`button-kind-${k}`} onClick={() => setKind(k)} className={cn("flex items-center justify-center gap-1.5 rounded px-2 py-1.5 text-xs transition", kind === k ? "bg-secondary text-secondary-foreground" : "text-muted-foreground hover:text-foreground")}>
            <I className="h-3.5 w-3.5" /> {l}
          </button>
        ))}
      </div>
      <input
        data-testid="input-render-direction"
        value={direction}
        onChange={(e) => setDirection(e.target.value)}
        disabled={!enabled}
        placeholder={kind === "photoreal" ? "Direction: late afternoon light, linen textures" : "Direction: include furniture labels"}
        className="w-full rounded border border-input bg-background/60 px-2.5 py-2 text-sm outline-none focus:border-primary"
      />
      <button
        data-testid="button-generate-render"
        disabled={!enabled || create.isPending}
        onClick={go}
        className="flex w-full items-center justify-center gap-2 rounded bg-primary px-3 py-2 text-sm font-medium text-primary-foreground transition hover:brightness-105 disabled:opacity-40"
      >
        <Wand2 className="h-4 w-4" /> {enabled ? "Generate" : "Needs a Gemini key"}
      </button>
      {dirty && <p className="text-[11px] text-chart-3">Renders use the last saved version. Save first to include your edits.</p>}
      {create.isPending && (
        <StagedProgress compact title={kind === "floorplan" ? "Drafting the plan" : "Developing the render"} interval={4500} stages={kind === "floorplan" ? ["Tracing walls", "Placing furniture symbols", "Inking dimensions"] : ["Setting the camera", "Laying in light", "Dressing materials", "Developing the frame"]} />
      )}
      {isLoading ? (
        <div className="grid grid-cols-2 gap-2">{[0, 1].map((i) => <Skeleton key={i} className="aspect-[4/3]" />)}</div>
      ) : isError ? (
        <ErrorRow onRetry={() => refetch()} />
      ) : !data?.length ? (
        <div className="flex flex-col items-center gap-2 rounded border border-dashed border-border px-4 py-8 text-center">
          <ImageOff className="h-5 w-5 text-muted-foreground" />
          <p className="font-display text-xl">No renders yet</p>
          <p className="text-xs text-muted-foreground">Generate a plan sheet or a photoreal view of this layout.</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {data.map((r, i) => (
            <button key={r.id} data-testid={`card-render-${r.id}`} onClick={() => setOpen(r)} className={cn("group relative overflow-hidden rounded border border-border bg-muted text-left", r.id === fresh ? "flash-in ring-2 ring-primary" : "rise")} style={{ animationDelay: `${i * 40}ms` }}>
              <img src={r.url} alt={r.instruction ?? r.kind} className="aspect-[4/3] w-full object-cover transition duration-500 group-hover:scale-105" loading="lazy" />
              <span className="absolute left-1.5 top-1.5 rounded-sm bg-background/85 px-1.5 py-0.5 tick-label !text-[9px]">{r.kind === "floorplan" ? "Plan" : "Photo"}</span>
            </button>
          ))}
        </div>
      )}
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-w-5xl border-border bg-card p-3">
          <DialogTitle className="sr-only">Render preview</DialogTitle>
          {open && (
            <div>
              <img src={open.url} alt={open.kind} className="max-h-[75dvh] w-full rounded object-contain bg-muted" data-testid="img-lightbox" />
              <div className="mt-3 flex flex-wrap items-center gap-3 px-1">
                <div className="min-w-0 flex-1">
                  <p className="font-display text-2xl leading-none">{open.kind === "floorplan" ? "Architectural floorplan" : "Photorealistic view"}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{open.instruction || "No extra direction"} · {formatDistanceToNow(new Date(open.createdAt), { addSuffix: true })}</p>
                </div>
                <button
                  data-testid="button-download-render"
                  onClick={async () => {
                    try {
                      const res = await fetch(open.url);
                      if (!res.ok) throw new Error("Could not fetch render image");
                      const blob = await res.blob();
                      downloadBlob(`roomgraph-${open.kind}-${open.id}.${blob.type.includes("png") ? "png" : "jpg"}`, blob);
                    } catch (e) {
                      toast({ title: "Download failed", description: errMsg(e), variant: "destructive" });
                    }
                  }}
                  className="flex items-center gap-1.5 rounded border border-border px-3 py-1.5 text-sm hover:border-primary hover:text-primary"
                >
                  <Download className="h-4 w-4" /> Download
                </button>
                <button
                  data-testid="button-delete-render"
                  disabled={del.isPending}
                  onClick={() =>
                    del.mutate(
                      { roomId, renderId: open.id },
                      {
                        onSuccess: () => { setOpen(null); invalidate(); toast({ title: "Render deleted" }); },
                        onError: (e) => toast({ title: "Delete failed", description: errMsg(e), variant: "destructive" }),
                      },
                    )
                  }
                  className="flex items-center gap-1.5 rounded border border-destructive/40 px-3 py-1.5 text-sm text-destructive hover:bg-destructive/10 disabled:opacity-40"
                >
                  <Trash2 className="h-4 w-4" /> Delete
                </button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function PhotoStrip({ photos }: { photos: Photo[] }) {
  const [open, setOpen] = useState<Photo | null>(null);
  if (!photos.length) return null;
  return (
    <div className="flex items-center gap-3">
      <span className="tick-label shrink-0 text-muted-foreground">Source · {photos.length}</span>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {photos.map((p, i) => (
          <button key={p.id} data-testid={`img-photo-${p.id}`} onClick={() => setOpen(p)} className="rise shrink-0 overflow-hidden rounded border border-border transition hover:-translate-y-0.5 hover:border-primary" style={{ animationDelay: `${i * 50}ms` }}>
            <img src={p.url} alt={`Source photo ${i + 1}`} className="h-14 w-20 object-cover" loading="lazy" />
          </button>
        ))}
      </div>
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-w-4xl bg-card p-3">
          <DialogTitle className="sr-only">Source photo</DialogTitle>
          {open && <img src={open.url} alt="Source photo" className="max-h-[80dvh] w-full rounded object-contain" />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
