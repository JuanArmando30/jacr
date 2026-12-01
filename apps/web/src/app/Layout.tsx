import { levelFromXp, type UserDTO } from "@jacr/shared";
import {
  BarChart3,
  BookOpen,
  CheckSquare,
  Dumbbell,
  Gauge,
  Home,
  Languages,
  Layers,
  Menu,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sun,
  Target,
  X,
} from "lucide-react";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { LevelRing, useHotkey } from "../components/ui";
import { useDashboard, useUpdateProfile } from "../lib/queries";
import { applyTheme, effectiveTheme } from "../lib/theme";
import { CaptureDialog } from "./CaptureDialog";
import { CommandPalette } from "./CommandPalette";

// ───────────── Navegación ─────────────

export const NAV = [
  { to: "/", label: "Inicio", icon: Home, key: "i" },
  { to: "/habitos", label: "Hábitos", icon: RefreshCw, key: "h" },
  { to: "/metricas", label: "Métricas", icon: Gauge, key: "m" },
] as const;

/** Módulos de etapas siguientes: visibles para mostrar el mapa, pero desactivados */
export const UPCOMING = [
  { label: "Tareas", icon: CheckSquare, stage: 2 },
  { label: "Objetivos", icon: Target, stage: 2 },
  { label: "Diario", icon: BookOpen, stage: 3 },
  { label: "Conocimiento", icon: Layers, stage: 3 },
  { label: "Inglés", icon: Languages, stage: 4 },
  { label: "Fitness", icon: Dumbbell, stage: 5 },
  { label: "Analítica", icon: BarChart3, stage: 6 },
] as const;

// ───────────── Contexto de la app (captura, paleta) ─────────────

export interface CaptureTarget {
  metricId?: string;
  habitId?: string;
}

interface AppCtx {
  user: UserDTO;
  openCapture: (target?: CaptureTarget) => void;
  openPalette: () => void;
  toggleTheme: () => void;
}

const Ctx = createContext<AppCtx | null>(null);
export const useApp = () => useContext(Ctx)!;

function Logo() {
  return (
    <div className="flex items-center gap-2.5 px-3 pb-5">
      <div className="flex h-[26px] w-[26px] items-center justify-center rounded-[7px] bg-accent">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 17 10 11l4 4 6-8" />
        </svg>
      </div>
      <span className="text-[15px] font-bold tracking-[0.08em]">JACR</span>
    </div>
  );
}

function Sidebar({ onNavigate, onToggleTheme, theme }: { onNavigate?: () => void; onToggleTheme: () => void; theme: "dark" | "light" }) {
  return (
    <nav aria-label="Principal" className="flex h-full flex-col gap-0.5">
      <Logo />
      {NAV.map((n) => (
        <NavLink key={n.to} to={n.to} end className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`} onClick={onNavigate}>
          <n.icon size={17} strokeWidth={1.8} />
          {n.label}
        </NavLink>
      ))}
      <div className="mx-3 my-3 h-px bg-line" />
      <p className="eyebrow px-3 pb-1">Próximas etapas</p>
      {UPCOMING.map((u) => (
        <span key={u.label} className="nav-item" aria-disabled="true" title={`Llega en la etapa ${u.stage}`}>
          <u.icon size={17} strokeWidth={1.8} />
          <span className="flex-1">{u.label}</span>
          <span className="text-[11px]">E{u.stage}</span>
        </span>
      ))}
      <div className="min-h-6 flex-1" />
      <button className="nav-item" onClick={onToggleTheme}>
        {theme === "dark" ? <Sun size={17} strokeWidth={1.8} /> : <Moon size={17} strokeWidth={1.8} />}
        {theme === "dark" ? "Tema claro" : "Tema oscuro"}
      </button>
      <NavLink to="/ajustes" className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`} onClick={onNavigate}>
        <Settings size={17} strokeWidth={1.8} />
        Ajustes
      </NavLink>
    </nav>
  );
}

function XpBadge({ mode }: { mode: string }) {
  const dash = useDashboard();
  if (mode === "off" || !dash.data) return null;
  const lv = levelFromXp(dash.data.character.xp);
  if (mode === "subtle") return <span className="text-[12px] text-muted">Nivel {lv.level}</span>;
  return (
    <div className="hidden items-center gap-2.5 sm:flex" title={`${lv.inLevel} de ${lv.span} XP para el nivel ${lv.level + 1}`}>
      <LevelRing value={lv.inLevel} max={lv.span} size={30} stroke={3} />
      <div className="leading-tight">
        <div className="text-[12px] font-semibold">Nivel {lv.level}</div>
        <div className="num text-[11px] text-muted">
          {lv.inLevel} / {lv.span} XP
        </div>
      </div>
    </div>
  );
}

export function Layout({ user }: { user: UserDTO }) {
  const [captureOpen, setCaptureOpen] = useState(false);
  const [captureTarget, setCaptureTarget] = useState<CaptureTarget | undefined>();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">(() => effectiveTheme(user.preferences.theme));
  const updateProfile = useUpdateProfile();
  const navigate = useNavigate();
  const location = useLocation();
  const [pendingG, setPendingG] = useState(false);

  useEffect(() => {
    setTheme(applyTheme(user.preferences.theme));
  }, [user.preferences.theme]);
  useEffect(() => setDrawer(false), [location.pathname]);

  const openCapture = (target?: CaptureTarget) => {
    setCaptureTarget(target);
    setCaptureOpen(true);
  };
  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(applyTheme(next));
    updateProfile.mutate({ preferences: { theme: next } });
  };

  useHotkey((e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      setPaletteOpen((o) => !o);
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || captureOpen || paletteOpen) return;
    const k = e.key.toLowerCase();
    if (pendingG) {
      setPendingG(false);
      const dest = k === "i" ? "/" : k === "h" ? "/habitos" : k === "m" ? "/metricas" : k === "a" ? "/ajustes" : null;
      if (dest) navigate(dest);
      return;
    }
    if (k === "c") {
      e.preventDefault();
      openCapture();
    } else if (k === "g") {
      setPendingG(true);
      setTimeout(() => setPendingG(false), 1200);
    }
  });

  return (
    <Ctx.Provider value={{ user, openCapture, openPalette: () => setPaletteOpen(true), toggleTheme }}>
      <a href="#contenido" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2">
        Saltar al contenido
      </a>
      <div className="flex min-h-dvh">
        <aside className="sticky top-0 hidden h-dvh w-[232px] flex-none overflow-y-auto border-r border-line px-3.5 py-5 lg:block">
          <Sidebar onToggleTheme={toggleTheme} theme={theme} />
        </aside>

        {drawer ? (
          <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menú">
            <div className="overlay" onClick={() => setDrawer(false)} />
            <div className="absolute inset-y-0 left-0 z-50 w-[260px] overflow-y-auto border-r border-line bg-bg px-3.5 py-5">
              <button className="btn btn-ghost btn-icon btn-sm absolute right-3 top-4" onClick={() => setDrawer(false)} aria-label="Cerrar menú">
                <X size={16} />
              </button>
              <Sidebar onNavigate={() => setDrawer(false)} onToggleTheme={toggleTheme} theme={theme} />
            </div>
          </div>
        ) : null}

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-line bg-bg/90 px-4 py-3.5 backdrop-blur md:px-8">
            <button className="btn btn-ghost btn-icon lg:hidden" onClick={() => setDrawer(true)} aria-label="Abrir menú">
              <Menu size={18} />
            </button>
            <button className="btn max-w-[420px] flex-1 justify-start border-line bg-surface text-muted" onClick={() => setPaletteOpen(true)}>
              <Search size={15} />
              <span className="flex-1 text-left">Buscar o ejecutar…</span>
              <span className="kbd hidden sm:inline">Ctrl K</span>
            </button>
            <div className="flex-1" />
            <XpBadge mode={user.preferences.gamification} />
            <button className="btn btn-primary hidden md:inline-flex" onClick={() => openCapture()}>
              <Plus size={15} strokeWidth={2.4} />
              Capturar
            </button>
          </header>

          <main id="contenido" className="mx-auto w-full max-w-[1160px] flex-1 px-4 py-6 pb-28 md:px-8 md:py-8 md:pb-12">
            <Outlet />
          </main>
        </div>
      </div>

      {/* Móvil: barra inferior con el botón de capturar al centro */}
      <nav aria-label="Navegación móvil" className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-line bg-bg/95 px-2 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        <MobileTab to="/" icon={<Home size={20} />} label="Inicio" />
        <MobileTab to="/habitos" icon={<RefreshCw size={20} />} label="Hábitos" />
        <button className="my-2 flex h-12 w-12 items-center justify-center rounded-full border-0 bg-accent text-white" onClick={() => openCapture()} aria-label="Capturar">
          <Plus size={22} strokeWidth={2.4} />
        </button>
        <MobileTab to="/metricas" icon={<Gauge size={20} />} label="Métricas" />
        <button className="flex flex-col items-center gap-0.5 border-0 bg-transparent px-3 py-2 text-[11px] text-muted" onClick={() => setPaletteOpen(true)}>
          <Search size={20} />
          Buscar
        </button>
      </nav>

      <CaptureDialog open={captureOpen} onOpenChange={setCaptureOpen} target={captureTarget} />
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </Ctx.Provider>
  );
}

function MobileTab({ to, icon, label }: { to: string; icon: ReactNode; label: string }) {
  return (
    <NavLink to={to} end className={({ isActive }) => `flex flex-col items-center gap-0.5 px-3 py-2 text-[11px] no-underline ${isActive ? "text-hi" : "text-muted"}`}>
      {icon}
      {label}
    </NavLink>
  );
}
