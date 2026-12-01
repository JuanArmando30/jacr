import { formatMetricValue, type MetricSummaryDTO } from "@jacr/shared";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";

const PERIOD_PREV = { day: "ayer", week: "la semana anterior", month: "el mes anterior" } as const;
export const PERIOD_NOW = { day: "Hoy", week: "Esta semana", month: "Este mes" } as const;

/**
 * Diferencia contra el periodo anterior. Solo se colorea si la métrica tiene dirección
 * (más es mejor / menos es mejor), y siempre con flecha y signo: nunca solo con color.
 */
export function Delta({ m }: { m: MetricSummaryDTO }) {
  const d = m.delta;
  if (!d) return null;
  if (d.abs === 0)
    return (
      <span className="inline-flex items-center gap-0.5 text-[12px] text-muted" title={`Igual que ${PERIOD_PREV[m.period]}`}>
        <Minus size={12} /> igual
      </span>
    );
  const up = d.abs > 0;
  const good = m.direction === "NEUTRAL" ? null : (m.direction === "HIGHER_BETTER") === up;
  const color = good === null ? "var(--muted)" : good ? "var(--good)" : "var(--bad)";
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  const abs = formatMetricValue({ valueType: m.valueType, unit: m.unit, aggregation: m.aggregation }, Math.abs(d.abs));
  return (
    <span className="num inline-flex items-center gap-0.5 text-[12px]" style={{ color }} title={`${up ? "Más" : "Menos"} que ${PERIOD_PREV[m.period]}${d.pct !== null ? ` (${up ? "+" : "−"}${Math.abs(d.pct)} %)` : ""}`}>
      <Icon size={12} />
      {up ? "+" : "−"}
      {abs}
    </span>
  );
}

/** Progreso hacia la meta del periodo (si la tiene). */
export function TargetBar({ m }: { m: MetricSummaryDTO }) {
  if (m.periodTarget === null || m.periodTarget === 0) return null;
  const pct = m.current === null ? 0 : Math.max(0, Math.min(100, (m.current / m.periodTarget) * 100));
  return (
    <div className="track mt-2" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={`${Math.round(pct)} % de la meta`}>
      <div className="fill" style={{ width: `${pct}%` }} />
    </div>
  );
}

export function metricValue(m: MetricSummaryDTO, v: number | null) {
  return formatMetricValue({ valueType: m.valueType, unit: m.unit, aggregation: m.aggregation }, v);
}
