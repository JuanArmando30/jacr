/**
 * Gráficas. Reglas (skill dataviz): una sola serie por gráfica, color de serie validado en ambos
 * temas, barras ≤24 px con punta redondeada de 4 px, líneas de 2 px, rejilla recesiva y continua,
 * tooltip con el valor primero, y los días sin datos son huecos (nunca ceros).
 */
import type { HeatDay } from "@jacr/shared";
import { useEffect, useMemo, useRef, useState } from "react";
import { fmtDay } from "../lib/format";

// ───────────── Mini tendencia (sparkline) ─────────────

export function Sparkline({ values, width = 96, height = 28, label }: { values: (number | null)[]; width?: number; height?: number; label: string }) {
  const nums = values.filter((v): v is number => v !== null);
  if (nums.length === 0) return <span className="text-[12px] text-muted">Sin datos</span>;
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const span = max - min || 1;
  const step = values.length > 1 ? (width - 8) / (values.length - 1) : 0;
  const pts = values.map((v, i) => (v === null ? null : { x: 4 + i * step, y: 4 + (height - 8) * (1 - (v - min) / span) }));
  // Segmentos continuos: un hueco (null) corta la línea
  const segments: string[] = [];
  let cur: string[] = [];
  for (const p of pts) {
    if (!p) {
      if (cur.length) segments.push(cur.join(" "));
      cur = [];
    } else cur.push(`${cur.length ? "L" : "M"}${p.x.toFixed(1)},${p.y.toFixed(1)}`);
  }
  if (cur.length) segments.push(cur.join(" "));
  const last = [...pts].reverse().find(Boolean);
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
      {segments.map((d, i) => (
        <path key={i} d={d} fill="none" stroke="var(--series)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      ))}
      {/* Puntos aislados (rodeados de huecos) */}
      {pts.map((p, i) => (p && !pts[i - 1] && !pts[i + 1] ? <circle key={i} cx={p.x} cy={p.y} r={2.5} fill="var(--series)" /> : null))}
      {last ? <circle cx={last.x} cy={last.y} r={4} fill="var(--series-hi)" stroke="var(--surface)" strokeWidth={2} /> : null}
    </svg>
  );
}

// ───────────── Heatmap de actividad (verdes de GitHub) ─────────────

const HEAT_STEPS = [1, 2, 4, 7]; // registros por día para h1..h4

function heatColor(count: number) {
  if (count <= 0) return "var(--h0)";
  const lvl = HEAT_STEPS.filter((s) => count >= s).length;
  return `var(--h${lvl})`;
}

/** Muestra tantas semanas como quepan en el ancho disponible (entre 13 y 53). */
export function Heatmap({ days, today, weekStartsOn = 1 }: { days: HeatDay[]; today: string; weekStartsOn?: 0 | 1 }) {
  const [hover, setHover] = useState<{ d: HeatDay; x: number; y: number } | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [weeks, setWeeks] = useState(26);
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const fit = () => setWeeks(Math.max(13, Math.min(53, Math.floor((el.clientWidth - 18) / 16))));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const byDate = useMemo(() => new Map(days.map((d) => [d.date, d])), [days]);

  const grid = useMemo(() => {
    const t = new Date(`${today}T00:00:00Z`);
    const dow = t.getUTCDay(); // 0 = domingo
    const offset = weekStartsOn === 1 ? (dow + 6) % 7 : dow;
    const start = new Date(t);
    start.setUTCDate(start.getUTCDate() - offset - (weeks - 1) * 7);
    const monthFmt = new Intl.DateTimeFormat("es-MX", { month: "short", timeZone: "UTC" });
    const cols: { month: string | null; monthIdx: number; cells: (HeatDay | null)[] }[] = [];
    for (let w = 0; w < weeks; w++) {
      const cells: (HeatDay | null)[] = [];
      const first = new Date(start);
      first.setUTCDate(start.getUTCDate() + w * 7);
      for (let d = 0; d < 7; d++) {
        const day = new Date(first);
        day.setUTCDate(first.getUTCDate() + d);
        const iso = day.toISOString().slice(0, 10);
        cells.push(iso > today ? null : (byDate.get(iso) ?? { date: iso, count: 0, xp: 0 }));
      }
      const monthIdx = first.getUTCMonth();
      const changed = w === 0 || monthIdx !== cols[w - 1].monthIdx;
      cols.push({ month: changed ? monthFmt.format(first).replace(".", "") : null, monthIdx, cells });
    }
    // Si el primer mes apenas asoma (menos de 3 columnas), su etiqueta chocaría con la siguiente
    const nextLabel = cols.findIndex((c, i) => i > 0 && c.month);
    if (nextLabel > 0 && nextLabel < 3) cols[0].month = null;
    return cols;
  }, [byDate, today, weeks, weekStartsOn]);

  const firstShown = grid[0]?.cells.find(Boolean)?.date ?? today;
  const active = days.filter((d) => d.count > 0 && d.date >= firstShown).length;
  const rowLabels = weekStartsOn === 1 ? ["L", "", "X", "", "V", "", ""] : ["", "L", "", "X", "", "V", ""];
  const CELL = 12;
  const GAP = 4;
  const LEFT = 18;
  const TOP = 16;
  const width = LEFT + weeks * (CELL + GAP);
  const height = TOP + 7 * (CELL + GAP);

  return (
    <div className="relative" ref={boxRef}>
      <div className="overflow-x-auto pb-1">
        <svg width={width} height={height} role="img" aria-label={`Actividad de las últimas ${weeks} semanas: ${active} días con registros`} style={{ display: "block" }}>
          {rowLabels.map((l, i) =>
            l ? (
              <text key={i} x={0} y={TOP + i * (CELL + GAP) + CELL - 2} fontSize={10} fill="var(--muted)">
                {l}
              </text>
            ) : null,
          )}
          {grid.map((col, w) => (
            <g key={w} transform={`translate(${LEFT + w * (CELL + GAP)},0)`}>
              {col.month ? (
                <text x={0} y={10} fontSize={10} fill="var(--muted)">
                  {col.month}
                </text>
              ) : null}
              {col.cells.map((c, d) =>
                c ? (
                  <rect
                    key={d}
                    y={TOP + d * (CELL + GAP)}
                    width={CELL}
                    height={CELL}
                    rx={3}
                    fill={heatColor(c.count)}
                    stroke={hover?.d.date === c.date ? "var(--hi)" : "none"}
                    strokeWidth={1.5}
                    onPointerEnter={() => setHover({ d: c, x: LEFT + w * (CELL + GAP) + CELL / 2, y: TOP + d * (CELL + GAP) })}
                    onPointerLeave={() => setHover(null)}
                  />
                ) : null,
              )}
            </g>
          ))}
        </svg>
      </div>
      {hover ? (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[12px]"
          style={{ left: hover.x, top: hover.y - 6, background: "var(--tip-bg)", color: "var(--tip-ink)" }}
        >
          <b className="num">{hover.d.count === 0 ? "Sin registros" : `${hover.d.count} ${hover.d.count === 1 ? "registro" : "registros"}`}</b>
          {hover.d.xp ? <span className="num"> · {hover.d.xp} XP</span> : null}
          <span style={{ opacity: 0.75 }}> · {fmtDay(hover.d.date, { weekday: "short", day: "numeric", month: "short" })}</span>
        </div>
      ) : null}
    </div>
  );
}

export function HeatLegend() {
  return (
    <div className="flex items-center gap-1 text-[11px] text-muted" aria-hidden="true">
      Menos
      {[0, 1, 2, 3, 4].map((i) => (
        <span key={i} className="hc" style={{ background: `var(--h${i})` }} />
      ))}
      Más
    </div>
  );
}
