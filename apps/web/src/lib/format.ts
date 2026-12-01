/** Formato de fechas y números en español (México). */

const fmt = (opts: Intl.DateTimeFormatOptions, tz?: string) => new Intl.DateTimeFormat("es-MX", { ...opts, timeZone: tz });

/** "AAAA-MM-DD" → Date a mediodía UTC (evita saltos de día al formatear) */
export const dayToDate = (day: string) => new Date(`${day}T12:00:00Z`);

export function fmtDay(day: string, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) {
  return fmt({ ...opts, timeZone: "UTC" }).format(dayToDate(day));
}

export function fmtLongDay(day: string) {
  const s = fmt({ weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(dayToDate(day));
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function fmtTime(iso: string, tz?: string) {
  return fmt({ hour: "2-digit", minute: "2-digit", hour12: false }, tz).format(new Date(iso));
}

export function fmtDateTime(iso: string, tz?: string) {
  return fmt({ day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }, tz).format(new Date(iso));
}

export function greeting(tz?: string) {
  const h = Number(fmt({ hour: "numeric", hour12: false }, tz).format(new Date()));
  if (h >= 5 && h < 12) return "Buenos días";
  if (h >= 12 && h < 20) return "Buenas tardes";
  return "Buenas noches";
}

/** Fecha relativa corta para listas: "Hoy 18:20", "Ayer 09:10", "29 nov 21:00" */
export function fmtRelative(iso: string, today: string, localDay: string, tz?: string) {
  const time = fmtTime(iso, tz);
  if (localDay === today) return `Hoy ${time}`;
  const y = new Date(`${today}T12:00:00Z`);
  y.setUTCDate(y.getUTCDate() - 1);
  if (localDay === y.toISOString().slice(0, 10)) return `Ayer ${time}`;
  return `${fmtDay(localDay)} ${time}`;
}

export const plural = (n: number, one: string, many: string) => `${n.toLocaleString("es-MX")} ${n === 1 ? one : many}`;
