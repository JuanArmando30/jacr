import { FREQUENCY_LABELS, METRIC_TEMPLATES, type MetricSummaryDTO } from "@jacr/shared";
import { Gauge, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useApp } from "../app/Layout";
import { Sparkline } from "../components/charts";
import { Delta, metricValue, PERIOD_NOW, TargetBar } from "../components/metricBits";
import { Empty, ErrorBox, Spinner, useToast } from "../components/ui";
import { ApiError } from "../lib/api";
import { useAreas, useCreateMetric, useMetrics } from "../lib/queries";
import { MetricForm } from "./MetricForm";

export function Metrics() {
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<"active" | "archived">("active");
  const q = useMetrics(tab === "archived");
  const all = useMetrics(false);
  const navigate = useNavigate();
  const [formOpen, setFormOpen] = useState(false);

  useEffect(() => {
    if (params.get("nueva")) {
      setFormOpen(true);
      params.delete("nueva");
      setParams(params, { replace: true });
    }
  }, [params, setParams]);

  const list = (q.data ?? []).filter((m) => (tab === "archived" ? m.archived : !m.archived));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="m-0 text-[26px] font-semibold tracking-tight">Métricas</h1>
          <p className="mb-0 mt-1 max-w-prose text-muted">Indicadores que defines tú, cada uno con su propósito. Un día sin registro es un hueco, nunca un cero.</p>
        </div>
        <button className="btn btn-primary" onClick={() => setFormOpen(true)}>
          <Plus size={15} strokeWidth={2.4} /> Nueva métrica
        </button>
      </div>

      <div className="border-b border-line" role="tablist">
        <button role="tab" aria-selected={tab === "active"} className={`tab ${tab === "active" ? "on" : ""}`} onClick={() => setTab("active")}>
          Activas
        </button>
        <button role="tab" aria-selected={tab === "archived"} className={`tab ${tab === "archived" ? "on" : ""}`} onClick={() => setTab("archived")}>
          Archivadas
        </button>
      </div>

      {q.isLoading ? (
        <Spinner />
      ) : q.isError ? (
        <ErrorBox error={q.error} onRetry={() => q.refetch()} />
      ) : list.length === 0 ? (
        <div className="card">
          {tab === "archived" ? (
            <Empty title="No hay métricas archivadas">Archivar una métrica la oculta del inicio sin borrar su historial.</Empty>
          ) : (
            <Empty icon={<Gauge size={20} />} title="Aún no tienes métricas">
              Crea la tuya o activa una de las sugerencias de abajo.
            </Empty>
          )}
        </div>
      ) : (
        <div className="card p-0!">
          {list.map((m, i) => (
            <MetricRow key={m.id} m={m} first={i === 0} />
          ))}
        </div>
      )}

      {tab === "active" && all.data ? <Suggestions existing={all.data} /> : null}

      <MetricForm open={formOpen} onOpenChange={setFormOpen} onSaved={(id) => navigate(`/metricas/${id}`)} />
    </div>
  );
}

function MetricRow({ m, first }: { m: MetricSummaryDTO; first: boolean }) {
  const { openCapture } = useApp();
  const areas = useAreas();
  const area = areas.data?.find((a) => a.id === m.areaId);
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-4" style={first ? undefined : { borderTop: "1px solid var(--border)" }}>
      <div className="min-w-[200px] flex-[2_1_240px]">
        <Link to={`/metricas/${m.id}`} className="font-medium text-ink no-underline hover:underline">
          {m.name}
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          {area ? <span className="tag">{area.name}</span> : null}
          <span className="tag">{FREQUENCY_LABELS[m.frequency]}</span>
          {m.tags.map((t) => (
            <span key={t} className="tag">
              #{t}
            </span>
          ))}
        </div>
      </div>
      <div className="min-w-[140px] flex-[1_1_160px]">
        <div className="text-[12px] text-muted">{PERIOD_NOW[m.period]}</div>
        <div className="num flex items-center gap-2">
          <b>{metricValue(m, m.current)}</b>
          <Delta m={m} />
        </div>
        {m.periodTarget !== null ? <TargetBar m={m} /> : null}
      </div>
      {m.valueType !== "TEXT" ? <Sparkline values={m.spark} label={`Tendencia de ${m.name}`} /> : <span className="w-24 text-[12px] text-muted">{m.entriesToday ? "Hoy: sí" : ""}</span>}
      {!m.archived ? (
        <button className="btn btn-sm" onClick={() => openCapture({ metricId: m.id })} aria-label={`Registrar ${m.name}`}>
          <Plus size={14} /> Registrar
        </button>
      ) : null}
    </div>
  );
}

function Suggestions({ existing }: { existing: MetricSummaryDTO[] }) {
  const areas = useAreas();
  const create = useCreateMetric();
  const toast = useToast();
  const names = new Set(existing.map((m) => m.name.toLowerCase()));
  const pending = METRIC_TEMPLATES.filter((t) => !names.has(t.name.toLowerCase()));
  if (pending.length === 0) return null;

  async function activate(t: (typeof METRIC_TEMPLATES)[number]) {
    const { key: _k, areaName, ...input } = t;
    try {
      await create.mutateAsync({ ...input, areaId: areas.data?.find((a) => a.name === areaName)?.id ?? null });
      toast({ text: `${t.name} activada` });
    } catch (e) {
      toast({ text: e instanceof ApiError ? e.message : "No se pudo crear", tone: "error" });
    }
  }

  return (
    <section aria-labelledby="h-sugeridas">
      <h2 id="h-sugeridas" className="h2 mb-1">
        Sugerencias
      </h2>
      <p className="mb-3 mt-0 text-[13px] text-muted">Actívalas solo si te ayudan a decidir algo. Podrás editarlas después.</p>
      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(min(260px, 100%), 1fr))" }}>
        {pending.map((t) => (
          <div key={t.key} className="card flex flex-col gap-2 p-4!">
            <div className="font-medium">{t.name}</div>
            <div className="flex-1 text-[13px] text-muted">{t.description}</div>
            <button className="btn btn-sm self-start" onClick={() => activate(t)} disabled={create.isPending}>
              <Plus size={14} /> Activar
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
