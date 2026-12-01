import { AGGREGATION_LABELS, DIRECTION_LABELS, FREQUENCY_LABELS, VALUE_TYPE_LABELS, type EntryDTO, type MetricSummaryDTO } from "@jacr/shared";
import { Archive, ArchiveRestore, ArrowLeft, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useApp } from "../app/Layout";
import { MetricChart } from "../components/MetricChart";
import { Delta, metricValue, PERIOD_NOW } from "../components/metricBits";
import { Dialog, Empty, ErrorBox, Seg, Spinner, useToast } from "../components/ui";
import { ApiError } from "../lib/api";
import { fmtDateTime } from "../lib/format";
import { useAreas, useDeleteEntry, useDeleteMetric, useEntries, useMetric, useSeries, useUpdateMetric } from "../lib/queries";
import { MetricForm } from "./MetricForm";
import { NotFound } from "./NotFound";

type Bucket = "day" | "week" | "month";

export function MetricDetail() {
  const { id = "" } = useParams();
  const q = useMetric(id);
  if (q.isLoading) return <Spinner />;
  if (q.error instanceof ApiError && q.error.status === 404) return <NotFound />;
  if (q.isError || !q.data) return <ErrorBox error={q.error} onRetry={() => q.refetch()} />;
  return <Detail m={q.data} />;
}

function Detail({ m }: { m: MetricSummaryDTO }) {
  const { openCapture } = useApp();
  const navigate = useNavigate();
  const toast = useToast();
  const areas = useAreas();
  const update = useUpdateMetric(m.id);
  const del = useDeleteMetric();
  const [bucket, setBucket] = useState<Bucket>(m.period);
  const [editOpen, setEditOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const area = areas.data?.find((a) => a.id === m.areaId);

  return (
    <div className="flex flex-col gap-6">
      <Link to="/metricas" className="inline-flex items-center gap-1.5 self-start text-[13px] text-muted no-underline hover:text-ink">
        <ArrowLeft size={14} /> Métricas
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 max-w-prose">
          <h1 className="m-0 text-[26px] font-semibold tracking-tight">{m.name}</h1>
          <p className="mb-0 mt-1 text-muted">{m.description}</p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {m.archived ? <span className="chip">Archivada</span> : null}
            {area ? <span className="tag">{area.name}</span> : null}
            <span className="tag">{VALUE_TYPE_LABELS[m.valueType]}</span>
            <span className="tag">{FREQUENCY_LABELS[m.frequency]}</span>
            <span className="tag">{AGGREGATION_LABELS[m.aggregation]}</span>
            {m.direction !== "NEUTRAL" ? <span className="tag">{DIRECTION_LABELS[m.direction]}</span> : null}
            {m.tags.map((t) => (
              <span key={t} className="tag">
                #{t}
              </span>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {!m.archived ? (
            <button className="btn btn-primary" onClick={() => openCapture({ metricId: m.id })}>
              <Plus size={15} strokeWidth={2.4} /> Registrar
            </button>
          ) : null}
          <button className="btn btn-icon" onClick={() => setEditOpen(true)} aria-label="Editar" title="Editar">
            <Pencil size={15} />
          </button>
          <button
            className="btn btn-icon"
            aria-label={m.archived ? "Restaurar" : "Archivar"}
            title={m.archived ? "Restaurar" : "Archivar"}
            onClick={() =>
              update.mutate(
                { archived: !m.archived },
                { onSuccess: () => toast({ text: m.archived ? "Métrica restaurada" : "Métrica archivada", action: { label: "Deshacer", run: () => update.mutate({ archived: m.archived }) } }) },
              )
            }
          >
            {m.archived ? <ArchiveRestore size={15} /> : <Archive size={15} />}
          </button>
          <button className="btn btn-icon btn-danger" onClick={() => setConfirmDelete(true)} aria-label="Eliminar" title="Eliminar">
            <Trash2 size={15} />
          </button>
        </div>
      </div>

      <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(180px, 100%), 1fr))" }}>
        <Stat label={PERIOD_NOW[m.period]} value={metricValue(m, m.current)} extra={<Delta m={m} />} />
        <Stat label="Periodo anterior" value={metricValue(m, m.previous)} />
        <Stat label={`Meta por ${m.period === "day" ? "día" : m.period === "week" ? "semana" : "mes"}`} value={m.periodTarget !== null ? metricValue(m, m.periodTarget) : "Sin meta"} />
        <Stat label="Último registro" value={m.lastEntry ? fmtDateTime(m.lastEntry.recordedAt) : "—"} />
      </div>

      {m.valueType !== "TEXT" ? (
        <section className="card" aria-labelledby="h-evolucion">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 id="h-evolucion" className="h2">
              Evolución
            </h2>
            <Seg<Bucket>
              label="Nivel de detalle"
              value={bucket}
              onChange={setBucket}
              options={[
                { value: "day", label: "Días" },
                { value: "week", label: "Semanas" },
                { value: "month", label: "Meses" },
              ]}
            />
          </div>
          <SeriesChart m={m} bucket={bucket} />
        </section>
      ) : null}

      <History m={m} />

      <MetricForm open={editOpen} onOpenChange={setEditOpen} metric={m} />
      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete} title={`¿Eliminar «${m.name}»?`} description="Se borran la métrica, todos sus registros y la XP que te dieron. Si solo quieres ocultarla, archívala.">
        <div className="flex justify-end gap-2">
          <button className="btn" onClick={() => setConfirmDelete(false)}>
            Cancelar
          </button>
          <button
            className="btn btn-danger"
            disabled={del.isPending}
            onClick={() =>
              del.mutate(m.id, {
                onSuccess: () => {
                  toast({ text: "Métrica eliminada" });
                  navigate("/metricas");
                },
              })
            }
          >
            Eliminar definitivamente
          </button>
        </div>
      </Dialog>
    </div>
  );
}

function Stat({ label, value, extra }: { label: string; value: string; extra?: React.ReactNode }) {
  return (
    <div className="card p-4!">
      <div className="text-[12px] text-muted">{label}</div>
      <div className="mt-1 flex flex-wrap items-baseline gap-2">
        <span className="text-xl font-semibold">{value}</span>
        {extra}
      </div>
    </div>
  );
}

function SeriesChart({ m, bucket }: { m: MetricSummaryDTO; bucket: Bucket }) {
  const s = useSeries(m.id, bucket);
  if (s.isLoading) return <div className="h-[240px]" />;
  if (s.isError || !s.data) return <ErrorBox error={s.error} onRetry={() => s.refetch()} />;
  if (s.data.every((p) => p.value === null)) return <Empty title="Sin datos en este rango">Registra un valor para empezar a ver la evolución.</Empty>;
  return (
    <div style={{ opacity: s.isFetching ? 0.6 : 1 }}>
      <MetricChart metric={m} points={s.data} bucket={bucket} />
    </div>
  );
}

function entryText(m: MetricSummaryDTO, e: EntryDTO) {
  if (typeof e.value === "boolean") return e.value ? "Sí" : "No";
  if (typeof e.value === "string") return e.value;
  const label = m.valueType === "SCALE" ? m.scaleLabels?.[String(e.value)] : undefined;
  return metricValue({ ...m, aggregation: "LAST" }, e.value) + (label ? ` · ${label}` : "");
}

function History({ m }: { m: MetricSummaryDTO }) {
  const q = useEntries(m.id);
  const del = useDeleteEntry();
  const toast = useToast();
  const entries = q.data?.pages.flatMap((p) => p.entries) ?? [];

  return (
    <section className="card" aria-labelledby="h-historial">
      <h2 id="h-historial" className="h2 mb-2">
        Historial
      </h2>
      {q.isLoading ? (
        <Spinner />
      ) : entries.length === 0 ? (
        <p className="text-[13px] text-muted">Sin registros todavía.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="t">
            <thead>
              <tr>
                <th scope="col">Fecha</th>
                <th scope="col">Valor</th>
                <th scope="col">Nota</th>
                <th scope="col">
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id}>
                  <td className="num whitespace-nowrap text-muted">{fmtDateTime(e.recordedAt)}</td>
                  <td className="num">{entryText(m, e)}</td>
                  <td className="max-w-[320px] truncate text-muted">{e.note ?? ""}</td>
                  <td className="text-right">
                    <button
                      className="btn btn-ghost btn-icon btn-sm"
                      aria-label="Borrar registro"
                      title="Borrar registro"
                      onClick={() => del.mutate({ id: e.id, metricId: m.id }, { onSuccess: () => toast({ text: "Registro borrado" }) })}
                    >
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
          {q.isFetchingNextPage ? "Cargando…" : "Cargar más"}
        </button>
      ) : null}
    </section>
  );
}
