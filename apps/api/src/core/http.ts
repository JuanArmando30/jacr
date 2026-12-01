import type { NextFunction, Request, RequestHandler, Response } from "express";
import { ZodError } from "zod";
import { Prisma } from "./db.js";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export const notFound = (what = "Recurso") => new HttpError(404, `${what} no encontrado`);

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  timezone: string;
  weekStartsOn: 0 | 1;
  preferences: unknown;
}

export interface AuthedRequest extends Request {
  user: AuthUser;
  sessionId: string;
}

/** Envuelve un handler asíncrono: lo que devuelva se envía como JSON. */
export function handler(fn: (req: Request, res: Response) => unknown): RequestHandler {
  return async (req, res, next) => {
    try {
      const out = await fn(req, res);
      if (out !== undefined && !res.headersSent) res.json(out);
    } catch (e) {
      next(e);
    }
  };
}

/** Igual que handler(), para rutas detrás de requireAuth. */
export function authed(fn: (req: AuthedRequest, res: Response) => unknown): RequestHandler {
  return handler((req, res) => fn(req as AuthedRequest, res));
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    return res.status(400).json({
      error: "Datos inválidos",
      fields: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    });
  }
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, details: err.details });
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") return res.status(409).json({ error: "Ya existe un registro con ese nombre" });
    if (err.code === "P2025") return res.status(404).json({ error: "Recurso no encontrado" });
  }
  // JSON malformado (body-parser)
  if (typeof err === "object" && err && "type" in err && (err as { type: string }).type === "entity.parse.failed") {
    return res.status(400).json({ error: "JSON inválido" });
  }
  console.error(err);
  res.status(500).json({ error: "Error interno del servidor" });
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Lee un parámetro de ruta que debe ser UUID; si no lo es, el recurso no existe (404). */
export function idParam(req: Request, name = "id", what = "Recurso"): string {
  const v = String(req.params[name] ?? "");
  if (!UUID_RE.test(v)) throw notFound(what);
  return v.toLowerCase();
}
