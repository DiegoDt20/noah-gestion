"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type Tarea = { id_tarea: number; titulo: string; estado: string; responsable: string };
type Issue = { numero: number; titulo: string; descripcion: string | null; estado: "open" | "closed"; responsables: string[]; hito: { titulo: string } | null; url: string | null; tarea: Tarea | null; responsable_sugerido: number | null };
type Sugerencia = { id_tarea: number; issue: number; estado_sugerido: "entregada" | "en_curso"; motivo: string };
type Pr = { numero: number; titulo: string; estado: string; autor: string | null; rama: string | null; url: string | null };
type Hito = { numero: number; titulo: string; estado: string; vence: string | null; abiertos: number; cerrados: number; avance: number | null; url: string | null };
type Commit = { sha: string; mensaje: string; autor: string | null; fecha: string | null; url: string | null };
type Datos = { issues?: Issue[]; sugerencias?: Sugerencia[]; prs?: Pr[]; hitos?: Hito[]; commits?: Commit[]; hay_mas: boolean };
type Gestion = { miembros: { id_usuario: number; nombre: string }[]; inicio: string; fin: string };

const VISTAS = [{ id: "issues", t: "Issues" }, { id: "prs", t: "Pull requests" }, { id: "hitos", t: "Hitos" }, { id: "commits", t: "Commits" }] as const;
const ESTADO_TAREA: Record<string, string> = { pendiente: "Pendiente", en_curso: "En curso", entregada: "Entregada" };
const CHIP_PR: Record<string, string> = { abierto: "bg-emerald-50 text-emerald-800", borrador: "bg-slate-100 text-slate-700", integrado: "bg-violet-50 text-violet-800", cerrado: "bg-red-50 text-red-800" };
const fecha = (f: string | null) => f ? f.slice(0, 10).split("-").reverse().join("/") : "—";

/** Panel del repositorio: issues con su tarea en Noah, sugerencias para confirmar, pull requests, hitos y commits. */
export default function RepositorioGithub({ proyecto, gestion }: { proyecto: number; gestion?: Gestion }) {
  const router = useRouter();
  const [vista, setVista] = useState<(typeof VISTAS)[number]["id"]>("issues");
  const [datos, setDatos] = useState<Record<string, Datos>>({});
  const [estado, setEstado] = useState<{ cargando?: boolean; error?: string; aviso?: string }>({});
  const [creando, setCreando] = useState<number | null>(null);

  async function cargar(v = vista) {
    setEstado({ cargando: true });
    try {
      const r = await fetch(`/api/proyectos/${proyecto}/github?vista=${v}`, { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setEstado({ error: d.error || "No se pudo consultar GitHub" }); return; }
      setDatos(x => ({ ...x, [v]: d })); setEstado({});
    } catch { setEstado({ error: "No se pudo conectar. Inténtalo de nuevo." }); }
  }
  function cambiarVista(v: typeof vista) { setVista(v); if (!datos[v]) cargar(v); }

  async function aplicar(s: Sugerencia) {
    setEstado({ cargando: true });
    try {
      const r = await fetch(`/api/tareas/${s.id_tarea}/estado`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ estado: s.estado_sugerido }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setEstado({ error: d.error || "No se pudo cambiar el estado" }); return; }
      router.refresh(); await cargar("issues"); setEstado({ aviso: "Estado actualizado y registrado en el historial de la tarea." });
    } catch { setEstado({ error: "No se pudo conectar." }); }
  }

  async function crearTarea(e: React.FormEvent<HTMLFormElement>, i: Issue) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget).entries());
    setEstado({ cargando: true });
    try {
      const r = await fetch(`/api/proyectos/${proyecto}/tareas`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...f, github_issue: i.numero, descripcion: i.descripcion }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setEstado({ error: d.error || "No se pudo crear la tarea" }); return; }
      setCreando(null); router.refresh(); await cargar("issues"); setEstado({ aviso: `Tarea creada y vinculada al issue #${i.numero}.` });
    } catch { setEstado({ error: "No se pudo conectar." }); }
  }

  const d = datos[vista];
  return (
    <section className="panel my-6" aria-labelledby="github-repo">
      <div className="panel-cab flex-wrap gap-3">
        <div><h2 id="github-repo" className="panel-tit">Repositorio de GitHub</h2><p className="chart-description">Se consulta GitHub al pulsar. Los cambios de estado solo se sugieren: el jefe del proyecto los confirma.</p></div>
        <button className="btn-suave" onClick={() => cargar()} disabled={estado.cargando}>{estado.cargando ? "Consultando…" : d ? "Actualizar" : "Consultar"}</button>
      </div>
      <div className="flex flex-wrap gap-1 border-b border-linea px-5 py-3" role="group" aria-label="Sección del repositorio">
        {VISTAS.map(v => <button key={v.id} className={`filtro ${vista === v.id ? "activo" : ""}`} aria-pressed={vista === v.id} onClick={() => cambiarVista(v.id)}>{v.t}</button>)}
      </div>
      {estado.error && <p role="alert" className="px-5 pt-4 text-sm text-red-700">{estado.error}</p>}
      {estado.aviso && <p role="status" className="px-5 pt-4 text-sm text-emerald-800">{estado.aviso}</p>}

      {vista === "issues" && d?.issues && <>
        {!!d.sugerencias?.length && <div className="m-5 space-y-2 rounded-md border border-amber-200 bg-amber-50 p-4">
          <h3 className="text-sm font-semibold text-amber-900">GitHub y Noah no coinciden en {d.sugerencias.length} {d.sugerencias.length === 1 ? "tarea" : "tareas"}</h3>
          <ul className="space-y-2">{d.sugerencias.map(s => <li key={s.id_tarea} className="flex flex-wrap items-center justify-between gap-2 text-sm text-amber-950"><span>{s.motivo}</span>
            <button className="btn-suave" disabled={estado.cargando} onClick={() => aplicar(s)}>{s.estado_sugerido === "entregada" ? "Marcar entregada" : "Reabrir (en curso)"}</button></li>)}</ul>
        </div>}
        {!d.issues.length ? <p className="p-5 text-sm text-suave">No hay issues en el repositorio.</p> :
          <ul className="divide-y divide-linea">{d.issues.map(i => <li key={i.numero} className="p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                {i.url ? <a className="enlace break-words text-sm" href={i.url} target="_blank" rel="noopener noreferrer">#{i.numero} · {i.titulo}</a> : <span className="text-sm">#{i.numero} · {i.titulo}</span>}
                <p className="mt-1 text-xs text-suave">{i.responsables.length ? `En GitHub: ${i.responsables.join(", ")}` : "Sin asignar en GitHub"}{i.hito ? ` · Hito: ${i.hito.titulo}` : ""}</p>
                {i.tarea && <p className="mt-1 text-xs">Tarea en Noah: <Link className="enlace" href={`/tareas/${i.tarea.id_tarea}/reportes`}>{i.tarea.titulo}</Link> · {ESTADO_TAREA[i.tarea.estado] ?? i.tarea.estado} · {i.tarea.responsable}</p>}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className={`chip ${i.estado === "open" ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-700"}`}>{i.estado === "open" ? "Abierto" : "Cerrado"}</span>
                {gestion && !i.tarea && i.estado === "open" && <button className="btn-suave" onClick={() => setCreando(creando === i.numero ? null : i.numero)} aria-expanded={creando === i.numero}>Crear tarea</button>}
              </div>
            </div>
            {gestion && creando === i.numero && <form onSubmit={e => crearTarea(e, i)} className="mt-4 grid gap-3 rounded-md border border-linea p-4 sm:grid-cols-4">
              <div className="sm:col-span-4"><label htmlFor={`gh-${i.numero}-t`} className="etiqueta">Título</label><input id={`gh-${i.numero}-t`} name="titulo" required maxLength={150} defaultValue={i.titulo.slice(0, 150)} className="campo" /></div>
              <div><label htmlFor={`gh-${i.numero}-r`} className="etiqueta">Responsable</label><select id={`gh-${i.numero}-r`} name="id_responsable" required defaultValue={i.responsable_sugerido ? String(i.responsable_sugerido) : ""} className="campo"><option value="" disabled>Elige</option>{gestion.miembros.map(m => <option key={m.id_usuario} value={m.id_usuario}>{m.nombre}</option>)}</select></div>
              <div><label htmlFor={`gh-${i.numero}-rol`} className="etiqueta">Rol</label><input id={`gh-${i.numero}-rol`} name="rol_asignado" required maxLength={60} defaultValue="Desarrollo" className="campo" /></div>
              <div><label htmlFor={`gh-${i.numero}-f`} className="etiqueta">Entrega</label><input id={`gh-${i.numero}-f`} name="fecha_entrega" type="date" required min={gestion.inicio} max={gestion.fin} defaultValue={gestion.fin} className="campo" /></div>
              <div className="flex items-end"><button className="btn w-full" disabled={estado.cargando}>Crear y vincular</button></div>
              {i.responsables.length > 0 && !i.responsable_sugerido && <p className="text-xs text-suave sm:col-span-4">Ningún integrante tiene registrado el usuario {i.responsables.join(", ")}. El administrador puede añadirlo en Usuarios.</p>}
            </form>}
          </li>)}</ul>}
      </>}

      {vista === "prs" && d?.prs && (!d.prs.length ? <p className="p-5 text-sm text-suave">No hay pull requests.</p> :
        <ul className="divide-y divide-linea">{d.prs.map(p => <li key={p.numero} className="flex flex-wrap items-start justify-between gap-3 p-5"><div className="min-w-0">
          {p.url ? <a className="enlace break-words text-sm" href={p.url} target="_blank" rel="noopener noreferrer">#{p.numero} · {p.titulo}</a> : <span className="text-sm">#{p.numero} · {p.titulo}</span>}
          <p className="mt-1 text-xs text-suave">{p.autor ?? "—"}{p.rama ? ` · rama ${p.rama}` : ""}</p></div>
          <span className={`chip ${CHIP_PR[p.estado] ?? ""}`}>{p.estado[0].toUpperCase() + p.estado.slice(1)}</span></li>)}</ul>)}

      {vista === "hitos" && d?.hitos && (!d.hitos.length ? <p className="p-5 text-sm text-suave">El repositorio no tiene hitos.</p> :
        <ul className="divide-y divide-linea">{d.hitos.map(h => <li key={h.numero} className="p-5"><div className="flex flex-wrap items-start justify-between gap-3">
          {h.url ? <a className="enlace text-sm" href={h.url} target="_blank" rel="noopener noreferrer">{h.titulo}</a> : <span className="text-sm">{h.titulo}</span>}
          <span className="text-xs text-suave">{h.estado === "cerrado" ? "Cerrado" : `Vence: ${fecha(h.vence)}`}</span></div>
          {h.avance !== null && <div className="mt-2"><div className="barra"><span style={{ width: `${h.avance}%` }} /></div><p className="mt-1 text-xs text-suave">{h.cerrados} de {h.abiertos + h.cerrados} issues cerrados ({h.avance} %)</p></div>}</li>)}</ul>)}

      {vista === "commits" && d?.commits && (!d.commits.length ? <p className="p-5 text-sm text-suave">No hay commits.</p> :
        <ul className="divide-y divide-linea">{d.commits.map(c => <li key={c.sha} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-5 py-3 text-sm">
          {c.url ? <a className="enlace font-mono text-xs" href={c.url} target="_blank" rel="noopener noreferrer">{c.sha}</a> : <span className="font-mono text-xs">{c.sha}</span>}
          <span className="min-w-0 flex-1 break-words">{c.mensaje}</span><span className="text-xs text-suave">{c.autor ?? "—"} · {fecha(c.fecha)}</span></li>)}</ul>)}

      {d?.hay_mas && <p className="border-t border-linea p-5 text-xs text-suave">Se muestran los resultados más recientes. Puede haber más en GitHub.</p>}
    </section>
  );
}
