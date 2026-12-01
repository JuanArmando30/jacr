import { useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router";
import { Field } from "../components/ui";
import { ApiError } from "../lib/api";
import { useLogin, useRegister } from "../lib/queries";

function Shell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-[400px] flex-col justify-center px-4 py-10">
      <div className="mb-8 flex items-center gap-2.5">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 17 10 11l4 4 6-8" />
          </svg>
        </div>
        <span className="text-lg font-bold tracking-[0.08em]">JACR</span>
      </div>
      <h1 className="m-0 text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="mb-6 mt-1 text-muted">{subtitle}</p>
      {children}
    </div>
  );
}

export function Login({ registrationOpen }: { registrationOpen: boolean }) {
  const login = useLogin();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const err = login.error instanceof ApiError ? login.error : null;

  function submit(e: FormEvent) {
    e.preventDefault();
    login.mutate({ email, password });
  }

  return (
    <Shell title="Inicia sesión" subtitle="Tu vida como un videojuego, con datos reales.">
      <form onSubmit={submit} className="card flex flex-col gap-4">
        <Field label="Correo" htmlFor="email" error={err?.field("email")}>
          <input id="email" className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
        </Field>
        <Field label="Contraseña" htmlFor="password" error={err?.field("password")}>
          <input id="password" className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {err && !err.fields.length ? <p className="error-text m-0" role="alert">{err.message}</p> : null}
        <button className="btn btn-primary w-full" disabled={login.isPending}>
          {login.isPending ? "Entrando…" : "Entrar"}
        </button>
      </form>
      {registrationOpen ? (
        <p className="mt-4 text-[13px] text-muted">
          ¿Primera vez? <Link to="/registro">Crea tu cuenta</Link>
        </p>
      ) : null}
    </Shell>
  );
}

export function Register() {
  const register = useRegister();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const err = register.error instanceof ApiError ? register.error : null;
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  function submit(e: FormEvent) {
    e.preventDefault();
    register.mutate({ name, email, password, timezone });
  }

  return (
    <Shell title="Crea tu cuenta" subtitle="Es una app personal: después de esta cuenta el registro se cierra.">
      <form onSubmit={submit} className="card flex flex-col gap-4">
        <Field label="Nombre" htmlFor="name" error={err?.field("name")}>
          <input id="name" className="input" autoComplete="name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </Field>
        <Field label="Correo" htmlFor="email" error={err?.field("email")}>
          <input id="email" className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Contraseña" htmlFor="password" hint="Mínimo 10 caracteres. Una frase larga es más segura y fácil de recordar." error={err?.field("password")}>
          <input id="password" className="input" type="password" autoComplete="new-password" required minLength={10} value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <p className="m-0 text-[12px] text-muted">
          Zona horaria detectada: <b className="text-ink-2">{timezone}</b>. Se usa para saber a qué día pertenece cada registro; puedes cambiarla en Ajustes.
        </p>
        {err && !err.fields.length ? <p className="error-text m-0" role="alert">{err.message}</p> : null}
        <button className="btn btn-primary w-full" disabled={register.isPending}>
          {register.isPending ? "Creando…" : "Crear cuenta"}
        </button>
      </form>
    </Shell>
  );
}
