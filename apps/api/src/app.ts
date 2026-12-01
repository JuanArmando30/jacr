import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cookieParser from "cookie-parser";
import express, { Router } from "express";
import helmet from "helmet";
import { requireAuth, sameOriginOnly } from "./core/auth.js";
import { config } from "./core/config.js";
import { db } from "./core/db.js";
import { errorHandler, HttpError } from "./core/http.js";
import { limiter } from "./core/rateLimit.js";
import { areasRouter } from "./modules/areas/routes.js";
import { authRouter, meRouter } from "./modules/auth/routes.js";
import { activityRouter, dashboardRouter } from "./modules/dashboard/routes.js";
import { exportRouter } from "./modules/export/routes.js";
import { habitsRouter, routinesRouter } from "./modules/habits/routes.js";
import { entriesRouter, metricsRouter } from "./modules/metrics/routes.js";
import { tagsRouter } from "./modules/tags/routes.js";

const webDist = fileURLToPath(new URL("../../web/dist", import.meta.url));

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  // Detrás del proxy de Vercel: la IP real del cliente (para el límite de peticiones)
  if (config.isVercel || process.env.TRUST_PROXY) app.set("trust proxy", Number(process.env.TRUST_PROXY) || 1);
  app.use(helmet());
  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());

  app.get("/api/health", async (_req, res) => {
    try {
      await db.$queryRaw`SELECT 1`;
      res.json({ ok: true, db: true });
    } catch {
      res.status(503).json({ ok: false, db: false });
    }
  });

  const v1 = Router();
  v1.use(limiter("api", 60_000, 300, "Demasiadas peticiones. Espera un momento."));
  v1.use(sameOriginOnly);
  v1.use("/auth", authRouter);
  v1.use("/me", meRouter);
  // Todo lo demás requiere sesión
  v1.use(requireAuth);
  v1.use("/areas", areasRouter);
  v1.use("/tags", tagsRouter);
  v1.use("/metrics", metricsRouter);
  v1.use("/entries", entriesRouter);
  v1.use("/habits", habitsRouter);
  v1.use("/routines", routinesRouter);
  v1.use("/dashboard", dashboardRouter);
  v1.use("/activity", activityRouter);
  v1.use("/export", exportRouter);
  app.use("/api/v1", v1);
  app.use("/api", (_req, _res, next) => next(new HttpError(404, "Ruta no encontrada")));

  // Fuera de Vercel (p. ej. `npm start` tras compilar) la API también sirve la interfaz compilada
  if (!config.isVercel && fs.existsSync(path.join(webDist, "index.html"))) {
    app.use(express.static(webDist, { index: false }));
    app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(webDist, "index.html")));
  }
  app.use(errorHandler);
  return app;
}
