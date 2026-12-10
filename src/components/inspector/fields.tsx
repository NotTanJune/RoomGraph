import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function FieldLabel({ children }: { children: ReactNode }) {
  return <span className="tick-label text-muted-foreground">{children}</span>;
}

export function NumField({
  label, value, onChange, unit = "m", step = 0.05, min, max, testId, digits = 2,
}: {
  label: string; value: number; onChange: (n: number) => void; unit?: string; step?: number; min?: number; max?: number; testId: string; digits?: number;
}) {
  const [text, setText] = useState(value.toFixed(digits));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(value.toFixed(digits));
  }, [value, digits]);
  return (
    <label className="group flex flex-col gap-1">
      <FieldLabel>{label}</FieldLabel>
      <div className="flex items-center rounded border border-input bg-background/60 focus-within:border-primary transition-colors">
        <input
          data-testid={testId}
          type="number"
          step={step}
          min={min}
          max={max}
          value={text}
          onFocus={() => (focused.current = true)}
          onBlur={() => {
            focused.current = false;
            setText(value.toFixed(digits));
          }}
          onChange={(e) => {
            setText(e.target.value);
            const n = parseFloat(e.target.value);
            if (Number.isFinite(n)) {
              let v = n;
              if (min !== undefined) v = Math.max(min, v);
              if (max !== undefined) v = Math.min(max, v);
              onChange(v);
            }
          }}
          className="w-full min-w-0 bg-transparent px-2 py-1.5 font-mono text-sm tabular-nums outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
        />
        <span className="pr-2 font-mono text-[11px] text-muted-foreground">{unit}</span>
      </div>
    </label>
  );
}

export function TextField({ label, value, onChange, testId, multiline = false }: { label: string; value: string; onChange: (s: string) => void; testId: string; multiline?: boolean }) {
  const cls = "w-full rounded border border-input bg-background/60 px-2 py-1.5 text-sm outline-none focus:border-primary transition-colors";
  return (
    <label className="flex flex-col gap-1">
      <FieldLabel>{label}</FieldLabel>
      {multiline ? (
        <textarea data-testid={testId} rows={3} value={value} onChange={(e) => onChange(e.target.value)} className={cn(cls, "resize-none")} />
      ) : (
        <input data-testid={testId} value={value} onChange={(e) => onChange(e.target.value)} className={cls} />
      )}
    </label>
  );
}

export function ColorField({ label, value, onChange, testId }: { label: string; value: string; onChange: (s: string) => void; testId: string }) {
  const safe = /^#[0-9a-f]{6}$/i.test(value) ? value : "#999999";
  return (
    <label className="flex flex-col gap-1">
      <FieldLabel>{label}</FieldLabel>
      <div className="flex items-center gap-2 rounded border border-input bg-background/60 px-1.5 py-1 focus-within:border-primary">
        <input data-testid={`${testId}-picker`} type="color" value={safe} onChange={(e) => onChange(e.target.value)} className="h-6 w-7 cursor-pointer rounded border-0 bg-transparent p-0" />
        <input data-testid={testId} value={value} onChange={(e) => onChange(e.target.value)} className="w-full min-w-0 bg-transparent font-mono text-sm uppercase outline-none" />
      </div>
    </label>
  );
}

export function SelectField<T extends string>({ label, value, options, onChange, testId }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; testId: string }) {
  return (
    <label className="flex flex-col gap-1">
      <FieldLabel>{label}</FieldLabel>
      <select
        data-testid={testId}
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="w-full rounded border border-input bg-background/60 px-2 py-1.5 text-sm outline-none focus:border-primary"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </label>
  );
}
