import { addDays, localDate, WEEKDAY_SHORT, type Frequency, type HabitSummaryDTO, type HabitTargetType } from "@jacr/shared";
import { useEffect, useState, type FormEvent } from "react";
import { useApp } from "../app/Layout";
import { Dialog, Field, Seg } from "../components/ui";
import { ApiError } from "../lib/api";
import { useAreas, useCreateHabit, useUpdateHabit } from "../lib/queries";

type FreqKind = Frequency["type"];

interface Draft {
  name: string;
  description: string;
  areaId: string;
  kind: FreqKind;
  days: number[];
  times: string;
  targetType: HabitTargetType;
  targetValue: string;
  unit: string;
  startDate: string;
}

function fromHabit(h: HabitSummaryDTO | undefined, today: string): Draft {
  const f = h?.frequency ?? { type: "daily" as const };
  return {
    name: h?.name ?? "",
    description: h?.description ?? "",
    areaId: h?.areaId ?? "",
    kind: f.type,
    days: f.type === "days" ? f.days : [1, 2, 3, 4, 5],
    times: f.type === "weekly" ? String(f.times) : "3",
    targetType: h?.targetType ?? "BOOLEAN",
    targetValue: h?.targetValue != null ? String(h.targetValue) : "",
    unit: h?.unit ?? "",
    startDate: h?.startDate ?? today,
  };
}

export function HabitForm({ open, onOpenChange, habit, onSaved }: { open: boolean; onOpenChange: (o: boolean) => void; habit?: HabitSummaryDTO; onSaved?: (id: string) => void }) {
  const { user } = useApp();
  const today = localDate(new Date(), user.timezone);
  const areas = useAreas();
  const create = useCreateHabit();
  const update = useUpdateHabit(habit?.id ?? "");
  const [d, setD] = useState<Draft>(() => fromHabit(habit, today));
  const [err, setErr] = useState<ApiError | null>(null);
  const editing = !!habit;

  useEffect(() => {
    if (open) {
      setD(fromHabit(habit, today));
      setErr(null);
    }
  }, [open, habit, today]);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((p) => ({ ...p, [k]: v }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr(null);
    const frequency: Frequency = d.kind === "daily" ? { type: "daily" } : d.kind === "days" ? { type: "days", days: d.days } : { type: "weekly", times: Number(d.times) };
    const body = {
      name: d.name,
      description: d.description.trim() || null,
      areaId: d.areaId || null,
      frequency,
      targetType: d.targetType,
      targetValue: d.targetType === "BOOLEAN" ? null : d.targetValue.trim() ? Number(d.targetValue) : null,
      unit: d.targetType === "COUNT" ? d.unit.trim() || null : null,
    };
    try {
      if (editing) {
        await update.mutateAsync(body);
        onSaved?.(habit!.id);
      } else {
        const r = await create.mutateAsync({ ...body, startDate: d.startDate });
        onSaved?.(r.habit.id);
      }
      onOpenChange(false);
    } catch (e) {
      setErr(e instanceof ApiError ? e : new ApiError(0, "No se pudo guardar"));
    }
  }

  const f = (p: string) => err?.fields.find((x) => x.path === p || x.path.startsWith(`${p}.`))?.message;

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={editing ? "Editar hábito" : "Nuevo hábito"} description="Las rachas respetan la frecuencia que elijas y tus días de descanso." wide>
      <form onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field label="Nombre" htmlFor="hf-name" error={f("name")}>
            <input id="hf-name" className="input" maxLength={60} required value={d.name} onChange={(e) => set("name", e.target.value)} placeholder="Leer 20 minutos" autoFocus />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="Frecuencia" error={f("frequency")}>
            <div className="flex flex-col gap-3">
              <Seg<FreqKind>
                label="Frecuencia"
                value={d.kind}
                onChange={(v) => set("kind", v)}
                options={[
                  { value: "daily", label: "Todos los días" },
                  { value: "days", label: "Ciertos días" },
                  { value: "weekly", label: "Veces por semana" },
                ]}
              />
              {d.kind === "days" ? (
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Días de la semana">
                  {WEEKDAY_SHORT.map((l, i) => {
                    const n = i + 1;
                    const on = d.days.includes(n);
                    return (
                      <button key={n} type="button" aria-pressed={on} className={`scale h-10! w-10! ${on ? "on" : ""}`} onClick={() => set("days", on ? d.days.filter((x) => x !== n) : [...d.days, n].sort())}>
                        {l}
                      </button>
                    );
                  })}
                </div>
              ) : null}
              {d.kind === "weekly" ? (
                <div className="flex items-center gap-2">
                  <input className="input num w-20" type="number" min={1} max={7} value={d.times} onChange={(e) => set("times", e.target.value)} aria-label="Veces por semana" />
                  <span className="text-muted">veces por semana, el día que quieras</span>
                </div>
              ) : null}
            </div>
          </Field>
        </div>
        <Field label="Cómo se cumple" htmlFor="hf-type">
          <select id="hf-type" className="input" value={d.targetType} onChange={(e) => set("targetType", e.target.value as HabitTargetType)}>
            <option value="BOOLEAN">Hecho / no hecho</option>
            <option value="COUNT">Cantidad (vasos, páginas…)</option>
            <option value="DURATION">Duración (minutos)</option>
          </select>
        </Field>
        {d.targetType !== "BOOLEAN" ? (
          <Field label="Meta del día" error={f("targetValue")}>
            <div className="flex items-center gap-2">
              <input className="input num w-24" type="number" min={0} step="any" required value={d.targetValue} onChange={(e) => set("targetValue", e.target.value)} aria-label="Meta del día" />
              {d.targetType === "COUNT" ? (
                <input className="input" maxLength={16} value={d.unit} onChange={(e) => set("unit", e.target.value)} placeholder="vasos" aria-label="Unidad" />
              ) : (
                <span className="text-muted">min</span>
              )}
            </div>
          </Field>
        ) : (
          <div className="hidden sm:block" />
        )}
        <Field label="Área" htmlFor="hf-area">
          <select id="hf-area" className="input" value={d.areaId} onChange={(e) => set("areaId", e.target.value)}>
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
        {!editing ? (
          <Field label="Empieza el" htmlFor="hf-start" hint="Puedes elegir una fecha pasada para registrar días anteriores." error={f("startDate")}>
            <input id="hf-start" className="input" type="date" value={d.startDate} max={today} min={addDays(today, -366)} onChange={(e) => set("startDate", e.target.value)} />
          </Field>
        ) : (
          <div className="hidden sm:block" />
        )}
        <div className="sm:col-span-2">
          <Field label="Descripción (opcional)" htmlFor="hf-desc">
            <input id="hf-desc" className="input" maxLength={300} value={d.description} onChange={(e) => set("description", e.target.value)} placeholder="Por qué lo haces o cómo" />
          </Field>
        </div>
        {editing && (d.targetType !== habit!.targetType || Number(d.targetValue) !== (habit!.targetValue ?? 0)) && d.targetType !== "BOOLEAN" ? (
          <p className="hint m-0 sm:col-span-2">Al cambiar la meta se reevalúan tus registros anteriores y su XP.</p>
        ) : null}
        {err && !err.fields.length ? (
          <p className="error-text m-0 sm:col-span-2" role="alert">
            {err.message}
          </p>
        ) : null}
        <div className="flex justify-end gap-2 sm:col-span-2">
          <button type="button" className="btn" onClick={() => onOpenChange(false)}>
            Cancelar
          </button>
          <button className="btn btn-primary" disabled={create.isPending || update.isPending}>
            {editing ? "Guardar cambios" : "Crear hábito"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
