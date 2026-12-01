import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router";
import { ErrorBox, Spinner } from "../components/ui";
import { useAuthStatus, useMe } from "../lib/queries";
import { Dashboard } from "../pages/Dashboard";
import { HabitDetail } from "../pages/HabitDetail";
import { Habits } from "../pages/Habits";
import { Login, Register } from "../pages/Auth";
import { Metrics } from "../pages/Metrics";
import { NotFound } from "../pages/NotFound";
import { Onboarding } from "../pages/Onboarding";
import { SettingsPage } from "../pages/Settings";
import { Layout } from "./Layout";

// La gráfica de detalle (Recharts) se descarga solo al abrir una métrica
const MetricDetail = lazy(() => import("../pages/MetricDetail").then((m) => ({ default: m.MetricDetail })));

function Gate() {
  const me = useMe();
  const location = useLocation();
  const status = useAuthStatus(me.data === null);

  if (me.isLoading) return <Centered><Spinner /></Centered>;
  if (me.isError) return <Centered><ErrorBox error={me.error} onRetry={() => me.refetch()} /></Centered>;

  if (!me.data) {
    if (status.isLoading) return <Centered><Spinner /></Centered>;
    const open = status.data?.registrationOpen;
    return (
      <Routes>
        <Route path="/login" element={<Login registrationOpen={!!open} />} />
        {open ? <Route path="/registro" element={<Register />} /> : null}
        <Route path="*" element={<Navigate to={open ? "/registro" : "/login"} replace state={{ from: location.pathname }} />} />
      </Routes>
    );
  }

  return (
    <Routes>
      <Route path="/login" element={<Navigate to="/" replace />} />
      <Route path="/registro" element={<Navigate to="/bienvenida" replace />} />
      <Route path="/bienvenida" element={<Onboarding />} />
      <Route element={<Layout user={me.data} />}>
        <Route index element={<Dashboard />} />
        <Route path="habitos" element={<Habits />} />
        <Route path="habitos/:id" element={<HabitDetail />} />
        <Route path="metricas" element={<Metrics />} />
        <Route path="metricas/:id" element={<Suspense fallback={<Spinner />}><MetricDetail /></Suspense>} />
        <Route path="ajustes" element={<SettingsPage />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto flex min-h-dvh max-w-md items-center justify-center px-4">{children}</div>;
}

export function App() {
  return (
    <BrowserRouter>
      <Gate />
    </BrowserRouter>
  );
}
