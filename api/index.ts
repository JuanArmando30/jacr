/**
 * Punto de entrada en Vercel: toda la API (/api/*) la atiende la misma app Express.
 * La interfaz compilada (apps/web/dist) la sirve Vercel como sitio estático.
 */
import { createApp } from "../apps/api/src/app.js";

export default createApp();
