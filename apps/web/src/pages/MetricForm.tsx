import {
  AGGREGATION_LABELS,
  AGGREGATIONS_BY_TYPE,
  DIRECTION_LABELS,
  FREQUENCY_LABELS,
  METRIC_DIRECTIONS,
  METRIC_FREQUENCIES,
  METRIC_VALUE_TYPES,
  VALUE_TYPE_LABELS,
  type MetricAggregation,
  type MetricDirection,
  type MetricDTO,
  type MetricFrequency,
  type MetricValueType,
} from "@jacr/shared";
import { useEffect, useState, type FormEvent } from "react";
import { Dialog, Field } from "../components/ui";
import { ApiError } from "../lib/api";
import { useAreas, useCreateMetric, useUpdateMetric } from "../lib/queries";

interface Draft {
  name: string;
  description: string;
  areaId: string;
  valueType: MetricValueType;
  unit: string;
  scaleMin: string;
  scaleMax: string;
  labelMin: string;
  labelMax: string;
  aggregation: MetricAggregation;
  frequency: MetricFrequency;
  direction: MetricDirection;
  periodTarget: string;
  tags: string;
}

function fromMetric(m?: MetricDTO): Draft {
  return {
    name: m?.name ?? "",
    description: m?.description ?? "",
    areaId: m?.areaId ?? "",
    valueType: m?.valueType ?? "NUMBER",
    unit: m?.unit ?? "",
    scaleMin: String(m?.scaleMin ?? 1),
    scaleMax: String(m?.scaleMax ?? 5),
    labelMin: m?.scaleLabels?.[String(m?.scaleMin ?? 1)] ?? "",
    labelMax: m?.scaleLabels?.[String(m?.scaleMax ?? 5)] ?? "",
    aggregation: m?.aggregation ?? "SUM",
    frequency: m?.frequency ?? "DAILY",
    direction: m?.direction ?? "NEUTRAL",
    periodTarget: m?.periodTarget != null ? String(m.periodTarget) : "",
    tags: m?.tags.join(", ") ?? "",
  };
}

/** Crear o editar una métrica. El tipo de valor no se puede cambiar después de crearla. */
export function MetricForm({ open, onOpenChange, metric, onSaved }: { open: boolean; onOpenChange: (o: boolean) => void; metric?: MetricDTO; onSaved?: (id: string) => void }) {
  const areas = useAreas();
  const create = useCreateMetric();
  const update = useUpdateMetric(metric?.id ?? "");
  const [d, setD] = useState<Draft>(() => fromMetric(metric));
  const [err, setErr] = useState<ApiError | null>(null);
  const editing = !!metric;

  useEffect(() => {
    if (open) {
      setD(fromMetric(metric));
      setErr(null);
    }
  }, [open, metric]);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((p) => ({ ...p, [k]: v }));
  const aggs = AGGREGATIONS_BY_TYPE[d.valueType];
  const canTarget = d.valueType !== "TEXT" && d.frequency !== "ADHOC";

  function changeType(t: MetricValueType) {
    setD((p) => ({ ...p, valueType: t, aggregation: AGGREGATIONS_BY_TYPE[t][0], periodTarget: t === "TEXT" ? "" : p.periodTarget }));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr(null);
    const min = Number(d.scaleMin);
    const max = Number(d.scaleMax);
    const labels: Record<string, string> = {};
    if (d.labelMin.trim()) labels[String(min)] = d.labelMin.trim();
    if (d.labelMax.trim()) labels[String(max)] = d.labelMax.trim();
    const body = {
      name: d.name,
      description: d.description,
      areaId: d.areaId || null,
      unit: d.valueType === "NUMBER" ? d.unit.trim() || null : null,
      ...(d.valueType === "SCALE" ? { scaleMin: min, scaleMax: max, scaleLabels: Object.keys(labels).length ? labels : null } : {}),
      aggregation: d.aggregation,
      frequency: d.frequency,
      direction: d.direction,
      periodTarget: canTarget && d.periodTarget.trim() ? Number(d.periodTarget) : null,
      tags: d.tags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
    };
    try {
      if (editing) {
        await update.mutateAsync(body);
        onSaved?.(metric!.id);
      } else {
        const r = await create.mutateAsync({ ...body, valueType: d.valueType });
        onSaved?.(r.metric.id);
      }
      onOpenChange(false);
    } catch (e) {
      setErr(e instanceof ApiError ? e : new ApiError(0, "No se pudo guardar"));
    }
  }

  const f = (path: string) => err?.field(path);
  const busy = create.isPending || update.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={editing ? "Editar métrica" : "Nueva métrica"} description="Cada métrica necesita un propósito: ¿qué decisión te ayuda a tomar?" wide>
      <form onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field label="Nombre" htmlFor="mf-name" error={f("name")}>
            <input id="mf-name" className="input" maxLength={60} required value={d.name} onChange={(e) => set("name", e.target.value)} placeholder="Horas de sueño" autoFocus />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="Propósito" htmlFor="mf-desc" error={f("description")} hint="Ejemplo: «Saber si duermo lo suficiente y relacionarlo con mi energía».">
            <textarea id="mf-desc" className="input" maxLength={500} required value={d.description} onChange={(e) => set("description", e.target.value)} style={{ minHeight: 64 }} />
          </Field>
        </div>
        <Field label="Tipo de valor" htmlFor="mf-type" hint={editing ? "No se puede cambiar: los registros dejarían de tener sentido." : undefined}>
          <select id="mf-type" className="input" value={d.valueType} disabled={editing} onChange={(e) => changeType(e.target.value as MetricValueType)}>
            {METRIC_VALUE_TYPES.map((t) => (
              <option key={t} value={t}>
                {VALUE_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Área" htmlFor="mf-area" error={f("areaId")}>
          <select id="mf-area" className="input" value={d.areaId} onChange={(e) => set("areaId", e.target.value)}>
            <option value="">Sin área</option>
            {areas.data
              ?.filter((a) => !a.archived || a.id === d.areaId)
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
          </select>
        </Field>
        {d.valueType === "NUMBER" ? (
          <Field label="Unidad (opcional)" htmlFor="mf-unit" error={f("unit")}>
            <input id="mf-unit" className="input" maxLength={16} value={d.unit} onChange={(e) => set("unit", e.target.value)} placeholder="km, kg, h, páginas…" />
          </Field>
        ) : null}
        {d.valueType === "SCALE" ? (
          <>
            <Field label="Escala" error={f("scaleMax")}>
              <div className="flex items-center gap-2">
                <input className="input num w-20" type="number" min={0} max={9} value={d.scaleMin} onChange={(e) => set("scaleMin", e.target.value)} aria-label="Mínimo" />
                <span className="text-muted">a</span>
                <input className="input num w-20" type="number" min={1} max={10} value={d.scaleMax} onChange={(e) => set("scaleMax", e.target.value)} aria-label="Máximo" />
              </div>
            </Field>
            <Field label="Etiquetas de los extremos (opcional)">
              <div className="flex gap-2">
                <input className="input" maxLength={24} value={d.labelMin} onChange={(e) => set("labelMin", e.target.value)} placeholder="Muy baja" aria-label="Etiqueta del mínimo" />
                <input className="input" maxLength={24} value={d.labelMax} onChange={(e) => set("labelMax", e.target.value)} placeholder="Muy alta" aria-label="Etiqueta del máximo" />
              </div>
            </Field>
          </>
        ) : null}
        <Field label="Frecuencia esperada" htmlFor="mf-freq">
          <select id="mf-freq" className="input" value={d.frequency} onChange={(e) => set("frequency", e.target.value as MetricFrequency)}>
            {METRIC_FREQUENCIES.map((t) => (
              <option key={t} value={t}>
                {FREQUENCY_LABELS[t]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Cómo se resume en el periodo" htmlFor="mf-agg" error={f("aggregation")}>
          <select id="mf-agg" className="input" value={d.aggregation} onChange={(e) => set("aggregation", e.target.value as MetricAggregation)}>
            {aggs.map((a) => (
              <option key={a} value={a}>
                {d.valueType === "BOOLEAN" && a === "SUM" ? "Número de «sí»" : d.valueType === "BOOLEAN" && a === "AVG" ? "Proporción de «sí»" : AGGREGATION_LABELS[a]}
              </option>
            ))}
          </select>
        </Field>
        {d.valueType !== "TEXT" ? (
          <Field label="Dirección" htmlFor="mf-dir" hint="Solo colorea las tendencias cuando tiene sentido.">
            <select id="mf-dir" className="input" value={d.direction} onChange={(e) => set("direction", e.target.value as MetricDirection)}>
              {METRIC_DIRECTIONS.map((t) => (
                <option key={t} value={t}>
                  {DIRECTION_LABELS[t]}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        {canTarget ? (
          <Field label={`Meta por ${d.frequency === "DAILY" ? "día" : d.frequency === "WEEKLY" ? "semana" : "mes"} (opcional)`} htmlFor="mf-target" error={f("periodTarget")}>
            <input id="mf-target" className="input num" type="number" step="any" min={0} value={d.periodTarget} onChange={(e) => set("periodTarget", e.target.value)} />
          </Field>
        ) : null}
        <div className="sm:col-span-2">
          <Field label="Etiquetas (opcional)" htmlFor="mf-tags" hint="Separadas por comas." error={err?.fields.find((x) => x.path.startsWith("tags"))?.message}>
            <input id="mf-tags" className="input" value={d.tags} onChange={(e) => set("tags", e.target.value)} placeholder="salud, rutina" />
          </Field>
        </div>
        {err && !err.fields.length ? (
          <p className="error-text m-0 sm:col-span-2" role="alert">
            {err.message}
          </p>
        ) : null}
        <div className="flex justify-end gap-2 sm:col-span-2">
          <button type="button" className="btn" onClick={() => onOpenChange(false)}>
            Cancelar
          </button>
          <button className="btn btn-primary" disabled={busy}>
            {busy ? "Guardando…" : editing ? "Guardar cambios" : "Crear métrica"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
