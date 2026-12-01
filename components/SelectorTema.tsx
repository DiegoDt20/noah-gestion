"use client";
import { useEffect, useState } from "react";
import Icono from "./Icono";

type Tema = "sistema" | "claro" | "oscuro";
const OPCIONES: { id: Tema; nombre: string; icono: "pantalla" | "sol" | "luna" }[] = [
  { id: "sistema", nombre: "Usar el tema del sistema", icono: "pantalla" },
  { id: "claro", nombre: "Modo claro", icono: "sol" },
  { id: "oscuro", nombre: "Modo oscuro", icono: "luna" },
];

/** Aplica el tema guardado (o el del sistema) en <html data-theme>. El mismo cálculo corre antes del primer pintado en layout.tsx. */
function aplicar(tema: Tema) {
  const oscuro = tema === "oscuro" || (tema === "sistema" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = oscuro ? "dark" : "light";
}

export default function SelectorTema({ className = "" }: { className?: string }) {
  const [tema, setTema] = useState<Tema>("sistema");
  useEffect(() => {
    const guardado = localStorage.getItem("tema");
    if (guardado === "claro" || guardado === "oscuro") setTema(guardado);
  }, []);
  useEffect(() => {
    if (tema !== "sistema") return;
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const cambio = () => aplicar("sistema");
    mq.addEventListener("change", cambio);
    return () => mq.removeEventListener("change", cambio);
  }, [tema]);
  function elegir(t: Tema) {
    setTema(t);
    if (t === "sistema") localStorage.removeItem("tema"); else localStorage.setItem("tema", t);
    aplicar(t);
  }
  return (
    <div className={`selector-tema ${className}`} role="group" aria-label="Tema de la aplicación">
      {OPCIONES.map(o => <button key={o.id} type="button" aria-pressed={tema === o.id} title={o.nombre} aria-label={o.nombre} onClick={() => elegir(o.id)}><Icono nombre={o.icono} /></button>)}
    </div>
  );
}
