/**
 * Línea de tiempo y XP. Cada acción relevante se registra como activity_event DENTRO de la misma
 * transacción que la escritura que la origina. La XP total es la suma de activity_events.xp:
 * no hay contador aparte que pueda desincronizarse.
 */
import { db, fromDay, toDay, type Tx } from "../../core/db.js";
import type { EntityType } from "../../generated/prisma/client.js";
import { levelFromXp, XP_PER_AREA_LEVEL, type ActivityDTO, type ActivityType } from "../../shared.js";

export interface ActivityInput {
  userId: string;
  type: ActivityType;
  entityType: EntityType;
  entityId: string;
  areaId: string | null;
  occurredAt: Date;
  localDate: string;
  xp: number;
  summary: string;
  meta?: Record<string, string | number | boolean | null>;
}

export async function recordActivity(tx: Tx, a: ActivityInput) {
  return tx.activityEvent.upsert({
    where: { entityType_entityId_type: { entityType: a.entityType, entityId: a.entityId, type: a.type } },
    create: {
      userId: a.userId,
      type: a.type,
      entityType: a.entityType,
      entityId: a.entityId,
      areaId: a.areaId,
      occurredAt: a.occurredAt,
      localDate: fromDay(a.localDate),
      xp: a.xp,
      summary: a.summary,
      meta: a.meta ?? {},
    },
    update: { summary: a.summary, areaId: a.areaId },
  });
}

export async function removeActivity(tx: Tx, entityType: EntityType, entityIds: string[]) {
  if (entityIds.length === 0) return;
  await tx.activityEvent.deleteMany({ where: { entityType, entityId: { in: entityIds } } });
}

export function toActivityDTO(e: {
  id: string;
  type: string;
  entityType: string;
  entityId: string;
  areaId: string | null;
  occurredAt: Date;
  localDate: Date;
  xp: number;
  summary: string;
}): ActivityDTO {
  return {
    id: e.id,
    type: e.type,
    entityType: e.entityType,
    entityId: e.entityId,
    areaId: e.areaId,
    occurredAt: e.occurredAt.toISOString(),
    localDate: toDay(e.localDate),
    xp: e.xp,
    summary: e.summary,
  };
}

export async function totalXp(userId: string) {
  const r = await db.activityEvent.aggregate({ where: { userId }, _sum: { xp: true } });
  return r._sum.xp ?? 0;
}

/** XP acumulada por área (atributos del personaje). */
export async function xpByArea(userId: string): Promise<Map<string, number>> {
  const rows = await db.activityEvent.groupBy({
    by: ["areaId"],
    where: { userId, areaId: { not: null } },
    _sum: { xp: true },
  });
  return new Map(rows.map((r) => [r.areaId!, r._sum.xp ?? 0]));
}

export function areaLevel(xp: number) {
  return levelFromXp(xp, XP_PER_AREA_LEVEL);
}
