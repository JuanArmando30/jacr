/**
 * Utilidades de prueba: Postgres embebido (PGlite) en memoria con las migraciones reales
 * de prisma/migrations, y un cliente HTTP con su propia cookie de sesión.
 */
import { readdirSync, readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { PrismaPGlite } from "pglite-prisma-adapter";
import { createApp } from "../app.js";
import { setDb } from "../core/db.js";
import { PrismaClient } from "../generated/prisma/client.js";

const migrationsDir = fileURLToPath(new URL("../../prisma/migrations", import.meta.url));

export async function createTestDb() {
  const pg = new PGlite();
  for (const dir of readdirSync(migrationsDir).filter((d) => !d.endsWith(".toml")).sort()) {
    await pg.exec(readFileSync(`${migrationsDir}/${dir}/migration.sql`, "utf8"));
  }
  const prisma = new PrismaClient({ adapter: new PrismaPGlite(pg) });
  setDb(prisma);
  return { prisma, close: async () => { await prisma.$disconnect(); await pg.close(); setDb(null); } };
}

export async function startServer() {
  const server: Server = await new Promise((resolve) => {
    const s = createApp().listen(0, () => resolve(s));
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { base, close: () => new Promise<void>((r) => server.close(() => r())) };
}

export interface Res<T = any> {
  status: number;
  body: T;
  headers: Headers;
}

/** Cliente con "tarro" de cookies propio: cada instancia es un navegador distinto. */
export class Client {
  cookie = "";
  constructor(private base: string) {}

  async req<T = any>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Res<T>> {
    const res = await fetch(this.base + path, {
      method,
      headers: {
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
        ...(this.cookie ? { cookie: this.cookie } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    });
    const set = res.headers.getSetCookie();
    for (const c of set) {
      const [pair] = c.split(";");
      const [name, value] = pair.split("=");
      if (name.includes("jacr_session")) this.cookie = value ? `${name}=${value}` : "";
    }
    const text = await res.text();
    let parsed: unknown = text;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {}
    return { status: res.status, body: parsed as T, headers: res.headers };
  }

  get = <T = any>(p: string) => this.req<T>("GET", p);
  post = <T = any>(p: string, b: unknown = {}) => this.req<T>("POST", p, b);
  patch = <T = any>(p: string, b: unknown) => this.req<T>("PATCH", p, b);
  del = <T = any>(p: string) => this.req<T>("DELETE", p);
}
