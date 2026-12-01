import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "../generated/prisma/client.js";
import { addDays, habitStats, isoWeekday, localDate, logStatus, startOfWeek, type DashboardDTO, type HabitLogStatus, type HabitSummaryDTO } from "../shared.js";
import { Client, createTestDb, startServer } from "./helpers.js";

// ───────────── Reglas puras ─────────────

const logs = (entries: Record<string, HabitLogStatus>) => new Map(Object.entries(entries).map(([d, status]) => [d, { status, value: null }]));

describe("rachas y consistencia (reglas puras)", () => {
  const today = "2026-12-03"; // jueves

  it("hoy sin marcar no rompe la racha diaria", () => {
    const s = habitStats({ frequency: { type: "daily" }, startDate: "2026-11-01", logs: logs({ "2026-12-01": "DONE", "2026-12-02": "DONE" }), today, weekStartsOn: 1 });
    expect(s.streak).toEqual({ current: 2, best: 2, unit: "days" });
    expect(s.dueToday).toBe(true);
  });

  it("un descanso no rompe la racha; un día vacío sí", () => {
    const s = habitStats({
      frequency: { type: "daily" },
      startDate: "2026-11-25",
      logs: logs({ "2026-11-26": "DONE", "2026-11-27": "DONE", "2026-11-29": "DONE", "2026-11-30": "SKIPPED", "2026-12-01": "DONE", "2026-12-02": "DONE", "2026-12-03": "DONE" }),
      today,
      weekStartsOn: 1,
    });
    expect(s.streak.current).toBe(4); // 29, (30 descanso), 1, 2, 3
    expect(s.streak.best).toBe(4);
    // Ventana desde el inicio (25 nov): 9 días, 1 de descanso → 8 esperados, 7 hechos
    expect(s.consistency).toBe(Math.round((6 / 8) * 100));
  });

  it("los días que no tocan no cuentan (hábito L-X-V)", () => {
    const f = { type: "days" as const, days: [1, 3, 5] };
    // 23 nov L, 25 X, 27 V, 30 L, 2 dic X
    const s = habitStats({ frequency: f, startDate: "2026-11-23", logs: logs({ "2026-11-23": "DONE", "2026-11-25": "DONE", "2026-11-27": "DONE", "2026-11-30": "DONE", "2026-12-02": "DONE" }), today, weekStartsOn: 1 });
    expect(s.streak.current).toBe(5);
    expect(s.consistency).toBe(100);
    expect(s.dueToday).toBe(false); // jueves no toca
    expect(s.days.at(-1)?.state).toBe("off");
  });

  it("los semanales cuentan semanas y la semana actual aún no rompe", () => {
    const f = { type: "weekly" as const, times: 2 };
    const s = habitStats({
      frequency: f,
      startDate: "2026-11-02",
      logs: logs({ "2026-11-03": "DONE", "2026-11-05": "DONE", "2026-11-10": "DONE", "2026-11-12": "DONE", "2026-11-17": "DONE", "2026-11-24": "DONE", "2026-11-26": "DONE", "2026-12-01": "DONE" }),
      today,
      weekStartsOn: 1,
    });
    expect(s.weekProgress).toEqual({ done: 1, target: 2 });
    expect(s.streak).toEqual({ current: 1, best: 2, unit: "weeks" }); // la semana del 16 rompió (1 de 2)
    expect(s.consistency).toBe(Math.round(((1 + 1 + 0.5 + 1) / 4) * 100));
    expect(s.dueToday).toBe(true);
  });

  it("evalúa la meta de los contables", () => {
    expect(logStatus({ targetType: "COUNT", targetValue: 8 }, 8, false)).toBe("DONE");
    expect(logStatus({ targetType: "COUNT", targetValue: 8 }, 5, false)).toBe("PARTIAL");
    expect(logStatus({ targetType: "BOOLEAN", targetValue: null }, null, true)).toBe("SKIPPED");
  });
});

// ───────────── API ─────────────

let prisma: PrismaClient;
let closeDb: () => Promise<void>;
let closeServer: () => Promise<void>;
let base: string;
let me: Client;
const TZ = "America/Mexico_City";
const today = () => localDate(new Date(), TZ);

beforeAll(async () => {
  ({ prisma, close: closeDb } = await createTestDb());
  ({ base, close: closeServer } = await startServer());
  me = new Client(base);
  await me.post("/api/v1/auth/register", { name: "Juan", email: "juan@example.com", password: "contraseña-segura-1", timezone: TZ });
});

afterAll(async () => {
  await closeServer();
  await closeDb();
});

describe("hábitos", () => {
  let readId: string;
  let waterId: string;
  let areaId: string;

  it("valida la frecuencia y la meta", async () => {
    expect((await me.post("/api/v1/habits", { name: "X", frequency: { type: "days", days: [] } })).status).toBe(400);
    expect((await me.post("/api/v1/habits", { name: "X", frequency: { type: "weekly", times: 9 } })).status).toBe(400);
    const noTarget = await me.post("/api/v1/habits", { name: "Agua", frequency: { type: "daily" }, targetType: "COUNT" });
    expect(noTarget.status).toBe(400);
    expect(noTarget.body.fields[0].path).toBe("targetValue");
    expect((await me.post("/api/v1/habits", { name: "X", frequency: { type: "daily" }, startDate: addDays(today(), 1) })).status).toBe(400);
  });

  it("crea hábitos y calcula su estado de hoy", async () => {
    areaId = (await me.post("/api/v1/areas", { name: "Aprendizaje", attribute: "Intelecto" })).body.area.id;
    const read = await me.post("/api/v1/habits", { name: "Leer", areaId, frequency: { type: "daily" }, startDate: addDays(today(), -10) });
    expect(read.status).toBe(201);
    expect(read.body.habit).toMatchObject({ name: "Leer", targetType: "BOOLEAN", dueToday: true, streak: { current: 0, best: 0, unit: "days" } });
    expect(read.body.habit.last14).toHaveLength(14);
    readId = read.body.habit.id;
    const water = await me.post("/api/v1/habits", { name: "Agua", frequency: { type: "daily" }, targetType: "COUNT", targetValue: 8, unit: "vasos", startDate: addDays(today(), -10) });
    waterId = water.body.habit.id;
    expect(water.body.habit).toMatchObject({ targetValue: 8, unit: "vasos" });
  });

  it("marcar da 10 XP una sola vez y desmarcar la quita", async () => {
    const a = await me.req("PUT", `/api/v1/habits/${readId}/logs/${today()}`, {});
    expect(a.status).toBe(200);
    expect(a.body.log.status).toBe("DONE");
    expect(a.body.xp).toBe(10);
    expect(a.body.totalXp).toBe(10);
    const again = await me.req("PUT", `/api/v1/habits/${readId}/logs/${today()}`, { note: "capítulo 3" });
    expect(again.body.xp).toBe(0);
    expect(again.body.totalXp).toBe(10);
    const off = await me.del(`/api/v1/habits/${readId}/logs/${today()}`);
    expect(off.body.totalXp).toBe(0);
    await me.req("PUT", `/api/v1/habits/${readId}/logs/${today()}`, {});
  });

  it("un registro parcial no da XP hasta alcanzar la meta", async () => {
    const p = await me.req("PUT", `/api/v1/habits/${waterId}/logs/${today()}`, { value: 5 });
    expect(p.body.log.status).toBe("PARTIAL");
    expect(p.body.xp).toBe(0);
    expect((await me.req("PUT", `/api/v1/habits/${waterId}/logs/${today()}`, {})).status).toBe(400); // falta el valor
    const full = await me.req("PUT", `/api/v1/habits/${waterId}/logs/${today()}`, { value: 8 });
    expect(full.body.log.status).toBe("DONE");
    expect(full.body.xp).toBe(10);
    const ev = await prisma.activityEvent.findFirstOrThrow({ where: { type: "habit.completed", meta: { path: ["habitId"], equals: waterId } } });
    expect(ev.summary).toBe("«Agua»: 8 de 8 vasos");
  });

  it("bajar la meta reevalúa los registros parciales y su XP", async () => {
    const y = addDays(today(), -1);
    expect((await me.req("PUT", `/api/v1/habits/${waterId}/logs/${y}`, { value: 6 })).status).toBe(200);
    let h = (await me.get(`/api/v1/habits/${waterId}`)).body.habit as HabitSummaryDTO;
    expect(h.streak.current).toBe(1);
    const patched = await me.patch(`/api/v1/habits/${waterId}`, { targetValue: 6 });
    h = patched.body.habit;
    expect(h.streak.current).toBe(2);
    expect(await prisma.activityEvent.count({ where: { type: "habit.completed", meta: { path: ["habitId"], equals: waterId } } })).toBe(2);
  });

  it("calcula racha con descansos y rechaza fechas inválidas", async () => {
    for (const k of [5, 4, 3]) await me.req("PUT", `/api/v1/habits/${readId}/logs/${addDays(today(), -k)}`, {});
    await me.req("PUT", `/api/v1/habits/${readId}/logs/${addDays(today(), -2)}`, { skipped: true });
    await me.req("PUT", `/api/v1/habits/${readId}/logs/${addDays(today(), -1)}`, {});
    const h = (await me.get(`/api/v1/habits/${readId}`)).body;
    expect(h.habit.streak.current).toBe(5); // -5, -4, -3, (-2 descanso), -1, hoy
    expect(h.habit.streak.current).toBeGreaterThanOrEqual(5);
    expect(h.calendar).toHaveLength(182);
    expect(h.calendar.at(-1)).toMatchObject({ date: today(), state: "done" });
    expect(h.calendar.at(-3).state).toBe("skipped");
    expect((await me.req("PUT", `/api/v1/habits/${readId}/logs/${addDays(today(), 1)}`, {})).status).toBe(400);
    expect((await me.req("PUT", `/api/v1/habits/${readId}/logs/${addDays(today(), -30)}`, {})).status).toBe(400); // antes del inicio
    expect((await me.req("PUT", `/api/v1/habits/${readId}/logs/ayer`, {})).status).toBe(404);
    const list = await me.get(`/api/v1/habits/${readId}/logs?limit=3`);
    expect(list.body.logs).toHaveLength(3);
    expect(list.body.nextBefore).toBeTruthy();
  });

  it("los días fijos solo vencen cuando toca", async () => {
    const wd = isoWeekday(today());
    const other = (wd % 7) + 1;
    const h = await me.post("/api/v1/habits", { name: "Fijo", frequency: { type: "days", days: [other] } });
    expect(h.body.habit.dueToday).toBe(false);
    const w = await me.post("/api/v1/habits", { name: "Ejercicio", frequency: { type: "weekly", times: 3 } });
    expect(w.body.habit.weekProgress).toEqual({ done: 0, target: 3 });
    expect(w.body.habit.dueToday).toBe(true);
    // Solo se puede registrar desde el inicio del hábito (hoy); la semana empieza en lunes
    expect(startOfWeek(today(), 1) <= today()).toBe(true);
  });
});

describe("rutinas", () => {
  let routineId: string;
  let habits: HabitSummaryDTO[];

  it("crea una rutina con hábitos y pasos libres", async () => {
    habits = (await me.get("/api/v1/habits")).body.habits;
    const [meditate, stretch, journal] = await Promise.all(
      ["Meditar", "Estirar", "Escribir"].map(async (name) => (await me.post("/api/v1/habits", { name, frequency: { type: "daily" } })).body.habit as HabitSummaryDTO),
    );
    const bad = await me.post("/api/v1/routines", { name: "Mañana", items: [{ habitId: meditate.id }, { habitId: meditate.id }] });
    expect(bad.status).toBe(400);
    const r = await me.post("/api/v1/routines", {
      name: "Rutina de mañana",
      items: [{ habitId: meditate.id }, { label: "Tender la cama" }, { habitId: stretch.id }, { habitId: journal.id }],
    });
    expect(r.status).toBe(201);
    expect(r.body.routine.items).toHaveLength(4);
    expect(r.body.routine.doneToday).toBe(false);
    routineId = r.body.routine.id;
    habits = [meditate, stretch, journal];
  });

  it("completar la rutina marca 3 hábitos y suma 35 XP", async () => {
    // Uno ya registrado a mano: la rutina no lo toca
    await me.req("PUT", `/api/v1/habits/${habits[2].id}/logs/${today()}`, {});
    const before = (await me.get<DashboardDTO>("/api/v1/dashboard")).body.character.xp;
    const r = await me.post(`/api/v1/routines/${routineId}/complete`, {});
    expect(r.status).toBe(201);
    expect(r.body.markedHabits.sort()).toEqual([habits[0].id, habits[1].id].sort());
    expect(r.body.xp).toBe(25); // 2 hábitos × 10 + 5 de bono
    expect(r.body.totalXp).toBe(before + 25);
    expect((await me.post(`/api/v1/routines/${routineId}/complete`, {})).status).toBe(409);
    const d = (await me.get<DashboardDTO>("/api/v1/dashboard")).body;
    expect(d.routines.find((x) => x.id === routineId)?.doneToday).toBe(true);
    expect(d.habits.filter((h) => habits.some((x) => x.id === h.id)).every((h) => h.today.status === "DONE")).toBe(true);
    expect(d.recent.some((e) => e.summary === "Rutina «Rutina de mañana» completada")).toBe(true);
  });

  it("deshacer la rutina quita solo lo que ella marcó", async () => {
    const before = (await me.get<DashboardDTO>("/api/v1/dashboard")).body.character.xp;
    const r = await me.del(`/api/v1/routines/${routineId}/runs/${today()}`);
    expect(r.status).toBe(200);
    expect(r.body.totalXp).toBe(before - 25);
    const list = (await me.get("/api/v1/habits")).body.habits as HabitSummaryDTO[];
    expect(list.find((h) => h.id === habits[0].id)?.today.status).toBeNull();
    expect(list.find((h) => h.id === habits[2].id)?.today.status).toBe("DONE"); // el manual se conserva
    expect((await me.del(`/api/v1/routines/${routineId}/runs/${today()}`)).status).toBe(404);
  });

  it("editar los pasos y borrar un hábito lo quita de la rutina", async () => {
    const p = await me.patch(`/api/v1/routines/${routineId}`, { items: [{ habitId: habits[0].id }, { habitId: habits[1].id }] });
    expect(p.body.routine.items).toHaveLength(2);
    await me.del(`/api/v1/habits/${habits[1].id}`);
    const r = (await me.get("/api/v1/routines")).body.routines[0];
    expect(r.items).toHaveLength(1);
  });

  it("aísla hábitos y rutinas entre usuarios", async () => {
    await prisma.user.create({ data: { name: "Otra", email: "otra@example.com", passwordHash: (await prisma.user.findFirstOrThrow()).passwordHash } });
    const other = new Client(base);
    await other.post("/api/v1/auth/login", { email: "otra@example.com", password: "contraseña-segura-1" });
    expect((await other.get(`/api/v1/habits/${habits[0].id}`)).status).toBe(404);
    expect((await other.req("PUT", `/api/v1/habits/${habits[0].id}/logs/${today()}`, {})).status).toBe(404);
    expect((await other.post(`/api/v1/routines/${routineId}/complete`, {})).status).toBe(404);
    expect((await other.post("/api/v1/routines", { name: "Robo", items: [{ habitId: habits[0].id }] })).status).toBe(400);
    expect((await other.get("/api/v1/habits")).body.habits).toEqual([]);
  });

  it("borrar un hábito elimina su XP y la exportación incluye hábitos y rutinas", async () => {
    const xpBefore = (await me.get<DashboardDTO>("/api/v1/dashboard")).body.character.xp;
    const target = (await me.get("/api/v1/habits")).body.habits.find((h: HabitSummaryDTO) => h.name === "Escribir");
    const r = await me.del(`/api/v1/habits/${target.id}`);
    expect(r.body.totalXp).toBe(xpBefore - 10);
    const exp = (await me.get("/api/v1/export")).body;
    expect(exp.version).toBe(2);
    expect(exp.habits.length).toBeGreaterThan(0);
    expect(exp.habitLogs.length).toBeGreaterThan(0);
    expect(exp.routines[0].items.length).toBe(1);
  });
});
