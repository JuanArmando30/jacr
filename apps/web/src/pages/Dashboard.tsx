import type { DashboardDTO, HabitSummaryDTO, MetricSummaryDTO } from "@jacr/shared";
import { useState } from "react";
import { HabitCheck, habitDetail, HabitLogDialog, streakText, targetText, type LogTarget } from "../components/habitBits";
import { RoutineCard } from "../components/RoutineCard";
import { Check, Gauge, Plus, RefreshCw } from "lucide-react";
import { Link } from "react-router";
import { useApp } from "../app/Layout";
import { Heatmap, HeatLegend, Sparkline } from "../components/charts";
import { Delta, metricValue, PERIOD_NOW, TargetBar } from "../components/metricBits";
import { Empty, ErrorBox, LevelRing, Spinner } from "../components/ui";
import { fmtLongDay, fmtRelative, greeting } from "../lib/format";
import { useDashboard } from "../lib/queries";

export function Dashboard() {
  const { user } = useApp();
  const q = useDashboard();
  if (q.isLoading) return <Spinner />;
  if (q.isError || !q.data) return <ErrorBox error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data;
  const daily = d.metrics.filter((m) => m.frequency === "DAILY");
  const periodic = d.metrics.filter((m) => m.frequency !== "DAILY");
  const gam = user.preferences.gamification;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <p className="eyebrow">{fmtLongDay(d.today)}</p>
        <h1 className="m-0 mt-1.5 text-[26px] font-semibold tracking-tight">
          {greeting(user.timezone)}, {user.name.split(" ")[0]}
        </h1>
      </div>

      <div className="flex flex-wrap items-start gap-6">
        <TodayCard d={d} metrics={daily} hasAny={d.metrics.length + d.habits.length > 0} />
        <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-6">
          {gam === "visible" ? <CharacterCard d={d} /> : null}
          <WeekCard metrics={periodic} activeDays30={d.activeDays30} habits={d.habits} />
        </div>
      </div>

      <section className="card" aria-labelledby="h-actividad">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 id="h-actividad" className="h2">
            Actividad
          </h2>
          <HeatLegend />
        </div>
        <Heatmap days={d.heatmap} today={d.today} weekStartsOn={user.weekStartsOn} />
      </section>

      <div className="grid gap-6" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(320px, 100%), 1fr))" }}>
        <TrendsCard metrics={d.metrics} />
        <RecentCard d={d} />
      </div>
    </div>
  );
}

function TodayCard({ d, metrics, hasAny }: { d: DashboardDTO; metrics: MetricSummaryDTO[]; hasAny: boolean }) {
  const { openCapture } = useApp();
  const [logTarget, setLogTarget] = useState<LogTarget | null>(null);
  // Hábitos que tocan hoy o que ya registraste hoy (los semanales aparecen mientras falte para la meta)
  const habits = d.habits.filter((h) => h.dueToday || h.today.status !== null);
  const routines = d.routines.filter((r) => !r.doneToday);
  const habitsDone = habits.filter((h) => h.today.status === "DONE" || h.today.status === "SKIPPED").length;
  const metricsDone = metrics.filter((m) => m.entriesToday > 0).length;
  const total = habits.length + metrics.length;
  const done = habitsDone + metricsDone;
  const summary = [habits.length ? `${habitsDone} de ${habits.length} hábitos` : null, metrics.length ? `${metricsDone} de ${metrics.length} métricas` : null].filter(Boolean).join(" · ");

  return (
    <section className="card min-w-0 flex-[2_1_480px]" aria-labelledby="h-hoy">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="h-hoy" className="h2">
          Hoy
        </h2>
        {summary ? <span className="num text-[13px] text-muted">{summary}</span> : null}
      </div>
      {total || routines.length ? (
        <>
          {total ? (
            <div className="track mb-1.5 mt-3.5">
              <div className="fill" style={{ width: `${(done / total) * 100}%`, background: "var(--hi)" }} />
            </div>
          ) : null}
          {routines.map((r) => (
            <div key={r.id} className="row">
              <RoutineCard routine={r} habits={d.habits} today={d.today} compact />
            </div>
          ))}
          {habits.map((h) => (
            <div key={h.id} className="row">
              <HabitCheck habit={h} date={d.today} onOpenLog={setLogTarget} />
              <div className="min-w-0 flex-1">
                <Link to={`/habitos/${h.id}`} className={`no-underline hover:underline ${h.today.status === "DONE" ? "text-muted line-through" : "text-ink"}`}>
                  {h.name}
                </Link>
                <div className="text-[12px] text-muted">
                  {h.today.status === "PARTIAL" ? `${h.today.value} de ${targetText(h)} · ` : h.today.status === "SKIPPED" ? "Descanso · " : ""}
                  {habitDetail(h)}
                </div>
              </div>
              {h.streak.current > 1 ? <span className="tag num">{streakText(h)}</span> : null}
            </div>
          ))}
          {metrics.map((m) => {
            const on = m.entriesToday > 0;
            return (
              <div key={m.id} className="row">
                <span className={`check ${on ? "on" : ""}`} aria-label={on ? "Registrada hoy" : "Sin registro hoy"} role="img" style={{ borderRadius: 6 }}>
                  {on ? <Check size={12} strokeWidth={3.4} /> : null}
                </span>
                <div className="min-w-0 flex-1">
                  <Link to={`/metricas/${m.id}`} className="text-ink no-underline hover:underline">
                    {m.name}
                  </Link>
                  <div className="text-[12px] text-muted">
                    {on ? (
                      <>
                        <span className="num text-ink-2">{metricValue(m, m.current)}</span>
                        {m.periodTarget !== null ? ` · meta ${metricValue(m, m.periodTarget)}` : ""}
                        {m.entriesToday > 1 ? ` · ${m.entriesToday} registros` : ""}
                      </>
                    ) : m.periodTarget !== null ? (
                      `Métrica · meta ${metricValue(m, m.periodTarget)}`
                    ) : (
                      "Métrica · sin registro hoy"
                    )}
                  </div>
                </div>
                <button className="btn btn-sm" onClick={() => openCapture({ metricId: m.id })} aria-label={`Registrar ${m.name}`}>
                  <Plus size={14} /> <span className="hidden sm:inline">Registrar</span>
                </button>
              </div>
            );
          })}
        </>
      ) : (
        <Empty
          icon={<RefreshCw size={20} />}
          title={hasAny ? "Nada pendiente para hoy" : "Empieza por un hábito o una métrica"}
          action={
            <div className="flex flex-wrap gap-2">
              <Link to="/habitos?nuevo=1" className="btn btn-primary btn-sm">
                <Plus size={14} /> Nuevo hábito
              </Link>
              <Link to="/metricas?nueva=1" className="btn btn-sm">
                <Gauge size={14} /> Nueva métrica
              </Link>
            </div>
          }
        >
          Aquí verás los hábitos que te tocan, tus rutinas y las métricas diarias. Las tareas llegan en la etapa 2.2.
        </Empty>
      )}
      <HabitLogDialog target={logTarget} onClose={() => setLogTarget(null)} />
    </section>
  );
}

function CharacterCard({ d }: { d: DashboardDTO }) {
  const c = d.character;
  return (
    <section className="card" aria-labelledby="h-personaje">
      <div className="flex items-center gap-4">
        <LevelRing value={c.inLevel} max={c.span}>
          <span className="text-xl font-bold">{c.level}</span>
        </LevelRing>
        <div>
          <p id="h-personaje" className="eyebrow">
            Tu personaje
          </p>
          <div className="mt-0.5 font-semibold">Nivel {c.level}</div>
          <div className="num text-[12px] text-muted">
            Faltan {c.toNext} XP para el nivel {c.level + 1}
          </div>
        </div>
      </div>
      {d.areas.length ? (
        <div className="mt-[18px] flex flex-col gap-2.5">
          {d.areas.map((a) => (
            <div key={a.id} className="grid items-center gap-2.5 text-[13px]" style={{ gridTemplateColumns: "92px 1fr 44px" }} title={`${a.name}: ${a.xp} XP`}>
              <span className="truncate">{a.attribute ?? a.name}</span>
              <div className="track" role="progressbar" aria-label={`${a.attribute ?? a.name}, nivel ${a.level}`} aria-valuenow={a.inLevel} aria-valuemin={0} aria-valuemax={a.span}>
                <div className="fill" style={{ width: `${(a.inLevel / a.span) * 100}%` }} />
              </div>
              <span className="num text-right text-[12px] text-muted">Nv {a.level}</span>
            </div>
          ))}
        </div>
      ) : (
        <p className="mb-0 mt-4 text-[13px] text-muted">
          Crea áreas en <Link to="/ajustes">Ajustes</Link> para ver tus atributos.
        </p>
      )}
    </section>
  );
}

function WeekCard({ metrics, activeDays30, habits }: { metrics: MetricSummaryDTO[]; activeDays30: number; habits: HabitSummaryDTO[] }) {
  const scored = habits.filter((h) => h.consistency !== null);
  const habitConsistency = scored.length ? Math.round(scored.reduce((a, h) => a + h.consistency!, 0) / scored.length) : null;
  return (
    <section className="card" aria-labelledby="h-semana">
      <p id="h-semana" className="eyebrow">
        Periodo actual
      </p>
      <div className="mt-1.5 flex flex-col">
        {metrics.slice(0, 5).map((m, i) => (
          <div key={m.id} className="row justify-between" style={i === 0 ? { borderTop: 0 } : undefined}>
            <Link to={`/metricas/${m.id}`} className="min-w-0 truncate text-muted no-underline hover:text-ink">
              {m.name}
              <span className="text-[11px]"> · {PERIOD_NOW[m.period].toLowerCase()}</span>
            </Link>
            <span className="num flex flex-none items-center gap-2">
              <b>{metricValue(m, m.current)}</b>
              <Delta m={m} />
            </span>
          </div>
        ))}
        {habitConsistency !== null ? (
          <div className="row justify-between" style={metrics.length === 0 ? { borderTop: 0 } : undefined}>
            <Link to="/habitos" className="text-muted no-underline hover:text-ink" title="Promedio de la consistencia de tus hábitos">
              Consistencia de hábitos
            </Link>
            <span className="num">
              <b>{habitConsistency} %</b>
            </span>
          </div>
        ) : null}
        <div className="row justify-between" style={metrics.length === 0 && habitConsistency === null ? { borderTop: 0 } : undefined}>
          <span className="text-muted">Días con registros · 30 días</span>
          <span className="num">
            <b>{activeDays30}</b> <span className="text-muted">de 30</span>
          </span>
        </div>
      </div>
    </section>
  );
}

function TrendsCard({ metrics }: { metrics: MetricSummaryDTO[] }) {
  const shown = metrics.filter((m) => m.valueType !== "TEXT").slice(0, 6);
  return (
    <section className="card" aria-labelledby="h-tendencias">
      <div className="flex items-center justify-between">
        <h2 id="h-tendencias" className="h2">
          Tendencias
        </h2>
        <Link to="/metricas" className="btn btn-sm border-line">
          Ver todas
        </Link>
      </div>
      <div className="mt-2">
        {shown.length === 0 ? (
          <p className="text-[13px] text-muted">Cuando registres valores verás aquí cómo evolucionan tus métricas.</p>
        ) : (
          shown.map((m) => (
            <Link key={m.id} to={`/metricas/${m.id}`} className="row text-ink no-underline">
              <div className="min-w-0 flex-1">
                <div className="truncate">{m.name}</div>
                <div className="num text-[12px] text-muted">
                  {PERIOD_NOW[m.period]}: {metricValue(m, m.current)}
                </div>
                <TargetBar m={m} />
              </div>
              <Sparkline values={m.spark} label={`Tendencia de ${m.name} en los últimos 8 periodos`} />
            </Link>
          ))
        )}
      </div>
    </section>
  );
}

function RecentCard({ d }: { d: DashboardDTO }) {
  const { user } = useApp();
  return (
    <section className="card" aria-labelledby="h-recientes">
      <h2 id="h-recientes" className="h2">
        Últimos registros
      </h2>
      <div className="mt-2">
        {d.recent.length === 0 ? (
          <p className="text-[13px] text-muted">Todavía no hay registros. Pulsa «Capturar» o la tecla C.</p>
        ) : (
          d.recent.map((e) => (
            <div key={e.id} className="row text-[13px]">
              <span className="num w-[86px] flex-none text-muted">{fmtRelative(e.occurredAt, d.today, e.localDate, user.timezone)}</span>
              <span className="min-w-0 flex-1 truncate">{e.summary}</span>
              {e.xp && user.preferences.gamification !== "off" ? <span className="num text-[12px] text-muted">+{e.xp} XP</span> : null}
            </div>
          ))
        )}
      </div>
    </section>
  );
}
