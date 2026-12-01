import { DEFAULT_TIMEZONE, isValidTimezone } from "../shared.js";

const env = process.env;
const isTest = env.NODE_ENV === "test" || !!env.VITEST;
const isProduction = !isTest && (env.NODE_ENV === "production" || env.VERCEL_ENV === "production" || env.VERCEL_ENV === "preview");

const defaultTimezone = env.DEFAULT_TIMEZONE && isValidTimezone(env.DEFAULT_TIMEZONE) ? env.DEFAULT_TIMEZONE : DEFAULT_TIMEZONE;

export const config = {
  isTest,
  isProduction,
  isVercel: !!env.VERCEL,
  port: Number(env.PORT) || 4100,
  databaseUrl: env.DATABASE_URL ?? "",
  /** Por defecto solo se permite crear la primera cuenta (app personal). */
  allowRegistration: env.ALLOW_REGISTRATION === "true",
  defaultTimezone,
  /** Duración de la sesión (se renueva con el uso) */
  sessionDays: 30,
  /** En producción la cookie usa el prefijo __Host- (exige Secure, path=/ y sin dominio) */
  cookieName: isProduction ? "__Host-jacr_session" : "jacr_session",
};
