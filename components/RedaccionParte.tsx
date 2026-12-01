"use client";
import { useState } from "react";

type Redaccion = { resumen: string; puntos: { texto: string; fuentes: string[] }[] };

/** Redacción del parte con IA: opcional, verificada en el servidor contra los reportes de la semana. */
export default function RedaccionParte({ proyecto, disponible, puedePedir, motivo = "Disponible cuando se active Claude (ANTHROPIC_API_KEY)." }: { proyecto: number; disponible: boolean; puedePedir: boolean; motivo?: string }) {
  const [r, setR] = useState<Redaccion | null>(null);
  const [estado, setEstado] = useState<{ cargando?: boolean; error?: string }>({});
  if (!puedePedir) return null;
  async function redactar() {
    setEstado({ cargando: true });
    try {
      const res = await fetch("/api/parte-semanal", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ proyecto }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setEstado({ error: d.error || "No se pudo redactar el parte" }); return; }
      setR(d); setEstado({});
    } catch { setEstado({ error: "No se pudo conectar. Inténtalo de nuevo." }); }
  }
  return (
    <div>
      {!r && <div className="flex flex-wrap items-center gap-3 print:hidden">
        <button type="button" className="btn-suave" onClick={redactar} disabled={!disponible || estado.cargando}>{estado.cargando ? "Redactando…" : "Redactar con IA"}</button>
        <span className="text-xs text-suave">{disponible ? "Claude redacta un resumen citando los reportes de la semana." : motivo}</span>
      </div>}
      {estado.error && <p role="alert" className="mt-2 text-sm text-red-700">{estado.error}</p>}
      {r && <div className="rounded-md border border-linea bg-slate-50 p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-suave">Resumen redactado con IA</p>
        <p className="mt-2 text-sm leading-6">{r.resumen}</p>
        <ul className="mt-3 space-y-2">{r.puntos.map((x, i) => <li key={i} className="text-sm leading-6">• {x.texto}{x.fuentes.length > 0 && <span className="block text-xs text-suave">Fuente: {x.fuentes.join(" · ")}</span>}</li>)}</ul>
      </div>}
    </div>
  );
}
