import { useRef, useState } from "react";
import { useLocation, Link } from "wouter";
import { useAnalyzeRoom } from "@/lib/api";
import { ArrowLeft, ImagePlus, X, ScanLine, Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { AiNotice, useAiReady } from "@/components/shell";
import { StagedProgress } from "@/components/staged-progress";
import { useInvalidateRoom } from "@/components/workspace/panels";
import { downscaleImage, errMsg } from "@/lib/scene";
import { cn } from "@/lib/utils";

type Pic = { key: string; name: string; preview: string; dataBase64: string };

export default function NewRoom() {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const aiReady = useAiReady();
  const analyze = useAnalyzeRoom();
  const invalidate = useInvalidateRoom(0);
  const [pics, setPics] = useState<Pic[]>([]);
  const [notes, setNotes] = useState("");
  const [over, setOver] = useState(false);
  const [processing, setProcessing] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const addFiles = async (files: FileList | File[]) => {
    const list = Array.from(files).filter(
      (f) => f.type.startsWith("image/") && f.type !== "image/svg+xml",
    );
    const room = 8 - pics.length;
    if (list.length > room) toast({ title: "Eight photos max", description: `Only the first ${Math.max(0, room)} were added.` });
    const take = list.slice(0, Math.max(0, room));
    setProcessing((n) => n + take.length);
    for (const f of take) {
      try {
        const r = await downscaleImage(f);
        setPics((p) => (p.length >= 8 ? p : [...p, { key: `${f.name}-${Math.random()}`, name: f.name, ...r }]));
      } catch (e) {
        toast({ title: "Could not read image", description: errMsg(e), variant: "destructive" });
      } finally {
        setProcessing((n) => n - 1);
      }
    }
  };

  const submit = () => {
    if (!pics.length || !aiReady) return;
    analyze.mutate(
      { data: { photos: pics.map((p) => ({ dataBase64: p.dataBase64, mimeType: "image/jpeg" })), notes: notes.trim() || undefined } },
      {
        onSuccess: (room) => {
          invalidate();
          toast({ title: "Room drafted", description: `${room.scene.objects.length} objects measured in ${room.name}.` });
          navigate(`/rooms/${room.id}`);
        },
        onError: (e) => toast({ title: "Analysis failed", description: errMsg(e), variant: "destructive" }),
      },
    );
  };

  if (analyze.isPending) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 md:py-20">
        <div className="mb-6 flex gap-2 overflow-hidden">
          {pics.map((p, i) => (
            <div key={p.key} className="rise relative h-20 w-28 shrink-0 overflow-hidden rounded border border-border" style={{ animationDelay: `${i * 80}ms` }}>
              <img src={p.preview} alt="" className="h-full w-full object-cover" />
              <div className="absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-primary/30 to-transparent sweep" style={{ animationDelay: `${i * 0.2}s` }} />
            </div>
          ))}
        </div>
        <StagedProgress
          title="Drafting your room"
          stages={[
            "Reading the photographs",
            "Finding corners and wall lines",
            "Estimating room dimensions",
            "Locating windows and doors",
            "Measuring every piece of furniture",
            "Assembling the scene graph",
          ]}
        />
        <p className="mt-4 text-center text-xs text-muted-foreground">This usually takes 15 to 40 seconds. Keep this tab open.</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 md:px-8 md:py-12">
      <Link href="/" data-testid="link-back" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-3.5 w-3.5" /> Studio
      </Link>
      <div className="rise mt-4">
        <p className="tick-label text-primary">Sheet 02 · Survey</p>
        <h1 className="mt-2 font-display text-5xl leading-none md:text-6xl">Photograph the room</h1>
        <p className="mt-3 max-w-xl text-muted-foreground">Up to eight shots. Stand in corners, keep the floor in frame, and include windows and doors. More angles mean better measurements.</p>
      </div>
      <div className="mt-6"><AiNotice /></div>

      <div className="mt-8 grid gap-8 md:grid-cols-[1.5fr_1fr]">
        <div>
          <div
            data-testid="dropzone-photos"
            onDragOver={(e) => { e.preventDefault(); setOver(true); }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); void addFiles(e.dataTransfer.files); }}
            onClick={() => inputRef.current?.click()}
            className={cn(
              "relative flex cursor-pointer flex-col items-center justify-center overflow-hidden rounded-md border-2 border-dashed px-6 py-12 text-center transition-all blueprint-grid",
              over ? "border-primary bg-primary/5 scale-[1.01]" : "border-border bg-card/60 hover:border-foreground/40",
            )}
          >
            <ImagePlus className={cn("h-8 w-8 transition-transform", over ? "scale-110 text-primary" : "text-muted-foreground")} />
            <p className="mt-3 font-display text-2xl">Drop photos here</p>
            <p className="text-sm text-muted-foreground">or click to browse · JPG, PNG, HEIC from your camera roll</p>
            <p className="mt-3 font-mono text-[11px] text-muted-foreground">{pics.length} / 8 · resized to 1600px before upload</p>
            <input
              ref={inputRef}
              data-testid="input-photos"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
              multiple
              className="hidden"
              onChange={(e) => { if (e.target.files) void addFiles(e.target.files); e.target.value = ""; }}
            />
          </div>
          {(pics.length > 0 || processing > 0) && (
            <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4">
              {pics.map((p, i) => (
                <div key={p.key} className="rise group relative aspect-square overflow-hidden rounded border border-border" data-testid={`img-upload-${i}`}>
                  <img src={p.preview} alt={p.name} className="h-full w-full object-cover" />
                  <span className="absolute left-1 top-1 rounded-sm bg-background/90 px-1 font-mono text-[10px]">{String(i + 1).padStart(2, "0")}</span>
                  <button
                    data-testid={`button-remove-photo-${i}`}
                    onClick={() => setPics((ps) => ps.filter((x) => x.key !== p.key))}
                    className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-secondary text-secondary-foreground opacity-0 transition group-hover:opacity-100"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
              {Array.from({ length: processing }).map((_, i) => (
                <div key={`p${i}`} className="flex aspect-square items-center justify-center rounded border border-border bg-muted">
                  <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-5">
          <label className="block">
            <span className="tick-label text-muted-foreground">Notes for the surveyor · optional</span>
            <textarea
              data-testid="input-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={5}
              placeholder="The room is about 4 m wide. It is a kids bedroom with a sloped ceiling on the east side."
              className="mt-2 w-full resize-none rounded border border-input bg-card/70 p-3 text-sm outline-none focus:border-primary"
            />
          </label>
          <ul className="space-y-2 text-xs text-muted-foreground">
            {["A known measurement (door width, bed size) sharpens the scale.", "Wide shots beat close-ups.", "Daylight helps Gemini read materials and colors."].map((t, i) => (
              <li key={i} className="flex gap-2"><span className="font-mono text-primary">{String(i + 1).padStart(2, "0")}</span>{t}</li>
            ))}
          </ul>
          <button
            data-testid="button-analyze"
            disabled={!pics.length || !aiReady || processing > 0}
            onClick={submit}
            className="group flex w-full items-center justify-center gap-2 rounded bg-primary px-4 py-3 font-medium text-primary-foreground transition hover:brightness-105 disabled:opacity-40"
          >
            <ScanLine className="h-4 w-4 transition-transform group-hover:scale-110" />
            {aiReady ? `Analyze ${pics.length || ""} photo${pics.length === 1 ? "" : "s"}` : "AI not configured"}
          </button>
        </div>
      </div>
    </div>
  );
}
