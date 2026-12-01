/**
 * Captura rápida (tecla C o botón "Capturar"). Métricas y hábitos; el resto de tipos se
 * muestran desactivados con la etapa en la que llegan.
 */
import { addDays, localDate, type MetricSummaryDTO } from "@jacr/shared";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { draftToValue, MetricValueInput, type DraftValue } from "../components/MetricValueInput";
import { Dialog, Field, Seg, useToast } from "../components/ui";
import { ApiError } from "../lib/api";
import { useAddEntry, useClearHabitLog, useDeleteEntry, useHabits, useMetrics, useSetHabitLog } from "../lib/queries";
import { habitDetail, targetText } from "../components/habitBits";
import { useApp, type CaptureTarget } from "./Layout";

type Kind = "metric" | "habit";

const TYPES = [
  { key: "habit", label: "Hábito", stage: 0 },
  { key: "metric", label: "Métrica", stage: 0 },
  { key: "task", label: "Tarea", stage: 2 },
  { key: "journal", label: "Reflexión", stage: 3 },
  { key: "note", label: "Nota", stage: 3 },
  { key: "english", label: "Inglés", stage: 4 },
  { key: "workout", label: "Entrenamiento", stage: 5 },
];

type When = "now" | "yesterday" | "custom";

function toLocalInput(d: Date) {
  const off = d.getTimezoneOffset() * 60_000;
  return new Date(d.getTime() - off).toISOString().slice(0, 16);
}

export function CaptureDialog({ open, onOpenChange, target }: { open: boolean; onOpenChange: (o: boolean) => void; target?: CaptureTarget }) {
  const habits = useHabits();
  const [kind, setKind] = useState<Kind>("habit");
  useEffect(() => {
    if (!open) return;
    setKind(target?.metricId ? "metric" : target?.habitId ? "habit" : (habits.data?.length ?? 0) > 0 ? "habit" : "metric");
  }, [open, target]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Capturar" description="Registra algo en segundos.">
      <div className="mb-5 flex flex-wrap gap-2" role="radiogroup" aria-label="Tipo de registro">
        {TYPES.map((t) => (
          <button
            key={t.key}
            type="button"
            role="radio"
            aria-checked={t.key === kind}
            disabled={t.stage > 0}
            className={`typebtn ${t.key === kind ? "on" : ""}`}
            title={t.stage ? `Llega en la etapa ${t.stage}` : undefined}
            onClick={() => (t.key === "metric" || t.key === "habit") && setKind(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {kind === "metric" ? <MetricCapture open={open} onOpenChange={onOpenChange} metricId={target?.metricId} /> : <HabitCapture open={open} onOpenChange={onOpenChange} habitId={target?.habitId} />}
    </Dialog>
  );
}

function MetricCapture({ open, onOpenChange, metricId }: { open: boolean; onOpenChange: (o: boolean) => void; metricId?: string }) {
  const metrics = useMetrics();
  const add = useAddEntry();
  const undo = useDeleteEntry();
  const toast = useToast();
  const [selected, setSelected] = useState<string>("");
  const [value, setValue] = useState<DraftValue>(null);
  const [note, setNote] = useState("");
  const [when, setWhen] = useState<When>("now");
  const [custom, setCustom] = useState(() => toLocalInput(new Date()));
  const [error, setError] = useState<string | null>(null);

  const list = metrics.data ?? [];
  const metric: MetricSummaryDTO | undefined = useMemo(() => list.find((m) => m.id === selected), [list, selected]);

  useEffect(() => {
    if (!open) return;
    setSelected(metricId ?? list[0]?.id ?? "");
    setValue(null);
    setNote("");
    setWhen("now");
    setCustom(toLocalInput(new Date()));
    setError(null);
  }, [open, metricId]);

  useEffect(() => {
    if (open && !selected && list.length) setSelected(metricId ?? list[0].id);
  }, [open, selected, list, metricId]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!metric) return;
    const v = draftToValue(metric, value);
    if (v === null) {
      setError("Escribe o elige un valor");
      return;
    }
    const recordedAt = when === "now" ? undefined : when === "yesterday" ? new Date(Date.now() - 86_400_000).toISOString() : new Date(custom).toISOString();
    try {
      const r = await add.mutateAsync({ metricId: metric.id, value: v, note: note.trim() || null, recordedAt });
      onOpenChange(false);
      toast({
        text: r.xp > 0 ? `${metric.name} registrada · +${r.xp} XP` : `${metric.name} registrada`,
        action: { label: "Deshacer", run: () => undo.mutate({ id: r.entry.id, metricId: metric.id }) },
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo guardar");
    }
  }

  return (
    <>
      {metrics.isLoading ? null : list.length === 0 ? (
        <div className="text-[13px] text-muted">
          Aún no tienes métricas.{" "}
          <Link to="/metricas" onClick={() => onOpenChange(false)}>
            Crea la primera
          </Link>{" "}
          o activa una de las sugeridas.
        </div>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4">
          <Field label="Métrica" htmlFor="cap-metric">
            <select id="cap-metric" className="input" value={selected} onChange={(e) => (setSelected(e.target.value), setValue(null), setError(null))}>
              {list.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
            {metric ? <p className="hint">{metric.description}</p> : null}
          </Field>
          {metric ? (
            <Field label="Valor" htmlFor="cap-value" error={error ?? undefined}>
              <MetricValueInput key={metric.id} id="cap-value" metric={metric} value={value} onChange={(v) => (setValue(v), setError(null))} invalid={!!error} />
            </Field>
          ) : null}
          <Field label="Cuándo">
            <div className="flex flex-wrap items-center gap-3">
              <Seg<When>
                label="Cuándo"
                value={when}
                onChange={setWhen}
                options={[
                  { value: "now", label: "Ahora" },
                  { value: "yesterday", label: "Ayer" },
                  { value: "custom", label: "Otra fecha" },
                ]}
              />
              {when === "custom" ? <input type="datetime-local" className="input max-w-[220px]" value={custom} max={toLocalInput(new Date())} onChange={(e) => setCustom(e.target.value)} aria-label="Fecha y hora" /> : null}
            </div>
          </Field>
          <Field label="Nota (opcional)" htmlFor="cap-note">
            <input id="cap-note" className="input" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Contexto que quieras recordar" />
          </Field>
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" className="btn" onClick={() => onOpenChange(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary" disabled={add.isPending || !metric}>
              {add.isPending ? "Guardando…" : "Guardar"}
            </button>
          </div>
        </form>
      )}
    </>
  );
}

function HabitCapture({ open, onOpenChange, habitId }: { open: boolean; onOpenChange: (o: boolean) => void; habitId?: string }) {
  const { user } = useApp();
  const habits = useHabits();
  const set = useSetHabitLog();
  const clear = useClearHabitLog();
  const toast = useToast();
  const list = (habits.data ?? []).filter((h) => !h.archived);
  const [selected, setSelected] = useState("");
  const [day, setDay] = useState<"today" | "yesterday">("today");
  const [value, setValue] = useState("");
  const [skipped, setSkipped] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const habit = list.find((h) => h.id === selected);

  useEffect(() => {
    if (!open) return;
    // Por defecto, el primer hábito pendiente de hoy
    setSelected(habitId ?? list.find((h) => h.dueToday)?.id ?? list[0]?.id ?? "");
    setDay("today");
    setValue("");
    setSkipped(false);
    setNote("");
    setError(null);
  }, [open, habitId, habits.data]);

  if (habits.isLoading) return null;
  if (list.length === 0)
    return (
      <div className="text-[13px] text-muted">
        Aún no tienes hábitos.{" "}
        <Link to="/habitos?nuevo=1" onClick={() => onOpenChange(false)}>
          Crea el primero
        </Link>
        .
      </div>
    );

  const today = localDate(new Date(), user.timezone);
  const date = day === "today" ? today : addDays(today, -1);
  const numeric = habit && habit.targetType !== "BOOLEAN";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!habit) return;
    const n = Number(value.replace(",", "."));
    if (numeric && !skipped && (!value.trim() || !Number.isFinite(n) || n < 0)) return setError("Indica cuánto hiciste");
    try {
      const r = await set.mutateAsync({ habitId: habit.id, date, skipped, value: numeric && !skipped ? n : null, note: note.trim() || undefined });
      onOpenChange(false);
      toast({
        text: skipped ? `Descanso en «${habit.name}»` : r.xp ? `«${habit.name}» · +${r.xp} XP` : r.log.status === "PARTIAL" ? `«${habit.name}»: avance guardado` : `«${habit.name}» guardado`,
        action: { label: "Deshacer", run: () => clear.mutate({ habitId: habit.id, date }) },
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo guardar");
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field label="Hábito" htmlFor="cap-habit">
        <select id="cap-habit" className="input" value={selected} onChange={(e) => (setSelected(e.target.value), setValue(""), setError(null))}>
          {list.map((h) => (
            <option key={h.id} value={h.id}>
              {h.name}
              {h.today.status === "DONE" ? " ✓" : ""}
            </option>
          ))}
        </select>
        {habit ? <p className="hint">{habitDetail(habit)}</p> : null}
      </Field>
      <Field label="Día">
        <Seg<"today" | "yesterday">
          label="Día"
          value={day}
          onChange={setDay}
          options={[
            { value: "today", label: "Hoy" },
            { value: "yesterday", label: "Ayer" },
          ]}
        />
      </Field>
      {numeric && !skipped ? (
        <Field label={`¿Cuánto? (meta ${targetText(habit)})`} htmlFor="cap-hvalue" error={error ?? undefined}>
          <div className="flex items-center gap-2">
            <input id="cap-hvalue" className="input num max-w-[160px]" type="number" inputMode="decimal" step="any" min={0} value={value} onChange={(e) => (setValue(e.target.value), setError(null))} autoFocus />
            <span className="text-muted">{habit.targetType === "DURATION" ? "min" : (habit.unit ?? "")}</span>
          </div>
        </Field>
      ) : error ? (
        <p className="error-text m-0">{error}</p>
      ) : null}
      <label className="flex cursor-pointer items-center gap-2 text-[13px]">
        <input type="checkbox" checked={skipped} onChange={(e) => setSkipped(e.target.checked)} />
        Día de descanso (no rompe la racha)
      </label>
      <Field label="Nota (opcional)" htmlFor="cap-hnote">
        <input id="cap-hnote" className="input" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" className="btn" onClick={() => onOpenChange(false)}>
          Cancelar
        </button>
        <button type="submit" className="btn btn-primary" disabled={set.isPending || !habit}>
          {skipped ? "Guardar descanso" : numeric ? "Guardar" : "Marcar como hecho"}
        </button>
      </div>
    </form>
  );
}
