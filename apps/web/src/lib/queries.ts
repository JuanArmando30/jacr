/** Estado del servidor con TanStack Query: caché, reintentos e invalidación tras cada cambio. */
import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type {
  DayState,
  HabitInput,
  HabitLogDTO,
  HabitLogInput,
  HabitLogStatus,
  HabitSummaryDTO,
  HabitUpdate,
  RoutineDTO,
  RoutineInput,
  AreaDTO,
  AreaInput,
  DashboardDTO,
  EntryDTO,
  MetricDTO,
  MetricEntryInput,
  MetricInput,
  MetricSummaryDTO,
  MetricUpdate,
  ProfileUpdate,
  SeriesPoint,
  SessionDTO,
  TagDTO,
  UserDTO,
} from "@jacr/shared";
import { api, ApiError } from "./api";

// ───────────── Sesión ─────────────

/**
 * Cambia el usuario en caché y descarta los datos del anterior. No se usa qc.clear(): borraría
 * también la consulta "me" a la que está suscrita la app y la pantalla no se enteraría del cambio.
 */
function switchUser(qc: QueryClient, user: UserDTO | null) {
  qc.removeQueries({ predicate: (q) => q.queryKey[0] !== "me" });
  qc.setQueryData(["me"], user);
}

export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      try {
        return (await api.get<{ user: UserDTO }>("/me")).user;
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }
    },
    staleTime: 5 * 60_000,
  });
}

export function useAuthStatus(enabled = true) {
  return useQuery({
    queryKey: ["auth-status"],
    queryFn: () => api.get<{ registrationOpen: boolean }>("/auth/status"),
    enabled,
  });
}

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: { email: string; password: string }) => api.post<{ user: UserDTO }>("/auth/login", b),
    onSuccess: ({ user }) => switchUser(qc, user),
  });
}

export function useRegister() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: { name: string; email: string; password: string; timezone?: string }) => api.post<{ user: UserDTO }>("/auth/register", b),
    onSuccess: ({ user }) => switchUser(qc, user),
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post("/auth/logout"),
    onSettled: () => switchUser(qc, null),
  });
}

export function useUpdateProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: ProfileUpdate) => api.patch<{ user: UserDTO }>("/me", b),
    onSuccess: ({ user }) => {
      qc.setQueryData(["me"], user);
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      qc.invalidateQueries({ queryKey: ["metrics"] });
    },
  });
}

export function useChangePassword() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: { currentPassword: string; newPassword: string }) => api.post("/me/password", b),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["sessions"] }),
  });
}

export function useSessions() {
  return useQuery({ queryKey: ["sessions"], queryFn: async () => (await api.get<{ sessions: SessionDTO[] }>("/me/sessions")).sessions });
}

export function useRevokeSession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string | "others") => (id === "others" ? api.post("/me/sessions/revoke-others") : api.del(`/me/sessions/${id}`)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["sessions"] }),
  });
}

// ───────────── Inicio ─────────────

export function useDashboard() {
  return useQuery({ queryKey: ["dashboard"], queryFn: () => api.get<DashboardDTO>("/dashboard") });
}

// ───────────── Áreas y etiquetas ─────────────

export function useAreas() {
  return useQuery({ queryKey: ["areas"], queryFn: async () => (await api.get<{ areas: AreaDTO[] }>("/areas")).areas });
}

function invalidateAreas(qc: QueryClient) {
  qc.invalidateQueries({ queryKey: ["areas"] });
  qc.invalidateQueries({ queryKey: ["dashboard"] });
}

export function useCreateAreas() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (areas: AreaInput[]) => api.post<{ areas: AreaDTO[] }>("/areas/bulk", { areas }),
    onSuccess: () => invalidateAreas(qc),
  });
}

export function useUpdateArea() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...b }: { id: string } & Partial<AreaInput> & { archived?: boolean }) => api.patch(`/areas/${id}`, b),
    onSuccess: () => invalidateAreas(qc),
  });
}

export function useDeleteArea() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del(`/areas/${id}`),
    onSuccess: () => {
      invalidateAreas(qc);
      qc.invalidateQueries({ queryKey: ["metrics"] });
    },
  });
}

export function useTags() {
  return useQuery({ queryKey: ["tags"], queryFn: async () => (await api.get<{ tags: TagDTO[] }>("/tags")).tags });
}

export function useRenameTag() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => api.patch(`/tags/${id}`, { name }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tags"] });
      qc.invalidateQueries({ queryKey: ["metrics"] });
    },
  });
}

export function useDeleteTag() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del(`/tags/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tags"] });
      qc.invalidateQueries({ queryKey: ["metrics"] });
    },
  });
}

// ───────────── Métricas ─────────────

export function useMetrics(archived = false) {
  return useQuery({
    queryKey: ["metrics", { archived }],
    queryFn: async () => (await api.get<{ metrics: MetricSummaryDTO[] }>(`/metrics${archived ? "?archived=true" : ""}`)).metrics,
  });
}

export function useMetric(id: string | undefined) {
  return useQuery({
    queryKey: ["metric", id],
    queryFn: async () => (await api.get<{ metric: MetricSummaryDTO }>(`/metrics/${id}`)).metric,
    enabled: !!id,
  });
}

export function useSeries(id: string, bucket: "day" | "week" | "month") {
  return useQuery({
    queryKey: ["series", id, bucket],
    queryFn: async () => (await api.get<{ points: SeriesPoint[] }>(`/metrics/${id}/series?bucket=${bucket}`)).points,
  });
}

export function useEntries(id: string) {
  return useInfiniteQuery({
    queryKey: ["entries", id],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      api.get<{ entries: EntryDTO[]; nextBefore: string | null }>(`/metrics/${id}/entries?limit=30${pageParam ? `&before=${encodeURIComponent(pageParam)}` : ""}`),
    getNextPageParam: (last) => last.nextBefore,
  });
}

/** Tras registrar o borrar un valor cambian el inicio, la lista, el detalle, la serie y la XP */
function invalidateMetricData(qc: QueryClient, metricId?: string) {
  qc.invalidateQueries({ queryKey: ["dashboard"] });
  qc.invalidateQueries({ queryKey: ["metrics"] });
  qc.invalidateQueries({ queryKey: ["areas"] });
  if (metricId) {
    qc.invalidateQueries({ queryKey: ["metric", metricId] });
    qc.invalidateQueries({ queryKey: ["series", metricId] });
    qc.invalidateQueries({ queryKey: ["entries", metricId] });
  }
}

export function useCreateMetric() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: MetricInput) => api.post<{ metric: MetricDTO }>("/metrics", b),
    onSuccess: () => {
      invalidateMetricData(qc);
      qc.invalidateQueries({ queryKey: ["tags"] });
    },
  });
}

export function useUpdateMetric(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: MetricUpdate) => api.patch<{ metric: MetricSummaryDTO }>(`/metrics/${id}`, b),
    onSuccess: () => {
      invalidateMetricData(qc, id);
      qc.invalidateQueries({ queryKey: ["tags"] });
    },
  });
}

export function useDeleteMetric() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del(`/metrics/${id}`),
    onSuccess: () => {
      invalidateMetricData(qc);
      qc.invalidateQueries({ queryKey: ["tags"] });
    },
  });
}

export function useAddEntry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ metricId, ...b }: { metricId: string } & MetricEntryInput) =>
      api.post<{ entry: EntryDTO; xp: number; totalXp: number }>(`/metrics/${metricId}/entries`, b),
    onSuccess: (_d, v) => invalidateMetricData(qc, v.metricId),
  });
}

export function useUpdateEntry(metricId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...b }: { id: string; value?: MetricEntryInput["value"]; note?: string | null }) => api.patch<{ entry: EntryDTO }>(`/entries/${id}`, b),
    onSuccess: () => invalidateMetricData(qc, metricId),
  });
}

export function useDeleteEntry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id }: { id: string; metricId: string }) => api.del<{ totalXp: number }>(`/entries/${id}`),
    onSuccess: (_d, v) => invalidateMetricData(qc, v.metricId),
  });
}

// ───────────── Hábitos y rutinas ─────────────

type HabitDetail = { habit: HabitSummaryDTO; calendar: { date: string; state: DayState; value: number | null }[] };

export function useHabits(archived = false) {
  return useQuery({
    queryKey: ["habits", { archived }],
    queryFn: async () => (await api.get<{ habits: HabitSummaryDTO[] }>(`/habits${archived ? "?archived=true" : ""}`)).habits,
  });
}

export function useHabit(id: string | undefined) {
  return useQuery({ queryKey: ["habit", id], queryFn: () => api.get<HabitDetail>(`/habits/${id}`), enabled: !!id });
}

export function useHabitLogs(id: string) {
  return useInfiniteQuery({
    queryKey: ["habit-logs", id],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => api.get<{ logs: HabitLogDTO[]; nextBefore: string | null }>(`/habits/${id}/logs?limit=30${pageParam ? `&before=${pageParam}` : ""}`),
    getNextPageParam: (last) => last.nextBefore,
  });
}

function invalidateHabitData(qc: QueryClient, habitId?: string) {
  qc.invalidateQueries({ queryKey: ["dashboard"] });
  qc.invalidateQueries({ queryKey: ["habits"] });
  qc.invalidateQueries({ queryKey: ["routines"] });
  qc.invalidateQueries({ queryKey: ["areas"] });
  if (habitId) {
    qc.invalidateQueries({ queryKey: ["habit", habitId] });
    qc.invalidateQueries({ queryKey: ["habit-logs", habitId] });
  } else {
    qc.invalidateQueries({ queryKey: ["habit"] });
    qc.invalidateQueries({ queryKey: ["habit-logs"] });
  }
}

/**
 * Actualización optimista: el check cambia al instante en las listas en caché; el servidor
 * recalcula después la racha y la consistencia.
 */
function patchHabitCaches(qc: QueryClient, habitId: string, date: string, status: HabitLogStatus | null, value: number | null) {
  const patch = (h: HabitSummaryDTO): HabitSummaryDTO => {
    if (h.id !== habitId) return h;
    const state: DayState = status === "DONE" ? "done" : status === "PARTIAL" ? "partial" : status === "SKIPPED" ? "skipped" : "empty";
    const last14 = h.last14.map((d) => (d.date === date ? { ...d, state, value } : d));
    const isToday = h.last14.at(-1)?.date === date;
    return { ...h, last14, today: isToday ? { status, value } : h.today };
  };
  qc.setQueriesData<HabitSummaryDTO[]>({ queryKey: ["habits"] }, (old) => old?.map(patch));
  qc.setQueryData<DashboardDTO>(["dashboard"], (old) => (old ? { ...old, habits: old.habits.map(patch) } : old));
}

export function useSetHabitLog() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ habitId, date, ...b }: { habitId: string; date: string } & HabitLogInput) =>
      api.req<{ log: HabitLogDTO; xp: number; totalXp: number }>("PUT", `/habits/${habitId}/logs/${date}`, b),
    onMutate: (v) => {
      const status: HabitLogStatus = v.skipped ? "SKIPPED" : "DONE";
      patchHabitCaches(qc, v.habitId, v.date, status, v.value ?? null);
    },
    onSettled: (_d, _e, v) => invalidateHabitData(qc, v.habitId),
  });
}

export function useClearHabitLog() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ habitId, date }: { habitId: string; date: string }) => api.del<{ totalXp: number }>(`/habits/${habitId}/logs/${date}`),
    onMutate: (v) => patchHabitCaches(qc, v.habitId, v.date, null, null),
    onSettled: (_d, _e, v) => invalidateHabitData(qc, v.habitId),
  });
}

export function useCreateHabit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: HabitInput) => api.post<{ habit: HabitSummaryDTO }>("/habits", b),
    onSuccess: () => invalidateHabitData(qc),
  });
}

export function useUpdateHabit(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: HabitUpdate) => api.patch<{ habit: HabitSummaryDTO }>(`/habits/${id}`, b),
    onSuccess: () => invalidateHabitData(qc, id),
  });
}

export function useDeleteHabit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del(`/habits/${id}`),
    onSuccess: () => invalidateHabitData(qc),
  });
}

export function useRoutines(archived = false) {
  return useQuery({
    queryKey: ["routines", { archived }],
    queryFn: async () => (await api.get<{ routines: RoutineDTO[] }>(`/routines${archived ? "?archived=true" : ""}`)).routines,
  });
}

export function useSaveRoutine() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...b }: { id?: string } & Partial<RoutineInput> & { archived?: boolean }) =>
      id ? api.patch<{ routine: RoutineDTO }>(`/routines/${id}`, b) : api.post<{ routine: RoutineDTO }>("/routines", b),
    onSuccess: () => invalidateHabitData(qc),
  });
}

export function useDeleteRoutine() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del(`/routines/${id}`),
    onSuccess: () => invalidateHabitData(qc),
  });
}

export function useCompleteRoutine() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, date }: { id: string; date?: string }) => api.post<{ date: string; markedHabits: string[]; xp: number; totalXp: number }>(`/routines/${id}/complete`, date ? { date } : {}),
    onSettled: () => invalidateHabitData(qc),
  });
}

export function useUndoRoutine() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, date }: { id: string; date: string }) => api.del(`/routines/${id}/runs/${date}`),
    onSettled: () => invalidateHabitData(qc),
  });
}
