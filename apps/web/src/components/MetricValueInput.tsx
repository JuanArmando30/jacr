import type { MetricDTO } from "@jacr/shared";

export type DraftValue = string | boolean | number | null;

/** Campo de valor que se adapta al tipo de la métrica (DISENO.md §7.5). */
export function MetricValueInput({ metric, value, onChange, id, invalid }: { metric: MetricDTO; value: DraftValue; onChange: (v: DraftValue) => void; id?: string; invalid?: boolean }) {
  switch (metric.valueType) {
    case "BOOLEAN":
      return (
        <div className="flex gap-2" role="radiogroup" aria-label={metric.name}>
          {[
            { v: true, l: "Sí" },
            { v: false, l: "No" },
          ].map((o) => (
            <button key={o.l} type="button" role="radio" aria-checked={value === o.v} className={`scale w-20! ${value === o.v ? "on" : ""}`} onClick={() => onChange(o.v)}>
              {o.l}
            </button>
          ))}
        </div>
      );
    case "SCALE": {
      const min = metric.scaleMin ?? 1;
      const max = metric.scaleMax ?? 5;
      const labels = metric.scaleLabels ?? {};
      return (
        <div>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={metric.name}>
            {Array.from({ length: max - min + 1 }, (_, i) => min + i).map((n) => (
              <button key={n} type="button" role="radio" aria-checked={value === n} title={labels[String(n)]} className={`scale ${value === n ? "on" : ""}`} onClick={() => onChange(n)}>
                {n}
              </button>
            ))}
          </div>
          {typeof value === "number" && labels[String(value)] ? <p className="hint">{labels[String(value)]}</p> : null}
          {Object.keys(labels).length > 0 && typeof value !== "number" ? (
            <p className="hint">
              {min} = {labels[String(min)] ?? "mínimo"} · {max} = {labels[String(max)] ?? "máximo"}
            </p>
          ) : null}
        </div>
      );
    }
    case "TEXT":
      return <textarea id={id} className="input" maxLength={2000} value={typeof value === "string" ? value : ""} onChange={(e) => onChange(e.target.value)} aria-invalid={invalid} />;
    default: {
      const unit = metric.valueType === "DURATION" ? "min" : metric.valueType === "PERCENT" ? "%" : metric.unit;
      return (
        <div className="flex items-center gap-2">
          <input
            id={id}
            className="input num max-w-[200px]"
            type="number"
            inputMode="decimal"
            step="any"
            min={metric.valueType === "DURATION" || metric.valueType === "PERCENT" ? 0 : undefined}
            max={metric.valueType === "PERCENT" ? 100 : undefined}
            value={typeof value === "string" || typeof value === "number" ? value : ""}
            onChange={(e) => onChange(e.target.value)}
            aria-invalid={invalid}
            autoFocus
          />
          {unit ? <span className="text-muted">{unit}</span> : null}
        </div>
      );
    }
  }
}

/** Convierte el borrador del formulario al valor que espera la API, o null si está vacío. */
export function draftToValue(metric: MetricDTO, v: DraftValue): number | boolean | string | null {
  if (v === null || v === "") return null;
  if (metric.valueType === "BOOLEAN") return typeof v === "boolean" ? v : null;
  if (metric.valueType === "TEXT") return typeof v === "string" && v.trim() ? v : null;
  const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : null;
}
