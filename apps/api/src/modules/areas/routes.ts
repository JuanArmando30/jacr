import { Router } from "express";
import { z } from "zod";
import { db } from "../../core/db.js";
import { authed, idParam, notFound } from "../../core/http.js";
import { AreaInput, AreaUpdate, type AreaDTO } from "../../shared.js";
import { xpByArea } from "../activity/service.js";

type AreaRow = { id: string; name: string; attribute: string | null; icon: string | null; order: number; archivedAt: Date | null };

export function toAreaDTO(a: AreaRow, xp = 0): AreaDTO {
  return { id: a.id, name: a.name, attribute: a.attribute, icon: a.icon, order: a.order, archived: !!a.archivedAt, xp };
}

export async function listAreas(userId: string): Promise<AreaDTO[]> {
  const [rows, xp] = await Promise.all([
    db.area.findMany({ where: { userId }, orderBy: [{ order: "asc" }, { createdAt: "asc" }] }),
    xpByArea(userId),
  ]);
  return rows.map((a) => toAreaDTO(a, xp.get(a.id) ?? 0));
}

export const areasRouter = Router();

areasRouter.get("/", authed(async (req) => ({ areas: await listAreas(req.user.id) })));

areasRouter.post(
  "/",
  authed(async (req, res) => {
    const input = AreaInput.parse(req.body);
    const count = await db.area.count({ where: { userId: req.user.id } });
    const area = await db.area.create({
      data: { userId: req.user.id, name: input.name, attribute: input.attribute ?? null, icon: input.icon ?? null, order: input.order ?? count },
    });
    res.status(201);
    return { area: toAreaDTO(area) };
  }),
);

/** Alta de varias áreas a la vez (las sugerencias del primer uso). Ignora las que ya existen. */
areasRouter.post(
  "/bulk",
  authed(async (req, res) => {
    const { areas } = z.object({ areas: z.array(AreaInput).min(1).max(12) }).parse(req.body);
    const start = await db.area.count({ where: { userId: req.user.id } });
    await db.area.createMany({
      data: areas.map((a, i) => ({ userId: req.user.id, name: a.name, attribute: a.attribute ?? null, icon: a.icon ?? null, order: start + i })),
      skipDuplicates: true,
    });
    res.status(201);
    return { areas: await listAreas(req.user.id) };
  }),
);

areasRouter.patch(
  "/:id",
  authed(async (req) => {
    const id = idParam(req, "id", "Área");
    const input = AreaUpdate.parse(req.body);
    const found = await db.area.findFirst({ where: { id, userId: req.user.id } });
    if (!found) throw notFound("Área");
    const area = await db.area.update({
      where: { id },
      data: {
        name: input.name,
        attribute: input.attribute,
        icon: input.icon,
        order: input.order,
        archivedAt: input.archived === undefined ? undefined : input.archived ? (found.archivedAt ?? new Date()) : null,
      },
    });
    return { area: toAreaDTO(area) };
  }),
);

/** Borrar un área no borra sus métricas ni su historial: quedan "sin área". */
areasRouter.delete(
  "/:id",
  authed(async (req) => {
    const id = idParam(req, "id", "Área");
    const found = await db.area.findFirst({ where: { id, userId: req.user.id } });
    if (!found) throw notFound("Área");
    await db.$transaction([
      db.activityEvent.updateMany({ where: { userId: req.user.id, areaId: id }, data: { areaId: null } }),
      db.area.delete({ where: { id } }),
    ]);
    return { ok: true };
  }),
);
