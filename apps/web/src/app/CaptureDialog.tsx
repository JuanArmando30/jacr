/**
 * Captura rápida (tecla C o botón "Capturar"). En la etapa 1 solo existen las métricas;
 * el resto de tipos se muestran desactivados con la etapa en la que llegan.
 */
import type { MetricSummaryDTO } from "@jacr/shared";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { draftToValue, MetricValueInput, type DraftValue } from "../components/MetricValueInput";
import { Dialog, Field, Seg, useToast } from "../components/ui";
import { ApiError } from "../lib/api";
import { useAddEntry, useDeleteEntry, useMetrics } from "../lib/queries";

const TYPES = [
  { key: "metric", label: "Métrica", stage: 0 },
  { key: "task", label: "Tarea", stage: 2 },
  { key: "habit", label: "Hábito", stage: 2 },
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

export function CaptureDialog({ open, onOpenChange, metricId }: { open: boolean; onOpenChange: (o: boolean) => void; metricId?: string }) {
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
    <Dialog open={open} onOpenChange={onOpenChange} title="Capturar" description="Registra algo en segundos. Se guarda con la fecha y hora de ahora, salvo que elijas otra.">
      <div className="mb-5 flex flex-wrap gap-2" role="radiogroup" aria-label="Tipo de registro">
        {TYPES.map((t) => (
          <button key={t.key} type="button" role="radio" aria-checked={t.key === "metric"} disabled={t.stage > 0} className={`typebtn ${t.key === "metric" ? "on" : ""}`} title={t.stage ? `Llega en la etapa ${t.stage}` : undefined}>
            {t.label}
          </button>
        ))}
      </div>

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
    </Dialog>
  );
}
