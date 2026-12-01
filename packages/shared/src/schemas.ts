/** Esquemas zod compartidos: el servidor valida con ellos y la interfaz los usa en sus formularios. */
import { z } from "zod";
import { isIsoDay, isValidTimezone } from "./dates.js";
import { GAMIFICATION_MODES } from "./gamification.js";
import {
  AGGREGATIONS_BY_TYPE,
  METRIC_AGGREGATIONS,
  METRIC_DIRECTIONS,
  METRIC_FREQUENCIES,
  METRIC_VALUE_TYPES,
} from "./metrics.js";

export const Timezone = z.string().max(64).refine(isValidTimezone, "Zona horaria inválida");
export const IsoDay = z.string().refine(isIsoDay, "Fecha inválida (AAAA-MM-DD)");
export const Uuid = z.uuid("Identificador inválido");

const Email = z.string().trim().toLowerCase().max(254).pipe(z.email("Correo inválido"));
const Password = z.string().min(10, "Mínimo 10 caracteres").max(200, "Máximo 200 caracteres");
const Name = z.string().trim().min(1, "Escribe tu nombre").max(80);

export const RegisterInput = z.object({
  name: Name,
  email: Email,
  password: Password,
  timezone: Timezone.optional(),
});
export type RegisterInput = z.infer<typeof RegisterInput>;

export const LoginInput = z.object({
  email: Email,
  password: z.string().min(1, "Escribe tu contraseña").max(200),
});
export type LoginInput = z.infer<typeof LoginInput>;

export const ChangePasswordInput = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: Password,
});

export const THEMES = ["dark", "light", "system"] as const;

export const Preferences = z.object({
  gamification: z.enum(GAMIFICATION_MODES).default("visible"),
  theme: z.enum(THEMES).default("dark"),
});
export type Preferences = z.infer<typeof Preferences>;

export const ProfileUpdate = z.object({
  name: Name.optional(),
  timezone: Timezone.optional(),
  weekStartsOn: z.union([z.literal(0), z.literal(1)]).optional(),
  preferences: Preferences.partial().optional(),
});
export type ProfileUpdate = z.infer<typeof ProfileUpdate>;

// ───────────── Áreas y etiquetas ─────────────

export const AreaInput = z.object({
  name: z.string().trim().min(1, "Escribe un nombre").max(40),
  attribute: z.string().trim().max(24).nullish(),
  icon: z.string().trim().max(32).nullish(),
  order: z.number().int().min(0).max(999).optional(),
});
export type AreaInput = z.infer<typeof AreaInput>;

export const AreaUpdate = AreaInput.partial().extend({ archived: z.boolean().optional() });

export const TagName = z
  .string()
  .trim()
  .transform((s) => s.replace(/^#/, "").toLowerCase().replace(/\s+/g, "-"))
  .pipe(z.string().min(1, "Escribe un nombre").max(32).regex(/^[\p{L}\p{N}_-]+$/u, "Solo letras, números, - y _"));

export const TagInput = z.object({ name: TagName });

// ───────────── Métricas ─────────────

const MetricBase = z.object({
  name: z.string().trim().min(1, "Escribe un nombre").max(60),
  description: z.string().trim().min(3, "Escribe para qué sirve esta métrica").max(500),
  areaId: Uuid.nullish(),
  valueType: z.enum(METRIC_VALUE_TYPES),
  unit: z.string().trim().max(16).nullish(),
  scaleMin: z.number().int().min(0).max(10).nullish(),
  scaleMax: z.number().int().min(1).max(10).nullish(),
  scaleLabels: z.record(z.string().regex(/^\d+$/), z.string().trim().max(24)).nullish(),
  aggregation: z.enum(METRIC_AGGREGATIONS),
  frequency: z.enum(METRIC_FREQUENCIES),
  direction: z.enum(METRIC_DIRECTIONS).default("NEUTRAL"),
  periodTarget: z.number().finite().min(0).max(1e9).nullish(),
  tags: z.array(TagName).max(10).optional(),
});

export const MetricInput = MetricBase.superRefine((m, ctx) => {
  if (!AGGREGATIONS_BY_TYPE[m.valueType].includes(m.aggregation)) {
    ctx.addIssue({ code: "custom", path: ["aggregation"], message: "Esa agregación no aplica a este tipo de valor" });
  }
  if (m.valueType === "SCALE") {
    const min = m.scaleMin ?? 1;
    const max = m.scaleMax ?? 5;
    if (max <= min) ctx.addIssue({ code: "custom", path: ["scaleMax"], message: "El máximo debe ser mayor que el mínimo" });
  }
  if (m.valueType === "TEXT" && m.periodTarget != null) {
    ctx.addIssue({ code: "custom", path: ["periodTarget"], message: "Las métricas de texto no tienen meta" });
  }
  if (m.frequency === "ADHOC" && m.periodTarget != null) {
    ctx.addIssue({ code: "custom", path: ["periodTarget"], message: "Para tener meta, elige una frecuencia diaria, semanal o mensual" });
  }
});
export type MetricInput = z.infer<typeof MetricInput>;

/** Al editar no se puede cambiar el tipo de valor: los registros existentes dejarían de tener sentido. */
export const MetricUpdate = MetricBase.omit({ valueType: true })
  .partial()
  .extend({ archived: z.boolean().optional() });
export type MetricUpdate = z.infer<typeof MetricUpdate>;

export const MetricEntryInput = z.object({
  value: z.union([z.number(), z.boolean(), z.string().max(2000)]),
  /** Instante del registro (por defecto, ahora). Permite registrar algo de ayer. */
  recordedAt: z.iso.datetime({ offset: true }).optional(),
  note: z.string().trim().max(500).nullish(),
});
export type MetricEntryInput = z.infer<typeof MetricEntryInput>;

export const SeriesQuery = z.object({
  bucket: z.enum(["day", "week", "month"]).default("day"),
  from: IsoDay.optional(),
  to: IsoDay.optional(),
});
