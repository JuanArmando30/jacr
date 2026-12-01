/** Piezas de interfaz de los hábitos: check, tira de días, diálogo de registro y leyenda. */
import { describeFrequency, type DayState, type HabitSummaryDTO } from "@jacr/shared";
import { Check, Moon } from "lucide-react";
import { useEffect, useState } from "react";
import { ApiError } from "../lib/api";
import { fmtDay } from "../lib/format";
import { useClearHabitLog, useSetHabitLog } from "../lib/queries";
import { Dialog, Field, useToast } from "./ui";

export const STATE_LABEL: Record<DayState, string> = {
  done: "Hecho",
  partial: "Parcial",
  skipped: "Descanso",
  empty: "Sin registro",
  off: "No toca",
};

/** Estilo de un día: hecho (acento), parcial (acento suave), descanso (borde punteado), sin registro (neutro). */
export function dayStyle(state: DayState): React.CSSProperties {
  switch (state) {
    case "done":
      return { background: "var(--accent)" };
    case "partial":
      return { background: "color-mix(in srgb, var(--accent) 40%, var(--surface-2))" };
    case "skipped":
      return { background: "transparent", border: "1.5px dashed var(--border-strong)" };
    case "empty":
      return { background: "var(--h0)" };
    default:
      return { background: "transparent", border: "1px solid var(--border)" };
  }
}

export function targetText(h: Pick<HabitSummaryDTO, "targetType" | "targetValue" | "unit">) {
  if (h.targetType === "BOOLEAN" || h.targetValue === null) return null;
  const unit = h.targetType === "DURATION" ? "min" : (h.unit ?? "");
  return `${h.targetValue.toLocaleString("es-MX")}${unit ? ` ${unit}` : ""}`;
}

export function habitDetail(h: HabitSummaryDTO) {
  const parts = [describeFrequency(h.frequency)];
  const t = targetText(h);
  if (t) parts.push(`meta ${t}`);
  if (h.weekProgress) parts.push(`${h.weekProgress.done} de ${h.weekProgress.target} esta semana`);
  return parts.join(" · ");
}

export function streakText(h: HabitSummaryDTO) {
  const n = h.streak.current;
  return h.streak.unit === "weeks" ? `${n} ${n === 1 ? "semana" : "semanas"}` : `${n} ${n === 1 ? "día" : "días"}`;
}

/** Abre el diálogo de registro: para hábitos con cantidad, descanso o nota. */
export interface LogTarget {
  habit: HabitSummaryDTO;
  date: string;
}

/**
 * Check rápido. Sí/no: marca o desmarca. Con cantidad o duración: abre el diálogo.
 * Muestra "Deshacer" en lugar de pedir confirmación.
 */
export function HabitCheck({ habit, date, onOpenLog, size = 22 }: { habit: HabitSummaryDTO; date: string; onOpenLog: (t: LogTarget) => void; size?: number }) {
  const set = useSetHabitLog();
  const clear = useClearHabitLog();
  const toast = useToast();
  const status = habit.last14.find((d) => d.date === date)?.state ?? (date === habit.last14.at(-1)?.date ? (habit.today.status === "DONE" ? "done" : "empty") : "empty");
  const on = status === "done";

  function toggle() {
    if (habit.targetType !== "BOOLEAN" || status === "partial" || status === "skipped") return onOpenLog({ habit, date });
    if (on) {
      clear.mutate({ habitId: habit.id, date }, { onSuccess: () => toast({ text: `«${habit.name}» desmarcado`, action: { label: "Deshacer", run: () => set.mutate({ habitId: habit.id, date }) } }) });
    } else {
      set.mutate(
        { habitId: habit.id, date },
        {
          onSuccess: (r) => toast({ text: r.xp ? `«${habit.name}» hecho · +${r.xp} XP` : `«${habit.name}» hecho`, action: { label: "Deshacer", run: () => clear.mutate({ habitId: habit.id, date }) } }),
          onError: (e) => toast({ text: e.message, tone: "error" }),
        },
      );
    }
  }

  return (
    <button
      type="button"
      className={`check cursor-pointer ${on ? "on" : ""}`}
      style={{ width: size, height: size, ...(status === "partial" ? dayStyle("partial") : status === "skipped" ? dayStyle("skipped") : {}) }}
      onClick={toggle}
      aria-pressed={on}
      aria-label={`${habit.name}: ${STATE_LABEL[status]}. ${on ? "Desmarcar" : "Marcar como hecho"}`}
      title={STATE_LABEL[status]}
    >
      {on ? <Check size={12} strokeWidth={3.4} /> : status === "skipped" ? <Moon size={10} className="text-muted" /> : null}
    </button>
  );
}

/** Tira de los últimos 14 días; cada día se puede tocar para registrarlo (útil para ponerte al día). */
export function DayStrip({ habit, onOpenLog }: { habit: HabitSummaryDTO; onOpenLog: (t: LogTarget) => void }) {
  const set = useSetHabitLog();
  const clear = useClearHabitLog();
  return (
    <div className="flex gap-[3px]" role="group" aria-label={`Últimos 14 días de ${habit.name}`}>
      {habit.last14.map((d) => {
        const clickable = d.state !== "off" || (d.date >= habit.startDate && habit.frequency.type === "days");
        const label = `${fmtDay(d.date, { weekday: "short", day: "numeric", month: "short" })}: ${STATE_LABEL[d.state]}${d.value !== null ? ` (${d.value})` : ""}`;
        return (
          <button
            key={d.date}
            type="button"
            disabled={!clickable}
            title={label}
            aria-label={label}
            className="h-3.5 w-3.5 flex-none cursor-pointer rounded-[4px] border-0 p-0 disabled:cursor-default"
            style={dayStyle(d.state)}
            onClick={() => {
              if (habit.targetType !== "BOOLEAN" || d.state === "partial" || d.state === "skipped") return onOpenLog({ habit, date: d.date });
              if (d.state === "done") clear.mutate({ habitId: habit.id, date: d.date });
              else set.mutate({ habitId: habit.id, date: d.date });
            }}
          />
        );
      })}
    </div>
  );
}

export function DayLegend() {
  return (
    <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted" aria-hidden="true">
      {(["done", "partial", "skipped", "empty"] as DayState[]).map((s) => (
        <span key={s} className="inline-flex items-center gap-1.5">
          <span className="hc" style={dayStyle(s)} />
          {STATE_LABEL[s]}
        </span>
      ))}
    </div>
  );
}

/** Registrar un día: cantidad (si aplica), descanso, nota, o borrar el registro. */
export function HabitLogDialog({ target, onClose }: { target: LogTarget | null; onClose: () => void }) {
  const set = useSetHabitLog();
  const clear = useClearHabitLog();
  const toast = useToast();
  const h = target?.habit;
  const day = h?.last14.find((d) => d.date === target?.date);
  const [value, setValue] = useState("");
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!target) return;
    setValue(day?.value != null ? String(day.value) : "");
    setNote("");
    setErr(null);
  }, [target, day?.value]);

  if (!h || !target) return null;
  const numeric = h.targetType !== "BOOLEAN";
  const unit = h.targetType === "DURATION" ? "min" : (h.unit ?? "");

  async function save(skipped: boolean) {
    if (!h || !target) return;
    const n = Number(value.replace(",", "."));
    if (!skipped && numeric && (!value.trim() || !Number.isFinite(n) || n < 0)) return setErr("Indica cuánto hiciste");
    try {
      const r = await set.mutateAsync({ habitId: h.id, date: target.date, skipped, value: numeric && !skipped ? n : null, note: note.trim() || undefined });
      onClose();
      toast({ text: skipped ? `Descanso registrado en «${h.name}»` : r.xp ? `«${h.name}» hecho · +${r.xp} XP` : r.log.status === "PARTIAL" ? `«${h.name}»: avance guardado` : `«${h.name}» guardado` });
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "No se pudo guardar");
    }
  }

  const when = target.date === h.last14.at(-1)?.date ? "Hoy" : fmtDay(target.date, { weekday: "long", day: "numeric", month: "long" });

  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && onClose()} title={h.name} description={`${when} · ${habitDetail(h)}`}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          save(false);
        }}
      >
        {numeric ? (
          <Field label={`¿Cuánto? (meta ${targetText(h)})`} htmlFor="hl-value" error={err ?? undefined}>
            <div className="flex flex-wrap items-center gap-2">
              <input id="hl-value" className="input num max-w-[160px]" type="number" inputMode="decimal" step="any" min={0} value={value} onChange={(e) => (setValue(e.target.value), setErr(null))} autoFocus />
              {unit ? <span className="text-muted">{unit}</span> : null}
              <button type="button" className="btn btn-sm" onClick={() => setValue(String(h.targetValue ?? 1))}>
                Meta completa
              </button>
              {h.targetType === "COUNT" ? (
                <button type="button" className="btn btn-sm" onClick={() => setValue(String((Number(value) || 0) + 1))}>
                  +1
                </button>
              ) : null}
            </div>
          </Field>
        ) : err ? (
          <p className="error-text m-0">{err}</p>
        ) : null}
        <Field label="Nota (opcional)" htmlFor="hl-note">
          <input id="hl-note" className="input" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <div className="flex flex-wrap justify-between gap-2">
          <div className="flex gap-2">
            <button type="button" className="btn btn-sm" onClick={() => save(true)} title="Un descanso planificado no rompe la racha">
              <Moon size={14} /> Descanso
            </button>
            {day && day.state !== "empty" && day.state !== "off" ? (
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={() => {
                  clear.mutate({ habitId: h.id, date: target.date });
                  onClose();
                }}
              >
                Borrar registro
              </button>
            ) : null}
          </div>
          <button className="btn btn-primary" disabled={set.isPending}>
            {numeric ? "Guardar" : "Marcar como hecho"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
