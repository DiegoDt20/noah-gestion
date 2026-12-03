"use client";
import { useRef, useState } from "react";
import Icono from "./Icono";

type Turno = { pregunta: string; respuesta: string; fuentes: string[] };
/** Formato mínimo y seguro de la respuesta: **negrita**, `código` y viñetas «- ». Se construyen elementos React; nunca HTML del modelo. */
function enLinea(t: string) {
  return t.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((p, i) =>
    p.startsWith("**") && p.endsWith("**") && p.length > 4 ? <strong key={i}>{p.slice(2, -2)}</strong>
    : p.startsWith("`") && p.endsWith("`") && p.length > 2 ? <code key={i} className="rounded bg-[var(--superficie-3)] px-1 text-[0.85em]">{p.slice(1, -1)}</code>
    : p);
}
function Formato({ texto }: { texto: string }) {
  return <div className="space-y-1.5">{texto.split("\n").map((l, i) => {
    const m = l.match(/^(\s*)[-*•]\s+(.*)$/);
    if (m) return <p key={i} className="flex gap-2" style={{ paddingLeft: Math.min(3, Math.floor(m[1].length / 2)) * 16 }}><span aria-hidden="true">•</span><span>{enLinea(m[2])}</span></p>;
    return l.trim() ? <p key={i}>{enLinea(l.replace(/^#+\s*/, ""))}</p> : null;
  })}</div>;
}

const SUGERENCIAS = ["¿Cómo va el avance del proyecto?", "¿En qué se quedó cada integrante?", "¿Qué tareas están en riesgo y por qué?", "¿Qué se hizo esta semana?"];
const SUGERENCIAS_GITHUB = ["¿Qué issues siguen abiertos?", "¿Cómo está organizado el código?"];

/** Conversación con el asistente del proyecto: consulta tareas, reportes, documentos y el repositorio antes de responder. */
export default function AsistenteProyecto({ proyecto, disponible, conGithub }: { proyecto: number; disponible: boolean; conGithub: boolean }) {
  const [turnos, setTurnos] = useState<Turno[]>([]);
  const [pregunta, setPregunta] = useState("");
  const [estado, setEstado] = useState<{ cargando?: boolean; error?: string }>({});
  const fin = useRef<HTMLDivElement>(null);

  async function preguntar(texto: string) {
    const q = texto.trim();
    if (!q || estado.cargando) return;
    setEstado({ cargando: true }); setPregunta("");
    try {
      const r = await fetch("/api/asistente/proyecto", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ proyecto, pregunta: q, historial: turnos.slice(-4).map(t => ({ pregunta: t.pregunta, respuesta: t.respuesta.slice(0, 6000) })) }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setEstado({ error: d.error || "No se pudo responder" }); setPregunta(q); return; }
      setTurnos(t => [...t, { pregunta: q, respuesta: d.respuesta, fuentes: d.fuentes ?? [] }]); setEstado({});
      setTimeout(() => fin.current?.scrollIntoView({ behavior: "smooth", block: "end" }), 50);
    } catch { setEstado({ error: "No se pudo conectar. Inténtalo de nuevo." }); setPregunta(q); }
  }

  const sugerencias = conGithub ? [...SUGERENCIAS, ...SUGERENCIAS_GITHUB] : SUGERENCIAS;
  return (
    <section className="panel mt-6" aria-labelledby="asistente-proyecto">
      <div className="panel-cab"><div>
        <h2 id="asistente-proyecto" className="panel-tit">Asistente del proyecto</h2>
        <p className="chart-description">Pregunta por el avance, una persona, los reportes, los documentos{conGithub ? " o el código del repositorio" : ""}. Consulta los datos antes de responder y dice de dónde salen. La pregunta y los datos consultados se envían a Anthropic.</p>
      </div></div>
      <div className="panel-cuerpo space-y-4">
        {!disponible && <p className="text-sm text-suave">Disponible cuando se active Claude (ANTHROPIC_API_KEY).</p>}
        {turnos.map((t, i) => (
          <div key={i} className="space-y-2">
            <p className="ml-auto w-fit max-w-[85%] rounded-2xl bg-[var(--marca-suave)] px-4 py-2 text-sm">{t.pregunta}</p>
            <div className="max-w-[92%] rounded-2xl bg-[var(--superficie-2)] px-4 py-3 text-sm leading-6">
              <Formato texto={t.respuesta} />
              {t.fuentes.length > 0 && <p className="mt-2 text-xs text-suave">Consultado: {t.fuentes.join(" · ")}</p>}
            </div>
          </div>
        ))}
        {estado.cargando && <p role="status" className="flex items-center gap-2 text-sm text-suave"><Icono nombre="actualizar" className="refreshing" />Consultando tareas, reportes{conGithub ? " y el repositorio" : ""}… puede tardar unos segundos.</p>}
        {estado.error && <p role="alert" className="text-sm text-red-700">{estado.error}</p>}
        <div ref={fin} />
        {disponible && !turnos.length && !estado.cargando && <div className="flex flex-wrap gap-2">{sugerencias.map(s => <button key={s} type="button" className="btn-suave text-xs" onClick={() => preguntar(s)}>{s}</button>)}</div>}
        {disponible && <form className="flex gap-2" onSubmit={e => { e.preventDefault(); preguntar(pregunta); }}>
          <label htmlFor="pregunta-proyecto" className="sr-only">Pregunta</label>
          <input id="pregunta-proyecto" className="campo" maxLength={2000} value={pregunta} onChange={e => setPregunta(e.target.value)} placeholder="Ej.: ¿En qué se quedó Mirella?" disabled={estado.cargando} />
          <button className="btn shrink-0" disabled={estado.cargando || !pregunta.trim()}>Preguntar</button>
        </form>}
      </div>
    </section>
  );
}
