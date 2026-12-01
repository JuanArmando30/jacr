/**
 * Gamificación sin presión (DISENO.md §7.4): la XP solo se gana, nunca se pierde por inactividad.
 * Solo se revierte si deshaces un registro. La XP total se calcula sumando activity_events.xp.
 */

export const GAMIFICATION_MODES = ["visible", "subtle", "off"] as const;
export type GamificationMode = (typeof GAMIFICATION_MODES)[number];

/** XP necesaria por nivel del personaje y por nivel de cada atributo (área). */
export const XP_PER_LEVEL = 500;
export const XP_PER_AREA_LEVEL = 250;

/** Reglas de XP por tipo de evento. Las etapas siguientes añaden las suyas. */
export const XP_RULES = {
  /** Primer registro de una métrica en el día; los siguientes del mismo día no suman (evita inflar) */
  "metric.recorded": 5,
  /** Hábito cumplido ese día (meta alcanzada) */
  "habit.completed": 10,
  /** Bono por completar una rutina */
  "routine.completed": 5,
} as const;

export type ActivityType = keyof typeof XP_RULES;

export interface LevelInfo {
  level: number;
  /** XP acumulada dentro del nivel actual */
  inLevel: number;
  /** XP total del nivel (tamaño del tramo) */
  span: number;
  /** XP que falta para el siguiente nivel */
  toNext: number;
}

export function levelFromXp(xp: number, perLevel = XP_PER_LEVEL): LevelInfo {
  const safe = Math.max(0, Math.floor(xp));
  const level = Math.floor(safe / perLevel) + 1;
  const inLevel = safe % perLevel;
  return { level, inLevel, span: perLevel, toNext: perLevel - inLevel };
}
