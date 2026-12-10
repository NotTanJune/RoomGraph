import { Link } from "wouter";
import { formatDistanceToNow } from "date-fns";
import { useListRooms, useGetStats, useListActivity } from "@/lib/api";
import type { RoomSummary } from "@/types/room";
import { ArrowRight, Camera, Plus, Box } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { AiNotice } from "@/components/shell";
import { SOURCE_META } from "@/components/workspace/panels";
import { fmt } from "@/lib/scene";

function MiniPlan({ r }: { r: RoomSummary }) {
  const { width: w, depth: d } = r.dimensions;
  const s = Math.max(w, d);
  return (
    <svg viewBox={`${-s / 2 - 0.6} ${-s / 2 - 0.6} ${s + 1.2} ${s + 1.2}`} className="h-full w-full">
      <rect x={-w / 2} y={-d / 2} width={w} height={d} fill={r.floorColor} fillOpacity={0.5} stroke="hsl(224 46% 16%)" strokeWidth={s / 40} />
      <line x1={-w / 2} y1={-d / 2 - 0.35} x2={w / 2} y2={-d / 2 - 0.35} stroke="hsl(12 80% 50%)" strokeWidth={s / 160} />
      <text x={0} y={-d / 2 - 0.42} fontSize={s / 18} textAnchor="middle" fontFamily="Geist Mono" fill="hsl(224 46% 16%)">{fmt(w)} m</text>
    </svg>
  );
}

function RoomCard({ r, i }: { r: RoomSummary; i: number }) {
  return (
    <Link href={`/rooms/${r.id}`} data-testid={`card-room-${r.id}`} className="rise group block" style={{ animationDelay: `${120 + i * 60}ms` }}>
      <div className="relative aspect-[4/3] overflow-hidden rounded-md border border-border bg-card blueprint-grid">
        {r.coverUrl ? (
          <img src={r.coverUrl} alt={r.name} className="h-full w-full object-cover transition duration-700 group-hover:scale-[1.04]" loading="lazy" />
        ) : (
          <div className="h-full w-full p-6"><MiniPlan r={r} /></div>
        )}
        <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-secondary/60 to-transparent opacity-0 transition-opacity duration-500 group-hover:opacity-100" />
        <span className="absolute left-2.5 top-2.5 rounded-sm bg-background/90 px-1.5 py-0.5 font-mono text-[10px]">
          {fmt(r.dimensions.width, 1)} × {fmt(r.dimensions.depth, 1)} m
        </span>
        <span className="absolute bottom-2.5 right-2.5 flex h-8 w-8 translate-y-2 items-center justify-center rounded-full bg-primary text-primary-foreground opacity-0 transition duration-300 group-hover:translate-y-0 group-hover:opacity-100">
          <ArrowRight className="h-4 w-4" />
        </span>
      </div>
      <div className="mt-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate font-display text-2xl leading-tight group-hover:text-primary transition-colors">{r.name}</h3>
          <p className="truncate text-xs text-muted-foreground">{r.style || "Unstyled"} · {r.objectCount} objects · {r.renderCount} renders</p>
        </div>
        <span className="mt-1.5 shrink-0 font-mono text-[10px] text-muted-foreground">{formatDistanceToNow(new Date(r.updatedAt))}</span>
      </div>
      <div className="mt-2 flex gap-1">
        <span className="h-1 w-8 rounded-sm" style={{ background: r.floorColor }} />
        <span className="h-1 w-8 rounded-sm border border-border" style={{ background: r.wallColor }} />
      </div>
    </Link>
  );
}

export default function Home() {
  const rooms = useListRooms();
  const stats = useGetStats();
  const activity = useListActivity();
  const s = stats.data;

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-8 md:px-8 md:py-12">
      <AiNotice />
      <section className="grid gap-8 border-b border-border pb-10 pt-4 md:grid-cols-[1.4fr_1fr] md:items-end">
        <div className="rise">
          <p className="tick-label text-primary">Sheet 01 · The studio</p>
          <h1 className="mt-3 font-display text-5xl leading-[0.95] md:text-7xl">
            Every room, <em className="text-primary">measured</em>
            <br />and ready to move.
          </h1>
          <p className="mt-4 max-w-lg text-muted-foreground">
            Photograph a room. RoomGraph drafts its walls, windows and furniture to the centimeter, then lets you rearrange it by hand or by asking.
          </p>
        </div>
        <Link
          href="/new"
          data-testid="link-new-analysis"
          className="rise group relative flex items-center justify-between overflow-hidden rounded-md bg-secondary p-6 text-secondary-foreground md:p-8"
          style={{ animationDelay: "120ms" }}
        >
          <div className="absolute inset-0 blueprint-grid opacity-30 invert" />
          <div className="relative">
            <Camera className="h-6 w-6 text-primary" />
            <p className="mt-6 font-display text-3xl leading-none">Analyze a new room</p>
            <p className="mt-2 text-sm text-secondary-foreground/70">1 to 8 photos · 15 to 40 seconds</p>
          </div>
          <span className="relative flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground transition-transform duration-300 group-hover:translate-x-1 group-hover:rotate-[-8deg]">
            <Plus className="h-5 w-5" />
          </span>
        </Link>
      </section>

      <section className="grid grid-cols-2 border-b border-border md:grid-cols-5" data-testid="section-stats">
        {[
          { l: "Rooms", v: s?.totalRooms },
          { l: "Objects placed", v: s?.totalObjects },
          { l: "Floor drafted", v: s ? `${fmt(s.totalFloorArea, 1)}` : undefined, u: "m²" },
          { l: "Edits", v: s?.totalEdits },
          { l: "Renders", v: s?.totalRenders },
        ].map((m, i) => (
          <div key={m.l} className="rise border-border py-6 pr-4 md:border-r md:pl-6 md:first:pl-0 md:last:border-r-0" style={{ animationDelay: `${180 + i * 50}ms` }}>
            <p className="tick-label text-muted-foreground">{m.l}</p>
            {stats.isLoading ? <Skeleton className="mt-2 h-10 w-20" /> : (
              <p className="mt-1 font-display text-5xl leading-none" data-testid={`text-stat-${i}`}>
                {m.v ?? 0}{m.u && <span className="ml-1 font-mono text-sm text-muted-foreground">{m.u}</span>}
              </p>
            )}
          </div>
        ))}
      </section>

      <div className="mt-10 grid gap-12 lg:grid-cols-[1fr_340px]">
        <section>
          <div className="mb-5 flex items-baseline justify-between">
            <h2 className="font-display text-3xl">Library</h2>
            {s && s.styleCounts.length > 0 && (
              <div className="hidden gap-1.5 md:flex">
                {s.styleCounts.slice(0, 4).map((st) => (
                  <span key={st.style} className="rounded-full border border-border px-2.5 py-0.5 text-[11px] text-muted-foreground">{st.style} · {st.count}</span>
                ))}
              </div>
            )}
          </div>
          {rooms.isLoading ? (
            <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
              {[0, 1, 2].map((i) => <div key={i}><Skeleton className="aspect-[4/3]" /><Skeleton className="mt-3 h-6 w-2/3" /></div>)}
            </div>
          ) : rooms.isError ? (
            <div className="rounded-md border border-destructive/30 bg-destructive/5 p-6">
              <p className="font-display text-2xl">The library would not open.</p>
              <button data-testid="button-retry-rooms" onClick={() => rooms.refetch()} className="mt-3 text-sm text-primary hover:underline">Try again</button>
            </div>
          ) : !rooms.data?.length ? (
            <div className="relative overflow-hidden rounded-md border border-dashed border-border bg-card/60 p-10 text-center blueprint-grid">
              <svg viewBox="0 0 120 80" className="mx-auto h-24 text-foreground/70">
                <rect x="10" y="10" width="100" height="60" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="4 3" />
                <path d="M10 45 H45 V70" fill="none" stroke="currentColor" strokeWidth="1" />
                <path d="M70 10 A14 14 0 0 1 84 24" fill="none" stroke="hsl(var(--primary))" strokeWidth="1.2" />
              </svg>
              <p className="mt-4 font-display text-3xl">An empty drafting table</p>
              <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">Your first room is three photos away. Shoot from the corners, include the floor, and we will do the measuring.</p>
              <Link href="/new" data-testid="link-empty-new" className="mt-5 inline-flex items-center gap-2 rounded bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:brightness-105">
                <Camera className="h-4 w-4" /> Analyze a room
              </Link>
            </div>
          ) : (
            <div className="grid gap-x-6 gap-y-10 sm:grid-cols-2 xl:grid-cols-3">
              {rooms.data.map((r, i) => <RoomCard key={r.id} r={r} i={i} />)}
            </div>
          )}
        </section>

        <aside>
          <h2 className="mb-5 font-display text-3xl">Recent activity</h2>
          {activity.isLoading ? (
            <div className="space-y-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-12" />)}</div>
          ) : activity.isError ? (
            <button data-testid="button-retry-activity" onClick={() => activity.refetch()} className="text-sm text-primary hover:underline">Could not load activity. Retry</button>
          ) : !activity.data?.length ? (
            <p className="rounded border border-dashed border-border p-4 text-sm text-muted-foreground">Edits, analyses and renders will be logged here.</p>
          ) : (
            <ol className="relative space-y-1 border-l border-border">
              {activity.data.slice(0, 14).map((a, i) => {
                const meta = SOURCE_META[a.type] ?? SOURCE_META.manual;
                return (
                  <li key={a.id} className="rise" style={{ animationDelay: `${200 + i * 40}ms` }}>
                    <Link href={`/rooms/${a.roomId}`} data-testid={`link-activity-${a.id}`} className="group relative flex gap-3 rounded py-2 pl-5 pr-2 hover:bg-card">
                      <span className="absolute -left-[5px] top-4 h-2.5 w-2.5 rounded-full border-2 border-background bg-muted-foreground/40 group-hover:bg-primary transition-colors" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <meta.icon className="h-3 w-3 text-muted-foreground" />
                          <span className="tick-label text-muted-foreground">{meta.label}</span>
                          <span className="ml-auto text-[10px] text-muted-foreground">{formatDistanceToNow(new Date(a.createdAt), { addSuffix: true })}</span>
                        </div>
                        <p className="mt-0.5 truncate text-sm font-medium">{a.roomName}</p>
                        <p className="line-clamp-2 text-xs text-muted-foreground">{a.summary}</p>
                      </div>
                      {a.imageUrl ? (
                        <img src={a.imageUrl} alt="" className="h-11 w-11 shrink-0 rounded object-cover border border-border" loading="lazy" />
                      ) : (
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded border border-border bg-card"><Box className="h-4 w-4 text-muted-foreground" /></span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ol>
          )}
        </aside>
      </div>
    </div>
  );
}
