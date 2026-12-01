import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "prisma/config";

// En local las variables viven en el .env de la raíz del monorepo (Prisma 7 ya no lo carga solo).
const rootEnv = fileURLToPath(new URL("../../.env", import.meta.url));
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

// Migraciones: conexión DIRECTA (sin pooler) si existe; en local, el servidor de `npm run db`.
// Se lee sin env() estricto para que `prisma generate` funcione sin base de datos (CI, Vercel).
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: {
    url: process.env.DIRECT_DATABASE_URL ?? process.env.DATABASE_URL ?? "",
    shadowDatabaseUrl: process.env.SHADOW_DATABASE_URL,
  },
});
