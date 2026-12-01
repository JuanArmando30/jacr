import type { DayState, HabitSummaryDTO } from "@jacr/shared";
import { Archive, ArchiveRestore, ArrowLeft, Moon, Pencil, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useApp } from "../app/Layout";
import { DayLegend, dayStyle, HabitCheck, habitDetail, HabitLogDialog, STATE_LABEL, streakText, targetText, type LogTarget } from "../components/habitBits";
import { Dialog, ErrorBox, Spinner, useToast } from "../components/ui";
import { ApiError } from "../lib/api";
import { fmtDay } from "../lib/format";
import { useAreas, useClearHabitLog, useDeleteHabit, useHabit, useHabitLogs, useUpdateHabit } from "../lib/queries";
import { HabitForm } from "./HabitForm";
import { NotFound } from "./NotFound";

export function HabitDetail() {
  const { id = "" } = useParams();
  const q = useHabit(id);
  if (q.isLoading) return <Spinner />;
  if (q.error instanceof ApiError && q.error.status === 404) return <NotFound />;
  if (q.isError || !q.data) return <ErrorBox error={q.error} onRetry={() => q.refetch()} />;
  return <Detail h={q.data.habit} calendar={q.data.calendar} />;
}

function Detail({ h, calendar }: { h: HabitSummaryDTO; calendar: { date: string; state: DayState; value: number | null }[] }) {
  const { user } = useApp();
  const navigate = useNavigate();
  const toast = useToast();
  const areas = useAreas();
  const update = useUpdateHabit(h.id);
  const del = useDeleteHabit();
  const [editOpen, setEditOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [logTarget, setLogTarget] = useState<LogTarget | null>(null);
  const area = areas.data?.find((a) => a.id === h.areaId);
  const today = h.last14.at(-1)!.date;

  // El diálogo trabaja con la tira de 14 días; para días más antiguos se arma con el calendario
  const openLog = (date: string) => {
    const day = calendar.find((c) => c.date === date);
    const withDay = h.last14.some((d) => d.date === date) ? h : { ...h, last14: [...h.last14.slice(1), { date, state: day?.state ?? "empty", value: day?.value ?? null }] };
    setLogTarget({ habit: withDay, date });
  };

  return (
    <div className="flex flex-col gap-6">
      <Link to="/habitos" className="inline-flex items-center gap-1.5 self-start text-[13px] text-muted no-underline hover:text-ink">
        <ArrowLeft size={14} /> Hábitos
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 max-w-prose items-start gap-4">
          {!h.archived ? <HabitCheck habit={h} date={today} onOpenLog={setLogTarget} size={28} /> : null}
          <div className="min-w-0">
            <h1 className="m-0 text-[26px] font-semibold tracking-tight">{h.name}</h1>
            {h.description ? <p className="mb-0 mt-1 text-muted">{h.description}</p> : null}
            <div className="mt-3 flex flex-wrap gap-1.5">
              {h.archived ? <span className="chip">Archivado</span> : null}
              {area ? <span className="tag">{area.name}</span> : null}
              <span className="tag">{habitDetail(h)}</span>
              <span className="tag">Desde el {fmtDay(h.startDate, { day: "numeric", month: "short", year: "numeric" })}</span>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {!h.archived ? (
            <button className="btn" onClick={() => openLog(today)}>
              <Moon size={15} /> Registrar o descansar
            </button>
          ) : null}
          <button className="btn btn-icon" onClick={() => setEditOpen(true)} aria-label="Editar" title="Editar">
            <Pencil size={15} />
          </button>
          <button
            className="btn btn-icon"
            aria-label={h.archived ? "Restaurar" : "Archivar"}
            title={h.archived ? "Restaurar" : "Archivar"}
            onClick={() => update.mutate({ archived: !h.archived }, { onSuccess: () => toast({ text: h.archived ? "Hábito restaurado" : "Hábito archivado", action: { label: "Deshacer", run: () => update.mutate({ archived: h.archived }) } }) })}
          >
            {h.archived ? <ArchiveRestore size={15} /> : <Archive size={15} />}
          </button>
          <button className="btn btn-icon btn-danger" onClick={() => setConfirm(true)} aria-label="Eliminar" title="Eliminar">
            <Trash2 size={15} />
          </button>
        </div>
      </div>

      <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(170px, 100%), 1fr))" }}>
        <Stat label="Racha actual" value={streakText(h)} />
        <Stat label="Mejor racha" value={streakText({ ...h, streak: { ...h.streak, current: h.streak.best } })} />
        <Stat label={`Consistencia${h.consistencyWindow ? ` · ${h.consistencyWindow}` : ""}`} value={h.consistency === null ? "—" : `${h.consistency} %`} />
        {h.weekProgress ? <Stat label="Esta semana" value={`${h.weekProgress.done} de ${h.weekProgress.target}`} /> : <Stat label="Meta del día" value={targetText(h) ?? "Hecho / no hecho"} />}
      </div>

      <section className="card" aria-labelledby="h-cal">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 id="h-cal" className="h2">
            Últimas 26 semanas
          </h2>
          <DayLegend />
        </div>
        <HabitCalendar days={calendar} weekStartsOn={user.weekStartsOn} onPick={h.archived ? undefined : openLog} />
      </section>

      <History h={h} />

      <HabitForm open={editOpen} onOpenChange={setEditOpen} habit={h} />
      <HabitLogDialog target={logTarget} onClose={() => setLogTarget(null)} />
      <Dialog open={confirm} onOpenChange={setConfirm} title={`¿Eliminar «${h.name}»?`} description="Se borran el hábito, todo su historial y la XP que te dio. Si solo quieres pausarlo, archívalo.">
        <div className="flex justify-end gap-2">
          <button className="btn" onClick={() => setConfirm(false)}>
            Cancelar
          </button>
          <button className="btn btn-danger" disabled={del.isPending} onClick={() => del.mutate(h.id, { onSuccess: () => (toast({ text: "Hábito eliminado" }), navigate("/habitos")) })}>
            Eliminar definitivamente
          </button>
        </div>
      </Dialog>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="card p-4!">
      <div className="text-[12px] text-muted">{label}</div>
      <div className="num mt-1 text-xl font-semibold">{value}</div>
    </div>
  );
}

/** Calendario por semanas (columnas) con el estado de cada día; tocar un día lo registra. */
function HabitCalendar({ days, weekStartsOn, onPick }: { days: { date: string; state: DayState; value: number | null }[]; weekStartsOn: 0 | 1; onPick?: (date: string) => void }) {
  const weeks = useMemo(() => {
    if (!days.length) return [];
    const first = new Date(`${days[0].date}T00:00:00Z`).getUTCDay();
    const offset = weekStartsOn === 1 ? (first + 6) % 7 : first;
    const cells: ((typeof days)[number] | null)[] = [...Array(offset).fill(null), ...days];
    const cols: (typeof cells)[] = [];
    for (let i = 0; i < cells.length; i += 7) cols.push(cells.slice(i, i + 7));
    return cols;
  }, [days, weekStartsOn]);
  return (
    <div className="overflow-x-auto pb-1">
      <div className="flex gap-1" role="group" aria-label="Calendario del hábito">
        {weeks.map((col, w) => (
          <div key={w} className="flex flex-col gap-1">
            {Array.from({ length: 7 }, (_, d) => {
              const c = col[d];
              if (!c) return <span key={d} className="h-3.5 w-3.5" />;
              const label = `${fmtDay(c.date, { weekday: "short", day: "numeric", month: "short" })}: ${STATE_LABEL[c.state]}${c.value !== null ? ` (${c.value})` : ""}`;
              return (
                <button
                  key={d}
                  type="button"
                  disabled={!onPick || c.state === "off"}
                  className="h-3.5 w-3.5 cursor-pointer rounded-[4px] border-0 p-0 disabled:cursor-default"
                  style={dayStyle(c.state)}
                  title={label}
                  aria-label={label}
                  onClick={() => onPick?.(c.date)}
                />
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

function History({ h }: { h: HabitSummaryDTO }) {
  const q = useHabitLogs(h.id);
  const clear = useClearHabitLog();
  const logs = q.data?.pages.flatMap((p) => p.logs) ?? [];
  const status = { DONE: "Hecho", PARTIAL: "Parcial", SKIPPED: "Descanso" } as const;
  return (
    <section className="card" aria-labelledby="h-hist">
      <h2 id="h-hist" className="h2 mb-2">
        Historial
      </h2>
      {q.isLoading ? (
        <Spinner />
      ) : logs.length === 0 ? (
        <p className="text-[13px] text-muted">Sin registros todavía.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="t">
            <thead>
              <tr>
                <th scope="col">Día</th>
                <th scope="col">Estado</th>
                {h.targetType !== "BOOLEAN" ? <th scope="col">Valor</th> : null}
                <th scope="col">Origen</th>
                <th scope="col">Nota</th>
                <th scope="col">
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.date}>
                  <td className="num whitespace-nowrap text-muted">{fmtDay(l.date, { weekday: "short", day: "numeric", month: "short" })}</td>
                  <td>
                    <span className="inline-flex items-center gap-2">
                      <span className="hc" style={dayStyle(l.status === "DONE" ? "done" : l.status === "PARTIAL" ? "partial" : "skipped")} />
                      {status[l.status]}
                    </span>
                  </td>
                  {h.targetType !== "BOOLEAN" ? <td className="num">{l.value ?? "—"}</td> : null}
                  <td className="text-muted">{l.source === "ROUTINE" ? "Rutina" : "Manual"}</td>
                  <td className="max-w-[280px] truncate text-muted">{l.note ?? ""}</td>
                  <td className="text-right">
                    <button className="btn btn-ghost btn-icon btn-sm" aria-label="Borrar registro" title="Borrar registro" onClick={() => clear.mutate({ habitId: h.id, date: l.date })}>
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {q.hasNextPage ? (
        <button className="btn btn-sm mt-4" onClick={() => q.fetchNextPage()} disabled={q.isFetchingNextPage}>
          Cargar más
        </button>
      ) : null}
    </section>
  );
}
