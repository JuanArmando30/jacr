import { HABIT_TEMPLATES, localDate, type HabitSummaryDTO, type RoutineDTO } from "@jacr/shared";
import { ListChecks, Plus, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useApp } from "../app/Layout";
import { DayLegend, DayStrip, HabitCheck, habitDetail, HabitLogDialog, streakText, type LogTarget } from "../components/habitBits";
import { RoutineCard } from "../components/RoutineCard";
import { Empty, ErrorBox, Spinner, useToast } from "../components/ui";
import { ApiError } from "../lib/api";
import { useAreas, useCreateHabit, useHabits, useRoutines } from "../lib/queries";
import { HabitForm } from "./HabitForm";
import { RoutineForm } from "./RoutineForm";

export function Habits() {
  const { user } = useApp();
  const today = localDate(new Date(), user.timezone);
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<"active" | "archived">("active");
  const habits = useHabits(tab === "archived");
  const routines = useRoutines(tab === "archived");
  const navigate = useNavigate();
  const [habitForm, setHabitForm] = useState(false);
  const [routineForm, setRoutineForm] = useState<RoutineDTO | "new" | null>(null);
  const [logTarget, setLogTarget] = useState<LogTarget | null>(null);

  useEffect(() => {
    const n = params.get("nuevo");
    if (n) {
      if (n === "rutina") setRoutineForm("new");
      else setHabitForm(true);
      params.delete("nuevo");
      setParams(params, { replace: true });
    }
  }, [params, setParams]);

  const list = (habits.data ?? []).filter((h) => (tab === "archived" ? h.archived : !h.archived));
  const rlist = (routines.data ?? []).filter((r) => (tab === "archived" ? r.archived : !r.archived));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="m-0 text-[26px] font-semibold tracking-tight">Hábitos</h1>
          <p className="mb-0 mt-1 max-w-prose text-muted">Las rachas respetan la frecuencia de cada hábito y tus días de descanso. Un día sin registro nunca es un fracaso: es un hueco.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn" onClick={() => setRoutineForm("new")}>
            <ListChecks size={15} /> Nueva rutina
          </button>
          <button className="btn btn-primary" onClick={() => setHabitForm(true)}>
            <Plus size={15} strokeWidth={2.4} /> Nuevo hábito
          </button>
        </div>
      </div>

      <div className="border-b border-line" role="tablist">
        <button role="tab" aria-selected={tab === "active"} className={`tab ${tab === "active" ? "on" : ""}`} onClick={() => setTab("active")}>
          Activos
        </button>
        <button role="tab" aria-selected={tab === "archived"} className={`tab ${tab === "archived" ? "on" : ""}`} onClick={() => setTab("archived")}>
          Archivados
        </button>
      </div>

      {rlist.length ? (
        <section aria-labelledby="h-rutinas" className="flex flex-col gap-3">
          <h2 id="h-rutinas" className="h2">
            Rutinas
          </h2>
          <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(min(320px, 100%), 1fr))" }}>
            {rlist.map((r) => (
              <RoutineCard key={r.id} routine={r} habits={habits.data ?? []} today={today} onEdit={() => setRoutineForm(r)} />
            ))}
          </div>
        </section>
      ) : null}

      {habits.isLoading ? (
        <Spinner />
      ) : habits.isError ? (
        <ErrorBox error={habits.error} onRetry={() => habits.refetch()} />
      ) : list.length === 0 ? (
        <div className="card">
          {tab === "archived" ? (
            <Empty title="No hay hábitos archivados">Archivar un hábito lo oculta sin borrar su historial ni su XP.</Empty>
          ) : (
            <Empty icon={<RefreshCw size={20} />} title="Aún no tienes hábitos">
              Crea el tuyo o activa una de las sugerencias de abajo. Empieza con pocos: es más fácil sostener dos hábitos que diez.
            </Empty>
          )}
        </div>
      ) : (
        <section className="card p-0!" aria-labelledby="h-lista">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 pb-2 pt-4">
            <h2 id="h-lista" className="h2">
              {tab === "active" ? "Tus hábitos" : "Archivados"}
            </h2>
            <DayLegend />
          </div>
          <div className="hidden px-5 pb-1 text-[12px] text-muted md:grid" style={{ gridTemplateColumns: "28px minmax(0,1fr) 222px 90px 110px", gap: 16 }}>
            <span />
            <span>Hábito</span>
            <span>Últimos 14 días</span>
            <span>Racha</span>
            <span>Consistencia</span>
          </div>
          {list.map((h) => (
            <HabitRow key={h.id} h={h} today={today} onOpenLog={setLogTarget} />
          ))}
        </section>
      )}

      {tab === "active" && habits.data ? <HabitSuggestions existing={habits.data} /> : null}

      <HabitForm open={habitForm} onOpenChange={setHabitForm} onSaved={(id) => navigate(`/habitos/${id}`)} />
      <RoutineForm open={!!routineForm} onOpenChange={(o) => !o && setRoutineForm(null)} routine={routineForm && routineForm !== "new" ? routineForm : undefined} />
      <HabitLogDialog target={logTarget} onClose={() => setLogTarget(null)} />
    </div>
  );
}

function HabitRow({ h, today, onOpenLog }: { h: HabitSummaryDTO; today: string; onOpenLog: (t: LogTarget) => void }) {
  const areas = useAreas();
  const area = areas.data?.find((a) => a.id === h.areaId);
  return (
    <div className="grid items-center gap-x-4 gap-y-2 border-t border-line px-5 py-3.5 md:grid-cols-[28px_minmax(0,1fr)_222px_90px_110px]" style={{ gridTemplateColumns: undefined }}>
      <div className="flex items-start gap-3 md:contents">
        {h.archived ? <span className="w-[22px]" /> : <HabitCheck habit={h} date={today} onOpenLog={onOpenLog} />}
        <div className="min-w-0 flex-1">
          <Link to={`/habitos/${h.id}`} className="text-ink no-underline hover:underline">
            {h.name}
          </Link>
          <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-muted">
            <span>{habitDetail(h)}</span>
            {area ? <span className="tag">{area.name}</span> : null}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pl-[38px] md:contents md:pl-0">
        <DayStrip habit={h} onOpenLog={onOpenLog} />
        <span className="num text-[13px]" title={`Mejor racha: ${h.streak.best}`}>
          <span className="text-muted md:hidden">Racha </span>
          {streakText(h)}
        </span>
        <span className="num text-[13px]" title={h.consistencyWindow ? `Últimas ${h.consistencyWindow}` : "Aún no hay días que evaluar"}>
          <span className="text-muted md:hidden">Consistencia </span>
          {h.consistency === null ? "—" : `${h.consistency} %`}
        </span>
      </div>
    </div>
  );
}

function HabitSuggestions({ existing }: { existing: HabitSummaryDTO[] }) {
  const areas = useAreas();
  const create = useCreateHabit();
  const toast = useToast();
  const names = new Set(existing.map((h) => h.name.toLowerCase()));
  const pending = HABIT_TEMPLATES.filter((t) => !names.has(t.name.toLowerCase()));
  if (pending.length === 0) return null;
  return (
    <section aria-labelledby="h-hab-sug">
      <h2 id="h-hab-sug" className="h2 mb-1">
        Sugerencias
      </h2>
      <p className="mb-3 mt-0 text-[13px] text-muted">Puedes editarlas después: frecuencia, meta y área.</p>
      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(min(240px, 100%), 1fr))" }}>
        {pending.map((t) => (
          <div key={t.key} className="card flex flex-col gap-2 p-4!">
            <div className="font-medium">{t.name}</div>
            <div className="flex-1 text-[13px] text-muted">{habitDetail({ ...t, weekProgress: null } as unknown as HabitSummaryDTO)}</div>
            <button
              className="btn btn-sm self-start"
              disabled={create.isPending}
              onClick={async () => {
                const { key: _k, areaName, ...input } = t;
                try {
                  await create.mutateAsync({ ...input, areaId: areas.data?.find((a) => a.name === areaName)?.id ?? null });
                  toast({ text: `${t.name} activado` });
                } catch (e) {
                  toast({ text: e instanceof ApiError ? e.message : "No se pudo crear", tone: "error" });
                }
              }}
            >
              <Plus size={14} /> Activar
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
