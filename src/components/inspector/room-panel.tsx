import type { Opening, SceneGraph } from "@/types/room";
import { Plus, Trash2, AppWindow, DoorOpen, FlipHorizontal2, MoveUpRight } from "lucide-react";
import { makeOpening } from "@/lib/scene";
import { ColorField, NumField, SelectField, TextField, FieldLabel } from "./fields";

export function RoomPanel({ scene, onChange }: { scene: SceneGraph; onChange: (patch: Partial<SceneGraph>) => void }) {
  const dims = scene.dimensions;
  const setOpening = (i: number, patch: Partial<Opening>) =>
    onChange({ openings: scene.openings.map((o, j) => (j === i ? { ...o, ...patch } : o)) });
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <TextField label="Scene name" value={scene.roomName} onChange={(v) => onChange({ roomName: v })} testId="input-scene-name" />
        <TextField label="Style" value={scene.style} onChange={(v) => onChange({ style: v })} testId="input-scene-style" />
      </div>
      <div>
        <div className="grid grid-cols-3 gap-2">
          <NumField label="Width" value={dims.width} min={1} max={40} onChange={(v) => onChange({ dimensions: { ...dims, width: v } })} testId="input-room-width" />
          <NumField label="Depth" value={dims.depth} min={1} max={40} onChange={(v) => onChange({ dimensions: { ...dims, depth: v } })} testId="input-room-depth" />
          <NumField label="Height" value={dims.height} min={1.8} max={8} onChange={(v) => onChange({ dimensions: { ...dims, height: v } })} testId="input-room-height" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <ColorField label="Floor" value={scene.floorColor} onChange={(v) => onChange({ floorColor: v })} testId="input-floor-color" />
        <ColorField label="Walls" value={scene.wallColor} onChange={(v) => onChange({ wallColor: v })} testId="input-wall-color" />
      </div>
      <div>
        <div className="mb-2 flex items-center justify-between">
          <FieldLabel>Openings · {scene.openings.length}</FieldLabel>
          <div className="flex gap-1">
            <button data-testid="button-add-window" onClick={() => onChange({ openings: [...scene.openings, makeOpening("window")] })} className="flex items-center gap-1 rounded border border-border px-2 py-1 text-xs hover:border-primary hover:text-primary"><Plus className="h-3 w-3" />Window</button>
            <button data-testid="button-add-door" onClick={() => onChange({ openings: [...scene.openings, makeOpening("door")] })} className="flex items-center gap-1 rounded border border-border px-2 py-1 text-xs hover:border-primary hover:text-primary"><Plus className="h-3 w-3" />Door</button>
          </div>
        </div>
        {scene.openings.length === 0 && <p className="rounded border border-dashed border-border p-3 text-xs text-muted-foreground">No windows or doors yet. Add one to see daylight in the model.</p>}
        <div className="space-y-2">
          {scene.openings.map((o, i) => (
            <div key={i} className="rise rounded border border-border bg-background/40 p-2.5" data-testid={`card-opening-${i}`}>
              <div className="mb-2 flex items-center gap-2">
                {o.type === "window" ? <AppWindow className="h-3.5 w-3.5 text-chart-2" /> : <DoorOpen className="h-3.5 w-3.5 text-primary" />}
                <span className="text-sm font-medium capitalize">{o.type} {i + 1}</span>
                <button data-testid={`button-remove-opening-${i}`} onClick={() => onChange({ openings: scene.openings.filter((_, j) => j !== i) })} className="ml-auto rounded p-1 text-muted-foreground hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <SelectField label="Type" value={o.type} options={[{ value: "window", label: "Window" }, { value: "door", label: "Door" }]} onChange={(v) => setOpening(i, { type: v })} testId={`select-opening-type-${i}`} />
                <SelectField label="Wall" value={o.wall} options={(["north", "south", "east", "west"] as const).map((w) => ({ value: w, label: w[0].toUpperCase() + w.slice(1) }))} onChange={(v) => setOpening(i, { wall: v })} testId={`select-opening-wall-${i}`} />
              </div>
              {o.type === "door" && (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <div className="min-w-0">
                    <FieldLabel>Hinge</FieldLabel>
                    <div className="mt-1 grid grid-cols-2 gap-1">
                      {(["start", "end"] as const).map((side, sideIndex) => (
                        <button
                          key={side}
                          type="button"
                          aria-pressed={o.hinge === side}
                          data-testid={`button-opening-hinge-${i}-${side}`}
                          onClick={() => setOpening(i, { hinge: side })}
                          title={`Hinge at the ${sideIndex === 0 ? "first" : "second"} jamb along the wall`}
                          className={`rounded border px-1.5 py-1.5 text-[11px] transition ${o.hinge === side ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground"}`}
                        >
                          {sideIndex === 0 ? "First jamb" : "Second jamb"}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="min-w-0">
                    <FieldLabel>Swing</FieldLabel>
                    <div className="mt-1 grid grid-cols-2 gap-1">
                      {(["in", "out"] as const).map((direction) => (
                        <button
                          key={direction}
                          type="button"
                          aria-pressed={o.swing === direction}
                          data-testid={`button-opening-swing-${i}-${direction}`}
                          onClick={() => setOpening(i, { swing: direction })}
                          title={direction === "in" ? "Swing into the room" : "Swing out of the room"}
                          className={`flex items-center justify-center gap-1 rounded border px-1.5 py-1.5 text-[11px] transition ${o.swing === direction ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground"}`}
                        >
                          {direction === "in" ? <MoveUpRight className="h-3 w-3" /> : <FlipHorizontal2 className="h-3 w-3" />}
                          {direction === "in" ? "Into room" : "Out of room"}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
              <div className="mt-2 grid grid-cols-3 gap-2">
                <NumField label="Offset" value={o.offset} onChange={(v) => setOpening(i, { offset: v })} testId={`input-opening-offset-${i}`} />
                <NumField label="Width" value={o.width} min={0.2} onChange={(v) => setOpening(i, { width: v })} testId={`input-opening-width-${i}`} />
                <NumField label="Height" value={o.height} min={0.2} onChange={(v) => setOpening(i, { height: v })} testId={`input-opening-height-${i}`} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
