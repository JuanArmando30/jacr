import { Command } from "cmdk";
import { Download, Gauge, Home, LogOut, Moon, Plus, Settings, SquarePen } from "lucide-react";
import { useNavigate } from "react-router";
import { useLogout, useMetrics } from "../lib/queries";
import { useApp } from "./Layout";

/** Paleta de comandos (Ctrl/⌘ K): navegación, acciones y registro directo de métricas. */
export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const navigate = useNavigate();
  const { openCapture, toggleTheme } = useApp();
  const metrics = useMetrics();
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
          <Command.Item onSelect={run(() => navigate("/metricas"))}>
            <Gauge size={16} /> Métricas <span className="kbd ml-auto">G M</span>
          </Command.Item>
          <Command.Item onSelect={run(() => navigate("/ajustes"))}>
            <Settings size={16} /> Ajustes <span className="kbd ml-auto">G A</span>
          </Command.Item>
        </Command.Group>
        {metrics.data?.length ? (
          <Command.Group heading="Registrar">
            {metrics.data.map((m) => (
              <Command.Item key={m.id} value={`registrar ${m.name}`} keywords={m.tags} onSelect={run(() => openCapture(m.id))}>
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
