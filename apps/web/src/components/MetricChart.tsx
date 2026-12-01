/**
 * Gráfica de evolución de una métrica (Recharts). Vive aparte para que la librería se descargue
 * solo al abrir el detalle. Reglas en charts.tsx.
 */
import { formatMetricValue, type MetricDTO, type SeriesPoint } from "@jacr/shared";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fmtDay } from "../lib/format";

// ───────────── Gráfica de una métrica ─────────────

const BAR_AGGS = new Set(["SUM", "COUNT"]);

function periodLabel(p: string, bucket: "day" | "week" | "month") {
  if (bucket === "month") return fmtDay(p, { month: "short", year: "2-digit" });
  return fmtDay(p);
}

function ChartTooltip({ active, payload, metric, bucket }: { active?: boolean; payload?: { payload: SeriesPoint }[]; metric: MetricDTO; bucket: "day" | "week" | "month" }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  const when = bucket === "week" ? `Semana del ${fmtDay(p.period)}` : bucket === "month" ? fmtDay(p.period, { month: "long", year: "numeric" }) : fmtDay(p.period, { weekday: "short", day: "numeric", month: "short" });
  return (
    <div className="rounded-lg px-3 py-2 text-[12px]" style={{ background: "var(--tip-bg)", color: "var(--tip-ink)" }}>
      <div className="num text-[13px] font-semibold">{p.value === null ? "Sin datos" : formatMetricValue(metric, p.value)}</div>
      <div style={{ opacity: 0.75 }}>
        {when}
        {p.count ? ` · ${p.count} ${p.count === 1 ? "registro" : "registros"}` : ""}
      </div>
    </div>
  );
}

export function MetricChart({ metric, points, bucket }: { metric: MetricDTO; points: SeriesPoint[]; bucket: "day" | "week" | "month" }) {
  const asBars = BAR_AGGS.has(metric.aggregation) || (metric.valueType === "BOOLEAN" && metric.aggregation === "SUM");
  const target = metric.periodTarget !== null && metric.frequency !== "ADHOC" && bucketMatchesTarget(metric.frequency, bucket) ? metric.periodTarget : null;
  const data = points.map((p) => ({ ...p, label: periodLabel(p.period, bucket) }));
  const yFmt = (v: number) => (metric.valueType === "BOOLEAN" && metric.aggregation === "AVG" ? `${Math.round(v * 100)}%` : Math.abs(v) >= 10_000 ? `${Math.round(v / 1000)}K` : `${v}`);
  const common = {
    data,
    margin: { top: 8, right: 8, bottom: 0, left: 0 },
  };
  const axes = (
    <>
      <CartesianGrid vertical={false} stroke="var(--border)" strokeWidth={1} />
      <XAxis dataKey="label" tick={{ fill: "var(--muted)", fontSize: 11 }} tickLine={false} axisLine={{ stroke: "var(--border)" }} minTickGap={16} />
      <YAxis
        tick={{ fill: "var(--muted)", fontSize: 11 }}
        tickLine={false}
        axisLine={false}
        width={44}
        tickFormatter={yFmt}
        domain={asBars ? [0, "auto"] : metric.valueType === "SCALE" ? [metric.scaleMin ?? 1, metric.scaleMax ?? 5] : ["auto", "auto"]}
        allowDecimals={metric.valueType !== "SCALE"}
      />
      <Tooltip content={<ChartTooltip metric={metric} bucket={bucket} />} cursor={asBars ? { fill: "var(--surface-2)" } : { stroke: "var(--border-strong)", strokeWidth: 1 }} />
      {target !== null ? (
        <ReferenceLine y={target} stroke="var(--muted)" strokeWidth={1} label={{ value: `Meta ${formatMetricValue(metric, target)}`, position: "insideTopRight", fill: "var(--muted)", fontSize: 11 }} />
      ) : null}
    </>
  );
  return (
    <div className="h-[240px] w-full" role="img" aria-label={`Evolución de ${metric.name}`}>
      <ResponsiveContainer width="100%" height="100%">
        {asBars ? (
          <BarChart {...common} barCategoryGap={2}>
            {axes}
            <Bar dataKey="value" fill="var(--series)" maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false} activeBar={{ fill: "var(--series-hi)" }} />
          </BarChart>
        ) : (
          <LineChart {...common}>
            {axes}
            <Line
              type="monotone"
              dataKey="value"
              stroke="var(--series)"
              strokeWidth={2}
              connectNulls={false}
              dot={{ r: 3, fill: "var(--series)", stroke: "var(--surface)", strokeWidth: 2 }}
              activeDot={{ r: 5, fill: "var(--series-hi)", stroke: "var(--surface)", strokeWidth: 2 }}
              isAnimationActive={false}
            />
          </LineChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}

/** La meta es por periodo: solo se dibuja si el nivel de detalle coincide con la frecuencia. */
function bucketMatchesTarget(freq: MetricDTO["frequency"], bucket: "day" | "week" | "month") {
  return (freq === "DAILY" && bucket === "day") || (freq === "WEEKLY" && bucket === "week") || (freq === "MONTHLY" && bucket === "month");
}
