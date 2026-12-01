import { AREA_SUGGESTIONS, type AreaDTO, type GamificationMode } from "@jacr/shared";
import { Archive, ArchiveRestore, Download, LogOut, Pencil, Plus, Trash2 } from "lucide-react";
import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { useApp } from "../app/Layout";
import { Dialog, Field, Seg, Spinner, useToast } from "../components/ui";
import { ApiError } from "../lib/api";
import { fmtDateTime } from "../lib/format";
import {
  useAreas,
  useChangePassword,
  useCreateAreas,
  useDeleteArea,
  useDeleteTag,
  useLogout,
  useRenameTag,
  useRevokeSession,
  useSessions,
  useTags,
  useUpdateArea,
  useUpdateProfile,
} from "../lib/queries";
import { applyTheme, type ThemePref } from "../lib/theme";

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  const id = `s-${title.toLowerCase().replace(/\W+/g, "-")}`;
  return (
    <section className="card" aria-labelledby={id}>
      <h2 id={id} className="h2">
        {title}
      </h2>
      {description ? <p className="mb-0 mt-1 text-[13px] text-muted">{description}</p> : null}
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function SettingsPage() {
  return (
    <div className="flex max-w-[760px] flex-col gap-6">
      <h1 className="m-0 text-[26px] font-semibold tracking-tight">Ajustes</h1>
      <Profile />
      <Appearance />
      <Areas />
      <Tags />
      <Security />
      <Data />
    </div>
  );
}

function Profile() {
  const { user } = useApp();
  const update = useUpdateProfile();
  const toast = useToast();
  const [name, setName] = useState(user.name);
  const [tz, setTz] = useState(user.timezone);
  const zones = useMemo(() => {
    try {
      return (Intl as unknown as { supportedValuesOf: (k: string) => string[] }).supportedValuesOf("timeZone");
    } catch {
      return [user.timezone];
    }
  }, [user.timezone]);
  const err = update.error instanceof ApiError ? update.error : null;

  function submit(e: FormEvent) {
    e.preventDefault();
    update.mutate({ name, timezone: tz }, { onSuccess: () => toast({ text: "Perfil guardado" }) });
  }

  return (
    <Section title="Perfil" description="La zona horaria decide a qué día pertenece cada registro. Cambiarla no reescribe los días ya guardados.">
      <form onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Nombre" htmlFor="p-name" error={err?.field("name")}>
          <input id="p-name" className="input" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Correo">
          <input className="input" value={user.email} disabled />
        </Field>
        <Field label="Zona horaria" htmlFor="p-tz" error={err?.field("timezone")}>
          <select id="p-tz" className="input" value={tz} onChange={(e) => setTz(e.target.value)}>
            {(zones.includes(tz) ? zones : [tz, ...zones]).map((z) => (
              <option key={z} value={z}>
                {z.replace(/_/g, " ")}
              </option>
            ))}
          </select>
        </Field>
        <Field label="La semana empieza en">
          <Seg<0 | 1>
            label="Inicio de semana"
            value={user.weekStartsOn}
            onChange={(v) => update.mutate({ weekStartsOn: v })}
            options={[
              { value: 1, label: "Lunes" },
              { value: 0, label: "Domingo" },
            ]}
          />
        </Field>
        <div className="sm:col-span-2">
          <button className="btn btn-primary" disabled={update.isPending || (name === user.name && tz === user.timezone)}>
            Guardar
          </button>
        </div>
      </form>
    </Section>
  );
}

function Appearance() {
  const { user } = useApp();
  const update = useUpdateProfile();
  return (
    <Section title="Apariencia y juego" description="La XP nunca se pierde por no registrar. Si la gamificación te distrae, atenúala o apágala: tus datos no cambian.">
      <div className="flex flex-col gap-4">
        <Field label="Tema">
          <Seg<ThemePref>
            label="Tema"
            value={user.preferences.theme}
            onChange={(v) => {
              applyTheme(v);
              update.mutate({ preferences: { theme: v } });
            }}
            options={[
              { value: "dark", label: "Oscuro" },
              { value: "light", label: "Claro" },
              { value: "system", label: "Sistema" },
            ]}
          />
        </Field>
        <Field label="Gamificación">
          <Seg<GamificationMode>
            label="Gamificación"
            value={user.preferences.gamification}
            onChange={(v) => update.mutate({ preferences: { gamification: v } })}
            options={[
              { value: "visible", label: "Visible" },
              { value: "subtle", label: "Discreta" },
              { value: "off", label: "Apagada" },
            ]}
          />
        </Field>
      </div>
    </Section>
  );
}

function Areas() {
  const areas = useAreas();
  const create = useCreateAreas();
  const update = useUpdateArea();
  const del = useDeleteArea();
  const toast = useToast();
  const [editing, setEditing] = useState<AreaDTO | "new" | null>(null);
  const [deleting, setDeleting] = useState<AreaDTO | null>(null);
  const list = areas.data ?? [];
  const missing = AREA_SUGGESTIONS.filter((s) => !list.some((a) => a.name.toLowerCase() === s.name.toLowerCase()));

  return (
    <Section title="Áreas de vida" description="Cada área es un atributo de tu personaje. Borrar un área no borra sus métricas: quedan sin área.">
      {areas.isLoading ? (
        <Spinner />
      ) : (
        <div>
          {list.map((a, i) => (
            <div key={a.id} className="row" style={i === 0 ? { borderTop: 0, paddingTop: 0 } : undefined}>
              <div className="min-w-0 flex-1">
                <div className={a.archived ? "text-muted line-through" : ""}>{a.name}</div>
                <div className="num text-[12px] text-muted">
                  {a.attribute ? `Atributo: ${a.attribute} · ` : ""}
                  {a.xp} XP
                </div>
              </div>
              <button className="btn btn-ghost btn-icon btn-sm" aria-label={`Editar ${a.name}`} onClick={() => setEditing(a)}>
                <Pencil size={14} />
              </button>
              <button className="btn btn-ghost btn-icon btn-sm" aria-label={a.archived ? `Restaurar ${a.name}` : `Archivar ${a.name}`} onClick={() => update.mutate({ id: a.id, archived: !a.archived })}>
                {a.archived ? <ArchiveRestore size={14} /> : <Archive size={14} />}
              </button>
              <button className="btn btn-ghost btn-icon btn-sm" aria-label={`Borrar ${a.name}`} onClick={() => setDeleting(a)}>
                <Trash2 size={14} />
              </button>
            </div>
          ))}
          <div className="mt-4 flex flex-wrap gap-2">
            <button className="btn btn-sm" onClick={() => setEditing("new")}>
              <Plus size={14} /> Nueva área
            </button>
            {missing.map((s) => (
              <button key={s.name} className="btn btn-sm btn-ghost" onClick={() => create.mutate([s], { onSuccess: () => toast({ text: `${s.name} añadida` }) })}>
                <Plus size={14} /> {s.name}
              </button>
            ))}
          </div>
        </div>
      )}
      <AreaDialog area={editing} onClose={() => setEditing(null)} />
      <Dialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)} title={`¿Borrar «${deleting?.name}»?`} description="Sus métricas se conservan sin área y su XP deja de contar para este atributo. Archivarla la oculta sin perder nada.">
        <div className="flex justify-end gap-2">
          <button className="btn" onClick={() => setDeleting(null)}>
            Cancelar
          </button>
          <button className="btn btn-danger" onClick={() => deleting && del.mutate(deleting.id, { onSuccess: () => setDeleting(null) })}>
            Borrar
          </button>
        </div>
      </Dialog>
    </Section>
  );
}

function AreaDialog({ area, onClose }: { area: AreaDTO | "new" | null; onClose: () => void }) {
  const create = useCreateAreas();
  const update = useUpdateArea();
  const editing = area && area !== "new" ? area : null;
  const [name, setName] = useState("");
  const [attribute, setAttribute] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [lastKey, setLastKey] = useState<string | null>(null);
  const key = area === "new" ? "new" : (editing?.id ?? null);
  if (key !== lastKey) {
    setLastKey(key);
    setName(editing?.name ?? "");
    setAttribute(editing?.attribute ?? "");
    setErr(null);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      if (editing) await update.mutateAsync({ id: editing.id, name, attribute: attribute || null });
      else await create.mutateAsync([{ name, attribute: attribute || null }]);
      onClose();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "No se pudo guardar");
    }
  }

  return (
    <Dialog open={!!area} onOpenChange={(o) => !o && onClose()} title={editing ? "Editar área" : "Nueva área"}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field label="Nombre" htmlFor="a-name" error={err ?? undefined}>
          <input id="a-name" className="input" maxLength={40} required value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </Field>
        <Field label="Atributo del personaje (opcional)" htmlFor="a-attr" hint="Ejemplo: Intelecto, Vigor, Sabiduría.">
          <input id="a-attr" className="input" maxLength={24} value={attribute} onChange={(e) => setAttribute(e.target.value)} />
        </Field>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn btn-primary" disabled={create.isPending || update.isPending}>
            Guardar
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function Tags() {
  const tags = useTags();
  const rename = useRenameTag();
  const del = useDeleteTag();
  const toast = useToast();
  const list = tags.data ?? [];
  return (
    <Section title="Etiquetas" description="Clasificación libre y transversal. Se crean al escribirlas en una métrica.">
      {list.length === 0 ? (
        <p className="m-0 text-[13px] text-muted">Todavía no tienes etiquetas.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {list.map((t) => (
            <span key={t.id} className="tag gap-1.5 pr-1">
              #{t.name} <span className="num">· {t.uses}</span>
              <button
                className="btn btn-ghost btn-icon btn-sm h-5! min-h-0! w-5!"
                aria-label={`Renombrar ${t.name}`}
                onClick={() => {
                  const name = window.prompt("Nuevo nombre de la etiqueta", t.name);
                  if (name && name !== t.name) rename.mutate({ id: t.id, name }, { onError: (e) => toast({ text: e.message, tone: "error" }) });
                }}
              >
                <Pencil size={11} />
              </button>
              <button className="btn btn-ghost btn-icon btn-sm h-5! min-h-0! w-5!" aria-label={`Borrar ${t.name}`} onClick={() => del.mutate(t.id)}>
                <Trash2 size={11} />
              </button>
            </span>
          ))}
        </div>
      )}
    </Section>
  );
}

function Security() {
  const sessions = useSessions();
  const revoke = useRevokeSession();
  const change = useChangePassword();
  const logout = useLogout();
  const toast = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const err = change.error instanceof ApiError ? change.error : null;

  function submit(e: FormEvent) {
    e.preventDefault();
    change.mutate(
      { currentPassword: current, newPassword: next },
      {
        onSuccess: () => {
          setCurrent("");
          setNext("");
          toast({ text: "Contraseña cambiada. Se cerraron tus otras sesiones." });
        },
      },
    );
  }

  const others = (sessions.data ?? []).filter((s) => !s.current).length;

  return (
    <Section title="Seguridad">
      <h3 className="m-0 mb-2 text-[13px] font-medium text-ink-2">Sesiones activas</h3>
      {(sessions.data ?? []).map((s) => (
        <div key={s.id} className="row text-[13px]">
          <div className="min-w-0 flex-1">
            <div className="truncate">{describeAgent(s.userAgent)}</div>
            <div className="text-[12px] text-muted">{s.current ? "Este dispositivo" : `Último uso ${fmtDateTime(s.lastUsedAt)}`}</div>
          </div>
          {!s.current ? (
            <button className="btn btn-sm" onClick={() => revoke.mutate(s.id)}>
              Cerrar
            </button>
          ) : null}
        </div>
      ))}
      <div className="mt-3 flex flex-wrap gap-2">
        {others > 0 ? (
          <button className="btn btn-sm" onClick={() => revoke.mutate("others", { onSuccess: () => toast({ text: "Se cerraron las demás sesiones" }) })}>
            Cerrar las otras {others}
          </button>
        ) : null}
        <button className="btn btn-sm" onClick={() => logout.mutate()}>
          <LogOut size={14} /> Cerrar sesión
        </button>
      </div>

      <h3 className="mb-2 mt-6 text-[13px] font-medium text-ink-2">Cambiar contraseña</h3>
      <form onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Contraseña actual" htmlFor="pw-cur">
          <input id="pw-cur" type="password" className="input" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
        </Field>
        <Field label="Nueva contraseña" htmlFor="pw-new" hint="Mínimo 10 caracteres." error={err?.field("newPassword")}>
          <input id="pw-new" type="password" className="input" autoComplete="new-password" minLength={10} required value={next} onChange={(e) => setNext(e.target.value)} />
        </Field>
        {err && !err.fields.length ? (
          <p className="error-text m-0 sm:col-span-2" role="alert">
            {err.message}
          </p>
        ) : null}
        <div className="sm:col-span-2">
          <button className="btn" disabled={change.isPending}>
            Cambiar contraseña
          </button>
        </div>
      </form>
    </Section>
  );
}

function describeAgent(ua: string | null) {
  if (!ua) return "Dispositivo desconocido";
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Navegador";
  const os = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac OS/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "";
  return os ? `${browser} en ${os}` : browser;
}

function Data() {
  return (
    <Section title="Tus datos" description="Descarga todo lo que has registrado en un archivo JSON. Guárdalo fuera de carpetas compartidas: contiene información personal.">
      <a className="btn" href="/api/v1/export" download>
        <Download size={15} /> Exportar en JSON
      </a>
    </Section>
  );
}
