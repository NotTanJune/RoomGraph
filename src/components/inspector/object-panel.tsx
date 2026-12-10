import { useState } from "react";
import type { ObjectCategory, SceneObject } from "@/types/room";
import { Copy, Trash2, RotateCw, RotateCcw, Plus, MousePointerClick, Sparkles } from "lucide-react";
import { CATEGORIES, CATEGORY_LABEL, degToRad, normRad, radToDeg, fmt } from "@/lib/scene";
import { cn } from "@/lib/utils";
import { ColorField, NumField, SelectField, TextField, FieldLabel } from "./fields";

export function ObjectList({
  objects, selectedId, highlightIds, onSelect, onAdd,
}: {
  objects: SceneObject[]; selectedId: string | null; highlightIds: Set<string>; onSelect: (id: string) => void; onAdd: (c: ObjectCategory) => void;
}) {
  const [adding, setAdding] = useState(false);
  return (
    <div>
      <div className="flex items-center justify-between">
        <FieldLabel>{objects.length} objects</FieldLabel>
        <button
          data-testid="button-add-object"
          onClick={() => setAdding((v) => !v)}
          className="flex items-center gap-1 rounded border border-border px-2 py-1 text-xs hover:border-primary hover:text-primary transition-colors"
        >
          <Plus className={cn("h-3 w-3 transition-transform", adding && "rotate-45")} /> Add
        </button>
      </div>
      {adding && (
        <div className="rise mt-2 grid grid-cols-3 gap-1">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              data-testid={`button-add-${c}`}
              onClick={() => { onAdd(c); setAdding(false); }}
              className="rounded border border-dashed border-border px-2 py-1.5 text-xs hover:border-primary hover:bg-primary/5 transition-colors"
            >
              {CATEGORY_LABEL[c]}
            </button>
          ))}
        </div>
      )}
      <ul className="mt-2 max-h-[260px] overflow-auto pr-1 -mr-1">
        {objects.map((o, i) => (
          <li key={o.id} className="rise" style={{ animationDelay: `${Math.min(i, 14) * 25}ms` }}>
            <button
              data-testid={`row-object-${o.id}`}
              onClick={() => onSelect(o.id)}
              className={cn(
                "group flex w-full items-center gap-2.5 rounded px-2 py-1.5 text-left text-sm transition-colors",
                o.id === selectedId ? "bg-secondary text-secondary-foreground" : "hover:bg-muted",
              )}
            >
              <span className="h-3 w-3 shrink-0 rounded-sm border border-foreground/20" style={{ background: o.color }} />
              <span className="truncate flex-1">{o.label}</span>
              {highlightIds.has(o.id) && <Sparkles className="h-3 w-3 text-chart-3" />}
              <span className={cn("font-mono text-[10px]", o.id === selectedId ? "text-secondary-foreground/70" : "text-muted-foreground")}>
                {fmt(o.width, 1)}×{fmt(o.depth, 1)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ObjectInspector({
  object, onChange, onDuplicate, onDelete,
}: {
  object: SceneObject | null; onChange: (patch: Partial<SceneObject>) => void; onDuplicate: () => void; onDelete: () => void;
}) {
  if (!object) {
    return (
      <div className="flex flex-col items-center gap-2 rounded border border-dashed border-border px-4 py-8 text-center">
        <MousePointerClick className="h-5 w-5 text-muted-foreground" />
        <p className="font-display text-xl">Nothing selected</p>
        <p className="text-xs text-muted-foreground max-w-[220px]">Select an item to edit.</p>
      </div>
    );
  }
  const deg = radToDeg(object.rotationY);
  const rot = (d: number) => onChange({ rotationY: Number(normRad(object.rotationY + degToRad(d)).toFixed(4)) });
  return (
    <div key={object.id} className="rise space-y-3">
      <div className="flex items-center gap-2">
        <span className="h-4 w-4 rounded-sm border border-foreground/20" style={{ background: object.color }} />
        <h4 className="font-display text-2xl leading-none truncate flex-1" data-testid="text-selected-label">{object.label}</h4>
        <button data-testid="button-duplicate-object" title="Duplicate" onClick={onDuplicate} className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"><Copy className="h-4 w-4" /></button>
        <button data-testid="button-delete-object" title="Delete" onClick={onDelete} className="rounded p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"><Trash2 className="h-4 w-4" /></button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <TextField label="Label" value={object.label} onChange={(v) => onChange({ label: v })} testId="input-object-label" />
        <SelectField
          label="Category"
          value={object.category}
          options={CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))}
          onChange={(v) => onChange({ category: v })}
          testId="select-object-category"
        />
      </div>
      <div className="grid grid-cols-3 gap-2">
        <NumField label="X · east" value={object.x} onChange={(v) => onChange({ x: v })} testId="input-object-x" />
        <NumField label="Z · south" value={object.z} onChange={(v) => onChange({ z: v })} testId="input-object-z" />
        <NumField label="Y · lift" value={object.y} min={0} onChange={(v) => onChange({ y: v })} testId="input-object-y" />
        <NumField label="Width" value={object.width} min={0.02} onChange={(v) => onChange({ width: v })} testId="input-object-width" />
        <NumField label="Depth" value={object.depth} min={0.02} onChange={(v) => onChange({ depth: v })} testId="input-object-depth" />
        <NumField label="Height" value={object.height} min={0.005} onChange={(v) => onChange({ height: v })} testId="input-object-height" />
      </div>
      <div className="flex items-end gap-2">
        <div className="w-24">
          <NumField label="Rotation" value={deg} unit="deg" step={15} digits={0} onChange={(v) => onChange({ rotationY: Number(normRad(degToRad(v)).toFixed(4)) })} testId="input-object-rotation" />
        </div>
        <div className="flex gap-1 pb-0.5">
          {[{ d: -90, l: "-90" }, { d: -15, l: "-15" }, { d: 15, l: "+15" }, { d: 90, l: "+90" }].map((b) => (
            <button
              key={b.l}
              data-testid={`button-rotate-${b.l}`}
              onClick={() => rot(b.d)}
              className="flex items-center gap-1 rounded border border-border px-1.5 py-1.5 font-mono text-[11px] hover:border-primary hover:text-primary transition-colors"
            >
              {b.d < 0 ? <RotateCcw className="h-3 w-3" /> : <RotateCw className="h-3 w-3" />}
              {b.l}
            </button>
          ))}
        </div>
      </div>
      <ColorField label="Color" value={object.color} onChange={(v) => onChange({ color: v })} testId="input-object-color" />
      <TextField label="Description" value={object.description} onChange={(v) => onChange({ description: v })} testId="input-object-description" multiline />
    </div>
  );
}
