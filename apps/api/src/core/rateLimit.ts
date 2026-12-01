import rateLimit, { type ClientRateLimitInfo, type Options, type Store } from "express-rate-limit";
import { db } from "./db.js";

/**
 * Almacén de express-rate-limit en Postgres. En serverless cada instancia tiene su propia
 * memoria, así que un contador en memoria no limitaría nada.
 */
export class PostgresRateLimitStore implements Store {
  windowMs = 60_000;
  localKeys = false;
  constructor(public prefix: string) {}

  init(options: Options) {
    this.windowMs = options.windowMs;
  }

  private key(k: string) {
    return `${this.prefix}:${k}`;
  }

  async increment(key: string): Promise<ClientRateLimitInfo> {
    const rows = await db.$queryRaw<{ hits: number; reset_at: Date }[]>`
      INSERT INTO rate_limits (key, hits, reset_at)
      VALUES (${this.key(key)}, 1, now() + make_interval(secs => ${this.windowMs / 1000}::float8))
      ON CONFLICT (key) DO UPDATE SET
        hits = CASE WHEN rate_limits.reset_at <= now() THEN 1 ELSE rate_limits.hits + 1 END,
        reset_at = CASE WHEN rate_limits.reset_at <= now() THEN excluded.reset_at ELSE rate_limits.reset_at END
      RETURNING hits, reset_at`;
    // Limpieza ocasional de contadores vencidos
    if (Math.random() < 0.01) await db.rateLimit.deleteMany({ where: { resetAt: { lt: new Date() } } });
    return { totalHits: Number(rows[0].hits), resetTime: new Date(rows[0].reset_at) };
  }

  async decrement(key: string) {
    await db.$executeRaw`UPDATE rate_limits SET hits = GREATEST(0, hits - 1) WHERE key = ${this.key(key)}`;
  }

  async resetKey(key: string) {
    await db.rateLimit.deleteMany({ where: { key: this.key(key) } });
  }
}

export function limiter(prefix: string, windowMs: number, limit: number, message: string) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    store: new PostgresRateLimitStore(prefix),
    message: { error: message },
  });
}
