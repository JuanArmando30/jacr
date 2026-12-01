/**
 * Primer uso: el sistema PROPONE áreas de vida (atributos del personaje) y métricas con su
 * propósito escrito. Nada se crea sin que lo elijas.
 */
import { AREA_SUGGESTIONS, METRIC_TEMPLATES } from "@jacr/shared";
import { Check } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { ErrorBox } from "../components/ui";
import { api } from "../lib/api";
import { useCreateAreas, useMe } from "../lib/queries";
import { useQueryClient } from "@tanstack/react-query";
import type { AreaDTO } from "@jacr/shared";

export function Onboarding() {
  const me = useMe();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const createAreas = useCreateAreas();
  const [step, setStep] = useState<1 | 2>(1);
  const [areas, setAreas] = useState<Set<string>>(new Set(["Aprendizaje", "Salud física", "Mente", "Carrera"]));
  const [metrics, setMetrics] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const toggle = (set: Set<string>, key: string, update: (s: Set<string>) => void) => {
    const next = new Set(set);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    update(next);
  };

  async function finish() {
    setBusy(true);
    setError(null);
    try {
      let created: AreaDTO[] = [];
      if (areas.size) {
        created = (await createAreas.mutateAsync(AREA_SUGGESTIONS.filter((a) => areas.has(a.name)))).areas;
      }
      for (const t of METRIC_TEMPLATES.filter((t) => metrics.has(t.key))) {
        const { key: _key, areaName, ...input } = t;
        await api.post("/metrics", { ...input, areaId: created.find((a) => a.name === areaName)?.id ?? null });
      }
      await qc.invalidateQueries();
      navigate("/", { replace: true });
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  }

  const name = me.data?.name.split(" ")[0] ?? "";

  return (
    <div className="mx-auto max-w-[720px] px-4 py-10 md:py-16">
      <p className="eyebrow">Paso {step} de 2</p>
      {step === 1 ? (
        <>
          <h1 className="mb-2 mt-1.5 text-[26px] font-semibold tracking-tight">Hola, {name}. ¿Qué áreas de tu vida quieres seguir?</h1>
          <p className="mb-6 text-muted">Cada área es un atributo de tu personaje: sube de nivel con lo que registras en ella. Puedes cambiarlas cuando quieras en Ajustes.</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {AREA_SUGGESTIONS.map((a) => {
              const on = areas.has(a.name);
              return (
                <button key={a.name} type="button" aria-pressed={on} onClick={() => toggle(areas, a.name, setAreas)} className="card flex cursor-pointer items-center gap-3 text-left" style={{ borderColor: on ? "var(--hi)" : undefined, padding: 16, font: "inherit", color: "inherit" }}>
                  <span className={`check ${on ? "on" : ""}`}>{on ? <Check size={12} strokeWidth={3.4} /> : null}</span>
                  <span className="flex-1">
                    <span className="block font-medium">{a.name}</span>
                    <span className="text-[12px] text-muted">Atributo: {a.attribute}</span>
                  </span>
                </button>
              );
            })}
          </div>
          <div className="mt-8 flex justify-end gap-2">
            <button className="btn btn-primary" onClick={() => setStep(2)}>
              Continuar
            </button>
          </div>
        </>
      ) : (
        <>
          <h1 className="mb-2 mt-1.5 text-[26px] font-semibold tracking-tight">¿Empiezas con alguna métrica?</h1>
          <p className="mb-6 text-muted">Son sugerencias, no obligaciones. Cada una dice para qué sirve: si no te ayuda a decidir algo, no la actives. Después podrás crear las tuyas.</p>
          <div className="flex flex-col gap-3">
            {METRIC_TEMPLATES.map((t) => {
              const on = metrics.has(t.key);
              return (
                <button key={t.key} type="button" aria-pressed={on} onClick={() => toggle(metrics, t.key, setMetrics)} className="card flex cursor-pointer items-start gap-3 text-left" style={{ borderColor: on ? "var(--hi)" : undefined, padding: 16, font: "inherit", color: "inherit" }}>
                  <span className={`check mt-0.5 ${on ? "on" : ""}`}>{on ? <Check size={12} strokeWidth={3.4} /> : null}</span>
                  <span className="flex-1">
                    <span className="block font-medium">{t.name}</span>
                    <span className="block text-[13px] text-muted">{t.description}</span>
                  </span>
                  {areas.has(t.areaName) ? <span className="tag">{t.areaName}</span> : null}
                </button>
              );
            })}
          </div>
          {error ? (
            <div className="mt-4">
              <ErrorBox error={error} />
            </div>
          ) : null}
          <div className="mt-8 flex justify-between gap-2">
            <button className="btn" onClick={() => setStep(1)} disabled={busy}>
              Atrás
            </button>
            <button className="btn btn-primary" onClick={finish} disabled={busy}>
              {busy ? "Preparando…" : metrics.size || areas.size ? "Empezar" : "Empezar sin nada"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
