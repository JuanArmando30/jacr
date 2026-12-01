// Aplica las migraciones pendientes durante el build de Vercel, solo en producción.
// DIRECT_DATABASE_URL (conexión directa de Neon, sin "-pooler") solo existe en el entorno Production.
import { execSync } from "node:child_process";

if (process.env.DIRECT_DATABASE_URL && (!process.env.VERCEL || process.env.VERCEL_ENV === "production")) {
  console.log("Aplicando migraciones pendientes…");
  execSync("npx prisma migrate deploy", { stdio: "inherit" });
} else {
  console.log("Sin DIRECT_DATABASE_URL de producción: se omiten las migraciones.");
}
