import { Router } from "express";
import { z } from "zod";
import { db } from "../../core/db.js";
import { authed, idParam } from "../../core/http.js";
import { addDays, dayState, Frequency, HabitInput, HabitLogInput, HabitUpdate, localDate, RoutineInput, RoutineUpdate } from "../../shared.js";
import { totalXp } from "../activity/service.js";
import {
  clearLog,
  completeRoutine,
  createHabit,
  createRoutine,
  deleteHabit,
  deleteRoutine,
  getHabit,
  getRoutine,
  listLogs,
  listRoutines,
  setLog,
  summarizeHabits,
  toRoutineDTO,
  undoRoutine,
  updateHabit,
  updateRoutine,
} from "./service.js";

const dayParam = (v: unknown) => String(v ?? "");

export const habitsRouter = Router();

habitsRouter.get(
  "/",
  authed(async (req) => {
    const archived = req.query.archived === "true";
    const rows = await db.habit.findMany({
      where: { userId: req.user.id, archivedAt: archived ? undefined : null },
      orderBy: [{ order: "asc" }, { createdAt: "asc" }],
    });
    return { habits: await summarizeHabits(req.user, rows) };
  }),
);

habitsRouter.post(
  "/",
  authed(async (req, res) => {
    const h = await createHabit(req.user, HabitInput.parse(req.body));
    const [summary] = await summarizeHabits(req.user, [h]);
    res.status(201);
    return { habit: summary };
  }),
);

habitsRouter.get(
  "/:id",
  authed(async (req) => {
    const h = await getHabit(req.user.id, idParam(req, "id", "Hábito"));
    const [summary] = await summarizeHabits(req.user, [h]);
    // Calendario de las últimas 26 semanas (para la vista de detalle)
    const today = localDate(new Date(), req.user.timezone);
    const from = addDays(today, -181);
    const logs = await db.habitLog.findMany({ where: { habitId: h.id, date: { gte: new Date(`${from}T00:00:00Z`) } } });
    const map = new Map(logs.map((l) => [l.date.toISOString().slice(0, 10), { status: l.status, value: l.value === null ? null : Number(l.value) }]));
    const input = { frequency: Frequency.parse(h.frequency), startDate: summary.startDate, logs: map, today, weekStartsOn: req.user.weekStartsOn };
    const calendar = Array.from({ length: 182 }, (_, k) => addDays(from, k)).map((d) => ({ date: d, state: dayState(input, d), value: map.get(d)?.value ?? null }));
    return { habit: summary, calendar };
  }),
);

habitsRouter.patch(
  "/:id",
  authed(async (req) => {
    const h = await updateHabit(req.user, idParam(req, "id", "Hábito"), HabitUpdate.parse(req.body));
    const [summary] = await summarizeHabits(req.user, [h]);
    return { habit: summary };
  }),
);

habitsRouter.delete(
  "/:id",
  authed(async (req) => {
    await deleteHabit(req.user.id, idParam(req, "id", "Hábito"));
    return { ok: true, totalXp: await totalXp(req.user.id) };
  }),
);

const LogsQuery = z.object({
  before: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(60),
});

habitsRouter.get(
  "/:id/logs",
  authed(async (req) => {
    const q = LogsQuery.parse(req.query);
    return listLogs(req.user.id, idParam(req, "id", "Hábito"), q.before ?? null, q.limit);
  }),
);

/** Marcar el hábito en un día (idempotente: repetir la petición deja el mismo estado). */
habitsRouter.put(
  "/:id/logs/:date",
  authed(async (req) => {
    const out = await setLog(req.user, idParam(req, "id", "Hábito"), dayParam(req.params.date), HabitLogInput.parse(req.body));
    return { ...out, totalXp: await totalXp(req.user.id) };
  }),
);

habitsRouter.delete(
  "/:id/logs/:date",
  authed(async (req) => {
    await clearLog(req.user, idParam(req, "id", "Hábito"), dayParam(req.params.date));
    return { ok: true, totalXp: await totalXp(req.user.id) };
  }),
);

// ───────────── Rutinas ─────────────

export const routinesRouter = Router();

routinesRouter.get("/", authed(async (req) => ({ routines: await listRoutines(req.user, req.query.archived === "true") })));

routinesRouter.post(
  "/",
  authed(async (req, res) => {
    const r = await createRoutine(req.user, RoutineInput.parse(req.body));
    res.status(201);
    return { routine: toRoutineDTO(r, false) };
  }),
);

routinesRouter.patch(
  "/:id",
  authed(async (req) => {
    const id = idParam(req, "id", "Rutina");
    await updateRoutine(req.user, id, RoutineUpdate.parse(req.body));
    const all = await listRoutines(req.user, true);
    return { routine: all.find((r) => r.id === id) };
  }),
);

routinesRouter.delete(
  "/:id",
  authed(async (req) => {
    await deleteRoutine(req.user.id, idParam(req, "id", "Rutina"));
    return { ok: true, totalXp: await totalXp(req.user.id) };
  }),
);

const CompleteInput = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() });

routinesRouter.post(
  "/:id/complete",
  authed(async (req, res) => {
    const { date } = CompleteInput.parse(req.body ?? {});
    const out = await completeRoutine(req.user, idParam(req, "id", "Rutina"), date);
    res.status(201);
    return { ...out, totalXp: await totalXp(req.user.id) };
  }),
);

routinesRouter.delete(
  "/:id/runs/:date",
  authed(async (req) => {
    const id = idParam(req, "id", "Rutina");
    await getRoutine(req.user.id, id);
    await undoRoutine(req.user, id, dayParam(req.params.date));
    return { ok: true, totalXp: await totalXp(req.user.id) };
  }),
);
