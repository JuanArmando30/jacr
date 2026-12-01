import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5174,
    // En local la API corre en otro puerto; el navegador solo ve un origen (como en producción)
    proxy: { "/api": { target: `http://localhost:${process.env.PORT ?? 4100}`, changeOrigin: false } },
  },
  build: { sourcemap: false, chunkSizeWarningLimit: 600 },
});
