/** Contrato de respuestas de la API (/api/v1). Fechas locales como AAAA-MM-DD; instantes en ISO UTC. */
import type { LevelInfo } from "./gamification.js";
import type { MetricAggregation, MetricDirection, MetricFrequency, MetricValueType } from "./metrics.js";
import type { Preferences } from "./schemas.js";

export interface UserDTO {
  id: string;
  name: string;
  email: string;
  timezone: string;
  weekStartsOn: 0 | 1;
  preferences: Preferences;
  createdAt: string;
}

export interface SessionDTO {
  id: string;
  userAgent: string | null;
  createdAt: string;
  lastUsedAt: string;
  current: boolean;
}

export interface AreaDTO {
  id: string;
  name: string;
  attribute: string | null;
  icon: string | null;
  order: number;
  archived: boolean;
  xp: number;
}

export interface TagDTO {
  id: string;
  name: string;
  uses: number;
}

export interface MetricDTO {
  id: string;
  name: string;
  slug: string;
  description: string;
  areaId: string | null;
  valueType: MetricValueType;
  unit: string | null;
  scaleMin: number | null;
  scaleMax: number | null;
  scaleLabels: Record<string, string> | null;
  aggregation: MetricAggregation;
  frequency: MetricFrequency;
  direction: MetricDirection;
  periodTarget: number | null;
  archived: boolean;
  tags: string[];
  createdAt: string;
}

export interface EntryDTO {
  id: string;
  metricId: string;
  value: number | boolean | string;
  recordedAt: string;
  localDate: string;
  note: string | null;
  createdAt: string;
}

export interface MetricSummaryDTO extends MetricDTO {
  period: "day" | "week" | "month";
  /** Inicio del periodo actual (AAAA-MM-DD) */
  periodStart: string;
  current: number | null;
  previous: number | null;
  delta: { abs: number; pct: number | null } | null;
  /** Valores de los últimos 8 periodos (null = sin datos) */
  spark: (number | null)[];
  lastEntry: EntryDTO | null;
  entriesToday: number;
}

export interface SeriesPoint {
  period: string;
  value: number | null;
  count: number;
}

export interface ActivityDTO {
  id: string;
  type: string;
  entityType: string;
  entityId: string;
  areaId: string | null;
  occurredAt: string;
  localDate: string;
  xp: number;
  summary: string;
}

export interface HeatDay {
  date: string;
  count: number;
  xp: number;
}

export interface DashboardDTO {
  today: string;
  character: { xp: number } & LevelInfo;
  areas: (AreaDTO & LevelInfo)[];
  metrics: MetricSummaryDTO[];
  heatmap: HeatDay[];
  recent: ActivityDTO[];
  /** Días con al menos un registro en los últimos 30 (consistencia: no se reinicia a cero) */
  activeDays30: number;
}
