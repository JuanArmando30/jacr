import { Router } from "express";
import { db, type Tx } from "../../core/db.js";
import { authed, idParam, notFound } from "../../core/http.js";
import type { EntityType } from "../../generated/prisma/client.js";
import { TagInput, type TagDTO } from "../../shared.js";

/** Reemplaza las etiquetas de una entidad (crea las que no existan). */
export async function setTags(tx: Tx, userId: string, entityType: EntityType, entityId: string, names: string[]) {
  const unique = [...new Set(names)];
  await tx.tagging.deleteMany({ where: { entityType, entityId, tag: { userId } } });
  if (unique.length === 0) return;
  await tx.tag.createMany({ data: unique.map((name) => ({ userId, name })), skipDuplicates: true });
  const tags = await tx.tag.findMany({ where: { userId, name: { in: unique } } });
  await tx.tagging.createMany({ data: tags.map((t) => ({ tagId: t.id, entityType, entityId })), skipDuplicates: true });
}

/** Etiquetas por entidad, para un lote de entidades del mismo tipo. */
export async function tagsFor(entityType: EntityType, entityIds: string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (entityIds.length === 0) return out;
  const rows = await db.tagging.findMany({ where: { entityType, entityId: { in: entityIds } }, include: { tag: true }, orderBy: { tag: { name: "asc" } } });
  for (const r of rows) out.set(r.entityId, [...(out.get(r.entityId) ?? []), r.tag.name]);
  return out;
}

export async function removeTaggings(tx: Tx, entityType: EntityType, entityIds: string[]) {
  if (entityIds.length) await tx.tagging.deleteMany({ where: { entityType, entityId: { in: entityIds } } });
}

export const tagsRouter = Router();

tagsRouter.get(
  "/",
  authed(async (req) => {
    const rows = await db.tag.findMany({ where: { userId: req.user.id }, include: { _count: { select: { taggings: true } } }, orderBy: { name: "asc" } });
    const tags: TagDTO[] = rows.map((t) => ({ id: t.id, name: t.name, uses: t._count.taggings }));
    return { tags };
  }),
);

tagsRouter.post(
  "/",
  authed(async (req, res) => {
    const { name } = TagInput.parse(req.body);
    const tag = await db.tag.create({ data: { userId: req.user.id, name } });
    res.status(201);
    return { tag: { id: tag.id, name: tag.name, uses: 0 } satisfies TagDTO };
  }),
);

tagsRouter.patch(
  "/:id",
  authed(async (req) => {
    const id = idParam(req, "id", "Etiqueta");
    const { name } = TagInput.parse(req.body);
    const found = await db.tag.findFirst({ where: { id, userId: req.user.id } });
    if (!found) throw notFound("Etiqueta");
    const tag = await db.tag.update({ where: { id }, data: { name } });
    return { tag: { id: tag.id, name: tag.name } };
  }),
);

tagsRouter.delete(
  "/:id",
  authed(async (req) => {
    const id = idParam(req, "id", "Etiqueta");
    const { count } = await db.tag.deleteMany({ where: { id, userId: req.user.id } });
    if (!count) throw notFound("Etiqueta");
    return { ok: true };
  }),
);
