import type { HabitSummaryDTO, RoutineDTO } from "@jacr/shared";
import { Check, Pencil } from "lucide-react";
import { useCompleteRoutine, useUndoRoutine } from "../lib/queries";
import { dayStyle } from "./habitBits";
import { useToast } from "./ui";

/** Tarjeta de una rutina con sus pasos y el botón para completarla (o deshacerla) hoy. */
export function RoutineCard({ routine, habits, today, onEdit, compact }: { routine: RoutineDTO; habits: HabitSummaryDTO[]; today: string; onEdit?: () => void; compact?: boolean }) {
  const complete = useCompleteRoutine();
  const undo = useUndoRoutine();
  const toast = useToast();
  const byId = new Map(habits.map((h) => [h.id, h]));
  const pending = routine.items.filter((i) => i.habitId && byId.get(i.habitId)?.today.status !== "DONE").length;

  function run() {
    complete.mutate(
      { id: routine.id },
      {
        onSuccess: (r) =>
          toast({
            text: `${routine.name} completada · +${r.xp} XP${r.markedHabits.length ? ` · ${r.markedHabits.length} ${r.markedHabits.length === 1 ? "hábito marcado" : "hábitos marcados"}` : ""}`,
            action: { label: "Deshacer", run: () => undo.mutate({ id: routine.id, date: r.date }) },
          }),
        onError: (e) => toast({ text: e.message, tone: "error" }),
      },
    );
  }

  return (
    <div className={compact ? "w-full" : "card"}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="font-medium">{routine.name}</div>
          <div className="text-[12px] text-muted">
            {routine.doneToday ? "Completada hoy" : pending ? `${pending} ${pending === 1 ? "hábito pendiente" : "hábitos pendientes"} · ${routine.items.length} pasos` : `${routine.items.length} pasos`}
          </div>
        </div>
        <div className="flex gap-2">
          {onEdit ? (
            <button className="btn btn-ghost btn-icon btn-sm" onClick={onEdit} aria-label={`Editar ${routine.name}`}>
              <Pencil size={14} />
            </button>
          ) : null}
          {routine.doneToday ? (
            <button className="btn btn-sm" onClick={() => undo.mutate({ id: routine.id, date: today })} disabled={undo.isPending}>
              Deshacer
            </button>
          ) : (
            <button className="btn btn-primary btn-sm" onClick={run} disabled={complete.isPending || routine.archived}>
              <Check size={14} strokeWidth={2.6} /> Completar rutina
            </button>
          )}
        </div>
      </div>
      {!compact ? (
        <ol className="m-0 mt-3 flex list-none flex-col gap-1 p-0">
          {routine.items.map((i) => {
            const h = i.habitId ? byId.get(i.habitId) : undefined;
            const st = h ? (h.today.status === "DONE" ? "done" : h.today.status === "PARTIAL" ? "partial" : h.today.status === "SKIPPED" ? "skipped" : "empty") : routine.doneToday ? "done" : "empty";
            return (
              <li key={i.id} className="flex items-center gap-2.5 py-1 text-[13px]">
                <span className="hc flex-none" style={dayStyle(st)} aria-hidden="true" />
                <span className={st === "done" ? "text-muted" : ""}>{h?.name ?? i.label ?? "Hábito archivado"}</span>
                {!h && i.label ? <span className="text-[11px] text-muted">· paso libre</span> : null}
              </li>
            );
          })}
        </ol>
      ) : null}
    </div>
  );
}
