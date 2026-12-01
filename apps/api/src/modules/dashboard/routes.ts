import { Router } from "express";
import { z } from "zod";
import { db, fromDay, toDay } from "../../core/db.js";
import { authed } from "../../core/http.js";
import { addDays, levelFromXp, localDate, type DashboardDTO, type HeatDay } from "../../shared.js";
import { areaLevel, toActivityDTO, totalXp } from "../activity/service.js";
import { listAreas } from "../areas/routes.js";
import { listRoutines, summarizeHabits } from "../habits/service.js";
import { summarize } from "../metrics/service.js";

/** Días que cubre el heatmap del inicio (53 semanas; la interfaz muestra las que quepan) */
const HEATMAP_DAYS = 371;

export const dashboardRouter = Router();

dashboardRouter.get(
  "/",
  authed(async (req) => {
    const user = req.user;
    const today = localDate(new Date(), user.timezone);
    const heatFrom = addDays(today, -(HEATMAP_DAYS - 1));
    const from30 = addDays(today, -29);

    const [xp, areas, metrics, heatRows, recent, habits, routines] = await Promise.all([
      totalXp(user.id),
      listAreas(user.id),
      db.metricDefinition.findMany({ where: { userId: user.id, archivedAt: null }, orderBy: { createdAt: "asc" } }),
      db.activityEvent.groupBy({
        by: ["localDate"],
        where: { userId: user.id, localDate: { gte: fromDay(heatFrom), lte: fromDay(today) } },
        _count: { _all: true },
        _sum: { xp: true },
      }),
      db.activityEvent.findMany({ where: { userId: user.id }, orderBy: { occurredAt: "desc" }, take: 8 }),
      db.habit.findMany({ where: { userId: user.id, archivedAt: null }, orderBy: [{ order: "asc" }, { createdAt: "asc" }] }),
      listRoutines(user, false, today),
    ]);

    const heatmap: HeatDay[] = heatRows
      .map((r) => ({ date: toDay(r.localDate), count: r._count._all, xp: r._sum.xp ?? 0 }))
      .sort((a, b) => a.date.localeCompare(b.date));

    const out: DashboardDTO = {
      today,
      habits: await summarizeHabits(user, habits, today),
      routines,
      character: { xp, ...levelFromXp(xp) },
      areas: areas.filter((a) => !a.archived).map((a) => ({ ...a, ...areaLevel(a.xp) })),
      metrics: await summarize(user, metrics, today),
      heatmap,
      recent: recent.map(toActivityDTO),
      activeDays30: heatmap.filter((d) => d.date >= from30).length,
    };
    return out;
  }),
);

// ───────────── Línea de tiempo ─────────────

export const activityRouter = Router();

const ActivityQuery = z.object({
  before: z.iso.datetime({ offset: true }).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

activityRouter.get(
  "/",
  authed(async (req) => {
    const q = ActivityQuery.parse(req.query);
    const rows = await db.activityEvent.findMany({
      where: { userId: req.user.id, occurredAt: q.before ? { lt: new Date(q.before) } : undefined },
      orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
      take: q.limit + 1,
    });
    const page = rows.slice(0, q.limit);
    return {
      events: page.map(toActivityDTO),
      nextBefore: rows.length > q.limit ? page[page.length - 1].occurredAt.toISOString() : null,
    };
  }),
);
