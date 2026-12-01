# JACR: documento de diseño (v0.1)

> Sistema personal de auto-seguimiento. Este documento se presenta **antes de escribir código**. Las decisiones marcadas con ❓ están pendientes de tu confirmación.

---

## 0. Análisis de la carpeta y de EnglishPath

La carpeta `Proyectos/` contiene un único proyecto: **`App de ingles/`** (nombre interno **EnglishPath**). Esto es lo que se encontró al revisar su código, y es lo que condiciona el diseño de JACR:

| Aspecto | Situación actual | Implicación para JACR |
|---|---|---|
| Stack | Monorepo npm workspaces. React 19, Vite 8, Tailwind 4 y Recharts 3 en el cliente. Express 5, zod 4 y TypeScript en el servidor | JACR usa la misma familia de tecnologías: un solo modelo mental y patrones reutilizables |
| Base de datos | SQLite nativo (`node:sqlite`), con migraciones propias en `server/src/db/database.ts` | Es otra base de datos y está en otro host, así que JACR **no** la lee directamente |
| Punto único de registro | Casi toda actividad pasa por `recordActivity()` (`server/src/services/activity.ts`): lecturas, listening, gramática, writing, speaking, quizzes de vocabulario y secciones de examen | Es el lugar ideal para emitir eventos hacia JACR |
| Excepciones | El repaso de tarjetas de vocabulario (`routes/vocabulary.ts:69`) inserta en `attempts` **sin pasar** por `recordActivity`. Los cambios de nivel (`level_history`) se insertan en 3 lugares y las evaluaciones (`evaluations`) en 2 | Hay que engancharlos uno por uno, o centralizarlos en helpers |
| Autenticación | JWT en una cookie httpOnly `SameSite=Strict`. No hay tokens de API | No sirve para que otro servidor consulte datos. Hace falta un mecanismo de integración propio |
| Fechas | `datetime('now')` de SQLite guarda UTC **sin** zona (`2026-11-20 15:04:05`). Las rachas se calculan con `'localtime'` del servidor | Hay que convertir a ISO-8601 con `Z` al enviar. JACR calcula los días con **tu** zona horaria |
| Datos actuales | 1 usuario, 0 intentos, 1 evaluación y 5 cambios de nivel | Aún no hay historial que migrar. Es buen momento para adaptar la app antes de publicarla |
| Despliegue | Dockerfile listo. Requiere disco persistente (SQLite) y HTTPS (micrófono y cookie `Secure`) | Puede convivir con JACR en el mismo proveedor |

**Problemas detectados que conviene corregir antes de publicar EnglishPath:**

1. ⚠️ `server/.env` define `ANTHROPIC_API_KEY`, pero el código (`services/llm.ts`, `config.ts`) usa **Groq** y lee `GROQ_API_KEY`. Con ese `.env`, **todas las funciones de IA están desactivadas**.
2. ⚠️ Ningún proyecto está bajo control de versiones (git).
3. ⚠️ Los proyectos viven dentro de **OneDrive**. Sincronizar `node_modules` y los archivos SQLite en uso (`.db`, `-wal`, `-shm`) puede corromper la base de datos y ralentizar mucho el equipo. Se recomienda excluir `node_modules` y `server/data` de la sincronización, o mover el código a una carpeta fuera de OneDrive y respaldarlo con git.
4. El tutor de IA no genera `attempts`, así que su tiempo de uso no cuenta como estudio. Hay que decidir si debe contar (ver §5).

---

## 1. Arquitectura propuesta

### 1.1 Decisión de stack (y por qué)

| Capa | Elección | Justificación | Descartado |
|---|---|---|---|
| Frontend | **React 19 + Vite + TypeScript (SPA)** | Es una app privada detrás de login: no necesita SEO ni SSR. Una SPA es más simple de desplegar y es el mismo stack que EnglishPath | Next.js: SSR y RSC añaden complejidad sin beneficio en un panel privado. Además, mezclar el backend en route handlers dificulta separar los workers y los webhooks |
| Estado del servidor | **TanStack Query** | Caché, reintentos y **actualizaciones optimistas**: marcar un hábito se ve al instante | Redux: demasiado para estado que vive en el servidor |
| Formularios | **react-hook-form + zod** | Los mismos esquemas zod validan en el cliente y en el servidor (paquete `shared`) | — |
| Estilos | **Tailwind CSS 4 + tokens CSS** | Tokens para el modo claro/oscuro, como ya se hace en EnglishPath | CSS puro: más lento de mantener en consistencia |
| Componentes | **Radix UI primitives** (con el patrón shadcn) + **cmdk** + **lucide** | Accesibilidad (foco, teclado, ARIA) resuelta. `cmdk` es la paleta de comandos estilo Linear | Librerías "todo en uno" (MUI): estética difícil de controlar |
| Gráficas | **Recharts** | Suficiente para series temporales, barras y áreas, y ya lo conoces. El heatmap de actividad se dibuja como SVG propio | D3 directo: más código para el mismo resultado |
| Backend | **Node 24 LTS + Express 5 + zod** (API REST `/api/v1`) | Mismo patrón que EnglishPath (`authed()`, `HttpError`, `errorHandler`). Probado y simple | Fastify/Hono: válidos, pero no aportan lo suficiente para justificar otro patrón |
| ORM | **Prisma** | Migraciones versionadas, tipos generados y relaciones claras. Para lo que Prisma no cubre (búsqueda de texto, vectores, agregaciones) se usa `$queryRaw` tipado | Drizzle: buena opción, pero pediste Prisma y encaja bien |
| Base de datos | **PostgreSQL 17** | Modelo relacional con integridad referencial, `timestamptz`, `JSONB` para la configuración flexible, **búsqueda full-text** nativa, `pg_trgm` para búsqueda difusa y **pgvector** para la búsqueda semántica (etapa 7) sin otro servicio | MongoDB: tus datos son muy relacionales (objetivo ↔ tareas ↔ hábitos ↔ diario). MySQL: no tiene pgvector ni una búsqueda de texto tan buena. SQLite: limita la concurrencia de los workers y obliga a gestionar un disco |
| Autenticación | **Sesiones en base de datos + cookie httpOnly**, contraseñas con **argon2id** | Las sesiones se pueden **revocar** (cerrar sesión en otros dispositivos), algo que un JWT no permite. Son datos personales sensibles. TOTP 2FA es opcional en la etapa 1+ | Auth de terceros (Clerk, Auth0): dependencia externa para un solo usuario |
| Tareas programadas | **Vercel Cron** (1 vez al día en el plan gratuito) + **GitHub Actions** programadas | El hosting gratuito es *serverless*, sin procesos permanentes: los jobs se disparan por HTTP. El resumen semanal, el snapshot diario y los backups caben en una ejecución diaria | pg-boss/BullMQ: requieren un proceso siempre encendido (se pueden retomar si algún día se pasa a un VPS) |
| Pruebas | **Vitest** (unitarias + API contra un Postgres de prueba) y **Playwright** (flujos e2e críticos) | Cada etapa debe quedar "funcional y probada" | — |

### 1.2 Vista general

```
┌──────────────────────── Navegador (desktop / móvil, PWA) ────────────────────────┐
│ React 19 · Router · TanStack Query · Tailwind 4 · Radix · cmdk · Recharts        │
└───────────────┬──────────────────────────────────────────────────────────────────┘
                │ HTTPS · JSON · cookie de sesión httpOnly (SameSite=Lax, Secure)
┌───────────────▼──────────────────────── JACR API (Express 5 + TS) ───────────────┐
│ core/     config · db (Prisma) · auth · errors · validation · time (TZ) · events │
│ modules/  auth · areas · tags · links · activity · metrics · gamification ·      │
│           dashboard · tasks · projects · goals · habits · routines · journal ·   │
│           notes · search · english · integrations · fitness · analytics ·        │
│           export · insights                                                       │
│ jobs/     (Vercel Cron) daily-rollup · weekly-summary · integration-reprocess    │
└───────┬──────────────────────────────────────────────────────▲──────────────────┘
        │ Prisma / SQL                                          │ Webhooks firmados (HMAC)
┌───────▼──────────────┐                           ┌────────────┴──────────────────┐
│ PostgreSQL 17        │                           │ EnglishPath (Express+SQLite)  │
│ + pg_trgm + unaccent │                           │ + outbox de eventos (nuevo)   │
│ + pgvector (etapa 7) │                           └───────────────────────────────┘
└──────────────────────┘
```

### 1.3 Principios de arquitectura

1. **Una sola fuente de verdad por dato.** Un entrenamiento vive en `workouts`. Los "km recorridos" **se calculan** a partir de él y no se copian en otra tabla (ver §3.3, métricas calculadas).
2. **Bus de eventos de dominio interno.** Cada acción relevante (`habit.completed`, `workout.logged`, `english.session.recorded`…) se emite **dentro de la misma transacción** que la escritura. Sus *handlers* actualizan la línea de tiempo (`activity_events`), la XP, los hábitos auto-completables y los logros. Así se conectan los módulos sin acoplarlos.
3. **Módulos verticales.** Cada módulo tiene `routes.ts` (HTTP), `service.ts` (reglas), `schemas.ts` (zod, en `shared`) y `queries.ts` (lecturas complejas). Ningún módulo toca las tablas de otro: usa su servicio o un evento.
4. **Multiusuario desde el diseño, monousuario en la práctica.** Todas las tablas llevan `user_id` y todas las consultas filtran por él. El registro se desactiva tras crear tu cuenta (`ALLOW_REGISTRATION=false`).
5. **El tiempo es explícito.** Los instantes se guardan como `timestamptz` (UTC). Los "días" (de hábito, de diario, de racha) se guardan como `date` local, calculada con la zona horaria del usuario en el momento del registro. Viajar o cambiar de huso no reescribe el pasado.
6. **La ausencia de dato no es un cero.** Un día sin registro se muestra como "sin datos" (hueco), nunca como fracaso. Esto aplica a gráficas, rachas y promedios.

### 1.4 Despliegue gratuito (decidido)

**Vercel Hobby + Neon Free, para ambas apps.** Límites verificados en noviembre de 2026; conviene revisarlos de nuevo al desplegar.

| Pieza | Servicio | Lo que da gratis | Por qué |
|---|---|---|---|
| Frontend + API de JACR | **Vercel Hobby** | Sitio estático + la API Express como Vercel Function (máx. 300 s por ejecución), HTTPS, deploy automático desde GitHub y subdominio `*.vercel.app`. Uso personal y no comercial | No se duerme como Render (allí despertar tarda alrededor de 1 minuto). El arranque en frío de una función dura menos de un segundo |
| Base de datos de JACR | **Neon Free** (proyecto 1) | Postgres de 1 GB por proyecto y 100 horas de cómputo al mes. Se suspende tras 5 min sin uso y despierta en milisegundos | Para una persona sobra: 1 GB son años de registros |
| EnglishPath | **Vercel Hobby** (otro proyecto) + **Neon Free** (proyecto 2) | Igual que JACR | Requiere adaptarla (ver §6.3) |
| Audios de Speaking | **En Postgres (`bytea`) con retención** (implementado) | Solo los 5 más recientes por ejercicio y hasta unos 3 min por grabación | Se mantiene privado, sin otra cuenta ni servicio, y cabe en 1 GB. Vercel Blob queda como opción si algún día hace falta más |
| Jobs | **Vercel Cron** (1 vez al día) + **GitHub Actions** | Snapshot diario, resumen semanal y backup | No hay procesos permanentes |
| Backups | GitHub Actions → `pg_dump` **cifrado con GPG** → artefacto del workflow (14 días) (implementado) | Copia diaria fuera de Neon | Neon Free solo guarda un historial corto. El cifrado es obligatorio porque los artefactos de un repositorio público son descargables |

**Consecuencias de ser *serverless*** (se aplican desde el diseño):

- **Nada de estado en memoria.** Cada petición puede caer en una instancia distinta.
- **El rate limit vive en Postgres.** La versión en memoria no sirve entre instancias.
- **La integración es sincrónica:** el webhook se procesa dentro de la misma petición. Son eventos pequeños, así que es rápido.
- **El dispatcher del outbox de EnglishPath** se ejecuta justo después de cada escritura (*fire-and-forget*). Un cron diario reintenta los eventos pendientes. Además, JACR puede pedir una "reconciliación" bajo demanda.

**Alternativas descartadas:**

- *Render free*: se duerme y borra el disco.
- *Koyeb*: su capa gratuita es incierta desde 2026.
- *Oracle Always Free*: un VM gratis 24/7, pero casi nunca hay capacidad y exige administrarlo tú.
- *Tu PC con Cloudflare Tunnel*: la app solo está disponible con el PC encendido.

**Dominio:** al principio, `jacr-<algo>.vercel.app` (gratis). Más adelante se puede añadir un dominio propio sin cambiar nada del código.

---

## 2. Estructura de módulos

### 2.1 Repositorio

```
JACR/
├── apps/
│   ├── api/
│   │   ├── prisma/            schema.prisma · migrations/ · seed.ts
│   │   └── src/
│   │       ├── core/          config · db · auth · errors · http · time · events · crypto
│   │       ├── modules/
│   │       │   ├── auth/ users/ areas/ tags/ links/
│   │       │   ├── activity/      línea de tiempo unificada
│   │       │   ├── metrics/       definiciones, registros, calculadoras, series
│   │       │   ├── gamification/  XP, niveles, logros
│   │       │   ├── dashboard/
│   │       │   ├── tasks/ projects/ goals/
│   │       │   ├── habits/ routines/
│   │       │   ├── journal/ notes/ search/
│   │       │   ├── english/ integrations/
│   │       │   ├── fitness/
│   │       │   ├── analytics/ export/
│   │       │   └── insights/      (etapa 7)
│   │       ├── jobs/
│   │       └── index.ts
│   └── web/
│       └── src/
│           ├── app/           router · providers · layout (sidebar, topbar, command palette)
│           ├── components/    ui/ (botones, inputs, dialog…) · charts/ (KPI, línea, barras, heatmap)
│           ├── features/      <módulo>/ api.ts · hooks.ts · components/ · pages/
│           └── lib/           fechas, formato, atajos de teclado
├── packages/
│   └── shared/                esquemas zod · enums · tipos · utilidades de fecha
├── docker/                    Dockerfile · docker-compose.dev.yml (Postgres local)
└── docs/
```

### 2.2 Mapa de módulos y dependencias

```
                    ┌──────────── Núcleo transversal ────────────┐
                    │ Áreas · Etiquetas · Enlaces · Actividad ·  │
                    │ Métricas · Gamificación · Búsqueda         │
                    └──────▲─────────▲──────────▲──────────▲─────┘
                           │ eventos │          │          │
   Objetivos ◄── Tareas/Proyectos    Hábitos/Rutinas      Diario ── Conocimiento
       ▲                                  ▲                  ▲           ▲
       └──────── progreso ────────────────┘                  │           │
   Inglés (integración) ──────────── eventos ────────────────┴───────────┘
   Fitness ───────────────────────── eventos
   Dashboard / Analítica / Insights: solo LEEN (no escriben dominio)
```

### 2.3 Conceptos transversales (el "pegamento")

| Concepto | Qué es | Ejemplo |
|---|---|---|
| **Área** | Dimensión de vida definida por ti. Cada tarea, hábito, objetivo, métrica, nota y actividad pertenece a una | Aprendizaje, Salud física, Carrera, Finanzas, Mente |
| **Etiqueta** | Clasificación libre y transversal | `#lectura`, `#trabajo-profundo` |
| **Enlace** | Relación contextual entre dos entidades de cualquier módulo | Diario → Objetivo, Nota → Sesión de inglés, Nota ↔ Nota |
| **Evento de actividad** | Algo que ocurrió, con fecha, área y XP. Alimenta la línea de tiempo, el heatmap, la XP y, en el futuro, la IA | "Completaste *Leer 20 min*" |
| **Métrica** | Indicador configurable, manual o calculado | "Minutos de inglés / semana" |

**Regla para elegir entre FK y Enlace:** si la relación es **estructural** (una tarea pertenece a un proyecto, un hito a un objetivo, una serie a un ejercicio) se usa una **clave foránea** con integridad garantizada. Si es **contextual o de conocimiento** (esta reflexión habla de este objetivo) se usa la tabla genérica **`links`**, con validación en el servicio y limpieza automática al borrar.

---

## 3. Sistema de datos y métricas

### 3.1 Definición de una métrica

| Campo | Descripción |
|---|---|
| `name`, `slug` | Nombre visible e identificador estable |
| `area` | Categoría (área de vida) |
| `description` | **Propósito**: obligatorio. Responde "¿qué decisión me ayuda a tomar?" |
| `valueType` | `NUMBER`, `DURATION` (minutos), `PERCENT`, `BOOLEAN`, `SCALE` (por ejemplo 1–5) o `TEXT` (cualitativa) |
| `unit` | min, km, kg, palabras, %, pasos… |
| `aggregation` | Cómo se resume en un periodo: `SUM`, `AVG`, `MAX`, `MIN`, `LAST`, `COUNT` |
| `frequency` | Cada cuánto se espera registrar: `DAILY`, `WEEKLY`, `MONTHLY`, `ADHOC` |
| `direction` | `HIGHER_BETTER`, `LOWER_BETTER`, `NEUTRAL` (colorea las tendencias **solo** si tiene sentido) |
| `periodTarget` | Meta opcional por periodo (por ejemplo, 150 min/semana) |
| `goalId` | Objetivo asociado, si existe |
| `source` | `MANUAL` (tú registras valores) o `COMPUTED` (se calcula a partir de otros módulos) |
| `computeKey` | Para `COMPUTED`: qué calculadora usar (por ejemplo, `fitness.distance_km`) |

Cada **registro** (`metric_entries`) tiene un valor numérico **o** textual, una fecha y hora, la fecha local, una nota opcional y su origen.

### 3.2 Cuantitativas y cualitativas

- **Cuantitativa:** `NUMBER`, `DURATION` o `PERCENT`. Ejemplos: minutos, km, % de aciertos.
- **Cualitativa:** `SCALE`, con etiquetas por valor (1 = "muy bajo" … 5 = "excelente"), o `TEXT`. Ejemplos: energía, calidad del sueño, una observación.

Las escalas se grafican como **distribuciones** o medianas, no como promedios engañosos.

### 3.3 Métricas calculadas: cómo evitar duplicar datos

Las métricas de los módulos **no copian** valores. Son *calculadoras* registradas en el servidor que consultan las tablas fuente:

| `computeKey` | Fuente | Agregación |
|---|---|---|
| `english.minutes` | `english_sessions.duration_sec` | SUM |
| `english.words_mastered` | eventos `vocab.status_changed → mastered` | COUNT |
| `english.accuracy` | `english_sessions.correct / total` | AVG ponderado |
| `fitness.workouts` | `workouts` | COUNT |
| `fitness.distance_km` | `workouts.distance_m` + series con distancia | SUM |
| `fitness.volume_kg` | `workout_sets.reps × weight_kg` | SUM |
| `habits.completion_rate` | `habit_logs` vs días esperados según la frecuencia | % |
| `tasks.completed` | `tasks.completed_at` | COUNT |
| `goals.progress:<id>` | según el modo de progreso del objetivo | LAST |
| `journal.mood`, `journal.energy` | `journal_entries` | distribución / mediana |

Si editas o borras un entrenamiento, la métrica cambia automáticamente porque **no hay copia que sincronizar**. Por rendimiento, más adelante se puede añadir una tabla `metric_daily_rollups`, que es solo una **caché reconstruible**, nunca la fuente.

**Plantillas sugeridas:** al crear tu cuenta, el sistema **propone** (no crea a la fuerza) un conjunto mínimo de métricas, cada una con su propósito escrito. Puedes activarlas, editarlas o descartarlas. Así se cumple "evitar métricas arbitrarias".

### 3.4 Progreso de objetivos

Cada objetivo elige **un** modo de progreso explícito:

| Modo | Cálculo |
|---|---|
| `MILESTONES` | hitos completados / total |
| `TASKS` | tareas hechas / total (las canceladas no cuentan) |
| `METRIC` | `(actual − base) / (meta − base)`, con la métrica y la ventana definidas |
| `MANUAL` | porcentaje que tú indicas, con nota |

Los hábitos asociados a un objetivo se muestran como su **sistema** (consistencia), pero **no inflan** su porcentaje. Así se separa el esfuerzo del resultado.

---

## 4. Modelo entidad-relación

```mermaid
erDiagram
  USER ||--o{ SESSION : tiene
  USER ||--o{ AREA : define
  AREA ||--o{ GOAL : agrupa
  AREA ||--o{ HABIT : agrupa
  AREA ||--o{ PROJECT : agrupa
  AREA ||--o{ METRIC_DEFINITION : agrupa

  GOAL ||--o{ MILESTONE : "se divide en"
  GOAL ||--o{ TASK : "avanza con"
  GOAL ||--o{ PROJECT : "se ejecuta con"
  GOAL }o--o{ HABIT : "sostenido por (goal_habits)"
  GOAL ||--o{ METRIC_DEFINITION : "medido por"
  MILESTONE ||--o{ TASK : contiene
  PROJECT ||--o{ TASK : contiene
  TASK ||--o{ TASK : subtareas

  HABIT ||--o{ HABIT_LOG : registra
  ROUTINE ||--o{ ROUTINE_ITEM : compone
  ROUTINE_ITEM }o--o| HABIT : referencia
  ROUTINE ||--o{ ROUTINE_RUN : ejecuta
  ROUTINE_RUN ||--o{ HABIT_LOG : genera
  HABIT }o--o| METRIC_DEFINITION : "auto-completa con"

  METRIC_DEFINITION ||--o{ METRIC_ENTRY : historial

  WORKOUT ||--o{ WORKOUT_EXERCISE : incluye
  EXERCISE ||--o{ WORKOUT_EXERCISE : "usado en"
  WORKOUT_EXERCISE ||--o{ WORKOUT_SET : series

  INTEGRATION_CONNECTION ||--o{ INTEGRATION_EVENT : recibe
  INTEGRATION_EVENT ||--o| ENGLISH_SESSION : produce
  INTEGRATION_EVENT ||--o| ENGLISH_LEVEL_CHANGE : produce
  INTEGRATION_EVENT ||--o| ENGLISH_SNAPSHOT : produce

  USER ||--o{ JOURNAL_ENTRY : escribe
  USER ||--o{ NOTE : escribe
  USER ||--o{ ACTIVITY_EVENT : acumula
  USER ||--o{ USER_ACHIEVEMENT : desbloquea
  USER ||--o{ INSIGHT : recibe

  LINK }o--|| USER : "relaciona 2 entidades cualesquiera"
  TAGGING }o--|| TAG : etiqueta
```

**Relaciones polimórficas** (`links`, `taggings`, `activity_events`): las tres usan `(entity_type, entity_id)`, donde `entity_type` es un enum cerrado: `TASK`, `PROJECT`, `GOAL`, `MILESTONE`, `HABIT`, `ROUTINE`, `JOURNAL_ENTRY`, `NOTE`, `WORKOUT`, `ENGLISH_SESSION` y `METRIC`. Al borrar una entidad, su servicio elimina dentro de la misma transacción sus enlaces, etiquetas y eventos.

---

## 5. Estructura de la base de datos

El esquema completo (borrador Prisma) está en [`schema.draft.prisma`](./schema.draft.prisma). Resumen por grupo:

| Grupo | Tablas | Claves de diseño |
|---|---|---|
| Identidad | `users`, `sessions` | `users.timezone`, `week_starts_on`, `preferences` (JSONB: unidades, tema, gamificación on/off). `sessions.token_hash` (el token nunca se guarda en claro) |
| Transversal | `areas`, `tags`, `taggings`, `links`, `activity_events` | `activity_events` es único por `(entity_type, entity_id, type)`: idempotente y deshacible |
| Métricas | `metric_definitions`, `metric_entries` | `metric_entries.local_date` + índice `(definition_id, recorded_at)` |
| Tareas / Objetivos | `projects`, `tasks`, `goals`, `milestones`, `goal_habits` | `tasks.completed_at` (no solo el estado) para medir cuándo se completó |
| Hábitos | `habits`, `habit_logs`, `routines`, `routine_items`, `routine_runs` | `habit_logs` único por `(habit_id, date)`. `frequency` en JSONB validado con zod |
| Diario / Conocimiento | `journal_entries`, `notes` | Columna `search` `tsvector` generada (migración SQL) + índice GIN. `embedding vector(…)` en la etapa 7 |
| Inglés | `english_sessions`, `english_level_changes`, `english_evaluations`, `english_snapshots`, `english_word_events` | `external_id` único por conexión: la deduplicación es automática |
| Integración | `integration_connections`, `integration_events` | Bandeja de entrada (*inbox*) con el payload crudo: los eventos se pueden reprocesar si cambia la lógica |
| Fitness | `exercises`, `workouts`, `workout_exercises`, `workout_sets` | Peso en **kg** y distancia en **metros** como unidad canónica. La conversión es solo de presentación |
| Gamificación | `user_achievements` (las definiciones de logros viven en código) | La XP se suma desde `activity_events.xp`: no hay contador que se desincronice |
| Inteligencia | `insights` | Guarda los **datos que sustentan** cada insight (evidencia) y si lo generaron reglas o un LLM |

**Búsqueda global:** consulta unificada sobre notas, diario, tareas, objetivos y hábitos, con `tsvector` (configuración `simple` + `unaccent`, porque el contenido mezcla español e inglés) y `pg_trgm` para tolerar errores de escritura. Los filtros son tipo, área, etiqueta y rango de fechas.

---

## 6. Estrategia de integración con EnglishPath

### 6.1 Mecanismo elegido: *Transactional Outbox* + webhooks firmados + reconciliación

```
EnglishPath                                                   JACR
───────────                                                   ────
recordActivity() ─┐
vocab review ─────┤  misma transacción SQLite
level change ─────┼──► INSERT integration_outbox ──┐
evaluation ───────┘                                │
                                  dispatcher (cada 30 s, backoff exponencial)
                                                   │ POST /api/v1/integrations/englishpath/events
                                                   │ X-EnglishPath-Signature: t=<ts>,v1=<HMAC-SHA256(secret, ts.body)>
                                                   ▼
                                      verifica firma + antigüedad < 5 min
                                      INSERT integration_events (event_id único → idempotente)
                                      procesa → english_sessions / niveles / snapshots
                                      emite english.session.recorded → actividad, XP, hábitos, métricas
                                      ◄── 200 OK → outbox.delivered_at = now
```

**Por qué esta estrategia:**

- **No se pierden eventos.** El evento se escribe en la **misma transacción** que el intento. Si JACR está caído (o EnglishPath corre en tu PC y no hay red), el outbox los guarda y los reintenta.
- **Sin duplicados.** Cada evento lleva un UUID y JACR lo rechaza si ya lo recibió.
- **Desacople.** EnglishPath sigue funcionando sola y JACR no depende de su esquema interno, solo de un **contrato versionado** (`schemaVersion`).
- **Privacidad.** Solo se envían **métricas**: nunca textos de writing, audios, transcripciones ni mensajes del tutor.

**Alternativas descartadas:**

- *JACR lee la base SQLite de EnglishPath*: están en hosts distintos y quedarían acopladas al esquema interno.
- *JACR consulta (polling) la API de EnglishPath*: EnglishPath solo tiene sesión por cookie, así que habría que crear tokens de API de todos modos, y los datos llegarían con retraso.
- *Fusionar ambas apps*: perderías la independencia de EnglishPath como producto.

### 6.2 Contrato de eventos (v1), basado en columnas reales de EnglishPath

Sobre común:

```json
{ "id": "uuid", "type": "attempt.recorded", "schemaVersion": 1,
  "occurredAt": "2026-11-20T15:04:05Z", "source": "englishpath", "data": { } }
```

| Tipo | Origen en EnglishPath | `data` |
|---|---|---|
| `attempt.recorded` | `recordActivity()` → tabla `attempts` | `attemptId`, `module`, `skill`, `contentId`, `contentTitle`, `level`, `score` (o null), `correct`, `total`, `durationSec`, `isAssessment`, `examType` |
| `vocab.reviewed` | `POST /vocabulary/review` | `wordId`, `word`, `level`, `quality` (0–5), `correct`, `durationSec`. JACR los **agrupa en una sesión diaria** de repaso para no inundar el historial |
| `vocab.status_changed` | mismo endpoint, comparando `wordStatus()` antes y después | `wordId`, `word`, `from`, `to` (`developing` o `mastered`). Así se mide "palabras aprendidas" con fecha real |
| `evaluation.completed` | `exams.ts:253`, `learning.ts:181` | `evaluationId`, `type`, `level`, `score`, `sectionScores`, `passed` |
| `level.changed` | `activity.ts:144`, `exams.ts:302`, `exams.ts:345` | `skill` (`overall`, `reading`, …), `level`, `reason` |
| `snapshot.daily` | job diario | niveles por habilidad, `vocabularyStats`, `grammarStats` (dominado / en desarrollo / por aprender) y las **categorías de error más frecuentes en 30 días** (solo agregados) |

### 6.3 Cambios necesarios en EnglishPath (antes de publicarla)

1. **Migración 2:** las tablas `integration_links` (usuario → endpoint, secreto, estado) e `integration_outbox` (evento, payload, intentos, último error, entregado).
2. **`services/integration.ts`:** la función `enqueue(userId, type, data)`. Solo actúa si ese usuario conectó JACR.
3. **Enganches:**
   - en `recordActivity`;
   - en el repaso de vocabulario;
   - un helper único `logLevelChange()` que reemplaza los 3 `INSERT INTO level_history`;
   - un helper `saveEvaluation()` para los 2 `INSERT INTO evaluations`.
4. **Dispatcher** en `index.ts`: envía en lotes, firma con HMAC, aplica backoff (30 s → 1 h) y está desactivado en las pruebas.
5. **Rutas** `/api/integrations/jacr`: estado, conectar, desconectar y **resincronizar** (encola el historial existente para el *backfill*).
6. **UI en Perfil:** sección "Conectar con JACR", donde se pegan la URL y el secreto.
7. **Fechas:** conversión de `datetime('now')` a ISO-8601 UTC.
8. **Pruebas:** que el evento se encole dentro de la transacción, que el reintento funcione y que la firma sea correcta.
9. **Correcciones previas:** el `.env` (Groq), git y la exclusión de OneDrive.

10. ✅ **El tutor de IA cuenta como minutos de inglés (decidido).** Se añade el evento `tutor.session` con `conversationId`, `mode` (`tutor` o `roleplay:<escenario>`), `messages` (cantidad, no contenido) y `durationSec`. La duración se estima entre el primer y el último mensaje de una sesión; un silencio de más de 10 min cierra la sesión, para no contar el tiempo con la pestaña abierta sin usarla. En JACR aparece con el origen "Tutor IA".

**Adaptaciones para el hosting gratuito (*serverless*), que se hacen en la misma preparación:**

11. **Migrar de SQLite (`node:sqlite`, síncrono) a Postgres (Neon).** Son unas 89 llamadas `db.prepare` y 12 `db.exec` que pasan a ser asíncronas. Las pruebas existentes (`api.test.ts`) sirven de red de seguridad. Se usará el mismo enfoque que en JACR (Prisma o SQL con `pg`), lo que unifica ambos proyectos.
12. **Eliminar el estado en memoria:** `quizStore` (`routes/vocabulary.ts:78`) pasa a una tabla, y `dictCache` a una tabla de caché o se elimina.
13. **Los audios de Speaking** se quedan en Postgres con retención: solo los 5 más recientes por ejercicio conservan el audio (implementado).

> ✅ **Etapa 0 implementada (29 nov 2026)** en la rama `etapa-0-produccion` de EnglishPath. El contrato definitivo de eventos, que es la referencia para la Etapa 4 de JACR, está en `Ingles/docs/INTEGRATION.md`.
14. **El rate limit** se guarda en la base de datos.

Si alguna vez prefieres no migrar EnglishPath, la alternativa gratuita es tenerla en tu PC con Cloudflare Tunnel. El outbox garantiza que los eventos lleguen a JACR cuando el PC se encienda.

### 6.4 Flujo de vinculación (para ti)

1. En JACR: *Ajustes → Integraciones → EnglishPath → Generar credencial*. Se muestran la URL y un secreto (**una sola vez**). El secreto se guarda cifrado con AES-256-GCM usando una clave del entorno.
2. En EnglishPath: *Perfil → Conectar con JACR*. Pegas la URL y el secreto, y se envía un evento de prueba (`ping`).
3. Opcional: *Resincronizar historial*.
4. La credencial se puede revocar desde cualquiera de los dos lados.

También podrás registrar **sesiones manuales** en JACR (clase, película, podcast) con `source = MANUAL`. Se distinguen visualmente de las automáticas.

---

## 7. Propuesta de diseño de interfaz

### 7.1 Patrones aplicados (y de dónde vienen)

| Patrón | Referencia | Uso en JACR |
|---|---|---|
| Paleta de comandos `⌘K` / `Ctrl+K` | Linear, Raycast | Búsqueda global, navegación y **captura rápida** en un solo lugar |
| Atajos de una tecla | Linear | `C` capturar, `T` tarea, `H` hábitos, `J` diario, `G`+letra para navegar, `?` ayuda |
| Captura en lenguaje natural | Todoist | `Revisar CV mañana p1 #carrera` → fecha, prioridad y área detectadas, con vista previa antes de guardar |
| Vista "Hoy" como punto de entrada | Todoist, Things | Hábitos pendientes, tareas del día y rutina: lo accionable primero |
| Páginas con enlaces y *backlinks* | Notion, Obsidian | Notas `[[enlazadas]]` y panel "mencionado en" |
| Densidad media, tipografía tabular | Linear | Números alineados (`font-variant-numeric: tabular-nums`) y poco ruido |
| Heatmap anual | GitHub, Exist.io | Actividad por día con escala **neutra** (sin rojo para los días vacíos) |
| Actualización optimista + deshacer | Linear, Gmail | Marcar se refleja al instante y aparece un *toast* "Deshacer" en lugar de un "¿Seguro?" |
| Hoja inferior en móvil | iOS/Android | La captura rápida se abre como *bottom sheet* con el teclado listo |

### 7.2 Layout

```
┌────────────┬──────────────────────────────────────────────────────────────┐
│ ● JACR     │  Buscar o capturar…                  ⌘K      [+ Capturar]  ◐ │
│            ├──────────────────────────────────────────────────────────────┤
│ ⌂ Inicio   │  Viernes 20 nov                     Nivel 7 ▓▓▓▓▓▓░░ 340 XP  │
│ ☀ Hoy      │                                                              │
│ ─────────  │  ┌ Hábitos hoy ┐ ┌ Inglés · sem ┐ ┌ Entrenos · sem ┐ ┌ Obj. ┐ │
│ ✓ Tareas   │  │ 4 / 6       │ │ 135 min      │ │ 3              │ │ 2/5  │ │
│ ◎ Objetivos│  │ ▁▃▅▇▅▆▇     │ │ +20 vs prom. │ │ ▁▃▃▅▃▅▅        │ │ ▓▓░  │ │
│ ↻ Hábitos  │  └─────────────┘ └──────────────┘ └────────────────┘ └──────┘ │
│ ✎ Diario   │                                                              │
│ ◇ Notas    │  ┌ Hoy ──────────────────────┐  ┌ Objetivos activos ───────┐ │
│ ─────────  │  │ ○ Inglés 20 min  (auto)   │  │ B2 en junio      ▓▓▓▓░ 62%│ │
│ A Inglés   │  │ ● Meditar                 │  │ Correr 10K       ▓▓░░░ 35%│ │
│ ⚡ Fitness  │  │ ○ Revisar CV   p1 · Hoy   │  │ Portafolio       ▓▓▓░░ 50%│ │
│ ─────────  │  └───────────────────────────┘  └──────────────────────────┘ │
│ ▤ Analítica│  ┌ Actividad · 12 meses ─────────────────────────────────────┐│
│ ∑ Métricas │  │ ░░▒▒▓░░▒▓▓█▒░ ... (heatmap)                               ││
│            │  └───────────────────────────────────────────────────────────┘│
│ ⚙ Ajustes  │  ┌ Últimos registros ────────┐  ┌ Esta semana vs anterior ──┐│
│            │  │ 18:20 Sesión Reading  85% │  │ barras agrupadas por área ││
└────────────┴──┴───────────────────────────┴──┴───────────────────────────┴┘
```

En móvil, la navegación pasa a una **barra inferior** (Hoy · Tareas · **＋** · Hábitos · Más) y las tarjetas se apilan en una columna.

### 7.3 Sistema visual

- **Tokens** en `:root` y `.dark`: fondo, superficie, borde, texto (3 niveles), un **acento** y estados (éxito, aviso, error). Es el mismo enfoque que EnglishPath.
- **Colores de área:** una paleta categórica de hasta 6 tonos, validada en contraste para ambos temas. El color **identifica** el área; nunca indica bueno o malo.
- **Tipografía:** Inter (o la fuente del sistema), escala de 12/14/16/20/24/32 y números tabulares.
- **Gráficas:**
  - cada una responde **una** pregunta;
  - las barras empiezan en 0;
  - las comparaciones muestran el delta absoluto y el porcentual;
  - el *tooltip* muestra el valor exacto;
  - no se usan gráficas 3D ni de pastel con más de 3 categorías (se usan barras);
  - los días sin datos aparecen como huecos.
- **Tono:** "Llevas 18 de 30 días" en lugar de "Perdiste tu racha". Los días sin actividad se muestran en gris neutro, nunca en rojo.

### 7.4 Gamificación sin presión ("tu vida como videojuego")

| Mecánica | Implementación | Salvaguarda anti-presión |
|---|---|---|
| **XP y nivel de personaje** | Cada evento de actividad otorga XP según reglas configurables (hábito = 10, sesión de inglés = 1 XP/min con tope, entrenamiento = 25…) | La XP **nunca se pierde**. Solo se revierte si deshaces un registro erróneo |
| **Atributos por área** | Cada área es un "stat" con su propio nivel (Intelecto, Vigor, Disciplina, Sabiduría…) | Muestra el equilibrio sin castigar las áreas descuidadas; solo las sugiere |
| **Misiones** | Los objetivos son misiones y los hitos, sus capítulos | Las fechas son orientativas y se pueden replanificar sin penalización |
| **Logros** | Reglas deterministas y verificables: "10 entrenamientos", "100 palabras dominadas", "primer examen aprobado" | Solo premian lo que hiciste, nunca lo que dejaste de hacer |
| **Rachas** | Rachas **flexibles**: respetan la frecuencia del hábito (3×/semana se cuenta por semana) y los **días de descanso** planificados | Se acompañan siempre de "consistencia en 30 días" (%), que no se reinicia a cero |
| **Capítulos** | La revisión semanal y mensual en el diario cierra un "capítulo" con su resumen de datos | La revisión es opcional |

Toda la gamificación se puede **atenuar o desactivar** en Ajustes.

### 7.5 Captura rápida: formularios dinámicos

`⌘K → "+"` o la tecla `C` abren un selector de tipo. El formulario cambia según el tipo elegido:

| Tipo | Campos (los obligatorios en **negrita**) |
|---|---|
| Hábito | **hábito** (autocompletar), valor si es contable, nota |
| Tarea | **título** (lenguaje natural), proyecto, objetivo, prioridad, fecha |
| Reflexión | **texto**, ánimo 1–5, energía 1–5, enlazar con… |
| Entrenamiento | **tipo** → si es *fuerza*: ejercicios y series (reps × kg), con "repetir último entrenamiento"; si es *cardio*: duración, distancia y ritmo calculado |
| Idea / Nota | **título**, contenido, área, etiquetas |
| Sesión de inglés (manual) | **habilidad**, **minutos**, descripción |
| Métrica | **métrica** → el campo se adapta al `valueType` (slider para escala, número con unidad, sí/no) |

---

## 8. Inteligencia (preparación, etapa 7)

Se construye en dos capas, y la segunda nunca reemplaza a la primera:

1. **Capa estadística determinista** (siempre activa, sin IA):
   - tendencias (pendiente sobre una ventana de N semanas, con un tamaño mínimo de muestra);
   - comparación contra tu propia línea base;
   - hábitos consistentes (≥ 80 % en 8 semanas);
   - áreas descuidadas (sin actividad en X días respecto a su frecuencia esperada);
   - co-ocurrencias.
2. **Capa narrativa LLM** (opcional, se activa con una clave): redacta el resumen semanal **solo** a partir de los hechos ya calculados, que se le pasan como datos estructurados. Cada afirmación cita el dato que la respalda.

**Reglas:**

- Si no hay datos suficientes, se dice "no hay datos suficientes". No se rellena.
- Las relaciones se expresan como "**coinciden** con" o "suelen ocurrir juntas". Nunca "causan".
- Cada insight guarda su evidencia (`insights.payload`) para que puedas auditarlo.
- La búsqueda semántica (pgvector + embeddings) y las "notas relacionadas" se ofrecen como **sugerencias** que tú aceptas antes de crear un enlace.

El bus de eventos y `activity_events` dejan este terreno preparado desde la etapa 1.

---

## 9. Plan de desarrollo por etapas

Cada etapa termina con: migraciones aplicadas, pruebas de API verdes, flujo e2e del módulo, despliegue en el entorno en línea y una nota de cambios.

> **Orden acordado (28 nov 2026):** primero se termina y publica EnglishPath, ya lista para conectarse con JACR (Etapa 0). Después se construye JACR.
>
> **✅ Etapa 0 cerrada (30 nov 2026):** EnglishPath en producción. **🚧 Etapa 1 implementada (1 dic 2026):** monorepo, Prisma 7 + Postgres (`prisma dev` en local, sin Docker; PGlite en pruebas), autenticación con sesiones revocables, áreas, etiquetas, métricas manuales con resúmenes y series, `activity_events` + XP, dashboard, captura rápida, paleta de comandos, exportación JSON y CI. Desplegada en producción. **🚧 Etapa 2.1 (hábitos y rutinas) implementada (1 dic 2026)**; siguen 2.2 (tareas y proyectos) y 2.3 (objetivos, hitos y vista «Hoy»).

| Etapa | Alcance | Criterio de "terminado" |
|---|---|---|
| **0. EnglishPath lista para producción** | **0.1** Base: git, repositorio público y pruebas en verde. **0.2** Pasar SQLite a Postgres: Neon en producción y PGlite en pruebas y desarrollo, con la base de datos fuera de OneDrive. **0.3** Quitar el estado en memoria: `quizStore`, `dictCache`, rate limit y audios a almacenamiento de archivos. **0.4** Integración: outbox, eventos (`attempt.recorded`, `vocab.*`, `level.changed`, `evaluation.completed`, `tutor.session`, `snapshot.daily`), dispatcher firmado, rutas para conectar, desconectar y resincronizar, y sección "Conectar con JACR" en Perfil. **0.5** Despliegue en Vercel + Neon y migración de tus datos actuales | EnglishPath en línea con HTTPS, tus datos migrados y las pruebas cubriendo el outbox. Los eventos se generan desde que conectas JACR, y la resincronización envía el historial anterior |
| **1. Base** | Monorepo, Docker + Postgres local, Prisma, `core/*`, autenticación (registro único, login, sesiones revocables, rate limit), usuario con zona horaria, **áreas**, **etiquetas**, **activity_events**, **métricas manuales** (definir + registrar + historial), **XP base**, layout (sidebar, topbar, `⌘K` con navegación), tema claro/oscuro, **Dashboard** con datos reales (métricas, actividad, heatmap), exportación JSON básica, CI y **primer deploy** | Registras una métrica desde el móvil en producción y la ves en el dashboard |
| **2. Tareas, objetivos y hábitos** | Proyectos, tareas (prioridad, fechas, subtareas, lenguaje natural), objetivos con 4 modos de progreso, hitos, hábitos con frecuencias flexibles, logs, rachas flexibles, consistencia, rutinas que completan varios hábitos, vista **Hoy**, métricas calculadas de hábitos y tareas, captura rápida para estos tipos | Completar una rutina marca 3 hábitos, suma XP y actualiza el objetivo asociado |
| **3. Diario y conocimiento** | Entradas diarias con ánimo y energía, calendario, revisiones semanales y mensuales con un resumen de datos autogenerado (sin IA), notas con `[[enlaces]]` y *backlinks*, tabla `links` desde cualquier entidad, **búsqueda global** con filtros | Desde una nota llegas al objetivo y desde él a las reflexiones que lo mencionan |
| **4. Inglés** | Las modificaciones de EnglishPath (§6.3) ya están hechas en la Etapa 0. En JACR: endpoint de eventos, inbox, procesadores, sesiones manuales, vistas (historial, minutos, palabras dominadas, habilidades, evolución de nivel, áreas débiles), hábito auto-completable por minutos | Haces una lectura en EnglishPath y en menos de 1 minuto aparece en JACR, cuenta para tu hábito y suma XP. La resincronización no duplica nada |
| **5. Fitness** | Catálogo de ejercicios, entrenamientos de fuerza y cardio, series (reps, kg, RPE), "repetir último", plantillas, PRs, 1RM estimado (Epley, marcado como estimación), volumen, frecuencia y estadísticas por ejercicio | Registras un entrenamiento en menos de 60 s en el móvil y ves la evolución del ejercicio |
| **6. Analítica y reportes** | Comparativas semana/mes/año, tendencias, consistencia, rendimiento físico, cumplimiento de objetivos, distribución por área, tablas con filtros y orden, **exportación CSV y JSON** por módulo y rango, logros | Puedes responder "¿estudié más inglés este mes que el pasado?" en 2 clics y exportarlo |
| **7. Inteligencia** | Capa estadística de insights, resumen semanal automático (job), detección de áreas descuidadas, opcionalmente un LLM narrativo, pgvector y notas relacionadas | Cada insight muestra la evidencia en la que se basa. Sin datos suficientes, no se emite ninguno |

---

## 10. Decisiones

| Tema | Decisión (21 nov 2026) |
|---|---|
| Hosting | ✅ Gratuito: Vercel Hobby + Neon Free (§1.4) |
| Tutor de IA | ✅ Cuenta como minutos de inglés (§6.3, punto 10) |
| Gamificación | ✅ Visible por defecto y configurable (visible, discreta o apagada) |
| Repositorios | ✅ Públicos en GitHub, como portafolio. Los secretos van en variables de entorno y nunca hay datos personales en el repositorio |
| Código | ✅ Local + git + GitHub, dentro de OneDrive (las bases de datos locales viven fuera, en `%LOCALAPPDATA%`) |
| Unidades | ❓ kg y km por defecto (se pueden cambiar en Ajustes) |
| Diseño visual | ✅ Maqueta v0.2: fondo casi negro, paleta azul del usuario, heatmap con los verdes de GitHub |

### Repositorios públicos: reglas

- `.env`, `*.db`, `server/data/` y cualquier export quedan en `.gitignore`. Solo se versiona `.env.example`.
- GitHub *push protection* (activa por defecto en repositorios públicos) y `gitleaks` en CI bloquean secretos accidentales.
- Las semillas (`seed`) solo usan datos ficticios.
- Antes del primer push de EnglishPath se revisa que `server/.env` y `server/data/` no entren al historial. Si algún secreto se subió alguna vez, **se rota**: borrar el commit no basta.
- README con capturas, la arquitectura y "cómo correrlo localmente": es lo que verá quien visite tu perfil.
- Licencia: ✅ MIT.
