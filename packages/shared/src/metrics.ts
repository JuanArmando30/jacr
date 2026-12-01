/**
 * Sistema de métricas configurable (DISENO.md §3). Las reglas viven aquí para que el servidor
 * y la interfaz validen y agreguen exactamente igual.
 */

export const METRIC_VALUE_TYPES = ["NUMBER", "DURATION", "PERCENT", "BOOLEAN", "SCALE", "TEXT"] as const;
export type MetricValueType = (typeof METRIC_VALUE_TYPES)[number];

export const METRIC_AGGREGATIONS = ["SUM", "AVG", "MEDIAN", "MAX", "MIN", "LAST", "COUNT"] as const;
export type MetricAggregation = (typeof METRIC_AGGREGATIONS)[number];

export const METRIC_FREQUENCIES = ["DAILY", "WEEKLY", "MONTHLY", "ADHOC"] as const;
export type MetricFrequency = (typeof METRIC_FREQUENCIES)[number];

export const METRIC_DIRECTIONS = ["HIGHER_BETTER", "LOWER_BETTER", "NEUTRAL"] as const;
export type MetricDirection = (typeof METRIC_DIRECTIONS)[number];

/** Agregaciones que tienen sentido para cada tipo de valor (la primera es la sugerida). */
export const AGGREGATIONS_BY_TYPE: Record<MetricValueType, readonly MetricAggregation[]> = {
  NUMBER: ["SUM", "AVG", "MEDIAN", "MAX", "MIN", "LAST", "COUNT"],
  DURATION: ["SUM", "AVG", "MEDIAN", "MAX", "MIN", "LAST", "COUNT"],
  PERCENT: ["AVG", "MEDIAN", "MAX", "MIN", "LAST"],
  // Sí/no: SUM = número de "sí"; AVG = proporción de registros con "sí"
  BOOLEAN: ["SUM", "AVG"],
  // Escalas: mediana y no promedio por defecto (DISENO.md §3.2)
  SCALE: ["MEDIAN", "AVG", "MAX", "MIN", "LAST"],
  TEXT: ["COUNT"],
};

export const VALUE_TYPE_LABELS: Record<MetricValueType, string> = {
  NUMBER: "Número",
  DURATION: "Duración (min)",
  PERCENT: "Porcentaje",
  BOOLEAN: "Sí / no",
  SCALE: "Escala",
  TEXT: "Texto",
};

export const AGGREGATION_LABELS: Record<MetricAggregation, string> = {
  SUM: "Suma",
  AVG: "Promedio",
  MEDIAN: "Mediana",
  MAX: "Máximo",
  MIN: "Mínimo",
  LAST: "Último valor",
  COUNT: "Número de registros",
};

export const FREQUENCY_LABELS: Record<MetricFrequency, string> = {
  DAILY: "Diaria",
  WEEKLY: "Semanal",
  MONTHLY: "Mensual",
  ADHOC: "Cuando ocurra",
};

export const DIRECTION_LABELS: Record<MetricDirection, string> = {
  HIGHER_BETTER: "Más es mejor",
  LOWER_BETTER: "Menos es mejor",
  NEUTRAL: "Neutral",
};

/** Periodo natural de una métrica: en el que se compara con su meta. */
export function periodOf(frequency: MetricFrequency): "day" | "week" | "month" {
  if (frequency === "DAILY") return "day";
  if (frequency === "MONTHLY") return "month";
  return "week"; // WEEKLY y ADHOC se resumen por semana
}

export interface MetricShape {
  valueType: MetricValueType;
  aggregation: MetricAggregation;
  scaleMin?: number | null;
  scaleMax?: number | null;
}

export type RawValue = number | boolean | string;

/**
 * Normaliza un valor de entrada según el tipo de la métrica.
 * Devuelve { num } para valores numéricos o { text } para texto; lanza un Error con mensaje legible.
 */
export function normalizeValue(def: MetricShape, raw: RawValue): { num: number | null; text: string | null } {
  switch (def.valueType) {
    case "TEXT": {
      if (typeof raw !== "string" || !raw.trim()) throw new Error("Escribe un texto");
      if (raw.length > 2000) throw new Error("Máximo 2000 caracteres");
      return { num: null, text: raw.trim() };
    }
    case "BOOLEAN": {
      if (typeof raw !== "boolean") throw new Error("El valor debe ser sí o no");
      return { num: raw ? 1 : 0, text: null };
    }
    default: {
      const n = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : raw;
      if (typeof n !== "number" || !Number.isFinite(n)) throw new Error("El valor debe ser un número");
      if (Math.abs(n) >= 1e10) throw new Error("Número demasiado grande");
      if (def.valueType === "DURATION" && n < 0) throw new Error("La duración no puede ser negativa");
      if (def.valueType === "PERCENT" && (n < 0 || n > 100)) throw new Error("El porcentaje va de 0 a 100");
      if (def.valueType === "SCALE") {
        const min = def.scaleMin ?? 1;
        const max = def.scaleMax ?? 5;
        if (!Number.isInteger(n) || n < min || n > max) throw new Error(`Elige un valor entero de ${min} a ${max}`);
      }
      return { num: Math.round(n * 10_000) / 10_000, text: null };
    }
  }
}

export interface EntryPoint {
  /** Instante del registro (ISO) — define el orden para LAST */
  recordedAt: string;
  num: number | null;
  text: string | null;
}

/** Agrega los registros de un periodo. `null` = sin datos (nunca se confunde con cero). */
export function aggregate(entries: EntryPoint[], aggregation: MetricAggregation): number | null {
  if (entries.length === 0) return null;
  if (aggregation === "COUNT") return entries.length;
  const nums = entries
    .slice()
    .sort((a, b) => a.recordedAt.localeCompare(b.recordedAt))
    .map((e) => e.num)
    .filter((n): n is number => n !== null);
  if (nums.length === 0) return null;
  const round = (n: number) => Math.round(n * 100) / 100;
  switch (aggregation) {
    case "SUM":
      return round(nums.reduce((a, b) => a + b, 0));
    case "AVG":
      return round(nums.reduce((a, b) => a + b, 0) / nums.length);
    case "MEDIAN": {
      const s = nums.slice().sort((a, b) => a - b);
      const mid = Math.floor(s.length / 2);
      return round(s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2);
    }
    case "MAX":
      return Math.max(...nums);
    case "MIN":
      return Math.min(...nums);
    case "LAST":
      return nums[nums.length - 1];
  }
}

/** Diferencia frente al periodo anterior: absoluta y porcentual (DISENO.md §7.3). */
export function delta(current: number | null, previous: number | null) {
  if (current === null || previous === null) return null;
  const abs = Math.round((current - previous) * 100) / 100;
  const pct = previous === 0 ? null : Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10;
  return { abs, pct };
}

/** Texto de un valor con su unidad, para la interfaz. */
export function formatMetricValue(def: { valueType: MetricValueType; unit?: string | null; aggregation?: MetricAggregation }, v: number | null): string {
  if (v === null) return "—";
  if (def.valueType === "BOOLEAN" && def.aggregation === "AVG") return `${Math.round(v * 100)} %`;
  if (def.aggregation === "COUNT") return `${v}`;
  const n = Number.isInteger(v) ? v.toLocaleString("es-MX") : v.toLocaleString("es-MX", { maximumFractionDigits: 2 });
  if (def.valueType === "PERCENT") return `${n} %`;
  if (def.valueType === "DURATION") return `${n} min`;
  return def.unit ? `${n} ${def.unit}` : n;
}
