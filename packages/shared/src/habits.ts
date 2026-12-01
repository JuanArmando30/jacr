/**
 * Hábitos (etapa 2.1). Reglas puras y probadas, compartidas por servidor e interfaz:
 * frecuencias flexibles, rachas que respetan la frecuencia y los descansos, y consistencia
 * en 30 días (que nunca se reinicia a cero).
 */
import { z } from "zod";
import { addDays, diffDays, isoWeekday, startOfWeek } from "./dates.js";

export const HABIT_TARGET_TYPES = ["BOOLEAN", "COUNT", "DURATION"] as const;
export type HabitTargetType = (typeof HABIT_TARGET_TYPES)[number];

export const HABIT_LOG_STATUSES = ["DONE", "PARTIAL", "SKIPPED"] as const;
export type HabitLogStatus = (typeof HABIT_LOG_STATUSES)[number];

export const Frequency = z.discriminatedUnion("type", [
  z.object({ type: z.literal("daily") }),
  z.object({
    type: z.literal("days"),
    days: z
      .array(z.number().int().min(1).max(7))
      .min(1, "Elige al menos un día")
      .max(7)
      .transform((d) => [...new Set(d)].sort()),
  }),
  z.object({ type: z.literal("weekly"), times: z.number().int().min(1, "Al menos 1 vez").max(7, "Máximo 7 veces") }),
]);
export type Frequency = z.infer<typeof Frequency>;

export const WEEKDAY_SHORT = ["L", "M", "X", "J", "V", "S", "D"] as const;
const WEEKDAY_NAMES = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];

export function describeFrequency(f: Frequency): string {
  if (f.type === "daily") return "Todos los días";
  if (f.type === "weekly") return f.times === 1 ? "1 vez por semana" : `${f.times} veces por semana`;
  if (f.days.length === 7) return "Todos los días";
  if (f.days.join() === "1,2,3,4,5") return "Entre semana";
  if (f.days.join() === "6,7") return "Fines de semana";
  return f.days.map((d) => WEEKDAY_NAMES[d - 1].slice(0, 3)).join(", ");
}

/** ¿Toca este hábito ese día? (los semanales no tienen días fijos) */
export function isScheduled(f: Frequency, day: string): boolean {
  if (f.type === "daily") return true;
  if (f.type === "days") return f.days.includes(isoWeekday(day));
  return false;
}

/** Estado de un registro según la meta del hábito. */
export function logStatus(habit: { targetType: HabitTargetType; targetValue: number | null }, value: number | null, skipped: boolean): HabitLogStatus {
  if (skipped) return "SKIPPED";
  if (habit.targetType === "BOOLEAN") return "DONE";
  const target = habit.targetValue ?? 1;
  return (value ?? 0) >= target ? "DONE" : "PARTIAL";
}

export type DayState = "done" | "partial" | "skipped" | "empty" | "off";

export interface HabitStatsInput {
  frequency: Frequency;
  startDate: string;
  /** Registros por día local */
  logs: Map<string, { status: HabitLogStatus; value: number | null }>;
  today: string;
  weekStartsOn: 0 | 1;
}

export interface HabitStats {
  streak: { current: number; best: number; unit: "days" | "weeks" };
  /** % de cumplimiento en la ventana; null si aún no hay días que evaluar */
  consistency: number | null;
  consistencyWindow: string;
  /** Hábitos semanales: progreso de la semana actual */
  weekProgress: { done: number; target: number } | null;
  /** ¿Conviene hacerlo hoy? (toca hoy y aún no está hecho, o falta para la meta semanal) */
  dueToday: boolean;
  days: { date: string; state: DayState; value: number | null }[];
}

const MAX_HISTORY_DAYS = 3 * 366;

/** Estado visual de un día (para la tira de 14 días y el calendario del hábito). */
export function dayState(i: HabitStatsInput, day: string): DayState {
  if (day < i.startDate || day > i.today) return "off";
  const log = i.logs.get(day);
  if (log) return log.status === "DONE" ? "done" : log.status === "PARTIAL" ? "partial" : "skipped";
  if (i.frequency.type === "days" && !isScheduled(i.frequency, day)) return "off";
  return "empty";
}

export function habitStats(i: HabitStatsInput, stripDays = 14): HabitStats {
  const f = i.frequency;
  const start = diffDays(i.startDate, i.today) > MAX_HISTORY_DAYS ? addDays(i.today, -MAX_HISTORY_DAYS) : i.startDate;
  const days = Array.from({ length: stripDays }, (_, k) => addDays(i.today, k - stripDays + 1)).map((d) => ({
    date: d,
    state: dayState(i, d),
    value: i.logs.get(d)?.value ?? null,
  }));
  const isDone = (d: string) => i.logs.get(d)?.status === "DONE";
  const isSkipped = (d: string) => i.logs.get(d)?.status === "SKIPPED";

  if (f.type === "weekly") {
    const weekDone = (ws: string) => {
      let n = 0;
      for (let k = 0; k < 7; k++) if (isDone(addDays(ws, k))) n++;
      return n;
    };
    const curWeek = startOfWeek(i.today, i.weekStartsOn);
    const firstWeek = startOfWeek(start, i.weekStartsOn);
    const met = (ws: string) => weekDone(ws) >= f.times;
    // Racha en semanas: la semana actual sin cumplir aún no rompe nada; tampoco la semana de inicio
    let current = 0;
    for (let ws = curWeek; ws >= firstWeek; ws = addDays(ws, -7)) {
      if (met(ws)) current++;
      else if (ws === curWeek || ws === firstWeek) continue;
      else break;
    }
    let best = 0;
    let run = 0;
    for (let ws = firstWeek; ws <= curWeek; ws = addDays(ws, 7)) {
      if (met(ws)) best = Math.max(best, ++run);
      else if (ws !== curWeek && ws !== firstWeek) run = 0;
    }
    // Consistencia: las últimas 4 semanas completas (sin contar la de inicio si empezó a media semana)
    const weeks: string[] = [];
    for (let ws = addDays(curWeek, -7); weeks.length < 4 && ws >= firstWeek; ws = addDays(ws, -7)) {
      if (ws === firstWeek && start !== firstWeek) break;
      weeks.push(ws);
    }
    const consistency = weeks.length ? Math.round((weeks.reduce((a, ws) => a + Math.min(1, weekDone(ws) / f.times), 0) / weeks.length) * 100) : null;
    const done = weekDone(curWeek);
    return {
      streak: { current, best, unit: "weeks" },
      consistency,
      consistencyWindow: weeks.length ? `${weeks.length} ${weeks.length === 1 ? "semana" : "semanas"}` : "",
      weekProgress: { done, target: f.times },
      dueToday: done < f.times && !isDone(i.today) && i.today >= i.startDate,
      days,
    };
  }

  // Diarios y días fijos. Los días de descanso (SKIPPED) y los que no tocan no rompen la racha.
  let current = 0;
  for (let d = i.today; d >= start; d = addDays(d, -1)) {
    if (!isScheduled(f, d) && !isDone(d)) continue;
    if (isDone(d)) current++;
    else if (isSkipped(d) || d === i.today) continue;
    else break;
  }
  let best = 0;
  let run = 0;
  for (let d = start; d <= i.today; d = addDays(d, 1)) {
    if (isDone(d)) best = Math.max(best, ++run);
    else if (!isScheduled(f, d) || isSkipped(d) || d === i.today) continue;
    else run = 0;
  }
  const from = addDays(i.today, -29) > start ? addDays(i.today, -29) : start;
  let expected = 0;
  let done = 0;
  for (let d = from; d <= i.today; d = addDays(d, 1)) {
    if (!isScheduled(f, d) || isSkipped(d)) continue;
    if (d === i.today && !isDone(d)) continue; // hoy aún está pendiente
    expected++;
    if (isDone(d)) done++;
  }
  return {
    streak: { current, best, unit: "days" },
    consistency: expected ? Math.round((done / expected) * 100) : null,
    consistencyWindow: "30 días",
    weekProgress: null,
    dueToday: isScheduled(f, i.today) && !i.logs.has(i.today) && i.today >= i.startDate,
    days,
  };
}

// ───────────── Esquemas de entrada ─────────────

const IsoDayStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida (AAAA-MM-DD)");

const HabitBase = z.object({
  name: z.string().trim().min(1, "Escribe un nombre").max(60),
  description: z.string().trim().max(300).nullish(),
  areaId: z.uuid().nullish(),
  frequency: Frequency,
  targetType: z.enum(HABIT_TARGET_TYPES).default("BOOLEAN"),
  targetValue: z.number().positive("La meta debe ser mayor que cero").max(100_000).nullish(),
  unit: z.string().trim().max(16).nullish(),
});

export const HabitInput = HabitBase.extend({ startDate: IsoDayStr.optional() }).superRefine((h, ctx) => {
  if (h.targetType !== "BOOLEAN" && h.targetValue == null) {
    ctx.addIssue({ code: "custom", path: ["targetValue"], message: "Indica la meta del día" });
  }
});
export type HabitInput = z.infer<typeof HabitInput>;

export const HabitUpdate = HabitBase.partial().extend({
  archived: z.boolean().optional(),
  order: z.number().int().min(0).max(9999).optional(),
});
export type HabitUpdate = z.infer<typeof HabitUpdate>;

export const HabitLogInput = z.object({
  /** Para hábitos contables o de duración */
  value: z.number().min(0).max(100_000).nullish(),
  /** true = día de descanso */
  skipped: z.boolean().optional(),
  note: z.string().trim().max(300).nullish(),
});
export type HabitLogInput = z.infer<typeof HabitLogInput>;

export const RoutineInput = z.object({
  name: z.string().trim().min(1, "Escribe un nombre").max(60),
  description: z.string().trim().max(300).nullish(),
  areaId: z.uuid().nullish(),
  items: z
    .array(
      z.union([
        z.object({ habitId: z.uuid() }),
        z.object({ label: z.string().trim().min(1).max(80) }),
      ]),
    )
    .min(1, "Agrega al menos un paso")
    .max(20),
});
export type RoutineInput = z.infer<typeof RoutineInput>;

export const RoutineUpdate = RoutineInput.partial().extend({ archived: z.boolean().optional() });

export interface HabitTemplate extends Omit<HabitInput, "areaId" | "startDate"> {
  key: string;
  areaName: string;
}

export const HABIT_TEMPLATES: HabitTemplate[] = [
  { key: "read", name: "Leer 20 minutos", areaName: "Aprendizaje", frequency: { type: "daily" }, targetType: "DURATION", targetValue: 20 },
  { key: "meditate", name: "Meditar", areaName: "Mente", frequency: { type: "daily" }, targetType: "BOOLEAN" },
  { key: "exercise", name: "Hacer ejercicio", areaName: "Salud física", frequency: { type: "weekly", times: 3 }, targetType: "BOOLEAN" },
  { key: "water", name: "Beber agua", areaName: "Salud física", frequency: { type: "daily" }, targetType: "COUNT", targetValue: 8, unit: "vasos" },
  { key: "plan", name: "Planear el día", areaName: "Carrera", frequency: { type: "days", days: [1, 2, 3, 4, 5] }, targetType: "BOOLEAN" },
];
