// Arranque local (en Vercel la app se exporta desde /api/index.ts).
import { createApp } from "./app.js";
import { config } from "./core/config.js";

createApp().listen(config.port, () => {
  console.log(`JACR API escuchando en http://localhost:${config.port}`);
  if (!config.databaseUrl) console.warn("Falta DATABASE_URL: copia .env.example como .env y arranca la base con `npm run db`.");
});
