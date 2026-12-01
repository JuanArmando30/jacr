/**
 * Hábitos y rutinas. Un registro (habit_log) por hábito y día local. El evento "habit.completed"
 * existe solo mientras el registro está cumplido (DONE): así la XP sube o baja con el estado real.
 */
import { db, fromDay, toDay, toNum, type Tx } from "../../core/db.js";
import { HttpError, notFound, type AuthUser } from "../../core/http.js";
import type { Habit, HabitLog, Routine, RoutineItem } from "../../generated/prisma/client.js";
import {
  addDays,
  Frequency,
  habitStats,
  localDate,
  logStatus,
  XP_RULES,
  type HabitDTO,
  type HabitInput,
  type HabitLogDTO,
  type HabitLogInput,
  type HabitLogStatus,
  type HabitSummaryDTO,
  type HabitUpdate,
  type RoutineDTO,
  type RoutineInput,
} from "../../shared.js";
import { recordActivity, removeActivity } from "../activity/service.js";

// ───────────── DTOs ─────────────

export function toHabitDTO(h: Habit): HabitDTO {
  return {
    id: h.id,
    name: h.name,
    description: h.description,
    areaId: h.areaId,
    frequency: Frequency.parse(h.frequency),
    targetType: h.targetType,
    targetValue: toNum(h.targetValue),
    unit: h.unit,
    startDate: toDay(h.startDate),
    order: h.order,
    archived: !!h.archivedAt,
    createdAt: h.createdAt.toISOString(),
  };
}

export function toLogDTO(l: HabitLog): HabitLogDTO {
  return { date: toDay(l.date), status: l.status, value: toNum(l.value), note: l.note, source: l.source, routineRunId: l.routineRunId };
}

export function toRoutineDTO(r: Routine & { items: RoutineItem[] }, doneToday: boolean): RoutineDTO {
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    areaId: r.areaId,
    order: r.order,
    archived: !!r.archivedAt,
    items: r.items
      .slice()
      .sort((a, b) => a.order - b.order)
      .map((i) => ({ id: i.id, order: i.order, habitId: i.habitId, label: i.label })),
    doneToday,
  };
}

const today = (u: AuthUser) => localDate(new Date(), u.timezone);

/** Resúmenes con racha, consistencia y tira de 14 días (calculados desde los registros, sin copias). */
export async function summarizeHabits(user: AuthUser, habits: Habit[], day = today(user)): Promise<HabitSummaryDTO[]> {
  if (habits.length === 0) return [];
  const logs = await db.habitLog.findMany({
    where: { habitId: { in: habits.map((h) => h.id) }, date: { gte: fromDay(addDays(day, -3 * 366)) } },
    select: { habitId: true, date: true, status: true, value: true },
  });
  const byHabit = new Map<string, Map<string, { status: HabitLogStatus; value: number | null }>>();
  for (const l of logs) {
    const m = byHabit.get(l.habitId) ?? new Map();
    m.set(toDay(l.date), { status: l.status, value: toNum(l.value) });
    byHabit.set(l.habitId, m);
  }
  return habits.map((h) => {
    const dto = toHabitDTO(h);
    const mine = byHabit.get(h.id) ?? new Map();
    const { days, ...stats } = habitStats({ frequency: dto.frequency, startDate: dto.startDate, logs: mine, today: day, weekStartsOn: user.weekStartsOn });
    const t = mine.get(day);
    return { ...dto, ...stats, today: { status: t?.status ?? null, value: t?.value ?? null }, last14: days };
  });
}

// ───────────── Hábitos ─────────────

async function assertArea(userId: string, areaId: string | null | undefined) {
  if (!areaId) return;
  if (!(await db.area.findFirst({ where: { id: areaId, userId } }))) throw new HttpError(400, "El área no existe");
}

export async function getHabit(userId: string, id: string) {
  const h = await db.habit.findFirst({ where: { id, userId } });
  if (!h) throw notFound("Hábito");
  return h;
}

function normalizeTarget(targetType: Habit["targetType"], targetValue: number | null | undefined, unit: string | null | undefined) {
  if (targetType === "BOOLEAN") return { targetValue: null, unit: null };
  return { targetValue: targetValue ?? 1, unit: targetType === "COUNT" ? (unit ?? null) : null };
}

export async function createHabit(user: AuthUser, input: HabitInput) {
  await assertArea(user.id, input.areaId);
  const now = today(user);
  const start = input.startDate ?? now;
  if (start > now) throw new HttpError(400, "La fecha de inicio no puede ser futura");
  if (start < addDays(now, -366)) throw new HttpError(400, "La fecha de inicio puede ser como máximo de hace un año");
  const order = await db.habit.count({ where: { userId: user.id } });
  return db.habit.create({
    data: {
      userId: user.id,
      areaId: input.areaId ?? null,
      name: input.name,
      description: input.description ?? null,
      frequency: input.frequency,
      targetType: input.targetType,
      ...normalizeTarget(input.targetType, input.targetValue, input.unit),
      startDate: fromDay(start),
      order,
    },
  });
}

function habitSummaryText(h: Habit, status: HabitLogStatus, value: number | null) {
  if (h.targetType === "BOOLEAN" || value === null) return `Completaste «${h.name}»`;
  const target = toNum(h.targetValue) ?? 1;
  const unit = h.targetType === "DURATION" ? "min" : (h.unit ?? "");
  return `«${h.name}»: ${value.toLocaleString("es-MX")} de ${target.toLocaleString("es-MX")}${unit ? ` ${unit}` : ""}${status === "DONE" ? "" : " (parcial)"}`;
}

/** Mantiene el evento de XP alineado con el estado del registro. */
async function syncLogEvent(tx: Tx, h: Habit, log: HabitLog) {
  if (log.status !== "DONE") {
    await removeActivity(tx, "HABIT_LOG", [log.id]);
    return 0;
  }
  const existing = await tx.activityEvent.findFirst({ where: { entityType: "HABIT_LOG", entityId: log.id, type: "habit.completed" } });
  await recordActivity(tx, {
    userId: h.userId,
    type: "habit.completed",
    entityType: "HABIT_LOG",
    entityId: log.id,
    areaId: h.areaId,
    occurredAt: existing?.occurredAt ?? new Date(),
    localDate: toDay(log.date),
    xp: XP_RULES["habit.completed"],
    summary: habitSummaryText(h, log.status, toNum(log.value)),
    meta: { habitId: h.id },
  });
  return existing ? 0 : XP_RULES["habit.completed"];
}

export async function updateHabit(user: AuthUser, id: string, input: HabitUpdate) {
  const h = await getHabit(user.id, id);
  await assertArea(user.id, input.areaId);
  const targetType = input.targetType ?? h.targetType;
  const target = normalizeTarget(
    targetType,
    input.targetValue === undefined ? toNum(h.targetValue) : input.targetValue,
    input.unit === undefined ? h.unit : input.unit,
  );
  if (targetType !== "BOOLEAN" && target.targetValue == null) throw new HttpError(400, "Indica la meta del día");
  return db.$transaction(async (tx) => {
    const updated = await tx.habit.update({
      where: { id },
      data: {
        name: input.name,
        description: input.description,
        areaId: input.areaId === undefined ? undefined : input.areaId,
        frequency: input.frequency,
        targetType,
        ...target,
        order: input.order,
        archivedAt: input.archived === undefined ? undefined : input.archived ? (h.archivedAt ?? new Date()) : null,
      },
    });
    // Si cambió la meta, cada registro se reevalúa (y su XP con él)
    const targetChanged = targetType !== h.targetType || target.targetValue !== toNum(h.targetValue);
    if (targetChanged || input.name !== undefined || input.areaId !== undefined) {
      const logs = await tx.habitLog.findMany({ where: { habitId: id } });
      for (const l of logs) {
        const status = l.status === "SKIPPED" ? "SKIPPED" : logStatus({ targetType, targetValue: target.targetValue }, toNum(l.value), false);
        const value = targetType === "BOOLEAN" ? null : (toNum(l.value) ?? target.targetValue);
        const saved = status !== l.status || toNum(l.value) !== value ? await tx.habitLog.update({ where: { id: l.id }, data: { status, value } }) : l;
        await syncLogEvent(tx, updated, saved);
      }
    }
    return updated;
  });
}

export async function deleteHabit(userId: string, id: string) {
  await getHabit(userId, id);
  await db.$transaction(async (tx) => {
    const logIds = (await tx.habitLog.findMany({ where: { habitId: id }, select: { id: true } })).map((l) => l.id);
    await removeActivity(tx, "HABIT_LOG", logIds);
    await tx.habit.delete({ where: { id } }); // registros y pasos de rutina en cascada
  });
}

// ───────────── Registros ─────────────

function assertDay(user: AuthUser, h: Habit, day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(`${day}T00:00:00Z`))) throw notFound("Día");
  if (day > today(user)) throw new HttpError(400, "No puedes registrar días futuros");
  if (day < toDay(h.startDate)) throw new HttpError(400, "Ese día es anterior al inicio del hábito");
}

/** Marca (o actualiza) el hábito en un día. Devuelve el registro y la XP ganada con este cambio. */
export async function setLog(user: AuthUser, habitId: string, day: string, input: HabitLogInput) {
  const h = await getHabit(user.id, habitId);
  if (h.archivedAt) throw new HttpError(409, "El hábito está archivado");
  assertDay(user, h, day);
  const skipped = !!input.skipped;
  const target = toNum(h.targetValue);
  if (!skipped && h.targetType !== "BOOLEAN" && input.value == null) throw new HttpError(400, "Indica cuánto hiciste");
  const value = skipped || h.targetType === "BOOLEAN" ? null : input.value!;
  const status = logStatus({ targetType: h.targetType, targetValue: target }, value, skipped);
  return db.$transaction(async (tx) => {
    const log = await tx.habitLog.upsert({
      where: { habitId_date: { habitId, date: fromDay(day) } },
      create: { userId: user.id, habitId, date: fromDay(day), value, status, note: input.note ?? null },
      update: { value, status, note: input.note === undefined ? undefined : input.note, source: "MANUAL", routineRunId: null },
    });
    const xp = await syncLogEvent(tx, h, log);
    return { log: toLogDTO(log), xp };
  });
}

export async function clearLog(user: AuthUser, habitId: string, day: string) {
  const h = await getHabit(user.id, habitId);
  assertDay(user, h, day);
  await db.$transaction(async (tx) => {
    const log = await tx.habitLog.findUnique({ where: { habitId_date: { habitId, date: fromDay(day) } } });
    if (!log) return;
    await removeActivity(tx, "HABIT_LOG", [log.id]);
    await tx.habitLog.delete({ where: { id: log.id } });
  });
}

export async function listLogs(userId: string, habitId: string, before: string | null, limit: number) {
  await getHabit(userId, habitId);
  const rows = await db.habitLog.findMany({
    where: { habitId, date: before ? { lt: fromDay(before) } : undefined },
    orderBy: { date: "desc" },
    take: limit + 1,
  });
  const page = rows.slice(0, limit);
  return { logs: page.map(toLogDTO), nextBefore: rows.length > limit ? toDay(page[page.length - 1].date) : null };
}

// ───────────── Rutinas ─────────────

export async function getRoutine(userId: string, id: string) {
  const r = await db.routine.findFirst({ where: { id, userId }, include: { items: true } });
  if (!r) throw notFound("Rutina");
  return r;
}

async function assertHabits(userId: string, items: RoutineInput["items"]) {
  const ids = items.flatMap((i) => ("habitId" in i ? [i.habitId] : []));
  if (new Set(ids).size !== ids.length) throw new HttpError(400, "Un hábito aparece dos veces en la rutina");
  if (ids.length && (await db.habit.count({ where: { id: { in: ids }, userId } })) !== ids.length) throw new HttpError(400, "Algún hábito no existe");
}

const itemData = (items: RoutineInput["items"]) =>
  items.map((i, order) => ("habitId" in i ? { order, habitId: i.habitId, label: null } : { order, habitId: null, label: i.label }));

export async function createRoutine(user: AuthUser, input: RoutineInput) {
  await assertArea(user.id, input.areaId);
  await assertHabits(user.id, input.items);
  const order = await db.routine.count({ where: { userId: user.id } });
  return db.routine.create({
    data: {
      userId: user.id,
      name: input.name,
      description: input.description ?? null,
      areaId: input.areaId ?? null,
      order,
      items: { create: itemData(input.items) },
    },
    include: { items: true },
  });
}

export async function updateRoutine(user: AuthUser, id: string, input: Partial<RoutineInput> & { archived?: boolean }) {
  const r = await getRoutine(user.id, id);
  await assertArea(user.id, input.areaId);
  if (input.items) await assertHabits(user.id, input.items);
  return db.$transaction(async (tx) => {
    if (input.items) {
      await tx.routineItem.deleteMany({ where: { routineId: id } });
      await tx.routineItem.createMany({ data: itemData(input.items).map((i) => ({ ...i, routineId: id })) });
    }
    return tx.routine.update({
      where: { id },
      data: {
        name: input.name,
        description: input.description,
        areaId: input.areaId === undefined ? undefined : input.areaId,
        archivedAt: input.archived === undefined ? undefined : input.archived ? (r.archivedAt ?? new Date()) : null,
      },
      include: { items: true },
    });
  });
}

export async function deleteRoutine(userId: string, id: string) {
  await getRoutine(userId, id);
  await db.$transaction(async (tx) => {
    const runIds = (await tx.routineRun.findMany({ where: { routineId: id }, select: { id: true } })).map((r) => r.id);
    await removeActivity(tx, "ROUTINE_RUN", runIds);
    // Los registros de hábitos que creó la rutina se conservan: los hábitos sí se hicieron
    await tx.routine.delete({ where: { id } });
  });
}

/**
 * Completa la rutina en un día: marca como hechos los hábitos de la rutina que aún no tienen
 * registro ese día (los que ya registraste quedan como están) y suma el bono de rutina.
 */
export async function completeRoutine(user: AuthUser, id: string, day = today(user)) {
  const r = await getRoutine(user.id, id);
  if (r.archivedAt) throw new HttpError(409, "La rutina está archivada");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(`${day}T00:00:00Z`))) throw new HttpError(400, "Fecha inválida");
  if (day > today(user)) throw new HttpError(400, "No puedes completar días futuros");
  if (day < addDays(today(user), -7)) throw new HttpError(400, "Solo puedes completar rutinas de la última semana");
  const habitIds = r.items.flatMap((i) => (i.habitId ? [i.habitId] : []));
  const habits = await db.habit.findMany({ where: { id: { in: habitIds }, userId: user.id, archivedAt: null } });

  return db.$transaction(async (tx) => {
    const existing = await tx.routineRun.findUnique({ where: { routineId_date: { routineId: id, date: fromDay(day) } } });
    if (existing) throw new HttpError(409, "Ya completaste esta rutina ese día");
    const run = await tx.routineRun.create({ data: { userId: user.id, routineId: id, date: fromDay(day) } });
    let xp = 0;
    const marked: string[] = [];
    for (const h of habits) {
      if (day < toDay(h.startDate)) continue;
      const has = await tx.habitLog.findUnique({ where: { habitId_date: { habitId: h.id, date: fromDay(day) } } });
      if (has) continue;
      const value = h.targetType === "BOOLEAN" ? null : toNum(h.targetValue);
      const log = await tx.habitLog.create({
        data: { userId: user.id, habitId: h.id, date: fromDay(day), value, status: "DONE", source: "ROUTINE", routineRunId: run.id },
      });
      xp += await syncLogEvent(tx, h, log);
      marked.push(h.id);
    }
    await recordActivity(tx, {
      userId: user.id,
      type: "routine.completed",
      entityType: "ROUTINE_RUN",
      entityId: run.id,
      areaId: r.areaId,
      occurredAt: new Date(),
      localDate: day,
      xp: XP_RULES["routine.completed"],
      summary: `Rutina «${r.name}» completada`,
      meta: { routineId: r.id },
    });
    xp += XP_RULES["routine.completed"];
    return { date: day, markedHabits: marked, xp };
  });
}

/** Deshace la rutina de un día: borra los registros que ella creó y su bono. */
export async function undoRoutine(user: AuthUser, id: string, day: string) {
  await getRoutine(user.id, id);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(`${day}T00:00:00Z`))) throw notFound("Día");
  await db.$transaction(async (tx) => {
    const run = await tx.routineRun.findUnique({ where: { routineId_date: { routineId: id, date: fromDay(day) } } });
    if (!run) throw notFound("Ejecución de la rutina");
    const logIds = (await tx.habitLog.findMany({ where: { routineRunId: run.id }, select: { id: true } })).map((l) => l.id);
    await removeActivity(tx, "HABIT_LOG", logIds);
    await tx.habitLog.deleteMany({ where: { id: { in: logIds } } });
    await removeActivity(tx, "ROUTINE_RUN", [run.id]);
    await tx.routineRun.delete({ where: { id: run.id } });
  });
}

export async function listRoutines(user: AuthUser, includeArchived = false, day = today(user)) {
  const rows = await db.routine.findMany({
    where: { userId: user.id, archivedAt: includeArchived ? undefined : null },
    include: { items: true, runs: { where: { date: fromDay(day) }, select: { id: true } } },
    orderBy: [{ order: "asc" }, { createdAt: "asc" }],
  });
  return rows.map((r) => toRoutineDTO(r, r.runs.length > 0));
}
