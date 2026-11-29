"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type Usuario = { id_usuario: number; nombre: string; rol: string; github_login: string | null };
type Issue = { numero: number; titulo: string; descripcion: string | null; responsables: string[]; etiquetas: string[]; hito: { titulo: string; vence: string | null } | null; url: string | null; responsable_sugerido: number | null };
type Vista = { repositorio: { url: string; nombre: string; descripcion: string | null; privado: boolean }; issues: Issue[]; hay_mas: boolean; usuarios: Usuario[]; proyecto_existente: { id_proyecto: number; nombre: string } | null };
type Fila = { incluir: boolean; titulo: string; id_responsable: string; rol_asignado: string; fecha_entrega: string };

const sumarDias = (f: string, d: number) => { const x = new Date(`${f}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + d); return x.toISOString().slice(0, 10); };

export default function ImportarGithub({ jefes, hoy, yo }: { jefes?: { id_usuario: number; nombre: string }[]; hoy: string; yo: number }) {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [vista, setVista] = useState<Vista | null>(null);
  const [filas, setFilas] = useState<Record<number, Fila>>({});
  const [proyecto, setProyecto] = useState({ nombre: "", descripcion: "", fecha_inicio: hoy, fecha_entrega: sumarDias(hoy, 30), id_jefe: "" });
  const [estado, setEstado] = useState<{ cargando?: boolean; guardando?: boolean; error?: string }>({});

  async function consultar(e: React.FormEvent) {
    e.preventDefault();
    setEstado({ cargando: true }); setVista(null);
    try {
      const r = await fetch(`/api/github/importar?url=${encodeURIComponent(url.trim())}`, { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setEstado({ error: d.error || "No se pudo consultar el repositorio" }); return; }
      const v = d as Vista;
      // El plazo propuesto es el último vencimiento de los hitos, o 30 días si no hay.
      const vencimientos = v.issues.map(i => i.hito?.vence?.slice(0, 10)).filter((x): x is string => Boolean(x) && x! >= hoy).sort();
      const fin = vencimientos.at(-1) ?? sumarDias(hoy, 30);
      setProyecto(p => ({ ...p, nombre: v.repositorio.nombre.slice(0, 120), descripcion: v.repositorio.descripcion ?? "", fecha_inicio: hoy, fecha_entrega: fin }));
      setFilas(Object.fromEntries(v.issues.map(i => [i.numero, {
        incluir: true,
        titulo: i.titulo.slice(0, 150),
        id_responsable: i.responsable_sugerido ? String(i.responsable_sugerido) : "",
        rol_asignado: "Desarrollo",
        fecha_entrega: i.hito?.vence && i.hito.vence.slice(0, 10) >= hoy ? i.hito.vence.slice(0, 10) : fin,
      }])));
      setVista(v); setEstado({});
    } catch { setEstado({ error: "No se pudo conectar. Inténtalo de nuevo." }); }
  }

  const cambiar = (n: number, k: keyof Fila, v: string | boolean) => setFilas(f => ({ ...f, [n]: { ...f[n], [k]: v } }));
  const elegidas = useMemo(() => vista ? vista.issues.filter(i => filas[i.numero]?.incluir) : [], [vista, filas]);
  const sinResponsable = elegidas.filter(i => !filas[i.numero].id_responsable).length;
  const jefeElegido = jefes ? Number(proyecto.id_jefe) || null : yo;
  // El jefe del proyecto también puede recibir tareas; los colaboradores se añaden al equipo al importar.
  const opciones = vista ? vista.usuarios.filter(u => u.rol === "colaborador" || u.id_usuario === jefeElegido) : [];

  async function importar(e: React.FormEvent) {
    e.preventDefault();
    if (!vista) return;
    setEstado({ guardando: true });
    try {
      const r = await fetch("/api/github/importar", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          repositorio_github: vista.repositorio.url, ...proyecto, id_jefe: jefes ? proyecto.id_jefe : undefined,
          tareas: elegidas.map(i => ({ github_issue: i.numero, titulo: filas[i.numero].titulo, descripcion: i.descripcion, id_responsable: Number(filas[i.numero].id_responsable), rol_asignado: filas[i.numero].rol_asignado, fecha_entrega: filas[i.numero].fecha_entrega })),
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setEstado({ error: d.error || "No se pudo importar" }); return; }
      router.push(`/proyectos/${d.id_proyecto}`);
    } catch { setEstado({ error: "No se pudo conectar. Tus datos siguen en el formulario." }); }
  }

  return (
    <div className="space-y-5">
      <section className="panel">
        <form onSubmit={consultar} className="panel-cuerpo flex flex-wrap items-end gap-3" aria-busy={estado.cargando}>
          <div className="min-w-64 flex-1"><label htmlFor="importar-url" className="etiqueta">URL del repositorio</label>
            <input id="importar-url" type="url" required maxLength={500} value={url} onChange={e => setUrl(e.target.value)} placeholder="https://github.com/organizacion/repositorio" className="campo" /></div>
          <button className="btn" disabled={estado.cargando}>{estado.cargando ? "Consultando…" : "Consultar repositorio"}</button>
          <p className="w-full text-xs text-suave">Solo se lee GitHub; no se modifica nada allí. Los repositorios privados requieren que el administrador los autorice en el servidor.</p>
        </form>
      </section>
      {estado.error && <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{estado.error}</p>}

      {vista && <form onSubmit={importar} className="space-y-5" aria-busy={estado.guardando}>
        {vista.proyecto_existente && <p role="status" className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">Este repositorio ya está vinculado al proyecto <Link className="enlace" href={`/proyectos/${vista.proyecto_existente.id_proyecto}`}>{vista.proyecto_existente.nombre}</Link>. Si continúas se creará otro proyecto.</p>}
        <section className="panel"><div className="panel-cab"><h2 className="panel-tit">Datos del proyecto</h2>{vista.repositorio.privado && <span className="chip bg-slate-100 text-slate-700">Privado</span>}</div>
          <div className="panel-cuerpo space-y-3">
            <div><label htmlFor="importar-nombre" className="etiqueta">Nombre</label><input id="importar-nombre" required maxLength={120} value={proyecto.nombre} onChange={e => setProyecto({ ...proyecto, nombre: e.target.value })} className="campo" /></div>
            <div><label htmlFor="importar-desc" className="etiqueta">Descripción</label><textarea id="importar-desc" rows={2} maxLength={4000} value={proyecto.descripcion} onChange={e => setProyecto({ ...proyecto, descripcion: e.target.value })} className="campo" /></div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div><label htmlFor="importar-inicio" className="etiqueta">Inicio</label><input id="importar-inicio" type="date" required value={proyecto.fecha_inicio} onChange={e => setProyecto({ ...proyecto, fecha_inicio: e.target.value })} className="campo" /></div>
              <div><label htmlFor="importar-fin" className="etiqueta">Entrega</label><input id="importar-fin" type="date" required min={proyecto.fecha_inicio} value={proyecto.fecha_entrega} onChange={e => setProyecto({ ...proyecto, fecha_entrega: e.target.value })} className="campo" /></div>
              {jefes && <div><label htmlFor="importar-jefe" className="etiqueta">Jefe del proyecto</label><select id="importar-jefe" required value={proyecto.id_jefe} onChange={e => setProyecto({ ...proyecto, id_jefe: e.target.value })} className="campo"><option value="" disabled>Elige un jefe</option>{jefes.map(j => <option key={j.id_usuario} value={j.id_usuario}>{j.nombre}</option>)}</select></div>}
            </div>
          </div>
        </section>

        <section className="panel min-w-0 overflow-hidden">
          <div className="panel-cab"><div><h2 className="panel-tit">Issues abiertos <small>{elegidas.length}/{vista.issues.length}</small></h2>
            <p className="chart-description">El responsable se sugiere por el usuario de GitHub registrado en Noah. Revisa cada fila antes de importar.</p></div></div>
          {!vista.issues.length ? <p className="p-5 text-sm text-suave">El repositorio no tiene issues abiertos. Puedes crear el proyecto vacío y añadir tareas después.</p> :
            <div className="overflow-x-auto"><table className="tabla"><thead><tr>{["", "Issue", "Responsable", "Rol", "Entrega"].map((t, i) => <th key={i} scope="col" className="th">{t || <span className="sr-only">Incluir</span>}</th>)}</tr></thead>
              <tbody>{vista.issues.map(i => { const f = filas[i.numero]; const id = `issue-${i.numero}`; return (
                <tr key={i.numero} className={f.incluir ? "" : "opacity-50"}>
                  <td className="td"><input type="checkbox" className="h-4 w-4 accent-marca" checked={f.incluir} onChange={e => cambiar(i.numero, "incluir", e.target.checked)} aria-label={`Importar el issue #${i.numero}`} /></td>
                  <td className="td min-w-64"><label htmlFor={`${id}-t`} className="sr-only">Título de la tarea del issue #{i.numero}</label>
                    <div className="flex items-center gap-2">{i.url ? <a className="enlace shrink-0 text-xs" href={i.url} target="_blank" rel="noopener noreferrer">#{i.numero}</a> : <span className="text-xs">#{i.numero}</span>}
                      <input id={`${id}-t`} required={f.incluir} disabled={!f.incluir} maxLength={150} value={f.titulo} onChange={e => cambiar(i.numero, "titulo", e.target.value)} className="campo" /></div>
                    <p className="mt-1 text-xs text-suave">{i.responsables.length ? `En GitHub: ${i.responsables.join(", ")}` : "Sin asignar en GitHub"}{i.hito ? ` · Hito: ${i.hito.titulo}` : ""}</p></td>
                  <td className="td min-w-44"><label htmlFor={`${id}-r`} className="sr-only">Responsable del issue #{i.numero}</label>
                    <select id={`${id}-r`} required={f.incluir} disabled={!f.incluir} value={f.id_responsable} onChange={e => cambiar(i.numero, "id_responsable", e.target.value)} className="campo"><option value="">Elige</option>{opciones.map(u => <option key={u.id_usuario} value={u.id_usuario}>{u.nombre}{u.github_login ? ` (@${u.github_login})` : ""}</option>)}</select></td>
                  <td className="td min-w-36"><label htmlFor={`${id}-rol`} className="sr-only">Rol del issue #{i.numero}</label><input id={`${id}-rol`} required={f.incluir} disabled={!f.incluir} maxLength={60} value={f.rol_asignado} onChange={e => cambiar(i.numero, "rol_asignado", e.target.value)} className="campo" /></td>
                  <td className="td"><label htmlFor={`${id}-f`} className="sr-only">Entrega del issue #{i.numero}</label><input id={`${id}-f`} type="date" required={f.incluir} disabled={!f.incluir} min={proyecto.fecha_inicio} max={proyecto.fecha_entrega} value={f.fecha_entrega} onChange={e => cambiar(i.numero, "fecha_entrega", e.target.value)} className="campo" /></td>
                </tr>); })}</tbody></table></div>}
          {vista.hay_mas && <p className="border-t border-linea p-5 text-xs text-suave">El repositorio tiene más de 300 issues abiertos; se muestran los 300 más antiguos.</p>}
        </section>

        <div className="flex flex-wrap items-center gap-3">
          <button className="btn" disabled={estado.guardando || sinResponsable > 0}>{estado.guardando ? "Importando…" : `Crear proyecto con ${elegidas.length} tareas`}</button>
          {sinResponsable > 0 && <p className="text-sm text-suave">Falta elegir responsable en {sinResponsable} {sinResponsable === 1 ? "issue" : "issues"}.</p>}
        </div>
      </form>}
    </div>
  );
}
