/** Cliente HTTP de la API (/api/v1). La sesión viaja en una cookie httpOnly: aquí no hay tokens. */

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public fields: { path: string; message: string }[] = [],
  ) {
    super(message);
  }
  /** Mensaje del campo indicado, si el servidor lo rechazó */
  field(path: string) {
    return this.fields.find((f) => f.path === path)?.message;
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`, {
      method,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "same-origin",
    });
  } catch {
    throw new ApiError(0, "Sin conexión con el servidor. Revisa tu internet.");
  }
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    /* respuesta no JSON */
  }
  if (!res.ok) throw new ApiError(res.status, data?.error ?? `Error ${res.status}`, data?.fields ?? []);
  return data as T;
}

export const api = {
  get: <T>(p: string) => request<T>("GET", p),
  post: <T>(p: string, b: unknown = {}) => request<T>("POST", p, b),
  patch: <T>(p: string, b: unknown) => request<T>("PATCH", p, b),
  del: <T>(p: string) => request<T>("DELETE", p),
  req: <T>(method: string, p: string, b?: unknown) => request<T>(method, p, b),
};
