/**
 * Fechas "locales": un día de hábito, de diario o de métrica se guarda como DATE (AAAA-MM-DD)
 * calculado con la zona horaria del usuario en el momento del registro. Viajar no reescribe el pasado.
 */

export const DEFAULT_TIMEZONE = "America/Mexico_City";

export function isValidTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Día local (AAAA-MM-DD) de un instante en una zona horaria IANA. */
export function localDate(at: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDay(s: string): boolean {
  if (!ISO_DAY.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** Suma días a un AAAA-MM-DD (aritmética de calendario, sin zonas horarias). */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Días entre dos AAAA-MM-DD (b − a). */
export function diffDays(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/** Día de la semana ISO: 1 = lunes … 7 = domingo. */
export function isoWeekday(day: string): number {
  const w = new Date(`${day}T00:00:00Z`).getUTCDay();
  return w === 0 ? 7 : w;
}

/**
 * Inicio de la semana que contiene `day`. `weekStartsOn`: 1 = lunes (por defecto), 0 = domingo.
 */
export function startOfWeek(day: string, weekStartsOn: 0 | 1 = 1): string {
  const start = weekStartsOn === 0 ? 7 : 1;
  const offset = (isoWeekday(day) - start + 7) % 7;
  return addDays(day, -offset);
}

export function startOfMonth(day: string): string {
  return `${day.slice(0, 7)}-01`;
}

export function addMonths(day: string, n: number): string {
  const d = new Date(`${startOfMonth(day)}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
}

export type Bucket = "day" | "week" | "month";

export function bucketStart(day: string, bucket: Bucket, weekStartsOn: 0 | 1 = 1): string {
  if (bucket === "day") return day;
  if (bucket === "week") return startOfWeek(day, weekStartsOn);
  return startOfMonth(day);
}

export function nextBucket(start: string, bucket: Bucket): string {
  if (bucket === "day") return addDays(start, 1);
  if (bucket === "week") return addDays(start, 7);
  return addMonths(start, 1);
}

/** Lista de inicios de periodo desde `from` hasta `to` (ambos incluidos). */
export function bucketRange(from: string, to: string, bucket: Bucket, weekStartsOn: 0 | 1 = 1): string[] {
  const out: string[] = [];
  let cur = bucketStart(from, bucket, weekStartsOn);
  const end = bucketStart(to, bucket, weekStartsOn);
  while (cur <= end) {
    out.push(cur);
    cur = nextBucket(cur, bucket);
  }
  return out;
}
