import { useEffect, useRef, useState } from "react";
import type { PointerEvent as RPointerEvent } from "react";
import type { Opening, SceneGraph, SceneObject } from "@/types/room";
import { clamp, fmt, halfExtents, nearestBed, normRad, round } from "@/lib/scene";

type Props = {
  scene: SceneGraph;
  selectedId: string | null;
  highlightIds: Set<string>;
  onSelect: (id: string | null) => void;
  onChangeObject: (id: string, patch: Partial<SceneObject>) => void;
  onChangeOpening: (index: number, patch: Partial<Opening>) => void;
};

type Wall = Opening["wall"];

const INK = "hsl(224 46% 16%)";
const ACCENT = "hsl(12 80% 50%)";
const AMBER = "hsl(38 82% 52%)";
const PAPER = "hsl(43 48% 96%)";

function wallFrame(o: Opening, w: number, d: number) {
  switch (o.wall) {
    case "north": return { c: [o.offset, -d / 2], t: [1, 0], n: [0, 1] };
    case "south": return { c: [o.offset, d / 2], t: [1, 0], n: [0, -1] };
    case "west": return { c: [-w / 2, o.offset], t: [0, 1], n: [1, 0] };
    default: return { c: [w / 2, o.offset], t: [0, 1], n: [-1, 0] };
  }
}

type Edge = "+x" | "-x" | "+z" | "-z";
type Drag =
  | { kind: "move"; id: string; sx: number; sz: number; ox: number; oz: number; moved: boolean }
  | { kind: "rotate"; id: string; cx: number; cz: number }
  | { kind: "resize"; id: string; edge: Edge; ox: number; oz: number; ow: number; od: number; a: number }
  | { kind: "opening"; index: number; grab: number }
  | { kind: "opening-end"; index: number; fixed: number };

/** Position along a wall (x for north/south, z for east/west). */
const along = (wall: Wall, p: { x: number; z: number }) => (wall === "north" || wall === "south" ? p.x : p.z);

export function Floorplan({ scene, selectedId, highlightIds, onSelect, onChangeObject, onChangeOpening }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  const [dragging, setDragging] = useState<Drag["kind"] | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [hoverOpening, setHoverOpening] = useState<number | null>(null);
  const [selOpening, setSelOpening] = useState<number | null>(null);
  const openingCount = scene.openings.length;
  useEffect(() => {
    if (selOpening !== null && selOpening >= openingCount) setSelOpening(null);
  }, [selOpening, openingCount]);
  useEffect(() => {
    if (selectedId) setSelOpening(null);
  }, [selectedId]);
  const { width: w, depth: d } = scene.dimensions;
  const pad = Math.max(1, Math.max(w, d) * 0.14);
  const fs = clamp(Math.max(w, d) / 42, 0.09, 0.3);
  const wallT = 0.12;

  const toLocal = (e: { clientX: number; clientY: number }) => {
    const svg = svgRef.current!;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const m = svg.getScreenCTM();
    if (!m) return { x: 0, z: 0 };
    const p = pt.matrixTransform(m.inverse());
    return { x: p.x, z: p.y };
  };

  const begin = (e: RPointerEvent, d: Drag) => {
    e.stopPropagation();
    drag.current = d;
    svgRef.current?.setPointerCapture(e.pointerId);
    setDragging(d.kind);
  };
  const startMove = (e: RPointerEvent, o: SceneObject) => {
    onSelect(o.id);
    setSelOpening(null);
    const p = toLocal(e);
    begin(e, { kind: "move", id: o.id, sx: p.x, sz: p.z, ox: o.x, oz: o.z, moved: false });
  };
  const startRotate = (e: RPointerEvent, o: SceneObject) => begin(e, { kind: "rotate", id: o.id, cx: o.x, cz: o.z });
  const startResize = (e: RPointerEvent, o: SceneObject, edge: Edge) =>
    begin(e, { kind: "resize", id: o.id, edge, ox: o.x, oz: o.z, ow: o.width, od: o.depth, a: -o.rotationY });
  const startOpening = (e: RPointerEvent, i: number) => {
    onSelect(null);
    setSelOpening(i);
    const o = scene.openings[i];
    begin(e, { kind: "opening", index: i, grab: along(o.wall, toLocal(e)) - o.offset });
  };
  const startOpeningEnd = (e: RPointerEvent, i: number, end: -1 | 1) => {
    const o = scene.openings[i];
    begin(e, { kind: "opening-end", index: i, fixed: o.offset - end * (o.width / 2) });
  };

  const onMove = (e: RPointerEvent) => {
    const dr = drag.current;
    if (!dr) return;
    const p = toLocal(e);
    if (dr.kind === "opening") {
      const o = scene.openings[dr.index];
      if (!o) return;
      // snap to the nearest wall, then slide along it
      const dists: [Wall, number][] = [
        ["north", Math.abs(p.z + d / 2)], ["south", Math.abs(p.z - d / 2)],
        ["west", Math.abs(p.x + w / 2)], ["east", Math.abs(p.x - w / 2)],
      ];
      const wall = dists.sort((a, b) => a[1] - b[1])[0][0];
      const L = wall === "north" || wall === "south" ? w : d;
      const width = Math.min(o.width, L);
      const grab = wall === o.wall ? dr.grab : 0;
      const max = Math.max(0, L / 2 - width / 2);
      const offset = clamp(round(along(wall, p) - grab, 0.05), -max, max);
      onChangeOpening(dr.index, { wall, offset: Number(offset.toFixed(2)), width });
      return;
    }
    if (dr.kind === "opening-end") {
      const o = scene.openings[dr.index];
      if (!o) return;
      const L = o.wall === "north" || o.wall === "south" ? w : d;
      const end = clamp(round(along(o.wall, p), 0.05), -L / 2, L / 2);
      const width = Math.max(0.3, Math.abs(end - dr.fixed));
      const sign = end >= dr.fixed ? 1 : -1;
      const offset = clamp(dr.fixed + (sign * width) / 2, -L / 2 + width / 2, L / 2 - width / 2);
      onChangeOpening(dr.index, { width: Number(width.toFixed(2)), offset: Number(offset.toFixed(2)) });
      return;
    }
    if (dr.kind === "resize") {
      const o = scene.objects.find((x) => x.id === dr.id);
      if (!o) return;
      const cos = Math.cos(dr.a), sin = Math.sin(dr.a);
      const dx = p.x - dr.ox, dz = p.z - dr.oz;
      const lx = dx * cos + dz * sin; // pointer in the object's local frame
      const lz = -dx * sin + dz * cos;
      const isX = dr.edge === "+x" || dr.edge === "-x";
      const sign = dr.edge[0] === "+" ? 1 : -1;
      const orig = isX ? dr.ow : dr.od;
      const fixedEdge = -sign * (orig / 2);
      let size = Math.max(0.1, round(Math.abs((isX ? lx : lz) - fixedEdge), 0.01));
      if (o.category === "bed" && isX) size = nearestBed(size).width;
      if (o.category === "bed" && !isX) return; // mattress length is fixed (190 cm)
      const shift = sign * (size - orig) / 2;
      const nx = dr.ox + (isX ? shift * cos : -shift * sin);
      const nz = dr.oz + (isX ? shift * sin : shift * cos);
      onChangeObject(dr.id, {
        ...(isX ? { width: size } : { depth: size }),
        x: Number(nx.toFixed(3)),
        z: Number(nz.toFixed(3)),
      });
      return;
    }
    if (dr.kind === "move") {
      const o = scene.objects.find((x) => x.id === dr.id);
      if (!o) return;
      const { hx, hz } = halfExtents(o);
      const nx = clamp(round(dr.ox + p.x - dr.sx, 0.05), -w / 2 + hx, w / 2 - hx);
      const nz = clamp(round(dr.oz + p.z - dr.sz, 0.05), -d / 2 + hz, d / 2 - hz);
      dr.moved = true;
      onChangeObject(dr.id, { x: Number(nx.toFixed(2)), z: Number(nz.toFixed(2)) });
    } else {
      const a = (Math.atan2(p.z - dr.cz, p.x - dr.cx) * 180) / Math.PI;
      const phi = Math.round((a + 90) / 15) * 15;
      onChangeObject(dr.id, { rotationY: Number(normRad((-phi * Math.PI) / 180).toFixed(4)) });
    }
  };
  const endDrag = () => {
    drag.current = null;
    setDragging(null);
  };

  const objects = [...scene.objects].sort((a, b) => (a.category === "rug" ? -1 : 0) - (b.category === "rug" ? -1 : 0));

  const sel = scene.objects.find((o) => o.id === selectedId) || null;
  const gridMinor = 0.25;

  return (
    <svg
      ref={svgRef}
      data-testid="svg-floorplan"
      viewBox={`${-w / 2 - pad} ${-d / 2 - pad} ${w + pad * 2} ${d + pad * 2}`}
      className="h-full w-full select-none touch-none"
      style={{ cursor: dragging ? "grabbing" : "default" }}
      onPointerMove={onMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onPointerDown={() => { onSelect(null); setSelOpening(null); }}
    >
      <defs>
        <pattern id="fp-minor" width={gridMinor} height={gridMinor} patternUnits="userSpaceOnUse">
          <path d={`M ${gridMinor} 0 L 0 0 0 ${gridMinor}`} fill="none" stroke={INK} strokeOpacity="0.07" strokeWidth={0.008} />
        </pattern>
        <pattern id="fp-major" width={1} height={1} patternUnits="userSpaceOnUse">
          <rect width="1" height="1" fill="url(#fp-minor)" />
          <path d="M 1 0 L 0 0 0 1" fill="none" stroke={INK} strokeOpacity="0.16" strokeWidth={0.012} />
        </pattern>
        <pattern id="fp-hatch" width={0.12} height={0.12} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="0.12" stroke={INK} strokeWidth={0.025} />
        </pattern>
      </defs>

      <rect x={-w / 2 - pad} y={-d / 2 - pad} width={w + pad * 2} height={d + pad * 2} fill="url(#fp-major)" />
      <rect x={-w / 2} y={-d / 2} width={w} height={d} fill={scene.floorColor} fillOpacity={0.35} />
      <rect x={-w / 2} y={-d / 2} width={w} height={d} fill="url(#fp-major)" />

      {/* walls */}
      <rect x={-w / 2 - wallT / 2} y={-d / 2 - wallT / 2} width={w + wallT} height={d + wallT} fill="none" stroke={INK} strokeWidth={wallT} />
      <rect x={-w / 2 - wallT} y={-d / 2 - wallT} width={w + wallT * 2} height={d + wallT * 2} fill="none" stroke={INK} strokeWidth={0.012} />

      {/* openings — drag to slide along / move between walls, end handles resize */}
      {scene.openings.map((o, i) => {
        const f = wallFrame(o, w, d);
        const [cx, cz] = f.c;
        const [tx, tz] = f.t;
        const [nx, nz] = f.n;
        const hw = o.width / 2;
        const ax = cx - tx * hw, az = cz - tz * hw;
        const bx = cx + tx * hw, bz = cz + tz * hw;
        const ox = nx * (wallT / 2 + 0.01), oz = nz * (wallT / 2 + 0.01);
        const active = selOpening === i;
        const showLabel = hoverOpening === i || active;
        const tone = active ? ACCENT : INK;
        const label = (
          showLabel && (
            <text x={cx - nx * (wallT + fs * 1.1)} y={cz - nz * (wallT + fs * 1.1)} fontSize={fs * 0.75} textAnchor="middle" dominantBaseline="middle" fill={tone} fontFamily="Geist Mono" pointerEvents="none" paintOrder="stroke" stroke={PAPER} strokeWidth={fs * 0.2}>
              {o.type === "window" ? "Window" : "Door"} {fmt(o.width)}
            </text>
          )
        );
        const body =
          o.type === "window" ? (
            <>
              <line x1={ax - ox} y1={az - oz} x2={bx - ox} y2={bz - oz} stroke={tone} strokeWidth={0.015} />
              <line x1={ax + ox} y1={az + oz} x2={bx + ox} y2={bz + oz} stroke={tone} strokeWidth={0.015} />
              <line x1={ax} y1={az} x2={bx} y2={bz} stroke="hsl(200 50% 55%)" strokeWidth={0.03} />
            </>
          ) : (() => {
            const hingeX = o.hinge === "start" ? ax : bx;
            const hingeZ = o.hinge === "start" ? az : bz;
            const jambX = o.hinge === "start" ? bx : ax;
            const jambZ = o.hinge === "start" ? bz : az;
            const swing = o.swing === "in" ? 1 : -1;
            const ex = hingeX + nx * o.width * swing;
            const ez = hingeZ + nz * o.width * swing;
            const cross = (tx * nz - tz * nx) * swing * (o.hinge === "start" ? 1 : -1);
            return (
              <>
                <line x1={hingeX} y1={hingeZ} x2={ex} y2={ez} stroke={tone} strokeWidth={0.025} />
                <path d={`M ${jambX} ${jambZ} A ${o.width} ${o.width} 0 0 ${cross > 0 ? 1 : 0} ${ex} ${ez}`} fill="none" stroke={tone} strokeWidth={0.012} strokeDasharray="0.05 0.04" />
              </>
            );
          })();
        return (
          <g key={i} data-testid={`opening-${i}`} onPointerEnter={() => setHoverOpening(i)} onPointerLeave={() => setHoverOpening(null)}>
            <line x1={ax} y1={az} x2={bx} y2={bz} stroke={PAPER} strokeWidth={wallT + 0.03} />
            {body}
            {/* fat invisible hit area over the wall gap */}
            <line
              x1={ax} y1={az} x2={bx} y2={bz} stroke="transparent" strokeWidth={Math.max(wallT * 2.4, fs * 1.4)}
              style={{ cursor: dragging === "opening" ? "grabbing" : "grab" }}
              data-testid={`drag-opening-${i}`}
              onPointerDown={(e) => startOpening(e, i)}
            />
            {active && (
              <>
                <line x1={ax} y1={az} x2={bx} y2={bz} stroke={ACCENT} strokeWidth={0.02} strokeDasharray="0.06 0.04" pointerEvents="none" />
                {([[-1, ax, az], [1, bx, bz]] as const).map(([end, hx, hz]) => (
                  <rect
                    key={end} x={hx - fs * 0.4} y={hz - fs * 0.4} width={fs * 0.8} height={fs * 0.8} rx={fs * 0.1}
                    fill={PAPER} stroke={ACCENT} strokeWidth={0.02}
                    style={{ cursor: tx ? "ew-resize" : "ns-resize" }}
                    data-testid={`handle-opening-${i}-${end < 0 ? "start" : "end"}`}
                    onPointerDown={(e) => startOpeningEnd(e, i, end)}
                  />
                ))}
              </>
            )}
            {label}
          </g>
        );
      })}

      {/* dimension annotations */}
      <g fontFamily="Geist Mono" fill={INK} stroke={INK}>
        <g>
          <line x1={-w / 2} y1={-d / 2 - pad * 0.55} x2={w / 2} y2={-d / 2 - pad * 0.55} strokeWidth={0.012} />
          <line x1={-w / 2} y1={-d / 2 - pad * 0.7} x2={-w / 2} y2={-d / 2 - pad * 0.3} strokeWidth={0.012} />
          <line x1={w / 2} y1={-d / 2 - pad * 0.7} x2={w / 2} y2={-d / 2 - pad * 0.3} strokeWidth={0.012} />
          <rect x={-fs * 2.6} y={-d / 2 - pad * 0.55 - fs * 0.7} width={fs * 5.2} height={fs * 1.4} fill={PAPER} stroke="none" />
          <text x={0} y={-d / 2 - pad * 0.55} fontSize={fs} textAnchor="middle" dominantBaseline="central" stroke="none">{fmt(w)} m</text>
        </g>
        <g>
          <line x1={-w / 2 - pad * 0.55} y1={-d / 2} x2={-w / 2 - pad * 0.55} y2={d / 2} strokeWidth={0.012} />
          <line x1={-w / 2 - pad * 0.7} y1={-d / 2} x2={-w / 2 - pad * 0.3} y2={-d / 2} strokeWidth={0.012} />
          <line x1={-w / 2 - pad * 0.7} y1={d / 2} x2={-w / 2 - pad * 0.3} y2={d / 2} strokeWidth={0.012} />
          <g transform={`translate(${-w / 2 - pad * 0.55} 0) rotate(-90)`}>
            <rect x={-fs * 2.6} y={-fs * 0.7} width={fs * 5.2} height={fs * 1.4} fill={PAPER} stroke="none" />
            <text x={0} y={0} fontSize={fs} textAnchor="middle" dominantBaseline="central" stroke="none">{fmt(d)} m</text>
          </g>
        </g>
        <text x={w / 2 + pad * 0.5} y={-d / 2 - pad * 0.5} fontSize={fs * 0.9} textAnchor="middle" dominantBaseline="central" stroke="none" fontWeight={600}>N</text>
        <path d={`M ${w / 2 + pad * 0.5} ${-d / 2 - pad * 0.5 + fs * 0.8} l ${-fs * 0.35} ${fs * 0.9} l ${fs * 0.35} ${-fs * 0.3} l ${fs * 0.35} ${fs * 0.3} z`} fill={ACCENT} stroke="none" />
        {/* scale bar */}
        <g transform={`translate(${w / 2 - 1} ${d / 2 + pad * 0.55})`}>
          <rect x={0} y={-0.03} width={0.5} height={0.06} fill={INK} stroke="none" />
          <rect x={0.5} y={-0.03} width={0.5} height={0.06} fill={PAPER} strokeWidth={0.01} />
          <text x={0.5} y={fs * 1.1} fontSize={fs * 0.75} textAnchor="middle" stroke="none" fillOpacity={0.6}>1 m</text>
        </g>
      </g>

      {/* clearance guides for selected object */}
      {sel && (() => {
        const { hx, hz } = halfExtents(sel);
        const left = sel.x - hx + w / 2;
        const top = sel.z - hz + d / 2;
        return (
          <g fontFamily="Geist Mono" pointerEvents="none">
            <line x1={-w / 2} y1={sel.z} x2={sel.x - hx} y2={sel.z} stroke={ACCENT} strokeWidth={0.012} strokeDasharray="0.06 0.05" />
            <line x1={sel.x} y1={-d / 2} x2={sel.x} y2={sel.z - hz} stroke={ACCENT} strokeWidth={0.012} strokeDasharray="0.06 0.05" />
            {left > 0.3 && <text x={-w / 2 + left / 2} y={sel.z - fs * 0.5} fontSize={fs * 0.8} textAnchor="middle" fill={ACCENT}>{fmt(left)}</text>}
            {top > 0.3 && <text x={sel.x + fs * 0.4} y={-d / 2 + top / 2} fontSize={fs * 0.8} dominantBaseline="middle" fill={ACCENT}>{fmt(top)}</text>}
          </g>
        );
      })()}

      {/* objects */}
      {objects.map((o) => {
        const selected = o.id === selectedId;
        const hl = highlightIds.has(o.id);
        const deg = (-o.rotationY * 180) / Math.PI;
        const isRound = o.category === "plant" || o.category === "lamp";
        const stroke = selected ? ACCENT : hl ? AMBER : INK;
        return (
          <g key={o.id} data-testid={`fp-object-${o.id}`} onPointerEnter={() => setHoverId(o.id)} onPointerLeave={() => setHoverId((h) => (h === o.id ? null : h))}>
            <g transform={`translate(${o.x} ${o.z}) rotate(${deg})`} onPointerDown={(e) => startMove(e, o)} style={{ cursor: "grab" }}>
              {hl && !selected && (
                <rect x={-o.width / 2 - 0.08} y={-o.depth / 2 - 0.08} width={o.width + 0.16} height={o.depth + 0.16} fill="none" stroke={AMBER} strokeWidth={0.03} strokeDasharray="0.1 0.06" rx={0.04} className="glint" />
              )}
              {isRound ? (
                <ellipse rx={o.width / 2} ry={o.depth / 2} fill={o.color} fillOpacity={0.85} stroke={stroke} strokeWidth={selected ? 0.04 : 0.018} />
              ) : (
                <rect
                  x={-o.width / 2} y={-o.depth / 2} width={o.width} height={o.depth}
                  fill={o.category === "rug" ? o.color : o.color}
                  fillOpacity={o.category === "rug" ? 0.4 : 0.85}
                  stroke={stroke}
                  strokeWidth={selected ? 0.04 : 0.018}
                  strokeDasharray={o.category === "rug" ? "0.08 0.05" : undefined}
                  rx={o.category === "sofa" ? 0.06 : 0.01}
                />
              )}
              {o.category === "bed" && (
                <>
                  <rect x={-o.width / 2} y={-o.depth / 2} width={o.width} height={0.08} fill={INK} fillOpacity={0.7} />
                  <rect x={-o.width / 2 + 0.1} y={-o.depth / 2 + 0.15} width={o.width / 2 - 0.15} height={0.3} rx={0.05} fill={PAPER} fillOpacity={0.9} stroke={INK} strokeWidth={0.01} />
                  <rect x={0.05} y={-o.depth / 2 + 0.15} width={o.width / 2 - 0.15} height={0.3} rx={0.05} fill={PAPER} fillOpacity={0.9} stroke={INK} strokeWidth={0.01} />
                  <line x1={-o.width / 2} y1={-o.depth / 2 + 0.6} x2={o.width / 2} y2={-o.depth / 2 + 0.6} stroke={INK} strokeWidth={0.012} />
                </>
              )}
              {(o.category === "chair" || o.category === "sofa") && (
                <rect x={-o.width / 2} y={-o.depth / 2} width={o.width} height={Math.min(0.18, o.depth * 0.25)} fill={INK} fillOpacity={0.45} />
              )}
              {o.category === "sofa" && (
                <>
                  <rect x={-o.width / 2} y={-o.depth / 2} width={0.15} height={o.depth} fill={INK} fillOpacity={0.3} />
                  <rect x={o.width / 2 - 0.15} y={-o.depth / 2} width={0.15} height={o.depth} fill={INK} fillOpacity={0.3} />
                </>
              )}
              {(o.category === "bookshelf" || o.category === "wardrobe") && (
                <rect x={-o.width / 2} y={-o.depth / 2} width={o.width} height={o.depth} fill="url(#fp-hatch)" fillOpacity={0.25} />
              )}
              {o.category === "tv" && <line x1={-o.width / 2} y1={o.depth / 2} x2={o.width / 2} y2={o.depth / 2} stroke={ACCENT} strokeWidth={0.025} />}
              {o.category === "desk" && <line x1={-o.width / 2 + 0.05} y1={o.depth / 2 - 0.05} x2={o.width / 2 - 0.05} y2={o.depth / 2 - 0.05} stroke={INK} strokeOpacity={0.4} strokeWidth={0.012} />}
              {o.category === "plant" && <circle r={Math.min(o.width, o.depth) * 0.18} fill={INK} fillOpacity={0.3} />}
              {o.category === "lamp" && <circle r={Math.min(o.width, o.depth) * 0.12} fill={AMBER} />}
              {/* front indicator */}
              <path d={`M ${-0.06} ${o.depth / 2 + 0.02} L 0 ${o.depth / 2 + 0.09} L 0.06 ${o.depth / 2 + 0.02}`} fill="none" stroke={stroke} strokeOpacity={selected ? 1 : 0.35} strokeWidth={0.015} />
              {selected && (
                <g>
                  <line x1={0} y1={-o.depth / 2} x2={0} y2={-o.depth / 2 - 0.32} stroke={ACCENT} strokeWidth={0.015} />
                  <circle
                    cx={0} cy={-o.depth / 2 - 0.36} r={Math.max(0.07, fs * 0.5)}
                    fill={PAPER} stroke={ACCENT} strokeWidth={0.025}
                    style={{ cursor: "alias" }}
                    data-testid="handle-rotate"
                    onPointerDown={(e) => startRotate(e, o)}
                  />
                  {(o.category === "bed" ? (["+x", "-x"] as Edge[]) : (["+x", "-x", "+z", "-z"] as Edge[])).map((edge) => {
                    const isX = edge.endsWith("x");
                    const sg = edge[0] === "+" ? 1 : -1;
                    const hx = isX ? (sg * o.width) / 2 : 0;
                    const hz = isX ? 0 : (sg * o.depth) / 2;
                    const s2 = Math.max(0.06, fs * 0.42);
                    return (
                      <rect
                        key={edge}
                        x={hx - (isX ? s2 / 2 : s2)} y={hz - (isX ? s2 : s2 / 2)}
                        width={isX ? s2 : s2 * 2} height={isX ? s2 * 2 : s2} rx={s2 / 3}
                        fill={PAPER} stroke={ACCENT} strokeWidth={0.02}
                        style={{ cursor: isX ? "ew-resize" : "ns-resize" }}
                        data-testid={`handle-resize-${edge}`}
                        onPointerDown={(e) => startResize(e, o, edge)}
                      />
                    );
                  })}
                </g>
              )}
            </g>
            {(hoverId === o.id && !dragging) || (selected && dragging === "resize") ? (
              <g pointerEvents="none" fontFamily="Geist" data-testid={`label-${o.id}`}>
                <text
                  x={o.x} y={o.z - fs * 0.45} fontSize={fs * 0.85} textAnchor="middle" dominantBaseline="central"
                  fill={INK} fontWeight={600} paintOrder="stroke" stroke={PAPER} strokeWidth={fs * 0.3}
                >
                  {o.label}
                </text>
                <text x={o.x} y={o.z + fs * 0.55} fontSize={fs * 0.7} textAnchor="middle" dominantBaseline="central" fill={selected ? ACCENT : INK} fontFamily="Geist Mono" paintOrder="stroke" stroke={PAPER} strokeWidth={fs * 0.25}>
                  {fmt(o.width)} × {fmt(o.depth)} × {fmt(o.height)}
                </text>
              </g>
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}
