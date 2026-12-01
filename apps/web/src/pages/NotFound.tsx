import { Link } from "react-router";

export function NotFound() {
  return (
    <div className="py-16">
      <p className="eyebrow">Error 404</p>
      <h1 className="m-0 mt-1.5 text-[26px] font-semibold tracking-tight">Esta página no existe</h1>
      <p className="text-muted">Puede que la hayas borrado o que el enlace esté mal escrito.</p>
      <Link to="/" className="btn mt-2">
        Volver al inicio
      </Link>
    </div>
  );
}
