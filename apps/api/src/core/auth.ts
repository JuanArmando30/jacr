/**
 * Autenticación con sesiones en base de datos (revocables) y cookie httpOnly.
 * El token solo existe en la cookie; en la base se guarda su SHA-256.
 */
import { createHash, randomBytes } from "node:crypto";
import { hash, verify } from "@node-rs/argon2";
import type { CookieOptions, RequestHandler, Response } from "express";
import { config } from "./config.js";
import { db } from "./db.js";
import { HttpError, type AuthedRequest } from "./http.js";

// Parámetros recomendados por OWASP para argon2id (19 MiB, 2 iteraciones)
// algorithm 2 = Argon2id (el enum de la librería es "const enum" y no se puede importar con isolatedModules)
const ARGON = { algorithm: 2 as const, memoryCost: 19_456, timeCost: 2, parallelism: 1 };

export function hashPassword(password: string) {
  return hash(password, ARGON);
}

// Hash de una contraseña aleatoria: se verifica contra él cuando el correo no existe,
// para que la respuesta tarde lo mismo y no revele qué correos están registrados.
let dummyHash: Promise<string> | null = null;

export async function verifyPassword(stored: string | null, password: string): Promise<boolean> {
  if (!stored) {
    dummyHash ??= hash(randomBytes(16).toString("hex"), ARGON);
    await verify(await dummyHash, password).catch(() => false);
    return false;
  }
  return verify(stored, password).catch(() => false);
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const DAY = 86_400_000;
/** Cada cuánto se renueva la caducidad de una sesión en uso (evita escribir en cada petición) */
const TOUCH_EVERY = 3_600_000;

function cookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: config.isProduction,
    sameSite: "lax",
    path: "/",
    maxAge: config.sessionDays * DAY,
  };
}

export async function startSession(res: Response, userId: string, userAgent?: string) {
  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  // Limpieza oportunista de sesiones caducadas de este usuario
  await db.session.deleteMany({ where: { userId, expiresAt: { lt: new Date(now) } } });
  const session = await db.session.create({
    data: {
      userId,
      tokenHash: sha256(token),
      userAgent: userAgent?.slice(0, 200) ?? null,
      expiresAt: new Date(now + config.sessionDays * DAY),
    },
  });
  res.cookie(config.cookieName, token, cookieOptions());
  return session;
}

export function clearSessionCookie(res: Response) {
  const { maxAge: _maxAge, ...opts } = cookieOptions();
  res.clearCookie(config.cookieName, opts);
}

export async function endSession(token: string | undefined) {
  if (token) await db.session.deleteMany({ where: { tokenHash: sha256(token) } });
}

export const requireAuth: RequestHandler = async (req, res, next) => {
  try {
    const token: string | undefined = req.cookies?.[config.cookieName];
    if (!token) throw new HttpError(401, "No has iniciado sesión");
    const session = await db.session.findUnique({ where: { tokenHash: sha256(token) }, include: { user: true } });
    const now = Date.now();
    if (!session || session.expiresAt.getTime() <= now) {
      if (session) await db.session.delete({ where: { id: session.id } }).catch(() => {});
      clearSessionCookie(res);
      throw new HttpError(401, "Tu sesión expiró. Vuelve a iniciar sesión.");
    }
    if (now - session.lastUsedAt.getTime() > TOUCH_EVERY) {
      await db.session.update({
        where: { id: session.id },
        data: { lastUsedAt: new Date(now), expiresAt: new Date(now + config.sessionDays * DAY) },
      });
      res.cookie(config.cookieName, token, cookieOptions());
    }
    const u = session.user;
    const r = req as AuthedRequest;
    r.sessionId = session.id;
    r.user = {
      id: u.id,
      name: u.name,
      email: u.email,
      timezone: u.timezone,
      weekStartsOn: u.weekStartsOn === 0 ? 0 : 1,
      preferences: u.preferences,
    };
    next();
  } catch (e) {
    next(e);
  }
};

/**
 * Defensa CSRF complementaria a SameSite=Lax: las peticiones que modifican datos deben venir
 * del mismo origen y en JSON (un formulario HTML de otro sitio no puede enviar application/json).
 */
export const sameOriginOnly: RequestHandler = (req, _res, next) => {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  if (req.get("sec-fetch-site") === "cross-site") return next(new HttpError(403, "Origen no permitido"));
  const origin = req.get("origin");
  if (origin) {
    let host: string;
    try {
      host = new URL(origin).host;
    } catch {
      return next(new HttpError(403, "Origen no permitido"));
    }
    if (host !== req.get("host")) return next(new HttpError(403, "Origen no permitido"));
  }
  const len = Number(req.get("content-length") ?? 0);
  if (len > 0 && !req.is("application/json")) return next(new HttpError(415, "Envía los datos como JSON"));
  next();
};
