# JACR

**Tu vida como un videojuego, con datos reales.** JACR es un sistema personal de seguimiento: defines qué medir en cada área de tu vida, registras en segundos y ves tu progreso como la evolución de un personaje, sin castigos por los días que no registras.

> Estado: **Etapa 2.1**. Métricas configurables, **hábitos y rutinas**, áreas, etiquetas, XP, línea de tiempo, heatmap de actividad, captura rápida y exportación. Tareas, objetivos, diario, inglés (integración con [EnglishPath](https://github.com/JuanArmando30/EnglishPath)), fitness y analítica llegan en las etapas siguientes ([plan](docs/DISENO.md#9-plan-de-desarrollo-por-etapas)).

## Qué hace

- **Métricas configurables**: número, duración, porcentaje, sí/no, escala o texto. Cada una tiene un propósito escrito, una agregación (suma, promedio, mediana…), una frecuencia, una dirección y una meta opcional. Un día sin registro es un hueco, nunca un cero.
- **Hábitos con rachas flexibles**: diarios, ciertos días o N veces por semana; sí/no, cantidad o duración. Los días de descanso no rompen la racha y la consistencia en 30 días nunca vuelve a cero. Las **rutinas** marcan varios hábitos de un toque.
- **Áreas de vida = atributos del personaje.** Cada registro suma XP a tu nivel y al atributo de su área. La XP nunca se pierde por inactividad, y la gamificación se puede atenuar o apagar.
- **Inicio con datos reales**: lo que toca registrar hoy, el periodo actual frente al anterior, tendencias, heatmap de actividad (hasta un año) y últimos registros.
- **Captura rápida** con la tecla `C`, **paleta de comandos** con `Ctrl/⌘ K` y atajos `G I`, `G H`, `G M`, `G A`. En móvil la captura se abre como hoja inferior.
- **Privacidad**: sesiones revocables en base de datos, contraseñas con argon2id, exportación completa en JSON.

## Arquitectura

```
apps/web      React 19 + Vite + Tailwind 4 + TanStack Query + Radix + cmdk + Recharts
apps/api      Express 5 + Prisma 7 (PostgreSQL) + zod — API REST /api/v1
packages/shared  Esquemas zod, reglas de métricas, XP y fechas: los mismos en cliente y servidor
api/index.ts  Entrada serverless en Vercel
```

Decisiones principales (detalle en [docs/DISENO.md](docs/DISENO.md)):

- **Una sola fuente de verdad**: la XP es la suma de `activity_events.xp` y los resúmenes se calculan desde los registros. No hay contadores que se desincronicen.
- **El tiempo es explícito**: los instantes van en `timestamptz` (UTC) y el "día" de cada registro se guarda como `DATE` local, calculado con tu zona horaria al registrar.
- **Serverless sin estado**: las sesiones y el límite de peticiones viven en Postgres.
- **Seguridad**: cookie `httpOnly` + `SameSite=Lax` (prefijo `__Host-` en producción), comprobación de origen y `Content-Type` en las escrituras, CSP estricta y límite de intentos de acceso.

## Correrlo en local

Requisitos: Node 22.12 o superior. No hace falta Docker.

```bash
npm install
cp .env.example .env          # valores locales, sin secretos
npm run db                    # Postgres local de Prisma (déjalo abierto en otra terminal)
npm run db:migrate            # aplica las migraciones
npm run dev                   # API en :4100 y web en http://localhost:5174
```

La primera cuenta que crees será la única: después el registro se cierra (`ALLOW_REGISTRATION=false`).

Pruebas: `npm test` (la API se prueba contra Postgres embebido en memoria, PGlite, con las migraciones reales).

## Despliegue

Gratis en **Vercel Hobby + Neon Free**. Paso a paso en [docs/DEPLOY.md](docs/DEPLOY.md).

## Licencia

[MIT](LICENSE)
