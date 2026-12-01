export type ThemePref = "dark" | "light" | "system";

export function effectiveTheme(pref: ThemePref): "dark" | "light" {
  if (pref === "system") return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  return pref;
}

/** Aplica el tema y lo recuerda en este navegador (public/theme.js lo lee antes de pintar). */
export function applyTheme(pref: ThemePref): "dark" | "light" {
  const t = effectiveTheme(pref);
  document.documentElement.classList.toggle("light", t === "light");
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", t === "light" ? "#f3f6fa" : "#04060a");
  try {
    localStorage.setItem("jacr-theme", pref);
  } catch {
    /* almacenamiento no disponible: el tema se aplica igual */
  }
  return t;
}
