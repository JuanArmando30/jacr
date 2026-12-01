import type { RoutineDTO } from "@jacr/shared";
import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Dialog, Field } from "../components/ui";
import { ApiError } from "../lib/api";
import { useAreas, useHabits, useSaveRoutine } from "../lib/queries";

type Step = { habitId: string } | { label: string };

export function RoutineForm({ open, onOpenChange, routine }: { open: boolean; onOpenChange: (o: boolean) => void; routine?: RoutineDTO }) {
  const habits = useHabits();
  const areas = useAreas();
  const save = useSaveRoutine();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [areaId, setAreaId] = useState("");
  const [steps, setSteps] = useState<Step[]>([]);
  const [pick, setPick] = useState("");
  const [label, setLabel] = useState("");
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(routine?.name ?? "");
    setDescription(routine?.description ?? "");
    setAreaId(routine?.areaId ?? "");
    setSteps(routine?.items.map((i) => (i.habitId ? { habitId: i.habitId } : { label: i.label ?? "" })) ?? []);
    setPick("");
    setLabel("");
    setErr(null);
  }, [open, routine]);

  const list = habits.data ?? [];
  const used = new Set(steps.flatMap((s) => ("habitId" in s ? [s.habitId] : [])));
  const available = list.filter((h) => !used.has(h.id));
  const nameOf = (s: Step) => ("habitId" in s ? (list.find((h) => h.id === s.habitId)?.name ?? "Hábito") : s.label);

  const move = (i: number, dir: -1 | 1) =>
    setSteps((p) => {
      const next = p.slice();
      const j = i + dir;
      if (j < 0 || j >= next.length) return p;
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (steps.length === 0) return setErr("Agrega al menos un paso");
    try {
      await save.mutateAsync({ id: routine?.id, name, description: description.trim() || null, areaId: areaId || null, items: steps });
      onOpenChange(false);
    } catch (e) {
      setErr(e instanceof ApiError ? (e.fields[0]?.message ?? e.message) : "No se pudo guardar");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={routine ? "Editar rutina" : "Nueva rutina"} description="Al completarla se marcan sus hábitos que aún no hayas registrado ese día." wide>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Nombre" htmlFor="rf-name">
            <input id="rf-name" className="input" maxLength={60} required value={name} onChange={(e) => setName(e.target.value)} placeholder="Rutina de mañana" autoFocus />
          </Field>
          <Field label="Área (opcional)" htmlFor="rf-area" hint="El bono de la rutina suma a este atributo.">
            <select id="rf-area" className="input" value={areaId} onChange={(e) => setAreaId(e.target.value)}>
              <option value="">Sin área</option>
              {areas.data?.filter((a) => !a.archived).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Descripción (opcional)" htmlFor="rf-desc">
          <input id="rf-desc" className="input" maxLength={300} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>

        <div>
          <p className="label">Pasos</p>
          {steps.length === 0 ? <p className="hint mt-0">Agrega hábitos o pasos libres (por ejemplo, «Tender la cama»).</p> : null}
          <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
            {steps.map((s, i) => (
              <li key={i} className="flex items-center gap-2 rounded-lg bg-surface-2 px-3 py-1.5 text-[13px]">
                <span className="num w-5 text-muted">{i + 1}</span>
                <span className="flex-1 truncate">{nameOf(s)}</span>
                {"label" in s ? <span className="tag">Paso libre</span> : null}
                <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Subir">
                  <ArrowUp size={14} />
                </button>
                <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => move(i, 1)} disabled={i === steps.length - 1} aria-label="Bajar">
                  <ArrowDown size={14} />
                </button>
                <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => setSteps((p) => p.filter((_, k) => k !== i))} aria-label="Quitar">
                  <X size={14} />
                </button>
              </li>
            ))}
          </ol>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="flex gap-2">
              <select className="input" value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Hábito para agregar">
                <option value="">{available.length ? "Elige un hábito…" : "No quedan hábitos por agregar"}</option>
                {available.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </select>
              <button type="button" className="btn btn-icon flex-none" disabled={!pick} onClick={() => (setSteps((p) => [...p, { habitId: pick }]), setPick(""), setErr(null))} aria-label="Agregar hábito">
                <Plus size={15} />
              </button>
            </div>
            <div className="flex gap-2">
              <input className="input" maxLength={80} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Paso libre" aria-label="Paso libre" />
              <button type="button" className="btn btn-icon flex-none" disabled={!label.trim()} onClick={() => (setSteps((p) => [...p, { label: label.trim() }]), setLabel(""), setErr(null))} aria-label="Agregar paso libre">
                <Plus size={15} />
              </button>
            </div>
          </div>
        </div>

        {err ? (
          <p className="error-text m-0" role="alert">
            {err}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn" onClick={() => onOpenChange(false)}>
            Cancelar
          </button>
          <button className="btn btn-primary" disabled={save.isPending}>
            {routine ? "Guardar cambios" : "Crear rutina"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
