import { Router } from "express";
import { clearSessionCookie, endSession, hashPassword, requireAuth, startSession, verifyPassword } from "../../core/auth.js";
import { config } from "../../core/config.js";
import { db } from "../../core/db.js";
import { authed, handler, HttpError, idParam } from "../../core/http.js";
import { limiter } from "../../core/rateLimit.js";
import { ChangePasswordInput, LoginInput, Preferences, ProfileUpdate, RegisterInput, type SessionDTO, type UserDTO } from "../../shared.js";

type UserRow = { id: string; name: string; email: string; timezone: string; weekStartsOn: number; preferences: unknown; createdAt: Date };

export function toUserDTO(u: UserRow): UserDTO {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    timezone: u.timezone,
    weekStartsOn: u.weekStartsOn === 0 ? 0 : 1,
    preferences: Preferences.parse(u.preferences ?? {}),
    createdAt: u.createdAt.toISOString(),
  };
}

async function registrationOpen() {
  if (config.allowRegistration) return true;
  return (await db.user.count()) === 0;
}

export const authRouter = Router();
const authLimiter = limiter("auth", 15 * 60_000, 20, "Demasiados intentos. Espera unos minutos.");

authRouter.get(
  "/status",
  handler(async () => ({ registrationOpen: await registrationOpen() })),
);

authRouter.post(
  "/register",
  authLimiter,
  handler(async (req, res) => {
    const input = RegisterInput.parse(req.body);
    if (!(await registrationOpen())) throw new HttpError(403, "El registro está cerrado: esta es una app personal.");
    const exists = await db.user.findUnique({ where: { email: input.email } });
    if (exists) throw new HttpError(409, "Ya existe una cuenta con ese correo");
    const user = await db.user.create({
      data: {
        name: input.name,
        email: input.email,
        passwordHash: await hashPassword(input.password),
        timezone: input.timezone ?? config.defaultTimezone,
        preferences: Preferences.parse({}),
      },
    });
    await startSession(res, user.id, req.get("user-agent"));
    res.status(201);
    return { user: toUserDTO(user) };
  }),
);

authRouter.post(
  "/login",
  authLimiter,
  handler(async (req, res) => {
    const input = LoginInput.parse(req.body);
    const user = await db.user.findUnique({ where: { email: input.email } });
    const ok = await verifyPassword(user?.passwordHash ?? null, input.password);
    if (!user || !ok) throw new HttpError(401, "Correo o contraseña incorrectos");
    await startSession(res, user.id, req.get("user-agent"));
    return { user: toUserDTO(user) };
  }),
);

authRouter.post(
  "/logout",
  handler(async (req, res) => {
    await endSession(req.cookies?.[config.cookieName]);
    clearSessionCookie(res);
    return { ok: true };
  }),
);

// ───────────── Perfil y sesiones (requieren sesión) ─────────────

export const meRouter = Router();
meRouter.use(requireAuth);

meRouter.get(
  "/",
  authed(async (req) => {
    const user = await db.user.findUniqueOrThrow({ where: { id: req.user.id } });
    return { user: toUserDTO(user) };
  }),
);

meRouter.patch(
  "/",
  authed(async (req) => {
    const input = ProfileUpdate.parse(req.body);
    const current = await db.user.findUniqueOrThrow({ where: { id: req.user.id } });
    const preferences = input.preferences
      ? Preferences.parse({ ...Preferences.parse(current.preferences ?? {}), ...input.preferences })
      : undefined;
    const user = await db.user.update({
      where: { id: req.user.id },
      data: {
        name: input.name,
        timezone: input.timezone,
        weekStartsOn: input.weekStartsOn,
        preferences,
      },
    });
    return { user: toUserDTO(user) };
  }),
);

meRouter.post(
  "/password",
  limiter("password", 15 * 60_000, 10, "Demasiados intentos. Espera unos minutos."),
  authed(async (req) => {
    const input = ChangePasswordInput.parse(req.body);
    const user = await db.user.findUniqueOrThrow({ where: { id: req.user.id } });
    if (!(await verifyPassword(user.passwordHash, input.currentPassword))) throw new HttpError(400, "La contraseña actual no es correcta");
    await db.$transaction([
      db.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(input.newPassword) } }),
      // Cambiar la contraseña cierra todas las demás sesiones
      db.session.deleteMany({ where: { userId: user.id, id: { not: req.sessionId } } }),
    ]);
    return { ok: true };
  }),
);

meRouter.get(
  "/sessions",
  authed(async (req) => {
    const rows = await db.session.findMany({
      where: { userId: req.user.id, expiresAt: { gt: new Date() } },
      orderBy: { lastUsedAt: "desc" },
    });
    const sessions: SessionDTO[] = rows.map((s) => ({
      id: s.id,
      userAgent: s.userAgent,
      createdAt: s.createdAt.toISOString(),
      lastUsedAt: s.lastUsedAt.toISOString(),
      current: s.id === req.sessionId,
    }));
    return { sessions };
  }),
);

meRouter.delete(
  "/sessions/:id",
  authed(async (req) => {
    await db.session.deleteMany({ where: { id: idParam(req, "id", "Sesión"), userId: req.user.id } });
    return { ok: true };
  }),
);

meRouter.post(
  "/sessions/revoke-others",
  authed(async (req) => {
    const { count } = await db.session.deleteMany({ where: { userId: req.user.id, id: { not: req.sessionId } } });
    return { ok: true, revoked: count };
  }),
);
