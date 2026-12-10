import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export function StagedProgress({ stages, interval = 5500, title, compact = false }: { stages: string[]; interval?: number; title: string; compact?: boolean }) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const t = setInterval(() => setElapsed(Date.now() - start), 250);
    return () => clearInterval(t);
  }, []);
  const idx = Math.min(stages.length - 1, Math.floor(elapsed / interval));
  const pct = Math.min(94, (1 - Math.exp(-elapsed / (interval * stages.length * 0.55))) * 100);
  return (
    <div data-testid="status-progress" className={cn("rise rounded-md border border-border bg-card/80", compact ? "p-4" : "p-6 md:p-8")}>
      <div className="flex items-start gap-5">
        <svg viewBox="0 0 80 80" className={cn("shrink-0 text-foreground", compact ? "h-12 w-12" : "h-20 w-20")}>
          <rect x="8" y="8" width="64" height="64" fill="none" stroke="currentColor" strokeOpacity=".15" strokeWidth="1" />
          <path pathLength={1} className="draw" d="M8 8 H72 V72 H8 Z" fill="none" stroke="currentColor" strokeWidth="2.5" />
          <path pathLength={1} className="draw" style={{ animationDelay: ".4s" }} d="M8 44 H40 V72" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <path pathLength={1} className="draw" style={{ animationDelay: ".8s" }} d="M48 18 h16 v10 h-16 z M22 54 h10 v10 h-10 z" fill="none" stroke="hsl(var(--primary))" strokeWidth="1.4" />
          <path pathLength={1} className="draw" style={{ animationDelay: "1.1s" }} d="M40 30 A12 12 0 0 1 52 42" fill="none" stroke="hsl(var(--primary))" strokeWidth="1.2" />
        </svg>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className={cn("font-display leading-tight", compact ? "text-xl" : "text-3xl")}>{title}</h3>
            <span className="font-mono text-xs text-muted-foreground tabular-nums">{(elapsed / 1000).toFixed(1)}s</span>
          </div>
          <div className="relative mt-3 h-[3px] overflow-hidden rounded bg-muted">
            <div className="absolute inset-y-0 left-0 bg-primary transition-[width] duration-500" style={{ width: `${pct}%` }} />
            <div className="absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-background/70 to-transparent sweep" />
          </div>
          <ol className={cn("mt-4 grid gap-1.5", compact ? "text-xs" : "text-sm")}>
            {stages.map((s, i) => (
              <li key={s} className={cn("flex items-center gap-2.5 transition-opacity duration-500", i > idx ? "opacity-30" : "opacity-100")}>
                <span className={cn("flex h-4 w-4 items-center justify-center rounded-full border", i < idx ? "border-chart-4 bg-chart-4 text-background" : i === idx ? "border-primary" : "border-border")}>
                  {i < idx ? <Check className="h-2.5 w-2.5" /> : i === idx ? <span className="h-1.5 w-1.5 rounded-full bg-primary glint" /> : null}
                </span>
                <span className={cn(i === idx && "font-medium")}>{s}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
}
