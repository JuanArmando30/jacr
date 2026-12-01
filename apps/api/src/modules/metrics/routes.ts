import { Router } from "express";
import { z } from "zod";
import { db } from "../../core/db.js";
import { authed, idParam } from "../../core/http.js";
import { MetricEntryInput, MetricInput, MetricUpdate, SeriesQuery } from "../../shared.js";
import { totalXp } from "../activity/service.js";
import {
  addEntry,
  createMetric,
  deleteEntry,
  deleteMetric,
  getMetric,
  listEntries,
  series,
  summarize,
  toMetricDTO,
  updateEntry,
  updateMetric,
} from "./service.js";

export const metricsRouter = Router();

metricsRouter.get(
  "/",
  authed(async (req) => {
    const includeArchived = req.query.archived === "true";
    const rows = await db.metricDefinition.findMany({
      where: { userId: req.user.id, archivedAt: includeArchived ? undefined : null },
      orderBy: { createdAt: "asc" },
    });
    return { metrics: await summarize(req.user, rows) };
  }),
);

metricsRouter.post(
  "/",
  authed(async (req, res) => {
    const input = MetricInput.parse(req.body);
    const m = await createMetric(req.user, input);
    res.status(201);
    return { metric: toMetricDTO(m, [...new Set(input.tags ?? [])].sort()) };
  }),
);

metricsRouter.get(
  "/:id",
  authed(async (req) => {
    const m = await getMetric(req.user.id, idParam(req, "id", "Métrica"));
    const [summary] = await summarize(req.user, [m]);
    return { metric: summary };
  }),
);

metricsRouter.patch(
  "/:id",
  authed(async (req) => {
    const m = await updateMetric(req.user, idParam(req, "id", "Métrica"), MetricUpdate.parse(req.body));
    const [summary] = await summarize(req.user, [m]);
    return { metric: summary };
  }),
);

metricsRouter.delete(
  "/:id",
  authed(async (req) => {
    await deleteMetric(req.user.id, idParam(req, "id", "Métrica"));
    return { ok: true };
  }),
);

metricsRouter.get(
  "/:id/series",
  authed(async (req) => {
    const q = SeriesQuery.parse(req.query);
    return { points: await series(req.user, idParam(req, "id", "Métrica"), q.bucket, q.from, q.to) };
  }),
);

const EntriesQuery = z.object({
  before: z.iso.datetime({ offset: true }).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

metricsRouter.get(
  "/:id/entries",
  authed(async (req) => {
    const q = EntriesQuery.parse(req.query);
    return listEntries(req.user.id, idParam(req, "id", "Métrica"), q.before ? new Date(q.before) : null, q.limit);
  }),
);

metricsRouter.post(
  "/:id/entries",
  authed(async (req, res) => {
    const out = await addEntry(req.user, idParam(req, "id", "Métrica"), MetricEntryInput.parse(req.body));
    res.status(201);
    return { ...out, totalXp: await totalXp(req.user.id) };
  }),
);

// ───────────── Registros individuales ─────────────

export const entriesRouter = Router();

const EntryUpdate = z
  .object({ value: MetricEntryInput.shape.value.optional(), note: MetricEntryInput.shape.note })
  .refine((v) => v.value !== undefined || v.note !== undefined, "Nada que actualizar");

entriesRouter.patch(
  "/:id",
  authed(async (req) => {
    const input = EntryUpdate.parse(req.body);
    return { entry: await updateEntry(req.user, idParam(req, "id", "Registro"), input) };
  }),
);

entriesRouter.delete(
  "/:id",
  authed(async (req) => {
    await deleteEntry(req.user.id, idParam(req, "id", "Registro"));
    return { ok: true, totalXp: await totalXp(req.user.id) };
  }),
);
