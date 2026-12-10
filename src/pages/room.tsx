import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useParams, Link } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import {
  useGetRoom,
  useUpdateRoom,
  useDeleteRoom,
  useSaveRoomScene,
  getGetRoomQueryKey,
} from "@/lib/api";
import type {
  AiEditResult,
  ObjectCategory,
  Room,
  SceneGraph,
  SceneObject,
} from "@/types/room";
import { ArrowLeft, Save, Pencil, Trash2, Download, Upload, Square, Box, Columns2, Sparkles, X, Check, Undo2 } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { Floorplan } from "@/components/floorplan/floorplan";
import { Viewer3D } from "@/components/viewer3d/viewer3d";
import { ObjectInspector, ObjectList } from "@/components/inspector/object-panel";
import { RoomPanel } from "@/components/inspector/room-panel";
import { AiEditBox, InsightsPanel, PhotoStrip, RendersPanel, VersionsPanel, useInvalidateRoom } from "@/components/workspace/panels";
import { AiNotice, useAiReady } from "@/components/shell";
import { clone, downloadBlob, errMsg, fmt, makeObject, newId, parseImportedSceneFile, slug, degToRad, normRad } from "@/lib/scene";
import { cn } from "@/lib/utils";

type View = "2d" | "3d" | "split";

export default function RoomPage() {
  const params = useParams<{ id: string }>();
  const id = Number(params.id);
  const [, navigate] = useLocation();
  const qc = useQueryClient();
  const { toast } = useToast();
  const aiReady = useAiReady();
  const invalidate = useInvalidateRoom(id);
  const roomQ = useGetRoom(id, { enabled: Number.isInteger(id) && id > 0 });
  const room = roomQ.data;

  const [draft, setDraft] = useState<SceneGraph | null>(null);
  const [baseline, setBaseline] = useState("");
  const [history, setHistory] = useState<SceneGraph[]>([]);
  const initFor = useRef<number | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [highlight, setHighlight] = useState<Set<string>>(new Set());
  const [aiSummary, setAiSummary] = useState<AiEditResult | null>(null);
  const [view, setView] = useState<View>("split");
  const [tab, setTab] = useState("objects");
  const [saveOpen, setSaveOpen] = useState(false);
  const [summary, setSummary] = useState("");
  const [renameOpen, setRenameOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const save = useSaveRoomScene();
  const update = useUpdateRoom();
  const del = useDeleteRoom();

  useEffect(() => {
    if (room && initFor.current !== room.id) {
      initFor.current = room.id;
      setDraft(clone(room.scene));
      setBaseline(JSON.stringify(room.scene));
      setHistory([]);
    }
  }, [room]);

  const dirty = !!draft && JSON.stringify(draft) !== baseline;

  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const adopt = useCallback((r: Room) => {
    setDraft(clone(r.scene));
    setBaseline(JSON.stringify(r.scene));
    setHistory([]);
    qc.setQueryData(getGetRoomQueryKey(r.id), r);
  }, [qc]);

  // edits with coalesced undo history
  const lastPush = useRef(0);
  const draftRef = useRef<SceneGraph | null>(null);
  draftRef.current = draft;
  const mutate = useCallback((fn: (s: SceneGraph) => SceneGraph) => {
    const prev = draftRef.current;
    if (!prev) return;
    const now = Date.now();
    if (now - lastPush.current > 600) setHistory((h) => [...h.slice(-40), prev]);
    lastPush.current = now;
    const next = fn(prev);
    draftRef.current = next;
    setDraft(next);
  }, []);
  const undo = () => {
    if (!history.length) return;
    setDraft(history[history.length - 1]);
    setHistory(history.slice(0, -1));
  };

  const updateObject = useCallback((oid: string, patch: Partial<SceneObject>) => {
    mutate((s) => ({ ...s, objects: s.objects.map((o) => (o.id === oid ? { ...o, ...patch } : o)) }));
  }, [mutate]);
  const updateScene = (patch: Partial<SceneGraph>) => mutate((s) => ({ ...s, ...patch }));
  const addObject = (c: ObjectCategory) => {
    if (!draft) return;
    const o = makeObject(c, draft);
    mutate((s) => ({ ...s, objects: [...s.objects, o] }));
    setSelectedId(o.id);
  };
  const duplicate = () => {
    const src = draft?.objects.find((o) => o.id === selectedId);
    if (!src) return;
    const o = { ...src, id: newId(src.category), label: `${src.label} copy`, x: src.x + 0.3, z: src.z + 0.3 };
    mutate((s) => ({ ...s, objects: [...s.objects, o] }));
    setSelectedId(o.id);
  };
  const removeSelected = () => {
    if (!selectedId) return;
    mutate((s) => ({ ...s, objects: s.objects.filter((o) => o.id !== selectedId) }));
    setSelectedId(null);
  };

  // keyboard
  const keyRef = useRef({ removeSelected, selectedId, draft, updateObject, undo });
  keyRef.current = { removeSelected, selectedId, draft, updateObject, undo };
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable]")) return;
      const k = keyRef.current;
      if ((e.metaKey || e.ctrlKey) && e.key === "z") { e.preventDefault(); k.undo(); return; }
      if (!k.selectedId) return;
      const o = k.draft?.objects.find((x) => x.id === k.selectedId);
      if (!o) return;
      if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); k.removeSelected(); }
      if (e.key === "r" || e.key === "R") k.updateObject(o.id, { rotationY: Number(normRad(o.rotationY + degToRad(e.shiftKey ? -15 : 15)).toFixed(4)) });
      const step = e.shiftKey ? 0.25 : 0.05;
      const mv: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      if (mv[e.key]) { e.preventDefault(); k.updateObject(o.id, { x: Number((o.x + mv[e.key][0]).toFixed(2)), z: Number((o.z + mv[e.key][1]).toFixed(2)) }); }
      if (e.key === "Escape") setSelectedId(null);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  const doSave = () => {
    if (!draft) return;
    save.mutate(
      { roomId: id, data: { scene: draft, summary: summary.trim() || "Manual layout edit" } },
      {
        onSuccess: (r) => { adopt(r); setSaveOpen(false); setSummary(""); invalidate(); toast({ title: "Saved", description: "A new version was added to history." }); },
        onError: (e) => toast({ title: "Save failed", description: errMsg(e), variant: "destructive" }),
      },
    );
  };

  const onAiResult = (r: AiEditResult) => {
    adopt(r.room);
    const ids = new Set([...r.addedIds, ...r.modifiedIds]);
    setHighlight(ids);
    setAiSummary(r);
    if (r.addedIds[0] || r.modifiedIds[0]) setSelectedId(r.addedIds[0] ?? r.modifiedIds[0]);
    toast({ title: "Layout updated", description: r.summary });
  };
  useEffect(() => {
    if (!highlight.size) return;
    const t = setTimeout(() => setHighlight(new Set()), 12000);
    return () => clearTimeout(t);
  }, [highlight]);

  const selected = useMemo(() => draft?.objects.find((o) => o.id === selectedId) ?? null, [draft, selectedId]);

  const exportJson = () => draft && downloadBlob(`${slug(room?.name ?? "room")}.scene.json`, JSON.stringify(draft, null, 2));
  const importJson = async (f: File) => {
    try {
      const scene = await parseImportedSceneFile(f);
      mutate(() => clone(scene));
      setSelectedId(null);
      toast({ title: "Scene imported", description: "Loaded into the draft. Save to keep it." });
    } catch (e) {
      toast({ title: "Import failed", description: errMsg(e), variant: "destructive" });
    }
  };

  if (roomQ.isLoading || (room && !draft)) {
    return (
      <div className="mx-auto max-w-[1600px] px-4 py-6 md:px-6">
        <Skeleton className="h-10 w-72" />
        <div className="mt-6 grid gap-4 lg:grid-cols-[1fr_380px]">
          <Skeleton className="h-[60dvh]" />
          <Skeleton className="h-[60dvh]" />
        </div>
      </div>
    );
  }
  if (roomQ.isError || !room || !draft) {
    return (
      <div className="mx-auto flex min-h-[60dvh] max-w-lg flex-col items-center justify-center px-4 text-center">
        <p className="tick-label text-primary">Sheet missing</p>
        <h1 className="mt-2 font-display text-4xl">We could not open this room.</h1>
        <p className="mt-2 text-sm text-muted-foreground">{roomQ.error ? errMsg(roomQ.error) : "It may have been deleted."}</p>
        <div className="mt-5 flex gap-2">
          <button data-testid="button-retry-room" onClick={() => roomQ.refetch()} className="rounded border border-border px-4 py-2 text-sm hover:border-primary">Retry</button>
          <Link href="/" data-testid="link-room-home" className="rounded bg-secondary px-4 py-2 text-sm text-secondary-foreground">Back to studio</Link>
        </div>
      </div>
    );
  }

  const dims = draft.dimensions;
  const viewBtns: { v: View; icon: typeof Square; l: string }[] = [
    { v: "2d", icon: Square, l: "Plan" },
    { v: "split", icon: Columns2, l: "Split" },
    { v: "3d", icon: Box, l: "3D" },
  ];

  return (
    <div className="mx-auto max-w-[1600px] px-4 py-5 md:px-6">
      {/* header */}
      <div className="rise flex flex-wrap items-end gap-x-6 gap-y-3 border-b border-border pb-4">
        <div className="min-w-0 flex-1">
          <Link href="/" data-testid="link-back-studio" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><ArrowLeft className="h-3 w-3" /> Studio</Link>
          <div className="mt-1 flex min-w-0 items-start gap-2">
            <h1 className="min-w-0 flex-1 break-words font-display text-3xl leading-tight sm:text-4xl md:text-5xl" data-testid="text-room-name">{room.name}</h1>
            <button data-testid="button-rename" onClick={() => { setNewName(room.name); setRenameOpen(true); }} className="mt-1 shrink-0 rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Rename room"><Pencil className="h-4 w-4" /></button>
          </div>
          <p className="mt-1.5 font-mono text-xs text-muted-foreground">
            {fmt(dims.width)} × {fmt(dims.depth)} × {fmt(dims.height)} m · {fmt(dims.width * dims.depth, 1)} m²
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button data-testid="button-undo" disabled={!history.length} onClick={undo} title="Undo (Ctrl+Z)" className="rounded border border-border p-2 text-muted-foreground hover:text-foreground disabled:opacity-30"><Undo2 className="h-4 w-4" /></button>
          <button data-testid="button-export" onClick={exportJson} title="Export JSON" className="rounded border border-border p-2 text-muted-foreground hover:text-foreground"><Download className="h-4 w-4" /></button>
          <button data-testid="button-import" onClick={() => fileRef.current?.click()} title="Import JSON" className="rounded border border-border p-2 text-muted-foreground hover:text-foreground"><Upload className="h-4 w-4" /></button>
          <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" data-testid="input-import" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importJson(f); e.target.value = ""; }} />
          <button data-testid="button-delete-room" onClick={() => setDeleteOpen(true)} title="Delete room" className="rounded border border-border p-2 text-muted-foreground hover:border-destructive/50 hover:text-destructive"><Trash2 className="h-4 w-4" /></button>
          <div className="mx-1 h-6 w-px bg-border" />
          {dirty && (
            <button data-testid="button-discard" onClick={() => { setDraft(JSON.parse(baseline) as SceneGraph); setHistory([]); }} className="px-2 text-xs text-muted-foreground hover:text-foreground">Discard</button>
          )}
          <button
            data-testid="button-save"
            disabled={!dirty || save.isPending}
            onClick={() => setSaveOpen(true)}
            className={cn("relative flex items-center gap-2 rounded px-4 py-2 text-sm font-medium transition", dirty ? "bg-primary text-primary-foreground hover:brightness-105" : "bg-muted text-muted-foreground")}
          >
            {dirty && <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-chart-3 ring-2 ring-background" />}
            {dirty ? <Save className="h-4 w-4" /> : <Check className="h-4 w-4" />}
            {dirty ? "Save version" : "Saved"}
          </button>
        </div>
      </div>

      <div className="mt-4"><AiNotice /></div>

      <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        {/* canvas column */}
        <div className="min-w-0 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex rounded border border-border bg-card p-0.5">
              {viewBtns.map((b) => (
                <button key={b.v} data-testid={`button-view-${b.v}`} onClick={() => setView(b.v)} className={cn("flex items-center gap-1.5 rounded-sm px-3 py-1 text-xs transition", view === b.v ? "bg-secondary text-secondary-foreground" : "text-muted-foreground hover:text-foreground")}>
                  <b.icon className="h-3.5 w-3.5" />{b.l}
                </button>
              ))}
            </div>
          </div>
          <div className={cn("grid gap-3", view === "split" && "md:grid-cols-2")}>
            {view !== "3d" && (
              <div className="relative h-[52dvh] min-h-[360px] overflow-hidden rounded-md border border-border bg-card" data-testid="panel-floorplan">
                <Floorplan
                  scene={draft}
                  selectedId={selectedId}
                  highlightIds={highlight}
                  onSelect={setSelectedId}
                  onChangeObject={updateObject}
                  onChangeOpening={(index, patch) =>
                    updateScene({
                      openings: draft.openings.map((opening, i) =>
                        i === index ? { ...opening, ...patch } : opening,
                      ),
                    })
                  }
                />
              </div>
            )}
            {view !== "2d" && (
              <div className="relative h-[52dvh] min-h-[360px] overflow-hidden rounded-md border border-border" data-testid="panel-3d">
                <Viewer3D scene={draft} selectedId={selectedId} highlightIds={highlight} onSelect={setSelectedId} onChangeObject={updateObject} />
              </div>
            )}
          </div>

          {aiSummary && (
            <div className="flash-in flex items-start gap-3 rounded-md border border-chart-3/50 bg-accent/40 px-4 py-3" data-testid="banner-ai-summary">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <div className="min-w-0 flex-1">
                <p className="text-sm">{aiSummary.summary}</p>
                <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                  +{aiSummary.addedIds.length} added · {aiSummary.modifiedIds.length} modified · {aiSummary.removedIds.length} removed
                </p>
              </div>
              <button data-testid="button-dismiss-ai" onClick={() => { setAiSummary(null); setHighlight(new Set()); }} className="rounded p-1 text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
            </div>
          )}

          <AiEditBox roomId={id} enabled={aiReady} dirty={dirty} onResult={onAiResult} />
          <PhotoStrip photos={room.photos} />
        </div>

        {/* side column */}
        <aside className="min-w-0 rounded-md border border-border bg-card/80 lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-auto">
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList className="sticky top-0 z-10 grid h-auto w-full grid-cols-5 rounded-none border-b border-border bg-card p-0">
              {[["objects", "Objects"], ["room", "Room"], ["insights", "Insights"], ["history", "History"], ["renders", "Renders"]].map(([v, l]) => (
                <TabsTrigger key={v} value={v} data-testid={`tab-${v}`} className="relative rounded-none py-2.5 text-xs data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none data-[state=active]:after:absolute data-[state=active]:after:inset-x-2 data-[state=active]:after:bottom-0 data-[state=active]:after:h-[2px] data-[state=active]:after:bg-primary">
                  {l}
                </TabsTrigger>
              ))}
            </TabsList>
            <div className="p-4">
              <TabsContent value="objects" className="mt-0 space-y-5">
                <ObjectInspector object={selected} onChange={(p) => selected && updateObject(selected.id, p)} onDuplicate={duplicate} onDelete={removeSelected} />
                <div className="border-t border-border pt-4">
                  <ObjectList objects={draft.objects} selectedId={selectedId} highlightIds={highlight} onSelect={setSelectedId} onAdd={addObject} />
                </div>
              </TabsContent>
              <TabsContent value="room" className="mt-0"><RoomPanel scene={draft} onChange={updateScene} /></TabsContent>
              <TabsContent value="insights" className="mt-0">
                <InsightsPanel roomId={id} dirty={dirty} onSelectObjects={(ids) => { if (ids[0]) { setSelectedId(ids[0]); setHighlight(new Set(ids)); } }} />
              </TabsContent>
              <TabsContent value="history" className="mt-0">
                <VersionsPanel roomId={id} onRestored={(r) => { adopt(r); setSelectedId(null); setAiSummary(null); }} />
              </TabsContent>
              <TabsContent value="renders" className="mt-0"><RendersPanel roomId={id} enabled={aiReady} dirty={dirty} /></TabsContent>
            </div>
          </Tabs>
        </aside>
      </div>

      {/* save dialog */}
      <Dialog open={saveOpen} onOpenChange={setSaveOpen}>
        <DialogContent className="bg-card">
          <DialogTitle className="font-display text-3xl font-normal">Save a version</DialogTitle>
          <DialogDescription>Describe what changed. It shows up in the room history.</DialogDescription>
          <input
            autoFocus
            data-testid="input-save-summary"
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && doSave()}
            placeholder="Moved desk to the east wall"
            className="w-full rounded border border-input bg-background/60 px-3 py-2 text-sm outline-none focus:border-primary"
          />
          <div className="flex justify-end gap-2">
            <button data-testid="button-cancel-save" onClick={() => setSaveOpen(false)} className="rounded px-3 py-2 text-sm text-muted-foreground hover:text-foreground">Cancel</button>
            <button data-testid="button-confirm-save" disabled={save.isPending} onClick={doSave} className="flex items-center gap-2 rounded bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">
              <Save className="h-4 w-4" /> {save.isPending ? "Saving..." : "Save"}
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {/* rename */}
      <Dialog open={renameOpen} onOpenChange={setRenameOpen}>
        <DialogContent className="bg-card">
          <DialogTitle className="font-display text-3xl font-normal">Rename room</DialogTitle>
          <DialogDescription>Names show in the studio library.</DialogDescription>
          <input
            autoFocus
            data-testid="input-rename"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            className="w-full rounded border border-input bg-background/60 px-3 py-2 text-sm outline-none focus:border-primary"
          />
          <div className="flex justify-end gap-2">
            <button onClick={() => setRenameOpen(false)} className="rounded px-3 py-2 text-sm text-muted-foreground" data-testid="button-cancel-rename">Cancel</button>
            <button
              data-testid="button-confirm-rename"
              disabled={!newName.trim() || update.isPending}
              onClick={() =>
                update.mutate(
                  { roomId: id, data: { name: newName.trim() } },
                  {
                    onSuccess: (r) => { qc.setQueryData(getGetRoomQueryKey(id), (old: Room | undefined) => (old ? { ...old, name: r.name } : r)); invalidate(); setRenameOpen(false); toast({ title: "Renamed", description: r.name }); },
                    onError: (e) => toast({ title: "Rename failed", description: errMsg(e), variant: "destructive" }),
                  },
                )
              }
              className="rounded bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
            >
              Rename
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {/* delete */}
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent className="bg-card">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display text-3xl font-normal">Delete {room.name}?</AlertDialogTitle>
            <AlertDialogDescription>Photos, every version and all renders go with it. This cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-delete">Keep it</AlertDialogCancel>
            <AlertDialogAction
              data-testid="button-confirm-delete"
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() =>
                del.mutate(
                  { roomId: id },
                  {
                    onSuccess: () => { invalidate(); toast({ title: "Room deleted" }); navigate("/"); },
                    onError: (e) => toast({ title: "Delete failed", description: errMsg(e), variant: "destructive" }),
                  },
                )
              }
            >
              Delete room
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
