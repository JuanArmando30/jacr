import { Command } from "cmdk";
import { localDate } from "@jacr/shared";
import { Check, Download, Gauge, Home, ListChecks, LogOut, Moon, Plus, RefreshCw, Settings, SquarePen } from "lucide-react";
import { useNavigate } from "react-router";
import { useCompleteRoutine, useHabits, useLogout, useMetrics, useRoutines, useSetHabitLog } from "../lib/queries";
import { useToast } from "../components/ui";
import { useApp } from "./Layout";

/** Paleta de comandos (Ctrl/⌘ K): navegación, acciones y registro directo de métricas. */
export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const navigate = useNavigate();
  const { openCapture, toggleTheme, user } = useApp();
  const metrics = useMetrics();
  const habits = useHabits();
  const routines = useRoutines();
  const setLog = useSetHabitLog();
  const complete = useCompleteRoutine();
  const toast = useToast();
  const today = localDate(new Date(), user.timezone);
  const pendingHabits = (habits.data ?? []).filter((h) => !h.archived && h.today.status === null);
  const pendingRoutines = (routines.data ?? []).filter((r) => !r.doneToday);
  const logout = useLogout();

  const run = (fn: () => void) => () => {
    onOpenChange(false);
    fn();
  };

  return (
    <Command.Dialog open={open} onOpenChange={onOpenChange} label="Paleta de comandos" overlayClassName="overlay" contentClassName="dialog" loop>
      <Command.Input placeholder="Escribe un comando o el nombre de una métrica…" />
      <Command.List>
        <Command.Empty>Sin resultados</Command.Empty>
        <Command.Group heading="Acciones">
          <Command.Item onSelect={run(() => openCapture())} keywords={["registrar", "nuevo", "añadir"]}>
            <Plus size={16} /> Capturar <span className="kbd ml-auto">C</span>
          </Command.Item>
          <Command.Item onSelect={run(() => navigate("/habitos?nuevo=1"))} keywords={["crear"]}>
            <RefreshCw size={16} /> Nuevo hábito
          </Command.Item>
          <Command.Item onSelect={run(() => navigate("/habitos?nuevo=rutina"))} keywords={["crear"]}>
            <ListChecks size={16} /> Nueva rutina
          </Command.Item>
          <Command.Item onSelect={run(() => navigate("/metricas?nueva=1"))} keywords={["crear", "definir"]}>
            <SquarePen size={16} /> Nueva métrica
          </Command.Item>
          <Command.Item onSelect={run(toggleTheme)} keywords={["oscuro", "claro", "tema"]}>
            <Moon size={16} /> Cambiar tema
          </Command.Item>
          <Command.Item onSelect={run(() => (window.location.href = "/api/v1/export"))} keywords={["descargar", "json", "respaldo"]}>
            <Download size={16} /> Exportar mis datos (JSON)
          </Command.Item>
        </Command.Group>
        <Command.Group heading="Ir a">
          <Command.Item onSelect={run(() => navigate("/"))}>
            <Home size={16} /> Inicio <span className="kbd ml-auto">G I</span>
          </Command.Item>
          <Command.Item onSelect={run(() => navigate("/habitos"))}>
            <RefreshCw size={16} /> Hábitos <span className="kbd ml-auto">G H</span>
          </Command.Item>
          <Command.Item onSelect={run(() => navigate("/metricas"))}>
            <Gauge size={16} /> Métricas <span className="kbd ml-auto">G M</span>
          </Command.Item>
          <Command.Item onSelect={run(() => navigate("/ajustes"))}>
            <Settings size={16} /> Ajustes <span className="kbd ml-auto">G A</span>
          </Command.Item>
        </Command.Group>
        {pendingRoutines.length ? (
          <Command.Group heading="Completar rutina">
            {pendingRoutines.map((r) => (
              <Command.Item
                key={r.id}
                value={`completar rutina ${r.name}`}
                onSelect={run(() => complete.mutate({ id: r.id }, { onSuccess: (x) => toast({ text: `${r.name} completada · +${x.xp} XP` }), onError: (e) => toast({ text: e.message, tone: "error" }) }))}
              >
                <ListChecks size={16} /> {r.name}
              </Command.Item>
            ))}
          </Command.Group>
        ) : null}
        {pendingHabits.length ? (
          <Command.Group heading="Marcar hábito de hoy">
            {pendingHabits.map((h) => (
              <Command.Item
                key={h.id}
                value={`marcar habito ${h.name}`}
                onSelect={run(() =>
                  h.targetType === "BOOLEAN"
                    ? setLog.mutate({ habitId: h.id, date: today }, { onSuccess: (x) => toast({ text: x.xp ? `«${h.name}» hecho · +${x.xp} XP` : `«${h.name}» hecho` }) })
                    : openCapture({ habitId: h.id }),
                )}
              >
                <Check size={16} /> {h.name}
              </Command.Item>
            ))}
          </Command.Group>
        ) : null}
        {metrics.data?.length ? (
          <Command.Group heading="Registrar métrica">
            {metrics.data.map((m) => (
              <Command.Item key={m.id} value={`registrar ${m.name}`} keywords={m.tags} onSelect={run(() => openCapture({ metricId: m.id }))}>
                <Plus size={16} /> {m.name}
              </Command.Item>
            ))}
          </Command.Group>
        ) : null}
        {metrics.data?.length ? (
          <Command.Group heading="Ver métrica">
            {metrics.data.map((m) => (
              <Command.Item key={m.id} value={`ver ${m.name}`} keywords={m.tags} onSelect={run(() => navigate(`/metricas/${m.id}`))}>
                <Gauge size={16} /> {m.name}
              </Command.Item>
            ))}
          </Command.Group>
        ) : null}
        <Command.Group heading="Cuenta">
          <Command.Item onSelect={run(() => logout.mutate())} keywords={["salir"]}>
            <LogOut size={16} /> Cerrar sesión
          </Command.Item>
        </Command.Group>
      </Command.List>
    </Command.Dialog>
  );
}
