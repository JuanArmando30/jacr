/**
 * Cliente Prisma. Producción: Neon (cadena pooled) con el adaptador `pg`. Local: el servidor
 * Postgres de `npm run db`. Pruebas: PGlite en memoria, inyectado con setDb().
 * Se crea de forma perezosa: importar este módulo no abre conexiones.
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "../generated/prisma/client.js";
import { config } from "./config.js";

export { Prisma };
export type Tx = Prisma.TransactionClient;

let client: PrismaClient | null = null;

export function setDb(c: PrismaClient | null) {
  client = c;
}

function getDb(): PrismaClient {
  if (!client) {
    if (!config.databaseUrl) throw new Error("Falta DATABASE_URL (copia .env.example como .env y ejecuta `npm run db`)");
    // En serverless cada instancia abre pocas conexiones: el pooler de Neon reparte el resto
    const adapter = new PrismaPg({ connectionString: config.databaseUrl, max: config.isVercel ? 3 : 10 });
    client = new PrismaClient({ adapter });
  }
  return client;
}

/** Acceso perezoso al cliente: `db.user.findMany(...)`, `db.$transaction(...)`. */
export const db = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const c = getDb();
    const v = Reflect.get(c, prop, c);
    return typeof v === "function" ? v.bind(c) : v;
  },
});

// ───────────── Conversión de tipos ─────────────

/** DATE de Postgres (Prisma lo entrega como medianoche UTC) → "AAAA-MM-DD" */
export function toDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** "AAAA-MM-DD" → Date para columnas @db.Date */
export function fromDay(day: string): Date {
  return new Date(`${day}T00:00:00Z`);
}

export function toNum(d: Prisma.Decimal | number | null | undefined): number | null {
  return d == null ? null : Number(d);
}
