/**
 * Métricas manuales: definición, registros, resúmenes por periodo y series.
 * La agregación usa las mismas funciones que la interfaz (packages/shared/metrics.ts).
 */
import { db, fromDay, toDay, toNum, type Tx } from "../../core/db.js";
import type { AuthUser } from "../../core/http.js";
import { HttpError, notFound } from "../../core/http.js";
import {
  addDays,
  addMonths,
  aggregate,
  AGGREGATIONS_BY_TYPE,
  bucketRange,
  bucketStart,
  delta,
  formatMetricValue,
  localDate,
  normalizeValue,
  periodOf,
  XP_RULES,
  type Bucket,
  type EntryDTO,
  type EntryPoint,
  type MetricDTO,
  type MetricEntryInput,
  type MetricInput,
  type MetricSummaryDTO,
  type MetricUpdate,
  type SeriesPoint,
} from "../../shared.js";
import { recordActivity, removeActivity } from "../activity/service.js";
import { removeTaggings, setTags, tagsFor } from "../tags/routes.js";
import type { MetricDefinition, MetricEntry } from "../../generated/prisma/client.js";

const SPARK_PERIODS = 8;

// ───────────── Conversión a DTO ─────────────

export function toMetricDTO(m: MetricDefinition, tags: string[] = []): MetricDTO {
  return {
    id: m.id,
    name: m.name,
    slug: m.slug,
    description: m.description,
    areaId: m.areaId,
    valueType: m.valueType,
    unit: m.unit,
    scaleMin: m.scaleMin,
    scaleMax: m.scaleMax,
    scaleLabels: (m.scaleLabels as Record<string, string> | null) ?? null,
    aggregation: m.aggregation,
    frequency: m.frequency,
    direction: m.direction,
    periodTarget: toNum(m.periodTarget),
    archived: !!m.archivedAt,
    tags,
    createdAt: m.createdAt.toISOString(),
  };
}

function entryValue(m: Pick<MetricDefinition, "valueType">, e: Pick<MetricEntry, "valueNum" | "valueText">): number | boolean | string {
  if (m.valueType === "TEXT") return e.valueText ?? "";
  if (m.valueType === "BOOLEAN") return toNum(e.valueNum) === 1;
  return toNum(e.valueNum) ?? 0;
}

export function toEntryDTO(m: Pick<MetricDefinition, "valueType">, e: MetricEntry): EntryDTO {
  return {
    id: e.id,
    metricId: e.definitionId,
    value: entryValue(m, e),
    recordedAt: e.recordedAt.toISOString(),
    localDate: toDay(e.localDate),
    note: e.note,
    createdAt: e.createdAt.toISOString(),
  };
}

const toPoint = (e: MetricEntry): EntryPoint => ({ recordedAt: e.recordedAt.toISOString(), num: toNum(e.valueNum), text: e.valueText });

/** Texto corto para la línea de tiempo: "Horas de sueño: 7,5 h" */
function entrySummary(m: MetricDefinition, value: number | null, text: string | null) {
  if (m.valueType === "TEXT") return `${m.name}: “${(text ?? "").slice(0, 60)}${(text ?? "").length > 60 ? "…" : ""}”`;
  if (m.valueType === "BOOLEAN") return `${m.name}: ${value === 1 ? "sí" : "no"}`;
  const labels = m.scaleLabels as Record<string, string> | null;
  const label = m.valueType === "SCALE" && value !== null ? labels?.[String(value)] : undefined;
  const shown = formatMetricValue({ valueType: m.valueType, unit: m.unit }, value);
  return `${m.name}: ${shown}${label ? ` (${label})` : ""}`;
}

// ───────────── Definiciones ─────────────

function slugify(name: string) {
  const base = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return base || "metrica";
}

async function uniqueSlug(tx: Tx, userId: string, name: string, exceptId?: string) {
  const base = slugify(name);
  const taken = new Set(
    (await tx.metricDefinition.findMany({ where: { userId, slug: { startsWith: base }, NOT: exceptId ? { id: exceptId } : undefined }, select: { slug: true } })).map((r) => r.slug),
  );
  if (!taken.has(base)) return base;
  for (let i = 2; ; i++) if (!taken.has(`${base}-${i}`)) return `${base}-${i}`;
}

async function assertArea(userId: string, areaId: string | null | undefined) {
  if (!areaId) return;
  const area = await db.area.findFirst({ where: { id: areaId, userId } });
  if (!area) throw new HttpError(400, "El área no existe");
}

export async function getMetric(userId: string, id: string) {
  const m = await db.metricDefinition.findFirst({ where: { id, userId } });
  if (!m) throw notFound("Métrica");
  return m;
}

export async function createMetric(user: AuthUser, input: MetricInput) {
  await assertArea(user.id, input.areaId);
  return db.$transaction(async (tx) => {
    const m = await tx.metricDefinition.create({
      data: {
        userId: user.id,
        areaId: input.areaId ?? null,
        name: input.name,
        slug: await uniqueSlug(tx, user.id, input.name),
        description: input.description,
        valueType: input.valueType,
        unit: input.valueType === "NUMBER" ? (input.unit ?? null) : null,
        scaleMin: input.valueType === "SCALE" ? (input.scaleMin ?? 1) : null,
        scaleMax: input.valueType === "SCALE" ? (input.scaleMax ?? 5) : null,
        scaleLabels: input.valueType === "SCALE" && input.scaleLabels ? input.scaleLabels : undefined,
        aggregation: input.aggregation,
        frequency: input.frequency,
        direction: input.direction,
        periodTarget: input.periodTarget ?? null,
      },
    });
    if (input.tags?.length) await setTags(tx, user.id, "METRIC", m.id, input.tags);
    return m;
  });
}

export async function updateMetric(user: AuthUser, id: string, input: MetricUpdate) {
  const m = await getMetric(user.id, id);
  await assertArea(user.id, input.areaId);
  const aggregation = input.aggregation ?? m.aggregation;
  if (!AGGREGATIONS_BY_TYPE[m.valueType].includes(aggregation)) throw new HttpError(400, "Esa agregación no aplica a este tipo de valor");
  const frequency = input.frequency ?? m.frequency;
  const target = input.periodTarget === undefined ? toNum(m.periodTarget) : input.periodTarget;
  if (target != null && (frequency === "ADHOC" || m.valueType === "TEXT")) throw new HttpError(400, "Esta métrica no puede tener meta con esa frecuencia o tipo");

  let scaleMin = m.scaleMin;
  let scaleMax = m.scaleMax;
  if (m.valueType === "SCALE" && (input.scaleMin != null || input.scaleMax != null)) {
    scaleMin = input.scaleMin ?? m.scaleMin ?? 1;
    scaleMax = input.scaleMax ?? m.scaleMax ?? 5;
    if (scaleMax <= scaleMin) throw new HttpError(400, "El máximo debe ser mayor que el mínimo");
    const outside = await db.metricEntry.count({
      where: { definitionId: id, OR: [{ valueNum: { lt: scaleMin } }, { valueNum: { gt: scaleMax } }] },
    });
    if (outside) throw new HttpError(409, `Hay ${outside} registros fuera de la nueva escala`);
  }

  return db.$transaction(async (tx) => {
    const updated = await tx.metricDefinition.update({
      where: { id },
      data: {
        name: input.name,
        slug: input.name && input.name !== m.name ? await uniqueSlug(tx, user.id, input.name, id) : undefined,
        description: input.description,
        areaId: input.areaId === undefined ? undefined : input.areaId,
        unit: m.valueType === "NUMBER" ? input.unit : undefined,
        scaleMin,
        scaleMax,
        scaleLabels: m.valueType === "SCALE" && input.scaleLabels !== undefined ? (input.scaleLabels ?? undefined) : undefined,
        aggregation,
        frequency,
        direction: input.direction,
        periodTarget: target,
        archivedAt: input.archived === undefined ? undefined : input.archived ? (m.archivedAt ?? new Date()) : null,
      },
    });
    if (input.tags) await setTags(tx, user.id, "METRIC", id, input.tags);
    // El área de la métrica define a qué atributo suma la XP de sus registros
    if (input.areaId !== undefined && input.areaId !== m.areaId) {
      const entryIds = (await tx.metricEntry.findMany({ where: { definitionId: id }, select: { id: true } })).map((e) => e.id);
      if (entryIds.length) {
        await tx.activityEvent.updateMany({ where: { entityType: "METRIC_ENTRY", entityId: { in: entryIds } }, data: { areaId: input.areaId } });
      }
    }
    return updated;
  });
}

export async function deleteMetric(userId: string, id: string) {
  await getMetric(userId, id);
  await db.$transaction(async (tx) => {
    const entryIds = (await tx.metricEntry.findMany({ where: { definitionId: id }, select: { id: true } })).map((e) => e.id);
    await removeActivity(tx, "METRIC_ENTRY", entryIds);
    await removeTaggings(tx, "METRIC", [id]);
    await tx.metricDefinition.delete({ where: { id } }); // los registros se borran en cascada
  });
}

// ───────────── Registros ─────────────

/** ¿Ya hay un registro de esta métrica que haya dado XP ese día? */
async function xpAlreadyGiven(tx: Tx, userId: string, metricId: string, day: string, exceptEntryId?: string) {
  const found = await tx.activityEvent.findFirst({
    where: {
      userId,
      type: "metric.recorded",
      localDate: fromDay(day),
      xp: { gt: 0 },
      meta: { path: ["metricId"], equals: metricId },
      NOT: exceptEntryId ? { entityId: exceptEntryId } : undefined,
    },
    select: { id: true },
  });
  return !!found;
}

export async function addEntry(user: AuthUser, metricId: string, input: MetricEntryInput) {
  const m = await getMetric(user.id, metricId);
  if (m.archivedAt) throw new HttpError(409, "La métrica está archivada");
  let value: { num: number | null; text: string | null };
  try {
    value = normalizeValue(m, input.value);
  } catch (e) {
    throw new HttpError(400, (e as Error).message);
  }
  const recordedAt = input.recordedAt ? new Date(input.recordedAt) : new Date();
  if (recordedAt.getTime() > Date.now() + 5 * 60_000) throw new HttpError(400, "No puedes registrar valores en el futuro");
  if (recordedAt.getFullYear() < 2000) throw new HttpError(400, "Fecha fuera de rango");
  const day = localDate(recordedAt, user.timezone);

  return db.$transaction(async (tx) => {
    const entry = await tx.metricEntry.create({
      data: {
        userId: user.id,
        definitionId: m.id,
        valueNum: value.num,
        valueText: value.text,
        recordedAt,
        localDate: fromDay(day),
        note: input.note ?? null,
      },
    });
    const xp = (await xpAlreadyGiven(tx, user.id, m.id, day)) ? 0 : XP_RULES["metric.recorded"];
    await recordActivity(tx, {
      userId: user.id,
      type: "metric.recorded",
      entityType: "METRIC_ENTRY",
      entityId: entry.id,
      areaId: m.areaId,
      occurredAt: recordedAt,
      localDate: day,
      xp,
      summary: entrySummary(m, value.num, value.text),
      meta: { metricId: m.id },
    });
    return { entry: toEntryDTO(m, entry), xp };
  });
}

async function getEntry(userId: string, id: string) {
  const e = await db.metricEntry.findFirst({ where: { id, userId }, include: { definition: true } });
  if (!e) throw notFound("Registro");
  return e;
}

export async function updateEntry(user: AuthUser, id: string, input: { value?: MetricEntryInput["value"]; note?: string | null }) {
  const e = await getEntry(user.id, id);
  const m = e.definition;
  let value = { num: toNum(e.valueNum), text: e.valueText };
  if (input.value !== undefined) {
    try {
      value = normalizeValue(m, input.value);
    } catch (err) {
      throw new HttpError(400, (err as Error).message);
    }
  }
  return db.$transaction(async (tx) => {
    const updated = await tx.metricEntry.update({
      where: { id },
      data: { valueNum: value.num, valueText: value.text, note: input.note === undefined ? undefined : input.note },
    });
    await tx.activityEvent.updateMany({
      where: { entityType: "METRIC_ENTRY", entityId: id, type: "metric.recorded" },
      data: { summary: entrySummary(m, value.num, value.text) },
    });
    return toEntryDTO(m, updated);
  });
}

/**
 * Borra un registro y su evento. Si ese registro era el que dio la XP del día, la XP pasa al
 * siguiente registro de la misma métrica y día: "el primer registro del día suma" sigue siendo cierto.
 */
export async function deleteEntry(userId: string, id: string) {
  const e = await getEntry(userId, id);
  await db.$transaction(async (tx) => {
    const ev = await tx.activityEvent.findFirst({ where: { entityType: "METRIC_ENTRY", entityId: id, type: "metric.recorded" } });
    await removeActivity(tx, "METRIC_ENTRY", [id]);
    await tx.metricEntry.delete({ where: { id } });
    if (ev && ev.xp > 0) {
      const next = await tx.metricEntry.findFirst({
        where: { definitionId: e.definitionId, localDate: e.localDate },
        orderBy: { recordedAt: "asc" },
      });
      if (next) {
        await tx.activityEvent.updateMany({ where: { entityType: "METRIC_ENTRY", entityId: next.id, type: "metric.recorded" }, data: { xp: ev.xp } });
      }
    }
  });
}

export async function listEntries(userId: string, metricId: string, before: Date | null, limit: number) {
  const m = await getMetric(userId, metricId);
  const rows = await db.metricEntry.findMany({
    where: { definitionId: metricId, recordedAt: before ? { lt: before } : undefined },
    orderBy: [{ recordedAt: "desc" }, { id: "desc" }],
    take: limit + 1,
  });
  const page = rows.slice(0, limit);
  return {
    entries: page.map((e) => toEntryDTO(m, e)),
    nextBefore: rows.length > limit ? page[page.length - 1].recordedAt.toISOString() : null,
  };
}

// ───────────── Resúmenes y series ─────────────

function periodsBack(today: string, bucket: Bucket, n: number, weekStartsOn: 0 | 1) {
  const cur = bucketStart(today, bucket, weekStartsOn);
  if (bucket === "day") return addDays(cur, -(n - 1));
  if (bucket === "week") return addDays(cur, -7 * (n - 1));
  return addMonths(cur, -(n - 1));
}

export async function summarize(user: AuthUser, metrics: MetricDefinition[], today = localDate(new Date(), user.timezone)): Promise<MetricSummaryDTO[]> {
  if (metrics.length === 0) return [];
  const ids = metrics.map((m) => m.id);
  const starts = new Map(metrics.map((m) => [m.id, periodsBack(today, periodOf(m.frequency), SPARK_PERIODS, user.weekStartsOn)]));
  const minStart = [...starts.values()].sort()[0];

  const [entries, last, tags] = await Promise.all([
    db.metricEntry.findMany({ where: { definitionId: { in: ids }, localDate: { gte: fromDay(minStart), lte: fromDay(today) } } }),
    db.metricEntry.findMany({ where: { definitionId: { in: ids } }, orderBy: [{ definitionId: "asc" }, { recordedAt: "desc" }], distinct: ["definitionId"] }),
    tagsFor("METRIC", ids),
  ]);
  const byMetric = new Map<string, MetricEntry[]>();
  for (const e of entries) byMetric.set(e.definitionId, [...(byMetric.get(e.definitionId) ?? []), e]);
  const lastBy = new Map(last.map((e) => [e.definitionId, e]));

  return metrics.map((m) => {
    const bucket = periodOf(m.frequency);
    const periods = bucketRange(starts.get(m.id)!, today, bucket, user.weekStartsOn);
    const groups = new Map<string, EntryPoint[]>(periods.map((p) => [p, []]));
    const mine = byMetric.get(m.id) ?? [];
    for (const e of mine) groups.get(bucketStart(toDay(e.localDate), bucket, user.weekStartsOn))?.push(toPoint(e));
    const spark = periods.map((p) => aggregate(groups.get(p)!, m.aggregation));
    const current = spark[spark.length - 1] ?? null;
    const previous = spark[spark.length - 2] ?? null;
    const lastEntry = lastBy.get(m.id);
    return {
      ...toMetricDTO(m, tags.get(m.id) ?? []),
      period: bucket,
      periodStart: periods[periods.length - 1],
      current,
      previous,
      delta: delta(current, previous),
      spark,
      lastEntry: lastEntry ? toEntryDTO(m, lastEntry) : null,
      entriesToday: mine.filter((e) => toDay(e.localDate) === today).length,
    };
  });
}

export async function series(user: AuthUser, metricId: string, bucket: Bucket, from?: string, to?: string): Promise<SeriesPoint[]> {
  const m = await getMetric(user.id, metricId);
  const end = to ?? localDate(new Date(), user.timezone);
  const start = from ?? (bucket === "day" ? addDays(end, -89) : bucket === "week" ? addDays(end, -7 * 25) : addMonths(end, -11));
  if (start > end) throw new HttpError(400, "El rango de fechas está invertido");
  const periods = bucketRange(start, end, bucket, user.weekStartsOn);
  if (periods.length > 800) throw new HttpError(400, "Rango demasiado largo para ese nivel de detalle");
  const rows = await db.metricEntry.findMany({ where: { definitionId: m.id, localDate: { gte: fromDay(periods[0]), lte: fromDay(end) } } });
  const groups = new Map<string, EntryPoint[]>(periods.map((p) => [p, []]));
  for (const e of rows) groups.get(bucketStart(toDay(e.localDate), bucket, user.weekStartsOn))?.push(toPoint(e));
  return periods.map((p) => ({ period: p, value: aggregate(groups.get(p)!, m.aggregation), count: groups.get(p)!.length }));
}
