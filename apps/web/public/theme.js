// Aplica el tema guardado antes de pintar la página (evita un destello claro/oscuro).
try {
  var t = localStorage.getItem("jacr-theme") || "dark";
  if (t === "system") t = matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  if (t === "light") document.documentElement.classList.add("light");
} catch (e) {}
