/**
 * Exportación completa de tus datos en JSON (portabilidad: los datos son tuyos).
 * Nunca incluye el hash de la contraseña ni las sesiones.
 */
import { Router } from "express";
import { db, toDay, toNum } from "../../core/db.js";
import { authed } from "../../core/http.js";
import { toUserDTO } from "../auth/routes.js";
import { toHabitDTO, toLogDTO, toRoutineDTO } from "../habits/service.js";
import { toMetricDTO } from "../metrics/service.js";

export const EXPORT_VERSION = 2;

export const exportRouter = Router();

exportRouter.get(
  "/",
  authed(async (req, res) => {
    const userId = req.user.id;
    const [user, areas, tags, metrics, entries, activity, habits, habitLogs, routines] = await Promise.all([
      db.user.findUniqueOrThrow({ where: { id: userId } }),
      db.area.findMany({ where: { userId }, orderBy: { order: "asc" } }),
      db.tag.findMany({ where: { userId }, include: { taggings: true }, orderBy: { name: "asc" } }),
      db.metricDefinition.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
      db.metricEntry.findMany({ where: { userId }, orderBy: { recordedAt: "asc" } }),
      db.activityEvent.findMany({ where: { userId }, orderBy: { occurredAt: "asc" } }),
      db.habit.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
      db.habitLog.findMany({ where: { userId }, orderBy: { date: "asc" } }),
      db.routine.findMany({ where: { userId }, include: { items: true, runs: true }, orderBy: { createdAt: "asc" } }),
    ]);
    const today = new Date().toISOString().slice(0, 10);
    res.setHeader("Content-Disposition", `attachment; filename="jacr-export-${today}.json"`);
    res.setHeader("Cache-Control", "no-store");
    return {
      format: "jacr-export",
      version: EXPORT_VERSION,
      exportedAt: new Date().toISOString(),
      user: toUserDTO(user),
      areas: areas.map((a) => ({ id: a.id, name: a.name, attribute: a.attribute, icon: a.icon, order: a.order, archivedAt: a.archivedAt?.toISOString() ?? null })),
      tags: tags.map((t) => ({ id: t.id, name: t.name, taggings: t.taggings.map((g) => ({ entityType: g.entityType, entityId: g.entityId })) })),
      metrics: metrics.map((m) => toMetricDTO(m)),
      metricEntries: entries.map((e) => ({
        id: e.id,
        metricId: e.definitionId,
        valueNum: toNum(e.valueNum),
        valueText: e.valueText,
        recordedAt: e.recordedAt.toISOString(),
        localDate: toDay(e.localDate),
        note: e.note,
        source: e.source,
      })),
      habits: habits.map(toHabitDTO),
      habitLogs: habitLogs.map((l) => ({ habitId: l.habitId, ...toLogDTO(l) })),
      routines: routines.map((r) => ({ ...toRoutineDTO(r, false), runs: r.runs.map((x) => toDay(x.date)) })),
      activity: activity.map((a) => ({
        id: a.id,
        type: a.type,
        entityType: a.entityType,
        entityId: a.entityId,
        areaId: a.areaId,
        occurredAt: a.occurredAt.toISOString(),
        localDate: toDay(a.localDate),
        xp: a.xp,
        summary: a.summary,
      })),
    };
  }),
);
