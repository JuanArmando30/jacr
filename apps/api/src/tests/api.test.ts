import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hashPassword } from "../core/auth.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { addDays, localDate, type DashboardDTO, type MetricSummaryDTO } from "../shared.js";
import { Client, createTestDb, startServer } from "./helpers.js";

let prisma: PrismaClient;
let closeDb: () => Promise<void>;
let base: string;
let closeServer: () => Promise<void>;
let me: Client;

const TZ = "America/Mexico_City";
const PASSWORD = "contraseña-segura-1";

beforeAll(async () => {
  ({ prisma, close: closeDb } = await createTestDb());
  ({ base, close: closeServer } = await startServer());
  me = new Client(base);
});

afterAll(async () => {
  await closeServer();
  await closeDb();
});

describe("salud y autenticación", () => {
  it("responde /api/health con la base de datos lista", async () => {
    const r = await me.get("/api/health");
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ ok: true, db: true });
  });

  it("exige sesión en las rutas privadas", async () => {
    expect((await me.get("/api/v1/dashboard")).status).toBe(401);
    expect((await me.get("/api/v1/me")).status).toBe(401);
  });

  it("permite crear solo la primera cuenta", async () => {
    expect((await me.get("/api/v1/auth/status")).body).toEqual({ registrationOpen: true });
    const r = await me.post("/api/v1/auth/register", { name: "Juan", email: "  Juan@Example.com ", password: PASSWORD, timezone: TZ });
    expect(r.status).toBe(201);
    expect(r.body.user).toMatchObject({ name: "Juan", email: "juan@example.com", timezone: TZ, weekStartsOn: 1 });
    expect(r.body.user.preferences).toEqual({ gamification: "visible", theme: "dark" });
    expect(r.body.user.passwordHash).toBeUndefined();
    expect(me.cookie).toMatch(/^jacr_session=/);

    expect((await me.get("/api/v1/auth/status")).body).toEqual({ registrationOpen: false });
    const other = new Client(base);
    const r2 = await other.post("/api/v1/auth/register", { name: "Otra", email: "otra@example.com", password: PASSWORD });
    expect(r2.status).toBe(403);
  });

  it("guarda la contraseña con argon2id y nunca el token en claro", async () => {
    const user = await prisma.user.findUniqueOrThrow({ where: { email: "juan@example.com" } });
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);
    const sessions = await prisma.session.findMany({ where: { userId: user.id } });
    expect(sessions).toHaveLength(1);
    expect(sessions[0].tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(me.cookie).not.toContain(sessions[0].tokenHash);
  });

  it("valida los datos con mensajes por campo", async () => {
    const c = new Client(base);
    const r = await c.post("/api/v1/auth/login", { email: "no-es-correo", password: "" });
    expect(r.status).toBe(400);
    expect(r.body.fields.map((f: { path: string }) => f.path).sort()).toEqual(["email", "password"]);
  });

  it("rechaza credenciales incorrectas sin revelar si el correo existe", async () => {
    const c = new Client(base);
    const a = await c.post("/api/v1/auth/login", { email: "juan@example.com", password: "incorrecta-123" });
    const b = await c.post("/api/v1/auth/login", { email: "nadie@example.com", password: "incorrecta-123" });
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(a.body.error).toBe(b.body.error);
  });

  it("bloquea peticiones de otro origen y formularios que no son JSON", async () => {
    const evil = await me.req("PATCH", "/api/v1/me", { name: "X" }, { origin: "https://malicioso.example" });
    expect(evil.status).toBe(403);
    const crossSite = await me.req("PATCH", "/api/v1/me", { name: "X" }, { "sec-fetch-site": "cross-site" });
    expect(crossSite.status).toBe(403);
    const form = await me.req("POST", "/api/v1/areas", "name=X", { "content-type": "application/x-www-form-urlencoded" });
    expect(form.status).toBe(415);
    const sameOrigin = await me.req("PATCH", "/api/v1/me", { name: "Juan" }, { origin: base });
    expect(sameOrigin.status).toBe(200);
  });

  it("actualiza el perfil y las preferencias sin perder las demás", async () => {
    const r = await me.patch("/api/v1/me", { weekStartsOn: 0, preferences: { gamification: "subtle" } });
    expect(r.status).toBe(200);
    expect(r.body.user.weekStartsOn).toBe(0);
    expect(r.body.user.preferences).toEqual({ gamification: "subtle", theme: "dark" });
    const bad = await me.patch("/api/v1/me", { timezone: "Marte/Olympus" });
    expect(bad.status).toBe(400);
    await me.patch("/api/v1/me", { weekStartsOn: 1, preferences: { gamification: "visible" } });
  });

  it("lista y revoca sesiones de otros dispositivos", async () => {
    const phone = new Client(base);
    expect((await phone.post("/api/v1/auth/login", { email: "juan@example.com", password: PASSWORD })).status).toBe(200);
    const list = await me.get("/api/v1/me/sessions");
    expect(list.body.sessions).toHaveLength(2);
    expect(list.body.sessions.filter((s: { current: boolean }) => s.current)).toHaveLength(1);

    const r = await me.post("/api/v1/me/sessions/revoke-others");
    expect(r.body.revoked).toBe(1);
    expect((await phone.get("/api/v1/me")).status).toBe(401);
    expect((await me.get("/api/v1/me")).status).toBe(200);
    expect((await me.del("/api/v1/me/sessions/no-es-uuid")).status).toBe(404);
  });

  it("cambia la contraseña y cierra sesión", async () => {
    const bad = await me.post("/api/v1/me/password", { currentPassword: "otra-cosa-1", newPassword: "nueva-contraseña-2" });
    expect(bad.status).toBe(400);
    const ok = await me.post("/api/v1/me/password", { currentPassword: PASSWORD, newPassword: "nueva-contraseña-2" });
    expect(ok.status).toBe(200);
    await me.post("/api/v1/me/password", { currentPassword: "nueva-contraseña-2", newPassword: PASSWORD });

    expect((await me.post("/api/v1/auth/logout")).status).toBe(200);
    expect(me.cookie).toBe("");
    expect((await me.get("/api/v1/me")).status).toBe(401);
    expect((await me.post("/api/v1/auth/login", { email: "juan@example.com", password: PASSWORD })).status).toBe(200);
  });
});

describe("áreas y etiquetas", () => {
  it("crea las áreas sugeridas sin duplicar", async () => {
    const areas = [
      { name: "Aprendizaje", attribute: "Intelecto", icon: "book-open" },
      { name: "Salud física", attribute: "Vigor", icon: "dumbbell" },
    ];
    const r = await me.post("/api/v1/areas/bulk", { areas });
    expect(r.status).toBe(201);
    expect(r.body.areas.map((a: { name: string }) => a.name)).toEqual(["Aprendizaje", "Salud física"]);
    const again = await me.post("/api/v1/areas/bulk", { areas });
    expect(again.body.areas).toHaveLength(2);
    expect((await me.post("/api/v1/areas", { name: "Aprendizaje" })).status).toBe(409);
  });

  it("normaliza las etiquetas", async () => {
    const r = await me.post("/api/v1/tags", { name: "#Trabajo Profundo" });
    expect(r.status).toBe(201);
    expect(r.body.tag.name).toBe("trabajo-profundo");
    expect((await me.post("/api/v1/tags", { name: "con espacios y $ímbolos" })).status).toBe(400);
  });
});

describe("métricas", () => {
  let sleepId: string;
  let areaId: string;

  it("exige un propósito y una agregación coherente con el tipo", async () => {
    const noPurpose = await me.post("/api/v1/metrics", { name: "Algo", description: "", valueType: "NUMBER", aggregation: "SUM", frequency: "DAILY" });
    expect(noPurpose.status).toBe(400);
    const badAgg = await me.post("/api/v1/metrics", { name: "Diario", description: "Notas del día", valueType: "TEXT", aggregation: "SUM", frequency: "DAILY" });
    expect(badAgg.status).toBe(400);
    expect(badAgg.body.fields[0].path).toBe("aggregation");
  });

  it("crea una métrica con área y etiquetas", async () => {
    areaId = (await me.get("/api/v1/areas")).body.areas.find((a: { name: string }) => a.name === "Salud física").id;
    const r = await me.post("/api/v1/metrics", {
      name: "Horas de sueño",
      description: "Saber si duermo lo suficiente",
      areaId,
      valueType: "NUMBER",
      unit: "h",
      aggregation: "AVG",
      frequency: "DAILY",
      direction: "HIGHER_BETTER",
      periodTarget: 7.5,
      tags: ["salud", "sueño"],
    });
    expect(r.status).toBe(201);
    expect(r.body.metric).toMatchObject({ slug: "horas-de-sueno", unit: "h", periodTarget: 7.5, tags: ["salud", "sueño"] });
    sleepId = r.body.metric.id;
    const dup = await me.post("/api/v1/metrics", { name: "Horas de sueño", description: "Otra con el mismo nombre", valueType: "NUMBER", aggregation: "AVG", frequency: "DAILY" });
    expect(dup.body.metric.slug).toBe("horas-de-sueno-2");
    await me.del(`/api/v1/metrics/${dup.body.metric.id}`);
  });

  it("da XP solo al primer registro del día de cada métrica", async () => {
    const a = await me.post(`/api/v1/metrics/${sleepId}/entries`, { value: 7 });
    expect(a.status).toBe(201);
    expect(a.body.xp).toBe(5);
    expect(a.body.totalXp).toBe(5);
    const b = await me.post(`/api/v1/metrics/${sleepId}/entries`, { value: 8, note: "siesta incluida" });
    expect(b.body.xp).toBe(0);
    expect(b.body.totalXp).toBe(5);

    const yesterday = new Date(Date.now() - 86_400_000).toISOString();
    const c = await me.post(`/api/v1/metrics/${sleepId}/entries`, { value: 6, recordedAt: yesterday });
    expect(c.body.xp).toBe(5);
    expect(c.body.totalXp).toBe(10);
  });

  it("rechaza valores inválidos y fechas futuras", async () => {
    expect((await me.post(`/api/v1/metrics/${sleepId}/entries`, { value: "mucho" })).status).toBe(400);
    expect((await me.post(`/api/v1/metrics/${sleepId}/entries`, { value: true })).status).toBe(400);
    const future = new Date(Date.now() + 3_600_000).toISOString();
    expect((await me.post(`/api/v1/metrics/${sleepId}/entries`, { value: 7, recordedAt: future })).status).toBe(400);
  });

  it("resume el periodo actual frente al anterior, con huecos como null", async () => {
    const r = await me.get<{ metric: MetricSummaryDTO }>(`/api/v1/metrics/${sleepId}`);
    const m = r.body.metric;
    expect(m.period).toBe("day");
    expect(m.current).toBe(7.5); // promedio de 7 y 8
    expect(m.previous).toBe(6);
    expect(m.delta).toEqual({ abs: 1.5, pct: 25 });
    expect(m.spark).toHaveLength(8);
    expect(m.spark.slice(0, 6).every((v) => v === null)).toBe(true);
    expect(m.entriesToday).toBe(2);
    expect(m.lastEntry?.value).toBe(8);
  });

  it("devuelve series por día y por semana", async () => {
    const today = localDate(new Date(), TZ);
    const days = await me.get(`/api/v1/metrics/${sleepId}/series?bucket=day&from=${addDays(today, -6)}&to=${today}`);
    expect(days.body.points).toHaveLength(7);
    expect(days.body.points.at(-1)).toEqual({ period: today, value: 7.5, count: 2 });
    expect(days.body.points[0].value).toBeNull();
    const weeks = await me.get(`/api/v1/metrics/${sleepId}/series?bucket=week`);
    expect(weeks.body.points).toHaveLength(26);
    expect((await me.get(`/api/v1/metrics/${sleepId}/series?bucket=day&from=2020-01-01&to=2026-01-01`)).status).toBe(400);
  });

  it("valida escalas y sí/no según su tipo", async () => {
    const energy = await me.post("/api/v1/metrics", {
      name: "Energía",
      description: "Cómo me siento",
      valueType: "SCALE",
      scaleMin: 1,
      scaleMax: 5,
      scaleLabels: { "1": "Muy baja", "5": "Muy alta" },
      aggregation: "MEDIAN",
      frequency: "DAILY",
    });
    const id = energy.body.metric.id;
    expect((await me.post(`/api/v1/metrics/${id}/entries`, { value: 6 })).status).toBe(400);
    expect((await me.post(`/api/v1/metrics/${id}/entries`, { value: 2.5 })).status).toBe(400);
    expect((await me.post(`/api/v1/metrics/${id}/entries`, { value: 5 })).status).toBe(201);
    // No se puede estrechar la escala si deja registros fuera
    expect((await me.patch(`/api/v1/metrics/${id}`, { scaleMax: 4 })).status).toBe(409);

    const meditated = await me.post("/api/v1/metrics", { name: "Meditar", description: "¿Medité hoy?", valueType: "BOOLEAN", aggregation: "AVG", frequency: "WEEKLY" });
    const mid = meditated.body.metric.id;
    expect((await me.post(`/api/v1/metrics/${mid}/entries`, { value: 1 })).status).toBe(400);
    const yes = await me.post(`/api/v1/metrics/${mid}/entries`, { value: true });
    expect(yes.body.entry.value).toBe(true);
  });

  it("al borrar el registro que dio la XP, la XP pasa al siguiente del mismo día", async () => {
    const list = await me.get(`/api/v1/metrics/${sleepId}/entries`);
    const today = localDate(new Date(), TZ);
    const todays = list.body.entries.filter((e: { localDate: string }) => e.localDate === today);
    expect(todays).toHaveLength(2);
    const first = todays.at(-1); // la lista va de más reciente a más antiguo
    const before = (await me.get<DashboardDTO>("/api/v1/dashboard")).body.character.xp;
    const r = await me.del(`/api/v1/entries/${first.id}`);
    expect(r.status).toBe(200);
    expect(r.body.totalXp).toBe(before);
    const events = await prisma.activityEvent.findMany({ where: { entityId: todays[0].id } });
    expect(events[0].xp).toBe(5);
  });

  it("edita el valor y la nota de un registro", async () => {
    const list = await me.get(`/api/v1/metrics/${sleepId}/entries`);
    const e = list.body.entries[0];
    const r = await me.patch(`/api/v1/entries/${e.id}`, { value: 9, note: null });
    expect(r.body.entry).toMatchObject({ value: 9, note: null });
    const ev = await prisma.activityEvent.findFirstOrThrow({ where: { entityId: e.id } });
    expect(ev.summary).toBe("Horas de sueño: 9 h");
  });

  it("calcula el día local con la zona horaria del usuario", async () => {
    // 05:30 UTC del 30 de noviembre = 23:30 del 29 en Ciudad de México
    const r = await me.post(`/api/v1/metrics/${sleepId}/entries`, { value: 7, recordedAt: "2026-11-30T05:30:00.000Z" });
    expect(r.body.entry.localDate).toBe("2026-11-29");
  });

  it("no deja ver ni tocar métricas de otro usuario", async () => {
    await prisma.user.create({ data: { name: "Otra", email: "otra@example.com", passwordHash: await hashPassword(PASSWORD) } });
    const other = new Client(base);
    await other.post("/api/v1/auth/login", { email: "otra@example.com", password: PASSWORD });
    expect((await other.get(`/api/v1/metrics/${sleepId}`)).status).toBe(404);
    expect((await other.post(`/api/v1/metrics/${sleepId}/entries`, { value: 1 })).status).toBe(404);
    expect((await other.del(`/api/v1/metrics/${sleepId}`)).status).toBe(404);
    const entry = (await me.get(`/api/v1/metrics/${sleepId}/entries`)).body.entries[0];
    expect((await other.del(`/api/v1/entries/${entry.id}`)).status).toBe(404);
    expect((await other.get("/api/v1/metrics")).body.metrics).toEqual([]);
  });
});

describe("inicio y exportación", () => {
  it("arma el dashboard con XP, atributos, heatmap y últimos registros", async () => {
    const r = await me.get<DashboardDTO>("/api/v1/dashboard");
    expect(r.status).toBe(200);
    const d = r.body;
    expect(d.today).toBe(localDate(new Date(), TZ));
    expect(d.character.level).toBe(1);
    expect(d.character.xp).toBeGreaterThan(0);
    expect(d.character.inLevel + d.character.toNext).toBe(500);
    const health = d.areas.find((a) => a.name === "Salud física")!;
    expect(health.xp).toBeGreaterThan(0);
    expect(d.areas.find((a) => a.name === "Aprendizaje")!.xp).toBe(0);
    expect(d.metrics.map((m) => m.name)).toEqual(["Horas de sueño", "Energía", "Meditar"]);
    expect(d.heatmap.find((h) => h.date === d.today)!.count).toBeGreaterThan(0);
    expect(d.recent[0].summary).toMatch(/:/);
    expect(d.activeDays30).toBeGreaterThanOrEqual(2);
  });

  it("al cambiar el área de una métrica, su XP pasa al nuevo atributo", async () => {
    const metrics = (await me.get("/api/v1/metrics")).body.metrics as MetricSummaryDTO[];
    const sleep = metrics.find((m) => m.name === "Horas de sueño")!;
    const learning = (await me.get("/api/v1/areas")).body.areas.find((a: { name: string }) => a.name === "Aprendizaje");
    await me.patch(`/api/v1/metrics/${sleep.id}`, { areaId: learning.id });
    const areas = (await me.get<DashboardDTO>("/api/v1/dashboard")).body.areas;
    expect(areas.find((a) => a.name === "Aprendizaje")!.xp).toBeGreaterThan(0);
    expect(areas.find((a) => a.name === "Salud física")!.xp).toBe(0);
  });

  it("exporta todos tus datos sin secretos", async () => {
    const r = await me.get("/api/v1/export");
    expect(r.status).toBe(200);
    expect(r.headers.get("content-disposition")).toMatch(/attachment; filename="jacr-export-/);
    const raw = JSON.stringify(r.body);
    expect(raw).not.toContain("argon2");
    expect(raw).not.toContain("tokenHash");
    expect(r.body.format).toBe("jacr-export");
    expect(r.body.metrics.length).toBe(3);
    expect(r.body.metricEntries.length).toBeGreaterThan(3);
    expect(r.body.activity.length).toBe(r.body.metricEntries.length);
    expect(r.body.tags.find((t: { name: string }) => t.name === "salud").taggings).toHaveLength(1);
  });

  it("borrar una métrica elimina sus registros y su rastro en la línea de tiempo", async () => {
    const metrics = (await me.get("/api/v1/metrics")).body.metrics as MetricSummaryDTO[];
    const meditate = metrics.find((m) => m.name === "Meditar")!;
    const xpBefore = (await me.get<DashboardDTO>("/api/v1/dashboard")).body.character.xp;
    expect((await me.del(`/api/v1/metrics/${meditate.id}`)).status).toBe(200);
    expect(await prisma.metricEntry.count({ where: { definitionId: meditate.id } })).toBe(0);
    const xpAfter = (await me.get<DashboardDTO>("/api/v1/dashboard")).body.character.xp;
    expect(xpAfter).toBe(xpBefore - 5);
  });

  it("devuelve 404 en JSON para rutas desconocidas", async () => {
    const r = await me.get("/api/v1/no-existe");
    expect(r.status).toBe(404);
    expect(r.body.error).toBeTruthy();
  });
});
